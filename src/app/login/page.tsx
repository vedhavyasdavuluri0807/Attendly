import Link from "next/link";
import { redirect } from "next/navigation";
import { GraduationCap } from "lucide-react";
import { LoginForm } from "@/components/LoginForm";
import { ConfigWarningBanner } from "@/components/SystemStatusAlert";
import { getAuthenticatedSessionState } from "@/lib/backend/student-service";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const session = await getAuthenticatedSessionState();
  if (session.profile) {
    redirect("/dashboard");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        {!session.configured && (
          <ConfigWarningBanner missingEnvVars={session.missingEnvVars} />
        )}

        <div className="flex flex-col items-center text-center">
          <Link href="/" className="flex items-center gap-2 font-bold text-slate-900">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <GraduationCap className="h-6 w-6" />
            </span>
            <span className="text-2xl tracking-tight">Attendly</span>
          </Link>
          <p className="mt-2 text-sm text-slate-600">Sign in to your student dashboard</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
          <LoginForm />
        </div>
      </div>
    </main>
  );
}
