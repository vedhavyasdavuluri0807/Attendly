"use client";

import { useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Building2,
  CheckCircle2,
  Hash,
  Plus,
  Search,
  UserCheck,
  XCircle,
} from "lucide-react";
import { AttendlyIdBadge } from "@/components/AttendlyIdBadge";
import { PersonalizedGreeting } from "@/components/PersonalizedGreeting";
import { StudentAvatar } from "@/components/StudentAvatar";
import type { AttendanceStatus, StudentProfile, SubjectWithStats } from "@/types/student";

interface DashboardClientProps {
  profile: StudentProfile;
  initialSubjects: SubjectWithStats[];
}

export function DashboardClient({ profile, initialSubjects }: DashboardClientProps) {
  const [subjects, setSubjects] = useState<SubjectWithStats[]>(initialSubjects);
  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [newTarget, setNewTarget] = useState("75");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totalAttended = subjects.reduce((sum, s) => sum + s.attended, 0);
  const totalHeld = subjects.reduce((sum, s) => sum + s.total_held, 0);
  const overallPercentage = totalHeld > 0 ? Math.round((totalAttended / totalHeld) * 100) : 100;

  async function handleAddSubject(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_subject",
          code: newCode,
          name: newName,
          target_percentage: Number(newTarget),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to add subject.");
        return;
      }
      if (data.subject) {
        setSubjects((prev) => [
          ...prev,
          {
            ...data.subject,
            attended: 0,
            total_held: 0,
            percentage: 100,
            recent_logs: [],
          },
        ]);
      }
      setNewCode("");
      setNewName("");
    } catch {
      setError("Network error while adding subject.");
    } finally {
      setBusy(false);
    }
  }

  async function handleLogAttendance(subjectId: string, status: AttendanceStatus) {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "log_attendance",
          subject_id: subjectId,
          status,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to log attendance.");
        return;
      }
      if (data.log) {
        setSubjects((prev) =>
          prev.map((subject) => {
            if (subject.id !== subjectId) return subject;
            const attended = subject.attended + (status === "present" ? 1 : 0);
            const total_held = subject.total_held + (status === "cancelled" ? 0 : 1);
            const percentage = total_held > 0 ? Math.round((attended / total_held) * 100) : 100;
            return {
              ...subject,
              attended,
              total_held,
              percentage,
              recent_logs: [
                {
                  id: data.log.id,
                  session_date: data.log.session_date,
                  status: data.log.status,
                },
                ...subject.recent_logs,
              ].slice(0, 5),
            };
          })
        );
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Hero Greeting & Student Identity Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <StudentAvatar
              fullName={profile.full_name}
              avatarUrl={profile.avatar_url}
              size="lg"
            />
            <div className="space-y-2">
              <PersonalizedGreeting fullName={profile.full_name} />
              <p className="text-sm text-slate-600">
                {profile.course} &middot; {profile.branch} &middot; Batch {profile.batch_year} &middot; Semester{" "}
                {profile.current_semester}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <AttendlyIdBadge attendlyId={profile.attendly_id} showLabel size="md" />
                <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-700">
                  <Hash className="h-4 w-4 text-slate-500" />
                  <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
                    Roll No
                  </span>
                  <span className="font-mono font-semibold text-slate-900">
                    {profile.college_roll_number}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/discover"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <Search className="h-4 w-4 text-indigo-600" />
              Find Student by Attendly ID
            </Link>
            <Link
              href="/profile"
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700"
            >
              View Profile
            </Link>
          </div>
        </div>

        <div className="mt-6 grid gap-4 border-t border-slate-100 pt-6 sm:grid-cols-3">
          <div className="rounded-xl bg-slate-50 p-4">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-slate-500">
              <Building2 className="h-4 w-4 text-indigo-600" />
              Institution
            </div>
            <p className="mt-1 text-sm font-semibold text-slate-900">{profile.college_name}</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-4">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-slate-500">
              <BookOpen className="h-4 w-4 text-indigo-600" />
              Enrolled Subjects
            </div>
            <p className="mt-1 text-sm font-semibold text-slate-900">{subjects.length} courses</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-4">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-slate-500">
              <UserCheck className="h-4 w-4 text-emerald-600" />
              Overall Attendance
            </div>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {overallPercentage}%{" "}
              <span className="font-normal text-slate-500">
                ({totalAttended}/{totalHeld} classes)
              </span>
            </p>
          </div>
        </div>
      </section>

      {/* Core Attendly Attendance Tracker */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Class Attendance Tracker</h2>
            <p className="text-sm text-slate-600">
              Add your semester subjects and log attendance to stay above your target percentage.
            </p>
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
            {error}
          </div>
        )}

        <form onSubmit={handleAddSubject} className="mt-5 grid gap-3 sm:grid-cols-4">
          <input
            type="text"
            required
            value={newCode}
            onChange={(e) => setNewCode(e.target.value)}
            placeholder="Course code (e.g. CS301)"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase focus:border-indigo-500 focus:outline-none"
          />
          <input
            type="text"
            required
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Subject name (e.g. Operating Systems)"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none sm:col-span-2"
          />
          <div className="flex gap-2">
            <input
              type="number"
              min={1}
              max={100}
              value={newTarget}
              onChange={(e) => setNewTarget(e.target.value)}
              title="Target %"
              className="w-20 rounded-lg border border-slate-300 px-2.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              Add
            </button>
          </div>
        </form>

        {subjects.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-8 text-center">
            <p className="text-sm font-medium text-slate-700">No subjects added yet.</p>
            <p className="mt-1 text-xs text-slate-500">
              Add your first subject above to start tracking your attendance percentage.
            </p>
          </div>
        ) : (
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {subjects.map((subject) => {
              const healthy = subject.percentage >= subject.target_percentage;
              return (
                <div
                  key={subject.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-semibold text-indigo-700">
                        {subject.code}
                      </span>
                      <h3 className="font-semibold text-slate-900">{subject.name}</h3>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        healthy
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {subject.percentage}%
                    </span>
                  </div>

                  <p className="mt-2 text-xs text-slate-600">
                    Attended {subject.attended} of {subject.total_held} classes &middot; Target{" "}
                    {subject.target_percentage}%
                  </p>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleLogAttendance(subject.id, "present")}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Present
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleLogAttendance(subject.id, "absent")}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Absent
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleLogAttendance(subject.id, "cancelled")}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                    >
                      Cancelled
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
