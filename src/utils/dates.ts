/** YYYY-MM-01 helpers — months are stored as the first day of the month */

export function toMonthString(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}-01`;
}

export function parseMonth(s: string): Date {
  // Accepts "YYYY-MM" or "YYYY-MM-DD" — always returns first-of-month UTC.
  const [y, m] = s.split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, 1));
}

export function addMonths(monthStr: string, n: number): string {
  const d = parseMonth(monthStr);
  d.setUTCMonth(d.getUTCMonth() + n);
  return toMonthString(d);
}

export function monthsBetween(startMonth: string, endMonth: string): number {
  const a = parseMonth(startMonth);
  const b = parseMonth(endMonth);
  return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth());
}

export function currentMonth(): string {
  return toMonthString(new Date());
}

export function formatMonthLabel(monthStr: string): string {
  const d = parseMonth(monthStr);
  return d.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}
