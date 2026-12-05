import { cache } from "react";
import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { BackendError } from "@/lib/backend/http";
import {
  getMissingSupabasePublicEnvVars,
  hasServiceRoleKey,
  isSupabaseConfigured,
} from "@/lib/supabase/config";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { buildSubjectsWithStats } from "@/lib/attendance";
import { findOverlappingTimetableEntry, normalizeTimeHHMM, sortTimetableEntries } from "@/lib/timetable";
import {
  attendanceLogCreateSchema,
  attendanceLogUpdateSchema,
  hasImmutableFieldMutation,
  normalizeCollegeName,
  normalizeEmail,
  normalizeRollNumber,
  profileUpdateSchema,
  registrationSchema,
  timetableEntrySchema,
} from "@/lib/validation";
import type {
  AttendanceLogRecord,
  AttendanceStatus,
  PublicStudentDirectoryEntry,
  StudentProfile,
  SubjectRecord,
  SubjectWithStats,
  TimetableEntry,
} from "@/types/student";

const PROFILE_COLUMNS =
  "id, attendly_id, college_roll_number, email, full_name, college_name, course, branch, batch_year, current_semester, phone_number, avatar_url, created_at, updated_at";
const SUBJECT_COLUMNS = "id, student_id, code, name, target_percentage";
const ATTENDANCE_LOG_COLUMNS = "id, subject_id, session_date, status, notes, created_at";
const TIMETABLE_COLUMNS =
  "id, student_id, weekday, subject_id, subject_name, entry_type, faculty_name, classroom, start_time, end_time, notes, created_at, updated_at";

function mapPgError(error: { code?: string; message?: string }): BackendError {
  const msg = error.message ?? "Database error.";
  if (
    error.code === "23505" ||
    msg.includes("profiles_unique_roll_per_college_idx") ||
    msg.includes("duplicate key")
  ) {
    if (msg.includes("college_roll_number") || msg.includes("profiles_unique_roll_per_college_idx")) {
      return new BackendError(
        "This College Roll Number is already registered at the selected college.",
        409,
        "DUPLICATE_ROLL_NUMBER"
      );
    }
    if (msg.includes("attendance_logs_unique_per_subject_day")) {
      return new BackendError(
        "Attendance is already recorded for this subject on this date.",
        409,
        "DUPLICATE_ATTENDANCE"
      );
    }
    if (msg.includes("email")) {
      return new BackendError("An account with this email address already exists.", 409, "EMAIL_EXISTS");
    }
    return new BackendError("Duplicate record conflict.", 409, "CONFLICT");
  }
  return new BackendError(msg, 400, "DATABASE_ERROR");
}

