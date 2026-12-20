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
 * - the whole block U+E0000 to U+E0FFF: the Unicode tag characters U+E0000
 *   to U+E007F ("ASCII smuggling"), the variation selectors supplement
 *   U+E0100 to U+E01EF ("emoji smuggling", one selector per byte), and the
 *   unassigned code points around them, which Unicode reserves as
 *   default-ignorable so that renderers hide them (RIC.1);
 * - bidirectional controls U+202A to U+202E and U+2066 to U+2069, and the
 *   direction marks U+200E, U+200F and U+061C;
 * - zero-width characters U+200B, U+200C and U+FEFF, and the whole block
 *   U+2060 to U+206F: the word joiner, the invisible operators, the isolates,
 *   the deprecated format characters and the unassigned U+2065;
 * - the soft hyphen U+00AD, the combining grapheme joiner U+034F, the Hangul
 *   fillers U+115F, U+1160, U+3164 and U+FFA0, the Mongolian vowel separator
 *   U+180E, and U+FFF0 to U+FFFB: the interlinear annotation characters and
 *   the unassigned default-ignorables before them (RIC.1);
 * - the Mongolian free variation selectors U+180B to U+180D and U+180F, the
 *   Khmer inherent vowels U+17B4 and U+17B5, the musical symbol format
 *   controls U+1D173 to U+1D17A, and the shorthand format controls U+1BCA0 to
 *   U+1BCA3 (TR-lmct-7). With these, every default-ignorable code point,
 *   assigned or not, is here, but for the two cases below;
 * - C0 and C1 control characters other than tab and newline.
 *
 * Two more are removed only where they do not belong (cleanText): the
 * zero-width joiner U+200D, and the variation selectors U+FE00 to U+FE0F.
 */
const INVISIBLE_RANGES: readonly (readonly [number, number])[] = [
  [0xe0000, 0xe0fff], // tag characters, variation selectors supplement, and the reserved rest
  [0x202a, 0x202e], // bidirectional embedding and override controls
  [0x200e, 0x200f], // left-to-right and right-to-left marks
  [0x061c, 0x061c], // Arabic letter mark
  [0x200b, 0x200d], // zero-width space, non-joiner, joiner (the joiner: see cleanText)
  [0x2060, 0x206f], // word joiner, invisible operators, isolates, deprecated format characters
  [0xfeff, 0xfeff], // zero-width no-break space (byte order mark)
  [0x00ad, 0x00ad], // soft hyphen
  [0x034f, 0x034f], // combining grapheme joiner
  [0x115f, 0x1160], // Hangul choseong and jungseong fillers
  [0x3164, 0x3164], // Hangul filler
  [0x180e, 0x180e], // Mongolian vowel separator
  [0xffa0, 0xffa0], // halfwidth Hangul filler
  [0x180b, 0x180d], // Mongolian free variation selectors one to three
  [0x180f, 0x180f], // Mongolian free variation selector four
  [0x17b4, 0x17b5], // Khmer inherent vowels
  [0x1d173, 0x1d17a], // musical symbol format controls
  [0x1bca0, 0x1bca3], // shorthand format controls
  [0xfff0, 0xfffb], // reserved default-ignorables and interlinear annotation characters
  [0x00, 0x08], // C0 controls before tab
  [0x0b, 0x1f], // C0 controls after newline
  [0x7f, 0x9f], // delete and C1 controls
];

export function isInvisible(codePoint: number): boolean {
  return INVISIBLE_RANGES.some(([lo, hi]) => codePoint >= lo && codePoint <= hi);
}

const ZWJ = 0x200d;
const isSelector = (cp: number) => cp >= 0xfe00 && cp <= 0xfe0f;
/** Text and emoji presentation selectors, VS15 and VS16. */
const isPresentation = (cp: number) => cp === 0xfe0e || cp === 0xfe0f;
const EMOJI = /^\p{Emoji}$/u;
const PICTOGRAPH = /^\p{Extended_Pictographic}$/u;
const MODIFIER = /^\p{Emoji_Modifier}$/u;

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
 * Removes the invisible characters above, wherever they are, and nothing
 * else: no trimming or normalisation, so it can clean one text node of a
 * rendered page (RLM.2-1). The zero-width joiner stays only between an emoji
 * and the next emoji (so a family emoji stays whole). A variation selector
 * stays only when it is VS15 or VS16 right after an emoji (so a heart can ask
 * for its emoji form): U+FE00 to U+FE0D, one after each letter, would carry
 * 4 bits a letter (RLM.2-2); this leaves at most one choice per emoji. RLM.7.
 */
export function stripInvisible(raw: string): Cleaned {
  const chars = [...raw];
  let removed = 0;
  let text = '';
  let last = ''; // the last character kept
  chars.forEach((ch, i) => {
    const cp = ch.codePointAt(0) ?? 0;
    let keep: boolean;
    if (cp === ZWJ) keep = endsEmoji(last) && PICTOGRAPH.test(chars[i + 1] ?? '');
    else if (isSelector(cp)) keep = isPresentation(cp) && EMOJI.test(last);
    else keep = !isInvisible(cp);
    if (keep) {
      text += ch;
      last = ch;
    } else {
      removed += 1;
    }
  });
  return { text, removed };
}

/** stripInvisible on NFC text with LF line ends, trimmed: for what people type and send. */
export function cleanText(raw: string): Cleaned {
  const { text, removed } = stripInvisible(raw.normalize('NFC').replace(/\r\n?/g, '\n'));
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
