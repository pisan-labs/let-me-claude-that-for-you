// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { askWithKey, byokError, ByokError, looksLikeKey, sdkClient, type MessagesClient } from '../src/lib/byok';
import { track } from '../src/lib/track';
import { mountTurnstile, TURNSTILE_SCRIPT } from '../src/lib/turnstile';
import { FOLLOW_UP_TIP, tipsFor } from '../src/shared/tips';

const KEY = 'sk-ant-api03-' + 'a'.repeat(30);

function client(result: unknown): MessagesClient & { create: ReturnType<typeof vi.fn> } {
  const create = vi.fn(async () => {
    if (result instanceof Error || (result as { status?: number })?.status) throw result;
    return result;
  });
  return { messages: { create }, create };
}

describe('own key', () => {
  it('checks the key shape', () => {
    expect(looksLikeKey(KEY)).toBe(true);
    expect(looksLikeKey(`  ${KEY}  `)).toBe(true);
    expect(looksLikeKey('sk-proj-abc')).toBe(false);
    expect(looksLikeKey('')).toBe(false);
  });

  it('asks with the shared request and reads the answer by block type', async () => {
    const c = client({ content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: 'Yes.' }], stop_reason: 'end_turn' });
    const factory = vi.fn(async () => c);
    const ms = [1_000.4, 2_870.9]; // two clock readings: before and after the request
    expect(await askWithKey(` ${KEY} `, 'Is water wet?', factory, () => ms.shift()!)).toEqual({
      answer: 'Yes.',
      model: 'claude-haiku-5-5',
      answerMs: 1_871,
    });
    expect(factory).toHaveBeenCalledWith(KEY);
    expect(c.create.mock.calls[0][0]).toMatchObject({
      model: 'claude-haiku-5-5',
      thinking: { type: 'disabled' },
      messages: [{ role: 'user', content: 'Is water wet?' }],
    });
  });

  it('times the request with the real clock by default, and leaves out a time that is not sane', async () => {
    const ok = { content: [{ type: 'text', text: 'Yes.' }], stop_reason: 'end_turn' };
    const real = await askWithKey(KEY, 'q', async () => client(ok));
    expect(Number.isInteger(real.answerMs)).toBe(true);
    expect(real.answerMs).toBeGreaterThanOrEqual(0);
    const ms = [5_000, 4_000]; // a clock that went backwards
    expect(await askWithKey(KEY, 'q', async () => client(ok), () => ms.shift()!)).not.toHaveProperty('answerMs');
  });

  it('marks a truncated answer and refuses refusals and empty answers', async () => {
    const t = client({ content: [{ type: 'text', text: 'Part' }], stop_reason: 'max_tokens' });
    expect((await askWithKey(KEY, 'q', async () => t)).answer).toBe('Part …');
    await expect(askWithKey(KEY, 'q', async () => client({ content: [], stop_reason: 'refusal' }))).rejects.toMatchObject({ reason: 'refused' });
    await expect(askWithKey(KEY, 'q', async () => client({ content: [], stop_reason: 'end_turn' }))).rejects.toMatchObject({ reason: 'empty' });
  });

  it('maps API errors by status', async () => {
    await expect(askWithKey(KEY, 'q', async () => client({ status: 401 }))).rejects.toMatchObject({ reason: 'key' });
    expect(byokError({ status: 403 }).reason).toBe('key');
    expect(byokError({ status: 429 }).reason).toBe('limit');
    expect(byokError(new TypeError('Failed to fetch')).reason).toBe('network');
    expect(byokError(null).reason).toBe('network');
    expect(byokError({ status: 529 }).message).toMatch(/busy/);
    const credit = byokError({ status: 400, error: { error: { message: 'Your credit balance is too low.' } } });
    expect(credit.message).toBe('Anthropic could not answer with this key. Anthropic said: Your credit balance is too low.');
    expect(byokError({ status: 400 }).message).toBe('Anthropic could not answer with this key.');
    expect(byokError({ status: 400 })).toBeInstanceOf(ByokError);
  });

  it('builds a browser SDK client without sending anything', async () => {
    const c = await sdkClient(KEY);
    expect(typeof c.messages.create).toBe('function');
  });
});

