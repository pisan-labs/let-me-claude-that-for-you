/**
 * The /api/clips endpoints, as a pure function of the request and its
 * dependencies, so tests run without Netlify:
 *   POST   /api/clips          make the answer once (or store the creator's
 *                               own-key answer) and store the link
 *   GET    /api/clips/<code>   read a link (public)
 *   DELETE /api/clips/<code>   delete it, with the token given at creation
 */
import { ANSWER_MODEL } from '../../../src/shared/answer';
import { isAnswerMs, isCode, isTone, measuredMs, toPublic, type Source, type StoredClip } from '../../../src/shared/clip';
import { checkQuestion, cleanText, MAX_ANSWER_CHARS } from '../../../src/shared/text';
import type { AnswerProvider } from './provider';
import type { ClipStore } from './store';
import type { BotCheck } from './turnstile';

export interface Deps {
  store: ClipStore;
  provider: AnswerProvider | null;
  botCheck: BotCheck | null;
  clientIp?: string | null;
  now: () => Date;
  randomCode: () => string;
  randomToken: () => string;
  sha256Hex: (s: string) => Promise<string>;
  /** Milliseconds, for the time budget and the answer time; Date.now when unset. */
  clockMs?: () => number;
  /** The time a POST may take, from functionBudgetMs(FUNCTION_BUDGET_MS); DEFAULT_FUNCTION_BUDGET_MS when unset. */
  budgetMs?: number;
}

export const MAX_BODY_BYTES = 40_000;
/**
 * The time a POST may take when FUNCTION_BUDGET_MS is not set. Netlify stops
 * a synchronous function at 10 s by default (Netlify docs, Functions,
 * "Synchronous functions"); DEPLOY.md, live check step 6, times the first
 * real call against it. RLM.4.
 */
export const DEFAULT_FUNCTION_BUDGET_MS = 9_000;
/** The budgets FUNCTION_BUDGET_MS may set. 25 s stays under a raised 26 s Netlify limit. */
export const MIN_FUNCTION_BUDGET_MS = 3_000;
export const MAX_FUNCTION_BUDGET_MS = 25_000;
/** Kept back from the paid call for storing the link and answering. */
export const STORE_RESERVE_MS = 1_000;
/** Below this, the paid call is not started: it would time out and still be charged. */
export const MIN_GATEWAY_MS = 2_000;
/** Own-key answers must name the model the browser was told to use. */
export const BYOK_MODELS: readonly string[] = [ANSWER_MODEL];
const CODE_ATTEMPTS = 5;

/**
 * The budget from the site's FUNCTION_BUDGET_MS, read on every request. Unset
 * or empty gives the default. A value that is not a whole number of
 * milliseconds from MIN to MAX_FUNCTION_BUDGET_MS is ignored (the default,
 * not a clamp, with a warning in the function log): a mistyped or too large
 * value must not outrun Netlify's limit.
 */
export function functionBudgetMs(raw: string | undefined, warn: (message: string) => void = () => undefined): number {
  const text = raw?.trim() ?? '';
  if (!text) return DEFAULT_FUNCTION_BUDGET_MS;
  const ms = /^\d{1,6}$/.test(text) ? Number(text) : NaN;
  if (ms >= MIN_FUNCTION_BUDGET_MS && ms <= MAX_FUNCTION_BUDGET_MS) return ms;
  warn(
    `FUNCTION_BUDGET_MS ignored: not a whole number from ${MIN_FUNCTION_BUDGET_MS} to ${MAX_FUNCTION_BUDGET_MS}; using ${DEFAULT_FUNCTION_BUDGET_MS}`,
  );
  return DEFAULT_FUNCTION_BUDGET_MS;
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}

function fail(status: number, error: string, message: string, extra: Record<string, unknown> = {}): Response {
  return json(status, { error, message, ...extra });
}

/** Keeps the answer within the stored limit, cutting at a code point boundary. */
function limitAnswer(text: string): string {
  const chars = [...text];
  return chars.length <= MAX_ANSWER_CHARS ? text : chars.slice(0, MAX_ANSWER_CHARS).join('') + '…';
}

/**
 * The code in /api/clips/<code>, or undefined for the collection.
 *
 * `<code>.html`, `<code>.htm`, `<code>/index.html` and `<code>/index.htm`
 * count as `<code>`: when a response is 403 or 404, `netlify dev` retries
 * those paths for a custom function path, to imitate the CDN's static lookup,
 * and keeps the last answer (netlify-cli 27 dist/utils/proxy.js,
 * alternativePathsFor). Every retry must give the same answer.
 */
export function pathCode(url: string): string | undefined {
  const m = /^\/api\/clips(?:\/([^/]+?)(?:\.html?|\/index\.html?)?)?\/?$/.exec(new URL(url).pathname);
  if (!m?.[1]) return undefined;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}

export async function handle(req: Request, code: string | undefined, deps: Deps): Promise<Response> {
  if (code === undefined || code === '') {
    if (req.method === 'POST') return create(req, deps);
    return fail(405, 'method', 'Use POST to make a link.', {});
  }
  if (!isCode(code)) return fail(404, 'not-found', 'No such link.');
  if (req.method === 'GET') return read(code, deps);
  if (req.method === 'DELETE') return remove(req, code, deps);
  return fail(405, 'method', 'Use GET or DELETE on a link.');
}

