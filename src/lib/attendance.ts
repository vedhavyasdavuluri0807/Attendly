import type {
  AttendanceLogRecord,
  AttendanceStatus,
  SubjectRecord,
  SubjectWithStats,
} from "@/types/student";

export const ALLOWED_ATTENDANCE_STATUSES: readonly AttendanceStatus[] = [
  "present",
  "absent",
  "holiday",
];

export interface AttendanceStatsSummary {
  present: number;
  absent: number;
  holidays: number;
  totalClasses: number;
  percentage: number;
}

/**
 * Shared attendance percentage calculation used consistently across Dashboard,
 * Attendance Calendar, and backend summaries.
 * Holidays do not count toward held classes.
 */
export function calculateAttendanceStats(
  logs: ReadonlyArray<{ status: AttendanceStatus }>
): AttendanceStatsSummary {
  let present = 0;
  let absent = 0;
  let holidays = 0;

  for (const log of logs) {
    if (log.status === "present") present += 1;
    else if (log.status === "absent") absent += 1;
    else if (log.status === "holiday") holidays += 1;
  }

  const totalClasses = present + absent;
  const percentage = totalClasses > 0 ? Math.round((present / totalClasses) * 100) : 100;

  return {
    present,
    absent,
    holidays,
    totalClasses,
    percentage,
  };
}

export function buildSubjectsWithStats(
  subjects: SubjectRecord[],
  logs: Array<{
    id: string;
    subject_id: string;
    session_date: string;
    status: string;
  }>
): SubjectWithStats[] {
  const logsBySubject = new Map<
    string,
    Array<{ id: string; session_date: string; status: AttendanceStatus }>
  >();

  for (const log of logs) {
    const normalizedStatus: AttendanceStatus =
      log.status === "absent"
        ? "absent"
        : log.status === "holiday"
        ? "holiday"
        : "present";

    let list = logsBySubject.get(log.subject_id);
    if (!list) {
      list = [];
      logsBySubject.set(log.subject_id, list);
    }
    list.push({
      id: log.id,
      session_date: log.session_date,
      status: normalizedStatus,
    });
  }

  return subjects.map((subject) => {
    const subjLogs = logsBySubject.get(subject.id) ?? [];
    const stats = calculateAttendanceStats(subjLogs);

    return {
      id: subject.id,
      student_id: subject.student_id,
      code: subject.code,
      name: subject.name,
      target_percentage: subject.target_percentage,
      attended: stats.present,
      absent: stats.absent,
      total_held: stats.totalClasses,
      percentage: stats.percentage,
      recent_logs: subjLogs.slice(0, 5),
    };
  });
}

export interface SubjectAttendanceSummaryRow {
  subject_id: string;
  code: string;
  name: string;
  target_percentage: number;
  present: number;
  absent: number;
  holidays: number;
  totalClasses: number;
  percentage: number;
}

export function filterAttendanceLogs(
  logs: AttendanceLogRecord[],
  filters: { subjectId?: string; status?: AttendanceStatus | "all" }
): AttendanceLogRecord[] {
  return logs.filter((log) => {
    if (filters.subjectId && filters.subjectId !== "all" && log.subject_id !== filters.subjectId) {
      return false;
    }
    if (filters.status && filters.status !== "all" && log.status !== filters.status) {
      return false;
    }
    return true;
  });
}

export function buildSubjectSummaryFromLogs(
  subjects: SubjectRecord[],
  logs: AttendanceLogRecord[]
): SubjectAttendanceSummaryRow[] {
  const bySubject = new Map<string, AttendanceLogRecord[]>();
  for (const log of logs) {
    const arr = bySubject.get(log.subject_id) ?? [];
    arr.push(log);
    bySubject.set(log.subject_id, arr);
  }

  return subjects.map((subject) => {
    const stats = calculateAttendanceStats(bySubject.get(subject.id) ?? []);
    return {
      subject_id: subject.id,
      code: subject.code,
      name: subject.name,
      target_percentage: subject.target_percentage,
      present: stats.present,
      absent: stats.absent,
      holidays: stats.holidays,
      totalClasses: stats.totalClasses,
      percentage: stats.percentage,
    };
  });
}
