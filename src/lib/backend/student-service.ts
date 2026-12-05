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
import {
  hasImmutableFieldMutation,
  normalizeCollegeName,
  normalizeEmail,
  normalizeRollNumber,
  profileUpdateSchema,
  registrationSchema,
} from "@/lib/validation";
import type {
  AttendanceStatus,
  PublicStudentDirectoryEntry,
  StudentProfile,
  SubjectWithStats,
} from "@/types/student";

const PROFILE_COLUMNS =
  "id, attendly_id, college_roll_number, email, full_name, college_name, course, branch, batch_year, current_semester, phone_number, avatar_url, created_at, updated_at";
const SUBJECT_COLUMNS = "id, student_id, code, name, target_percentage";
const ATTENDANCE_LOG_COLUMNS = "id, subject_id, session_date, status, created_at";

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
    if (msg.includes("email")) {
      return new BackendError("An account with this email address already exists.", 409, "EMAIL_EXISTS");
    }
    return new BackendError("Duplicate record conflict.", 409, "CONFLICT");
  }
  return new BackendError(msg, 400, "DATABASE_ERROR");
}

function buildSubjectsWithStats(
  subjects: Array<{
    id: string;
    student_id: string;
    code: string;
    name: string;
    target_percentage: number;
  }>,
  logs: Array<{
    id: string;
    subject_id: string;
    session_date: string;
    status: string;
  }>
): SubjectWithStats[] {
  const logsBySubject = new Map<
    string,
    Array<{ id: string; session_date: string; status: AttendanceStatus }>
  >();

  for (const log of logs) {
    let list = logsBySubject.get(log.subject_id);
    if (!list) {
      list = [];
      logsBySubject.set(log.subject_id, list);
    }
    list.push({
      id: log.id,
      session_date: log.session_date,
      status: log.status as AttendanceStatus,
    });
  }

  return subjects.map((subject) => {
    const subjLogs = logsBySubject.get(subject.id) ?? [];
    let attended = 0;
    let absent = 0;
    for (const l of subjLogs) {
      if (l.status === "present") attended += 1;
      else if (l.status === "absent") absent += 1;
    }
    const total_held = attended + absent;
    const percentage = total_held > 0 ? Math.round((attended / total_held) * 100) : 100;

    return {
      id: subject.id,
      student_id: subject.student_id,
      code: subject.code,
      name: subject.name,
      target_percentage: subject.target_percentage,
      attended,
      total_held,
      percentage,
      recent_logs: subjLogs.slice(0, 5),
    };
  });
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
}) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new BackendError("Authentication required.", 401, "UNAUTHORIZED");

  if (!["present", "absent", "cancelled"].includes(payload.status)) {
    throw new BackendError("Invalid attendance status.", 400, "VALIDATION_ERROR");
  }

  const { data, error } = await supabase
    .from("attendance_logs")
    .insert({
      student_id: user.id,
      subject_id: payload.subject_id,
      status: payload.status,
      session_date: payload.session_date || new Date().toISOString().slice(0, 10),
    })
    .select(ATTENDANCE_LOG_COLUMNS)
    .single();

  if (error) throw mapPgError(error);
  return data;
}
