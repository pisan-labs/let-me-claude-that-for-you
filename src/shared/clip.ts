/** A link's stored replay: the question, the answer, and how it was made. */

export const TONES = ['snarky', 'kind', 'teach'] as const;
export type Tone = (typeof TONES)[number];

export function isTone(x: unknown): x is Tone {
  return typeof x === 'string' && (TONES as readonly string[]).includes(x);
}

/** hintwise: made by the function through the owner's allowance. byok: made in the creator's browser with their own key. */
export type Source = 'hintwise' | 'byok';

/** What anyone with the link may read. */
export interface PublicClip {
  code: string;
  question: string;
  answer: string;
  tone: Tone;
  source: Source;
  model: string;
  createdAt: string;
  /**
   * How long Claude took to answer, in milliseconds, measured when the link
   * was made: around the gateway call for free answers, in the creator's
   * browser for own-key answers. Links made before 11 Dec 2026 have none.
   */
  answerMs?: number;
}

/**
 * The longest answer time a link may carry. An own-key call may take two SDK
 * attempts of 60 s each (src/lib/byok.ts); anything longer is not a real
 * figure, so it is dropped rather than shown.
 */
export const MAX_ANSWER_MS = 180_000;

/** A whole number of milliseconds from 0 to MAX_ANSWER_MS. */
export function isAnswerMs(x: unknown): x is number {
  return typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= MAX_ANSWER_MS;
}

/** The time between two clock readings, as an answer time, or undefined when it is not a sane one. */
export function measuredMs(startMs: number, endMs: number): number | undefined {
  const ms = Math.round(endMs - startMs);
  return isAnswerMs(ms) ? ms : undefined;
}

/** What the store keeps: the public part plus the delete token's sha256. */
export interface StoredClip extends PublicClip {
  v: 1;
  deleteHash: string;
}

export function toPublic(c: StoredClip): PublicClip {
  return {
    code: c.code,
    question: c.question,
    answer: c.answer,
    tone: c.tone,
    source: c.source,
    model: c.model,
    createdAt: c.createdAt,
    // Checked on the way out as well: a stored value that is not a sane time is left out.
    ...(isAnswerMs(c.answerMs) ? { answerMs: c.answerMs } : {}),
  };
}

/** Codes: 8 characters from this alphabet. */
export const CODE_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
export const CODE_LENGTH = 8;
const CODE_RE = new RegExp(`^[0-9A-Za-z]{${CODE_LENGTH}}$`);

export function isCode(x: unknown): x is string {
  return typeof x === 'string' && CODE_RE.test(x);
}
