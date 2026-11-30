/** MM/DD/YYYY in local time, the format many date inputs take. */
export function mmddyyyy(d: Date): string {
  return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}/${d.getFullYear()}`;
}

/** Whole days between a date shown in the UI and today, by calendar day; NaN if it doesn't parse. */
export function daysFromToday(shown: string): number {
  const parsed = new Date(shown);
  if (Number.isNaN(parsed.getTime())) return NaN;
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((day(parsed) - day(new Date())) / 86_400_000);
}
