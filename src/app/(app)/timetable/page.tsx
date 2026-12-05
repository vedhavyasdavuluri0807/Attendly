import { redirect } from "next/navigation";
import { ProtectedStateErrorCard } from "@/components/SystemStatusAlert";
import { TimetableClient } from "@/components/TimetableClient";
import { getRequestSessionState, getTimetablePageData } from "@/lib/backend/student-service";

export const dynamic = "force-dynamic";

export default async function TimetablePage() {
  const session = await getRequestSessionState();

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
          "Your account is signed in, but your student profile could not be loaded."
        }
        showSignOut
      />
    );
  }

  const { subjects, entries } = await getTimetablePageData();

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <TimetableClient
        initialSubjects={subjects}
        initialEntries={entries}
        studentName={session.profile.full_name}
      />
    </main>
  );
}
