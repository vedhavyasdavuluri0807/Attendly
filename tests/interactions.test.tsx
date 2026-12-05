// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DashboardClient } from "@/components/DashboardClient";
import { DiscoverClient } from "@/components/DiscoverClient";
import { ProfileClient } from "@/components/ProfileClient";
import { formatLocalDateKey } from "@/lib/calendar";
import type { StudentProfile, SubjectWithStats } from "@/types/student";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/dashboard",
}));

const sampleProfile: StudentProfile = {
  id: "11111111-1111-1111-1111-111111111111",
  attendly_id: "ATD-7K92X4",
  college_roll_number: "21BCE1042",
  email: "aarav@vit.ac.in",
  full_name: "Aarav Sharma",
  college_name: "Vellore Institute of Technology",
  course: "B.Tech",
  branch: "CSE",
  batch_year: 2024,
  current_semester: 5,
  phone_number: null,
  avatar_url: null,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
};

const sampleSubjects: SubjectWithStats[] = [
  {
    id: "sub-1",
    student_id: sampleProfile.id,
    code: "CS301",
    name: "Operating Systems",
    target_percentage: 75,
    attended: 3,
    total_held: 4,
    percentage: 75,
    recent_logs: [],
  },
  {
    id: "sub-2",
    student_id: sampleProfile.id,
    code: "CS302",
    name: "Database Systems",
    target_percentage: 75,
    attended: 4,
    total_held: 4,
    percentage: 100,
    recent_logs: [],
  },
];

describe("Client interaction optimizations", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("applies optimistic UI immediately on Mark Present with a single POST request and rolls back on failure", async () => {
    let resolveFetch!: (value: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        })
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<DashboardClient profile={sampleProfile} initialSubjects={sampleSubjects} />);

    const presentButtons = screen.getAllByRole("button", { name: /Present/i });
    fireEvent.click(presentButtons[0]!);

    // Immediate optimistic update (0ms wait before server responds)
    expect(screen.getByText(/Attended 4 of 5 classes/i)).toBeInTheDocument();
    expect(screen.getByText("80%")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Resolve server response
    await act(async () => {
      resolveFetch(
        new Response(
          JSON.stringify({
            log: { id: "real-log-1", session_date: "2026-12-05", status: "present" },
          }),
          { status: 201 }
        )
      );
    });

    // Still only 1 network request (no extra GET /api/attendance refetch)
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Now test rollback on failure for Absent click
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "Database error" }), { status: 500 })
    );

    const absentButtons = screen.getAllByRole("button", { name: /Absent/i });
    await act(async () => {
      fireEvent.click(absentButtons[0]!);
    });

    await waitFor(() => {
      expect(screen.getByText(/Attended 4 of 5 classes/i)).toBeInTheDocument();
      expect(screen.getByText("Database error")).toBeInTheDocument();
    });
  });

  it("prevents duplicate attendance for the same subject and date and allows status correction", async () => {
    const todayKey = formatLocalDateKey(new Date());
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            log: { id: "real-log-today", session_date: todayKey, status: "present" },
            action: "created",
          }),
          { status: 201 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            log: { id: "real-log-today", session_date: todayKey, status: "absent" },
            action: "updated",
            previous_status: "present",
          }),
          { status: 200 }
        )
      );
    vi.stubGlobal("fetch", fetchMock);

    render(<DashboardClient profile={sampleProfile} initialSubjects={sampleSubjects} />);

    const presentButtons = screen.getAllByRole("button", { name: /Present/i });
    const absentButtons = screen.getAllByRole("button", { name: /Absent/i });

    // 1. Mark Present today
    await act(async () => {
      fireEvent.click(presentButtons[0]!);
    });
    expect(screen.getByText(/Marked today as Present\./i)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // 2. Clicking Present again today is prevented client-side (0 extra API calls)
    fireEvent.click(presentButtons[0]!);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Today is already marked present/i)).toBeInTheDocument();

    // 3. Clicking Absent corrects today's status via PATCH without creating a duplicate
    await act(async () => {
      fireEvent.click(absentButtons[0]!);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]![1]).toMatchObject({ method: "PATCH" });
    expect(screen.getByText(/Updated today's status to Absent\./i)).toBeInTheDocument();
    expect(screen.getByText(/Attended 3 of 5 classes/i)).toBeInTheDocument();
    expect(screen.getByText("60%")).toBeInTheDocument();
  });

  it("caches repeated Attendly ID discovery queries in session memory", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          students: [
            {
              id: "user-2",
              attendly_id: "ATD-9M42K8",
              full_name: "Priya Nair",
              college_name: "VIT",
              course: "B.Tech",
              branch: "CSE",
              batch_year: 2024,
              current_semester: 5,
              avatar_url: null,
            },
          ],
        }),
        { status: 200 }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<DiscoverClient ownAttendlyId="ATD-7K92X4" />);

    const input = screen.getByLabelText(/Search by Attendly ID/i);
    const submit = screen.getByRole("button", { name: /Search Student/i });

    fireEvent.change(input, { target: { value: "ATD-9M42K8" } });
    await act(async () => {
      fireEvent.click(submit);
    });
    expect(screen.getByText("Priya Nair")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Repeat identical query -> served from session memory cache (0 new network calls)
    fireEvent.change(input, { target: { value: "  atd-9m42k8 " } });
    await act(async () => {
      fireEvent.click(submit);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("lazy-loads ProfileEditForm only after clicking Edit Profile", async () => {
    render(<ProfileClient initialProfile={sampleProfile} />);

    expect(screen.queryByRole("button", { name: /Save changes/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Edit Profile/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Save changes/i })).toBeInTheDocument();
    });
  });
});
