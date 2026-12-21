import { absorbMemory, type AbsorbResult } from './absorb';
import { applyMemoryCleanup } from './brain-cleanup';
import type { Mem } from './memory';

export type SyncCounts = Pick<AbsorbResult, 'added' | 'updated' | 'sessions'>;

/** Status line after a memory pull. Clean-only syncs say so instead of "absorbed 0…". */
export function formatMemorySyncStatus(r: SyncCounts, cleaned: number): string | null {
  if (!(r.added || r.updated || r.sessions || cleaned)) return null;
  if (cleaned && !(r.added || r.updated || r.sessions))
    return `Memory sync: cleaned up ${cleaned} archived node(s); they stay in the archive and can be restored.`;
  return `Memory sync: absorbed ${r.added} new, ${r.updated} updated, ${r.sessions} session(s) from other agents.`;
}

export interface MemoryPullResult {
  next: Mem;
  r: AbsorbResult;
  cleaned: number;
  /** Non-null when the local vault should take the merged copy. */
  status: string | null;
  /** True when only nextId / nextSession need a bump (no entry or session change). */
  bumpIdsOnly: boolean;
}

/**
 * Absorb another agent's database copy, then archive removed-tool nodes.
 * Pure: no network. Caller commits `next` or bumps ids when told to.
 */
export function applyMemorySyncPull(cur: Mem, back: Mem): MemoryPullResult {
  const next = structuredClone(cur);
  const r = absorbMemory(next, back);
  const { archived: cleaned, stale } = applyMemoryCleanup(next);
  const absorb = !!(r.added || r.updated || r.sessions);
  const changed = absorb || cleaned || stale > 0;
  return {
    next,
    r,
    cleaned,
    status: formatMemorySyncStatus(r, cleaned),
    bumpIdsOnly: !changed && (next.nextSession > cur.nextSession || next.nextId > cur.nextId),
  };
}
