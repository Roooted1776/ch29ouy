import { plainNote, type Entry, type Mem } from './memory';
import { etDateKey, etDayStartUtc, etYesterdayRange, formatEt } from './et-time';

export interface YesterdayLine {
  project: string;
  text: string;
  ts: number;
  again?: boolean;
}

function projectOf(e: Entry): string {
  return e.project?.trim() || (e.key.startsWith('project:') ? e.title.trim() : 'Brain');
}

function topicKey(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 48);
}

/** Highlights for the Yesterday panel (5–7 lines before "Show more"). */
export function buildYesterdaySummary(mem: Mem, now = Date.now(), limit = 7): YesterdayLine[] {
  const { start, end } = etYesterdayRange(now);
  const lines: YesterdayLine[] = [];
  const seenTopics = new Map<string, number>();

  for (const s of mem.sessions) {
    if (s.ts < start || s.ts >= end) continue;
    const proj = s.project?.trim() || 'Brain';
    const text = s.sum?.trim() || (s.kind === 'chat' ? `Chat: ${s.q}` : `Task: ${s.q}`).slice(0, 120);
    lines.push({ project: proj, text, ts: s.ts });
    const k = topicKey(text);
    seenTopics.set(k, (seenTopics.get(k) || 0) + 1);
  }

  for (const e of mem.entries) {
    if (e.status === 'stale' || e.created < start || e.created >= end) continue;
    if (!e.key.startsWith('ai:') && !e.manual && !e.key.startsWith('project:')) continue;
    lines.push({
      project: projectOf(e),
      text: `New page: ${e.title} — ${plainNote(e.note).slice(0, 80)}`,
      ts: e.created,
    });
  }

  lines.sort((a, b) => b.ts - a.ts);
  const week = now - 7 * 86400_000;
  for (const line of lines) {
    const k = topicKey(line.text);
    const hits = mem.entries.filter(
      e => e.seen >= week && (e.kws?.some(w => line.text.toLowerCase().includes(w)) || e.title.length > 3),
    ).length;
    if ((seenTopics.get(k) || 0) > 1 || hits >= 2) line.again = true;
  }
  return lines.slice(0, limit);
}

export function buildYesterdayAll(mem: Mem, now = Date.now()): YesterdayLine[] {
  return buildYesterdaySummary(mem, now, 200);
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
  const have = new Set(mem.inbox.filter(i => i.kind === 'session').map(i => i.ref));
  let n = 0;
  for (const s of mem.sessions) {
    if (s.ts >= start && s.ts < end && !have.has(s.id)) {
      mem.inbox.push({ kind: 'session', ref: s.id });
      have.add(s.id);
      n++;
    }
  }
  return n;
}
