// @vitest-environment jsdom
import * as XLSX from "@e965/xlsx";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildTimetableExportMatrix,
  createTimetableExcelWorkbookBytes,
  parseExcelTimeValue,
  parseTimetableExcelBuffer,
  parseWeekdayValue,
  validatePreviewRows,
} from "@/lib/timetable-excel";
import { TimetableClient } from "@/components/TimetableClient";
import type { SubjectRecord, TimetableEntry } from "@/types/student";

const mockGetUser = vi.fn();
const mockFrom = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: mockGetUser },
    from: mockFrom,
  }),
  createSupabaseAdminClient: () => ({}),
}));

import {
  createTimetableEntriesBatch,
  logStudentAttendance,
} from "@/lib/backend/student-service";

const subjects: SubjectRecord[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    student_id: "user-1",
    code: "CS301",
    name: "Operating Systems",
    target_percentage: 75,
  },
];

const existingEntries: TimetableEntry[] = [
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
];

function makeWorkbookArrayBuffer(rows: unknown[][], bookType: "xlsx" | "xls" = "xlsx"): ArrayBuffer {
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, "Timetable");
  const arr = XLSX.write(wb, { type: "array", bookType }) as ArrayBuffer;
  return arr;
}

describe("Excel timetable parsing, validation, and export", () => {
  it("parses weekdays and 12h, 24h, and Excel numeric time formats", () => {
    expect(parseWeekdayValue("Monday")).toBe(1);
    expect(parseWeekdayValue("thu")).toBe(4);
    expect(parseWeekdayValue("6")).toBe(6);
    expect(parseWeekdayValue("Sunday")).toBeNull();

    expect(parseExcelTimeValue("9:00 AM")).toBe("09:00");
    expect(parseExcelTimeValue("2:30 PM")).toBe("14:30");
    expect(parseExcelTimeValue("12:00 PM")).toBe("12:00");
    expect(parseExcelTimeValue("12:15 AM")).toBe("00:15");
    expect(parseExcelTimeValue("14:45")).toBe("14:45");
    expect(parseExcelTimeValue(0.375)).toBe("09:00");
  });

  it("parses .xlsx and .xls buffers and flags invalid, duplicate, and overlapping rows without discarding them", async () => {
    const buffer = makeWorkbookArrayBuffer(
      [
        ["Day", "Start Time", "End Time", "Subject", "Faculty", "Room", "Type", "Notes"],
        ["Tue", "10:00 AM", "11:00 AM", "Operating Systems", "Dr. Rao", "AB-201", "Class", "Lecture"],
        ["Tue", "12:00", "13:00", "Lunch Break", "", "Cafeteria", "Break", ""],
        ["Mon", "09:30", "10:30", "Physics", "Dr. Sen", "C-10", "Class", ""], // overlaps existing Mon 09:00-10:00
        ["Wed", "14:00", "13:00", "Math", "", "", "Class", ""], // end <= start
        ["Sunday", "09:00", "10:00", "", "", "", "Class", ""], // invalid day + missing subject
        ["Tue", "10:00", "11:00", "Operating Systems", "", "", "Class", ""], // duplicate of row 2
      ],
      "xlsx"
    );

    const rows = await parseTimetableExcelBuffer(buffer, existingEntries, subjects);
    expect(rows).toHaveLength(6);

    expect(rows[0]!.errors).toEqual([]);
    expect(rows[0]!.subjectId).toBe(subjects[0]!.id);
    expect(rows[1]!.entryType).toBe("break");
    expect(rows[1]!.errors).toEqual([]);

    expect(rows[2]!.errors.some((e) => e.includes("Overlaps existing"))).toBe(true);
    expect(rows[3]!.errors.some((e) => e.includes("End Time must be after Start Time"))).toBe(true);
    expect(rows[4]!.errors.some((e) => e.includes("Invalid weekday"))).toBe(true);
    expect(rows[4]!.errors.some((e) => e.includes("Missing required Subject"))).toBe(true);
    expect(rows[5]!.errors.some((e) => e.includes("Duplicate row"))).toBe(true);

    // Also confirm legacy .xls format parses cleanly
    const xlsBuffer = makeWorkbookArrayBuffer(
      [
        ["Day", "Start Time", "End Time", "Subject", "Faculty", "Room", "Type", "Notes"],
        ["Thu", "11:00 AM", "12:00 PM", "Computer Networks", "Prof. Sen", "D-101", "Class", ""],
      ],
      "xls"
    );
    const xlsRows = await parseTimetableExcelBuffer(xlsBuffer, existingEntries, subjects);
    expect(xlsRows).toHaveLength(1);
    expect(xlsRows[0]!.errors).toEqual([]);
    expect(xlsRows[0]!.weekday).toBe(4);

    // Excluding invalid/duplicate rows clears their validation blockers
    const updated = validatePreviewRows(
      rows.map((r, i) => (i >= 2 ? { ...r, include: false } : r)),
      existingEntries,
      subjects
    );
    expect(updated.filter((r) => r.include && r.errors.length === 0)).toHaveLength(2);
  });

  it("exports weekly timetable to Excel with readable headings and columns", async () => {
    const matrix = buildTimetableExportMatrix(existingEntries, "Aarav Sharma");
    expect(matrix[0]![0]).toContain("Attendly — Weekly Timetable (Aarav Sharma)");
    expect(matrix[3]).toEqual([
      "Day",
      "Start Time",
      "End Time",
      "Subject",
      "Faculty",
      "Room",
      "Type",
      "Notes",
    ]);
    expect(matrix[4]).toEqual([
      "Monday",
      "9:00 AM",
      "10:00 AM",
      "Operating Systems",
      "Dr. Rao",
      "AB-201",
      "Class",
      "",
    ]);

    const bytes = await createTimetableExcelWorkbookBytes(existingEntries, "Aarav Sharma");
    const wb = XLSX.read(bytes, { type: "array" });
    expect(wb.SheetNames).toContain("Weekly Timetable");
  });
});

