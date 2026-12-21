/** America/New_York helpers for Yesterday and memory lists. */

export const ET = 'America/New_York';

export function etDateKey(ts: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ET, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    ts,
  );
}

export function formatEt(
  ts: number,
  opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' },
): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: ET, ...opts }).format(ts);
}

/** UTC instant of midnight ET at the start of the given YYYY-MM-DD key. */
export function etMidnightUtc(ymd: string): number {
  const [y, mo, d] = ymd.split('-').map(Number);
  const guess = Date.UTC(y, mo - 1, d, 5, 0, 0);
  for (let i = -6; i < 30; i++) {
    const t = guess + i * 3600_000;
    const prev = etDateKey(t - 3600_000);
    const cur = etDateKey(t);
    if (cur === ymd && prev !== ymd) return t;
  }
  return guess;
}

export function etYesterdayRange(now: number): { start: number; end: number } {
  const today = etDateKey(now);
  const noon = etMidnightUtc(today) + 12 * 3600_000;
  const prior = etDateKey(noon - 86400_000);
  return { start: etMidnightUtc(prior), end: etMidnightUtc(today) };
}

export function etDayStartUtc(now: number, daysAgo: number): number {
  const key = etDateKey(now);
  const noon = etMidnightUtc(key) + 12 * 3600_000;
  const target = etDateKey(noon - daysAgo * 86400_000);
  return etMidnightUtc(target);
}
