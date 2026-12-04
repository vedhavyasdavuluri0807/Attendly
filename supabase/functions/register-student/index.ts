import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ROLL_NUMBER_REGEX = /^[A-Za-z0-9][A-Za-z0-9/_.-]{0,30}[A-Za-z0-9]$/;
const PHONE_REGEX = /^\+?[0-9\s\-()]{7,20}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function jsonResponse(body: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function normalizeCollegeName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

function normalizeRollNumber(raw: string): string {
  return raw.trim().toUpperCase();
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed.", code: "METHOD_NOT_ALLOWED" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return jsonResponse(
      { error: "Supabase Edge Function environment is not configured.", code: "CONFIG_ERROR" },
      500
    );
  }

  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON payload.", code: "INVALID_JSON" }, 400);
  }

  // Never trust client-supplied Attendly ID or UUID
  const fullName = String(payload.full_name ?? "").trim();
  const rollNumber = normalizeRollNumber(String(payload.college_roll_number ?? ""));
  const email = String(payload.email ?? "").trim().toLowerCase();
  const collegeName = normalizeCollegeName(String(payload.college_name ?? ""));
  const course = String(payload.course ?? "").trim();
  const branch = String(payload.branch ?? "").trim();
  const batchYear = Number(payload.batch_year);
  const currentSemester = Number(payload.current_semester);
  const password = String(payload.password ?? "");
  const confirmPassword = String(payload.confirm_password ?? "");
  const phoneRaw = payload.phone_number ? String(payload.phone_number).trim() : "";
  const phoneNumber = phoneRaw.length > 0 ? phoneRaw : null;
  const emailRedirectTo = payload.email_redirect_to
    ? String(payload.email_redirect_to).trim()
    : undefined;

  if (fullName.length < 2 || fullName.length > 120) {
    return jsonResponse({ error: "Full name must be between 2 and 120 characters.", code: "VALIDATION_ERROR" }, 400);
  }
  if (rollNumber.length < 2 || rollNumber.length > 32 || !ROLL_NUMBER_REGEX.test(rollNumber)) {
    return jsonResponse({ error: "Invalid College Roll Number format.", code: "VALIDATION_ERROR" }, 400);
  }
  if (!EMAIL_REGEX.test(email)) {
    return jsonResponse({ error: "Please enter a valid email address.", code: "VALIDATION_ERROR" }, 400);
  }
  if (collegeName.length < 2 || collegeName.length > 160) {
    return jsonResponse({ error: "College name must be between 2 and 160 characters.", code: "VALIDATION_ERROR" }, 400);
  }
  if (course.length < 1 || course.length > 80) {
    return jsonResponse({ error: "Course is required.", code: "VALIDATION_ERROR" }, 400);
  }
  if (branch.length < 1 || branch.length > 120) {
    return jsonResponse({ error: "Branch / Specialization is required.", code: "VALIDATION_ERROR" }, 400);
  }
  if (!Number.isInteger(batchYear) || batchYear < 1990 || batchYear > 2100) {
    return jsonResponse({ error: "Batch / Admission year must be between 1990 and 2100.", code: "VALIDATION_ERROR" }, 400);
  }
  if (!Number.isInteger(currentSemester) || currentSemester < 1 || currentSemester > 12) {
    return jsonResponse({ error: "Current semester must be between 1 and 12.", code: "VALIDATION_ERROR" }, 400);
  }
  if (password.length < 8 || password.length > 128) {
    return jsonResponse({ error: "Password must be between 8 and 128 characters.", code: "VALIDATION_ERROR" }, 400);
  }
  if (password !== confirmPassword) {
    return jsonResponse({ error: "Passwords do not match.", code: "VALIDATION_ERROR" }, 400);
  }
  if (phoneNumber !== null && !PHONE_REGEX.test(phoneNumber)) {
    return jsonResponse({ error: "Invalid phone number format.", code: "VALIDATION_ERROR" }, 400);
  }

  // Service-role admin client stays strictly inside this Edge Function
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // 1. Prevent duplicate College Roll Number within the same college (case-insensitive)
  const { data: existingRoll, error: rollCheckErr } = await adminClient
    .from("profiles")
    .select("id")
    .ilike("college_name", collegeName)
    .ilike("college_roll_number", rollNumber)
    .limit(1);

  if (rollCheckErr) {
    return jsonResponse({ error: "Unable to verify roll number uniqueness.", code: "DATABASE_ERROR" }, 500);
  }

  if (existingRoll && existingRoll.length > 0) {
    return jsonResponse(
      {
        error: `College Roll Number "${rollNumber}" is already registered for ${collegeName}.`,
        code: "DUPLICATE_ROLL_NUMBER",
      },
      409
    );
  }

  // 2. Prevent duplicate email before Auth signup
  const { data: existingEmail } = await adminClient
    .from("profiles")
    .select("id")
    .eq("email", email)
    .limit(1);

  if (existingEmail && existingEmail.length > 0) {
    return jsonResponse(
      { error: "An account with this email address already exists.", code: "EMAIL_EXISTS" },
      409
    );
  }

  // 3. Create Supabase Auth user with signUp so email verification is dispatched
  // and PostgreSQL handle_new_user() trigger generates & reserves the Attendly ID.
  const anonClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: signUpData, error: signUpError } = await anonClient.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo,
      data: {
        full_name: fullName,
        college_roll_number: rollNumber,
        college_name: collegeName,
        course,
        branch,
        batch_year: batchYear,
        current_semester: currentSemester,
        phone_number: phoneNumber,
        email,
      },
    },
  });

  if (signUpError) {
    const msg = signUpError.message || "Registration failed.";
    if (msg.toLowerCase().includes("already") || msg.includes("23505")) {
      return jsonResponse(
        { error: "Email or College Roll Number at this college is already registered.", code: "CONFLICT" },
        409
      );
    }
    return jsonResponse({ error: msg, code: "SIGNUP_FAILED" }, 400);
  }

  if (!signUpData.user) {
    return jsonResponse({ error: "Registration did not create a user.", code: "SIGNUP_FAILED" }, 400);
  }

  return jsonResponse(
    {
      userId: signUpData.user.id,
      requiresEmailVerification: !signUpData.session,
      sessionCreated: Boolean(signUpData.session),
    },
    201
  );
});
