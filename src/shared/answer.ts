/**
 * The one model call a link makes, shared by the function (HintWise
 * allowance, through the gateway) and the browser (the creator's own key), so
 * both ask the same way.
 */

export const ANSWER_MODEL = 'claude-haiku-5-5';
/** Asked for; the gateway also clamps to the app's own max_tokens. */
export const ANSWER_MAX_TOKENS = 800;

export const SYSTEM_PROMPT = [
  'You answer questions that the person could have asked you directly.',
  'Answer helpfully and accurately in at most about 200 words.',
  'Start with the answer itself: no preamble, and no remarks about the question being easy or about how it was asked.',
  'Use Markdown only where it helps: a short list, or code in a fenced block.',
  'If the question is ambiguous, answer the most likely reading and state that assumption in one short sentence.',
].join(' ');

export interface AnswerRequest {
  model: string;
  max_tokens: number;
  system: string;
  messages: { role: 'user'; content: string }[];
  thinking: { type: 'disabled' };
  output_config: { effort: 'low' };
}

export function answerRequest(question: string): AnswerRequest {
  return {
    model: ANSWER_MODEL,
    max_tokens: ANSWER_MAX_TOKENS,
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: question }],
    // Thinking off and effort low: a short factual answer needs neither, and
    // both cost output tokens. Haiku accepts "disabled" at effort high or below.
    thinking: { type: 'disabled' },
    output_config: { effort: 'low' },
  };
}

export interface AnswerText {
  text: string;
  truncated: boolean;
  refused: boolean;
}

/** Reads a Messages API response by block type, never content[0]. */
export function answerText(message: unknown): AnswerText {
  const m = (message ?? {}) as { content?: unknown; stop_reason?: unknown };
  const blocks = Array.isArray(m.content) ? m.content : [];
  const text = blocks
    .filter((b): b is { type: 'text'; text: string } => !!b && b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text)
    .join('')
    .trim();
  return {
    text,
    truncated: m.stop_reason === 'max_tokens',
    refused: m.stop_reason === 'refusal',
  };
}
