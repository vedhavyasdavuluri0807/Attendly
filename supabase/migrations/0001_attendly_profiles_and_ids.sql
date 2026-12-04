-- Migration 0001: Attendly Registration, Two-Identifier System, and Security Policies
-- 1. Supabase Auth UUID (auth.users.id) remains the primary account identifier.
-- 2. College Roll Number (manual, unique per college) and Attendly ID (backend-generated, globally unique, immutable, never reused) are two separate columns.

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- Append-only registry of all ever-issued Attendly IDs.
-- Deleted accounts remove their row from profiles (via auth.users ON DELETE CASCADE),
-- while this table retains every issued ID so deleted IDs are NEVER reused.
CREATE TABLE IF NOT EXISTS public.issued_attendly_ids (
  attendly_id TEXT PRIMARY KEY,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT issued_attendly_ids_format_chk CHECK (attendly_id ~ '^ATD-[A-Z0-9]{6}$')
);

ALTER TABLE public.issued_attendly_ids ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.issued_attendly_ids FROM PUBLIC, anon, authenticated;

-- Student profiles table (NO password column ever stored here).
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  attendly_id TEXT NOT NULL UNIQUE,
  college_roll_number TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  college_name TEXT NOT NULL,
  course TEXT NOT NULL,
  branch TEXT NOT NULL,
  batch_year INTEGER NOT NULL,
  current_semester INTEGER NOT NULL,
  phone_number TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),

  CONSTRAINT profiles_attendly_id_format_chk CHECK (attendly_id ~ '^ATD-[A-Z0-9]{6}$'),
  CONSTRAINT profiles_roll_number_len_chk CHECK (char_length(btrim(college_roll_number)) BETWEEN 2 AND 32),
  CONSTRAINT profiles_roll_number_chars_chk CHECK (btrim(college_roll_number) ~ '^[A-Za-z0-9][A-Za-z0-9/_.-]{0,30}[A-Za-z0-9]$'),
  CONSTRAINT profiles_full_name_len_chk CHECK (char_length(btrim(full_name)) BETWEEN 2 AND 120),
  CONSTRAINT profiles_college_name_len_chk CHECK (char_length(btrim(college_name)) BETWEEN 2 AND 160),
  CONSTRAINT profiles_course_len_chk CHECK (char_length(btrim(course)) BETWEEN 1 AND 80),
  CONSTRAINT profiles_branch_len_chk CHECK (char_length(btrim(branch)) BETWEEN 1 AND 120),
  CONSTRAINT profiles_batch_year_chk CHECK (batch_year BETWEEN 1990 AND 2100),
  CONSTRAINT profiles_semester_chk CHECK (current_semester BETWEEN 1 AND 12),
  CONSTRAINT profiles_phone_chk CHECK (
    phone_number IS NULL OR btrim(phone_number) = '' OR btrim(phone_number) ~ '^\+?[0-9\s\-()]{7,20}$'
  )
);

-- Prevent duplicate college roll numbers within the same college (case-insensitive & trimmed).
-- Different colleges may still share identical roll number strings.
CREATE UNIQUE INDEX IF NOT EXISTS profiles_unique_roll_per_college_idx
  ON public.profiles (lower(btrim(college_name)), lower(btrim(college_roll_number)));

-- Index to accelerate Attendly ID discovery lookups.
CREATE INDEX IF NOT EXISTS profiles_attendly_id_idx
  ON public.profiles (attendly_id);

-- Cryptographically secure backend Attendly ID generator with collision retry and permanent reservation.
-- Uses a 32-character unambiguous uppercase alphabet (2-9, A-H, J-N, P-Z) and bitmask (& 31) for zero modulo bias.
CREATE OR REPLACE FUNCTION public.generate_unique_attendly_id()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_alphabet CONSTANT TEXT := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  v_bytes BYTEA;
  v_code TEXT;
  v_candidate TEXT;
  v_reserved TEXT;
  v_idx INTEGER;
  v_attempt INTEGER := 0;
  v_max_attempts CONSTANT INTEGER := 50;
BEGIN
  LOOP
    v_attempt := v_attempt + 1;
    IF v_attempt > v_max_attempts THEN
      RAISE EXCEPTION 'Unable to allocate a unique Attendly ID after % attempts', v_max_attempts;
    END IF;

    v_bytes := extensions.gen_random_bytes(6);
    v_code := '';
    FOR v_idx IN 0..5 LOOP
      v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, v_idx) & 31) + 1, 1);
    END LOOP;

    v_candidate := 'ATD-' || v_code;

    -- Skip if already present in profiles (defensive check)
    IF EXISTS (SELECT 1 FROM public.profiles WHERE attendly_id = v_candidate) THEN
      CONTINUE;
    END IF;

    -- Atomically reserve in append-only registry; ON CONFLICT handles concurrent collisions safely.
    INSERT INTO public.issued_attendly_ids (attendly_id)
    VALUES (v_candidate)
    ON CONFLICT (attendly_id) DO NOTHING
    RETURNING attendly_id INTO v_reserved;

    IF v_reserved IS NOT NULL THEN
      RETURN v_reserved;
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.generate_unique_attendly_id() FROM PUBLIC, anon, authenticated;

