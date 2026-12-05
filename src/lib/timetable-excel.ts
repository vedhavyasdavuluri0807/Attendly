import {
  formatTimeDisplay,
  hasValidTimeRange,
  sortTimetableEntries,
  timeToMinutes,
  TIMETABLE_WEEKDAYS,
} from "@/lib/timetable";
import type { SubjectRecord, TimetableEntry, TimetableEntryType } from "@/types/student";

export interface TimetablePreviewRow {
  tempId: string;
  rowNumber: number;
  include: boolean;
  weekday: number | null;
  weekdayInput: string;
  startTime: string;
  startTimeInput: string;
  endTime: string;
  endTimeInput: string;
  subjectName: string;
  subjectId: string | null;
  facultyName: string;
  classroom: string;
  entryType: TimetableEntryType;
  typeInput: string;
  notes: string;
  errors: string[];
}

const WEEKDAY_ALIASES: Record<string, number> = {
  "1": 1,
  mon: 1,
  monday: 1,
  "2": 2,
  tue: 2,
  tues: 2,
  tuesday: 2,
  "3": 3,
  wed: 3,
  wednesday: 3,
  "4": 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  "5": 5,
  fri: 5,
  friday: 5,
  "6": 6,
  sat: 6,
  saturday: 6,
};

export function parseWeekdayValue(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isInteger(raw) && raw >= 1 && raw <= 6) {
    return raw;
  }
  const clean = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (!clean) return null;
  return WEEKDAY_ALIASES[clean] ?? null;
}

/**
 * Parses 24-hour ("14:30", "9:00"), 12-hour ("2:30 PM", "9:00 am"),
 * Excel fractional day numbers (0.375 -> "09:00"), or Date instances into "HH:MM".
 */
export function parseExcelTimeValue(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === "") return null;

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const hh = String(raw.getHours()).padStart(2, "0");
    const mm = String(raw.getMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
  }

  if (typeof raw === "number" && Number.isFinite(raw)) {
    // Excel stores times as fraction of a 24-hour day (e.g., 0.375 = 09:00)
    const fraction = raw >= 1 ? raw % 1 : raw;
    if (fraction < 0) return null;
    const totalMinutes = Math.round(fraction * 24 * 60) % (24 * 60);
    const hh = String(Math.floor(totalMinutes / 60)).padStart(2, "0");
    const mm = String(totalMinutes % 60).padStart(2, "0");
    return `${hh}:${mm}`;
  }

  const text = String(raw).trim();
  if (!text) return null;

  // 12-hour format: e.g. "9:00 AM", "02:15 pm", "12:30PM"
  const match12 = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i.exec(text);
  if (match12) {
    let hour = Number(match12[1]);
    const minute = Number(match12[2]);
    const period = match12[3]!.toUpperCase();
    if (hour < 1 || hour > 12 || minute < 0 || minute > 59) return null;
    if (period === "AM" && hour === 12) hour = 0;
    else if (period === "PM" && hour !== 12) hour += 12;
    return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  }

  // 24-hour format: e.g. "9:00", "09:00", "14:30:00"
  const match24 = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(text);
  if (match24) {
    const hour = Number(match24[1]);
    const minute = Number(match24[2]);
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
    return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  }

  return null;
}

function normalizeHeaderName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function getCellByAliases(row: Record<string, unknown>, aliases: string[]): unknown {
  const entries = Object.entries(row);
  for (const [key, value] of entries) {
    if (aliases.includes(normalizeHeaderName(key))) {
      return value;
    }
  }
  return undefined;
}

function matchSubjectId(subjectName: string, subjects: SubjectRecord[]): string | null {
  const clean = subjectName.trim().toLowerCase();
  if (!clean) return null;
  const found = subjects.find(
    (s) => s.name.trim().toLowerCase() === clean || s.code.trim().toLowerCase() === clean
  );
  return found?.id ?? null;
}

