import { redirect } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { ProtectedStateErrorCard } from "@/components/SystemStatusAlert";
import { getRequestSessionState } from "@/lib/backend/student-service";

export const dynamic = "force-dynamic";

export default async function AuthenticatedAppLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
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
          "Your account is signed in, but your student profile could not be loaded. Ensure the Supabase database migrations have been applied."
        }
        showSignOut
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <AppNav fullName={session.profile.full_name} attendlyId={session.profile.attendly_id} />
      {children}
    </div>
  );
}
