// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildSubjectSummaryFromLogs,
  buildSubjectsWithStats,
  calculateAttendanceStats,
} from "@/lib/attendance";
import {
  formatLocalDateKey,
  formatMonthTitle,
  getMonthGridCells,
  shiftCalendarMonth,
} from "@/lib/calendar";
import {
  findOverlappingTimetableEntry,
  getLiveTimetableStatus,
  hasValidTimeRange,
} from "@/lib/timetable";
import { CalendarClient } from "@/components/CalendarClient";
import { TimetableClient } from "@/components/TimetableClient";
import type { AttendanceLogRecord, SubjectRecord, TimetableEntry } from "@/types/student";

const mockGetUser = vi.fn();
const mockFrom = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/calendar",
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: mockGetUser },
    from: mockFrom,
  }),
  createSupabaseAdminClient: () => ({}),
}));

import {
  createTimetableEntry,
  deleteTimetableEntry,
  logStudentAttendance,
  updateStudentAttendanceLog,
} from "@/lib/backend/student-service";
import { BackendError } from "@/lib/backend/http";

const subjects: SubjectRecord[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    student_id: "user-1",
    code: "CS301",
    name: "Operating Systems",
    target_percentage: 75,
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    student_id: "user-1",
    code: "CS302",
    name: "Database Systems",
    target_percentage: 75,
  },
];

function makeSampleLogs(): AttendanceLogRecord[] {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return [
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
      subject_id: subjects[0]!.id,
      subject_code: "CS301",
      subject_name: "Operating Systems",
      session_date: `${y}-${m}-05`,
      status: "present",
      notes: "Morning lecture",
      created_at: `${y}-${m}-05T09:00:00.000Z`,
    },
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
      subject_id: subjects[1]!.id,
      subject_code: "CS302",
      subject_name: "Database Systems",
      session_date: `${y}-${m}-05`,
      status: "absent",
      notes: null,
      created_at: `${y}-${m}-05T11:00:00.000Z`,
    },
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3",
      subject_id: subjects[0]!.id,
      subject_code: "CS301",
      subject_name: "Operating Systems",
      session_date: `${y}-${m}-08`,
      status: "holiday",
      notes: "Campus holiday",
      created_at: `${y}-${m}-08T09:00:00.000Z`,
    },
  ];
}

const sampleEntries: TimetableEntry[] = [
  {
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
    student_id: "user-1",
    weekday: 1,
    subject_id: subjects[0]!.id,
    subject_name: "Operating Systems",
    entry_type: "class",
    faculty_name: "Dr. Rao",
    classroom: "AB-201",
    start_time: "09:00",
    end_time: "10:00",
    notes: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2",
    student_id: "user-1",
    weekday: 1,
    subject_id: null,
    subject_name: "Lunch Break",
    entry_type: "break",
    faculty_name: null,
    classroom: "Cafeteria",
    start_time: "12:00",
    end_time: "13:00",
    notes: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  },
];

describe("Attendance calculation consistency & Calendar helpers", () => {
  it("calculates attendance stats excluding holidays from total held classes consistently", () => {
    const logs = makeSampleLogs();
    const stats = calculateAttendanceStats(logs);
    expect(stats).toEqual({
      present: 1,
      absent: 1,
      holidays: 1,
      totalClasses: 2,
      percentage: 50,
    });

    const dashboardSummary = buildSubjectsWithStats(subjects, logs);
    const calendarSubjectSummary = buildSubjectSummaryFromLogs(subjects, logs);

    expect(dashboardSummary[0]!.percentage).toBe(100);
    expect(calendarSubjectSummary[0]!.percentage).toBe(100);
    expect(dashboardSummary[1]!.percentage).toBe(0);
    expect(calendarSubjectSummary[1]!.percentage).toBe(0);
  });

  it("shifts months across year boundaries and builds Monday-to-Sunday grid", () => {
    expect(shiftCalendarMonth(2026, 0, -1)).toEqual({ year: 2025, monthIndex: 11 });
    expect(shiftCalendarMonth(2026, 11, 1)).toEqual({ year: 2027, monthIndex: 0 });

    const cells = getMonthGridCells(2026, 11, new Date(2026, 11, 5));
    expect(cells.length % 7).toBe(0);
    // Dec 1, 2026 is Tuesday -> Monday Nov 30 is cell 0
    expect(cells[0]!.dateKey).toBe("2026-11-30");
    expect(cells.find((c) => c.isToday)?.dateKey).toBe("2026-12-05");
  });
});

