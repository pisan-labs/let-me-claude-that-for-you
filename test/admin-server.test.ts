import { describe, expect, it, vi } from 'vitest';
import { adminPathCode, handleAdmin, LIST_GROUP, LIST_UNTIL_MS, READ_BATCH, READ_UNTIL_MS, scan, STORE_UNTIL_MS, StoreTimeout, toAdminClip, within, type AdminDeps } from '../netlify/functions/lib/admin';
import { ADMIN_APP, bearerToken, CREDITS_GRANT_PATH, platformAdminAuth, type AdminAuth, type AdminCheck } from '../netlify/functions/lib/admin-auth';
import { MemoryStore } from '../netlify/functions/lib/store';
import { ADMIN_PAGE_DEFAULT, ADMIN_PAGE_MAX, ANSWER_START_CHARS, foldForSearch, newestFirst, type AdminPage } from '../src/shared/admin';
import { CODE_ALPHABET, type StoredClip } from '../src/shared/clip';

const USER = { id: '0b4e6a2c-1111-4222-8333-944455556666', email: 'owner@example.com' };
const TOKEN = 'eyJhbGciOiJIUzI1NiJ9.payload.signature';

function clip(code: string, createdAt: string, over: Partial<StoredClip> = {}): StoredClip {
  return {
    v: 1,
    code,
    question: `Question ${code}?`,
    answer: `Answer for ${code}.`,
    tone: 'kind',
    source: 'hintwise',
    model: 'm',
    createdAt,
    deleteHash: 'secret-hash',
    ...over,
  };
}

function storeWith(...clips: StoredClip[]): MemoryStore {
  const s = new MemoryStore();
  for (const c of clips) s.clips.set(c.code, c);
  return s;
}

const as = (kind: AdminCheck['kind']): AdminAuth =>
  vi.fn(async (token: string | null) => {
    if (!token) return { kind: 'signed-out' } as AdminCheck;
    if (kind === 'unavailable') return { kind, why: 'test' };
    if (kind === 'signed-out') return { kind };
    return { kind, user: USER };
  });

const req = (path: string, init: RequestInit & { token?: string | null } = {}) => {
  const headers = new Headers(init.headers);
  const token = init.token === undefined ? TOKEN : init.token;
  if (token) headers.set('authorization', `Bearer ${token}`);
  return new Request(`https://letmeclaudethat.hintwise.org${path}`, { ...init, headers });
};

function deps(store: MemoryStore, auth: AdminAuth = as('admin'), over: Partial<AdminDeps> = {}): AdminDeps {
  return { store, auth, log: () => undefined, ...over };
}

async function page(res: Response): Promise<AdminPage> {
  expect(res.status).toBe(200);
  return (await res.json()) as AdminPage;
}

