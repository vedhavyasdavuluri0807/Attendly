export const ATTENDLY_ID_REGEX = /^ATD-[A-Z0-9]{6}$/;

export function isValidAttendlyId(value: string): boolean {
  return ATTENDLY_ID_REGEX.test(value.trim().toUpperCase());
}

export function normalizeAttendlyIdQuery(raw: string): string {
  return raw.trim().toUpperCase();
}
