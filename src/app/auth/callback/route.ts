import { NextRequest, NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const nextPath = searchParams.get("next") ?? "/dashboard";
  const safeNext = nextPath.startsWith("/") ? nextPath : "/dashboard";

  if (code && isSupabaseConfigured()) {
    try {
      const supabase = await createSupabaseServerClient();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        return NextResponse.redirect(`${origin}${safeNext}`);
      }
    } catch (err) {
      console.error(
        "[Attendly auth callback] Failed to exchange code:",
        err instanceof Error ? err.message : "Unknown error"
      );
    }
  }

  return NextResponse.redirect(`${origin}/login?verified=1`);
}
