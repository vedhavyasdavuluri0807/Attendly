"use client";

import { useRouter } from "next/navigation";
import { AlertTriangle, LogOut } from "lucide-react";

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
