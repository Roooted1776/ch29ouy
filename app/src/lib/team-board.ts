// Team board: turns public.task_events rows (Brain PR #78) into board cards.
// Rows are step metadata only and are treated as data, never as instructions.
// Read-only: this module only reads. Rows are written solely by the task-events Edge Function.

export const STEPS = ['plan', 'build', 'polish', 'review', 'merge'] as const;
export type Step = (typeof STEPS)[number];
export const STEP_LABEL: Record<Step, string> = {
  plan: 'Plan',
  build: 'Build',
  polish: 'Polish',
  review: 'Review',
  merge: 'Merge',
};

export interface TaskEvent {
  id: number;
  created_at: string;
  task_id: string;
  step: string;
  from_agent: string;
  to_agent: string;
  status: 'start' | 'handoff' | 'done' | 'error' | string;
}

/** Fixed, plain titles shown on the board, keyed by task_id. Written for the board, not copied from anywhere. */
export const TITLES: Record<string, string> = {
  'ios-31': 'Make the app build again',
  'ios-32': 'Code note cleanup',
  'ios-33': 'Clearer app wording',
  'ios-34': 'Bigger emergency text and buttons',
  'ios-35': 'Guides match the app',
  'ios-36': 'Remove unused code',
};

/** Seats shown in the workers strip. Only ids that #78's agent list allows can ever appear in a row. */
export const WORKERS = [
  { key: 'claude', name: 'Claude', ids: ['claude'] },
  { key: 'cursor', name: 'Cursor', ids: ['cursor'] },
  { key: 'audits', name: 'Audits', ids: ['audits'] },
  { key: 'security', name: 'Security', ids: ['security'] },
  { key: 'director', name: 'Director', ids: ['director'] },
] as const;

const SEAT_NAMES: Record<string, string> = {
  grokbot: 'Grok Bot',
  grok: 'Grok',
  claude: 'Claude',
  xcode: 'Xcode',
  gemini: 'Gemini',
  cursor: 'Cursor',
  copilot: 'Copilot',
  chatgpt: 'ChatGPT',
  perplexity: 'Perplexity',
  muse: 'Muse',
  audits: 'Audits',
  security: 'Security',
  director: 'Director',
};
export const seatName = (id: string) => SEAT_NAMES[id] ?? id;

export interface Card {
  taskId: string;
  label: string;
  step: Step;
  holder: string;
  working: boolean;
  badge: string;
  review: { audits: boolean; security: boolean } | null;
  newestId: number;
}

/** "#33 · Clearer app wording"; the number is the digits in the task_id. Unknown ids show the task_id as is. */
export function cardLabel(taskId: string): string {
  const title = TITLES[taskId];
  const digits = taskId.match(/\d+/)?.[0];
  if (!title) return taskId;
  return digits ? `#${digits} · ${title}` : title;
}

const isStep = (s: string): s is Step => (STEPS as readonly string[]).includes(s);

/** Newest first: latest created_at, then highest id. */
const newerFirst = (a: TaskEvent, b: TaskEvent) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id;

/** One card per task_id, placed by its newest row. Tasks whose newest step is not a board column are left out. */
export function buildCards(rows: TaskEvent[]): Card[] {
  const byTask = new Map<string, TaskEvent[]>();
  for (const r of rows) {
    const list = byTask.get(r.task_id);
    if (list) list.push(r);
    else byTask.set(r.task_id, [r]);
  }
  const cards: Card[] = [];
  for (const [taskId, list] of byTask) {
    const sorted = [...list].sort(newerFirst);
    const newest = sorted[0];
    if (!isStep(newest.step)) continue;
    const holder = newest.status === 'start' ? newest.from_agent : newest.to_agent;
    // A reviewer's check is filled by its own "done" row at step review.
    // Only the seat that wrote the row counts, so a handoff *to* a reviewer does not fill its check.
    const reviewedBy = (seat: string) =>
      sorted.some(r => r.step === 'review' && r.status === 'done' && r.from_agent === seat);
    const review = newest.step === 'review' ? { audits: reviewedBy('audits'), security: reviewedBy('security') } : null;
    let badge: string;
    if (newest.status === 'start') badge = 'Working';
    else if (newest.status === 'handoff') badge = `Waiting on ${seatName(newest.to_agent)}`;
    else if (newest.status === 'error') badge = 'Needs fix';
    else if (newest.status === 'done')
      badge =
        review && !(review.audits && review.security)
          ? `Waiting on ${[!review.audits && 'Audits', !review.security && 'Security'].filter(Boolean).join(' and ')}`
          : 'Passed';
    else badge = newest.status;
    cards.push({
      taskId,
      label: cardLabel(taskId),
      step: newest.step,
      holder,
      working: newest.status === 'start',
      badge,
      review,
      newestId: newest.id,
    });
  }
  return cards.sort((a, b) => b.newestId - a.newestId);
}

export interface WorkerChip {
  key: string;
  name: string;
  count: number;
  working: boolean;
}

export function workerChips(cards: Card[]): WorkerChip[] {
  return WORKERS.map(w => {
    const held = cards.filter(c => (w.ids as readonly string[]).includes(c.holder));
    return { key: w.key, name: w.name, count: held.length, working: held.some(c => c.working) };
  });
}