describe('admin API: who may use it', () => {
  const store = storeWith(clip('Ab3dE5gH', '2026-12-10T10:00:00.000Z'));

  it('no token: 401 and no links', async () => {
    const auth = as('admin');
    const res = await handleAdmin(req('/api/admin/clips', { token: null }), deps(store, auth));
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body).toEqual({ error: 'signed-out', message: expect.any(String) });
    expect(JSON.stringify(body)).not.toContain('Ab3dE5gH');
    expect(auth).toHaveBeenCalledWith(null);
  });

  it('a bad token: 401', async () => {
    const res = await handleAdmin(req('/api/admin/clips'), deps(store, as('signed-out')));
    expect(res.status).toBe(401);
  });

  it('a malformed Authorization header counts as no token', async () => {
    const auth = as('admin');
    await handleAdmin(req('/api/admin/clips', { token: null, headers: { authorization: 'Basic abc' } }), deps(store, auth));
    expect(auth).toHaveBeenCalledWith(null);
  });

  it('signed in but not an admin: 403 and no links', async () => {
    const res = await handleAdmin(req('/api/admin/clips'), deps(store, as('not-admin')));
    expect(res.status).toBe(403);
    expect(JSON.stringify(await res.json())).not.toContain('Ab3dE5gH');
  });

  it('a check that cannot be made: 503, never a yes', async () => {
    const res = await handleAdmin(req('/api/admin/clips'), deps(store, as('unavailable')));
    expect(res.status).toBe(503);
  });

  it('refuses any answer that is not an explicit admin (default deny)', async () => {
    const s = storeWith(clip('Ab3dE5gH', '2026-12-10T10:00:00.000Z'));
    const odd = (async () => ({ kind: 'maybe-admin', user: USER })) as unknown as AdminAuth;
    const res = await handleAdmin(req('/api/admin/clips'), deps(s, odd));
    expect(res.status).toBe(503);
    expect(JSON.stringify(await res.json())).not.toContain('Ab3dE5gH');
    expect((await handleAdmin(req('/api/admin/clips/Ab3dE5gH', { method: 'DELETE' }), deps(s, odd))).status).toBe(503);
    expect(s.clips.has('Ab3dE5gH')).toBe(true);
  });

  it('delete is checked the same way, before the store is touched', async () => {
    const s = storeWith(clip('Ab3dE5gH', '2026-12-10T10:00:00.000Z'));
    for (const kind of ['signed-out', 'not-admin', 'unavailable'] as const) {
      const res = await handleAdmin(req('/api/admin/clips/Ab3dE5gH', { method: 'DELETE' }), deps(s, as(kind)));
      expect(res.status).toBe({ 'signed-out': 401, 'not-admin': 403, unavailable: 503 }[kind]);
    }
    expect(s.clips.has('Ab3dE5gH')).toBe(true);
  });

  it('an admin gets the links, never the delete hash or the model', async () => {
    const res = await handleAdmin(req('/api/admin/clips'), deps(store));
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-robots-tag')).toBe('noindex');
    const p = await page(res);
    expect(p).toEqual({
      clips: [{ code: 'Ab3dE5gH', question: 'Question Ab3dE5gH?', answerStart: 'Answer for Ab3dE5gH.', answerCut: false, tone: 'kind', source: 'hintwise', createdAt: '2026-12-10T10:00:00.000Z' }],
      scanned: 1,
      cursor: null,
    });
    expect(JSON.stringify(p)).not.toContain('secret-hash');
  });
});

describe('admin API: routes', () => {
  it('reads the path', () => {
    expect(adminPathCode('https://x/api/admin/clips')).toBe('');
    expect(adminPathCode('https://x/api/admin/clips/')).toBe('');
    expect(adminPathCode('https://x/api/admin/clips/Ab3dE5gH')).toBe('Ab3dE5gH');
    expect(adminPathCode('https://x/api/admin/other')).toBeUndefined();
  });

  it('answers 404 elsewhere and 405 for the wrong method, before any check', async () => {
    const auth = as('admin');
    const store = new MemoryStore();
    expect((await handleAdmin(req('/api/admin/nope'), deps(store, auth))).status).toBe(404);
    expect((await handleAdmin(req('/api/admin/clips', { method: 'POST' }), deps(store, auth))).status).toBe(405);
    expect((await handleAdmin(req('/api/admin/clips/Ab3dE5gH'), deps(store, auth))).status).toBe(405);
    expect(auth).not.toHaveBeenCalled();
  });

  it('refuses a cursor it did not give and a search that is too long', async () => {
    const store = new MemoryStore();
    expect((await handleAdmin(req('/api/admin/clips?cursor=../x'), deps(store))).status).toBe(400);
    expect((await handleAdmin(req(`/api/admin/clips?q=${'x'.repeat(201)}`), deps(store))).status).toBe(400);
    expect((await handleAdmin(req('/api/admin/clips?cursor=Ab3dE5gH'), deps(store))).status).toBe(200);
    expect((await handleAdmin(req('/api/admin/clips?cursor=A~'), deps(store))).status).toBe(200);
  });
});