export async function registerStudentAccount(
  rawInput: Record<string, unknown>,
  origin?: string
): Promise<{
  profile: StudentProfile | null;
  requiresEmailVerification: boolean;
}> {
  const sanitized = { ...rawInput };
  delete sanitized.attendly_id;
  delete sanitized.id;

  const parsed = registrationSchema.safeParse(sanitized);
  if (!parsed.success) {
    throw new BackendError(
      parsed.error.issues[0]?.message ?? "Invalid registration details.",
      400,
      "VALIDATION_ERROR",
      parsed.error.flatten().fieldErrors as Record<string, string[]>
    );
  }

  const input = parsed.data;
  const normalizedEmail = normalizeEmail(input.email);
  const normalizedCollege = normalizeCollegeName(input.college_name);
  const normalizedRoll = normalizeRollNumber(input.college_roll_number);

  const userMetadata = {
    full_name: input.full_name.trim(),
    college_roll_number: normalizedRoll,
    college_name: normalizedCollege,
    course: input.course.trim(),
    branch: input.branch.trim(),
    batch_year: input.batch_year,
    current_semester: input.current_semester,
    phone_number: input.phone_number ?? null,
    avatar_url: input.avatar_url ?? null,
    email: normalizedEmail,
  };

  // Run privileged pre-checks in parallel when SUPABASE_SERVICE_ROLE_KEY is configured
  if (hasServiceRoleKey()) {
    const admin = createSupabaseAdminClient();

    const [rollCheck, emailCheck] = await Promise.all([
      admin
        .from("profiles")
        .select("id")
        .ilike("college_name", normalizedCollege)
        .ilike("college_roll_number", normalizedRoll)
        .limit(1),
      admin.from("profiles").select("id").eq("email", normalizedEmail).limit(1),
    ]);

    if (rollCheck.error) {
      throw mapPgError(rollCheck.error);
    }

    if (rollCheck.data && rollCheck.data.length > 0) {
      throw new BackendError(
        `College Roll Number "${normalizedRoll}" is already registered for ${normalizedCollege}.`,
        409,
        "DUPLICATE_ROLL_NUMBER"
      );
    }

    if (emailCheck.data && emailCheck.data.length > 0) {
      throw new BackendError("An account with this email address already exists.", 409, "EMAIL_EXISTS");
    }
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    email: normalizedEmail,
    password: input.password,
    options: {
      emailRedirectTo: origin ? `${origin}/auth/callback` : undefined,
      data: userMetadata,
    },
  });

  if (error) {
    const msg = error.message ?? "Registration failed.";
    if (
      msg.toLowerCase().includes("already") ||
      msg.includes("23505") ||
      msg.toLowerCase().includes("database error saving new user")
    ) {
      throw new BackendError(
        "Email or College Roll Number at this college is already registered.",
        409,
        "CONFLICT"
      );
    }
    throw new BackendError(msg, 400, "SIGNUP_FAILED");
  }

  if (!data.user) {
    throw new BackendError("Registration did not return a user.", 400, "SIGNUP_FAILED");
  }

  if (!data.session) {
    return { profile: null, requiresEmailVerification: true };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", data.user.id)
    .single();

  return {
    profile: (profile as StudentProfile) ?? null,
    requiresEmailVerification: false,
  };
}

export async function loginStudentAccount(email: string, password: string): Promise<StudentProfile> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: normalizeEmail(email),
    password,
  });

  if (error || !data.user) {
    const msg = error?.message ?? "Invalid email address or password.";
    const code = msg.toLowerCase().includes("email not confirmed")
      ? "EMAIL_NOT_CONFIRMED"
      : "INVALID_CREDENTIALS";
    throw new BackendError(msg, 401, code);
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", data.user.id)
    .single();

  if (profileError || !profile) {
    throw new BackendError("Student profile not found.", 404, "PROFILE_NOT_FOUND");
  }

  return profile as StudentProfile;
}

export async function resendVerificationEmail(email: string, origin?: string): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: normalizeEmail(email),
    options: {
      emailRedirectTo: origin ? `${origin}/auth/callback` : undefined,
    },
  });
  if (error) {
    throw new BackendError(error.message, 400, "RESEND_FAILED");
  }
}

export async function logoutStudentAccount(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
}

export interface AuthenticatedSessionState {
  configured: boolean;
  missingEnvVars: string[];
  userId: string | null;
  profile: StudentProfile | null;
  errorMessage: string | null;
  subjects?: SubjectWithStats[];
}

const requestCache: typeof cache =
  typeof cache === "function"
    ? cache
    : (<T extends (...args: never[]) => unknown>(fn: T) => fn) as typeof cache;

interface RequestAuthContext {
  configured: boolean;
  missingEnvVars: string[];
  userId: string | null;
  supabase: SupabaseClient | null;
  errorMessage: string | null;
}

