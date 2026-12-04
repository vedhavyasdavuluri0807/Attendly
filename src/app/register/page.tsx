import Link from "next/link";
import { redirect } from "next/navigation";
import { GraduationCap } from "lucide-react";
import { RegisterForm } from "@/components/RegisterForm";
import { ConfigWarningBanner } from "@/components/SystemStatusAlert";
import { getAuthenticatedSessionState } from "@/lib/backend/student-service";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const session = await getAuthenticatedSessionState();
  if (session.profile) {
    redirect("/dashboard");
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-2xl">
        {!session.configured && (
          <ConfigWarningBanner missingEnvVars={session.missingEnvVars} />
        )}

        <div className="mb-8 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 font-bold text-slate-900">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <GraduationCap className="h-5 w-5" />
            </span>
            <span className="text-lg">Attendly</span>
          </Link>
          <span className="text-xs font-medium text-slate-500">Student Registration</span>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
          <h1 className="text-2xl font-bold text-slate-900">Create your student account</h1>
          <p className="mt-1 text-sm text-slate-600">
            Complete your academic details to receive your personal Attendly ID.
          </p>
          <div className="mt-6">
            <RegisterForm />
          </div>
        </div>
      </div>
    </main>
  );
}
