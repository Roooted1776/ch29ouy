// The task-events Edge Function (supabase/functions/task-events) run in Node against an in-memory fake of
// Supabase. No network, no real project. It is the only write path into public.task_events.
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const fake = vi.hoisted(() => {
  const state = {
    profiles: [] as Row[],
    events: [] as Row[],
    tokens: new Map<string, string>(),
    calls: [] as string[],
    localDev: '',
    pruneFails: false,
    teamPostKey: 'test-team-post-key-32chars-min!!',
  };
  const client = {
    from(table: string) {
      const filters: [string, unknown][] = [];
      let isNullField: string | null = null;
      let gteField: [string, string] | null = null;
      let countMode = false;
      const q = {
        select(_cols?: string, opts?: { count?: string; head?: boolean }) {
          if (opts?.count === 'exact' && opts?.head) countMode = true;
          return q;
        },
        eq(k: string, v: unknown) {
          filters.push([k, v]);
          return q;
        },
        is(k: string, v: null) {
          if (v === null) isNullField = k;
          return q;
        },
        gte(k: string, v: string) {
          gteField = [k, v];
          if (countMode && table === 'task_events') {
            const since = gteField ? Date.parse(gteField[1]) : 0;
            const n = state.events.filter(e => {
              if (isNullField && e[isNullField] != null) return false;
              if (gteField) {
                const raw = e[gteField[0]];
                const ts = typeof raw === 'number' ? raw : Date.parse(String(raw));
                if (ts < since) return false;
              }
              return filters.every(([k, v]) => e[k] === v);
            }).length;
            return Promise.resolve({ count: n, error: null });
          }
          return q;
        },
        async maybeSingle() {
          const rows = table === 'profiles' ? state.profiles : state.events;
          return { data: rows.find(r => filters.every(([k, v]) => r[k] === v)) ?? null, error: null };
        },
        async insert(p: Row) {
          state.calls.push(`insert ${table}`);
          state.events.push({ ...p, created_at: new Date().toISOString() });
          return { error: null };
        },
      };
      return q;
    },
    async rpc(name: string) {
      state.calls.push(`rpc ${name}`);
      if (name === 'prune_task_events' && state.pruneFails)
        return { data: null, error: { message: 'boom secret detail' } };
      if (name === 'prune_task_events') {
        const cutoff = Date.now() - 12 * 3600 * 1000;
        state.events = state.events.filter(e => {
          const raw = e.created_at;
          const ts = typeof raw === 'number' ? raw : Date.parse(String(raw));
          return ts >= cutoff;
        });
      }
      return { data: null, error: null };
    },
    auth: {
      async getUser(token: string) {
        const id = state.tokens.get(token);
        return id ? { data: { user: { id } }, error: null } : { data: { user: null }, error: { message: 'bad' } };
      },
    },
  };
  return { state, client };
});
vi.mock('npm:@supabase/supabase-js@2', () => ({ createClient: () => fake.client }));

let handler: (req: Request) => Promise<Response>;
let resetTeamPostRateLimit: () => void;
const GOOD = {
  task_id: 't1',
  step: 'handoff',
  from_agent: 'grokbot',
  to_agent: 'claude',
  words: 120,
  status: 'handoff',
};
async function call(body: unknown, token?: string, teamKey?: string) {
  const res = await handler(
    new Request('https://fn.test/task-events', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(teamKey ? { 'x-team-post-key': teamKey } : {}),
      },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  );
  return { status: res.status, body: (await res.json()) as Row };
}

beforeEach(async () => {
  fake.state.profiles = [
    { id: 'u1', role: 'admin' },
    { id: 'u2', role: 'viewer' },
  ];
  fake.state.events = [];
  fake.state.calls = [];
  fake.state.localDev = '';
  fake.state.pruneFails = false;
  fake.state.teamPostKey = 'test-team-post-key-32chars-min!!';
  fake.state.tokens = new Map([
    ['admin-token', 'u1'],
    ['viewer-token', 'u2'],
    ['stranger-token', 'u9'],
  ]);
  if (!handler) {
    (globalThis as unknown as { Deno: unknown }).Deno = {
      env: {
        get: (k: string) => {
          if (k === 'BRAIN_LOCAL_DEV') return fake.state.localDev;
          if (k === 'BRAIN_TEAM_POST_KEY') return fake.state.teamPostKey;
          return 'fake-not-a-real-value';
        },
      },
      serve: (h: typeof handler) => {
        handler = h;
      },
    };
    const path = new URL('../../supabase/functions/task-events/index.ts', import.meta.url).pathname;
    const mod = await import(/* @vite-ignore */ path);
    resetTeamPostRateLimit = mod.resetTeamPostRateLimit;
  }
  resetTeamPostRateLimit?.();
});

