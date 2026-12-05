"use client";

import { useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import {
  buildSubjectSummaryFromLogs,
  calculateAttendanceStats,
  filterAttendanceLogs,
} from "@/lib/attendance";
import {
  CALENDAR_WEEKDAY_LABELS,
  formatLocalDateKey,
  formatMonthTitle,
  getDayIndicatorSummary,
  getMonthGridCells,
  shiftCalendarMonth,
} from "@/lib/calendar";
import type { AttendanceLogRecord, AttendanceStatus, SubjectRecord } from "@/types/student";

interface CalendarClientProps {
  initialSubjects: SubjectRecord[];
  initialLogs: AttendanceLogRecord[];
}

const STATUS_BADGE_STYLES: Record<AttendanceStatus, string> = {
  present: "bg-emerald-100 text-emerald-800 border-emerald-200",
  absent: "bg-rose-100 text-rose-800 border-rose-200",
  holiday: "bg-slate-200 text-slate-700 border-slate-300",
};

const STATUS_LABELS: Record<AttendanceStatus, string> = {
  present: "Present",
  absent: "Absent",
  holiday: "Holiday",
};

export function CalendarClient({ initialSubjects, initialLogs }: CalendarClientProps) {
  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => formatLocalDateKey(today), [today]);

  const [logs, setLogs] = useState<AttendanceLogRecord[]>(initialLogs);
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);

  const [subjectFilter, setSubjectFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<AttendanceStatus | "all">("all");

  // Edit record state
  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [editStatus, setEditStatus] = useState<AttendanceStatus>("present");
  const [editNotes, setEditNotes] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);

  // Quick-add record on selected date
  const [addSubjectId, setAddSubjectId] = useState<string>(initialSubjects[0]?.id ?? "");
  const [addStatus, setAddStatus] = useState<AttendanceStatus>("present");
  const [addNotes, setAddNotes] = useState("");
  const [adding, setAdding] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const monthPrefix = useMemo(
    () => `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}`,
    [viewYear, viewMonth]
  );

  const filteredLogs = useMemo(
    () => filterAttendanceLogs(logs, { subjectId: subjectFilter, status: statusFilter }),
    [logs, subjectFilter, statusFilter]
  );

  const monthLogs = useMemo(
    () => filteredLogs.filter((log) => log.session_date.startsWith(monthPrefix)),
    [filteredLogs, monthPrefix]
  );

  const monthStats = useMemo(() => calculateAttendanceStats(monthLogs), [monthLogs]);

  const subjectSummary = useMemo(() => {
    const targetSubjects =
      subjectFilter === "all"
        ? initialSubjects
        : initialSubjects.filter((s) => s.id === subjectFilter);
    return buildSubjectSummaryFromLogs(targetSubjects, monthLogs);
  }, [initialSubjects, monthLogs, subjectFilter]);

  const logsByDate = useMemo(() => {
    const map = new Map<string, AttendanceLogRecord[]>();
    for (const log of filteredLogs) {
      const existing = map.get(log.session_date) ?? [];
      existing.push(log);
      map.set(log.session_date, existing);
    }
    return map;
  }, [filteredLogs]);

  const gridCells = useMemo(
    () => getMonthGridCells(viewYear, viewMonth, today),
    [viewYear, viewMonth, today]
  );

  const selectedDateLogs = useMemo(
    () => logsByDate.get(selectedDate) ?? [],
    [logsByDate, selectedDate]
  );

  const selectedDateClassCount = useMemo(
    () => selectedDateLogs.filter((l) => l.status !== "holiday").length,
    [selectedDateLogs]
  );

  function handlePrevMonth() {
    const next = shiftCalendarMonth(viewYear, viewMonth, -1);
    setViewYear(next.year);
    setViewMonth(next.monthIndex);
  }

  function handleNextMonth() {
    const next = shiftCalendarMonth(viewYear, viewMonth, 1);
    setViewYear(next.year);
    setViewMonth(next.monthIndex);
  }

  function handleToday() {
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    setSelectedDate(todayKey);
  }

  function startEdit(log: AttendanceLogRecord) {
    setError(null);
    setEditingLogId(log.id);
    setEditStatus(log.status);
    setEditNotes(log.notes ?? "");
  }

  async function handleSaveEdit(logId: string) {
    setError(null);
    setSavingId(logId);
    try {
      const res = await fetch("/api/attendance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: logId,
          status: editStatus,
          notes: editNotes || null,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.log) {
        setError(data.error || "Unable to update attendance record.");
        return;
      }

      setLogs((prev) =>
        prev.map((item) =>
          item.id === logId
            ? {
                ...item,
                status: data.log.status as AttendanceStatus,
                notes: data.log.notes ?? null,
              }
            : item
        )
      );
      setEditingLogId(null);
    } catch {
      setError("Network error while updating attendance record.");
    } finally {
      setSavingId(null);
    }
  }

  async function handleDelete(logId: string) {
    setError(null);
    setSavingId(logId);
    try {
      const res = await fetch(`/api/attendance?id=${encodeURIComponent(logId)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to delete attendance record.");
        return;
      }
      setLogs((prev) => prev.filter((item) => item.id !== logId));
      if (editingLogId === logId) setEditingLogId(null);
    } catch {
      setError("Network error while deleting attendance record.");
    } finally {
      setSavingId(null);
    }
  }

  async function handleAddForDate(event: React.FormEvent) {
    event.preventDefault();
    if (!addSubjectId) return;
    setError(null);
    setAdding(true);

    try {
      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "log_attendance",
          subject_id: addSubjectId,
          status: addStatus,
          session_date: selectedDate,
          notes: addNotes || null,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.log) {
        setError(data.error || "Unable to log attendance for this date.");
        return;
      }

      const subject = initialSubjects.find((s) => s.id === addSubjectId);
      const newRecord: AttendanceLogRecord = {
        id: data.log.id,
        subject_id: data.log.subject_id,
        subject_code: subject?.code ?? "SUB",
        subject_name: subject?.name ?? "Subject",
        session_date: data.log.session_date,
        status: data.log.status as AttendanceStatus,
        notes: data.log.notes ?? null,
        created_at: data.log.created_at ?? new Date().toISOString(),
      };

      setLogs((prev) => [newRecord, ...prev]);
      setAddNotes("");
    } catch {
      setError("Network error while logging attendance.");
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header & Filters */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 shrink-0">
              <CalendarDays className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Attendance Calendar</h1>
              <p className="text-sm text-slate-600">
                Review daily attendance, inspect subject records, and edit or remove entries.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Filter by subject"
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
            >
              <option value="all">All subjects</option>
              {initialSubjects.map((subj) => (
                <option key={subj.id} value={subj.id}>
                  {subj.code} — {subj.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by attendance status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as AttendanceStatus | "all")}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
            >
              <option value="all">All statuses</option>
              <option value="present">Present</option>
              <option value="absent">Absent</option>
              <option value="holiday">Holiday</option>
            </select>
          </div>
        </div>

        {/* Monthly Summary Stats */}
        <div className="mt-6 grid gap-3 sm:grid-cols-4">
          <div className="rounded-xl bg-slate-50 p-4">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Total Classes
            </p>
            <p className="mt-1 text-2xl font-bold text-slate-900" data-testid="summary-total">
              {monthStats.totalClasses}
            </p>
          </div>
          <div className="rounded-xl bg-emerald-50/70 p-4">
            <p className="text-xs font-medium uppercase tracking-wider text-emerald-700">
              Present
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-800" data-testid="summary-present">
              {monthStats.present}
            </p>
          </div>
          <div className="rounded-xl bg-rose-50/70 p-4">
            <p className="text-xs font-medium uppercase tracking-wider text-rose-700">
              Absent
            </p>
            <p className="mt-1 text-2xl font-bold text-rose-800" data-testid="summary-absent">
              {monthStats.absent}
            </p>
          </div>
          <div className="rounded-xl bg-indigo-50/70 p-4">
            <p className="text-xs font-medium uppercase tracking-wider text-indigo-700">
              Attendance %
            </p>
            <p
              className="mt-1 text-2xl font-bold text-indigo-900"
              data-testid="summary-percentage"
            >
              {monthStats.percentage}%
            </p>
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {error}
        </div>
      )}

      {/* Calendar Grid + Selected Date Inspector */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2">
          {/* Month Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
            <h2 className="text-lg font-bold text-slate-900" data-testid="calendar-month-title">
              {formatMonthTitle(viewYear, viewMonth)}
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrevMonth}
                aria-label="Previous month"
                className="rounded-lg border border-slate-200 bg-white p-2 text-slate-700 transition hover:bg-slate-50"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleToday}
                className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
              >
                Today
              </button>
              <button
                type="button"
                onClick={handleNextMonth}
                aria-label="Next month"
                className="rounded-lg border border-slate-200 bg-white p-2 text-slate-700 transition hover:bg-slate-50"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Weekday Headers (Monday through Sunday) */}
          <div className="grid grid-cols-7 gap-1.5 pb-2 text-center text-xs font-semibold uppercase tracking-wider text-slate-500">
            {CALENDAR_WEEKDAY_LABELS.map((day) => (
              <div key={day} className="py-1">
                {day}
              </div>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-1.5">
            {gridCells.map((cell) => {
              const dayLogs = logsByDate.get(cell.dateKey) ?? [];
              const summary = getDayIndicatorSummary(dayLogs);
              const isSelected = cell.dateKey === selectedDate;

              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => setSelectedDate(cell.dateKey)}
                  aria-label={`Select ${cell.dateKey}`}
                  aria-pressed={isSelected}
                  data-testid={`calendar-day-${cell.dateKey}`}
                  className={`flex min-h-[72px] flex-col justify-between rounded-xl border p-2 text-left transition ${
                    isSelected
                      ? "border-indigo-600 bg-indigo-50/60 ring-2 ring-indigo-500/20"
                      : cell.isToday
                      ? "border-indigo-300 bg-indigo-50/30"
                      : cell.inCurrentMonth
                      ? "border-slate-200 bg-white hover:bg-slate-50"
                      : "border-slate-100 bg-slate-50/50 text-slate-400 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-xs font-semibold ${
                        cell.isToday
                          ? "flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-white"
                          : cell.inCurrentMonth
                          ? "text-slate-800"
                          : "text-slate-400"
                      }`}
                    >
                      {cell.dayOfMonth}
                    </span>
                    {summary.totalRecords > 0 && (
                      <span className="text-[10px] font-medium text-slate-500">
                        {summary.totalRecords}
                      </span>
                    )}
                  </div>

                  {/* Attendance Status Indicators */}
                  {summary.totalRecords > 0 ? (
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      {summary.presentCount > 0 && (
                        <span
                          title={`${summary.presentCount} Present`}
                          data-testid={`indicator-present-${cell.dateKey}`}
                          className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800"
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          {summary.presentCount}
                        </span>
                      )}
                      {summary.absentCount > 0 && (
                        <span
                          title={`${summary.absentCount} Absent`}
                          data-testid={`indicator-absent-${cell.dateKey}`}
                          className="inline-flex items-center gap-0.5 rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800"
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                          {summary.absentCount}
                        </span>
                      )}
                      {summary.holidayCount > 0 && (
                        <span
                          title={`${summary.holidayCount} Holiday`}
                          data-testid={`indicator-holiday-${cell.dateKey}`}
                          className="inline-flex items-center gap-0.5 rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700"
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-slate-500" />
                          {summary.holidayCount}
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="h-3" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Legend */}
          <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-slate-100 pt-3 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Present
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Absent
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-slate-400" /> Holiday
            </span>
          </div>
        </section>

        {/* Date Details & Edit Panel */}
        <aside className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="font-bold text-slate-900" data-testid="selected-date-heading">
                {selectedDate}
              </h2>
              <p className="text-xs text-slate-500">
                {selectedDateClassCount} {selectedDateClassCount === 1 ? "class" : "classes"} &middot;{" "}
                {selectedDateLogs.length} {selectedDateLogs.length === 1 ? "record" : "records"}
              </p>
            </div>
          </div>

          {selectedDateLogs.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center">
              <p className="text-sm font-medium text-slate-700">No attendance records</p>
              <p className="mt-1 text-xs text-slate-500">
                No classes or holidays recorded for {selectedDate}.
              </p>
            </div>
          ) : (
            <ul className="mt-4 space-y-3">
              {selectedDateLogs.map((log) => (
                <li
                  key={log.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5"
                >
                  {editingLogId === log.id ? (
                    <div className="space-y-2.5">
                      <p className="text-xs font-semibold text-slate-800">
                        {log.subject_code} — {log.subject_name}
                      </p>
                      <select
                        aria-label="Edit status"
                        value={editStatus}
                        onChange={(e) => setEditStatus(e.target.value as AttendanceStatus)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      >
                        <option value="present">Present</option>
                        <option value="absent">Absent</option>
                        <option value="holiday">Holiday</option>
                      </select>
                      <input
                        type="text"
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        placeholder="Optional notes"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={savingId === log.id}
                          onClick={() => handleSaveEdit(log.id)}
                          className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                        >
                          {savingId === log.id ? "Saving..." : "Save"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingLogId(null)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50"
                        >
                          <X className="h-3 w-3" /> Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-[11px] font-semibold text-indigo-700">
                          {log.subject_code}
                        </p>
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {log.subject_name}
                        </p>
                        <span
                          className={`mt-1.5 inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ${STATUS_BADGE_STYLES[log.status]}`}
                        >
                          {STATUS_LABELS[log.status]}
                        </span>
                        {log.notes && (
                          <p className="mt-1.5 text-xs text-slate-600">{log.notes}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEdit(log)}
                          aria-label={`Edit ${log.subject_name} record`}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={savingId === log.id}
                          onClick={() => handleDelete(log.id)}
                          aria-label={`Delete ${log.subject_name} record`}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-100 hover:text-rose-700 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          {/* Quick-add attendance record on selected date */}
          {initialSubjects.length > 0 && (
            <form
              onSubmit={handleAddForDate}
              className="mt-5 space-y-2.5 border-t border-slate-100 pt-4"
            >
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Log record for {selectedDate}
              </p>
              <select
                aria-label="Subject for date"
                value={addSubjectId}
                onChange={(e) => setAddSubjectId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                {initialSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <select
                  aria-label="Status for date"
                  value={addStatus}
                  onChange={(e) => setAddStatus(e.target.value as AttendanceStatus)}
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="present">Present</option>
                  <option value="absent">Absent</option>
                  <option value="holiday">Holiday</option>
                </select>
                <button
                  type="submit"
                  disabled={adding}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {adding ? "Adding..." : "Add"}
                </button>
              </div>
              <input
                type="text"
                value={addNotes}
                onChange={(e) => setAddNotes(e.target.value)}
                placeholder="Optional note..."
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
            </form>
          )}
        </aside>
      </div>

      {/* Subject-wise Attendance Summary */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="text-lg font-bold text-slate-900">
          Subject-wise Summary ({formatMonthTitle(viewYear, viewMonth)})
        </h2>
        {subjectSummary.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">
            No subjects configured yet. Add subjects on the Dashboard to see subject-wise summaries.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                  <th className="py-2 pr-4">Subject</th>
                  <th className="py-2 px-3">Present</th>
                  <th className="py-2 px-3">Absent</th>
                  <th className="py-2 px-3">Holiday</th>
                  <th className="py-2 px-3">Total</th>
                  <th className="py-2 pl-3 text-right">Attendance %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subjectSummary.map((row) => (
                  <tr key={row.subject_id}>
                    <td className="py-2.5 pr-4">
                      <span className="font-mono text-xs font-semibold text-indigo-700">
                        {row.code}
                      </span>{" "}
                      <span className="font-medium text-slate-900">{row.name}</span>
                    </td>
                    <td className="py-2.5 px-3 font-medium text-emerald-700">{row.present}</td>
                    <td className="py-2.5 px-3 font-medium text-rose-700">{row.absent}</td>
                    <td className="py-2.5 px-3 text-slate-600">{row.holidays}</td>
                    <td className="py-2.5 px-3 text-slate-800">{row.totalClasses}</td>
                    <td className="py-2.5 pl-3 text-right font-bold text-slate-900">
                      {row.percentage}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
