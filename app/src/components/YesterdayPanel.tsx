import { useMemo, useState } from 'react';
import { buildYesterdayAll, buildYesterdaySummary } from '../lib/yesterday';
import { useMem, useStore } from '../store';

/** Top-left overlay: plain-language highlights from yesterday (ET). */
export default function YesterdayPanel() {
  const open = useStore(s => s.yesterdayOpen),
    setOpen = useStore(s => s.setYesterdayOpen),
    moodLine = useStore(s => s.moodLine),
    mem = useMem();
  const [more, setMore] = useState(false);
  const preview = useMemo(() => buildYesterdaySummary(mem), [mem]);
  const all = useMemo(() => (more ? buildYesterdayAll(mem) : preview), [mem, more, preview]);
  if (!open) {
    return (
      <button type="button" className="yesterday-tab" onClick={() => setOpen(true)} aria-label="Open Yesterday">
        Yesterday
      </button>
    );
  }
  return (
    <aside className="yesterday-panel" role="region" aria-label="Yesterday">
      <header>
        <b>Yesterday</b>
        <button type="button" className="icon-btn" onClick={() => setOpen(false)} aria-label="Close Yesterday">
          ×
        </button>
      </header>
      <ul className="yesterday-lines">
        {all.length === 0 && <li className="muted">Nothing notable was filed for yesterday yet.</li>}
        {all.map((line, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: stable preview list
          <li key={i}>
            <span className="y-project">{line.project}</span>
            {line.again ? <span className="y-again">again</span> : null}
            <span className="y-text">{line.text}</span>
          </li>
        ))}
      </ul>
      {preview.length >= 7 && !more && (
        <button type="button" className="sm link yesterday-more" onClick={() => setMore(true)}>
          Show more
        </button>
      )}
      {moodLine && <p className="mood-weather-line">{moodLine}</p>}
    </aside>
  );
}