const getRequestAuthContext = requestCache(async (): Promise<RequestAuthContext> => {
  const missingEnvVars = getMissingSupabasePublicEnvVars();
  if (missingEnvVars.length > 0 || !isSupabaseConfigured()) {
    return {
      configured: false,
      missingEnvVars,
      userId: null,
      supabase: null,
      errorMessage: `Missing or invalid Supabase environment variable(s): ${missingEnvVars.join(", ")}.`,
    };
  }

  try {
    const cookieStore = await cookies();
    const hasSupabaseCookie = cookieStore
      .getAll()
      .some((cookie) => cookie.name.startsWith("sb-"));

    if (!hasSupabaseCookie) {
      return {
        configured: true,
        missingEnvVars: [],
        userId: null,
        supabase: null,
        errorMessage: null,
      };
    }

    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return {
        configured: true,
        missingEnvVars: [],
        userId: null,
        supabase,
        errorMessage: null,
      };
    }

    return {
      configured: true,
      missingEnvVars: [],
      userId: user.id,
      supabase,
      errorMessage: null,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to verify session state.";
    console.error("[Attendly auth] Error resolving authenticated session:", message);
    return {
      configured: true,
      missingEnvVars: [],
      userId: null,
      supabase: null,
      errorMessage: message,
    };
  }
});

async function fetchProfileRecord(
  auth: RequestAuthContext
): Promise<{ profile: StudentProfile | null; errorMessage: string | null }> {
  if (!auth.configured || !auth.userId || !auth.supabase) {
    return { profile: null, errorMessage: auth.errorMessage };
  }

  const { data, error } = await auth.supabase
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", auth.userId)
    .single();

  if (error || !data) {
    return {
      profile: null,
      errorMessage: error?.message ?? "Student profile record was not found for this account.",
    };
  }

  return { profile: data as StudentProfile, errorMessage: null };
}

const getRequestProfileRecord = requestCache(async () => {
  const auth = await getRequestAuthContext();
  return fetchProfileRecord(auth);
});

export async function getAuthenticatedSessionState(options?: {
  includeDashboardSubjects?: boolean;
}): Promise<AuthenticatedSessionState> {
  const auth = await getRequestAuthContext();
  if (!auth.configured || !auth.userId || !auth.supabase) {
    return {
      configured: auth.configured,
      missingEnvVars: auth.missingEnvVars,
      userId: auth.userId,
      profile: null,
      errorMessage: auth.errorMessage,
    };
  }

  if (options?.includeDashboardSubjects) {
    const [profileResult, subjectsResult] = await Promise.all([
      fetchProfileRecord(auth),
      getStudentSubjects({ userId: auth.userId, supabase: auth.supabase }).catch(() => []),
    ]);

    if (!profileResult.profile) {
      return {
        configured: true,
        missingEnvVars: [],
        userId: auth.userId,
        profile: null,
        errorMessage: profileResult.errorMessage,
      };
    }

    return {
      configured: true,
      missingEnvVars: [],
      userId: auth.userId,
      profile: profileResult.profile,
      errorMessage: null,
      subjects: subjectsResult,
    };
  }

  const profileResult = await getRequestProfileRecord();
  return {
    configured: true,
    missingEnvVars: [],
    userId: auth.userId,
    profile: profileResult.profile,
    errorMessage: profileResult.errorMessage,
  };
}

export async function getAuthenticatedProfile(): Promise<StudentProfile | null> {
  const state = await getAuthenticatedSessionState();
  return state.profile;
}

export const getRequestSessionState = getAuthenticatedSessionState;

export const getRequestDashboardData = requestCache(async () =>
  getAuthenticatedSessionState({ includeDashboardSubjects: true })
);

