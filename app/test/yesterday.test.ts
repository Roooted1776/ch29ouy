import { describe, expect, it } from 'vitest';
import { applyDream, gatherInbox, parseDream } from '../src/lib/dream';
import { blankMem, type Session } from '../src/lib/memory';
import { etMidnightUtc, etYesterdayRange } from '../src/lib/et-time';
import type { Entry } from '../src/lib/memory';
import {
  buildYesterdaySummary,
  newPageLineText,
  queueYesterdaySessions,
  recurrenceDayCounts,
} from '../src/lib/yesterday';

function pageEntry(created: number, title: string, note: string, extra: Partial<Entry> = {}): Entry {
  return {
    id: 'e1',
    key: 'ai:concept:vault',
    type: 'concept',
    title,
    note,
    sources: [],
    strength: 1,
    status: 'fresh',
    created,
    seen: created,
    links: [],
    corrected: false,
    skill: false,
    prog: null,
    corpusId: null,
    kws: null,
    manual: false,
    project: 'Nodes',
    ...extra,
  };
}

function sess(id: string, ts: number, q: string, extra: Partial<Session> = {}): Session {
  return {
    id,
    ts,
    q,
    kws: [],
    accepted: [],
    uncovered: [],
    msgs: [],
    learned: false,
    ...extra,
  };
}

describe('Yesterday again tag', () => {
  it('does not mark again when unrelated topics land on different ET days', () => {
    const now = etMidnightUtc('2026-12-21') + 15 * 3600_000;
    const { start: yStart } = etYesterdayRange(now);
    const mem = blankMem();
    mem.sessions.push(
      sess('s1', yStart + 3600_000, 'Alpha launch plan'),
      sess('s2', yStart - 2 * 86400_000, 'Beta security audit'),
    );
    const lines = buildYesterdaySummary(mem, now);
    expect(lines.some(l => l.again)).toBe(false);
  });

  it('marks again when the same project topic appears on 2+ distinct ET days', () => {
    const now = etMidnightUtc('2026-12-21') + 15 * 3600_000;
    const { start: yStart } = etYesterdayRange(now);
    const mem = blankMem();
    const topic = 'Ship the vault rule';
    mem.sessions.push(
      sess('s1', yStart + 3600_000, topic, { project: 'RedMed' }),
      sess('s2', yStart - 3 * 86400_000, topic, { project: 'RedMed' }),
    );
    const recur = recurrenceDayCounts(mem, now);
    const key = 'RedMed:ship the vault rule';
    expect(recur.get(key)?.size).toBeGreaterThanOrEqual(2);
    const lines = buildYesterdaySummary(mem, now);
    expect(lines.some(l => l.project === 'RedMed' && l.again)).toBe(true);
  });

  it('marks again for a New page line with a note when the same line recurs on 2+ ET days', () => {
    const now = etMidnightUtc('2026-12-21') + 15 * 3600_000;
    const { start: yStart } = etYesterdayRange(now);
    const mem = blankMem();
    const eOlder = pageEntry(yStart - 3 * 86400_000, 'Vault rule', 'rotate keys weekly');
    const eYesterday = pageEntry(yStart + 3600_000, 'Vault rule', 'rotate keys weekly', { id: 'e2' });
    mem.entries.push(eOlder, eYesterday);
    const lineText = newPageLineText(eYesterday);
    expect(lineText).toContain('rotate keys weekly');
    const lines = buildYesterdaySummary(mem, now);
    expect(lines.some(l => l.text === lineText && l.again)).toBe(true);
  });

  it('excludes huddles and GitHub feed sessions', () => {
    const now = etMidnightUtc('2026-12-21') + 15 * 3600_000;
    const { start: yStart } = etYesterdayRange(now);
    const mem = blankMem();
    mem.sessions.push(
      sess('s1', yStart + 1000, 'Team huddle: daily check-in'),
      sess('s2', yStart + 2000, '[Brain] GitHub: new commits on ch29ouy'),
      sess('s3', yStart + 3000, 'Task: real work item'),
    );
    const lines = buildYesterdaySummary(mem, now);
    expect(lines).toHaveLength(1);
    expect(lines[0].text).toBe('real work item');
  });
});

describe('queueYesterdaySessions', () => {
  it('does not re-queue sessions Dream already learned', () => {
    const now = etMidnightUtc('2026-12-21') + 15 * 3600_000;
    const { start, end } = etYesterdayRange(now);
    const mem = blankMem();
    const s = sess('s9', start + 5000, 'Vault checklist', { learned: false });
    mem.sessions.push(s);
    expect(queueYesterdaySessions(mem, now)).toBe(1);
    expect(mem.inbox).toHaveLength(1);

    const cites = gatherInbox(mem);
    const plan = parseDream(JSON.stringify({ summaries: [{ cite: 1, text: 'Queued.' }], pages: [] }), cites.length);
    applyDream(mem, plan, cites, now);
    expect(s.learned).toBe(true);
    expect(mem.inbox).toHaveLength(0);

    expect(queueYesterdaySessions(mem, now)).toBe(0);
    expect(mem.inbox).toHaveLength(0);
    expect(s.ts).toBeGreaterThanOrEqual(start);
    expect(s.ts).toBeLessThan(end);
  });

  it('does not queue huddles or GitHub feed sessions for Dream', () => {
    const now = etMidnightUtc('2026-12-21') + 15 * 3600_000;
    const { start } = etYesterdayRange(now);
    const mem = blankMem();
    mem.sessions.push(
      sess('h1', start + 1000, 'Team huddle: standup'),
      sess('g1', start + 2000, '[Brain] GitHub: pushed commits'),
      sess('ok', start + 3000, 'Task: document deploy order'),
    );
    expect(queueYesterdaySessions(mem, now)).toBe(1);
    expect(mem.inbox).toHaveLength(1);
    expect(mem.sessions.find(s => s.id === mem.inbox[0].ref)?.q).toContain('document deploy order');
  });
});