describe("TimetableClient Excel UI flow", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("previews uploaded Excel file, lets user exclude invalid rows, and imports valid rows", async () => {
    const importedEntry: TimetableEntry = {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb5",
      student_id: "user-1",
      weekday: 3,
      subject_id: subjects[0]!.id,
      subject_name: "Operating Systems",
      entry_type: "class",
      faculty_name: "Dr. Rao",
      classroom: "AB-201",
      start_time: "11:00",
      end_time: "12:00",
      notes: null,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    };

    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ created: [importedEntry], failed: [] }), { status: 201 })
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <TimetableClient
        initialSubjects={subjects}
        initialEntries={existingEntries}
        studentName="Aarav Sharma"
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Import Excel/i }));

    const fileInput = await screen.findByLabelText(/Choose \.xlsx \/ \.xls file/i);
    const buffer = makeWorkbookArrayBuffer([
      ["Day", "Start Time", "End Time", "Subject", "Faculty", "Room", "Type", "Notes"],
      ["Wed", "11:00", "12:00", "Operating Systems", "Dr. Rao", "AB-201", "Class", ""],
      ["Mon", "09:30", "10:30", "Conflict", "", "", "Class", ""],
    ]);

    const file = new File([buffer], "schedule.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    // Ensure File.arrayBuffer works in jsdom
    Object.defineProperty(file, "arrayBuffer", {
      value: async () => buffer,
    });

    await act(async () => {
      fireEvent.change(fileInput, { target: { files: [file] } });
    });

    await waitFor(() => {
      expect(screen.getByText(/1 need attention/i)).toBeInTheDocument();
    });

    // Exclude invalid row 3
    fireEvent.click(screen.getByLabelText("Include row 3"));

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Import 1 Valid Row/i }));
    });

    expect(screen.getByRole("status")).toHaveTextContent(/Imported 1 entry/i);
    expect(screen.getByText("11:00 AM – 12:00 PM")).toBeInTheDocument();
  });
});

describe("Backend duplicate attendance prevention & batch timetable authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects duplicate same-status attendance on the same subject & date with 409 and updates on correction", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } } });

    const limitMock = vi.fn().mockResolvedValue({
      data: [
        {
          id: "log-1",
          subject_id: subjects[0]!.id,
          session_date: "2026-12-05",
          status: "present",
          notes: null,
          created_at: "2026-12-05T09:00:00.000Z",
        },
      ],
      error: null,
    });
    const eqDateMock = vi.fn().mockReturnValue({ limit: limitMock });
    const eqSubjMock = vi.fn().mockReturnValue({ eq: eqDateMock });
    const eqUserMock = vi.fn().mockReturnValue({ eq: eqSubjMock });
    const selectMock = vi.fn().mockReturnValue({ eq: eqUserMock });

    const updateSingle = vi.fn().mockResolvedValue({
      data: {
        id: "log-1",
        subject_id: subjects[0]!.id,
        session_date: "2026-12-05",
        status: "absent",
        notes: null,
        created_at: "2026-12-05T09:00:00.000Z",
      },
      error: null,
    });
    const updateSelect = vi.fn().mockReturnValue({ single: updateSingle });
    const updateEqUser = vi.fn().mockReturnValue({ select: updateSelect });
    const updateEqId = vi.fn().mockReturnValue({ eq: updateEqUser });
    const updateMock = vi.fn().mockReturnValue({ eq: updateEqId });

    mockFrom.mockReturnValue({ select: selectMock, update: updateMock });

    // Same status -> 409 DUPLICATE_ATTENDANCE
    await expect(
      logStudentAttendance({
        subject_id: subjects[0]!.id,
        status: "present",
        session_date: "2026-12-05",
      })
    ).rejects.toMatchObject({ status: 409, code: "DUPLICATE_ATTENDANCE" });

    // Different status -> updates in place cleanly
    const corrected = await logStudentAttendance({
      subject_id: subjects[0]!.id,
      status: "absent",
      session_date: "2026-12-05",
    });
    expect(corrected.action).toBe("updated");
    expect(corrected.previous_status).toBe("present");
    expect(corrected.log.status).toBe("absent");
  });

  it("blocks unauthenticated batch timetable imports", async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });
    await expect(
      createTimetableEntriesBatch([
        {
          weekday: 1,
          subject_name: "OS",
          entry_type: "class",
          start_time: "09:00",
          end_time: "10:00",
        },
      ])
    ).rejects.toMatchObject({ status: 401, code: "UNAUTHORIZED" });
  });
});