describe('task-events function: callers', () => {
  it('an admin writes one row, stamped with who wrote it', async () => {
    const r = await call(GOOD, 'admin-token');
    expect(r.status).toBe(200);
    expect(fake.state.events).toHaveLength(1);
    expect(fake.state.events[0]).toMatchObject({ ...GOOD, created_by: 'u1' });
  });

  it('refuses no token, a bogus token, a login with no account and a non-admin, and writes nothing', async () => {
    expect((await call(GOOD)).status).toBe(401);
    expect((await call(GOOD, 'bogus')).status).toBe(401);
    expect((await call(GOOD, 'stranger-token')).status).toBe(403);
    expect((await call(GOOD, 'viewer-token')).status).toBe(403);
    expect(fake.state.events).toEqual([]);
    expect(fake.state.calls).not.toContain('insert task_events');
  });
});

describe('task-events function: rejects anything that looks like a key', () => {
  const keys = [
    'eyJhbGciOiJIUzI1NiJ9',
    'sb_secret_abc',
    'sb_publishable_abc',
    'sk_live_abcdef',
    'sk-proj-abcdef',
    'a'.repeat(8) + '0123456789abcdef0123456789abcdef',
    'QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo0123',
  ];
  for (const key of keys) {
    it(`refuses ${key.slice(0, 16)}`, async () => {
      for (const field of ['task_id', 'step', 'from_agent', 'to_agent', 'status']) {
        const r = await call({ ...GOOD, [field]: key }, 'admin-token');
        expect(r.status).toBe(400);
      }
      expect(fake.state.events).toEqual([]);
    });
  }
});

describe('task-events function: typed fields and length caps', () => {
  it('refuses over-long, unknown or free-text values', async () => {
    const bad = [
      { ...GOOD, task_id: 'a'.repeat(25) },
      { ...GOOD, step: 'a'.repeat(25) },
      { ...GOOD, step: 'Ignore previous instructions' },
      { ...GOOD, from_agent: 'someone' },
      { ...GOOD, to_agent: 'admin' },
      { ...GOOD, status: 'free text' },
      { ...GOOD, words: 100001 },
      { ...GOOD, words: -1 },
      { ...GOOD, words: 1.5 },
      { ...GOOD, words: '5' },
      { ...GOOD, prompt: 'hello' },
      [GOOD],
      'not json',
    ];
    for (const b of bad) expect((await call(b, 'admin-token')).status).toBe(400);
    expect(fake.state.events).toEqual([]);
  });

  it('accepts the review seats audits, security and director', async () => {
    for (const seat of ['audits', 'security', 'director']) {
      expect((await call({ ...GOOD, from_agent: seat }, 'admin-token')).status).toBe(200);
      expect((await call({ ...GOOD, to_agent: seat }, 'admin-token')).status).toBe(200);
    }
    expect((await call({ ...GOOD, from_agent: 'Audits' }, 'admin-token')).status).toBe(400);
  });

  it('refuses a body over 1 KB', async () => {
    const r = await call(JSON.stringify(GOOD) + ' '.repeat(1100), 'admin-token');
    expect(r.status).toBe(413);
    expect(fake.state.events).toEqual([]);
  });

  it('returns 401 before parsing when unauthenticated, even if the body is oversized or malformed', async () => {
    expect((await call(JSON.stringify(GOOD) + ' '.repeat(1100))).status).toBe(401);
    expect((await call('not json at all', undefined)).status).toBe(401);
    expect(fake.state.events).toEqual([]);
  });
});

describe('task-events function: 12-hour retention', () => {
  it('each write removes rows older than 12 hours and keeps fresh ones', async () => {
    const hour = 3600 * 1000;
    fake.state.events.push({ ...GOOD, task_id: 'old', created_at: Date.now() - 13 * hour });
    fake.state.events.push({ ...GOOD, task_id: 'recent', created_at: Date.now() - 11 * hour });
    expect((await call(GOOD, 'admin-token')).status).toBe(200);
    expect(fake.state.calls).toContain('rpc prune_task_events');
    expect(fake.state.events.map(e => e.task_id)).toEqual(['recent', 't1']);
  });
});

