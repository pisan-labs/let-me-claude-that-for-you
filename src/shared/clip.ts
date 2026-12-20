/** A link's stored replay: the question, the answer, and how it was made. */
import { cleanText } from './text';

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
}

/** What the store keeps: the public part plus the delete token's sha256. */
export interface StoredClip extends PublicClip {
  v: 1;
  deleteHash: string;
}

/**
 * The question is cleaned again on every read, so a link stored under an
 * older, looser clean-up sends nothing hidden to "Continue in Claude" (RIC.2).
 */
export function toPublic(c: StoredClip): PublicClip {
  return {
    code: c.code,
    question: cleanText(c.question).text,
    answer: c.answer,
    tone: c.tone,
    source: c.source,
    model: c.model,
    createdAt: c.createdAt,
  };
}

/** Codes: 8 characters from this alphabet. */
export const CODE_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
export const CODE_LENGTH = 8;
const CODE_RE = new RegExp(`^[0-9A-Za-z]{${CODE_LENGTH}}$`);

export function isCode(x: unknown): x is string {
  return typeof x === 'string' && CODE_RE.test(x);
}
