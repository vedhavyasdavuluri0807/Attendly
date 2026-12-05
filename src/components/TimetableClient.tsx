"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  Coffee,
  Download,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  Upload,
  UserCheck,
  X,
} from "lucide-react";
import {
  findOverlappingTimetableEntry,
  formatTimeDisplay,
  getLiveTimetableStatus,
  hasValidTimeRange,
  sortTimetableEntries,
  TIMETABLE_WEEKDAYS,
} from "@/lib/timetable";
import { downloadTimetableExcel } from "@/lib/timetable-excel";
import type { SubjectRecord, TimetableEntry, TimetableEntryType } from "@/types/student";

const LazyTimetableExcelImporter = dynamic(
  () => import("@/components/TimetableExcelImporter").then((m) => m.TimetableExcelImporter),
  {
    loading: () => (
      <div className="h-32 animate-pulse rounded-2xl border border-indigo-200 bg-white p-6" />
    ),
  }
);

interface TimetableClientProps {
  initialSubjects: SubjectRecord[];
  initialEntries: TimetableEntry[];
  studentName?: string;
}

export function TimetableClient({
  initialSubjects,
  initialEntries,
  studentName,
}: TimetableClientProps) {
  const [entries, setEntries] = useState<TimetableEntry[]>(initialEntries);
  const [viewMode, setViewMode] = useState<"weekly" | "today">("weekly");
  const [now, setNow] = useState<Date>(() => new Date());
  const [showImporter, setShowImporter] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importSummary, setImportSummary] = useState<string | null>(null);

  // Form state (supports both Add and Edit)
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [entryType, setEntryType] = useState<TimetableEntryType>("class");
  const [weekday, setWeekday] = useState<number>(1);
  const [subjectId, setSubjectId] = useState<string>(initialSubjects[0]?.id ?? "custom");
  const [subjectName, setSubjectName] = useState<string>(initialSubjects[0]?.name ?? "");
  const [facultyName, setFacultyName] = useState("");
  const [classroom, setClassroom] = useState("");
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:00");
  const [notes, setNotes] = useState("");

  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const liveStatus = useMemo(() => getLiveTimetableStatus(entries, now), [entries, now]);

  const entriesByWeekday = useMemo(() => {
    const map = new Map<number, TimetableEntry[]>();
    for (const day of TIMETABLE_WEEKDAYS) {
      map.set(day.value, []);
    }
    for (const entry of sortTimetableEntries(entries)) {
      const list = map.get(entry.weekday) ?? [];
      list.push(entry);
      map.set(entry.weekday, list);
    }
    return map;
  }, [entries]);

  function openAddForm(defaultWeekday?: number) {
    setError(null);
    setEditingId(null);
    setEntryType("class");
    setWeekday(defaultWeekday ?? liveStatus.todayWeekday ?? 1);
    const firstSubj = initialSubjects[0];
    setSubjectId(firstSubj ? firstSubj.id : "custom");
    setSubjectName(firstSubj ? firstSubj.name : "");
    setFacultyName("");
    setClassroom("");
    setStartTime("09:00");
    setEndTime("10:00");
    setNotes("");
    setShowForm(true);
  }

  function openEditForm(entry: TimetableEntry) {
    setError(null);
    setEditingId(entry.id);
    setEntryType(entry.entry_type);
    setWeekday(entry.weekday);
    setSubjectId(entry.subject_id ?? "custom");
    setSubjectName(entry.subject_name);
    setFacultyName(entry.faculty_name ?? "");
    setClassroom(entry.classroom ?? "");
    setStartTime(entry.start_time);
    setEndTime(entry.end_time);
    setNotes(entry.notes ?? "");
    setShowForm(true);
  }

  function handleSubjectSelectChange(val: string) {
    setSubjectId(val);
    if (val !== "custom") {
      const found = initialSubjects.find((s) => s.id === val);
      if (found) setSubjectName(found.name);
    } else if (entryType === "class") {
      setSubjectName("");
    }
  }

  function handleEntryTypeChange(nextType: TimetableEntryType) {
    setEntryType(nextType);
    if (nextType === "break") {
      setSubjectId("custom");
      if (!subjectName || initialSubjects.some((s) => s.name === subjectName)) {
        setSubjectName("Lunch Break");
      }
      setFacultyName("");
    } else if (initialSubjects[0]) {
      setSubjectId(initialSubjects[0].id);
      setSubjectName(initialSubjects[0].name);
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (!hasValidTimeRange(startTime, endTime)) {
      setError("End time must be after start time.");
      return;
    }

    const overlap = findOverlappingTimetableEntry(
      { weekday, start_time: startTime, end_time: endTime },
      entries,
      editingId ?? undefined
    );
    if (overlap) {
      setError(
        `This slot overlaps with "${overlap.subject_name}" (${formatTimeDisplay(
          overlap.start_time
        )} – ${formatTimeDisplay(overlap.end_time)}).`
      );
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...(editingId ? { id: editingId } : {}),
        weekday,
        subject_id: entryType === "break" || subjectId === "custom" ? null : subjectId,
        subject_name: subjectName.trim(),
        entry_type: entryType,
        faculty_name: entryType === "break" ? null : facultyName.trim() || null,
        classroom: classroom.trim() || null,
        start_time: startTime,
        end_time: endTime,
        notes: notes.trim() || null,
      };

      const res = await fetch("/api/timetable", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.entry) {
        setError(data.error || "Unable to save timetable slot.");
        return;
      }

      if (editingId) {
        setEntries((prev) =>
          sortTimetableEntries(prev.map((e) => (e.id === editingId ? data.entry : e)))
        );
      } else {
        setEntries((prev) => sortTimetableEntries([...prev, data.entry]));
      }
      setShowForm(false);
      setEditingId(null);
    } catch {
      setError("Network error while saving timetable slot.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(entryId: string) {
    setError(null);
    setDeletingId(entryId);
    try {
      const res = await fetch(`/api/timetable?id=${encodeURIComponent(entryId)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to delete timetable entry.");
        return;
      }
      setEntries((prev) => prev.filter((e) => e.id !== entryId));
      if (editingId === entryId) {
        setShowForm(false);
        setEditingId(null);
      }
    } catch {
      setError("Network error while deleting timetable entry.");
    } finally {
      setDeletingId(null);
    }
  }

  async function handleExportExcel() {
    setError(null);
    setExporting(true);
    try {
      await downloadTimetableExcel(entries, studentName);
    } catch {
      setError("Unable to export timetable to Excel.");
    } finally {
      setExporting(false);
    }
  }

  const visibleWeekdays =
    viewMode === "today"
      ? TIMETABLE_WEEKDAYS.filter((d) => d.value === liveStatus.todayWeekday)
      : TIMETABLE_WEEKDAYS;

  return (
    <div className="space-y-6">
      {/* Header & Quick Summary */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 shrink-0">
              <CalendarClock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Personal Timetable</h1>
              <p className="text-sm text-slate-600">
                Manage your Monday–Saturday schedule, breaks, faculty, and classrooms.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => setViewMode("weekly")}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  viewMode === "weekly"
                    ? "bg-white text-indigo-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Full Weekly
              </button>
              <button
                type="button"
                onClick={() => setViewMode("today")}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  viewMode === "today"
                    ? "bg-white text-indigo-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Today&apos;s Timetable
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setError(null);
                setImportSummary(null);
                setShowImporter((prev) => !prev);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <Upload className="h-3.5 w-3.5 text-indigo-600" /> Import Excel
            </button>

            <button
              type="button"
              disabled={exporting || entries.length === 0}
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 text-indigo-600" />{" "}
              {exporting ? "Exporting..." : "Export Excel"}
            </button>

            <button
              type="button"
              onClick={() => openAddForm()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" /> Add Class
            </button>
          </div>
        </div>

        {/* Quick Views: Current Class, Next Upcoming Class, Today's Class Count */}
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Current Class
            </p>
            {liveStatus.currentClass ? (
              <div className="mt-1">
                <p className="font-bold text-emerald-700" data-testid="current-class-name">
                  {liveStatus.currentClass.subject_name}
                </p>
                <p className="text-xs text-slate-600">
                  {formatTimeDisplay(liveStatus.currentClass.start_time)} &ndash;{" "}
                  {formatTimeDisplay(liveStatus.currentClass.end_time)}
                  {liveStatus.currentClass.classroom ? ` · ${liveStatus.currentClass.classroom}` : ""}
                </p>
              </div>
            ) : (
              <p className="mt-1 text-sm font-medium text-slate-600">No class in session now</p>
            )}
          </div>

          <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4">
            <p className="text-xs font-medium uppercase tracking-wider text-indigo-700">
              Next Upcoming Class
            </p>
            {liveStatus.upcomingClass ? (
              <div className="mt-1">
                <p className="font-bold text-indigo-950" data-testid="upcoming-class-name">
                  {liveStatus.upcomingClass.subject_name}
                </p>
                <p className="text-xs text-indigo-800">
                  Starts {formatTimeDisplay(liveStatus.upcomingClass.start_time)}
                  {liveStatus.upcomingClass.classroom
                    ? ` · ${liveStatus.upcomingClass.classroom}`
                    : ""}
                </p>
              </div>
            ) : (
              <p className="mt-1 text-sm font-medium text-indigo-900/70">
                {liveStatus.todayWeekday === null ? "Sunday (Weekend)" : "No more classes today"}
              </p>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Today&apos;s Class Count
            </p>
            <p className="mt-1 text-2xl font-bold text-slate-900" data-testid="today-class-count">
              {liveStatus.todayClassCount}{" "}
              <span className="text-sm font-normal text-slate-500">
                {liveStatus.todayClassCount === 1 ? "class" : "classes"}
              </span>
            </p>
          </div>
        </div>
      </section>

      {importSummary && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{importSummary}</span>
        </div>
      )}

      {showImporter && (
        <LazyTimetableExcelImporter
          subjects={initialSubjects}
          existingEntries={entries}
          onClose={() => setShowImporter(false)}
          onImported={(createdEntries, summary) => {
            setEntries((prev) => sortTimetableEntries([...prev, ...createdEntries]));
            setImportSummary(summary);
            setShowImporter(false);
          }}
        />
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {error}
        </div>
      )}

      {/* Add / Edit Class Modal Card */}
      {showForm && (
        <section className="rounded-2xl border border-indigo-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-lg font-bold text-slate-900">
              {editingId ? "Edit Timetable Slot" : "Add Timetable Slot"}
            </h2>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setError(null);
              }}
              aria-label="Close form"
              className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Slot Type
                </label>
                <div className="mt-1.5 flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleEntryTypeChange("class")}
                    className={`flex-1 rounded-lg border px-3 py-2 text-xs font-semibold ${
                      entryType === "class"
                        ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                        : "border-slate-300 bg-white text-slate-600"
                    }`}
                  >
                    Class
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEntryTypeChange("break")}
                    className={`flex-1 rounded-lg border px-3 py-2 text-xs font-semibold ${
                      entryType === "break"
                        ? "border-amber-500 bg-amber-50 text-amber-800"
                        : "border-slate-300 bg-white text-slate-600"
                    }`}
                  >
                    Break
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="tt-weekday"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-600"
                >
                  Weekday
                </label>
                <select
                  id="tt-weekday"
                  value={weekday}
                  onChange={(e) => setWeekday(Number(e.target.value))}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {TIMETABLE_WEEKDAYS.map((day) => (
                    <option key={day.value} value={day.value}>
                      {day.label}
                    </option>
                  ))}
                </select>
              </div>

              {entryType === "class" && (
                <div>
                  <label
                    htmlFor="tt-subject-select"
                    className="block text-xs font-semibold uppercase tracking-wider text-slate-600"
                  >
                    Subject
                  </label>
                  <select
                    id="tt-subject-select"
                    value={subjectId}
                    onChange={(e) => handleSubjectSelectChange(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {initialSubjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} — {s.name}
                      </option>
                    ))}
                    <option value="custom">Custom subject name...</option>
                  </select>
                </div>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {(entryType === "break" || subjectId === "custom") && (
                <div>
                  <label
                    htmlFor="tt-subject-name"
                    className="block text-xs font-semibold uppercase tracking-wider text-slate-600"
                  >
                    {entryType === "break" ? "Break Label" : "Subject Name"}
                  </label>
                  <input
                    id="tt-subject-name"
                    type="text"
                    required
                    value={subjectName}
                    onChange={(e) => setSubjectName(e.target.value)}
                    placeholder={entryType === "break" ? "Lunch Break" : "Linear Algebra"}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}

              {entryType === "class" && (
                <div>
                  <label
                    htmlFor="tt-faculty"
                    className="block text-xs font-semibold uppercase tracking-wider text-slate-600"
                  >
                    Faculty Name
                  </label>
                  <input
                    id="tt-faculty"
                    type="text"
                    value={facultyName}
                    onChange={(e) => setFacultyName(e.target.value)}
                    placeholder="Dr. Meera Krishnan"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="tt-classroom"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-600"
                >
                  Classroom / Room Number
                </label>
                <input
                  id="tt-classroom"
                  type="text"
                  value={classroom}
                  onChange={(e) => setClassroom(e.target.value)}
                  placeholder="AB-204"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="tt-start-time"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-600"
                >
                  Start Time
                </label>
                <input
                  id="tt-start-time"
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="tt-end-time"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-600"
                >
                  End Time
                </label>
                <input
                  id="tt-end-time"
                  type="time"
                  required
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="tt-notes"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-600"
                >
                  Notes (Optional)
                </label>
                <input
                  id="tt-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Lab coat required / Tutorial room"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {saving ? "Saving..." : editingId ? "Update Slot" : "Save Slot"}
              </button>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Weekly / Today Timetable Grid (Monday to Saturday) */}
      {viewMode === "today" && liveStatus.todayWeekday === null ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-base font-semibold text-slate-800">Today is Sunday</p>
          <p className="mt-1 text-sm text-slate-500">
            Regular classes run Monday through Saturday. Switch to Full Weekly to view or edit your
            schedule.
          </p>
        </div>
      ) : (
        <div
          className={`grid gap-4 ${
            viewMode === "today" ? "grid-cols-1" : "md:grid-cols-2 xl:grid-cols-3"
          }`}
        >
          {visibleWeekdays.map((day) => {
            const dayEntries = entriesByWeekday.get(day.value) ?? [];
            const isToday = day.value === liveStatus.todayWeekday;
            const dayClassCount = dayEntries.filter((e) => e.entry_type === "class").length;

            return (
              <section
                key={day.value}
                data-testid={`timetable-day-${day.value}`}
                className={`rounded-2xl border bg-white p-5 shadow-xs ${
                  isToday ? "border-indigo-400 ring-2 ring-indigo-500/15" : "border-slate-200"
                }`}
              >
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <h2 className="font-bold text-slate-900">{day.label}</h2>
                    {isToday && (
                      <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                        Today
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-slate-500">
                      {dayClassCount} {dayClassCount === 1 ? "class" : "classes"}
                    </span>
                    <button
                      type="button"
                      onClick={() => openAddForm(day.value)}
                      aria-label={`Add class on ${day.label}`}
                      className="rounded-lg border border-slate-200 p-1 text-slate-600 hover:bg-slate-50 hover:text-indigo-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {dayEntries.length === 0 ? (
                  <p className="mt-4 text-xs text-slate-400">No classes scheduled.</p>
                ) : (
                  <ul className="mt-4 space-y-3">
                    {dayEntries.map((entry) => {
                      const isCurrent = liveStatus.currentClass?.id === entry.id;
                      const isUpcoming = !isCurrent && liveStatus.upcomingClass?.id === entry.id;
                      const isBreak = entry.entry_type === "break";

                      return (
                        <li
                          key={entry.id}
                          className={`rounded-xl border p-3.5 ${
                            isBreak
                              ? "border-dashed border-amber-300 bg-amber-50/50"
                              : isCurrent
                              ? "border-emerald-400 bg-emerald-50/60"
                              : isUpcoming
                              ? "border-indigo-300 bg-indigo-50/50"
                              : "border-slate-200 bg-slate-50/60"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {isBreak && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800">
                                    <Coffee className="h-3 w-3" /> Break
                                  </span>
                                )}
                                {isCurrent && (
                                  <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                                    Current
                                  </span>
                                )}
                                {isUpcoming && (
                                  <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                                    Up Next
                                  </span>
                                )}
                              </div>

                              <h3 className="mt-1 font-semibold text-slate-900">
                                {entry.subject_name}
                              </h3>

                              <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-slate-600">
                                <Clock className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                                {formatTimeDisplay(entry.start_time)} &ndash;{" "}
                                {formatTimeDisplay(entry.end_time)}
                              </p>

                              {!isBreak && entry.faculty_name && (
                                <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                                  <UserCheck className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                                  {entry.faculty_name}
                                </p>
                              )}

                              {entry.classroom && (
                                <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                                  <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                                  Room {entry.classroom}
                                </p>
                              )}

                              {entry.notes && (
                                <p className="mt-1.5 text-xs italic text-slate-500">
                                  {entry.notes}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => openEditForm(entry)}
                                aria-label={`Edit ${entry.subject_name}`}
                                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={deletingId === entry.id}
                                onClick={() => handleDelete(entry.id)}
                                aria-label={`Delete ${entry.subject_name}`}
                                className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-100 hover:text-rose-700 disabled:opacity-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