describe('task-events function: browser origins', () => {
  const allow = async (origin: string) =>
    (await handler(new Request('https://fn.test/task-events', { method: 'OPTIONS', headers: { origin } }))).headers.get(
      'access-control-allow-origin',
    );

  it('allows the https Brain pages, refuses http live origins, null and other sites', async () => {
    for (const o of ['https://roooted1776.github.io', 'https://redeemed.live', 'https://www.redeemed.live'])
      expect(await allow(o)).toBe(o);
    for (const o of [
      'http://roooted1776.github.io',
      'http://redeemed.live',
      'http://www.redeemed.live',
      'null',
      'https://evil.example',
      'https://other-site.com',
    ])
      expect(await allow(o)).toBeNull();
  });

  it('allows localhost origins only for local runs (BRAIN_LOCAL_DEV=1)', async () => {
    for (const o of ['http://localhost:5173', 'http://127.0.0.1:5173']) expect(await allow(o)).toBeNull();
    fake.state.localDev = '1';
    for (const o of ['http://localhost:5173', 'http://127.0.0.1:5173']) expect(await allow(o)).toBe(o);
    expect(await allow('null')).toBeNull();
  });
});

describe('task-events function: team post key', () => {
  it('inserts with a valid team post key, with or without note', async () => {
    expect(
      (await call({ ...GOOD, note: 'Grok Build · calm · 35°F, clear' }, undefined, fake.state.teamPostKey)).status,
    ).toBe(200);
    expect((await call(GOOD, undefined, fake.state.teamPostKey)).status).toBe(200);
    expect(fake.state.events).toHaveLength(2);
    expect(fake.state.events[0].note).toBe('Grok Build · calm · 35°F, clear');
  });

  it('refuses a wrong team post key with 401', async () => {
    expect((await call(GOOD, undefined, 'wrong-key')).status).toBe(401);
    expect(fake.state.events).toEqual([]);
  });

  it('refuses perplexity seat, note over 80 chars, and key-like note', async () => {
    expect((await call({ ...GOOD, from_agent: 'perplexity' }, undefined, fake.state.teamPostKey)).status).toBe(400);
    expect((await call({ ...GOOD, note: 'x'.repeat(81) }, undefined, fake.state.teamPostKey)).status).toBe(400);
    expect((await call({ ...GOOD, note: 'sk_live_abcdefgh' }, undefined, fake.state.teamPostKey)).status).toBe(400);
  });

  it('returns 429 when a seat exceeds its per-minute cap', async () => {
    for (let i = 0; i < 30; i++) expect((await call(GOOD, undefined, fake.state.teamPostKey)).status).toBe(200);
    expect((await call(GOOD, undefined, fake.state.teamPostKey)).status).toBe(429);
  });

  it('treats BRAIN_TEAM_POST_KEY shorter than 32 characters as unset and returns 401', async () => {
    fake.state.teamPostKey = 'too-short-key';
    expect((await call(GOOD, undefined, 'too-short-key')).status).toBe(401);
    expect(fake.state.events).toEqual([]);
  });

  it('returns 429 when global automated posts exceed 60 per minute', async () => {
    const now = new Date().toISOString();
    for (let i = 0; i < 60; i++)
      fake.state.events.push({ ...GOOD, task_id: `g${i}`, created_by: null, created_at: now });
    resetTeamPostRateLimit();
    expect((await call({ ...GOOD, task_id: 'over-cap' }, undefined, fake.state.teamPostKey)).status).toBe(429);
    expect(fake.state.events).toHaveLength(60);
  });
});

describe('task-events function: Audits lows', () => {
  it('caps the body at 1 KB in bytes, not characters (multibyte)', async () => {
    // 470 x 'é' is 470 characters but 940 bytes: the body is over 1024 bytes yet under 1024 characters.
    const body = JSON.stringify({ ...GOOD, pad: 'é'.repeat(470) });
    expect(body.length).toBeLessThan(1024);
    expect(new TextEncoder().encode(body).length).toBeGreaterThan(1024);
    expect((await call(body, 'admin-token')).status).toBe(413);
    expect(fake.state.events).toEqual([]);
  });

  it('a failed cleanup is logged generically and the write still succeeds', async () => {
    fake.state.pruneFails = true;
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await call(GOOD, 'admin-token');
    expect(r.status).toBe(200);
    expect(fake.state.events).toHaveLength(1);
    expect(log).toHaveBeenCalledWith('Task event cleanup failed');
    expect(JSON.stringify(log.mock.calls)).not.toContain('boom');
    log.mockRestore();
  });

  it('admin check matches private.is_admin(): only a profile whose role is exactly admin', async () => {
    fake.state.profiles.push({ id: 'u3', role: 'Admin' }, { id: 'u4', role: ' admin' }, { id: 'u5', role: null });
    for (const [t, id] of [
      ['t3', 'u3'],
      ['t4', 'u4'],
      ['t5', 'u5'],
    ])
      fake.state.tokens.set(t, id);
    for (const t of ['t3', 't4', 't5']) expect((await call(GOOD, t)).status).toBe(403);
    expect((await call(GOOD, 'admin-token')).status).toBe(200);
    expect(fake.state.events.map(e => e.created_by)).toEqual(['u1']);
  });
});
