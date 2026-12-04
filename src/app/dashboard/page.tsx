import { redirect } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { DashboardClient } from "@/components/DashboardClient";
import { ProtectedStateErrorCard } from "@/components/SystemStatusAlert";
import { getAuthenticatedSessionState, getStudentSubjects } from "@/lib/backend/student-service";
import type { SubjectWithStats } from "@/types/student";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await getAuthenticatedSessionState();

  if (!session.configured) {
    return (
      <ProtectedStateErrorCard
        title="Supabase configuration missing"
        message={
          session.errorMessage ??
          "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY."
        }
      />
    );
  }

  if (!session.userId) {
    redirect("/login");
  }

  if (!session.profile) {
    return (
      <ProtectedStateErrorCard
        title="Student profile unavailable"
        message={
          session.errorMessage ??
          "Your account is signed in, but your student profile could not be loaded. Ensure the Supabase database migrations have been applied."
        }
        showSignOut
      />
    );
  }

  let subjects: SubjectWithStats[] = [];
  try {
    subjects = await getStudentSubjects();
  } catch (err) {
    console.error(
      "[Attendly dashboard] Failed to load subjects:",
      err instanceof Error ? err.message : "Unknown error"
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <AppNav fullName={session.profile.full_name} attendlyId={session.profile.attendly_id} />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <DashboardClient profile={session.profile} initialSubjects={subjects} />
      </main>
    </div>
  );
}
