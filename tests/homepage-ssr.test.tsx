// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const mockCookiesGetAll = vi.fn();
const mockRedirect = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});
const mockGetUser = vi.fn();
const mockProfileSingle = vi.fn();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: mockCookiesGetAll,
  }),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => mockRedirect(url),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/",
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      getUser: mockGetUser,
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          single: mockProfileSingle,
        }),
      }),
    }),
  }),
  createSupabaseAdminClient: () => ({}),
}));

import HomePage from "@/app/page";
import DashboardPage from "@/app/dashboard/page";
import { getAuthenticatedSessionState } from "@/lib/backend/student-service";

describe("Homepage & SSR auth error handling", () => {
  const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const origKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";
    mockCookiesGetAll.mockReturnValue([]);
  });

  afterAll(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = origUrl;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = origKey;
  });

  it("renders HomePage without crashing and surfaces missing env vars when Supabase env is unset", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    const state = await getAuthenticatedSessionState();
    expect(state.configured).toBe(false);
    expect(state.missingEnvVars).toEqual([
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    ]);

    const jsx = await HomePage();
    render(jsx);

    expect(screen.getByText(/Track your attendance with a verified campus identity/i)).toBeInTheDocument();
    expect(screen.getByText(/Supabase environment variables required/i)).toBeInTheDocument();
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  it("renders HomePage cleanly for unauthenticated visitors without calling Supabase auth when no sb- cookie exists", async () => {
    mockCookiesGetAll.mockReturnValue([{ name: "other-cookie", value: "1" }]);

    const jsx = await HomePage();
    render(jsx);

    expect(screen.getByText(/Create Student Account/i)).toBeInTheDocument();
    expect(mockGetUser).not.toHaveBeenCalled();
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  it("recovers safely without HTTP 500 when Supabase auth throws on a stale cookie", async () => {
    mockCookiesGetAll.mockReturnValue([{ name: "sb-proj-auth-token", value: "stale" }]);
    mockGetUser.mockRejectedValue(new Error("Auth failure"));

    const jsx = await HomePage();
    render(jsx);

    expect(screen.getByText(/Create Student Account/i)).toBeInTheDocument();
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  it("redirects authenticated users with a valid profile from HomePage to /dashboard", async () => {
    mockCookiesGetAll.mockReturnValue([{ name: "sb-proj-auth-token", value: "valid" }]);
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
    mockProfileSingle.mockResolvedValue({
      data: {
        id: "user-1",
        attendly_id: "ATD-7K92X4",
        college_roll_number: "21BCE1042",
        email: "aarav@vit.ac.in",
        full_name: "Aarav Sharma",
        college_name: "VIT",
        course: "B.Tech",
        branch: "CSE",
        batch_year: 2024,
        current_semester: 5,
        phone_number: null,
        avatar_url: null,
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      },
      error: null,
    });

    await expect(HomePage()).rejects.toThrow("NEXT_REDIRECT:/dashboard");
  });

  it("shows explicit error state on DashboardPage when authenticated user has no profile row", async () => {
    mockCookiesGetAll.mockReturnValue([{ name: "sb-proj-auth-token", value: "valid" }]);
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
    mockProfileSingle.mockResolvedValue({
      data: null,
      error: { message: "Could not find the table 'public.profiles' in the schema cache" },
    });

    const jsx = await DashboardPage();
    render(jsx);

    expect(screen.getByText(/Student profile unavailable/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Sign out/i })).toBeInTheDocument();
  });
});
