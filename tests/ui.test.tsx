// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PersonalizedGreeting } from "@/components/PersonalizedGreeting";
import { ProfileClient } from "@/components/ProfileClient";
import { RegisterForm } from "@/components/RegisterForm";
import type { StudentProfile } from "@/types/student";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/profile",
}));

const sampleProfile: StudentProfile = {
  id: "11111111-1111-1111-1111-111111111111",
  attendly_id: "ATD-7K92X4",
  college_roll_number: "21BCE1042",
  email: "aarav@vit.ac.in",
  full_name: "Aarav Sharma",
  college_name: "Vellore Institute of Technology",
  course: "B.Tech",
  branch: "Computer Science & Engineering",
  batch_year: 2024,
  current_semester: 5,
  phone_number: "+91 98765 43210",
  avatar_url: "https://example.com/avatar.png",
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
};

describe("Attendly UI components", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("renders all required & optional registration fields without asking for Attendly ID", () => {
    render(<RegisterForm />);

    expect(screen.getByLabelText(/Full name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/College Roll Number/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Email address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/College name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Course/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Branch \/ Specialization/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Batch \/ Admission year/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Current semester/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Password/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Confirm password/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Phone number/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Profile picture/i)).toBeInTheDocument();

    // Never ask student to enter/create their own Attendly ID
    expect(screen.queryByRole("textbox", { name: /Attendly ID/i })).not.toBeInTheDocument();
  });

  it("displays all required profile fields and copies Attendly ID on button click", async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, {
      clipboard: { writeText: writeTextMock },
    });

    render(<ProfileClient initialProfile={sampleProfile} />);

    expect(screen.getByAltText("Aarav Sharma's profile picture")).toBeInTheDocument();
    expect(screen.getByText("Aarav Sharma")).toBeInTheDocument();
    expect(screen.getByText("ATD-7K92X4")).toBeInTheDocument();
    expect(screen.getByText("21BCE1042")).toBeInTheDocument();
    expect(screen.getByText("Vellore Institute of Technology")).toBeInTheDocument();
    expect(screen.getByText(/B\.Tech — Computer Science & Engineering/)).toBeInTheDocument();
    expect(screen.getByText(/Batch 2024/)).toBeInTheDocument();
    expect(screen.getByText(/Semester 5/)).toBeInTheDocument();

    const copyBtn = screen.getByRole("button", { name: /Copy Attendly ID ATD-7K92X4/i });
    await act(async () => {
      fireEvent.click(copyBtn);
    });

    expect(writeTextMock).toHaveBeenCalledWith("ATD-7K92X4");
    expect(screen.getByText("Copied")).toBeInTheDocument();
  });

  it("updates personalized greeting automatically as device local time crosses boundaries", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 4, 11, 59, 50));

    render(<PersonalizedGreeting fullName="Aarav Sharma" />);
    expect(screen.getByTestId("dashboard-greeting")).toHaveTextContent("Good morning, Aarav ☀️");

    act(() => {
      vi.advanceTimersByTime(20_000);
    });

    expect(screen.getByTestId("dashboard-greeting")).toHaveTextContent("Good afternoon, Aarav 🌤️");
  });
});
