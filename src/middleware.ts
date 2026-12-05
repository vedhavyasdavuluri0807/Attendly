import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const AUTH_REDIRECT_PATHS = new Set(["/", "/login", "/register"]);
const TOKEN_REFRESH_BUFFER_MS = 60_000;

function decodeBase64UrlToJson(segment: string): Record<string, unknown> | null {
  try {
    const normalized = segment.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), "=");
    const decoded = atob(padded);
    return JSON.parse(decoded) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Checks whether an @supabase/ssr auth cookie contains a non-expired JWT access token.
 * Used strictly as a performance hint to skip redundant middleware refresh calls when the
 * token still has > 60s lifetime; Server Components and API routes still perform full
 * server-side verification via supabase.auth.getUser().
 */
function hasFreshAccessTokenHint(cookies: Array<{ name: string; value: string }>): boolean {
  const authCookies = cookies
    .filter((c) => c.name.startsWith("sb-") && /-auth-token(\.\d+)?$/.test(c.name))
    .sort((a, b) => a.name.localeCompare(b.name));

  if (authCookies.length === 0) return false;

  const combined =
    authCookies.length === 1
      ? authCookies[0]!.value
      : authCookies
          .filter((c) => /\.\d+$/.test(c.name))
          .sort((a, b) => Number(a.name.split(".").pop()) - Number(b.name.split(".").pop()))
          .map((c) => c.value)
          .join("");

  if (!combined) return false;

  try {
    let rawJson = combined;
    if (rawJson.startsWith("base64-")) {
      const b64 = rawJson.slice("base64-".length).replace(/-/g, "+").replace(/_/g, "/");
      rawJson = atob(b64.padEnd(b64.length + ((4 - (b64.length % 4)) % 4), "="));
    } else if (rawJson.startsWith("%7B") || rawJson.startsWith("%5B")) {
      rawJson = decodeURIComponent(rawJson);
    }

    const parsed = JSON.parse(rawJson) as { access_token?: string } | [string, ...unknown[]];
    const accessToken = Array.isArray(parsed) ? parsed[0] : parsed?.access_token;
    if (typeof accessToken !== "string") return false;

    const parts = accessToken.split(".");
    if (parts.length !== 3) return false;
    const payload = decodeBase64UrlToJson(parts[1]!);
    if (!payload || typeof payload.exp !== "number") return false;

    return payload.exp * 1000 > Date.now() + TOKEN_REFRESH_BUFFER_MS;
  } catch {
    return false;
  }
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const allCookies = request.cookies.getAll();

  // Fast path 1: unauthenticated visitors without sb-* cookie skip Supabase completely.
  const hasSupabaseCookie = allCookies.some((cookie) => cookie.name.startsWith("sb-"));
  if (!hasSupabaseCookie || !isSupabaseConfigured()) {
    return NextResponse.next({ request });
  }

  // Fast path 2: on protected app pages, skip duplicate middleware getUser() round-trip
  // when access token is still fresh (>60s left); the Server Component still verifies via getUser().
  if (!AUTH_REDIRECT_PATHS.has(pathname) && hasFreshAccessTokenHint(allCookies)) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!.trim();

  try {
    const supabase = createServerClient(url, anonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
        },
      },
    });

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user && AUTH_REDIRECT_PATHS.has(pathname)) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = "/dashboard";
      const redirectRes = NextResponse.redirect(redirectUrl);
      response.cookies.getAll().forEach((cookie) => {
        redirectRes.cookies.set(cookie.name, cookie.value);
      });
      return redirectRes;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown middleware error";
    console.error("[Attendly middleware] Failed to refresh Supabase session:", message);
  }

  return response;
}

export const config = {
  matcher: [
    "/",
    "/login",
    "/register",
    "/dashboard/:path*",
    "/calendar/:path*",
    "/timetable/:path*",
    "/profile/:path*",
    "/discover/:path*",
  ],
};
