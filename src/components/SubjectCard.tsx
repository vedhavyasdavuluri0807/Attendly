"use client";

import { memo } from "react";
import { CalendarOff, CheckCircle2, XCircle } from "lucide-react";
import type { AttendanceStatus, SubjectWithStats } from "@/types/student";

interface SubjectCardProps {
  subject: SubjectWithStats;
  pendingStatus?: AttendanceStatus;
  onLogAttendance: (subjectId: string, status: AttendanceStatus) => void;
}

export const SubjectCard = memo(function SubjectCard({
  subject,
  pendingStatus,
  onLogAttendance,
}: SubjectCardProps) {
  const healthy = subject.percentage >= subject.target_percentage;

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-semibold text-indigo-700">
              {subject.code}
            </span>
            {pendingStatus && (
              <span className="text-[11px] font-medium text-slate-500" aria-live="polite">
                Saving...
              </span>
            )}
          </div>
          <h3 className="font-semibold text-slate-900">{subject.name}</h3>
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
        Attended {subject.attended} of {subject.total_held} classes &middot; Target{" "}
        {subject.target_percentage}%
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onLogAttendance(subject.id, "present")}
          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 active:scale-[0.98]"
        >
          <CheckCircle2 className="h-3.5 w-3.5" /> Present
        </button>
        <button
          type="button"
          onClick={() => onLogAttendance(subject.id, "absent")}
          className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-700 active:scale-[0.98]"
        >
          <XCircle className="h-3.5 w-3.5" /> Absent
        </button>
        <button
          type="button"
          onClick={() => onLogAttendance(subject.id, "holiday")}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 active:scale-[0.98]"
        >
          <CalendarOff className="h-3.5 w-3.5" /> Holiday
        </button>
      </div>
    </div>
  );
});