describe('turnstile widget', () => {
  afterEach(() => {
    delete window.turnstile;
    delete window.lmctTurnstileReady;
    document.head.querySelectorAll('script').forEach((s) => s.remove());
  });

  it('loads the script once, renders when it is ready, and tracks the token', () => {
    const el = document.createElement('div');
    const w = mountTurnstile(el, 'site-key');
    mountTurnstile(document.createElement('div'), 'site-key');
    expect(document.head.querySelectorAll(`script[src="${TURNSTILE_SCRIPT}"]`)).toHaveLength(1);
    expect(w.token()).toBeUndefined();

    let n = 0;
    const api = {
      render: vi.fn((_el: HTMLElement, _o: Record<string, unknown>) => `w${++n}`),
      reset: vi.fn(),
    };
    window.turnstile = api;
    window.lmctTurnstileReady!();
    // Both widgets mounted before the script loaded are rendered.
    expect(api.render).toHaveBeenCalledTimes(2);
    expect(api.render.mock.calls[0][0]).toBe(el);
    const options = api.render.mock.calls[0][1] as Record<string, (t?: string) => void>;
    expect(options).toMatchObject({ sitekey: 'site-key', theme: 'auto' });
    options.callback('tok');
    expect(w.token()).toBe('tok');
    options['expired-callback']();
    expect(w.token()).toBeUndefined();
    options.callback('tok2');
    options['error-callback']();
    expect(w.token()).toBeUndefined();
    options.callback('tok3');
    w.reset();
    expect(w.token()).toBeUndefined();
    expect(api.reset).toHaveBeenCalledWith('w1');
  });

  it('renders at once when the script is already there, only once', () => {
    const api = { render: vi.fn(() => 'w2'), reset: vi.fn() };
    window.turnstile = api;
    const el = document.createElement('div');
    const w = mountTurnstile(el, 'k');
    expect(api.render).toHaveBeenCalledTimes(1);
    w.reset();
    expect(api.reset).toHaveBeenCalledWith('w2');
  });

  it('reset before the widget exists does nothing', () => {
    const w = mountTurnstile(document.createElement('div'), 'k');
    expect(() => w.reset()).not.toThrow();
  });
});

describe('tips', () => {
  it('asks for the error and context on a short code question', () => {
    const tips = tipsFor('python error');
    expect(tips[0]).toMatch(/exact error/);
    expect(tips[1]).toMatch(/Add context/);
    expect(tips).toHaveLength(3);
  });

  it('asks for a question, and always ends with the follow-up tip when there is room', () => {
    expect(tipsFor('the best way to store passwords in a database for a small web app')).toEqual([
      'Say what you want back: steps, an example, or a two-line summary.',
      'Phrase it as a question or a clear request.',
      FOLLOW_UP_TIP,
    ]);
    expect(tipsFor('Can you give me a short summary of the causes of the French Revolution?')).toEqual([FOLLOW_UP_TIP]);
  });
});

describe('track', () => {
  afterEach(() => {
    delete (window as unknown as { hintwise?: unknown }).hintwise;
  });

  it('sends events when the analytics script is there, and never throws', () => {
    expect(() => track('x')).not.toThrow();
    const t = vi.fn();
    (window as unknown as { hintwise: unknown }).hintwise = { track: t };
    track('link_created', { tone: 'kind' });
    expect(t).toHaveBeenCalledWith('link_created', { tone: 'kind' });
    (window as unknown as { hintwise: unknown }).hintwise = {
      track: () => {
        throw new Error('boom');
      },
    };
    expect(() => track('x')).not.toThrow();
  });
});
