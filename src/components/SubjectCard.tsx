"use client";

import { memo } from "react";
import { CalendarOff, Check, CheckCircle2, XCircle } from "lucide-react";
import type { AttendanceStatus, SubjectWithStats } from "@/types/student";

export interface SubjectFeedback {
  type: "success" | "error" | "info";
  message: string;
}

interface SubjectCardProps {
  subject: SubjectWithStats;
  todayStatus?: AttendanceStatus | null;
  pendingStatus?: AttendanceStatus;
  feedback?: SubjectFeedback;
  onLogAttendance: (subjectId: string, status: AttendanceStatus) => void;
}

export const SubjectCard = memo(function SubjectCard({
  subject,
  todayStatus,
  pendingStatus,
  feedback,
  onLogAttendance,
}: SubjectCardProps) {
  const healthy = subject.percentage >= subject.target_percentage;
  const absentCount = subject.absent ?? Math.max(0, subject.total_held - subject.attended);

  return (
    <div
      className="rounded-xl border border-slate-200 bg-slate-50/60 p-4"
      data-testid={`subject-card-${subject.code}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-semibold text-indigo-700">
              {subject.code}
            </span>
            {todayStatus && (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                  todayStatus === "present"
                    ? "bg-emerald-100 text-emerald-800"
                    : todayStatus === "absent"
                    ? "bg-rose-100 text-rose-800"
                    : "bg-slate-200 text-slate-700"
                }`}
              >
                Today: {todayStatus}
              </span>
            )}
            {pendingStatus && (
              <span className="text-[11px] font-medium text-slate-500" aria-live="polite">
                Saving...
              </span>
            )}
          </div>
          <h3 className="mt-0.5 font-semibold text-slate-900">{subject.name}</h3>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
            healthy ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
          }`}
        >
          {subject.percentage}%
        </span>
      </div>

      <p className="mt-2 text-xs text-slate-600">
        Present <strong className="text-emerald-700">{subject.attended}</strong> &middot; Absent{" "}
        <strong className="text-rose-700">{absentCount}</strong> &middot; Attended{" "}
        {subject.attended} of {subject.total_held} classes &middot; Target{" "}
        {subject.target_percentage}%
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={Boolean(pendingStatus)}
          aria-pressed={todayStatus === "present"}
          onClick={() => onLogAttendance(subject.id, "present")}
          className={`inline-flex items-center gap-1 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white transition active:scale-[0.98] disabled:opacity-70 ${
            todayStatus === "present"
              ? "bg-emerald-700 ring-2 ring-emerald-400/60"
              : "bg-emerald-600 hover:bg-emerald-700"
          }`}
        >
          {todayStatus === "present" ? (
            <Check className="h-3.5 w-3.5" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5" />
          )}
          Present
        </button>

        <button
          type="button"
          disabled={Boolean(pendingStatus)}
          aria-pressed={todayStatus === "absent"}
          onClick={() => onLogAttendance(subject.id, "absent")}
          className={`inline-flex items-center gap-1 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white transition active:scale-[0.98] disabled:opacity-70 ${
            todayStatus === "absent"
              ? "bg-rose-700 ring-2 ring-rose-400/60"
              : "bg-rose-600 hover:bg-rose-700"
          }`}
        >
          {todayStatus === "absent" ? (
            <Check className="h-3.5 w-3.5" />
          ) : (
            <XCircle className="h-3.5 w-3.5" />
          )}
          Absent
        </button>

        <button
          type="button"
          disabled={Boolean(pendingStatus)}
          aria-pressed={todayStatus === "holiday"}
          onClick={() => onLogAttendance(subject.id, "holiday")}
          className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-medium transition active:scale-[0.98] disabled:opacity-70 ${
            todayStatus === "holiday"
              ? "border-slate-400 bg-slate-200 text-slate-900"
              : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
          }`}
        >
          <CalendarOff className="h-3.5 w-3.5" /> Holiday
        </button>
      </div>

      {feedback && (
        <p
          role={feedback.type === "error" ? "alert" : "status"}
          className={`mt-2.5 text-xs font-medium ${
            feedback.type === "error"
              ? "text-rose-700"
              : feedback.type === "info"
              ? "text-amber-700"
              : "text-emerald-700"
          }`}
        >
          {feedback.message}
        </p>
      )}
    </div>
  );
});