export function validatePreviewRows(
  rows: TimetablePreviewRow[],
  existingEntries: TimetableEntry[],
  subjects: SubjectRecord[]
): TimetablePreviewRow[] {
  const seenKeys = new Set<string>();
  const existingKeys = new Set(
    existingEntries.map(
      (e) =>
        `${e.weekday}::${e.start_time}::${e.end_time}::${e.subject_name.trim().toLowerCase()}`
    )
  );

  // First pass: validate per-row fields & format
  const baseValidated = rows.map((row) => {
    const errors: string[] = [];
    const weekday =
      row.weekday !== null ? row.weekday : parseWeekdayValue(row.weekdayInput);
    const startTime = parseExcelTimeValue(row.startTimeInput) ?? "";
    const endTime = parseExcelTimeValue(row.endTimeInput) ?? "";
    const subjectName = row.subjectName.trim();
    const typeClean = row.typeInput.trim().toLowerCase();

    let entryType: TimetableEntryType = row.entryType;
    if (typeClean) {
      if (typeClean === "break") entryType = "break";
      else if (typeClean === "class") entryType = "class";
      else errors.push(`Invalid type "${row.typeInput}" (use Class or Break).`);
    }

    if (weekday === null) {
      errors.push(
        row.weekdayInput.trim()
          ? `Invalid weekday "${row.weekdayInput}" (use Monday–Saturday).`
          : "Missing required Day."
      );
    }

    if (!row.startTimeInput.trim()) {
      errors.push("Missing required Start Time.");
    } else if (!startTime) {
      errors.push(`Invalid Start Time "${row.startTimeInput}".`);
    }

    if (!row.endTimeInput.trim()) {
      errors.push("Missing required End Time.");
    } else if (!endTime) {
      errors.push(`Invalid End Time "${row.endTimeInput}".`);
    }

    if (startTime && endTime && !hasValidTimeRange(startTime, endTime)) {
      errors.push("End Time must be after Start Time.");
    }

    if (!subjectName) {
      errors.push("Missing required Subject / Break name.");
    }

    const matchedSubjectId =
      entryType === "break" ? null : matchSubjectId(subjectName, subjects);

    return {
      ...row,
      weekday,
      startTime,
      endTime,
      entryType,
      subjectId: matchedSubjectId,
      errors,
    };
  });

  // Second pass: detect duplicates and overlaps (against existing timetable AND within active sheet rows)
  return baseValidated.map((row, idx) => {
    if (!row.include) return row;

    const errors = [...row.errors];
    if (row.weekday !== null && row.startTime && row.endTime && row.subjectName.trim()) {
      const key = `${row.weekday}::${row.startTime}::${row.endTime}::${row.subjectName
        .trim()
        .toLowerCase()}`;

      const isDuplicateInSheet = seenKeys.has(key);
      if (existingKeys.has(key)) {
        errors.push("Duplicate of an existing timetable entry.");
      } else if (isDuplicateInSheet) {
        errors.push("Duplicate row in this spreadsheet.");
      }
      seenKeys.add(key);

      const candStart = timeToMinutes(row.startTime);
      const candEnd = timeToMinutes(row.endTime);

      // Overlap against existing saved timetable
      const existingOverlap = existingEntries.find((ex) => {
        if (ex.weekday !== row.weekday) return false;
        const exStart = timeToMinutes(ex.start_time);
        const exEnd = timeToMinutes(ex.end_time);
        return candStart < exEnd && candEnd > exStart;
      });
      if (existingOverlap) {
        errors.push(
          `Overlaps existing "${existingOverlap.subject_name}" (${formatTimeDisplay(
            existingOverlap.start_time
          )} – ${formatTimeDisplay(existingOverlap.end_time)}).`
        );
      }

      // Overlap against earlier included rows in the same Excel file
      if (!isDuplicateInSheet) {
        const sheetOverlap = baseValidated.find((other, otherIdx) => {
          if (otherIdx >= idx || !other.include) return false;
          if (other.weekday !== row.weekday || !other.startTime || !other.endTime) return false;
          const oStart = timeToMinutes(other.startTime);
          const oEnd = timeToMinutes(other.endTime);
          return candStart < oEnd && candEnd > oStart;
        });
        if (sheetOverlap) {
          errors.push(
            `Overlaps Row ${sheetOverlap.rowNumber} ("${
              sheetOverlap.subjectName || "Untitled"
            }").`
          );
        }
      }
    }

    return { ...row, errors };
  });
}

