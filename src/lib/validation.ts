import { z } from "zod";

export const ROLL_NUMBER_REGEX = /^[A-Za-z0-9][A-Za-z0-9/_.-]{0,30}[A-Za-z0-9]$/;
export const PHONE_REGEX = /^\+?[0-9\s\-()]{7,20}$/;

export function normalizeCollegeName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

export function normalizeRollNumber(raw: string): string {
  return raw.trim().toUpperCase();
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function buildCollegeRollKey(collegeName: string, rollNumber: string): string {
  return `${normalizeCollegeName(collegeName).toLowerCase()}::${normalizeRollNumber(rollNumber).toLowerCase()}`;
}

export function validateRollNumberFormat(raw: string): { valid: boolean; error?: string; normalized: string } {
  const normalized = normalizeRollNumber(raw);
  if (normalized.length < 2 || normalized.length > 32) {
    return {
      valid: false,
      error: "College Roll Number must be between 2 and 32 characters.",
      normalized,
    };
  }
  if (!ROLL_NUMBER_REGEX.test(normalized)) {
    return {
      valid: false,
      error:
        "College Roll Number may contain letters, numbers, hyphens (-), slashes (/), underscores (_), and dots (.), and must start and end with a letter or number.",
      normalized,
    };
  }
  return { valid: true, normalized };
}

const optionalPhoneSchema = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((val) => (val && val.length > 0 ? val : null))
  .refine((val) => val === null || PHONE_REGEX.test(val), {
    message: "Phone number must be 7 to 20 digits and may include +, spaces, dashes, or parentheses.",
  });

const optionalAvatarSchema = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((val) => (val && val.length > 0 ? val : null))
  .refine(
    (val) =>
      val === null ||
      /^https?:\/\/.+/i.test(val) ||
      /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(val),
    { message: "Profile picture must be a valid image URL or uploaded PNG/JPEG/WebP image." }
  );

const rollNumberField = z
  .string({ required_error: "College Roll Number is required." })
  .transform((val) => normalizeRollNumber(val))
  .superRefine((val, ctx) => {
    const check = validateRollNumberFormat(val);
    if (!check.valid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: check.error ?? "Invalid College Roll Number.",
      });
    }
  });

export const baseProfileFieldsSchema = z.object({
  full_name: z
    .string({ required_error: "Full name is required." })
    .trim()
    .min(2, "Full name must be at least 2 characters.")
    .max(120, "Full name cannot exceed 120 characters."),
  college_roll_number: rollNumberField,
  college_name: z
    .string({ required_error: "College name is required." })
    .transform((val) => normalizeCollegeName(val))
    .refine((val) => val.length >= 2 && val.length <= 160, {
      message: "College name must be between 2 and 160 characters.",
    }),
  course: z
    .string({ required_error: "Course is required." })
    .trim()
    .min(1, "Course is required.")
    .max(80, "Course cannot exceed 80 characters."),
  branch: z
    .string({ required_error: "Branch / Specialization is required." })
    .trim()
    .min(1, "Branch / Specialization is required.")
    .max(120, "Branch / Specialization cannot exceed 120 characters."),
  batch_year: z.coerce
    .number({ invalid_type_error: "Batch / Admission year must be a valid year." })
    .int("Batch / Admission year must be a whole number.")
    .min(1990, "Batch / Admission year must be 1990 or later.")
    .max(2100, "Batch / Admission year must be 2100 or earlier."),
  current_semester: z.coerce
    .number({ invalid_type_error: "Current semester must be a number." })
    .int("Current semester must be a whole number.")
    .min(1, "Current semester must be between 1 and 12.")
    .max(12, "Current semester must be between 1 and 12."),
  phone_number: optionalPhoneSchema,
  avatar_url: optionalAvatarSchema,
});

