import { describe, expect, it } from "vitest";
import {
  ATTENDLY_ID_REGEX,
  isValidAttendlyId,
  normalizeAttendlyIdQuery,
} from "@/lib/attendly-id";

describe("Attendly ID format and normalization", () => {
  it("matches standard ATD-XXXXXX format", () => {
    expect("ATD-7K92X4").toMatch(ATTENDLY_ID_REGEX);
    expect(isValidAttendlyId("atd-7k92x4")).toBe(true);
    expect(isValidAttendlyId("INVALID")).toBe(false);
  });

  it("normalizes search queries to trimmed uppercase", () => {
    expect(normalizeAttendlyIdQuery("  atd-7k92x4 ")).toBe("ATD-7K92X4");
  });
});
