import type { AttendanceLogRecord } from "@/types/student";

export const CALENDAR_WEEKDAY_LABELS = [
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
  "Sun",
] as const;

export interface CalendarCell {
  dateKey: string; // YYYY-MM-DD
  dayOfMonth: number;
  inCurrentMonth: boolean;
  isToday: boolean;
}

export function formatLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function shiftCalendarMonth(
  year: number,
  monthIndex: number,
  delta: number
): { year: number; monthIndex: number } {
  const d = new Date(year, monthIndex + delta, 1);
  return { year: d.getFullYear(), monthIndex: d.getMonth() };
}

export function formatMonthTitle(year: number, monthIndex: number): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(new Date(year, monthIndex, 1));
}

/**
 * Generates a Monday-through-Sunday monthly grid of 35 or 42 cells.
 */
export function getMonthGridCells(
  year: number,
  monthIndex: number,
  today: Date = new Date()
): CalendarCell[] {
  const todayKey = formatLocalDateKey(today);
  const firstOfMonth = new Date(year, monthIndex, 1);
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

  // JS getDay(): 0=Sun..6=Sat -> Monday-first offset: 0=Mon..6=Sun
  const mondayOffset = (firstOfMonth.getDay() + 6) % 7;
  const totalCells = mondayOffset + daysInMonth > 35 ? 42 : 35;

  const cells: CalendarCell[] = [];
  for (let i = 0; i < totalCells; i += 1) {
    const cellDate = new Date(year, monthIndex, 1 - mondayOffset + i);
    const dateKey = formatLocalDateKey(cellDate);
    cells.push({
      dateKey,
      dayOfMonth: cellDate.getDate(),
      inCurrentMonth: cellDate.getMonth() === monthIndex && cellDate.getFullYear() === year,
      isToday: dateKey === todayKey,
    });
  }

  return cells;
}

export interface DayIndicatorSummary {
  presentCount: number;
  absentCount: number;
  holidayCount: number;
  totalRecords: number;
}

export function getDayIndicatorSummary(logs: AttendanceLogRecord[]): DayIndicatorSummary {
  let presentCount = 0;
  let absentCount = 0;
  let holidayCount = 0;

  for (const log of logs) {
    if (log.status === "present") presentCount += 1;
    else if (log.status === "absent") absentCount += 1;
    else if (log.status === "holiday") holidayCount += 1;
  }

  return {
    presentCount,
    absentCount,
    holidayCount,
    totalRecords: logs.length,
  };
}
