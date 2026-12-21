import { describe, expect, it } from 'vitest';
import { readTaskEvents } from '../src/lib/cloud';

type Row = Record<string, unknown>;

function taskEventsDb(results: { data: Row[] | null; error: { message: string } | null }[]) {
  let n = 0;
  const chain = (res: (typeof results)[0]) => {
    const q = {
      select: () => q,
      order: () => q,
      limit: async () => res,
    };
    return q;
  };
  return {
    from(table: string) {
      if (table !== 'task_events') throw new Error(`unexpected table ${table}`);
      const res = results[n++] ?? { data: [], error: null };
      return chain(res);
    },
  };
}

describe('readTaskEvents', () => {
  it('retries without note when the note column is missing on the live database', async () => {
    const legacy = [
      {
        id: 1,
        created_at: '2026-12-21T12:00:00Z',
        task_id: 't1',
        step: 'handoff',
        from_agent: 'claude',
        to_agent: 'muse',
        status: 'handoff',
      },
    ];
    const rows = await readTaskEvents(
      50,
      taskEventsDb([
        { data: null, error: { message: 'column task_events.note does not exist' } },
        { data: legacy, error: null },
      ]) as never,
    );
    expect(rows).toEqual([{ ...legacy[0], note: undefined }]);
  });
});
