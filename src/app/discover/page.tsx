import { redirect } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { DiscoverClient } from "@/components/DiscoverClient";
import { getAuthenticatedProfile } from "@/lib/backend/student-service";

export const dynamic = "force-dynamic";

export default async function DiscoverPage() {
  const profile = await getAuthenticatedProfile();
  if (!profile) {
    redirect("/login");
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <AppNav fullName={profile.full_name} attendlyId={profile.attendly_id} />
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <DiscoverClient ownAttendlyId={profile.attendly_id} />
      </main>
    </div>
  );
}
