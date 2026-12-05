export interface StudentProfile {
  id: string; // Primary Supabase Auth UUID
  attendly_id: string; // Backend-generated, globally unique, immutable (e.g. ATD-7K92X4)
  college_roll_number: string; // Manually entered, unique within college
  email: string;
  full_name: string;
  college_name: string;
  course: string;
  branch: string;
  batch_year: number;
  current_semester: number;
  phone_number: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface PublicStudentDirectoryEntry {
  id: string;
  attendly_id: string;
  full_name: string;
  college_name: string;
  course: string;
  branch: string;
  batch_year: number;
  current_semester: number;
  avatar_url: string | null;
}

export interface RegistrationPayload {
  full_name: string;
  college_roll_number: string;
  email: string;
  college_name: string;
  course: string;
  branch: string;
  batch_year: number;
  current_semester: number;
  password: string;
  confirm_password: string;
  phone_number?: string | null;
  avatar_url?: string | null;
}

export interface ProfileUpdatePayload {
  full_name: string;
  college_roll_number: string;
  college_name: string;
  course: string;
  branch: string;
  batch_year: number;
  current_semester: number;
  phone_number?: string | null;
  avatar_url?: string | null;
}

export type AttendanceStatus = "present" | "absent" | "holiday";

export interface AttendanceLogRecord {
  id: string;
  subject_id: string;
  subject_code: string;
  subject_name: string;
  session_date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  notes: string | null;
  created_at: string;
}

export interface SubjectRecord {
  id: string;
  student_id: string;
  code: string;
  name: string;
  target_percentage: number;
}

export interface SubjectWithStats extends SubjectRecord {
  attended: number;
  absent?: number;
  total_held: number;
  percentage: number;
  recent_logs: Array<{
    id: string;
    session_date: string;
    status: AttendanceStatus;
  }>;
}

export type TimetableEntryType = "class" | "break";

export interface TimetableEntry {
  id: string;
  student_id: string;
  weekday: number; // 1 (Monday) .. 6 (Saturday)
  subject_id: string | null;
  subject_name: string;
  entry_type: TimetableEntryType;
  faculty_name: string | null;
  classroom: string | null;
  start_time: string; // HH:MM
  end_time: string; // HH:MM
  notes: string | null;
  created_at: string;
  updated_at: string;
}
