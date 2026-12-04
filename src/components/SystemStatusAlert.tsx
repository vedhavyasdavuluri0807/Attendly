"use client";

import { useRouter } from "next/navigation";
import { AlertTriangle, LogOut } from "lucide-react";

export function ConfigWarningBanner({ missingEnvVars }: { missingEnvVars: string[] }) {
  if (missingEnvVars.length === 0) return null;

  return (
    <div
      role="alert"
      className="mb-6 flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
    >
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
      <div>
        <p className="font-semibold">Supabase environment variables required</p>
        <p className="mt-0.5 text-amber-900">
          Set{" "}
          <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs">
            {missingEnvVars.join(", ")}
          </code>{" "}
          in your deployment environment settings to enable authentication and database operations.
        </p>
      </div>
    </div>
  );
}

export function ProtectedStateErrorCard({
  title,
  message,
  showSignOut = false,
}: {
  title: string;
  message: string;
  showSignOut?: boolean;
}) {
  const router = useRouter();

  async function handleSignOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-lg rounded-2xl border border-rose-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-rose-600" />
          <div className="space-y-2">
            <h1 className="text-lg font-bold text-slate-900">{title}</h1>
            <p className="text-sm text-slate-600">{message}</p>
          </div>
        </div>
        {showSignOut && (
          <div className="mt-6 flex justify-end">
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