export async function parseTimetableExcelBuffer(
  buffer: ArrayBuffer,
  existingEntries: TimetableEntry[],
  subjects: SubjectRecord[]
): Promise<TimetablePreviewRow[]> {
  const XLSX = await import("@e965/xlsx");
  const workbook = XLSX.read(buffer, { type: "array", cellDates: true });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error("The uploaded Excel file contains no worksheets.");
  }

  const sheet = workbook.Sheets[firstSheetName]!;
  const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" });

  // Locate the header row (supports exported sheets that have a title banner row at row 1)
  let headerRowIdx = rawMatrix.findIndex((row) => {
    const normalized = row.map((c) => normalizeHeaderName(String(c ?? "")));
    return (
      normalized.some((h) => ["day", "weekday"].includes(h)) &&
      normalized.some((h) => ["starttime", "start", "from"].includes(h))
    );
  });

  if (headerRowIdx === -1) headerRowIdx = 0;

  const rawObjects = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    range: headerRowIdx,
    defval: "",
  });

  const parsedRows: TimetablePreviewRow[] = [];
  rawObjects.forEach((obj, i) => {
    const values = Object.values(obj).map((v) => String(v ?? "").trim());
    if (values.every((v) => v === "")) return;

    const rawDay = getCellByAliases(obj, ["day", "weekday", "dayofweek"]);
    const rawStart = getCellByAliases(obj, ["starttime", "start", "from", "begintime"]);
    const rawEnd = getCellByAliases(obj, ["endtime", "end", "to", "finishtime"]);
    const rawSubject = getCellByAliases(obj, ["subject", "subjectname", "course", "title", "name"]);
    const rawFaculty = getCellByAliases(obj, ["faculty", "facultyname", "instructor", "professor", "teacher"]);
    const rawRoom = getCellByAliases(obj, ["room", "classroom", "roomnumber", "location"]);
    const rawType = getCellByAliases(obj, ["type", "slottype", "entrytype", "category"]);
    const rawNotes = getCellByAliases(obj, ["notes", "note", "remarks", "description"]);

    const parsedStart = parseExcelTimeValue(rawStart);
    const parsedEnd = parseExcelTimeValue(rawEnd);
    const startTimeInput = parsedStart ?? String(rawStart ?? "").trim();
    const endTimeInput = parsedEnd ?? String(rawEnd ?? "").trim();

    const weekday = parseWeekdayValue(rawDay);
    const weekdayInput =
      weekday !== null
        ? TIMETABLE_WEEKDAYS.find((d) => d.value === weekday)?.label ?? String(rawDay ?? "").trim()
        : String(rawDay ?? "").trim();

    const typeInput = String(rawType ?? "").trim() || "Class";
    const entryType: TimetableEntryType =
      typeInput.toLowerCase() === "break" ? "break" : "class";

    parsedRows.push({
      tempId: `excel-row-${headerRowIdx + i + 2}`,
      rowNumber: headerRowIdx + i + 2,
      include: true,
      weekday,
      weekdayInput,
      startTime: parsedStart ?? "",
      startTimeInput,
      endTime: parsedEnd ?? "",
      endTimeInput,
      subjectName: String(rawSubject ?? "").trim(),
      subjectId: null,
      facultyName: String(rawFaculty ?? "").trim(),
      classroom: String(rawRoom ?? "").trim(),
      entryType,
      typeInput,
      notes: String(rawNotes ?? "").trim(),
      errors: [],
    });
  });

  if (parsedRows.length === 0) {
    throw new Error("No timetable rows were found in the uploaded Excel file.");
  }

  return validatePreviewRows(parsedRows, existingEntries, subjects);
}

export function buildTimetableExportMatrix(
  entries: TimetableEntry[],
  studentName?: string
): (string | number)[][] {
  const sorted = sortTimetableEntries(entries);
  const weekdayMap = new Map<number, string>(
    TIMETABLE_WEEKDAYS.map((d) => [d.value, d.label])
  );

  const heading = studentName
    ? `Attendly — Weekly Timetable (${studentName})`
    : "Attendly — Weekly Timetable";

  const matrix: (string | number)[][] = [
    [heading],
    [`Exported on ${new Date().toISOString().slice(0, 10)}`],
    [],
    ["Day", "Start Time", "End Time", "Subject", "Faculty", "Room", "Type", "Notes"],
  ];

  for (const entry of sorted) {
    matrix.push([
      weekdayMap.get(entry.weekday) ?? `Day ${entry.weekday}`,
      formatTimeDisplay(entry.start_time),
      formatTimeDisplay(entry.end_time),
      entry.subject_name,
      entry.entry_type === "break" ? "-" : entry.faculty_name ?? "",
      entry.classroom ?? "",
      entry.entry_type === "break" ? "Break" : "Class",
      entry.notes ?? "",
    ]);
  }

  return matrix;
}

export async function createTimetableExcelWorkbookBytes(
  entries: TimetableEntry[],
  studentName?: string
): Promise<Uint8Array> {
  const XLSX = await import("@e965/xlsx");
  const matrix = buildTimetableExportMatrix(entries, studentName);
  const sheet = XLSX.utils.aoa_to_sheet(matrix);
  sheet["!cols"] = [
    { wch: 13 },
    { wch: 12 },
    { wch: 12 },
    { wch: 28 },
    { wch: 22 },
    { wch: 14 },
    { wch: 10 },
    { wch: 28 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, "Weekly Timetable");
  const output = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return new Uint8Array(output);
}

export async function downloadTimetableExcel(
  entries: TimetableEntry[],
  studentName?: string
): Promise<void> {
  const bytes = await createTimetableExcelWorkbookBytes(entries, studentName);
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `attendly-timetable-${new Date().toISOString().slice(0, 10)}.xlsx`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
