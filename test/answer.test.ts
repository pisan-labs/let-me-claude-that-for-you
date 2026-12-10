import { describe, expect, it } from 'vitest';
import { ANSWER_MAX_TOKENS, ANSWER_MODEL, answerRequest, answerText, SYSTEM_PROMPT } from '../src/shared/answer';

describe('answerRequest', () => {
  it('asks Haiku once, thinking off, effort low, within max_tokens', () => {
    expect(answerRequest('Why is the sky blue?')).toEqual({
      model: 'claude-haiku-5-5',
      max_tokens: ANSWER_MAX_TOKENS,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: 'Why is the sky blue?' }],
      thinking: { type: 'disabled' },
      output_config: { effort: 'low' },
    });
    expect(ANSWER_MODEL).toBe('claude-haiku-5-5');
    expect(ANSWER_MAX_TOKENS).toBeLessThanOrEqual(1024);
  });
});

describe('answerText', () => {
  it('joins text blocks and skips thinking and other blocks', () => {
    const msg = {
      content: [
        { type: 'thinking', thinking: '' },
        { type: 'text', text: 'Rayleigh ' },
        { type: 'text', text: 'scattering.' },
        { type: 'tool_use', id: 'x' },
      ],
      stop_reason: 'end_turn',
    };
    expect(answerText(msg)).toEqual({ text: 'Rayleigh scattering.', truncated: false, refused: false });
  });

  it('flags max_tokens and refusal', () => {
    expect(answerText({ content: [{ type: 'text', text: 'Part' }], stop_reason: 'max_tokens' }).truncated).toBe(true);
    expect(answerText({ content: [], stop_reason: 'refusal' }).refused).toBe(true);
  });

  it('copes with junk', () => {
    expect(answerText(null)).toEqual({ text: '', truncated: false, refused: false });
    expect(answerText({ content: 'nope' }).text).toBe('');
  });
});
