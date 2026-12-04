export function getMissingSupabasePublicEnvVars(): string[] {
  const missing: string[] = [];
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url || url.includes("your-project-ref")) {
    missing.push("NEXT_PUBLIC_SUPABASE_URL");
  } else {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        missing.push("NEXT_PUBLIC_SUPABASE_URL");
      }
    } catch {
      missing.push("NEXT_PUBLIC_SUPABASE_URL");
    }
  }

  if (!anonKey || anonKey.includes("your-supabase-anon-key")) {
    missing.push("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  }

  return missing;
}

export function isSupabaseConfigured(): boolean {
  return getMissingSupabasePublicEnvVars().length === 0;
}

export function getSupabasePublicConfig(): { url: string; anonKey: string } {
  const missing = getMissingSupabasePublicEnvVars();
  if (missing.length > 0) {
    throw new Error(
      `Missing or invalid Supabase environment variable(s): ${missing.join(", ")}.`
    );
  }

  return {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL!.trim(),
    anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!.trim(),
  };
}

export function hasServiceRoleKey(): boolean {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return Boolean(serviceKey && !serviceKey.includes("your-supabase-service-role-key"));
}
