"use client";

import { useEffect, useState } from "react";
import { Save, X } from "lucide-react";
import type { StudentProfile } from "@/types/student";

const SEMESTER_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

interface ProfileEditFormProps {
  profile: StudentProfile;
  onSuccess: (updated: StudentProfile) => void;
  onError: (message: string) => void;
  onCancel: () => void;
}

export function ProfileEditForm({
  profile,
  onSuccess,
  onError,
  onCancel,
}: ProfileEditFormProps) {
  const [fullName, setFullName] = useState(profile.full_name);
  const [collegeRollNumber, setCollegeRollNumber] = useState(profile.college_roll_number);
  const [collegeName, setCollegeName] = useState(profile.college_name);
  const [course, setCourse] = useState(profile.course);
  const [branch, setBranch] = useState(profile.branch);
  const [batchYear, setBatchYear] = useState(String(profile.batch_year));
  const [currentSemester, setCurrentSemester] = useState(String(profile.current_semester));
  const [phoneNumber, setPhoneNumber] = useState(profile.phone_number ?? "");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile.avatar_url);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    return () => {
      if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    };
  }, [avatarPreviewUrl]);

  function handleAvatarChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      onError("Profile picture must be PNG, JPEG, or WebP.");
      return;
    }
    if (file.size > 2_097_152) {
      onError("Profile picture must be 2 MB or smaller.");
      return;
    }
    if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    setAvatarFile(file);
    setAvatarPreviewUrl(URL.createObjectURL(file));
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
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
          onError(uploadData.error || "Could not upload profile picture.");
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
        onError(data.error || "Could not update profile.");
        return;
      }

      onSuccess(data.profile);
    } catch {
      onError("Network error while saving profile.");
    } finally {
      setSaving(false);
    }
  }

  const previewSrc = avatarPreviewUrl ?? avatarUrl;

  return (
    <form onSubmit={handleSave} className="mt-8 space-y-5 border-t border-slate-100 pt-6">
      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
        Your <strong>Attendly ID ({profile.attendly_id})</strong> is permanently assigned and
        cannot be edited.
      </div>

      <div>
        <label className="block text-sm font-medium text-slate-700">Profile picture</label>
        <div className="mt-2 flex items-center gap-3">
          {previewSrc && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewSrc}
              alt="Selected avatar preview"
              width={40}
              height={40}
              className="h-10 w-10 rounded-full border border-slate-200 object-cover"
            />
          )}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleAvatarChange}
            className="text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-indigo-700"
          />
          {previewSrc && (
            <button
              type="button"
              onClick={() => {
                if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
                setAvatarPreviewUrl(null);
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
          <label className="block text-sm font-medium text-slate-700">College Roll Number</label>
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
          <label className="block text-sm font-medium text-slate-700">Current semester</label>
          <select
            value={currentSemester}
            onChange={(e) => setCurrentSemester(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {SEMESTER_OPTIONS.map((sem) => (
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
          onClick={onCancel}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <X className="h-4 w-4" />
          Cancel
        </button>
      </div>
    </form>
  );
}