async function create(req: Request, deps: Deps): Promise<Response> {
  const clock = deps.clockMs ?? Date.now;
  const started = clock();
  const raw = await req.text();
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) return fail(413, 'too-large', 'That request is too large.');
  let body: {
    question?: unknown;
    tone?: unknown;
    source?: unknown;
    answer?: unknown;
    model?: unknown;
    answerMs?: unknown;
    turnstileToken?: unknown;
  };
  try {
    body = JSON.parse(raw) as typeof body;
  } catch {
    return fail(400, 'bad-json', 'The request was not valid JSON.');
  }
  if (!body || typeof body !== 'object') return fail(400, 'bad-json', 'The request was not valid JSON.');

  const q = checkQuestion(body.question);
  if (!q.ok) return fail(400, q.error, q.message);
  const tone = isTone(body.tone) ? body.tone : 'snarky';
  const source: Source = body.source === 'byok' ? 'byok' : 'hintwise';

  if (source === 'byok') {
    if (typeof body.answer !== 'string' || !cleanText(body.answer).text) {
      return fail(400, 'no-answer', 'An own-key link needs the answer Claude gave.');
    }
    if (typeof body.model !== 'string' || !BYOK_MODELS.includes(body.model)) {
      return fail(400, 'bad-model', 'That model is not one this site asks.');
    }
  } else if (!deps.provider) {
    return fail(503, 'not-configured', 'Free answers are not switched on yet. You can use your own Anthropic key.');
  }

  // 'paused', not 'not-configured': the own key would not help here, since it needs the check too.
  if (!deps.botCheck) return fail(503, 'paused', 'New links are paused: the bot check is not set up.');
  if (!(await deps.botCheck(body.turnstileToken, deps.clientIp))) {
    return fail(403, 'bot-check', 'Please complete the check that you are not a robot, then try again.');
  }

  // The store is read before the paid call, so a store failure costs nothing.
  let newCode = '';
  for (let i = 0; i < CODE_ATTEMPTS && !newCode; i++) {
    const candidate = deps.randomCode();
    if (!(await deps.store.get(candidate))) newCode = candidate;
  }
  if (!newCode) return fail(500, 'code', 'Could not make a link code. Please try again.');

  let text: string;
  let model: string;
  let truncated = false;
  let answerMs: number | undefined;
  if (source === 'byok') {
    text = body.answer as string;
    model = body.model as string;
    // Measured in the creator's browser: kept only when it is a sane whole number, else the link has no time.
    answerMs = isAnswerMs(body.answerMs) ? body.answerMs : undefined;
  } else {
    const budgetMs = deps.budgetMs ?? DEFAULT_FUNCTION_BUDGET_MS;
    const timeoutMs = budgetMs - STORE_RESERVE_MS - (clock() - started);
    if (timeoutMs < MIN_GATEWAY_MS) {
      return fail(503, 'busy', 'The site is slow right now, so Claude was not asked. Please try again in a minute.');
    }
    const askedAt = clock();
    const result = await deps.provider!.answer(q.question, { timeoutMs });
    answerMs = measuredMs(askedAt, clock());
    switch (result.kind) {
      case 'cap':
        return fail(429, 'cap', 'The free answers are used up for now.', { scope: result.scope, resetsAt: result.resetsAt });
      case 'off':
        return fail(503, 'not-configured', 'Free answers are switched off right now. You can still make a link with your own Anthropic key.');
      case 'refused':
        return fail(422, 'refused', 'Claude declined to answer this one, so no link was made.');
      case 'error':
        return fail(502, 'upstream', 'Claude could not be reached. Please try again in a minute.');
      case 'ok':
        break;
    }
    text = result.text;
    model = result.model;
    truncated = result.truncated;
  }
  const answer = limitAnswer(cleanText(text).text + (truncated ? ' …' : ''));
  if (!answer) return fail(502, 'empty-answer', 'Claude sent an empty answer. Please try again.');

  const deleteToken = deps.randomToken();
  const clip: StoredClip = {
    v: 1,
    code: newCode,
    question: q.question,
    answer,
    tone,
    source,
    model,
    createdAt: deps.now().toISOString(),
    ...(answerMs === undefined ? {} : { answerMs }),
    deleteHash: await deps.sha256Hex(deleteToken),
  };
  await deps.store.put(newCode, clip);
  return json(201, { code: newCode, url: `/c/${newCode}`, deleteToken });
}

async function read(code: string, deps: Deps): Promise<Response> {
  const clip = await deps.store.get(code);
  if (!clip) return fail(404, 'not-found', 'No such link. It may have been deleted.');
  // no-store: views are one Blobs read, and a deleted link must stop working at once (RLM.6).
  return json(200, toPublic(clip));
}

async function remove(req: Request, code: string, deps: Deps): Promise<Response> {
  const token = req.headers.get('x-delete-token') ?? '';
  const clip = await deps.store.get(code);
  if (!clip) return fail(404, 'not-found', 'No such link.');
  if (!token || (await deps.sha256Hex(token)) !== clip.deleteHash) {
    return fail(403, 'forbidden', 'Only the browser that made this link can delete it.');
  }
  await deps.store.delete(code);
  return new Response(null, { status: 204 });
}
