/**
 * The admin API, as a pure function of the request and its dependencies, so
 * tests run without Netlify or Supabase:
 *   GET    /api/admin/clips?cursor=&q=&limit=   one share of the store
 *   DELETE /api/admin/clips/<code>              delete a link for everyone
 *
 * Every request is checked first (admin-auth.ts): no or a bad session token
 * gives 401, a signed-in person who is not a HintWise admin 403, and a check
 * that cannot be made 503. None of them carries any link.
 *
 * Paging through the store. Netlify Blobs lists keys but not their content,
 * and a listing cannot be resumed from another request. Link codes are 8
 * characters of [0-9A-Za-z], so the store is read one first-character prefix
 * at a time (62 prefixes, listed LIST_GROUP at once), keys sorted, and each
 * link read with READ_BATCH reads at once. A request stops at `limit` links
 * or when its time is up, and answers a cursor: the last key it read, or
 * `<c>~` once every key starting with c is done ('~' sorts after every code
 * character). The next request lists from that prefix again and skips what
 * is done. At least one listing and one batch of reads always start, so
 * every request moves on. Each store call is raced against STORE_UNTIL_MS: a
 * late one ends the request with the cursor reached so far, or with 503
 * `store` when nothing at all could be done in time; a store error is 503
 * `store` too. The page reads on until the cursor is null, sorting what it
 * has newest first (src/views/admin.ts).
 */
import { ADMIN_PAGE_DEFAULT, ADMIN_PAGE_MAX, ANSWER_START_CHARS, foldForSearch, MAX_SEARCH_CHARS, newestFirst, type AdminClip, type AdminPage } from '../../../src/shared/admin';
import { CODE_ALPHABET, isCode, type StoredClip } from '../../../src/shared/clip';
import { bearerToken, type AdminAuth } from './admin-auth';
import type { ListableStore } from './store';

export interface AdminDeps {
  store: ListableStore;
  auth: AdminAuth;
  /** Milliseconds, for the time budget; Date.now when unset. */
  clockMs?: () => number;
  log?: (message: string) => void;
}

/** The same 9 s as a new link (handler.ts FUNCTION_BUDGET_MS): Netlify stops a synchronous function at 10 s. */
export const ADMIN_BUDGET_MS = 9_000;
/** No new listing after this; the two checks take at most 5 s (admin-auth.ts AUTH_TIMEOUT_MS, twice). */
export const LIST_UNTIL_MS = 6_000;
/** No new batch of reads after this, leaving 2 s for the batch in flight and the answer. */
export const READ_UNTIL_MS = 7_000;
export const LIST_GROUP = 8;
export const READ_BATCH = 20;
/** Every store call must finish by then, leaving 1 s of ADMIN_BUDGET_MS for the answer. */
export const STORE_UNTIL_MS = ADMIN_BUDGET_MS - 1_000;
const CURSOR = /^[0-9A-Za-z](?:[0-9A-Za-z]{7}|~)$/;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex',
    },
  });
}

function fail(status: number, error: string, message: string): Response {
  return json(status, { error, message });
}

/** The code in /api/admin/clips/<code>, '' for the collection, or undefined for any other path. */
export function adminPathCode(url: string): string | undefined {
  const m = /^\/api\/admin\/clips(?:\/([^/]*))?\/?$/.exec(new URL(url).pathname);
  if (!m) return undefined;
  return m[1] ?? '';
}

/** Cuts at a code point boundary. */
function start(text: string, max: number): { text: string; cut: boolean } {
  const chars = [...text];
  return chars.length <= max ? { text, cut: false } : { text: chars.slice(0, max).join(''), cut: true };
}

export function toAdminClip(c: StoredClip): AdminClip {
  const a = start(c.answer, ANSWER_START_CHARS);
  return { code: c.code, question: c.question, answerStart: a.text, answerCut: a.cut, tone: c.tone, source: c.source, createdAt: c.createdAt };
}

export interface ScanOptions {
  cursor: string | null;
  query: string;
  limit: number;
  clock: () => number;
  started: number;
}

/** A store call that did not finish before the request's deadline. */
export class StoreTimeout extends Error {
  override name = 'StoreTimeout';
}

/** p, or a StoreTimeout once `ms` have passed (the call itself is left to finish on its own). */
export function within<T>(p: Promise<T>, ms: number): Promise<T> {
  if (ms <= 0) return Promise.reject(new StoreTimeout('no time left'));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new StoreTimeout(`store call over ${ms} ms`)), ms);
  });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

/**
 * Throws StoreTimeout when no store call could finish in time (nothing
 * listed and nothing read), and any error from the store itself.
 */