describe("CalendarClient interactions", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("navigates months, displays indicators, filters by subject, selects dates, and edits/deletes logs", async () => {
    const logs = makeSampleLogs();
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const day5 = `${y}-${m}-05`;
    const day8 = `${y}-${m}-08`;

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            log: {
              id: logs[0]!.id,
              subject_id: logs[0]!.subject_id,
              session_date: day5,
              status: "absent",
              notes: "Updated note",
            },
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ deleted: true, id: logs[1]!.id }), { status: 200 })
      );
    vi.stubGlobal("fetch", fetchMock);

    render(<CalendarClient initialSubjects={subjects} initialLogs={logs} />);

    // Summary shows 2 total classes (1 present, 1 absent, 50%; holiday excluded)
    expect(screen.getByTestId("summary-total")).toHaveTextContent("2");
    expect(screen.getByTestId("summary-percentage")).toHaveTextContent("50%");

    // Indicators present on day 5 (Green Present & Red Absent) and day 8 (Grey Holiday)
    expect(screen.getByTestId(`indicator-present-${day5}`)).toBeInTheDocument();
    expect(screen.getByTestId(`indicator-absent-${day5}`)).toBeInTheDocument();
    expect(screen.getByTestId(`indicator-holiday-${day8}`)).toBeInTheDocument();

    // Select day 5
    fireEvent.click(screen.getByTestId(`calendar-day-${day5}`));
    expect(screen.getByTestId("selected-date-heading")).toHaveTextContent(day5);
    expect(screen.getByText("Morning lecture")).toBeInTheDocument();

    // Filter by Operating Systems -> Database Systems absent record hidden, percentage becomes 100%
    fireEvent.change(screen.getByLabelText("Filter by subject"), {
      target: { value: subjects[0]!.id },
    });
    expect(screen.getByTestId("summary-total")).toHaveTextContent("1");
    expect(screen.getByTestId("summary-percentage")).toHaveTextContent("100%");

    // Reset filter to All subjects
    fireEvent.change(screen.getByLabelText("Filter by subject"), {
      target: { value: "all" },
    });

    // Edit Operating Systems log -> change to absent
    fireEvent.click(screen.getByRole("button", { name: /Edit Operating Systems record/i }));
    fireEvent.change(screen.getByLabelText("Edit status"), { target: { value: "absent" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Save$/i }));
    });
    expect(screen.getByTestId("summary-absent")).toHaveTextContent("2");
    expect(screen.getByTestId("summary-percentage")).toHaveTextContent("0%");

    // Delete Database Systems log
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Delete Database Systems record/i }));
    });
    expect(screen.getByTestId("summary-total")).toHaveTextContent("1");

    // Month navigation: Previous month -> Today button
    const prev = shiftCalendarMonth(y, now.getMonth(), -1);
    fireEvent.click(screen.getByRole("button", { name: /Previous month/i }));
    expect(screen.getByTestId("calendar-month-title")).toHaveTextContent(
      formatMonthTitle(prev.year, prev.monthIndex)
    );
    fireEvent.click(screen.getByRole("button", { name: /^Today$/i }));
    expect(screen.getByTestId("selected-date-heading")).toHaveTextContent(formatLocalDateKey(now));
  });
});