describe('admin API: delete', () => {
  it('removes the link for everyone and logs the admin id and code only', async () => {
    const store = storeWith(clip('Ab3dE5gH', '2026-12-10T10:00:00.000Z'), clip('Zz3dE5gH', '2026-12-10T11:00:00.000Z'));
    const log = vi.fn();
    const res = await handleAdmin(req('/api/admin/clips/Ab3dE5gH', { method: 'DELETE' }), deps(store, as('admin'), { log }));
    expect(res.status).toBe(204);
    expect(store.clips.has('Ab3dE5gH')).toBe(false);
    expect(store.clips.has('Zz3dE5gH')).toBe(true);
    expect(log).toHaveBeenCalledWith(`admin ${USER.id} deleted link Ab3dE5gH`);
    expect(JSON.stringify(log.mock.calls)).not.toContain(USER.email);
    // Then the list shows it gone.
    const p = await page(await handleAdmin(req('/api/admin/clips'), deps(store)));
    expect(p.clips.map((c) => c.code)).toEqual(['Zz3dE5gH']);
  });

  it('answers 404 for a missing link or a code that is not one', async () => {
    const store = new MemoryStore();
    expect((await handleAdmin(req('/api/admin/clips/Ab3dE5gH', { method: 'DELETE' }), deps(store))).status).toBe(404);
    expect((await handleAdmin(req('/api/admin/clips/..%2Fx', { method: 'DELETE' }), deps(store))).status).toBe(404);
    expect((await handleAdmin(req('/api/admin/clips/%E0%A4%A', { method: 'DELETE' }), deps(store))).status).toBe(404);
  });
});

