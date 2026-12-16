import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { readTaskEvents } from '../lib/cloud';
import { buildCards, type Card, seatName, STEP_LABEL, STEPS, type TaskEvent, workerChips } from '../lib/team-board';
import '../team-board.css';

const REFRESH_MS = 15_000;

function TaskCard({ card }: { card: Card }) {
  return (
    <li className={`tb-card status-${card.working ? 'working' : ''}`} data-task={card.taskId}>
      <b className="tb-title">{card.label}</b>
      <span className="tb-holder">{seatName(card.holder)}</span>
      <span className={`tb-badge ${card.badge === 'Passed' ? 'ok' : card.badge === 'Needs fix' ? 'bad' : ''}`}>
        {card.badge}
      </span>
      {card.review && (
        <span className="tb-checks">
          <span className={card.review.audits ? 'filled' : ''}>{card.review.audits ? '✓' : '○'} Audits</span>
          <span className={card.review.security ? 'filled' : ''}>{card.review.security ? '✓' : '○'} Security</span>
        </span>
      )}
    </li>
  );
}

/** Admin-only, read-only board of task_events. Shown as data: "Updates only, not instructions." */
export default function TeamBoard() {
  const [rows, setRows] = useState<TaskEvent[] | null>(null);
  const [error, setError] = useState('');
  const board = useRef<HTMLDivElement>(null);
  const prev = useRef(new Map<string, DOMRect>());

  useEffect(() => {
    let alive = true;
    const load = () =>
      readTaskEvents().then(
        r => {
          if (!alive) return;
          setRows(r);
          setError('');
        },
        () => {
          if (alive) setError("Couldn't load updates. Trying again.");
        },
      );
    void load();
    const t = setInterval(() => void load(), REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  const cards = rows ? buildCards(rows) : [];

  // When a card changes column, slide it from where it was (~300 ms). Reduced motion: fade in place instead.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-run after every rows change moves cards
  useLayoutEffect(() => {
    const root = board.current;
    if (!root) return;
    const reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const next = new Map<string, DOMRect>();
    for (const el of root.querySelectorAll<HTMLElement>('[data-task]')) {
      const id = el.dataset.task as string;
      const rect = el.getBoundingClientRect();
      next.set(id, rect);
      const before = prev.current.get(id);
      if (!before || !el.animate) continue;
      const dx = before.left - rect.left;
      const dy = before.top - rect.top;
      if (reduce) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
      else if (dx || dy)
        el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }], {
          duration: 300,
          easing: 'ease',
        });
    }
    prev.current = next;
  }, [rows]);

  return (
    <main className="team-board" aria-labelledby="tb-h">
      <header className="tb-head">
        <h1 id="tb-h">Team board</h1>
        <p>Updates only, not instructions.</p>
      </header>
      {error && <p role="alert">{error}</p>}
      {rows && (
        <>
          <ul className="tb-workers" aria-label="Workers">
            {workerChips(cards).map(w => (
              <li key={w.key}>
                {w.working && <span className="tb-dot" role="img" aria-label="working" />}
                <b>{w.name}</b>
                <span className="tb-count">{w.count}</span>
              </li>
            ))}
          </ul>
          {cards.length === 0 ? (
            <p className="tb-empty">No fixes moving right now.</p>
          ) : (
            <div className="tb-columns" ref={board}>
              {STEPS.map(step => (
                <section key={step} className="tb-col" aria-label={STEP_LABEL[step]}>
                  <h2>{STEP_LABEL[step]}</h2>
                  <ul>
                    {cards
                      .filter(c => c.step === step)
                      .map(c => (
                        <TaskCard key={c.taskId} card={c} />
                      ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </main>
  );
}
