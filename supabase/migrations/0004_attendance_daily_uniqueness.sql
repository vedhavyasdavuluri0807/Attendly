-- Migration 0004: Prevent duplicate attendance records per student, subject, and date

-- Keep the most recent log if any legacy duplicates exist for the same (student_id, subject_id, session_date)
DELETE FROM public.attendance_logs a
USING public.attendance_logs b
WHERE a.student_id = b.student_id
  AND a.subject_id = b.subject_id
  AND a.session_date = b.session_date
  AND (
    a.created_at < b.created_at
    OR (a.created_at = b.created_at AND a.id < b.id)
  );

ALTER TABLE public.attendance_logs
  DROP CONSTRAINT IF EXISTS attendance_logs_unique_per_subject_day;

ALTER TABLE public.attendance_logs
  ADD CONSTRAINT attendance_logs_unique_per_subject_day
  UNIQUE (student_id, subject_id, session_date);
