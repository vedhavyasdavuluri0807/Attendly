"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, ImagePlus, ShieldCheck, Sparkles, X } from "lucide-react";

const CURRENT_YEAR = new Date().getFullYear();
const SEMESTER_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

export function RegisterForm() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [collegeRollNumber, setCollegeRollNumber] = useState("");
  const [email, setEmail] = useState("");
  const [collegeName, setCollegeName] = useState("");
  const [course, setCourse] = useState("");
  const [branch, setBranch] = useState("");
  const [batchYear, setBatchYear] = useState(String(CURRENT_YEAR));
  const [currentSemester, setCurrentSemester] = useState("1");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    return () => {
      if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    };
  }, [avatarPreviewUrl]);

  function handleAvatarUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setError("Profile picture must be a PNG, JPEG, or WebP image.");
      return;
    }

    if (file.size > 2_097_152) {
      setError("Profile picture must be 2 MB or smaller.");
      return;
    }

    if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    setAvatarFile(file);
    setAvatarPreviewUrl(URL.createObjectURL(file));
    setError(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSuccessMessage(null);

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: fullName,
          college_roll_number: collegeRollNumber,
          email,
          college_name: collegeName,
          course,
          branch,
          batch_year: Number(batchYear),
          current_semester: Number(currentSemester),
          phone_number: phoneNumber || null,
          password,
          confirm_password: confirmPassword,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Registration failed. Please check your details.");
        return;
      }

      if (data.requiresEmailVerification) {
        setSuccessMessage(
          "Account created and your unique Attendly ID has been generated! Please check your email inbox to verify your address before signing in."
        );
        return;
      }

      // If email verification is not required and session was created, upload optional avatar
      if (avatarFile) {
        try {
          const formData = new FormData();
          formData.append("file", avatarFile);
          const avatarRes = await fetch("/api/profile/avatar", {
            method: "POST",
            body: formData,
          });
          if (avatarRes.ok) {
            const avatarData = await avatarRes.json();
            if (avatarData.avatar_url) {
              await fetch("/api/profile", {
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
                  avatar_url: avatarData.avatar_url,
                }),
              });
            }
          }
        } catch {
          // Avatar upload can also be completed later on the Profile page
        }
      }

      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Network error during registration. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6" noValidate={false}>
      <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 text-sm text-indigo-950">
        <div className="flex items-start gap-3">
          <Sparkles className="mt-0.5 h-5 w-5 text-indigo-600 shrink-0" />
          <div>
            <p className="font-semibold">Two-Identifier Student System</p>
            <p className="mt-0.5 text-indigo-800">
              Enter your official <strong>College Roll Number</strong> below. Your unique, permanent{" "}
              <strong>Attendly ID</strong> (e.g., <code className="font-mono font-semibold">ATD-7K92X4</code>)
              will be generated automatically and securely on the backend when you register.
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>{successMessage}</span>
          </div>
          <div className="pl-6">
            <Link
              href="/login"
              className="inline-block font-semibold text-emerald-800 underline hover:text-emerald-950"
            >
              Proceed to Sign In &rarr;
            </Link>
          </div>
        </div>
      )}

      {/* Optional Profile Picture */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-slate-300 bg-slate-100 shrink-0">
          {avatarPreviewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatarPreviewUrl} alt="Profile preview" className="h-full w-full object-cover" />
          ) : (
            <ImagePlus className="h-6 w-6 text-slate-400" />
          )}
        </div>
        <div className="space-y-1.5">
          <label htmlFor="avatar-upload" className="block text-sm font-medium text-slate-700">
            Profile picture <span className="text-slate-400 font-normal">(Optional)</span>
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              id="avatar-upload"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleAvatarUpload}
              className="block text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-indigo-700 hover:file:bg-indigo-100"
            />
            {avatarPreviewUrl && (
              <button
                type="button"
                onClick={() => {
                  if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
                  setAvatarFile(null);
                  setAvatarPreviewUrl(null);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-100"
              >
                <X className="h-3.5 w-3.5" /> Remove
              </button>
            )}
          </div>
          <p className="text-xs text-slate-500">PNG, JPEG, or WebP up to 2 MB.</p>
        </div>
      </div>

      {/* Required Personal & Identity Fields */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="full_name" className="block text-sm font-medium text-slate-700">
            Full name <span className="text-rose-500">*</span>
          </label>
          <input
            id="full_name"
            name="full_name"
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Aarav Sharma"
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <div>
          <label htmlFor="college_roll_number" className="block text-sm font-medium text-slate-700">
            College Roll Number <span className="text-rose-500">*</span>
          </label>
          <input
            id="college_roll_number"
            name="college_roll_number"
            type="text"
            required
            value={collegeRollNumber}
            onChange={(e) => setCollegeRollNumber(e.target.value)}
            placeholder="21BCE1042"
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm uppercase text-slate-900 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
          <p className="mt-1 text-xs text-slate-500">Must be unique within your college.</p>
        </div>

        <div>
          <label htmlFor="email" className="block text-sm font-medium text-slate-700">
            Email address <span className="text-rose-500">*</span>
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="aarav@college.edu"
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <div>
          <label htmlFor="phone_number" className="block text-sm font-medium text-slate-700">
            Phone number <span className="text-slate-400 font-normal">(Optional)</span>
          </label>
          <input
            id="phone_number"
            name="phone_number"
            type="tel"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
            placeholder="+91 98765 43210"
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>
      </div>

      {/* Required Academic Details */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="college_name" className="block text-sm font-medium text-slate-700">
            College name <span className="text-rose-500">*</span>
          </label>
          <input
            id="college_name"
            name="college_name"
            type="text"
            required
            value={collegeName}
            onChange={(e) => setCollegeName(e.target.value)}
            placeholder="Vellore Institute of Technology"
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <div>
          <label htmlFor="course" className="block text-sm font-medium text-slate-700">
            Course <span className="text-rose-500">*</span>
          </label>
          <input
            id="course"
            name="course"
            type="text"
            required
            value={course}
            onChange={(e) => setCourse(e.target.value)}
            placeholder="B.Tech"
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <div>
          <label htmlFor="branch" className="block text-sm font-medium text-slate-700">
            Branch / Specialization <span className="text-rose-500">*</span>
          </label>
          <input
            id="branch"
            name="branch"
            type="text"
            required
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
            placeholder="Computer Science & Engineering"
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <div>
          <label htmlFor="batch_year" className="block text-sm font-medium text-slate-700">
            Batch / Admission year <span className="text-rose-500">*</span>
          </label>
          <input
            id="batch_year"
            name="batch_year"
            type="number"
            min={1990}
            max={2100}
            required
            value={batchYear}
            onChange={(e) => setBatchYear(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <div>
          <label htmlFor="current_semester" className="block text-sm font-medium text-slate-700">
            Current semester <span className="text-rose-500">*</span>
          </label>
          <select
            id="current_semester"
            name="current_semester"
            required
            value={currentSemester}
            onChange={(e) => setCurrentSemester(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          >
            {SEMESTER_OPTIONS.map((sem) => (
              <option key={sem} value={sem}>
                Semester {sem}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Password Fields */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="password" className="block text-sm font-medium text-slate-700">
            Password <span className="text-rose-500">*</span>
          </label>
          <input
            id="password"
            name="password"
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimum 8 characters"
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <div>
          <label htmlFor="confirm_password" className="block text-sm font-medium text-slate-700">
            Confirm password <span className="text-rose-500">*</span>
          </label>
          <input
            id="confirm_password"
            name="confirm_password"
            type="password"
            required
            minLength={8}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Re-enter password"
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>
      </div>

      <div className="flex items-center gap-2 text-xs text-slate-500">
        <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
        <span>
          Secured by Supabase Auth &amp; Row Level Security. Passwords are never stored in student profiles.
        </span>
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {submitting ? "Creating account & generating Attendly ID..." : "Create Student Account"}
      </button>

      <p className="text-center text-sm text-slate-600">
        Already registered?{" "}
        <Link href="/login" className="font-semibold text-indigo-600 hover:text-indigo-700">
          Sign in
        </Link>
      </p>
    </form>
  );
}
