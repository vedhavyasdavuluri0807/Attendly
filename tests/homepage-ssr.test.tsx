// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const mockCookiesGetAll = vi.fn();
const mockRedirect = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});
const mockGetUser = vi.fn();
const mockProfileSingle = vi.fn();
const mockSubjectsOrder = vi.fn();
const mockLogsOrder = vi.fn();
const mockCreateServerClient = vi.fn();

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

vi.mock("@supabase/ssr", () => ({
  createServerClient: (...args: unknown[]) => mockCreateServerClient(...args),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      getUser: mockGetUser,
    },
    from: (table: string) => {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              single: mockProfileSingle,
            }),
          }),
        };
      }
      if (table === "subjects") {
        return {
          select: () => ({
            eq: () => ({
              order: mockSubjectsOrder,
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            order: mockLogsOrder,
          }),
        }),
      };
    },
  }),
  createSupabaseAdminClient: () => ({}),
}));

import HomePage from "@/app/page";
import DashboardPage from "@/app/(app)/dashboard/page";
import { middleware } from "@/middleware";
import { getAuthenticatedSessionState } from "@/lib/backend/student-service";

describe("Homepage, middleware fast-path, and parallel dashboard SSR", () => {
  const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const origKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";
    mockCookiesGetAll.mockReturnValue([]);
    mockCreateServerClient.mockReturnValue({
      auth: { getUser: mockGetUser },
    });
  });

  afterAll(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = origUrl;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = origKey;
  });

  it("renders HomePage statically without crashing and surfaces missing env vars when Supabase env is unset", () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    const jsx = HomePage();
    render(jsx);

    expect(screen.getByText(/Track your attendance with a verified campus identity/i)).toBeInTheDocument();
    expect(screen.getByText(/Supabase environment variables required/i)).toBeInTheDocument();
  });

  it("skips Supabase client creation in middleware for unauthenticated visitors without sb- cookie", async () => {
    const req = {
      nextUrl: new URL("https://attendly-in.vercel.app/"),
      cookies: { getAll: () => [] },
    } as unknown as NextRequest;
    const res = await middleware(req);

    expect(res.status).toBe(200);
    expect(mockCreateServerClient).not.toHaveBeenCalled();
    expect(mockGetUser).not.toHaveBeenCalled();
  });

  it("redirects authenticated users from / to /dashboard in middleware when sb- cookie is valid", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
    const nextUrl = Object.assign(new URL("https://attendly-in.vercel.app/"), {
      clone: () => new URL("https://attendly-in.vercel.app/"),
    });
    const req = {
      nextUrl,
      cookies: { getAll: () => [{ name: "sb-proj-auth-token", value: "valid" }] },
    } as unknown as NextRequest;

    const res = await middleware(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://attendly-in.vercel.app/dashboard");
  });

  it("recovers safely without HTTP 500 when Supabase auth throws on a stale cookie", async () => {
    mockCookiesGetAll.mockReturnValue([{ name: "sb-proj-auth-token", value: "stale" }]);
    mockGetUser.mockRejectedValue(new Error("Auth failure"));

    const state = await getAuthenticatedSessionState();
    expect(state.profile).toBeNull();
    expect(state.errorMessage).toBe("Auth failure");
  });

  it("loads DashboardPage profile, subjects, and logs in parallel with a single auth.getUser call", async () => {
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
    mockSubjectsOrder.mockResolvedValue({
      data: [
        { id: "sub-1", student_id: "user-1", code: "CS301", name: "OS", target_percentage: 75 },
      ],
      error: null,
    });
    mockLogsOrder.mockResolvedValue({
      data: [{ id: "log-1", subject_id: "sub-1", session_date: "2026-12-04", status: "present" }],
      error: null,
    });

    const jsx = await DashboardPage();
    render(jsx);

    expect(mockGetUser).toHaveBeenCalledTimes(1);
    expect(screen.getByText("OS")).toBeInTheDocument();
    expect(screen.getByTestId("attendly-id-value")).toHaveTextContent("ATD-7K92X4");
  });

  it("skips redundant getUser in middleware on /dashboard when access token exp is still fresh", async () => {
    const payload = Buffer.from(
      JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 1800 })
    ).toString("base64url");
    const cookieVal = `base64-${Buffer.from(
      JSON.stringify({ access_token: `hdr.${payload}.sig`, refresh_token: "rt" })
    ).toString("base64")}`;

    const req = {
      nextUrl: new URL("https://attendly-in.vercel.app/dashboard"),
      cookies: {
        getAll: () => [{ name: "sb-ncdgpqxhtroymzzvbbii-auth-token", value: cookieVal }],
      },
    } as unknown as NextRequest;

    const res = await middleware(req);
    expect(res.status).toBe(200);
    expect(mockCreateServerClient).not.toHaveBeenCalled();
    expect(mockGetUser).not.toHaveBeenCalled();
  });

  it("forces middleware auth refresh when JWT access token is expired or malformed", async () => {
    const expiredPayload = Buffer.from(
      JSON.stringify({ exp: Math.floor(Date.now() / 1000) - 60 })
    ).toString("base64url");
    const expiredCookie = `base64-${Buffer.from(
      JSON.stringify({ access_token: `hdr.${expiredPayload}.sig`, refresh_token: "rt" })
    ).toString("base64")}`;

    mockGetUser.mockResolvedValue({ data: { user: null } });
    const req = {
      nextUrl: new URL("https://attendly-in.vercel.app/dashboard"),
      cookies: {
        getAll: () => [{ name: "sb-ncdgpqxhtroymzzvbbii-auth-token", value: expiredCookie }],
      },
    } as unknown as NextRequest;

    await middleware(req);
    expect(mockCreateServerClient).toHaveBeenCalledTimes(1);
    expect(mockGetUser).toHaveBeenCalledTimes(1);
  });

  it("rejects forged fresh-looking cookies in DashboardPage SSR via server-side auth.getUser", async () => {
    mockCookiesGetAll.mockReturnValue([
      { name: "sb-ncdgpqxhtroymzzvbbii-auth-token", value: "forged" },
    ]);
    mockGetUser.mockResolvedValue({ data: { user: null }, error: { message: "Invalid JWT" } });

    await expect(DashboardPage()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(mockGetUser).toHaveBeenCalledTimes(1);
  });

  it("shows explicit error state on DashboardPage when authenticated user has no profile row", async () => {
    mockCookiesGetAll.mockReturnValue([{ name: "sb-proj-auth-token", value: "valid" }]);
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
    mockProfileSingle.mockResolvedValue({
      data: null,
      error: { message: "Could not find the table 'public.profiles' in the schema cache" },
    });
    mockSubjectsOrder.mockResolvedValue({ data: [], error: null });
    mockLogsOrder.mockResolvedValue({ data: [], error: null });

    const jsx = await DashboardPage();
    render(jsx);

    expect(screen.getByText(/Student profile unavailable/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Sign out/i })).toBeInTheDocument();
  });
});
