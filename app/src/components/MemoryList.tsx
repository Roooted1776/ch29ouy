import { Fragment } from 'react';
import { AGENT } from '../data/team';
import { TYPE_LABEL, plainNote, type Entry, type Mem } from '../lib/memory';
import { formatEtDayHeading, formatListEt, recentMemoryRows } from '../lib/yesterday';
import { useMem, useStore } from '../store';
import { Detail } from './MemoryPanel';

function botOf(mem: Mem, e: Entry): string {
  const ref = e.sources.find(s => s.kind === 'session' && s.ref)?.ref,
    ses = ref ? mem.sessions.find(x => x.id === ref) : undefined,
    from = ses?.msgs.find(m => m.from in AGENT)?.from;
  return from ? AGENT[from as keyof typeof AGENT].name : '—';
}

/** Compact middle list: last 7 ET days, centered card. */
export default function MemoryList() {
  const open = useStore(s => s.memoryOpen),
    close = useStore(s => s.setMemoryOpen),
    select = useStore(s => s.select),
    mem = useMem();
  if (!open) return null;
  const groups = recentMemoryRows(mem);
  const total = groups.reduce((n, g) => n + g.rows.length, 0);
  return (
    <section className="memory-list memory-list-compact" aria-label="Memory list">
      <header>
        <b>Memory ({total})</b>
        <button type="button" className="icon-btn" onClick={() => close(false)} aria-label="Close memory list">
          ×
        </button>
      </header>
      <div className="memory-rows">
        <table>
          <thead>
            <tr>
              <th>Time (ET)</th>
              <th>Name</th>
              <th>Description</th>
              <th className="col-type">Type</th>
              <th className="col-bot">Bot</th>
            </tr>
          </thead>
          <tbody>
            {groups.map(g => (
              <Fragment key={g.day}>
                <tr className="memory-day-row">
                  <td colSpan={5}>
                    <h4 className="memory-day-h">{formatEtDayHeading(g.day)}</h4>
                  </td>
                </tr>
                {g.rows.map(e => (
                  <tr key={e.id}>
                    <td>{formatListEt(e.seen || e.created)}</td>
                    <td>
                      <button
                        type="button"
                        className="link"
                        onClick={() => {
                          select(e.id);
                          close(false);
                        }}
                      >
                        {e.title}
                      </button>
                    </td>
                    <td className="one-line">{plainNote(e.note)}</td>
                    <td className="col-type">{TYPE_LABEL[e.type]}</td>
                    <td className="col-bot">{botOf(mem, e)}</td>
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
        {total === 0 && <p>No memories in the last week.</p>}
      </div>
    </section>
  );
}

/** The open memory page over the brain while a memory is selected. */
export function MemoryPage() {
  const selected = useStore(s => s.selected),
    viewSession = useStore(s => s.viewSession),
    mem = useMem();
  const e = selected ? mem.entries.find(x => x.id === selected) : undefined;
  if (!e) return null;
  return (
    <aside className="memory-page" aria-label="Memory page">
      <Detail key={e.id} e={e} onSession={viewSession} />
    </aside>
  );
}