export async function updateAuthenticatedProfile(
  rawBody: Record<string, unknown>
): Promise<StudentProfile> {
  const immutableViolation = hasImmutableFieldMutation(rawBody);
  if (immutableViolation) {
    throw new BackendError(immutableViolation, 403, "IMMUTABLE_FIELD");
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new BackendError("Authentication required.", 401, "UNAUTHORIZED");
  }

  const parsed = profileUpdateSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new BackendError(
      parsed.error.issues[0]?.message ?? "Invalid profile data.",
      400,
      "VALIDATION_ERROR",
      parsed.error.flatten().fieldErrors as Record<string, string[]>
    );
  }

  const input = parsed.data;
  const { data: updated, error } = await supabase
    .from("profiles")
    .update({
      full_name: input.full_name.trim(),
      college_roll_number: normalizeRollNumber(input.college_roll_number),
      college_name: normalizeCollegeName(input.college_name),
      course: input.course.trim(),
      branch: input.branch.trim(),
      batch_year: input.batch_year,
      current_semester: input.current_semester,
      phone_number: input.phone_number ?? null,
      avatar_url: input.avatar_url === undefined ? undefined : input.avatar_url,
    })
    .eq("id", user.id)
    .select(PROFILE_COLUMNS)
    .single();

  if (error || !updated) {
    throw mapPgError(error ?? { message: "Unable to update profile." });
  }

  return updated as StudentProfile;
}

export async function uploadAuthenticatedAvatar(file: File): Promise<string> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    throw new BackendError("Profile picture must be a PNG, JPEG, or WebP image.", 400, "INVALID_FILE_TYPE");
  }
  if (file.size > 2_097_152) {
    throw new BackendError("Profile picture must be 2 MB or smaller.", 400, "FILE_TOO_LARGE");
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new BackendError("Authentication required.", 401, "UNAUTHORIZED");
  }

  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const filePath = `${user.id}/avatar-${Date.now()}.${ext}`;

  const { error: uploadError } = await supabase.storage.from("avatars").upload(filePath, file, {
    upsert: true,
    contentType: file.type,
  });

  if (uploadError) {
    throw new BackendError(uploadError.message, 400, "AVATAR_UPLOAD_FAILED");
  }

  const { data } = supabase.storage.from("avatars").getPublicUrl(filePath);
  return data.publicUrl;
}

export async function searchStudentsDirectory(query: string): Promise<PublicStudentDirectoryEntry[]> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new BackendError("Authentication required for student discovery.", 401, "UNAUTHORIZED");
  }

  const { data, error } = await supabase.rpc("search_students_by_attendly_id", {
    p_query: query,
  });

  if (error) {
    throw new BackendError(error.message, 400, "SEARCH_FAILED");
  }

  return (data ?? []) as PublicStudentDirectoryEntry[];
}

export async function getStudentSubjects(existingAuth?: {
  userId: string;
  supabase: SupabaseClient;
}): Promise<SubjectWithStats[]> {
  let supabase = existingAuth?.supabase;
  let userId = existingAuth?.userId;

  if (!supabase || !userId) {
    supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw new BackendError("Authentication required.", 401, "UNAUTHORIZED");
    userId = user.id;
  }

  const [subjectsRes, logsRes] = await Promise.all([
    supabase
      .from("subjects")
      .select(SUBJECT_COLUMNS)
      .eq("student_id", userId)
      .order("created_at", { ascending: true }),
    supabase
      .from("attendance_logs")
      .select(ATTENDANCE_LOG_COLUMNS)
      .eq("student_id", userId)
      .order("created_at", { ascending: false }),
  ]);

  if (subjectsRes.error) throw mapPgError(subjectsRes.error);
  if (logsRes.error) throw mapPgError(logsRes.error);

  return buildSubjectsWithStats(subjectsRes.data ?? [], logsRes.data ?? []);
}

export async function addStudentSubject(payload: {
  code: string;
  name: string;
  target_percentage?: number;
}) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new BackendError("Authentication required.", 401, "UNAUTHORIZED");

  const code = payload.code.trim().toUpperCase();
  const name = payload.name.trim();
  const target = Number(payload.target_percentage ?? 75);

  if (!code || !name) {
    throw new BackendError("Subject code and name are required.", 400, "VALIDATION_ERROR");
  }
  if (!Number.isInteger(target) || target < 1 || target > 100) {
    throw new BackendError("Target percentage must be between 1 and 100.", 400, "VALIDATION_ERROR");
  }

  const { data, error } = await supabase
    .from("subjects")
    .insert({
      student_id: user.id,
      code,
      name,
      target_percentage: target,
    })
    .select(SUBJECT_COLUMNS)
    .single();

  if (error) throw mapPgError(error);
  return data;
}