describe('admin API: paging through the store', () => {
  // 3 links under each of 62 prefixes, one minute apart.
  const all: StoredClip[] = [];
  CODE_ALPHABET.split('').forEach((p, i) => {
    for (let j = 0; j < 3; j++) {
      const n = i * 3 + j;
      all.push(clip(`${p}${String(j).repeat(7)}`, new Date(Date.UTC(2026, 11, 1) + n * 60_000).toISOString(), { question: n % 10 === 0 ? `Boil an EGG ${n}` : `Other ${n}` }));
    }
  });

  async function readAll(store: MemoryStore, q = '', limit = 50) {
    const seen: string[] = [];
    let cursor: string | null = null;
    let requests = 0;
    let scanned = 0;
    do {
      const qs = new URLSearchParams({ limit: String(limit), ...(q ? { q } : {}), ...(cursor ? { cursor } : {}) });
      const p = await page(await handleAdmin(req(`/api/admin/clips?${qs}`), deps(store)));
      expect([...p.clips].sort(newestFirst)).toEqual(p.clips);
      seen.push(...p.clips.map((c) => c.code));
      scanned += p.scanned;
      cursor = p.cursor;
      requests++;
    } while (cursor && requests < 100);
    return { seen, requests, scanned };
  }

  it('reads every link exactly once, a share per request', async () => {
    const store = storeWith(...all);
    const { seen, requests, scanned } = await readAll(store, '', 50);
    expect(scanned).toBe(all.length);
    expect(new Set(seen).size).toBe(all.length);
    expect(seen).toHaveLength(all.length);
    expect(requests).toBe(Math.ceil(all.length / 50));
  });

  it('caps a request at the limit, and the limit at the maximum', async () => {
    const store = storeWith(...all);
    const p = await page(await handleAdmin(req('/api/admin/clips?limit=7'), deps(store)));
    expect(p.scanned).toBe(7);
    expect(p.cursor).toBe(p.clips.map((c) => c.code).sort().at(-1));
    const big = await page(await handleAdmin(req('/api/admin/clips?limit=100000'), deps(storeWith(...all, ...all.map((c) => ({ ...c, code: c.code.slice(0, 7) + 'z' }))))));
    expect(big.scanned).toBe(ADMIN_PAGE_MAX);
    const dflt = await page(await handleAdmin(req('/api/admin/clips?limit=abc'), deps(store)));
    expect(dflt.scanned).toBe(ADMIN_PAGE_DEFAULT);
  });

  it('searches the question, ignoring case and width, across every page', async () => {
    const store = storeWith(...all);
    const { seen, scanned } = await readAll(store, 'ＥＧＧ', 40);
    expect(scanned).toBe(all.length);
    expect(seen.sort()).toEqual(all.filter((c) => /EGG/.test(c.question)).map((c) => c.code).sort());
    expect(foldForSearch('ＥＧＧ')).toBe('egg');
  });

  it('skips keys that are not codes and links that are malformed or gone', async () => {
    const store = storeWith(clip('Ab3dE5gH', '2026-12-10T10:00:00.000Z'));
    store.clips.set('not-a-code', clip('Ab3dE5gH', '2026-12-10T10:00:00.000Z'));
    store.clips.set('Ab000000', { v: 2 } as unknown as StoredClip);
    const keys = store.keys.bind(store);
    store.keys = async (p) => [...(await keys(p)), ...(p === 'A' ? ['Ag0ne000'] : [])];
    store.get = async (k) => {
      const c = store.clips.get(k);
      return c && c.v === 1 ? c : null;
    };
    const p = await page(await handleAdmin(req('/api/admin/clips'), deps(store)));
    expect(p.clips.map((c) => c.code)).toEqual(['Ab3dE5gH']);
    expect(p.scanned).toBe(3);
  });

  it('stops reading when the time is up and goes on from there next time', async () => {
    const store = storeWith(...all);
    let now = 0;
    const get = store.get.bind(store);
    store.get = async (k) => {
      now += 400; // each batch of reads takes READ_BATCH * 400 ms of the clock
      return get(k);
    };
    const p = await scan(store, { cursor: null, query: '', limit: 300, clock: () => now, started: 0 });
    // The first batch always runs; later ones only while time is left.
    expect(p.scanned).toBe(READ_BATCH);
    expect(READ_BATCH * 400).toBeGreaterThan(READ_UNTIL_MS);
    expect(p.cursor).toBe([...store.clips.keys()].sort()[READ_BATCH - 1]);
    now = 0;
    const p2 = await scan(store, { cursor: p.cursor, query: '', limit: 300, clock: () => now, started: 0 });
    expect(p2.clips.map((c) => c.code).some((c) => p.clips.some((d) => d.code === c))).toBe(false);
  });

  it('stops listing when the time is up, with a prefix cursor', async () => {
    const store = new MemoryStore();
    store.clips.set('zzzzzzzz', clip('zzzzzzzz', '2026-12-10T10:00:00.000Z'));
    let now = 0;
    const listed: string[] = [];
    const keys = store.keys.bind(store);
    store.keys = async (p) => {
      listed.push(p);
      now += 1_000;
      return keys(p);
    };
    const p = await scan(store, { cursor: null, query: '', limit: 10, clock: () => now, started: 0 });
    expect(p).toEqual({ clips: [], scanned: 0, cursor: `${CODE_ALPHABET[LIST_GROUP - 1]}~` });
    listed.length = 0;
    const p2 = await scan(store, { cursor: p.cursor, query: '', limit: 10, clock: () => 0, started: 0 });
    expect(listed[0]).toBe(CODE_ALPHABET[LIST_GROUP]);
    expect(p2.clips.map((c) => c.code)).toEqual(['zzzzzzzz']);
    expect(p2.cursor).toBeNull();
  });

  it('cuts the answer at a code point boundary', () => {
    const long = '🥚'.repeat(ANSWER_START_CHARS + 5);
    const a = toAdminClip(clip('Ab3dE5gH', '2026-12-10T10:00:00.000Z', { answer: long }));
    expect([...a.answerStart]).toHaveLength(ANSWER_START_CHARS);
    expect(a.answerCut).toBe(true);
  });

  it('sorts newest first, the code breaking ties', () => {
    const t = '2026-12-10T10:00:00.000Z';
    expect(newestFirst({ code: 'a', createdAt: t }, { code: 'b', createdAt: t })).toBe(-1);
    expect(newestFirst({ code: 'b', createdAt: t }, { code: 'a', createdAt: t })).toBe(1);
    expect(newestFirst({ code: 'a', createdAt: t }, { code: 'a', createdAt: t })).toBe(0);
  });
});