-- Enforce immutability of primary UUID, Attendly ID, and created_at on updates.
CREATE OR REPLACE FUNCTION public.enforce_profile_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Primary user UUID cannot be modified';
  END IF;

  IF NEW.attendly_id IS DISTINCT FROM OLD.attendly_id THEN
    RAISE EXCEPTION 'Attendly ID is immutable and cannot be changed';
  END IF;

  IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'created_at cannot be modified';
  END IF;

  NEW.college_roll_number := upper(btrim(NEW.college_roll_number));
  NEW.college_name := btrim(NEW.college_name);
  NEW.full_name := btrim(NEW.full_name);
  NEW.course := btrim(NEW.course);
  NEW.branch := btrim(NEW.branch);
  NEW.email := lower(btrim(NEW.email));
  NEW.phone_number := NULLIF(btrim(COALESCE(NEW.phone_number, '')), '');
  NEW.updated_at := timezone('utc', now());

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_profile_immutability ON public.profiles;
CREATE TRIGGER trg_enforce_profile_immutability
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_profile_immutability();

-- Automatically provision student profile and generate Attendly ID on auth.users creation.
-- Any client-supplied attendly_id in raw_user_meta_data is strictly ignored.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_meta JSONB := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  v_attendly_id TEXT;
  v_full_name TEXT;
  v_roll_number TEXT;
  v_college_name TEXT;
  v_course TEXT;
  v_branch TEXT;
  v_batch_year INTEGER;
  v_semester INTEGER;
  v_phone TEXT;
  v_avatar TEXT;
BEGIN
  v_full_name := btrim(COALESCE(v_meta->>'full_name', ''));
  v_roll_number := upper(btrim(COALESCE(v_meta->>'college_roll_number', '')));
  v_college_name := btrim(COALESCE(v_meta->>'college_name', ''));
  v_course := btrim(COALESCE(v_meta->>'course', ''));
  v_branch := btrim(COALESCE(v_meta->>'branch', ''));
  v_phone := NULLIF(btrim(COALESCE(v_meta->>'phone_number', '')), '');
  v_avatar := NULLIF(btrim(COALESCE(v_meta->>'avatar_url', '')), '');

  BEGIN
    v_batch_year := (v_meta->>'batch_year')::INTEGER;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Invalid or missing batch_year during registration';
  END;

  BEGIN
    v_semester := (v_meta->>'current_semester')::INTEGER;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Invalid or missing current_semester during registration';
  END;

  IF v_full_name = '' OR v_roll_number = '' OR v_college_name = '' OR v_course = '' OR v_branch = '' THEN
    RAISE EXCEPTION 'Missing required registration profile fields';
  END IF;

  -- Generate and permanently reserve a cryptographically random backend Attendly ID
  v_attendly_id := public.generate_unique_attendly_id();

  INSERT INTO public.profiles (
    id,
    attendly_id,
    college_roll_number,
    email,
    full_name,
    college_name,
    course,
    branch,
    batch_year,
    current_semester,
    phone_number,
    avatar_url
  ) VALUES (
    NEW.id,
    v_attendly_id,
    v_roll_number,
    lower(btrim(COALESCE(NEW.email, v_meta->>'email', ''))),
    v_full_name,
    v_college_name,
    v_course,
    v_branch,
    v_batch_year,
    v_semester,
    v_phone,
    v_avatar
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Row Level Security for profiles
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Students can view own full profile" ON public.profiles;
CREATE POLICY "Students can view own full profile"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "Students can update own profile" ON public.profiles;
CREATE POLICY "Students can update own profile"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Explicitly forbid direct client inserts/deletes on profiles
REVOKE INSERT, DELETE ON TABLE public.profiles FROM anon, authenticated;

-- Secure student discovery RPC using Attendly ID.
-- Exposes only safe public directory fields (never email, phone_number, or college_roll_number).
CREATE OR REPLACE FUNCTION public.search_students_by_attendly_id(p_query TEXT)
RETURNS TABLE (
  id UUID,
  attendly_id TEXT,
  full_name TEXT,
  college_name TEXT,
  course TEXT,
  branch TEXT,
  batch_year INTEGER,
  current_semester INTEGER,
  avatar_url TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required for student discovery';
  END IF;

  v_clean := upper(btrim(COALESCE(p_query, '')));
  IF char_length(v_clean) < 2 THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    p.attendly_id,
    p.full_name,
    p.college_name,
    p.course,
    p.branch,
    p.batch_year,
    p.current_semester,
    p.avatar_url
  FROM public.profiles p
  WHERE p.attendly_id = v_clean
     OR p.attendly_id LIKE '%' || v_clean || '%'
  ORDER BY (p.attendly_id = v_clean) DESC, p.attendly_id ASC
  LIMIT 20;
END;
$$;

REVOKE ALL ON FUNCTION public.search_students_by_attendly_id(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_students_by_attendly_id(TEXT) TO authenticated;

-- Storage bucket for optional student profile pictures
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  true,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Public avatar read access" ON storage.objects;
CREATE POLICY "Public avatar read access"
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "Students can upload own avatar" ON storage.objects;
CREATE POLICY "Students can upload own avatar"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Students can update own avatar" ON storage.objects;
CREATE POLICY "Students can update own avatar"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Students can delete own avatar" ON storage.objects;
CREATE POLICY "Students can delete own avatar"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
