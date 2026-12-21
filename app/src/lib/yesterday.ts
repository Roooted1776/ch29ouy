import { plainNote, type Entry, type Mem, type Session } from './memory';
import { etDateKey, etDayStartUtc, etMidnightUtc, etYesterdayRange, formatEt } from './et-time';

export interface YesterdayLine {
  project: string;
  text: string;
  ts: number;
  again?: boolean;
}

export interface YesterdaySummary {
  lines: YesterdayLine[];
  hasMore: boolean;
}

function projectOf(e: Entry): string {
  return e.project?.trim() || (e.key.startsWith('project:') ? e.title.trim() : 'Brain');
}

function topicKey(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 48);
}

function recurrenceKey(project: string, text: string): string {
  return `${project.trim() || 'Brain'}:${topicKey(text)}`;
}

/** Sessions that should not appear in Yesterday (huddles, GitHub feed dumps). */
export function skipYesterdaySession(s: Session): boolean {
  const q = s.q?.trim() || '';
  if (q.startsWith('Team huddle:')) return true;
  if (q.includes('[Brain] GitHub:')) return true;
  return false;
}

function sessionYesterdayText(s: Session): string {
  if (s.sum?.trim()) return s.sum.trim().slice(0, 120);
  let q = s.q?.trim() || '';
  q = q.replace(/^(Chat|Task):\s*/i, '');
  return q.slice(0, 120);
}

/** Shared display + recurrence text for memory pages in Yesterday. */
export function newPageLineText(e: Entry): string {
  return `New page: ${e.title} — ${plainNote(e.note).slice(0, 80)}`;
}

/** Distinct ET days in the last 7 days on which a project/topic appeared. */
export function recurrenceDayCounts(mem: Mem, now = Date.now()): Map<string, Set<string>> {
  const weekStart = etDayStartUtc(now, 6);
  const map = new Map<string, Set<string>>();
  const mark = (key: string, ts: number) => {
    if (ts < weekStart) return;
    const day = etDateKey(ts);
    if (!map.has(key)) map.set(key, new Set());
    map.get(key)!.add(day);
  };

  for (const s of mem.sessions) {
    if (s.ts < weekStart || skipYesterdaySession(s)) continue;
    const proj = s.project?.trim() || 'Brain';
    mark(recurrenceKey(proj, sessionYesterdayText(s)), s.ts);
  }

  for (const e of mem.entries) {
    const ts = e.seen || e.created;
    if (ts < weekStart || e.status === 'stale') continue;
    if (!e.key.startsWith('ai:') && !e.manual && !e.key.startsWith('project:')) continue;
    mark(recurrenceKey(projectOf(e), newPageLineText(e)), ts);
  }
  return map;
}

function collectYesterdayLines(mem: Mem, now = Date.now()): YesterdayLine[] {
  const { start, end } = etYesterdayRange(now);
  const lines: YesterdayLine[] = [];

  for (const s of mem.sessions) {
    if (s.ts < start || s.ts >= end || skipYesterdaySession(s)) continue;
    const proj = s.project?.trim() || 'Brain';
    lines.push({ project: proj, text: sessionYesterdayText(s), ts: s.ts });
  }

  for (const e of mem.entries) {
    if (e.status === 'stale' || e.created < start || e.created >= end) continue;
    if (!e.key.startsWith('ai:') && !e.manual && !e.key.startsWith('project:')) continue;
    lines.push({
      project: projectOf(e),
      text: newPageLineText(e),
      ts: e.created,
    });
  }

  lines.sort((a, b) => b.ts - a.ts);
  const recur = recurrenceDayCounts(mem, now);
  for (const line of lines) {
    const days = recur.get(recurrenceKey(line.project, line.text));
    if (days && days.size >= 2) line.again = true;
  }
  return lines;
}

/** Highlights for the Yesterday panel (5–7 lines before "Show more"). */
export function buildYesterdaySummary(mem: Mem, now = Date.now(), limit = 7): YesterdayLine[] {
  return collectYesterdayLines(mem, now).slice(0, limit);
}

export function buildYesterdayAll(mem: Mem, now = Date.now()): YesterdayLine[] {
  return collectYesterdayLines(mem, now);
}

export function buildYesterdayPanel(mem: Mem, now = Date.now(), limit = 7): YesterdaySummary {
  const all = collectYesterdayLines(mem, now);
  return { lines: all.slice(0, limit), hasMore: all.length > limit };
}

/** Friendly ET label for memory list day headings. */
export function formatEtDayHeading(ymd: string, now = Date.now()): string {
  const today = etDateKey(now);
  if (ymd === today) return 'Today';
  const { start: yStart } = etYesterdayRange(now);
  if (ymd === etDateKey(yStart)) return 'Yesterday';
  return formatEt(etMidnightUtc(ymd) + 12 * 3600_000, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

/** Memory list rows: last 7 ET days, excluding archived junk patterns. */
export function recentMemoryRows(mem: Mem, now = Date.now(), days = 7): { day: string; rows: Entry[] }[] {
  const start = etDayStartUtc(now, days);
  const active = mem.entries.filter(e => {
    if (e.status === 'stale' && e.seen < start) return false;
    if (e.seen < start && e.created < start) return false;
    if (e.key.startsWith('source:') && /\s\(\d+\)$/.test(e.title)) return false;
    return true;
  });
  const byDay = new Map<string, Entry[]>();
  for (const e of active) {
    const key = etDateKey(e.seen || e.created);
    byDay.set(key, [...(byDay.get(key) || []), e]);
  }
  return [...byDay.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([day, rows]) => ({
      day,
      rows: rows.sort((a, b) => (b.seen || b.created) - (a.seen || a.created)),
    }));
}

export function formatListEt(ts: number): string {
  return formatEt(ts, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function queueYesterdaySessions(mem: Mem, now = Date.now()): number {
  const { start, end } = etYesterdayRange(now);
  const inboxSessions = new Set(mem.inbox.filter(i => i.kind === 'session').map(i => i.ref));
  let n = 0;
  for (const s of mem.sessions) {
    if (s.ts < start || s.ts >= end || skipYesterdaySession(s)) continue;
    if (s.learned) continue;
    if (inboxSessions.has(s.id)) continue;
    mem.inbox.push({ kind: 'session', ref: s.id });
    inboxSessions.add(s.id);
    n++;
  }
  return n;
}
