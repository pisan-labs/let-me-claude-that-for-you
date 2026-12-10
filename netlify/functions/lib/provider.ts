/**
 * Who makes the answer for links on the HintWise allowance.
 * - fake: a canned answer, no model call (local work and tests);
 * - gateway: the HintWise LLM gateway with the app key (gateway.ts).
 * An unset or unknown LLM_PROVIDER, or gateway without a usable
 * HINTWISE_APP_KEY, gives no provider, and the function answers 503: a
 * deployed site never falls back to the fake.
 */
import { gatewayProvider, MIN_APP_KEY_CHARS } from './gateway';

export type AnswerResult =
  | { kind: 'ok'; text: string; model: string; truncated: boolean }
  | { kind: 'cap'; scope: string; resetsAt: string }
  | { kind: 'refused' }
  /** The gateway refuses this app: switched off, or not set up for visitors yet. */
  | { kind: 'off' }
  | { kind: 'error'; message: string };

export interface AnswerOptions {
  /** How long the call may take: what is left of the function's budget (handler.ts). */
  timeoutMs?: number;
}

export interface AnswerProvider {
  answer(question: string, options?: AnswerOptions): Promise<AnswerResult>;
}

export const FAKE_MODEL = 'fake';

export const fakeProvider: AnswerProvider = {
  async answer(question) {
    const text = [
      '**This is a sample answer.** No model was called: the site is running with the fake provider.',
      '',
      `You asked: *${question.replace(/[*_`]/g, '')}*`,
      '',
      'A real answer would arrive here, for example:',
      '',
      '1. A direct answer in the first sentence.',
      '2. A short list when steps help.',
      '',
      '```',
      'code, when the question is about code',
      '```',
    ].join('\n');
    return { kind: 'ok', text, model: FAKE_MODEL, truncated: false };
  },
};

export function providerFromEnv(env: Record<string, string | undefined>): AnswerProvider | null {
  switch (env.LLM_PROVIDER) {
    case 'fake':
      return fakeProvider;
    case 'gateway': {
      const appKey = env.HINTWISE_APP_KEY?.trim() ?? '';
      return appKey.length >= MIN_APP_KEY_CHARS ? gatewayProvider({ appKey }) : null;
    }
    default:
      return null;
  }
}
