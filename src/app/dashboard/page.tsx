import { redirect } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { DashboardClient } from "@/components/DashboardClient";
import { getAuthenticatedProfile, getStudentSubjects } from "@/lib/backend/student-service";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const profile = await getAuthenticatedProfile();
  if (!profile) {
    redirect("/login");
  }

  const subjects = await getStudentSubjects();

  return (
    <div className="min-h-screen bg-slate-50">
      <AppNav fullName={profile.full_name} attendlyId={profile.attendly_id} />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <DashboardClient profile={profile} initialSubjects={subjects} />
      </main>
    </div>
  );
}
