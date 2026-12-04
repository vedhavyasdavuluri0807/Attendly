import { describe, expect, it } from "vitest";
import { formatPersonalizedGreeting, getFirstName, getTimeGreeting } from "@/lib/greeting";

function dateAtHour(hour: number, minute: number = 0): Date {
  const d = new Date(2026, 11, 4, hour, minute, 0, 0);
  return d;
}

describe("Dashboard personalized greeting", () => {
  it("returns Good morning ☀️ from 5:00 AM to 11:59 AM", () => {
    expect(getTimeGreeting(dateAtHour(5, 0))).toEqual({
      greeting: "Good morning",
      emoji: "☀️",
      period: "morning",
    });
    expect(getTimeGreeting(dateAtHour(11, 59))).toEqual({
      greeting: "Good morning",
      emoji: "☀️",
      period: "morning",
    });
    expect(formatPersonalizedGreeting("Aarav Sharma", dateAtHour(9, 30))).toBe(
      "Good morning, Aarav ☀️"
    );
  });

  it("returns Good afternoon 🌤️ from 12:00 PM to 4:59 PM", () => {
    expect(getTimeGreeting(dateAtHour(12, 0))).toEqual({
      greeting: "Good afternoon",
      emoji: "🌤️",
      period: "afternoon",
    });
    expect(getTimeGreeting(dateAtHour(16, 59))).toEqual({
      greeting: "Good afternoon",
      emoji: "🌤️",
      period: "afternoon",
    });
    expect(formatPersonalizedGreeting("Priya Nair", dateAtHour(14, 15))).toBe(
      "Good afternoon, Priya 🌤️"
    );
  });

  it("returns Good evening 🌙 from 5:00 PM to 4:59 AM", () => {
    expect(getTimeGreeting(dateAtHour(17, 0))).toEqual({
      greeting: "Good evening",
      emoji: "🌙",
      period: "evening",
    });
    expect(getTimeGreeting(dateAtHour(23, 59))).toEqual({
      greeting: "Good evening",
      emoji: "🌙",
      period: "evening",
    });
    expect(getTimeGreeting(dateAtHour(0, 0))).toEqual({
      greeting: "Good evening",
      emoji: "🌙",
      period: "evening",
    });
    expect(getTimeGreeting(dateAtHour(4, 59))).toEqual({
      greeting: "Good evening",
      emoji: "🌙",
      period: "evening",
    });
    expect(formatPersonalizedGreeting("Rohan Das", dateAtHour(21, 0))).toBe(
      "Good evening, Rohan 🌙"
    );
  });

  it("extracts first name gracefully", () => {
    expect(getFirstName("  Aarav   Kumar Sharma ")).toBe("Aarav");
    expect(getFirstName("")).toBe("Student");
  });
});