export async function logStudentAttendance(payload: {
  subject_id: string;
  status: AttendanceStatus;
  session_date?: string;
  notes?: string | null;
}) {
  const parsed = attendanceLogCreateSchema.safeParse(payload);
  if (!parsed.success) {
    throw new BackendError(
      parsed.error.issues[0]?.message ?? "Invalid attendance record.",
      400,
      "VALIDATION_ERROR"
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new BackendError("Authentication required.", 401, "UNAUTHORIZED");

  const input = parsed.data;
  const targetDate = input.session_date || new Date().toISOString().slice(0, 10);

  // Prevent duplicate attendance records for the same student, subject, and date.
  const { data: existingRows, error: existingErr } = await supabase
    .from("attendance_logs")
    .select(ATTENDANCE_LOG_COLUMNS)
    .eq("student_id", user.id)
    .eq("subject_id", input.subject_id)
    .eq("session_date", targetDate)
    .limit(1);

  if (existingErr) throw mapPgError(existingErr);

  const existing = existingRows?.[0];
  if (existing) {
    if (existing.status === input.status) {
      throw new BackendError(
        `Attendance for ${targetDate} is already marked as ${input.status}.`,
        409,
        "DUPLICATE_ATTENDANCE"
      );
    }

    const { data: updated, error: updateErr } = await supabase
      .from("attendance_logs")
      .update({
        status: input.status,
        notes: input.notes !== undefined ? input.notes : existing.notes,
      })
      .eq("id", existing.id)
      .eq("student_id", user.id)
      .select(ATTENDANCE_LOG_COLUMNS)
      .single();

    if (updateErr || !updated) {
      throw mapPgError(updateErr ?? { message: "Unable to update attendance record." });
    }

    return {
      log: updated,
      action: "updated" as const,
      previous_status: existing.status as AttendanceStatus,
    };
  }

  const { data, error } = await supabase
    .from("attendance_logs")
    .insert({
      student_id: user.id,
      subject_id: input.subject_id,
      status: input.status,
      session_date: targetDate,
      notes: input.notes ?? null,
    })
    .select(ATTENDANCE_LOG_COLUMNS)
    .single();

  if (error) throw mapPgError(error);
  return {
    log: data,
    action: "created" as const,
    previous_status: null,
  };
}

export async function updateStudentAttendanceLog(rawBody: Record<string, unknown>) {
  const parsed = attendanceLogUpdateSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new BackendError(
      parsed.error.issues[0]?.message ?? "Invalid attendance update.",
      400,
      "VALIDATION_ERROR"
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new BackendError("Authentication required.", 401, "UNAUTHORIZED");

  const input = parsed.data;
  const { data, error } = await supabase
    .from("attendance_logs")
    .update({
      status: input.status,
      notes: input.notes ?? null,
    })
    .eq("id", input.id)
    .eq("student_id", user.id)
    .select(ATTENDANCE_LOG_COLUMNS)
    .single();

  if (error || !data) {
    throw error
      ? mapPgError(error)
      : new BackendError("Attendance record not found.", 404, "NOT_FOUND");
  }

  return data;
}

export async function deleteStudentAttendanceLog(logId: string): Promise<void> {
  if (!logId || !/^[0-9a-f-]{36}$/i.test(logId)) {
    throw new BackendError("Valid attendance log ID is required.", 400, "VALIDATION_ERROR");
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new BackendError("Authentication required.", 401, "UNAUTHORIZED");

  const { data, error } = await supabase
    .from("attendance_logs")
    .delete()
    .eq("id", logId)
    .eq("student_id", user.id)
    .select("id")
    .single();

  if (error || !data) {
    throw error
      ? mapPgError(error)
      : new BackendError("Attendance record not found.", 404, "NOT_FOUND");
  }
}

export async function getCalendarPageData(): Promise<{
  subjects: SubjectRecord[];
  logs: AttendanceLogRecord[];
}> {
  const auth = await getRequestAuthContext();
  if (!auth.configured || !auth.userId || !auth.supabase) {
    return { subjects: [], logs: [] };
  }

  const [subjectsRes, logsRes] = await Promise.all([
    auth.supabase
      .from("subjects")
      .select(SUBJECT_COLUMNS)
      .eq("student_id", auth.userId)
      .order("created_at", { ascending: true }),
    auth.supabase
      .from("attendance_logs")
      .select(ATTENDANCE_LOG_COLUMNS)
      .eq("student_id", auth.userId)
      .order("session_date", { ascending: false })
      .order("created_at", { ascending: false }),
  ]);

  if (subjectsRes.error) throw mapPgError(subjectsRes.error);
  if (logsRes.error) throw mapPgError(logsRes.error);

  const subjects = (subjectsRes.data ?? []) as SubjectRecord[];
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));

  const logs: AttendanceLogRecord[] = (logsRes.data ?? []).map((row) => {
    const subj = subjectMap.get(row.subject_id);
    const normalizedStatus: AttendanceStatus =
      row.status === "absent"
        ? "absent"
        : row.status === "holiday"
        ? "holiday"
        : "present";
    return {
      id: row.id,
      subject_id: row.subject_id,
      subject_code: subj?.code ?? "SUB",
      subject_name: subj?.name ?? "Unknown Subject",
      session_date: row.session_date,
      status: normalizedStatus,
      notes: row.notes ?? null,
      created_at: row.created_at,
    };
  });

  return { subjects, logs };
}

function normalizeTimetableRow(row: {
  id: string;
  student_id: string;
  weekday: number;
  subject_id: string | null;
  subject_name: string;
  entry_type: string;
  faculty_name: string | null;
  classroom: string | null;
  start_time: string;
  end_time: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}): TimetableEntry {
  return {
    ...row,
    entry_type: row.entry_type === "break" ? "break" : "class",
    start_time: normalizeTimeHHMM(row.start_time),
    end_time: normalizeTimeHHMM(row.end_time),
  };
}

export async function getTimetablePageData(): Promise<{
  subjects: SubjectRecord[];
  entries: TimetableEntry[];
}> {
  const auth = await getRequestAuthContext();
  if (!auth.configured || !auth.userId || !auth.supabase) {
    return { subjects: [], entries: [] };
  }

  const [subjectsRes, entriesRes] = await Promise.all([
    auth.supabase
      .from("subjects")
      .select(SUBJECT_COLUMNS)
      .eq("student_id", auth.userId)
      .order("created_at", { ascending: true }),
    auth.supabase
      .from("timetable_entries")
      .select(TIMETABLE_COLUMNS)
      .eq("student_id", auth.userId)
      .order("weekday", { ascending: true })
      .order("start_time", { ascending: true }),
  ]);

  if (subjectsRes.error) throw mapPgError(subjectsRes.error);
  if (entriesRes.error) throw mapPgError(entriesRes.error);

  return {
    subjects: (subjectsRes.data ?? []) as SubjectRecord[],
    entries: sortTimetableEntries((entriesRes.data ?? []).map(normalizeTimetableRow)),
  };
}

export async function getStudentTimetableEntries(): Promise<TimetableEntry[]> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new BackendError("Authentication required.", 401, "UNAUTHORIZED");

  const { data, error } = await supabase
    .from("timetable_entries")
    .select(TIMETABLE_COLUMNS)
    .eq("student_id", user.id)
    .order("weekday", { ascending: true })
    .order("start_time", { ascending: true });

  if (error) throw mapPgError(error);
  return sortTimetableEntries((data ?? []).map(normalizeTimetableRow));
}

export async function createTimetableEntriesBatch(
  rawEntries: Record<string, unknown>[]
): Promise<{
  created: TimetableEntry[];
  failed: Array<{ index: number; error: string }>;
}> {
  if (!Array.isArray(rawEntries) || rawEntries.length === 0) {
    throw new BackendError("At least one timetable entry is required.", 400, "VALIDATION_ERROR");
  }
  if (rawEntries.length > 100) {
    throw new BackendError("Cannot import more than 100 rows in a single batch.", 400, "VALIDATION_ERROR");
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new BackendError("Authentication required.", 401, "UNAUTHORIZED");

  const { data: existingRows, error: existingErr } = await supabase
    .from("timetable_entries")
    .select(TIMETABLE_COLUMNS)
    .eq("student_id", user.id);

  if (existingErr) throw mapPgError(existingErr);

  const pool = (existingRows ?? []).map(normalizeTimetableRow);
  const validPayloads: Array<{
    index: number;
    row: {
      student_id: string;
      weekday: number;
      subject_id: string | null;
      subject_name: string;
      entry_type: "class" | "break";
      faculty_name: string | null;
      classroom: string | null;
      start_time: string;
      end_time: string;
      notes: string | null;
    };
  }> = [];
  const failed: Array<{ index: number; error: string }> = [];

  for (let i = 0; i < rawEntries.length; i += 1) {
    const raw = rawEntries[i]!;
    const parsed = timetableEntrySchema.safeParse(raw);
    if (!parsed.success) {
      failed.push({
        index: i,
        error: parsed.error.issues[0]?.message ?? "Invalid timetable entry.",
      });
      continue;
    }

    const input = parsed.data;
    const overlap = findOverlappingTimetableEntry(input, pool);
    if (overlap) {
      failed.push({
        index: i,
        error: `Overlaps with "${overlap.subject_name}" (${overlap.start_time}–${overlap.end_time}).`,
      });
      continue;
    }

    const candidateRow = {
      student_id: user.id,
      weekday: input.weekday,
      subject_id: input.entry_type === "break" ? null : input.subject_id,
      subject_name: input.subject_name,
      entry_type: input.entry_type,
      faculty_name: input.entry_type === "break" ? null : input.faculty_name,
      classroom: input.classroom,
      start_time: input.start_time,
      end_time: input.end_time,
      notes: input.notes,
    };

    // Reserve inside in-memory pool so intra-batch overlaps are also rejected
    pool.push({
      ...candidateRow,
      id: `batch-${i}`,
      created_at: "",
      updated_at: "",
    });
    validPayloads.push({ index: i, row: candidateRow });
  }

  if (validPayloads.length === 0) {
    return { created: [], failed };
  }

  const { data: insertedRows, error: insertErr } = await supabase
    .from("timetable_entries")
    .insert(validPayloads.map((v) => v.row))
    .select(TIMETABLE_COLUMNS);

  if (insertErr) {
    throw mapPgError(insertErr);
  }

  return {
    created: sortTimetableEntries((insertedRows ?? []).map(normalizeTimetableRow)),
    failed,
  };
}

export async function createTimetableEntry(
  rawBody: Record<string, unknown>
): Promise<TimetableEntry> {
  const parsed = timetableEntrySchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new BackendError(
      parsed.error.issues[0]?.message ?? "Invalid timetable entry.",
      400,
      "VALIDATION_ERROR",
      parsed.error.flatten().fieldErrors as Record<string, string[]>
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new BackendError("Authentication required.", 401, "UNAUTHORIZED");

  const input = parsed.data;

  // Check same-day overlap before insert
  const { data: sameDayRows, error: sameDayErr } = await supabase
    .from("timetable_entries")
    .select(TIMETABLE_COLUMNS)
    .eq("student_id", user.id)
    .eq("weekday", input.weekday);

  if (sameDayErr) throw mapPgError(sameDayErr);

  const overlap = findOverlappingTimetableEntry(
    input,
    (sameDayRows ?? []).map(normalizeTimetableRow)
  );
  if (overlap) {
    throw new BackendError(
      `Overlaps with "${overlap.subject_name}" (${overlap.start_time}–${overlap.end_time}).`,
      409,
      "OVERLAPPING_CLASS"
    );
  }

  const { data, error } = await supabase
    .from("timetable_entries")
    .insert({
      student_id: user.id,
      weekday: input.weekday,
      subject_id: input.entry_type === "break" ? null : input.subject_id,
      subject_name: input.subject_name,
      entry_type: input.entry_type,
      faculty_name: input.entry_type === "break" ? null : input.faculty_name,
      classroom: input.classroom,
      start_time: input.start_time,
      end_time: input.end_time,
      notes: input.notes,
    })
    .select(TIMETABLE_COLUMNS)
    .single();

  if (error || !data) {
    const msg = error?.message ?? "Unable to create timetable entry.";
    if (msg.toLowerCase().includes("overlap")) {
      throw new BackendError(msg, 409, "OVERLAPPING_CLASS");
    }
    throw mapPgError(error ?? { message: msg });
  }

  return normalizeTimetableRow(data);
}

export async function updateTimetableEntry(
  rawBody: Record<string, unknown>
): Promise<TimetableEntry> {
  const id = typeof rawBody.id === "string" ? rawBody.id.trim() : "";
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
    throw new BackendError("Valid timetable entry ID is required.", 400, "VALIDATION_ERROR");
  }

  const parsed = timetableEntrySchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new BackendError(
      parsed.error.issues[0]?.message ?? "Invalid timetable entry.",
      400,
      "VALIDATION_ERROR",
      parsed.error.flatten().fieldErrors as Record<string, string[]>
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new BackendError("Authentication required.", 401, "UNAUTHORIZED");

  const input = parsed.data;

  const { data: sameDayRows, error: sameDayErr } = await supabase
    .from("timetable_entries")
    .select(TIMETABLE_COLUMNS)
    .eq("student_id", user.id)
    .eq("weekday", input.weekday);

  if (sameDayErr) throw mapPgError(sameDayErr);

  const overlap = findOverlappingTimetableEntry(
    input,
    (sameDayRows ?? []).map(normalizeTimetableRow),
    id
  );
  if (overlap) {
    throw new BackendError(
      `Overlaps with "${overlap.subject_name}" (${overlap.start_time}–${overlap.end_time}).`,
      409,
      "OVERLAPPING_CLASS"
    );
  }

  const { data, error } = await supabase
    .from("timetable_entries")
    .update({
      weekday: input.weekday,
      subject_id: input.entry_type === "break" ? null : input.subject_id,
      subject_name: input.subject_name,
      entry_type: input.entry_type,
      faculty_name: input.entry_type === "break" ? null : input.faculty_name,
      classroom: input.classroom,
      start_time: input.start_time,
      end_time: input.end_time,
      notes: input.notes,
    })
    .eq("id", id)
    .eq("student_id", user.id)
    .select(TIMETABLE_COLUMNS)
    .single();

  if (error || !data) {
    const msg = error?.message ?? "Timetable entry not found.";
    if (msg.toLowerCase().includes("overlap")) {
      throw new BackendError(msg, 409, "OVERLAPPING_CLASS");
    }
    throw error
      ? mapPgError(error)
      : new BackendError("Timetable entry not found.", 404, "NOT_FOUND");
  }

  return normalizeTimetableRow(data);
}

export async function deleteTimetableEntry(entryId: string): Promise<void> {
  if (!entryId || !/^[0-9a-f-]{36}$/i.test(entryId)) {
    throw new BackendError("Valid timetable entry ID is required.", 400, "VALIDATION_ERROR");
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new BackendError("Authentication required.", 401, "UNAUTHORIZED");

  const { data, error } = await supabase
    .from("timetable_entries")
    .delete()
    .eq("id", entryId)
    .eq("student_id", user.id)
    .select("id")
    .single();

  if (error || !data) {
    throw error
      ? mapPgError(error)
      : new BackendError("Timetable entry not found.", 404, "NOT_FOUND");
  }
}
