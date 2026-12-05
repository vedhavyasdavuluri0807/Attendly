"use client";

import { useEffect, useRef, useState } from "react";
import { Building2, GraduationCap, Search, Users } from "lucide-react";
import { AttendlyIdBadge } from "@/components/AttendlyIdBadge";
import { StudentAvatar } from "@/components/StudentAvatar";
import type { PublicStudentDirectoryEntry } from "@/types/student";

export function DiscoverClient({ ownAttendlyId }: { ownAttendlyId: string }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PublicStudentDirectoryEntry[]>([]);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sessionCacheRef = useRef<Map<string, PublicStudentDirectoryEntry[]>>(new Map());
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      sessionCacheRef.current.clear();
    };
  }, []);

  async function handleSearch(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setError("Enter at least 2 characters of an Attendly ID (e.g. ATD-7K92X4 or 7K92X4).");
      return;
    }

    const cacheKey = trimmed.toUpperCase();
    const cached = sessionCacheRef.current.get(cacheKey);
    if (cached) {
      setError(null);
      setSearched(true);
      setResults(cached);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setError(null);
    setLoading(true);
    setSearched(true);

    try {
      const response = await fetch(`/api/students/discover?q=${encodeURIComponent(trimmed)}`, {
        signal: controller.signal,
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Unable to search students.");
        setResults([]);
        return;
      }
      const students = (data.students ?? []) as PublicStudentDirectoryEntry[];
      sessionCacheRef.current.set(cacheKey, students);
      setResults(students);
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
      setError("Network error while searching.");
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setLoading(false);
      }
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 shrink-0">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Student Discovery</h1>
            <p className="mt-1 text-sm text-slate-600">
              Search and verify fellow students across colleges using their unique{" "}
              <strong>Attendly ID</strong>. Private contact details and official college roll numbers
              stay protected.
            </p>
          </div>
        </div>

        <form onSubmit={handleSearch} className="mt-6 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search by Attendly ID (e.g. ${ownAttendlyId})`}
              aria-label="Search by Attendly ID"
              className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-4 font-mono text-sm uppercase text-slate-900 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-60"
          >
            {loading ? "Searching..." : "Search Student"}
          </button>
        </form>

        {error && (
          <p className="mt-3 text-sm text-rose-600" role="alert">
            {error}
          </p>
        )}
      </div>

      {searched && !loading && results.length === 0 && !error && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-sm font-medium text-slate-700">
            No students found matching <code className="font-mono font-semibold">{query.toUpperCase()}</code>.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Double-check the Attendly ID format (e.g., ATD-7K92X4).
          </p>
        </div>
      )}

      {results.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          {results.map((student) => (
            <article
              key={student.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="flex items-start gap-4">
                <StudentAvatar
                  fullName={student.full_name}
                  avatarUrl={student.avatar_url}
                  size="md"
                />
                <div className="min-w-0 flex-1 space-y-2">
                  <div>
                    <h2 className="truncate text-base font-bold text-slate-900">
                      {student.full_name}
                    </h2>
                    <div className="mt-1">
                      <AttendlyIdBadge attendlyId={student.attendly_id} size="sm" />
                    </div>
                  </div>
                  <div className="space-y-1 text-xs text-slate-600">
                    <p className="flex items-center gap-1.5">
                      <Building2 className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{student.college_name}</span>
                    </p>
                    <p className="flex items-center gap-1.5">
                      <GraduationCap className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <span>
                        {student.course} &middot; {student.branch} &middot; Batch {student.batch_year} &middot; Sem{" "}
                        {student.current_semester}
                      </span>
                    </p>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
