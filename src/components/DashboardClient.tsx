"use client";

import { useCallback, useDeferredValue, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { BookOpen, Building2, Hash, Plus, Search, UserCheck } from "lucide-react";
import { AttendlyIdBadge } from "@/components/AttendlyIdBadge";
import { PersonalizedGreeting } from "@/components/PersonalizedGreeting";
import { StudentAvatar } from "@/components/StudentAvatar";
import { SubjectCard, type SubjectFeedback } from "@/components/SubjectCard";
import { formatLocalDateKey } from "@/lib/calendar";
import type { AttendanceStatus, StudentProfile, SubjectWithStats } from "@/types/student";

interface DashboardClientProps {
  profile: StudentProfile;
  initialSubjects: SubjectWithStats[];
}

function getTodayLog(subject: SubjectWithStats, todayKey: string) {
  return subject.recent_logs.find((l) => l.session_date === todayKey) ?? null;
}

function applyOptimisticAttendance(
  subject: SubjectWithStats,
  nextStatus: AttendanceStatus,
  tempLogId: string,
  sessionDate: string
): SubjectWithStats {
  const existingToday = getTodayLog(subject, sessionDate);
  let attended = subject.attended;
  let total_held = subject.total_held;

  if (existingToday) {
    if (existingToday.status === "present") attended = Math.max(0, attended - 1);
    if (existingToday.status !== "holiday") total_held = Math.max(0, total_held - 1);
  }

  if (nextStatus === "present") attended += 1;
  if (nextStatus !== "holiday") total_held += 1;

  const absent = Math.max(0, total_held - attended);
  const percentage = total_held > 0 ? Math.round((attended / total_held) * 100) : 100;

  const filteredLogs = subject.recent_logs.filter((l) => l.session_date !== sessionDate);
  const updatedTodayLog = {
    id: existingToday ? existingToday.id : tempLogId,
    session_date: sessionDate,
    status: nextStatus,
  };

  return {
    ...subject,
    attended,
    absent,
    total_held,
    percentage,
    recent_logs: [updatedTodayLog, ...filteredLogs].slice(0, 5),
  };
}

export function DashboardClient({ profile, initialSubjects }: DashboardClientProps) {
  const [subjects, setSubjects] = useState<SubjectWithStats[]>(initialSubjects);
  const subjectsRef = useRef(subjects);
  subjectsRef.current = subjects;

  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [newTarget, setNewTarget] = useState("75");
  const [filterQuery, setFilterQuery] = useState("");
  const deferredFilter = useDeferredValue(filterQuery);

  const [addingSubject, setAddingSubject] = useState(false);
  const [pendingBySubject, setPendingBySubject] = useState<
    Record<string, AttendanceStatus | undefined>
  >({});
  const [feedbackBySubject, setFeedbackBySubject] = useState<
    Record<string, SubjectFeedback | undefined>
  >({});
  const [error, setError] = useState<string | null>(null);

  const todayKey = formatLocalDateKey(new Date());

  const { totalAttended, totalAbsent, totalHeld, overallPercentage } = useMemo(() => {
    let attendedSum = 0;
    let heldSum = 0;
    for (const s of subjects) {
      attendedSum += s.attended;
      heldSum += s.total_held;
    }
    return {
      totalAttended: attendedSum,
      totalAbsent: Math.max(0, heldSum - attendedSum),
      totalHeld: heldSum,
      overallPercentage: heldSum > 0 ? Math.round((attendedSum / heldSum) * 100) : 100,
    };
  }, [subjects]);

  const filteredSubjects = useMemo(() => {
    const q = deferredFilter.trim().toLowerCase();
    if (!q) return subjects;
    return subjects.filter(
      (s) => s.code.toLowerCase().includes(q) || s.name.toLowerCase().includes(q)
    );
  }, [subjects, deferredFilter]);

  async function handleAddSubject(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setAddingSubject(true);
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
            absent: 0,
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
      setAddingSubject(false);
    }
  }

  const handleLogAttendance = useCallback(async (subjectId: string, status: AttendanceStatus) => {
    setError(null);
    const previousSubject = subjectsRef.current.find((s) => s.id === subjectId);
    if (!previousSubject) return;

    const currentTodayKey = formatLocalDateKey(new Date());
    const existingToday = getTodayLog(previousSubject, currentTodayKey);

    // Prevent duplicate attendance submission for the same subject, date, and status
    if (existingToday && existingToday.status === status) {
      const altHint = status === "present" ? "Absent" : "Present";
      setFeedbackBySubject((prev) => ({
        ...prev,
        [subjectId]: {
          type: "info",
          message: `Today is already marked ${status}. Click ${altHint} to correct it.`,
        },
      }));
      return;
    }

    const tempLogId = `optimistic-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    // Immediate optimistic UI update (0ms wait)
    setSubjects((prev) =>
      prev.map((s) =>
        s.id === subjectId ? applyOptimisticAttendance(s, status, tempLogId, currentTodayKey) : s
      )
    );
    setPendingBySubject((prev) => ({ ...prev, [subjectId]: status }));
    setFeedbackBySubject((prev) => {
      const next = { ...prev };
      delete next[subjectId];
      return next;
    });

    try {
      const canPatchExisting = existingToday && !existingToday.id.startsWith("optimistic-");
      const res = await fetch("/api/attendance", {
        method: canPatchExisting ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          canPatchExisting
            ? {
                id: existingToday.id,
                status,
              }
            : {
                action: "log_attendance",
                subject_id: subjectId,
                status,
                session_date: currentTodayKey,
              }
        ),
      });

      const data = await res.json();
      if (!res.ok || !data.log) {
        setSubjects((prev) => prev.map((s) => (s.id === subjectId ? previousSubject : s)));
        const msg = data.error || "Failed to log attendance.";
        setFeedbackBySubject((prev) => ({
          ...prev,
          [subjectId]: { type: "error", message: msg },
        }));
        return;
      }

      // Reconcile optimistic log ID with real server ID
      setSubjects((prev) =>
        prev.map((s) =>
          s.id === subjectId
            ? {
                ...s,
                recent_logs: s.recent_logs.map((l) =>
                  l.session_date === currentTodayKey
                    ? {
                        id: data.log.id,
                        session_date: data.log.session_date,
                        status: data.log.status,
                      }
                    : l
                ),
              }
            : s
        )
      );

      const label = status === "present" ? "Present" : status === "absent" ? "Absent" : "Holiday";
      const verb = existingToday || data.action === "updated" ? "Updated today's status to" : "Marked today as";
      setFeedbackBySubject((prev) => ({
        ...prev,
        [subjectId]: { type: "success", message: `${verb} ${label}.` },
      }));
    } catch {
      setSubjects((prev) => prev.map((s) => (s.id === subjectId ? previousSubject : s)));
      const msg = "Network error while logging attendance.";
      setFeedbackBySubject((prev) => ({
        ...prev,
        [subjectId]: { type: "error", message: msg },
      }));
    } finally {
      setPendingBySubject((prev) => {
        const next = { ...prev };
        delete next[subjectId];
        return next;
      });
    }
  }, []);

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
                ({totalAttended} Present &middot; {totalAbsent} Absent &middot; {totalHeld} total)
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
              Add your semester subjects and log today&apos;s attendance to stay above your target
              percentage.
            </p>
          </div>
          {subjects.length > 0 && (
            <div className="relative w-full sm:w-60">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                placeholder="Filter subjects..."
                aria-label="Filter subjects"
                className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          )}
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
              disabled={addingSubject}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              {addingSubject ? "Adding..." : "Add"}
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
        ) : filteredSubjects.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-8 text-center">
            <p className="text-sm font-medium text-slate-700">
              No subjects match &ldquo;{filterQuery}&rdquo;.
            </p>
          </div>
        ) : (
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {filteredSubjects.map((subject) => (
              <SubjectCard
                key={subject.id}
                subject={subject}
                todayStatus={getTodayLog(subject, todayKey)?.status ?? null}
                pendingStatus={pendingBySubject[subject.id]}
                feedback={feedbackBySubject[subject.id]}
                onLogAttendance={handleLogAttendance}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
