/**
 * Clean-up and limits for text that travels between people: a link's creator
 * writes the question, and it lands in the recipient's Claude (PLAN.md,
 * section 8). Runs in the browser and again in the function.
 */

export const MAX_QUESTION_CHARS = 500;
export const MAX_ANSWER_CHARS = 8000;

/**
 * Characters a person cannot see but a model can read, removed wherever they
 * are:
 * - Unicode tag characters U+E0000 to U+E007F ("ASCII smuggling");
 * - the variation selectors supplement U+E0100 to U+E01EF ("emoji
 *   smuggling", one selector per byte);
 * - bidirectional controls U+202A to U+202E and U+2066 to U+2069, and the
 *   direction marks U+200E, U+200F and U+061C;
 * - zero-width characters U+200B, U+200C, U+2060 and U+FEFF, and the
 *   invisible operators U+2061 to U+2064;
 * - the soft hyphen U+00AD, the combining grapheme joiner U+034F, the Hangul
 *   fillers U+115F, U+1160 and U+3164, the Mongolian vowel separator U+180E,
 *   and the interlinear annotation characters U+FFF9 to U+FFFB;
 * - C0 and C1 control characters other than tab and newline.
 *
 * Two more are removed only where they do not belong (cleanText): the
 * zero-width joiner U+200D, and the variation selectors U+FE00 to U+FE0F.
 */
const INVISIBLE_RANGES: readonly (readonly [number, number])[] = [
  [0xe0000, 0xe007f], // Unicode tag characters
  [0xe0100, 0xe01ef], // variation selectors supplement
  [0x202a, 0x202e], // bidirectional embedding and override controls
  [0x2066, 0x2069], // bidirectional isolate controls
  [0x200e, 0x200f], // left-to-right and right-to-left marks
  [0x061c, 0x061c], // Arabic letter mark
  [0x200b, 0x200d], // zero-width space, non-joiner, joiner (the joiner: see cleanText)
  [0x2060, 0x2064], // word joiner and invisible operators
  [0xfeff, 0xfeff], // zero-width no-break space (byte order mark)
  [0x00ad, 0x00ad], // soft hyphen
  [0x034f, 0x034f], // combining grapheme joiner
  [0x115f, 0x1160], // Hangul choseong and jungseong fillers
  [0x3164, 0x3164], // Hangul filler
  [0x180e, 0x180e], // Mongolian vowel separator
  [0xfff9, 0xfffb], // interlinear annotation anchor, separator, terminator
  [0x00, 0x08], // C0 controls before tab
  [0x0b, 0x1f], // C0 controls after newline
  [0x7f, 0x9f], // delete and C1 controls
];

export function isInvisible(codePoint: number): boolean {
  return INVISIBLE_RANGES.some(([lo, hi]) => codePoint >= lo && codePoint <= hi);
}

const ZWJ = 0x200d;
const isSelector = (cp: number) => cp >= 0xfe00 && cp <= 0xfe0f;
const PICTOGRAPH = /^\p{Extended_Pictographic}$/u;
const MODIFIER = /^\p{Emoji_Modifier}$/u;
const SPACE = /^\s$/u;

/** A character an emoji ZWJ sequence joins after: an emoji, a skin tone, or VS16. */
function endsEmoji(ch: string): boolean {
  return PICTOGRAPH.test(ch) || MODIFIER.test(ch) || ch === '\ufe0f';
}

export interface Cleaned {
  text: string;
  /** How many invisible characters were removed. */
  removed: number;
}

/**
 * Removes the invisible characters above. The zero-width joiner stays only
 * between an emoji and the next emoji (so a family emoji stays whole), and a
 * variation selector stays only as the one selector right after a visible
 * character (so a run of them cannot carry bytes). RLM.7.
 */
export function cleanText(raw: string): Cleaned {
  const chars = [...raw.normalize('NFC').replace(/\r\n?/g, '\n')];
  let removed = 0;
  let text = '';
  let last = ''; // the last character kept
  chars.forEach((ch, i) => {
    const cp = ch.codePointAt(0) ?? 0;
    let keep: boolean;
    if (cp === ZWJ) keep = endsEmoji(last) && PICTOGRAPH.test(chars[i + 1] ?? '');
    else if (isSelector(cp)) keep = last !== '' && !isSelector(last.codePointAt(0) ?? 0) && !SPACE.test(last);
    else keep = !isInvisible(cp);
    if (keep) {
      text += ch;
      last = ch;
    } else {
      removed += 1;
    }
  });
  return { text: text.trim(), removed };
}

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
