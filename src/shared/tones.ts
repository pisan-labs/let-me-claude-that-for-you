/** The words around the replay. Tones change these, never the answer. */
import type { Tone } from './clip';

export interface Captions {
  label: string;
  hint: string;
  step1: string;
  step2: string;
  step3: string;
  step4: string;
  /** The punchline, given how long Claude took to answer, in words ("2 seconds", "under a second"). */
  end: (time: string) => string;
  /** The punchline for links made before the answer time was recorded: no number. */
  endUntimed: string;
  after: string;
}

export const CAPTIONS: Record<Tone, Captions> = {
  snarky: {
    label: 'Snarky',
    hint: 'The classic. A little smug.',
    step1: 'Step 1: open Claude.',
    step2: 'Step 2: type the question.',
    step3: 'Step 3: press Enter.',
    step4: 'Step 4: read the answer.',
    end: (t) => `That took ${t}.`,
    endUntimed: "That's all it took.",
    after: 'Next time, you can skip the middle person.',
  },
  kind: {
    label: 'Kind',
    hint: 'A friendly shortcut, no eye-roll.',
    step1: "Here's a shortcut for next time. First, open Claude.",
    step2: 'Then type your question, just as you asked it.',
    step3: 'Press Enter.',
    step4: 'And here is the answer.',
    end: (t) => `Claude answered this one in ${t}.`,
    endUntimed: "That's all there is to it.",
    after: 'Happy to help any time, and now you have a faster way too.',
  },
  teach: {
    label: 'Teach',
    hint: 'Shows how, with tips on asking well.',
    step1: 'Asking Claude takes three steps. One: open Claude.',
    step2: 'Two: type the question.',
    step3: 'Three: press Enter.',
    step4: 'The answer arrives in seconds.',
    end: (t) => `${t[0].toUpperCase()}${t.slice(1)}, start to finish.`,
    endUntimed: "That's it, start to finish.",
    after: 'Tip: the more context you give, the better the answer.',
  },
};

/** An answer time in words: "under a second", "1 second", "2 seconds" (whole seconds, rounded). */
export function timeWords(ms: number): string {
  if (ms < 1000) return 'under a second';
  const s = Math.round(ms / 1000);
  return s === 1 ? '1 second' : `${s} seconds`;
}

/**
 * The end caption: the real time Claude took when the link has one, else
 * wording with no number. Never the replay's own length, which is scripted.
 */
export function punchline(c: Captions, answerMs: number | undefined): string {
  return answerMs === undefined ? c.endUntimed : c.end(timeWords(answerMs));
}
