-- Migration 0003: Attendance Calendar Status Alignment & Personal Timetable Management

-- 1. Align attendance_logs status constraint to strictly allow: present, absent, holiday.
-- Convert any legacy 'cancelled' rows safely before tightening the check constraint.
UPDATE public.attendance_logs
SET status = 'holiday'
WHERE status = 'cancelled';

ALTER TABLE public.attendance_logs
  DROP CONSTRAINT IF EXISTS attendance_logs_status_check;

ALTER TABLE public.attendance_logs
  ADD CONSTRAINT attendance_logs_status_check
  CHECK (status IN ('present', 'absent', 'holiday'));

CREATE INDEX IF NOT EXISTS attendance_logs_student_date_idx
  ON public.attendance_logs (student_id, session_date DESC);

-- 2. Personal Timetable Entries (Monday = 1 .. Saturday = 6)
CREATE TABLE IF NOT EXISTS public.timetable_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 6),
  subject_id UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
  subject_name TEXT NOT NULL CHECK (char_length(btrim(subject_name)) BETWEEN 1 AND 120),
  entry_type TEXT NOT NULL DEFAULT 'class' CHECK (entry_type IN ('class', 'break')),
  faculty_name TEXT,
  classroom TEXT,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),

  CONSTRAINT timetable_entries_time_order_chk CHECK (end_time > start_time)
);

CREATE INDEX IF NOT EXISTS timetable_entries_student_day_idx
  ON public.timetable_entries (student_id, weekday, start_time);

-- Enforce non-overlapping timetable slots per student on the same weekday
CREATE OR REPLACE FUNCTION public.enforce_timetable_no_overlap()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.end_time <= NEW.start_time THEN
    RAISE EXCEPTION 'End time must be after start time';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.timetable_entries t
    WHERE t.student_id = NEW.student_id
      AND t.weekday = NEW.weekday
      AND t.id <> COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
      AND NEW.start_time < t.end_time
      AND NEW.end_time > t.start_time
  ) THEN
    RAISE EXCEPTION 'Timetable entry overlaps with an existing scheduled slot on this day';
  END IF;

  NEW.subject_name := btrim(NEW.subject_name);
  NEW.faculty_name := NULLIF(btrim(COALESCE(NEW.faculty_name, '')), '');
  NEW.classroom := NULLIF(btrim(COALESCE(NEW.classroom, '')), '');
  NEW.notes := NULLIF(btrim(COALESCE(NEW.notes, '')), '');
  NEW.updated_at := timezone('utc', now());

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_timetable_no_overlap ON public.timetable_entries;
CREATE TRIGGER trg_enforce_timetable_no_overlap
  BEFORE INSERT OR UPDATE ON public.timetable_entries
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_timetable_no_overlap();

ALTER TABLE public.timetable_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Students manage own timetable entries" ON public.timetable_entries;
CREATE POLICY "Students manage own timetable entries"
  ON public.timetable_entries
  FOR ALL
  TO authenticated
  USING (auth.uid() = student_id)
  WITH CHECK (auth.uid() = student_id);
