/**
 * Clean-up and limits for text that travels between people: a link's creator
 * writes the question, and it lands in the recipient's Claude (PLAN.md,
 * section 8). Runs in the browser and again in the function.
 */

export const MAX_QUESTION_CHARS = 500;
export const MAX_ANSWER_CHARS = 8000;

/**
 * Characters a person cannot see but a model can read:
 * - Unicode tag characters U+E0000 to U+E007F ("ASCII smuggling");
 * - bidirectional controls U+202A to U+202E and U+2066 to U+2069;
 * - zero-width characters U+200B to U+200D, U+2060 and U+FEFF;
 * - C0 and C1 control characters other than tab and newline.
 */
const INVISIBLE_RANGES: readonly (readonly [number, number])[] = [
  [0xe0000, 0xe007f], // Unicode tag characters
  [0x202a, 0x202e], // bidirectional embedding and override controls
  [0x2066, 0x2069], // bidirectional isolate controls
  [0x200b, 0x200d], // zero-width space, non-joiner, joiner
  [0x2060, 0x2060], // word joiner
  [0xfeff, 0xfeff], // zero-width no-break space (byte order mark)
  [0x00, 0x08], // C0 controls before tab
  [0x0b, 0x1f], // C0 controls after newline
  [0x7f, 0x9f], // delete and C1 controls
];

export function isInvisible(codePoint: number): boolean {
  return INVISIBLE_RANGES.some(([lo, hi]) => codePoint >= lo && codePoint <= hi);
}

export interface Cleaned {
  text: string;
  /** How many invisible characters were removed. */
  removed: number;
}

export function cleanText(raw: string): Cleaned {
  const normalised = raw.normalize('NFC').replace(/\r\n?/g, '\n');
  let removed = 0;
  let text = '';
  for (const ch of normalised) {
    if (isInvisible(ch.codePointAt(0) ?? 0)) removed += 1;
    else text += ch;
  }
  return { text: text.trim(), removed };
}

/** Length in code points, so an emoji counts as one character. */
export function charCount(s: string): number {
  return [...s].length;
}

export type QuestionCheck =
  | { ok: true; question: string; removed: number }
  | { ok: false; error: 'empty' | 'too-long'; message: string };

export function checkQuestion(raw: unknown): QuestionCheck {
  if (typeof raw !== 'string') return { ok: false, error: 'empty', message: 'Type the question first.' };
  const { text, removed } = cleanText(raw);
  if (!text) return { ok: false, error: 'empty', message: 'Type the question first.' };
  if (charCount(text) > MAX_QUESTION_CHARS) {
    return { ok: false, error: 'too-long', message: `Keep the question under ${MAX_QUESTION_CHARS} characters.` };
  }
  return { ok: true, question: text, removed };
}
