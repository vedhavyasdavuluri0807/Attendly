"use client";

import { useState } from "react";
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
  Save,
  X,
} from "lucide-react";
import { AttendlyIdBadge } from "@/components/AttendlyIdBadge";
import { StudentAvatar } from "@/components/StudentAvatar";
import type { StudentProfile } from "@/types/student";

interface ProfileClientProps {
  initialProfile: StudentProfile;
}

export function ProfileClient({ initialProfile }: ProfileClientProps) {
  const [profile, setProfile] = useState<StudentProfile>(initialProfile);
  const [editing, setEditing] = useState(false);

  const [fullName, setFullName] = useState(profile.full_name);
  const [collegeRollNumber, setCollegeRollNumber] = useState(profile.college_roll_number);
  const [collegeName, setCollegeName] = useState(profile.college_name);
  const [course, setCourse] = useState(profile.course);
  const [branch, setBranch] = useState(profile.branch);
  const [batchYear, setBatchYear] = useState(String(profile.batch_year));
  const [currentSemester, setCurrentSemester] = useState(String(profile.current_semester));
  const [phoneNumber, setPhoneNumber] = useState(profile.phone_number ?? "");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile.avatar_url);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  function handleAvatarChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setError("Profile picture must be PNG, JPEG, or WebP.");
      return;
    }
    if (file.size > 2_097_152) {
      setError("Profile picture must be 2 MB or smaller.");
      return;
    }
    setAvatarFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setAvatarUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  function resetForm(source: StudentProfile) {
    setFullName(source.full_name);
    setCollegeRollNumber(source.college_roll_number);
    setCollegeName(source.college_name);
    setCourse(source.course);
    setBranch(source.branch);
    setBatchYear(String(source.batch_year));
    setCurrentSemester(String(source.current_semester));
    setPhoneNumber(source.phone_number ?? "");
    setAvatarUrl(source.avatar_url);
    setAvatarFile(null);
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    setSaving(true);

    try {
      let nextAvatarUrl = avatarUrl;
      if (avatarFile) {
        const formData = new FormData();
        formData.append("file", avatarFile);
        const uploadRes = await fetch("/api/profile/avatar", {
          method: "POST",
          body: formData,
        });
        const uploadData = await uploadRes.json();
        if (!uploadRes.ok) {
          setError(uploadData.error || "Could not upload profile picture.");
          return;
        }
        nextAvatarUrl = uploadData.avatar_url;
      }

      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: fullName,
          college_roll_number: collegeRollNumber,
          college_name: collegeName,
          course,
          branch,
          batch_year: Number(batchYear),
          current_semester: Number(currentSemester),
          phone_number: phoneNumber || null,
          avatar_url: nextAvatarUrl,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Could not update profile.");
        return;
      }

      setProfile(data.profile);
      resetForm(data.profile);
      setEditing(false);
      setSuccess("Profile updated successfully.");
    } catch {
      setError("Network error while saving profile.");
    } finally {
      setSaving(false);
    }
  }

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
          <form onSubmit={handleSave} className="mt-8 space-y-5 border-t border-slate-100 pt-6">
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
              Your <strong>Attendly ID ({profile.attendly_id})</strong> is permanently assigned and
              cannot be edited.
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">Profile picture</label>
              <div className="mt-2 flex items-center gap-3">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleAvatarChange}
                  className="text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-indigo-700"
                />
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setAvatarFile(null);
                      setAvatarUrl(null);
                    }}
                    className="text-xs text-slate-600 underline"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-sm font-medium text-slate-700">Full name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">
                  College Roll Number
                </label>
                <input
                  type="text"
                  required
                  value={collegeRollNumber}
                  onChange={(e) => setCollegeRollNumber(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-sm font-medium text-slate-700">College name</label>
                <input
                  type="text"
                  required
                  value={collegeName}
                  onChange={(e) => setCollegeName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">Course</label>
                <input
                  type="text"
                  required
                  value={course}
                  onChange={(e) => setCourse(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Branch / Specialization
                </label>
                <input
                  type="text"
                  required
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Batch / Admission year
                </label>
                <input
                  type="number"
                  min={1990}
                  max={2100}
                  required
                  value={batchYear}
                  onChange={(e) => setBatchYear(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Current semester
                </label>
                <select
                  value={currentSemester}
                  onChange={(e) => setCurrentSemester(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {Array.from({ length: 12 }, (_, idx) => idx + 1).map((sem) => (
                    <option key={sem} value={sem}>
                      Semester {sem}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-sm font-medium text-slate-700">Phone number</label>
                <input
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {saving ? "Saving..." : "Save changes"}
              </button>
              <button
                type="button"
                onClick={() => {
                  resetForm(profile);
                  setEditing(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <X className="h-4 w-4" />
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
