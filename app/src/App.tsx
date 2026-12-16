import { lazy, Suspense, useEffect, useState } from 'react';
import { useAuth } from './auth-store';
import { randomizeMoods } from './lib/personality';
import { Login, Setup } from './components/Access';
import Home from './components/Home';
import TeamBoard from './components/TeamBoard';

/** The team board lives at #team-board. It is admin-only; signed-out visitors see only "Private." and a Sign in link. */
export const BOARD_HASH = '#team-board';
function useHash() {
  const [hash, setHash] = useState(() => globalThis.location?.hash ?? '');
  useEffect(() => {
    const on = () => setHash(globalThis.location?.hash ?? '');
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return hash;
}

const BrainScene = lazy(() => import('./components/BrainScene'));

/** The old RESTRICTED banners are gone (Owner: no text outside the live chat). Kept as a no-op so callers stay simple. */
export const Banner = (_: { at: 'top' | 'bottom' }) => null;

export default function App() {
  const phase = useAuth(s => s.phase);
  const ready = useAuth(s => s.ready);
  const error = useAuth(s => s.error);
  const user = useAuth(s => s.user);
  const board = useHash() === BOARD_HASH;
  const [boardSignIn, setBoardSignIn] = useState(false);
  useEffect(() => {
    void useAuth.getState().init();
  }, []);
  // Signed-in screens use the Electrolize font (see compact.css).
  // and every sign-in starts each bot in a random mood (Owner, Nov 3 2026)
  useEffect(() => {
    document.documentElement.classList.toggle('signed-in', phase === 'app');
    if (phase === 'app') randomizeMoods();
  }, [phase]);
  if (board && phase === 'app' && user?.role === 'admin') return <TeamBoard />;
  if (board && !(boardSignIn && ready)) {
    // Signed out (or still connecting): no rows, no sample or cached data.
    if (phase === 'app') return null;
    return (
      <main className="team-private">
        <p>Private.</p>
        <button type="button" className="tb-signin" onClick={() => setBoardSignIn(true)}>
          Sign in
        </button>
      </main>
    );
  }
  if (phase === 'app')
    return (
      <>
        <Banner at="top" />
        <Home />
        <Banner at="bottom" />
        <div className="veil" aria-hidden="true" />
      </>
    );
  return (
    <>
      <Banner at="top" />
      <Banner at="bottom" />
      <div className="backdrop" aria-hidden="true">
        <Suspense fallback={null}>
          <BrainScene locked />
        </Suspense>
      </div>
      {!ready ? (
        <main className="access">
          <section className="card minimal">
            <p className="notice" style={{ textAlign: 'center', margin: 0 }}>
              {error ? error : 'Connecting to Brain…'}
            </p>
            {error && (
              <button
                type="button"
                className="primary"
                style={{ marginTop: '0.75rem' }}
                onClick={() => void useAuth.getState().init()}
              >
                Retry
              </button>
            )}
          </section>
        </main>
      ) : phase === 'setup' ? (
        <Setup />
      ) : (
        <Login />
      )}
    </>
  );
}
