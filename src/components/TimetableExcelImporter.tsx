"use client";

import { useState } from "react";
import { AlertCircle, CheckCircle2, FileSpreadsheet, Upload, X } from "lucide-react";
import { TIMETABLE_WEEKDAYS } from "@/lib/timetable";
import {
  parseTimetableExcelBuffer,
  type TimetablePreviewRow,
  validatePreviewRows,
} from "@/lib/timetable-excel";
import type { SubjectRecord, TimetableEntry } from "@/types/student";

interface TimetableExcelImporterProps {
  subjects: SubjectRecord[];
  existingEntries: TimetableEntry[];
  onImported: (createdEntries: TimetableEntry[], summary: string) => void;
  onClose: () => void;
}

export function TimetableExcelImporter({
  subjects,
  existingEntries,
  onImported,
  onClose,
}: TimetableExcelImporterProps) {
  const [rows, setRows] = useState<TimetablePreviewRow[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFileSelect(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith(".xlsx") && !lowerName.endsWith(".xls")) {
      setError("Please select an Excel file (.xlsx or .xls).");
      return;
    }

    setError(null);
    setParsing(true);
    setFileName(file.name);

    try {
      const buffer = await file.arrayBuffer();
      const parsed = await parseTimetableExcelBuffer(buffer, existingEntries, subjects);
      setRows(parsed);
    } catch (err) {
      setRows([]);
      setError(err instanceof Error ? err.message : "Could not parse the selected Excel file.");
    } finally {
      setParsing(false);
    }
  }

  function updateRow(tempId: string, patch: Partial<TimetablePreviewRow>) {
    setRows((prev) => {
      const updated = prev.map((r) => (r.tempId === tempId ? { ...r, ...patch } : r));
      return validatePreviewRows(updated, existingEntries, subjects);
    });
  }

  const includedRows = rows.filter((r) => r.include);
  const validIncludedRows = includedRows.filter(
    (r) => r.errors.length === 0 && r.weekday !== null && r.startTime && r.endTime && r.subjectName.trim()
  );
  const invalidIncludedCount = includedRows.length - validIncludedRows.length;

  async function handleConfirmImport() {
    if (validIncludedRows.length === 0) return;
    setError(null);
    setImporting(true);

    try {
      const payloadEntries = validIncludedRows.map((row) => ({
        weekday: row.weekday!,
        subject_id: row.entryType === "break" ? null : row.subjectId,
        subject_name: row.subjectName.trim(),
        entry_type: row.entryType,
        faculty_name: row.entryType === "break" ? null : row.facultyName.trim() || null,
        classroom: row.classroom.trim() || null,
        start_time: row.startTime,
        end_time: row.endTime,
        notes: row.notes.trim() || null,
      }));

      const res = await fetch("/api/timetable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries: payloadEntries }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Import failed.");
        return;
      }

      const created = (data.created ?? []) as TimetableEntry[];
      const failedCount = Array.isArray(data.failed) ? data.failed.length : 0;
      const excludedCount = rows.length - validIncludedRows.length;
      const summary = `Imported ${created.length} ${
        created.length === 1 ? "entry" : "entries"
      }${excludedCount > 0 ? `, skipped ${excludedCount} excluded/invalid` : ""}${
        failedCount > 0 ? `, ${failedCount} rejected by server validation` : ""
      }.`;

      onImported(created, summary);
    } catch {
      setError("Network error while importing timetable entries.");
    } finally {
      setImporting(false);
    }
  }

  return (
    <section className="rounded-2xl border border-indigo-200 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          <FileSpreadsheet className="h-5 w-5 text-indigo-600" />
          <div>
            <h2 className="text-lg font-bold text-slate-900">Import Timetable from Excel</h2>
            <p className="text-xs text-slate-500">
              Supports .xlsx and .xls files with Day, Start Time, End Time, Subject, Faculty, Room,
              Type (Class/Break), and Notes.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Excel importer"
          className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-100">
          <Upload className="h-4 w-4" />
          <span>{parsing ? "Parsing..." : fileName ? `Replace (${fileName})` : "Choose .xlsx / .xls file"}</span>
          <input
            type="file"
            accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            onChange={handleFileSelect}
            className="sr-only"
          />
        </label>
        {rows.length > 0 && (
          <p className="text-xs text-slate-600">
            Found <strong>{rows.length}</strong> rows &middot;{" "}
            <strong className="text-emerald-700">{validIncludedRows.length} valid</strong>
            {invalidIncludedCount > 0 && (
              <>
                {" "}
                &middot;{" "}
                <strong className="text-rose-700">{invalidIncludedCount} need attention</strong>
              </>
            )}
          </p>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {rows.length > 0 && (
        <>
          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="p-2.5">Include</th>
                  <th className="p-2.5">Row</th>
                  <th className="p-2.5">Day</th>
                  <th className="p-2.5">Start</th>
                  <th className="p-2.5">End</th>
                  <th className="p-2.5">Subject</th>
                  <th className="p-2.5">Faculty</th>
                  <th className="p-2.5">Room</th>
                  <th className="p-2.5">Type</th>
                  <th className="p-2.5">Validation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const hasErrors = row.include && row.errors.length > 0;
                  return (
                    <tr
                      key={row.tempId}
                      className={
                        !row.include
                          ? "bg-slate-50/70 opacity-60"
                          : hasErrors
                          ? "bg-rose-50/50"
                          : "bg-white"
                      }
                    >
                      <td className="p-2.5">
                        <input
                          type="checkbox"
                          checked={row.include}
                          aria-label={`Include row ${row.rowNumber}`}
                          onChange={(e) => updateRow(row.tempId, { include: e.target.checked })}
                        />
                      </td>
                      <td className="p-2.5 font-mono text-slate-500">{row.rowNumber}</td>
                      <td className="p-2.5">
                        <select
                          aria-label={`Row ${row.rowNumber} day`}
                          value={row.weekday ?? ""}
                          onChange={(e) => {
                            const val = e.target.value ? Number(e.target.value) : null;
                            const label =
                              TIMETABLE_WEEKDAYS.find((d) => d.value === val)?.label ?? "";
                            updateRow(row.tempId, { weekday: val, weekdayInput: label });
                          }}
                          className="rounded border border-slate-300 bg-white px-1.5 py-1 text-xs"
                        >
                          <option value="">Invalid</option>
                          {TIMETABLE_WEEKDAYS.map((d) => (
                            <option key={d.value} value={d.value}>
                              {d.short}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2.5">
                        <input
                          type="text"
                          aria-label={`Row ${row.rowNumber} start time`}
                          value={row.startTimeInput}
                          onChange={(e) =>
                            updateRow(row.tempId, { startTimeInput: e.target.value })
                          }
                          className="w-20 rounded border border-slate-300 px-1.5 py-1 text-xs"
                        />
                      </td>
                      <td className="p-2.5">
                        <input
                          type="text"
                          aria-label={`Row ${row.rowNumber} end time`}
                          value={row.endTimeInput}
                          onChange={(e) => updateRow(row.tempId, { endTimeInput: e.target.value })}
                          className="w-20 rounded border border-slate-300 px-1.5 py-1 text-xs"
                        />
                      </td>
                      <td className="p-2.5">
                        <input
                          type="text"
                          aria-label={`Row ${row.rowNumber} subject`}
                          value={row.subjectName}
                          onChange={(e) => updateRow(row.tempId, { subjectName: e.target.value })}
                          className="w-36 rounded border border-slate-300 px-1.5 py-1 text-xs"
                        />
                      </td>
                      <td className="p-2.5">
                        <input
                          type="text"
                          aria-label={`Row ${row.rowNumber} faculty`}
                          value={row.facultyName}
                          onChange={(e) => updateRow(row.tempId, { facultyName: e.target.value })}
                          className="w-28 rounded border border-slate-300 px-1.5 py-1 text-xs"
                        />
                      </td>
                      <td className="p-2.5">
                        <input
                          type="text"
                          aria-label={`Row ${row.rowNumber} room`}
                          value={row.classroom}
                          onChange={(e) => updateRow(row.tempId, { classroom: e.target.value })}
                          className="w-20 rounded border border-slate-300 px-1.5 py-1 text-xs"
                        />
                      </td>
                      <td className="p-2.5">
                        <select
                          aria-label={`Row ${row.rowNumber} type`}
                          value={row.entryType}
                          onChange={(e) =>
                            updateRow(row.tempId, {
                              entryType: e.target.value as "class" | "break",
                              typeInput: e.target.value === "break" ? "Break" : "Class",
                            })
                          }
                          className="rounded border border-slate-300 bg-white px-1.5 py-1 text-xs"
                        >
                          <option value="class">Class</option>
                          <option value="break">Break</option>
                        </select>
                      </td>
                      <td className="p-2.5 min-w-[180px]">
                        {!row.include ? (
                          <span className="text-slate-400">Excluded</span>
                        ) : row.errors.length === 0 ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Valid
                          </span>
                        ) : (
                          <ul className="space-y-0.5 text-rose-700">
                            {row.errors.map((errMsg, idx) => (
                              <li key={idx}>{errMsg}</li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-600">
              Fix invalid rows inline or uncheck <strong>Include</strong> to exclude them before
              importing.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={importing || validIncludedRows.length === 0 || invalidIncludedCount > 0}
                onClick={handleConfirmImport}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {importing
                  ? "Importing..."
                  : invalidIncludedCount > 0
                  ? `Fix or exclude ${invalidIncludedCount} invalid row(s)`
                  : `Import ${validIncludedRows.length} Valid Row(s)`}
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