export async function scan(store: ListableStore, o: ScanOptions): Promise<AdminPage> {
  const after = o.cursor;
  const prefixes = CODE_ALPHABET.split('');
  const left = () => o.started + STORE_UNTIL_MS - o.clock();
  let next = after ? prefixes.indexOf(after[0]) + (after.endsWith('~') ? 1 : 0) : 0;
  const firstPrefix = next;
  let listedThrough = next - 1;

  // List whole prefixes, in order, until there is enough to read or the time is up.
  const pending: string[] = [];
  do {
    if (next >= prefixes.length) break;
    const group = prefixes.slice(next, next + LIST_GROUP);
    let lists: string[][];
    // The time left is taken before the calls start.
    const ms = left();
    try {
      lists = await within(Promise.all(group.map((p) => store.keys(p))), ms);
    } catch (err) {
      if (err instanceof StoreTimeout) break;
      throw err;
    }
    for (const keys of lists) pending.push(...keys.filter((k) => isCode(k) && (!after || k > after)).sort());
    next += group.length;
    listedThrough = next - 1;
  } while (pending.length < o.limit && o.clock() - o.started < LIST_UNTIL_MS);

  // Read them, a batch at a time, until the limit or the time is up.
  const take = pending.slice(0, o.limit);
  const found: AdminClip[] = [];
  let done = 0;
  do {
    if (done >= take.length) break;
    const batch = take.slice(done, done + READ_BATCH);
    let clips: (StoredClip | null)[];
    const ms = left();
    try {
      clips = await within(Promise.all(batch.map((k) => store.get(k))), ms);
    } catch (err) {
      if (err instanceof StoreTimeout) break;
      throw err;
    }
    for (const c of clips) {
      // Gone since the listing, or not a link: counted as read, not shown.
      if (c && (!o.query || foldForSearch(c.question).includes(o.query))) found.push(toAdminClip(c));
    }
    done += batch.length;
  } while (o.clock() - o.started < READ_UNTIL_MS);

  let cursor: string | null;
  if (done < pending.length) {
    // Keys listed but not read: go on from the last one read.
    if (done === 0) throw new StoreTimeout('no link could be read in time');
    cursor = take[done - 1];
  } else if (listedThrough >= prefixes.length - 1) {
    cursor = null;
  } else {
    if (listedThrough < firstPrefix) throw new StoreTimeout('nothing could be listed in time');
    cursor = `${prefixes[listedThrough]}~`;
  }
  return { clips: found.sort(newestFirst), scanned: done, cursor };
}

function parseLimit(raw: string | null): number {
  const n = raw === null || raw === '' ? ADMIN_PAGE_DEFAULT : Number(raw);
  return Number.isInteger(n) && n > 0 ? Math.min(n, ADMIN_PAGE_MAX) : ADMIN_PAGE_DEFAULT;
}

export async function handleAdmin(req: Request, deps: AdminDeps): Promise<Response> {
  const clock = deps.clockMs ?? Date.now;
  const started = clock();
  const log = deps.log ?? ((m: string) => console.log(m));
  const code = adminPathCode(req.url);
  if (code === undefined) return fail(404, 'not-found', 'No such admin address.');
  if (code === '' && req.method !== 'GET') return fail(405, 'method', 'Use GET to list links.');
  if (code !== '' && req.method !== 'DELETE') return fail(405, 'method', 'Use DELETE on a link.');

  // Every request, before anything is read: the session, then the admin list.
  const who = await deps.auth(bearerToken(req.headers.get('authorization')));
  // Default deny: only an explicit admin goes on; any other answer, now or added later, is refused.
  if (who.kind !== 'admin') {
    if (who.kind === 'signed-out') return fail(401, 'signed-out', 'Sign in with your HintWise account.');
    if (who.kind === 'not-admin') return fail(403, 'not-admin', 'This account is not a HintWise admin.');
    return fail(503, 'unavailable', 'The admin check could not be made just now. Please try again in a minute.');
  }

  try {
    return await adminWork(req, code, who.user.id, deps, clock, started, log);
  } catch (err) {
    // Blobs failed or was too slow: the app's own JSON answer, never Netlify's bare 500.
    log(`admin: store ${err instanceof StoreTimeout ? 'timeout' : 'error'}: ${err instanceof Error ? err.message.slice(0, 120) : 'unknown'}`);
    return fail(503, 'store', 'The links could not be read just now. Please try again in a minute.');
  }
}

async function adminWork(req: Request, code: string, adminId: string, deps: AdminDeps, clock: () => number, started: number, log: (m: string) => void): Promise<Response> {
  if (code === '') {
    const url = new URL(req.url);
    const cursor = url.searchParams.get('cursor') || null;
    if (cursor !== null && !CURSOR.test(cursor)) return fail(400, 'bad-cursor', 'That cursor is not one this API gave.');
    const q = (url.searchParams.get('q') ?? '').trim();
    if ([...q].length > MAX_SEARCH_CHARS) return fail(400, 'bad-query', `Search for at most ${MAX_SEARCH_CHARS} characters.`);
    const page = await scan(deps.store, { cursor, query: foldForSearch(q), limit: parseLimit(url.searchParams.get('limit')), clock, started });
    return json(200, page);
  }

  let target: string;
  try {
    target = decodeURIComponent(code);
  } catch {
    target = code;
  }
  if (!isCode(target)) return fail(404, 'not-found', 'No such link.');
  const left = () => started + STORE_UNTIL_MS - clock();
  const getMs = left();
  if (!(await within(deps.store.get(target), getMs))) return fail(404, 'not-found', 'No such link. It may have been deleted already.');
  const deleteMs = left();
  await within(deps.store.delete(target), deleteMs);
  // The admin's account id, never the email; the code is what was removed.
  log(`admin ${adminId} deleted link ${target}`);
  return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
}
