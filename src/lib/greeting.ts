export interface TimeGreeting {
  greeting: string;
  emoji: string;
  period: "morning" | "afternoon" | "evening";
}

/**
 * Extracts the student's first name cleanly from their full name.
 */
export function getFirstName(fullName: string | null | undefined): string {
  const trimmed = (fullName ?? "").trim();
  if (!trimmed) return "Student";
  return trimmed.split(/\s+/)[0] || "Student";
}

/**
 * Computes the greeting for the given local Date:
 * - 5:00 AM–11:59 AM: Good morning ☀️
 * - 12:00 PM–4:59 PM: Good afternoon 🌤️
 * - 5:00 PM–4:59 AM: Good evening 🌙
 */
export function getTimeGreeting(date: Date = new Date()): TimeGreeting {
  const hour = date.getHours();

  if (hour >= 5 && hour <= 11) {
    return {
      greeting: "Good morning",
      emoji: "☀️",
      period: "morning",
    };
  }

  if (hour >= 12 && hour <= 16) {
    return {
      greeting: "Good afternoon",
      emoji: "🌤️",
      period: "afternoon",
    };
  }

  return {
    greeting: "Good evening",
    emoji: "🌙",
    period: "evening",
  };
}

export function formatPersonalizedGreeting(fullName: string | null | undefined, date: Date = new Date()): string {
  const firstName = getFirstName(fullName);
  const { greeting, emoji } = getTimeGreeting(date);
  return `${greeting}, ${firstName} ${emoji}`;
}
