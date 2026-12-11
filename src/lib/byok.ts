/**
 * The creator's own Anthropic key: the browser asks Claude directly, and the
 * key goes only to api.anthropic.com (HintWise platform.md, section 3, "Bring
 * your own key"). The SDK loads only when someone uses this.
 */
import { ANSWER_MODEL, answerRequest, answerText, type AnswerRequest } from '../shared/answer';
import { measuredMs } from '../shared/clip';

/**
 * The HintWise template's storage key name. Each *.hintwise.org app is its
 * own origin, so this browser storage is not shared with any other app: a
 * key saved here is offered only here (RLM.9).
 */
export const KEY_STORAGE = 'hintwise.anthropicKey';

export type ByokReason = 'key' | 'limit' | 'refused' | 'empty' | 'network' | 'other';

export class ByokError extends Error {
  constructor(
    public readonly reason: ByokReason,
    message: string,
  ) {
    super(message);
    this.name = 'ByokError';
  }
}

export interface MessagesClient {
  messages: { create(body: AnswerRequest): Promise<unknown> };
}

export type ClientFactory = (apiKey: string) => Promise<MessagesClient>;

export const sdkClient: ClientFactory = async (apiKey) => {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  // 60 s, not the SDK's 10-minute default: a person is waiting on the page.
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 60_000 });
};

/** A loose shape check, to catch a pasted wrong thing before a request. */
export function looksLikeKey(key: string): boolean {
  return /^sk-ant-[A-Za-z0-9_-]{20,}$/.test(key.trim());
}

/** Turns an SDK error into a message for the person, by HTTP status. */
export function byokError(err: unknown): ByokError {
  const e = (err ?? {}) as { status?: unknown; error?: { error?: { message?: unknown } } };
  const status = typeof e.status === 'number' ? e.status : undefined;
  if (status === undefined) return new ByokError('network', 'Could not reach Anthropic from this browser. Check your connection.');
  if (status === 401 || status === 403) return new ByokError('key', 'Anthropic refused that key. Check it and try again.');
  if (status === 429) return new ByokError('limit', 'Your Anthropic account hit its rate limit. Try again in a minute.');
  if (status === 400) {
    const detail = e.error?.error?.message;
    const said = typeof detail === 'string' ? ` Anthropic said: ${detail.slice(0, 200)}` : '';
    return new ByokError('other', `Anthropic could not answer with this key.${said}`);
  }
  return new ByokError('other', 'Anthropic is busy right now. Try again in a minute.');
}

export interface OwnKeyAnswer {
  answer: string;
  model: string;
  /** How long Anthropic took to answer, timed in this browser (the request only, not loading the SDK). */
  answerMs?: number;
}

export async function askWithKey(
  apiKey: string,
  question: string,
  factory: ClientFactory = sdkClient,
  nowMs: () => number = () => performance.now(),
): Promise<OwnKeyAnswer> {
  const client = await factory(apiKey.trim());
  let message: unknown;
  const askedAt = nowMs();
  try {
    message = await client.messages.create(answerRequest(question));
  } catch (err) {
    throw byokError(err);
  }
  const answerMs = measuredMs(askedAt, nowMs());
  const t = answerText(message);
  if (t.refused) throw new ByokError('refused', 'Claude declined to answer this one, so no link was made.');
  if (!t.text) throw new ByokError('empty', 'Claude sent an empty answer. Please try again.');
  return { answer: t.truncated ? `${t.text} …` : t.text, model: ANSWER_MODEL, ...(answerMs === undefined ? {} : { answerMs }) };
}
