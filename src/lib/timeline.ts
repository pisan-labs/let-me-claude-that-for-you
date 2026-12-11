/**
 * The replay as data: a list of timed events built from the question and the
 * answer. Pure, so tests check the order and the timing; replay.ts draws it
 * and player.ts schedules it.
 */

export type CaptionKey = 'step1' | 'step2' | 'step3' | 'step4';
export type CursorTarget = 'composer' | 'send' | 'hidden';

export type ReplayEvent =
  | { at: number; type: 'caption'; key: CaptionKey }
  | { at: number; type: 'address'; text: string }
  | { at: number; type: 'cursor'; target: CursorTarget }
  | { at: number; type: 'compose'; text: string }
  | { at: number; type: 'send' }
  | { at: number; type: 'thinking' }
  | { at: number; type: 'answer'; text: string }
  | { at: number; type: 'end' };

export const ADDRESS = 'claude.ai';

export interface TypingOptions {
  maxMs: number;
  minDelay: number;
  maxDelay: number;
}

export const ADDRESS_TYPING: TypingOptions = { maxMs: 700, minDelay: 40, maxDelay: 80 };
export const QUESTION_TYPING: TypingOptions = { maxMs: 3500, minDelay: 25, maxDelay: 80 };
export const ANSWER_STREAMING: TypingOptions = { maxMs: 5500, minDelay: 30, maxDelay: 90 };

export interface Frame {
  at: number;
  text: string;
}

/**
 * Frames that reveal `units` (characters or words) one or a few at a time,
 * from `start`, taking at most `maxMs`. Each frame holds the text so far.
 */
export function typing(units: string[], start: number, o: TypingOptions): { frames: Frame[]; end: number } {
  const n = units.length;
  if (n === 0) return { frames: [], end: start };
  let delay = Math.min(o.maxDelay, Math.max(o.minDelay, o.maxMs / n));
  let per = 1;
  if (n * delay > o.maxMs) {
    delay = o.minDelay;
    per = Math.ceil((n * delay) / o.maxMs);
  }
  const frames: Frame[] = [];
  let at = start;
  for (let i = per; i < n + per; i += per) {
    at += delay;
    frames.push({ at: Math.round(at), text: units.slice(0, Math.min(i, n)).join('') });
  }
  return { frames, end: Math.round(at) };
}

/** Characters as code points, so an emoji is never split. */
export function chars(s: string): string[] {
  return [...s];
}

/** Words with the whitespace after each, so joining them gives back the text. */
export function words(s: string): string[] {
  return s.match(/\S+\s*|\s+/g) ?? [];
}

export function buildTimeline(question: string, answer: string): ReplayEvent[] {
  const ev: ReplayEvent[] = [];
  ev.push({ at: 0, type: 'caption', key: 'step1' });
  ev.push({ at: 0, type: 'cursor', target: 'hidden' });

  const address = typing(chars(ADDRESS), 200, ADDRESS_TYPING);
  for (const f of address.frames) ev.push({ at: f.at, type: 'address', text: f.text });

  const toComposer = address.end + 400;
  ev.push({ at: toComposer, type: 'caption', key: 'step2' });
  ev.push({ at: toComposer, type: 'cursor', target: 'composer' });

  const typed = typing(chars(question), toComposer + 700, QUESTION_TYPING);
  for (const f of typed.frames) ev.push({ at: f.at, type: 'compose', text: f.text });

  const toSend = typed.end + 400;
  ev.push({ at: toSend, type: 'caption', key: 'step3' });
  ev.push({ at: toSend, type: 'cursor', target: 'send' });
  ev.push({ at: toSend + 550, type: 'send' });
  ev.push({ at: toSend + 600, type: 'thinking' });
  ev.push({ at: toSend + 900, type: 'cursor', target: 'hidden' });

  const answerStart = toSend + 1300;
  ev.push({ at: answerStart, type: 'caption', key: 'step4' });
  const streamed = typing(words(answer), answerStart, ANSWER_STREAMING);
  for (const f of streamed.frames) ev.push({ at: f.at, type: 'answer', text: f.text });

  // The end caption names the real answer time (tones.ts, punchline), not this scripted length.
  ev.push({ at: streamed.end + 400, type: 'end' });
  return ev.sort((a, b) => a.at - b.at);
}

/** Frame events that only matter as their latest value. */
const LATEST_ONLY = new Set<ReplayEvent['type']>(['caption', 'address', 'cursor', 'compose', 'answer']);

/**
 * The events still needed to reach the end at once (Skip, reduced motion):
 * every one-off event, and only the last of each frame type.
 */
export function collapse(events: ReplayEvent[]): ReplayEvent[] {
  const lastIndex = new Map<string, number>();
  events.forEach((e, i) => {
    if (LATEST_ONLY.has(e.type)) lastIndex.set(e.type, i);
  });
  return events.filter((e, i) => !LATEST_ONLY.has(e.type) || lastIndex.get(e.type) === i);
}
