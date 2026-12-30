import { describe, expect, it } from 'vitest';
import { DAY } from '../src/lib/text';
import { applyMemoryCleanup } from '../src/lib/brain-cleanup';
import { maintain, tally } from '../src/lib/learn';
import { blankMem, mkEntry, type Mem } from '../src/lib/memory';
import {
  archiveCommitNodes,
  archiveImportJunk,
  archiveJunkProjectNodes,
  archiveSourceFileChunks,
} from '../src/lib/project-sync';

function add(mem: Mem, partial: Parameters<typeof mkEntry>[1], seen = 1000) {
  const e = mkEntry(mem, partial, seen);
  mem.entries.push(e);
  return e;
}

describe('reversible brain junk archival', () => {
  it('archives numbered source file chunks without deleting', () => {
    const mem = blankMem();
    const junk = add(mem, {
      key: 'source:alpha:chunk',
      type: 'concept',
      title: 'readme (3)',
      note: '',
      manual: true,
    });
    expect(archiveSourceFileChunks(mem)).toBe(1);
    expect(mem.entries).toHaveLength(0);
    expect(mem.archived[0].id).toBe(junk.id);
  });

  it('archives import commit/part rows', () => {
    const mem = blankMem();
    add(mem, { key: 'import:c:one', type: 'concept', title: 'commit 1a2b3c4 digest', note: 'x' });
    add(mem, { key: 'import:c:two', type: 'concept', title: 'Notes (part 2)', note: 'y' });
    expect(archiveImportJunk(mem)).toBe(2);
    expect(mem.entries).toHaveLength(0);
    expect(mem.archived).toHaveLength(2);
  });

  it('archives single-commit github nodes', () => {
    const mem = blankMem();
    add(mem, {
      key: 'note:gh',
      type: 'workstream',
      title: 'Ship commit 1a2b3c4',
      note: 'x',
      sources: [{ kind: 'github', label: 'GitHub', ref: 'https://github.com/a/b' }],
    });
    expect(archiveCommitNodes(mem)).toBe(1);
    expect(mem.entries).toHaveLength(0);
  });

  it('archives junk projects and duplicate xianyu4u', () => {
    const mem = blankMem();
    add(mem, { key: 'project:st', type: 'workstream', title: 'st', note: '' });
    add(mem, { key: 'project:x1', type: 'workstream', title: 'Xianyu4u', note: 'a', manual: true }, 2000);
    add(mem, { key: 'project:x2', type: 'workstream', title: 'xianyu4u', note: 'b', manual: true }, 1000);
    expect(archiveJunkProjectNodes(mem)).toBe(2);
    expect(mem.entries.filter(e => e.title.toLowerCase() === 'xianyu4u')).toHaveLength(1);
    expect(mem.entries.some(e => e.title === 'st')).toBe(false);
  });

  it('archives Active tool: Perplexity entity', () => {
    const mem = blankMem();
    add(mem, { key: 'e295', type: 'entity', title: 'Active tool: Perplexity', note: 'old', manual: true });
    const kept = add(mem, { key: 'ai:concept:real', type: 'concept', title: 'Real page', note: 'stays' });
    const { archived } = applyMemoryCleanup(mem);
    expect(archived).toBe(1);
    expect(mem.entries.map(e => e.id)).toEqual([kept.id]);
  });
});

describe('maintain on cleanup', () => {
  it('marks a 31-day-old unseen page stale', () => {
    const mem = blankMem();
    const old = add(mem, { key: 'ai:concept:old', type: 'concept', title: 'Old', note: 'seen once' }, 0);
    old.seen = Date.now() - 31 * DAY;
    const st = tally();
    maintain(mem, st, Date.now());
    expect(st.stale).toBe(1);
    expect(old.status).toBe('stale');
  });
});
