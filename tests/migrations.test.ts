import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const migration0001 = fs.readFileSync(
  path.join(process.cwd(), "supabase/migrations/0001_attendly_profiles_and_ids.sql"),
  "utf8"
);
const migration0002 = fs.readFileSync(
  path.join(process.cwd(), "supabase/migrations/0002_attendance_tracking.sql"),
  "utf8"
);
const migration0003 = fs.readFileSync(
  path.join(process.cwd(), "supabase/migrations/0003_calendar_and_timetable.sql"),
  "utf8"
);
const migration0004 = fs.readFileSync(
  path.join(process.cwd(), "supabase/migrations/0004_attendance_daily_uniqueness.sql"),
  "utf8"
);

describe("Supabase migrations & security invariants", () => {
  it("defines separate attendly_id and college_roll_number columns and never stores password in profiles", () => {
    const start = migration0001.indexOf("CREATE TABLE IF NOT EXISTS public.profiles");
    const end = migration0001.indexOf("\n);", start);
    const profilesDdl = migration0001.slice(start, end);

    expect(profilesDdl).toContain("id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE");
    expect(profilesDdl).toContain("attendly_id TEXT NOT NULL UNIQUE");
    expect(profilesDdl).toContain("college_roll_number TEXT NOT NULL");
    expect(profilesDdl).not.toMatch(/password/i);
  });

  it("enforces per-college unique roll number index and Attendly ID format constraint", () => {
    expect(migration0001).toContain("profiles_unique_roll_per_college_idx");
    expect(migration0001).toContain("lower(btrim(college_name)), lower(btrim(college_roll_number))");
    expect(migration0001).toContain("attendly_id ~ '^ATD-[A-Z0-9]{6}$'");
  });

  it("uses pgcrypto gen_random_bytes and permanent issued_attendly_ids registry", () => {
    expect(migration0001).toContain("CREATE EXTENSION IF NOT EXISTS pgcrypto");
    expect(migration0001).toContain("extensions.gen_random_bytes(6)");
    expect(migration0001).toContain("CREATE TABLE IF NOT EXISTS public.issued_attendly_ids");
    expect(migration0001).toContain("ON CONFLICT (attendly_id) DO NOTHING");
  });

  it("enforces RLS and Attendly ID immutability via triggers", () => {
    expect(migration0001).toContain("ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY");
    expect(migration0001).toContain("ALTER TABLE public.issued_attendly_ids ENABLE ROW LEVEL SECURITY");
    expect(migration0001).toContain("NEW.attendly_id IS DISTINCT FROM OLD.attendly_id");
    expect(migration0001).toContain("CREATE TRIGGER on_auth_user_created");
    expect(migration0002).toContain("ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY");
    expect(migration0002).toContain("ALTER TABLE public.attendance_logs ENABLE ROW LEVEL SECURITY");
  });

  it("restricts student discovery RPC to non-sensitive directory fields", () => {
    const rpcSection = migration0001.slice(
      migration0001.indexOf("CREATE OR REPLACE FUNCTION public.search_students_by_attendly_id")
    );
    expect(rpcSection).toContain("p.attendly_id");
    expect(rpcSection).not.toContain("p.email");
    expect(rpcSection).not.toContain("p.phone_number");
    expect(rpcSection).not.toContain("p.college_roll_number");
  });

  it("enforces present/absent/holiday status constraint and RLS + overlap protection for timetable_entries", () => {
    expect(migration0003).toContain("CHECK (status IN ('present', 'absent', 'holiday'))");
    expect(migration0003).toContain("CREATE TABLE IF NOT EXISTS public.timetable_entries");
    expect(migration0003).toContain("ALTER TABLE public.timetable_entries ENABLE ROW LEVEL SECURITY");
    expect(migration0003).toContain("USING (auth.uid() = student_id)");
    expect(migration0003).toContain("WITH CHECK (auth.uid() = student_id)");
    expect(migration0003).toContain("CONSTRAINT timetable_entries_time_order_chk CHECK (end_time > start_time)");
    expect(migration0003).toContain("enforce_timetable_no_overlap");
    expect(migration0004).toContain("attendance_logs_unique_per_subject_day");
    expect(migration0004).toContain("UNIQUE (student_id, subject_id, session_date)");
  });
});
