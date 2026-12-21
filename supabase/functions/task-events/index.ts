// Brain live feed: the only way a row gets into public.task_events.
// Admin JWT path (browser) or BRAIN_TEAM_POST_KEY header (automated seats): POST inserts only.
import { createClient } from 'npm:@supabase/supabase-js@2';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const TEAM_POST_KEY = Deno.env.get('BRAIN_TEAM_POST_KEY') || '';
const db = createClient(URL_, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });

const LIVE_ORIGINS = ['https://roooted1776.github.io', 'https://redeemed.live', 'https://www.redeemed.live'];
const LOCAL_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];
export const allowedOrigins = () =>
  new Set(Deno.env.get('BRAIN_LOCAL_DEV') === '1' ? [...LIVE_ORIGINS, ...LOCAL_ORIGINS] : LIVE_ORIGINS);
function cors(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') || '';
  return {
    ...(allowedOrigins().has(origin) ? { 'Access-Control-Allow-Origin': origin } : {}),
    'Access-Control-Allow-Headers':
      'authorization, content-type, apikey, x-client-info, x-team-post-key',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}

export const AGENT_IDS = [
  'grokbot',
  'grok',
  'claude',
  'xcode',
  'gemini',
  'cursor',
  'copilot',
  'chatgpt',
  'muse',
  'audits',
  'security',
  'director',
] as const;
export const STATUSES = ['start', 'handoff', 'done', 'error'] as const;
const FIELDS = new Set(['task_id', 'step', 'from_agent', 'to_agent', 'words', 'status', 'note']);
const TASK_RE = /^[A-Za-z0-9_-]{1,24}$/;
const STEP_RE = /^[a-z][a-z0-9_-]{0,23}$/;
const MAX_BODY = 1024;
const MAX_WORDS = 100000;
const MAX_NOTE = 80;
const RATE_PER_MIN = 30;

const KEY_RES = [
  /eyJ[A-Za-z0-9_-]{8,}/,
  /sb_secret_/i,
  /sb_publishable_/i,
  /\bsk[_-][A-Za-z0-9_-]{6,}/i,
  /[A-Fa-f0-9]{32,}/,
  /[A-Za-z0-9+/_=-]{32,}/,
];
export const looksLikeKey = (s: string) => KEY_RES.some(re => re.test(s));

const rate = new Map<string, number[]>();
/** Test-only: clears per-seat rate buckets. */
export function resetTeamPostRateLimit() {
  rate.clear();
}

export function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a),
    bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i] ^ bb[i];
  return diff === 0;
}

function checkRate(seat: string) {
  const now = Date.now(),
    window = now - 60_000;
  const hits = (rate.get(seat) || []).filter(t => t > window);
  if (hits.length >= RATE_PER_MIN) throw new Refuse('Too many posts for this seat. Wait a minute.', 429);
  hits.push(now);
  rate.set(seat, hits);
}

class Refuse extends Error {
  constructor(
    msg: string,
    public status = 400,
  ) {
    super(msg);
  }
}
const reply = (req: Request, status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'content-type': 'application/json' } });

function validateNote(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') throw new Refuse('note must be a string or null.');
  const note = raw.trim();
  if (!note) return null;
  if (note.length > MAX_NOTE) throw new Refuse('note: at most 80 characters.');
  if (/[\u0000-\u001f\u007f]/.test(note)) throw new Refuse('note: no control characters.');
  if (looksLikeKey(note)) throw new Refuse('That looks like a key. Nothing was saved.');
  return note;
}

export function checkEvent(b: unknown) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new Refuse('A step event is required.');
  const e = b as Record<string, unknown>;
  for (const [k, v] of Object.entries(e)) {
    if (!FIELDS.has(k)) throw new Refuse('Unknown field.');
    if (typeof v === 'string' && looksLikeKey(v)) throw new Refuse('That looks like a key. Nothing was saved.');
  }
  const { task_id, step, from_agent, to_agent, words, status } = e;
  const note = validateNote(e.note);
  if (typeof task_id !== 'string' || !TASK_RE.test(task_id)) throw new Refuse('task_id: 1 to 24 letters, digits, _ or -.');
  if (typeof step !== 'string' || !STEP_RE.test(step)) throw new Refuse('step: 1 to 24 lowercase letters, digits, _ or -.');
  if (typeof from_agent !== 'string' || !(AGENT_IDS as readonly string[]).includes(from_agent))
    throw new Refuse('from_agent is not a Brain agent.');
  if (typeof to_agent !== 'string' || !(AGENT_IDS as readonly string[]).includes(to_agent))
    throw new Refuse('to_agent is not a Brain agent.');
  const w = words ?? 0;
  if (typeof w !== 'number' || !Number.isInteger(w) || w < 0 || w > MAX_WORDS)
    throw new Refuse('words: a whole number from 0 to 100000.');
  if (typeof status !== 'string' || !(STATUSES as readonly string[]).includes(status))
    throw new Refuse('status is not a known step status.');
  return { task_id, step, from_agent, to_agent, words: w, status, note };
}

export const isAdminProfile = (p: { role?: unknown } | null | undefined) => !!p && p.role === 'admin';
async function admin(req: Request) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) throw new Refuse('Sign in first.', 401);
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) throw new Refuse('Sign in again.', 401);
  const { data: p } = await db.from('profiles').select('id, role').eq('id', data.user.id).maybeSingle();
  if (!isAdminProfile(p)) throw new Refuse('Only admins can write the live feed.', 403);
  return p.id as string;
}

function teamPostAuthorized(req: Request): boolean {
  if (!TEAM_POST_KEY) return false;
  const got = req.headers.get('x-team-post-key') || '';
  return got.length > 0 && timingSafeEqual(got, TEAM_POST_KEY);
}

async function parseBody(req: Request) {
  const text = await req.text();
  if (new TextEncoder().encode(text).length > MAX_BODY) throw new Refuse('The step event is too long.', 413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Refuse('A step event is required.');
  }
  return checkEvent(body);
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return reply(req, 405, { error: 'POST only' });
  try {
    const row = await parseBody(req);
    const teamHeader = req.headers.get('x-team-post-key');
    let createdBy: string | null = null;
    if (teamHeader !== null && teamHeader !== '') {
      if (!TEAM_POST_KEY || !timingSafeEqual(teamHeader, TEAM_POST_KEY))
        throw new Refuse('Invalid team post key.', 401);
    } else {
      createdBy = await admin(req);
    }
    checkRate(String(row.from_agent));
    const { error } = await db.from('task_events').insert({ ...row, created_by: createdBy });
    if (error) throw new Refuse("Live feed couldn't save this step.", 409);
    const { error: pe } = await db.rpc('prune_task_events');
    if (pe) console.error('Task event cleanup failed');
    return reply(req, 200, { ok: true });
  } catch (e) {
    if (e instanceof Refuse) return reply(req, e.status, { error: e.message });
    console.error('Task event request failed');
    return reply(req, 500, { error: "Live feed couldn't save this step." });
  }
});