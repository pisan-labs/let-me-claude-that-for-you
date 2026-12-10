/**
 * The /api/clips endpoints, as a pure function of the request and its
 * dependencies, so tests run without Netlify:
 *   POST   /api/clips          make the answer once (or store the creator's
 *                               own-key answer) and store the link
 *   GET    /api/clips/<code>   read a link (public)
 *   DELETE /api/clips/<code>   delete it, with the token given at creation
 */
import { ANSWER_MODEL } from '../../../src/shared/answer';
import { isCode, isTone, toPublic, type Source, type StoredClip } from '../../../src/shared/clip';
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
}

export const MAX_BODY_BYTES = 40_000;
/** Own-key answers must name the model the browser was told to use. */
export const BYOK_MODELS: readonly string[] = [ANSWER_MODEL];
const CODE_ATTEMPTS = 5;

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
  const raw = await req.text();
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) return fail(413, 'too-large', 'That request is too large.');
  let body: { question?: unknown; tone?: unknown; source?: unknown; answer?: unknown; model?: unknown; turnstileToken?: unknown };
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

  if (!deps.botCheck) return fail(503, 'not-configured', 'New links are paused: the bot check is not set up.');
  if (!(await deps.botCheck(body.turnstileToken, deps.clientIp))) {
    return fail(403, 'bot-check', 'Please complete the check that you are not a robot, then try again.');
  }

  let text: string;
  let model: string;
  let truncated = false;
  if (source === 'byok') {
    text = body.answer as string;
    model = body.model as string;
  } else {
    const result = await deps.provider!.answer(q.question);
    switch (result.kind) {
      case 'cap':
        return fail(429, 'cap', 'The free answers are used up for now.', { scope: result.scope, resetsAt: result.resetsAt });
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

  let newCode = '';
  for (let i = 0; i < CODE_ATTEMPTS && !newCode; i++) {
    const candidate = deps.randomCode();
    if (!(await deps.store.get(candidate))) newCode = candidate;
  }
  if (!newCode) return fail(500, 'code', 'Could not make a link code. Please try again.');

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
    deleteHash: await deps.sha256Hex(deleteToken),
  };
  await deps.store.put(newCode, clip);
  return json(201, { code: newCode, url: `/c/${newCode}`, deleteToken });
}

async function read(code: string, deps: Deps): Promise<Response> {
  const clip = await deps.store.get(code);
  if (!clip) return fail(404, 'not-found', 'No such link. It may have been deleted.');
  return json(200, toPublic(clip), { 'cache-control': 'public, max-age=60' });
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
