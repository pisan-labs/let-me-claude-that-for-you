/** The browser's client for /api/clips (netlify/functions/clips.mts). */
import type { PublicClip, Tone } from '../shared/clip';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface Created {
  code: string;
  url: string;
  deleteToken: string;
}

export interface CreateInput {
  question: string;
  tone: Tone;
  turnstileToken?: string;
  /** Own-key links carry the answer the browser got from Anthropic. */
  source?: 'byok';
  answer?: string;
  model?: string;
  /** How long Anthropic took, timed in the browser; the function keeps it only if it is sane. */
  answerMs?: number;
}

export interface Api {
  createClip(input: CreateInput): Promise<Created>;
  getClip(code: string): Promise<PublicClip>;
  deleteClip(code: string, deleteToken: string): Promise<void>;
}

async function errorFrom(res: Response): Promise<ApiError> {
  let body: Record<string, unknown> = {};
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    // not JSON: keep the generic message
  }
  const { error, message, ...extra } = body;
  return new ApiError(
    res.status,
    typeof error === 'string' ? error : 'http',
    typeof message === 'string' ? message : `Something went wrong (HTTP ${res.status}).`,
    extra,
  );
}

export function makeApi(fetchFn: typeof fetch = (...a) => fetch(...a), base = ''): Api {
  return {
    async createClip(input) {
      const res = await fetchFn(`${base}/api/clips`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      });
      if (!res.ok) throw await errorFrom(res);
      return (await res.json()) as Created;
    },
    async getClip(code) {
      const res = await fetchFn(`${base}/api/clips/${encodeURIComponent(code)}`);
      if (!res.ok) throw await errorFrom(res);
      return (await res.json()) as PublicClip;
    },
    async deleteClip(code, deleteToken) {
      const res = await fetchFn(`${base}/api/clips/${encodeURIComponent(code)}`, {
        method: 'DELETE',
        headers: { 'x-delete-token': deleteToken },
      });
      if (!res.ok) throw await errorFrom(res);
    },
  };
}
