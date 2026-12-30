import { maintain, tally } from './learn';
import type { Mem } from './memory';
import { archiveBrainJunk } from './project-sync';

export { archiveBrainJunk, hasBrainJunk } from './project-sync';

/** Archives junk nodes (reversible) and marks long-unseen pages stale. */
export function applyMemoryCleanup(mem: Mem, now = Date.now()): { archived: number; stale: number } {
  const archived = archiveBrainJunk(mem);
  const t = tally();
  maintain(mem, t, now);
  return { archived, stale: t.stale };
}
