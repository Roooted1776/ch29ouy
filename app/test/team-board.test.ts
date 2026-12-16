import { describe, expect, it } from 'vitest';
import { buildCards, cardLabel, type TaskEvent, workerChips } from '../src/lib/team-board';

let n = 0;
const row = (
  task_id: string,
  step: string,
  from_agent: string,
  to_agent: string,
  status: string,
  at: number,
): TaskEvent => ({
  id: ++n,
  created_at: new Date(Date.UTC(2026, 11, 16, 12, 0, at)).toISOString(),
  task_id,
  step,
  from_agent,
  to_agent,
  status,
});

describe('team board', () => {
  it('labels cards with the PR number and the fixed title', () => {
    expect(cardLabel('ios-33')).toBe('#33 · Clearer app wording');
    expect(cardLabel('ios-31')).toBe('#31 · Make the app build again');
    expect(cardLabel('other-task')).toBe('other-task');
  });

  it('makes one card per task, placed by its newest row, with holder and badge', () => {
    const cards = buildCards([
      row('ios-31', 'build', 'cursor', 'cursor', 'start', 1),
      row('ios-33', 'plan', 'claude', 'claude', 'start', 2),
      row('ios-33', 'build', 'claude', 'cursor', 'handoff', 3),
      row('ios-32', 'polish', 'claude', 'claude', 'error', 4),
      row('ios-34', 'merge', 'grokbot', 'grokbot', 'done', 5),
    ]);
    const by = Object.fromEntries(cards.map(c => [c.taskId, c]));
    expect(cards).toHaveLength(4);
    expect(by['ios-33']).toMatchObject({ step: 'build', holder: 'cursor', badge: 'Waiting on Cursor' });
    expect(by['ios-31']).toMatchObject({ step: 'build', holder: 'cursor', badge: 'Working', working: true });
    expect(by['ios-32']).toMatchObject({ step: 'polish', badge: 'Needs fix' });
    expect(by['ios-34']).toMatchObject({ step: 'merge', badge: 'Passed' });
  });

  it('leaves out tasks whose newest step is not a board column', () => {
    expect(buildCards([row('ios-35', 'sync', 'cursor', 'cursor', 'start', 1)])).toEqual([]);
  });

  it('in Review, shows Passed only after both Audits and Security have their own done row', () => {
    const one = buildCards([
      row('ios-36', 'review', 'cursor', 'claude', 'handoff', 1),
      row('ios-36', 'review', 'claude', 'claude', 'done', 2),
    ]);
    expect(one[0].review).toEqual({ audits: false, security: false });
    expect(one[0].badge).toBe('Waiting on review');
  });

  it('counts cards per worker and marks a worker with a Working card', () => {
    const chips = workerChips(
      buildCards([
        row('ios-31', 'build', 'cursor', 'cursor', 'start', 1),
        row('ios-32', 'build', 'claude', 'cursor', 'handoff', 2),
        row('ios-33', 'plan', 'claude', 'claude', 'start', 3),
      ]),
    );
    expect(chips.map(c => c.name)).toEqual(['Claude', 'Cursor', 'Audits', 'Security', 'Director']);
    expect(chips.find(c => c.key === 'cursor')).toMatchObject({ count: 2, working: true });
    expect(chips.find(c => c.key === 'claude')).toMatchObject({ count: 1, working: true });
    expect(chips.find(c => c.key === 'audits')).toMatchObject({ count: 0, working: false });
  });
});
