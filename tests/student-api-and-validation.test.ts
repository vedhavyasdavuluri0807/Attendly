import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildCollegeRollKey,
  hasImmutableFieldMutation,
  normalizeCollegeName,
  normalizeRollNumber,
  registrationSchema,
  validateRollNumberFormat,
} from "@/lib/validation";

const mockSignUp = vi.fn();
const mockSignInWithPassword = vi.fn();
const mockSignOut = vi.fn();
const mockGetUser = vi.fn();
const mockRpc = vi.fn();
const mockFrom = vi.fn();
const mockAdminFrom = vi.fn();

vi.mock("@/lib/supabase/config", () => ({
  getMissingSupabasePublicEnvVars: () => [],
  isSupabaseConfigured: () => true,
  getSupabasePublicConfig: () => ({
    url: "https://example.supabase.co",
    anonKey: "anon-key",
  }),
  hasServiceRoleKey: () => Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      signUp: mockSignUp,
      signInWithPassword: mockSignInWithPassword,
      signOut: mockSignOut,
      getUser: mockGetUser,
    },
    rpc: mockRpc,
    from: mockFrom,
  }),
  createSupabaseAdminClient: () => ({
    from: mockAdminFrom,
  }),
}));

import {
  registerStudentAccount,
  searchStudentsDirectory,
  updateAuthenticatedProfile,
} from "@/lib/backend/student-service";
import { BackendError } from "@/lib/backend/http";

function makeRegistrationInput(overrides: Record<string, unknown> = {}) {
  return {
    full_name: "Aarav Sharma",
    college_roll_number: "21BCE1042",
    email: "aarav@vit.ac.in",
    college_name: "Vellore Institute of Technology",
    course: "B.Tech",
    branch: "Computer Science",
    batch_year: 2024,
    current_semester: 3,
    password: "StrongPassword123!",
    confirm_password: "StrongPassword123!",
    phone_number: "+91 98765 43210",
    ...overrides,
  };
}

describe("Server backend, validation, immutability, and Vercel readiness", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  it("normalizes college roll numbers and scopes uniqueness keys per college", () => {
    expect(normalizeRollNumber("  21bce1042 ")).toBe("21BCE1042");
    expect(normalizeCollegeName("  Vellore   Institute  of Technology ")).toBe(
      "Vellore Institute of Technology"
    );

    const sameCollege1 = buildCollegeRollKey("VIT Vellore", "21BCE1042");
    const sameCollege2 = buildCollegeRollKey("  vit   vellore ", " 21bce1042 ");
    const diffCollege = buildCollegeRollKey("NIT Trichy", "21BCE1042");

    expect(sameCollege1).toBe(sameCollege2);
    expect(sameCollege1).not.toBe(diffCollege);
  });

  it("validates registration fields, password match, and roll number format", () => {
    expect(registrationSchema.safeParse(makeRegistrationInput()).success).toBe(true);
    expect(
      registrationSchema.safeParse(makeRegistrationInput({ confirm_password: "MismatchPassword" }))
        .success
    ).toBe(false);
    expect(validateRollNumberFormat("!").valid).toBe(false);
    expect(validateRollNumberFormat("21BCE1042").valid).toBe(true);
  });

  it("strips any client-supplied attendly_id and calls auth.signUp with verification callback", async () => {
    mockSignUp.mockResolvedValue({
      data: {
        user: { id: "11111111-1111-1111-1111-111111111111" },
        session: null,
      },
      error: null,
    });

    const result = await registerStudentAccount(
      makeRegistrationInput({ attendly_id: "ATD-SPOOFD", id: "fake-uuid" }),
      "https://attendly.vercel.app"
    );

    expect(result.requiresEmailVerification).toBe(true);
    expect(mockSignUp).toHaveBeenCalledTimes(1);
    const arg = mockSignUp.mock.calls[0]![0];
    expect(arg.options.emailRedirectTo).toBe("https://attendly.vercel.app/auth/callback");
    expect(arg.options.data).not.toHaveProperty("attendly_id");
    expect(arg.options.data).not.toHaveProperty("id");
    expect(arg.options.data.college_roll_number).toBe("21BCE1042");
  });

  it("checks duplicate roll number within the same college when service-role key is present", async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
    const rollLimitMock = vi.fn().mockResolvedValue({ data: [{ id: "existing-id" }], error: null });
    const ilikeRollMock = vi.fn().mockReturnValue({ limit: rollLimitMock });
    const ilikeCollegeMock = vi.fn().mockReturnValue({ ilike: ilikeRollMock });
    const emailLimitMock = vi.fn().mockResolvedValue({ data: [], error: null });
    const eqEmailMock = vi.fn().mockReturnValue({ limit: emailLimitMock });
    const selectMock = vi.fn().mockReturnValue({ ilike: ilikeCollegeMock, eq: eqEmailMock });
    mockAdminFrom.mockReturnValue({ select: selectMock });

    await expect(
      registerStudentAccount(makeRegistrationInput())
    ).rejects.toMatchObject({
      status: 409,
      code: "DUPLICATE_ROLL_NUMBER",
    });
    expect(mockSignUp).not.toHaveBeenCalled();
  });

  it("blocks attempts to mutate attendly_id, primary id, or password in profile updates", async () => {
    expect(hasImmutableFieldMutation({ attendly_id: "ATD-HACKED" })).toContain("immutable");
    expect(hasImmutableFieldMutation({ id: "other-id" })).toContain("UUID");
    expect(hasImmutableFieldMutation({ password: "secret" })).toContain("Passwords");

    await expect(
      updateAuthenticatedProfile({
        ...makeRegistrationInput(),
        attendly_id: "ATD-HACKED",
      })
    ).rejects.toMatchObject({
      status: 403,
      code: "IMMUTABLE_FIELD",
    });

    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("requires authentication for Attendly ID discovery and calls RPC", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
    mockRpc.mockResolvedValue({
      data: [
        {
          id: "user-2",
          attendly_id: "ATD-7K92X4",
          full_name: "Priya Nair",
          college_name: "VIT",
          course: "B.Tech",
          branch: "CSE",
          batch_year: 2024,
          current_semester: 4,
          avatar_url: null,
        },
      ],
      error: null,
    });

    const students = await searchStudentsDirectory("ATD-7K92X4");
    expect(mockRpc).toHaveBeenCalledWith("search_students_by_attendly_id", {
      p_query: "ATD-7K92X4",
    });
    expect(students).toHaveLength(1);
    expect(students[0]!.attendly_id).toBe("ATD-7K92X4");

    mockGetUser.mockResolvedValue({ data: { user: null } });
    await expect(searchStudentsDirectory("ATD-7K92X4")).rejects.toBeInstanceOf(BackendError);
  });

  it("keeps .env.example free of real credentials and preserves Next.js Vercel server config", () => {
    const envExample = fs.readFileSync(path.join(process.cwd(), ".env.example"), "utf8");
    expect(envExample).not.toContain("ncdgpqxhtroymzzvbbii");
    expect(envExample).not.toContain("sb_publishable_");

    const nextConfig = fs.readFileSync(path.join(process.cwd(), "next.config.ts"), "utf8");
    expect(nextConfig).not.toContain('output: "export"');
    expect(nextConfig).not.toContain("basePath");

    expect(fs.existsSync(path.join(process.cwd(), "src/app/api/auth/register/route.ts"))).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), "src/app/api/auth/login/route.ts"))).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), "src/app/api/profile/route.ts"))).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), "src/app/api/students/discover/route.ts"))).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), "src/app/api/attendance/route.ts"))).toBe(true);
  });
});
