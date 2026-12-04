import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, GraduationCap, Hash, ShieldCheck, Sparkles, Users } from "lucide-react";
import { ConfigWarningBanner } from "@/components/SystemStatusAlert";
import { getAuthenticatedSessionState } from "@/lib/backend/student-service";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getAuthenticatedSessionState();
  if (session.profile) {
    redirect("/dashboard");
  }

  return (
    <main className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-indigo-50/40">
      <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:py-20">
        {!session.configured && (
          <ConfigWarningBanner missingEnvVars={session.missingEnvVars} />
        )}

        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 font-bold text-slate-900">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <GraduationCap className="h-5 w-5" />
            </span>
            <span className="text-xl tracking-tight">Attendly</span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
            >
              Register
            </Link>
          </div>
        </header>

        <section className="mt-16 text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3.5 py-1 text-xs font-semibold text-indigo-800">
            <Sparkles className="h-3.5 w-3.5" />
            Two-Identifier Student System
          </div>
          <h1 className="mx-auto mt-6 max-w-3xl text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
            Track your attendance with a verified campus identity.
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base text-slate-600 sm:text-lg">
            Every student gets both their official <strong>College Roll Number</strong> and a
            permanently unique, backend-generated <strong>Attendly ID</strong> (like{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-sm font-semibold text-indigo-700">
              ATD-7K92X4
            </code>
            ) protected by Row Level Security.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <Link
              href="/register"
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              Create Student Account
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-slate-800 transition hover:bg-slate-50"
            >
              Sign in to Dashboard
            </Link>
          </div>
        </section>

        <section className="mt-16 grid gap-6 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <Hash className="h-6 w-6 text-indigo-600" />
            <h2 className="mt-4 font-bold text-slate-900">College Roll Number</h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Official college roll numbers are validated and scoped uniquely within each
              institution—preventing duplicates in the same college.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <ShieldCheck className="h-6 w-6 text-emerald-600" />
            <h2 className="mt-4 font-bold text-slate-900">Automatic Attendly ID</h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Generated cryptographically on the backend with collision handling, immutable after
              creation, and never reused even if deleted.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <Users className="h-6 w-6 text-violet-600" />
            <h2 className="mt-4 font-bold text-slate-900">Student Discovery</h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Look up classmates using their Attendly ID while keeping private emails, phone
              numbers, and roll numbers secure.
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