describe("Timetable helpers, overlap detection, and TimetableClient", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("validates time ranges, detects overlaps, and identifies current and upcoming classes", () => {
    expect(hasValidTimeRange("09:00", "10:00")).toBe(true);
    expect(hasValidTimeRange("10:00", "09:00")).toBe(false);
    expect(hasValidTimeRange("09:00", "09:00")).toBe(false);

    // Overlaps 09:00-10:00 on Monday (weekday 1)
    expect(
      findOverlappingTimetableEntry(
        { weekday: 1, start_time: "09:30", end_time: "10:30" },
        sampleEntries
      )?.id
    ).toBe(sampleEntries[0]!.id);

    // Adjacent 10:00-11:00 on Monday does NOT overlap
    expect(
      findOverlappingTimetableEntry(
        { weekday: 1, start_time: "10:00", end_time: "11:00" },
        sampleEntries
      )
    ).toBeNull();

    // Editing same entry ignores itself
    expect(
      findOverlappingTimetableEntry(
        { weekday: 1, start_time: "09:00", end_time: "10:00" },
        sampleEntries,
        sampleEntries[0]!.id
      )
    ).toBeNull();

    // Monday 09:15 AM -> Operating Systems is current class
    const mondayMorning = new Date(2026, 11, 7, 9, 15); // Dec 7, 2026 is Monday
    const status = getLiveTimetableStatus(sampleEntries, mondayMorning);
    expect(status.todayWeekday).toBe(1);
    expect(status.todayClassCount).toBe(1); // Excludes break
    expect(status.currentClass?.subject_name).toBe("Operating Systems");
  });

  it("adds, edits, detects overlaps, and deletes timetable classes in TimetableClient", async () => {
    const createdEntry: TimetableEntry = {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3",
      student_id: "user-1",
      weekday: 2,
      subject_id: subjects[1]!.id,
      subject_name: "Database Systems",
      entry_type: "class",
      faculty_name: "Prof. Iyer",
      classroom: "CD-102",
      start_time: "10:00",
      end_time: "11:00",
      notes: null,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    };

    const updatedEntry: TimetableEntry = {
      ...createdEntry,
      classroom: "CD-105",
    };

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ entry: createdEntry }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ entry: updatedEntry }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ deleted: true, id: createdEntry.id }), { status: 200 })
      );
    vi.stubGlobal("fetch", fetchMock);

    render(<TimetableClient initialSubjects={subjects} initialEntries={sampleEntries} />);

    // Attempt overlapping class on Monday 09:30-10:30 -> blocked client-side before fetch
    fireEvent.click(screen.getByRole("button", { name: /Add class on Monday/i }));
    fireEvent.change(screen.getByLabelText(/Start Time/i), { target: { value: "09:30" } });
    fireEvent.change(screen.getByLabelText(/End Time/i), { target: { value: "10:30" } });
    fireEvent.click(screen.getByRole("button", { name: /Save Slot/i }));

    expect(screen.getByRole("alert")).toHaveTextContent(/overlaps/i);
    expect(fetchMock).not.toHaveBeenCalled();

    // Change to Tuesday 10:00-11:00 -> succeeds
    fireEvent.change(screen.getByLabelText(/Weekday/i), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText(/Subject/i), { target: { value: subjects[1]!.id } });
    fireEvent.change(screen.getByLabelText(/Faculty Name/i), { target: { value: "Prof. Iyer" } });
    fireEvent.change(screen.getByLabelText(/Classroom/i), { target: { value: "CD-102" } });
    fireEvent.change(screen.getByLabelText(/Start Time/i), { target: { value: "10:00" } });
    fireEvent.change(screen.getByLabelText(/End Time/i), { target: { value: "11:00" } });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Save Slot/i }));
    });
    expect(screen.getByText("Room CD-102")).toBeInTheDocument();

    // Edit Database Systems -> change classroom to CD-105
    fireEvent.click(screen.getByRole("button", { name: /Edit Database Systems/i }));
    fireEvent.change(screen.getByLabelText(/Classroom/i), { target: { value: "CD-105" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Update Slot/i }));
    });
    expect(screen.getByText("Room CD-105")).toBeInTheDocument();

    // Delete Database Systems
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Delete Database Systems/i }));
    });
    await waitFor(() => {
      expect(screen.queryByText("Room CD-105")).not.toBeInTheDocument();
    });
  });
});

describe("Supabase ownership & authorization enforcement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("blocks unauthenticated attendance and timetable mutations and scopes queries to user.id", async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    await expect(
      logStudentAttendance({
        subject_id: subjects[0]!.id,
        status: "present",
      })
    ).rejects.toMatchObject({ status: 401, code: "UNAUTHORIZED" });

    await expect(
      createTimetableEntry({
        weekday: 1,
        subject_name: "OS",
        entry_type: "class",
        start_time: "09:00",
        end_time: "10:00",
      })
    ).rejects.toBeInstanceOf(BackendError);

    // Rejects invalid/disallowed attendance status ('cancelled' or 'od')
    await expect(
      logStudentAttendance({
        subject_id: subjects[0]!.id,
        status: "cancelled" as never,
      })
    ).rejects.toMatchObject({ status: 400, code: "VALIDATION_ERROR" });

    // Authenticated delete scopes .eq("student_id", user.id)
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
    const singleMock = vi.fn().mockResolvedValue({ data: null, error: null });
    const selectMock = vi.fn().mockReturnValue({ single: singleMock });
    const eqStudentMock = vi.fn().mockReturnValue({ select: selectMock });
    const eqIdMock = vi.fn().mockReturnValue({ eq: eqStudentMock });
    const deleteMock = vi.fn().mockReturnValue({ eq: eqIdMock });
    mockFrom.mockReturnValue({ delete: deleteMock });

    await expect(
      deleteTimetableEntry("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb9")
    ).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    expect(eqStudentMock).toHaveBeenCalledWith("student_id", "user-1");

    // Authenticated attendance update scopes .eq("student_id", user.id)
    const updateSingle = vi.fn().mockResolvedValue({ data: null, error: null });
    const updateSelect = vi.fn().mockReturnValue({ single: updateSingle });
    const updateEqStudent = vi.fn().mockReturnValue({ select: updateSelect });
    const updateEqId = vi.fn().mockReturnValue({ eq: updateEqStudent });
    mockFrom.mockReturnValue({ update: vi.fn().mockReturnValue({ eq: updateEqId }) });

    await expect(
      updateStudentAttendanceLog({
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9",
        status: "holiday",
      })
    ).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    expect(updateEqStudent).toHaveBeenCalledWith("student_id", "user-1");
  });
});