describe('admin API: store errors and deadlines', () => {
  const never = <T>() => new Promise<T>(() => undefined);

  it('within() passes a result through and gives up at the deadline', async () => {
    expect(await within(Promise.resolve(3), 50)).toBe(3);
    await expect(within(never(), 5)).rejects.toBeInstanceOf(StoreTimeout);
    await expect(within(Promise.resolve(3), 0)).rejects.toBeInstanceOf(StoreTimeout);
    await expect(within(Promise.reject(new Error('blobs')), 50)).rejects.toThrow('blobs');
  });

  it('a Blobs error is the app\'s own JSON 503, not a bare 500', async () => {
    const store = storeWith(clip('Ab3dE5gH', '2026-12-10T10:00:00.000Z'));
    store.keys = async () => {
      throw new Error('blobs 500');
    };
    const log = vi.fn();
    const res = await handleAdmin(req('/api/admin/clips'), deps(store, as('admin'), { log }));
    expect(res.status).toBe(503);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('content-type')).toMatch(/application\/json/);
    expect(await res.json()).toEqual({ error: 'store', message: expect.any(String) });
    expect(log).toHaveBeenCalledWith('admin: store error: blobs 500');

    const reads = storeWith(clip('Ab3dE5gH', '2026-12-10T10:00:00.000Z'));
    reads.get = async () => {
      throw new Error('read failed');
    };
    expect((await handleAdmin(req('/api/admin/clips'), deps(reads))).status).toBe(503);
    expect((await handleAdmin(req('/api/admin/clips/Ab3dE5gH', { method: 'DELETE' }), deps(reads))).status).toBe(503);

    const deletes = storeWith(clip('Ab3dE5gH', '2026-12-10T10:00:00.000Z'));
    deletes.delete = async () => {
      throw new Error('delete failed');
    };
    const del = await handleAdmin(req('/api/admin/clips/Ab3dE5gH', { method: 'DELETE' }), deps(deletes));
    expect(del.status).toBe(503);
    expect((await del.json()).error).toBe('store');
  });

  it('a store that does not answer before the deadline gives 503 store, within the budget', async () => {
    const store = storeWith(clip('Ab3dE5gH', '2026-12-10T10:00:00.000Z'));
    store.keys = () => never();
    // The checks used all but 20 ms of the store's time.
    let t = 0;
    const clockMs = () => t;
    const auth: AdminAuth = async () => {
      t = STORE_UNTIL_MS - 20;
      return { kind: 'admin', user: USER };
    };
    const log = vi.fn();
    const res = await handleAdmin(req('/api/admin/clips'), { store, auth, clockMs, log });
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe('store');
    expect(log.mock.calls[0][0]).toMatch(/^admin: store timeout/);

    const slowGet = storeWith(clip('Ab3dE5gH', '2026-12-10T10:00:00.000Z'));
    slowGet.get = () => never();
    t = 0;
    expect((await handleAdmin(req('/api/admin/clips/Ab3dE5gH', { method: 'DELETE' }), { store: slowGet, auth, clockMs, log })).status).toBe(503);
    expect(slowGet.clips.has('Ab3dE5gH')).toBe(true);
  });

  it('a late read batch ends the request with the cursor reached so far', async () => {
    const codes = Array.from({ length: READ_BATCH + 5 }, (_, i) => `A${String(i).padStart(7, '0')}`);
    const store = storeWith(...codes.map((c, i) => clip(c, new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString())));
    const get = store.get.bind(store);
    let now = 0;
    let calls = 0;
    store.get = (k) => {
      calls++;
      // The first batch ends just before READ_UNTIL_MS, so a second starts with about 1 s left, and never answers.
      if (calls === READ_BATCH) now = READ_UNTIL_MS - 10;
      return calls > READ_BATCH ? never() : get(k);
    };
    const p = await scan(store, { cursor: null, query: '', limit: 300, clock: () => now, started: 0 });
    expect(calls).toBe(codes.length);
    expect(p.scanned).toBe(READ_BATCH);
    expect(p.cursor).toBe(codes[READ_BATCH - 1]);
  }, 10_000);

  it('a late listing after some progress answers a prefix cursor', async () => {
    const store = storeWith(clip('0aaaaaaa', '2026-12-10T10:00:00.000Z'));
    const keys = store.keys.bind(store);
    let now = 0;
    store.keys = (p) => {
      const i = CODE_ALPHABET.indexOf(p);
      // The first group ends just before LIST_UNTIL_MS; the second starts and never answers.
      if (i === LIST_GROUP - 1) now = LIST_UNTIL_MS - 10;
      return i >= LIST_GROUP ? never() : keys(p);
    };
    const p = await scan(store, { cursor: null, query: '', limit: 300, clock: () => now, started: 0 });
    expect(p.clips.map((c) => c.code)).toEqual(['0aaaaaaa']);
    expect(p.cursor).toBe(`${CODE_ALPHABET[LIST_GROUP - 1]}~`);
  }, 10_000);

  it('no progress at all is a timeout, never a cursor that goes back', async () => {
    const store = storeWith(clip('0b3dE5gH', '2026-12-10T10:00:00.000Z'));
    store.get = () => never();
    await expect(scan(store, { cursor: null, query: '', limit: 300, clock: () => STORE_UNTIL_MS - 10, started: 0 })).rejects.toBeInstanceOf(StoreTimeout);
  });
});

