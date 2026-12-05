"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Building2,
  Calendar,
  CheckCircle2,
  GraduationCap,
  Hash,
  Lock,
  Mail,
  Pencil,
  Phone,
} from "lucide-react";
import { AttendlyIdBadge } from "@/components/AttendlyIdBadge";
import { StudentAvatar } from "@/components/StudentAvatar";
import type { StudentProfile } from "@/types/student";

const LazyProfileEditForm = dynamic(
  () => import("@/components/ProfileEditForm").then((mod) => mod.ProfileEditForm),
  {
    loading: () => (
      <div className="mt-8 animate-pulse space-y-4 border-t border-slate-100 pt-6">
        <div className="h-10 rounded-xl bg-slate-100" />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="h-10 rounded-lg bg-slate-100" />
          <div className="h-10 rounded-lg bg-slate-100" />
        </div>
      </div>
    ),
  }
);

interface ProfileClientProps {
  initialProfile: StudentProfile;
}

export function ProfileClient({ initialProfile }: ProfileClientProps) {
  const router = useRouter();
  const [profile, setProfile] = useState<StudentProfile>(initialProfile);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-start">
          <div className="flex items-center gap-5">
            <StudentAvatar
              fullName={profile.full_name}
              avatarUrl={profile.avatar_url}
              size="lg"
            />
            <div className="space-y-2">
              <h1 className="text-2xl font-bold text-slate-900">{profile.full_name}</h1>
              <div className="flex flex-wrap items-center gap-2">
                <AttendlyIdBadge attendlyId={profile.attendly_id} showLabel size="md" />
                <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600">
                  <Lock className="h-3 w-3" /> Permanent ID
                </span>
              </div>
            </div>
          </div>

          {!editing && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setSuccess(null);
                setEditing(true);
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <Pencil className="h-4 w-4" />
              Edit Profile
            </button>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="mt-6 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div
            role="status"
            className="mt-6 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>{success}</span>
          </div>
        )}

        {!editing ? (
          <dl className="mt-8 grid gap-4 border-t border-slate-100 pt-6 sm:grid-cols-2">
            <div className="rounded-xl bg-slate-50 p-4">
              <dt className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-slate-500">
                <Hash className="h-3.5 w-3.5 text-indigo-600" />
                College Roll Number
              </dt>
              <dd className="mt-1 font-mono text-base font-semibold text-slate-900">
                {profile.college_roll_number}
              </dd>
            </div>

            <div className="rounded-xl bg-slate-50 p-4">
              <dt className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-slate-500">
                <Building2 className="h-3.5 w-3.5 text-indigo-600" />
                College
              </dt>
              <dd className="mt-1 text-base font-semibold text-slate-900">
                {profile.college_name}
              </dd>
            </div>

            <div className="rounded-xl bg-slate-50 p-4">
              <dt className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-slate-500">
                <GraduationCap className="h-3.5 w-3.5 text-indigo-600" />
                Course and Branch
              </dt>
              <dd className="mt-1 text-base font-semibold text-slate-900">
                {profile.course} — {profile.branch}
              </dd>
            </div>

            <div className="rounded-xl bg-slate-50 p-4">
              <dt className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-slate-500">
                <Calendar className="h-3.5 w-3.5 text-indigo-600" />
                Batch &amp; Semester
              </dt>
              <dd className="mt-1 text-base font-semibold text-slate-900">
                Batch {profile.batch_year} &middot; Semester {profile.current_semester}
              </dd>
            </div>

            <div className="rounded-xl bg-slate-50 p-4">
              <dt className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-slate-500">
                <Mail className="h-3.5 w-3.5 text-indigo-600" />
                Email Address
              </dt>
              <dd className="mt-1 text-sm font-medium text-slate-900">{profile.email}</dd>
            </div>

            <div className="rounded-xl bg-slate-50 p-4">
              <dt className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-slate-500">
                <Phone className="h-3.5 w-3.5 text-indigo-600" />
                Phone Number
              </dt>
              <dd className="mt-1 text-sm font-medium text-slate-900">
                {profile.phone_number || "Not provided"}
              </dd>
            </div>
          </dl>
        ) : (
          <LazyProfileEditForm
            profile={profile}
            onError={(msg) => setError(msg)}
            onCancel={() => {
              setError(null);
              setEditing(false);
            }}
            onSuccess={(updated) => {
              const nameChanged = updated.full_name !== profile.full_name;
              setProfile(updated);
              setError(null);
              setEditing(false);
              setSuccess("Profile updated successfully.");
              if (nameChanged) {
                router.refresh();
              }
            }}
          />
        )}
      </div>
    </div>
  );
}
