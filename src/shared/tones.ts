/** The words around the replay. Tones change these, never the answer. */
import type { Tone } from './clip';

export interface Captions {
  label: string;
  hint: string;
  step1: string;
  step2: string;
  step3: string;
  step4: string;
  /** The punchline, given the replay's length in whole seconds. */
  end: (seconds: number) => string;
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
    end: (s) => `That took ${s} seconds.`,
    after: 'Next time, you can skip the middle person.',
  },
  kind: {
    label: 'Kind',
    hint: 'A friendly shortcut, no eye-roll.',
    step1: "Here's a shortcut for next time. First, open Claude.",
    step2: 'Then type your question, just as you asked it.',
    step3: 'Press Enter.',
    step4: 'And here is the answer.',
    end: (s) => `Claude answered this one in ${s} seconds.`,
    after: 'Happy to help any time, and now you have a faster way too.',
  },
  teach: {
    label: 'Teach',
    hint: 'Shows how, with tips on asking well.',
    step1: 'Asking Claude takes three steps. One: open Claude.',
    step2: 'Two: type the question.',
    step3: 'Three: press Enter.',
    step4: 'The answer arrives in seconds.',
    end: (s) => `${s} seconds, start to finish.`,
    after: 'Tip: the more context you give, the better the answer.',
  },
};

export function secondsLabel(ms: number): number {
  return Math.max(1, Math.round(ms / 1000));
}