describe('admin checks against the platform (faked)', () => {
  const ANON = 'anon-key';
  type Call = { url: string; init: RequestInit };

  function platform(answers: { user?: Response | Error; grant?: Response | Error }) {
    const calls: Call[] = [];
    const fetchFn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      const a = String(url).endsWith('/auth/v1/user') ? answers.user : answers.grant;
      if (a instanceof Error) throw a;
      if (!a) throw new Error('unexpected call');
      return a;
    });
    return { calls, auth: platformAdminAuth({ anonKey: ANON, fetch: fetchFn as typeof fetch, log: () => undefined }) };
  }
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  it('reads the bearer token', () => {
    expect(bearerToken(`Bearer ${TOKEN}`)).toBe(TOKEN);
    expect(bearerToken('Bearer short')).toBeNull();
    expect(bearerToken('Basic abcdefghijkl')).toBeNull();
    expect(bearerToken(null)).toBeNull();
  });

  it('no token: no call at all', async () => {
    const p = platform({});
    expect(await p.auth(null)).toEqual({ kind: 'signed-out' });
    expect(p.calls).toHaveLength(0);
  });

  it('verifies the session with Auth, then asks credits-grant for a read of the own balance', async () => {
    const p = platform({ user: json(200, USER), grant: json(200, { email: USER.email, balance: 0 }) });
    expect(await p.auth(TOKEN)).toEqual({ kind: 'admin', user: USER });
    expect(p.calls[0].url).toBe('https://auth.hintwise.org/auth/v1/user');
    expect(p.calls[0].init.headers).toEqual({ apikey: ANON, authorization: `Bearer ${TOKEN}` });
    expect(p.calls[1].url).toBe(`https://auth.hintwise.org${CREDITS_GRANT_PATH}`);
    expect(p.calls[1].init.method).toBe('POST');
    expect(JSON.parse(String(p.calls[1].init.body))).toEqual({ app: ADMIN_APP, email: USER.email, credits: 0 });
    expect((p.calls[1].init.headers as Record<string, string>).authorization).toBe(`Bearer ${TOKEN}`);
  });

  it('a token Auth refuses is signed out, and credits-grant is not asked', async () => {
    for (const status of [401, 403]) {
      const p = platform({ user: json(status, { msg: 'bad jwt' }) });
      expect(await p.auth(TOKEN)).toEqual({ kind: 'signed-out' });
      expect(p.calls).toHaveLength(1);
    }
    const odd = platform({ user: json(200, { id: 'not-a-uuid' }) });
    expect(await odd.auth(TOKEN)).toEqual({ kind: 'signed-out' });
  });

  it('403 admin from credits-grant is not an admin; an account without email is not one either', async () => {
    const p = platform({ user: json(200, USER), grant: json(403, { error: 'admin', message: 'Only a HintWise admin can grant credits.' }) });
    expect(await p.auth(TOKEN)).toEqual({ kind: 'not-admin', user: USER });
    const noMail = platform({ user: json(200, { id: USER.id }) });
    expect(await noMail.auth(TOKEN)).toEqual({ kind: 'not-admin', user: { id: USER.id, email: '' } });
    expect(noMail.calls).toHaveLength(1);
  });

  it('a 200 counts only as credits-grant\'s own answer for this person (RAP.1)', async () => {
    const upper = platform({ user: json(200, USER), grant: json(200, { email: 'Owner@Example.COM', balance: 3 }) });
    expect((await upper.auth(TOKEN)).kind).toBe('admin');
    const answers: Response[] = [
      new Response('<html>maintenance</html>', { status: 200, headers: { 'content-type': 'text/html' } }),
      json(200, { email: 'someone-else@example.com', balance: 0 }),
      json(200, { email: USER.email }),
      json(200, { balance: 0 }),
      json(200, { ok: true }),
      json(200, [USER.email, 0]),
    ];
    for (const grant of answers) {
      const p = platform({ user: json(200, USER), grant });
      expect(await p.auth(TOKEN)).toEqual({ kind: 'unavailable', why: 'admin-200-unexpected' });
    }
  });

  it('a token that expires between the calls is signed out', async () => {
    const p = platform({ user: json(200, USER), grant: json(401, { msg: 'Invalid JWT' }) });
    expect(await p.auth(TOKEN)).toEqual({ kind: 'signed-out' });
  });

  it('anything else is an outage, never a yes', async () => {
    const cases: [Response | Error, Response | Error | undefined][] = [
      [new Error('down'), undefined],
      [json(500, {}), undefined],
      [new Response('not json', { status: 200 }), undefined],
      [json(200, USER), new Error('down')],
      [json(200, USER), json(404, { error: 'not_found' })],
      [json(200, USER), json(500, { error: 'database' })],
      [json(200, USER), json(403, { error: 'something-else' })],
      [json(200, USER), new Response('oops', { status: 502 })],
    ];
    for (const [user, grant] of cases) {
      const p = platform({ user, grant });
      const r = await p.auth(TOKEN);
      expect(['unavailable', 'signed-out']).toContain(r.kind);
      expect(r.kind).not.toBe('admin');
    }
    const down = platform({ user: new Error('down') });
    expect((await down.auth(TOKEN)).kind).toBe('unavailable');
  });

  it('uses the given address and the default logger', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const fetchFn = vi.fn(async () => json(500, {}));
    const auth = platformAdminAuth({ anonKey: ANON, url: 'https://example.test/', fetch: fetchFn as typeof fetch });
    expect((await auth(TOKEN)).kind).toBe('unavailable');
    expect(String((fetchFn.mock.calls[0] as unknown[])[0])).toBe('https://example.test/auth/v1/user');
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });
});
