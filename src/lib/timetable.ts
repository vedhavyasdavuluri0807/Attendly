import type { TimetableEntry } from "@/types/student";

export const TIMETABLE_WEEKDAYS = [
  { value: 1, label: "Monday", short: "Mon" },
  { value: 2, label: "Tuesday", short: "Tue" },
  { value: 3, label: "Wednesday", short: "Wed" },
  { value: 4, label: "Thursday", short: "Thu" },
  { value: 5, label: "Friday", short: "Fri" },
  { value: 6, label: "Saturday", short: "Sat" },
] as const;

export function normalizeTimeHHMM(raw: string): string {
  const parts = raw.trim().split(":");
  const hh = (parts[0] ?? "00").padStart(2, "0");
  const mm = (parts[1] ?? "00").padStart(2, "0");
  return `${hh}:${mm}`;
}

export function timeToMinutes(hhmm: string): number {
  const [hStr, mStr] = normalizeTimeHHMM(hhmm).split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return NaN;
  }
  return h * 60 + m;
}

export function formatTimeDisplay(hhmm: string): string {
  const mins = timeToMinutes(hhmm);
  if (Number.isNaN(mins)) return hhmm;
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const suffix = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function hasValidTimeRange(startTime: string, endTime: string): boolean {
  const start = timeToMinutes(startTime);
  const end = timeToMinutes(endTime);
  if (Number.isNaN(start) || Number.isNaN(end)) return false;
  return end > start;
}

export function findOverlappingTimetableEntry(
  candidate: { weekday: number; start_time: string; end_time: string },
  existingEntries: TimetableEntry[],
  ignoreEntryId?: string
): TimetableEntry | null {
  const candStart = timeToMinutes(candidate.start_time);
  const candEnd = timeToMinutes(candidate.end_time);
  if (Number.isNaN(candStart) || Number.isNaN(candEnd)) return null;

  for (const entry of existingEntries) {
    if (ignoreEntryId && entry.id === ignoreEntryId) continue;
    if (entry.weekday !== candidate.weekday) continue;

    const exStart = timeToMinutes(entry.start_time);
    const exEnd = timeToMinutes(entry.end_time);
    if (candStart < exEnd && candEnd > exStart) {
      return entry;
    }
  }

  return null;
}

/**
 * Returns 1..6 for Monday..Saturday, or null on Sunday.
 */
export function getTodayTimetableWeekday(date: Date = new Date()): number | null {
  const day = date.getDay(); // 0=Sun, 1=Mon..6=Sat
  return day >= 1 && day <= 6 ? day : null;
}

export function sortTimetableEntries(entries: TimetableEntry[]): TimetableEntry[] {
  return [...entries].sort((a, b) => {
    if (a.weekday !== b.weekday) return a.weekday - b.weekday;
    return timeToMinutes(a.start_time) - timeToMinutes(b.start_time);
  });
}

export interface LiveTimetableStatus {
  todayWeekday: number | null;
  todayEntries: TimetableEntry[];
  todayClassCount: number;
  currentClass: TimetableEntry | null;
  upcomingClass: TimetableEntry | null;
}

export function getLiveTimetableStatus(
  entries: TimetableEntry[],
  now: Date = new Date()
): LiveTimetableStatus {
  const todayWeekday = getTodayTimetableWeekday(now);
  if (todayWeekday === null) {
    return {
      todayWeekday: null,
      todayEntries: [],
      todayClassCount: 0,
      currentClass: null,
      upcomingClass: null,
    };
  }

  const todayEntries = sortTimetableEntries(entries.filter((e) => e.weekday === todayWeekday));
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const currentClass =
    todayEntries.find((entry) => {
      if (entry.entry_type === "break") return false;
      const start = timeToMinutes(entry.start_time);
      const end = timeToMinutes(entry.end_time);
      return nowMinutes >= start && nowMinutes < end;
    }) ?? null;

  const upcomingClass =
    todayEntries.find((entry) => {
      if (entry.entry_type === "break") return false;
      const start = timeToMinutes(entry.start_time);
      return start > nowMinutes;
    }) ?? null;

  const todayClassCount = todayEntries.filter((e) => e.entry_type === "class").length;

  return {
    todayWeekday,
    todayEntries,
    todayClassCount,
    currentClass,
    upcomingClass,
  };
}