export const registrationSchema = baseProfileFieldsSchema
  .extend({
    email: z
      .string({ required_error: "Email address is required." })
      .transform((val) => normalizeEmail(val))
      .refine((val) => z.string().email().safeParse(val).success, {
        message: "Please enter a valid email address.",
      }),
    password: z
      .string({ required_error: "Password is required." })
      .min(8, "Password must be at least 8 characters.")
      .max(128, "Password cannot exceed 128 characters."),
    confirm_password: z.string({ required_error: "Confirm password is required." }),
  })
  .refine((data) => data.password === data.confirm_password, {
    message: "Passwords do not match.",
    path: ["confirm_password"],
  });

export const profileUpdateSchema = baseProfileFieldsSchema;

export function hasImmutableFieldMutation(rawBody: Record<string, unknown>): string | null {
  if (Object.prototype.hasOwnProperty.call(rawBody, "attendly_id")) {
    return "Attendly ID is immutable and cannot be edited.";
  }
  if (Object.prototype.hasOwnProperty.call(rawBody, "id")) {
    return "Primary account UUID cannot be modified.";
  }
  if (Object.prototype.hasOwnProperty.call(rawBody, "password")) {
    return "Passwords cannot be updated or stored in the profile.";
  }
  return null;
}

export const attendanceStatusSchema = z.enum(["present", "absent", "holiday"], {
  errorMap: () => ({ message: "Attendance status must be present, absent, or holiday." }),
});

export const sessionDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Session date must use YYYY-MM-DD format.");

export const attendanceLogCreateSchema = z.object({
  subject_id: z.string().uuid("Valid subject ID is required."),
  status: attendanceStatusSchema,
  session_date: sessionDateSchema.optional(),
  notes: z
    .string()
    .trim()
    .max(300, "Notes cannot exceed 300 characters.")
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export const attendanceLogUpdateSchema = z.object({
  id: z.string().uuid("Valid attendance log ID is required."),
  status: attendanceStatusSchema,
  notes: z
    .string()
    .trim()
    .max(300, "Notes cannot exceed 300 characters.")
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

const HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

export const timetableEntrySchema = z
  .object({
    weekday: z.coerce
      .number({ invalid_type_error: "Weekday must be a number between 1 (Mon) and 6 (Sat)." })
      .int()
      .min(1, "Weekday must be between Monday (1) and Saturday (6).")
      .max(6, "Weekday must be between Monday (1) and Saturday (6)."),
    subject_id: z
      .string()
      .uuid("Invalid subject selection.")
      .optional()
      .nullable()
      .transform((v) => v ?? null),
    subject_name: z
      .string({ required_error: "Subject or break name is required." })
      .trim()
      .min(1, "Subject or break name is required.")
      .max(120, "Subject or break name cannot exceed 120 characters."),
    entry_type: z.enum(["class", "break"]).default("class"),
    faculty_name: z
      .string()
      .trim()
      .max(120, "Faculty name cannot exceed 120 characters.")
      .optional()
      .nullable()
      .transform((v) => (v && v.length > 0 ? v : null)),
    classroom: z
      .string()
      .trim()
      .max(60, "Classroom cannot exceed 60 characters.")
      .optional()
      .nullable()
      .transform((v) => (v && v.length > 0 ? v : null)),
    start_time: z
      .string({ required_error: "Start time is required." })
      .trim()
      .regex(HHMM_REGEX, "Start time must be in HH:MM format.")
      .transform((v) => v.slice(0, 5)),
    end_time: z
      .string({ required_error: "End time is required." })
      .trim()
      .regex(HHMM_REGEX, "End time must be in HH:MM format.")
      .transform((v) => v.slice(0, 5)),
    notes: z
      .string()
      .trim()
      .max(300, "Notes cannot exceed 300 characters.")
      .optional()
      .nullable()
      .transform((v) => (v && v.length > 0 ? v : null)),
  })
  .refine(
    (data) => {
      const [sh, sm] = data.start_time.split(":").map(Number);
      const [eh, em] = data.end_time.split(":").map(Number);
      return eh! * 60 + em! > sh! * 60 + sm!;
    },
    {
      message: "End time must be after start time.",
      path: ["end_time"],
    }
  );
