import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_FUNCTION_BUDGET_MS,
  functionBudgetMs,
  handle,
  MAX_BODY_BYTES,
  MAX_FUNCTION_BUDGET_MS,
  MIN_FUNCTION_BUDGET_MS,
  MIN_GATEWAY_MS,
  pathCode,
  STORE_RESERVE_MS,
  type Deps,
} from '../netlify/functions/lib/handler';
import { SITEVERIFY_TIMEOUT_MS } from '../netlify/functions/lib/turnstile';
import { MAX_ANSWER_MS } from '../src/shared/clip';
import { fakeProvider, type AnswerProvider, type AnswerResult } from '../netlify/functions/lib/provider';
import { MemoryStore } from '../netlify/functions/lib/store';
import { noBotCheck } from '../netlify/functions/lib/turnstile';
import { MAX_ANSWER_CHARS } from '../src/shared/text';

function deps(over: Partial<Deps> = {}): Deps & { store: MemoryStore } {
  let n = 0;
  return {
    store: new MemoryStore(),
    provider: fakeProvider,
    botCheck: noBotCheck,
    now: () => new Date('2026-12-10T11:00:00Z'),
    randomCode: () => `Code000${n++}`.slice(-8),
    randomToken: () => 'secret-token',
    sha256Hex: async (s) => `hash(${s})`,
    ...over,
  } as Deps & { store: MemoryStore };
}

function post(body: unknown): Request {
  return new Request('http://x/api/clips', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

function provider(result: AnswerResult): AnswerProvider {
  return { answer: vi.fn(async () => result) };
}

describe('POST /api/clips', () => {
  it('makes the answer once and stores the link', async () => {
    const d = deps();
    const res = await handle(post({ question: '  Why is the sky blue?' + String.fromCodePoint(0x200b) + ' ', tone: 'kind' }), undefined, d);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toEqual({ code: 'Code0000', url: '/c/Code0000', deleteToken: 'secret-token' });
    const stored = d.store.clips.get('Code0000');
    expect(stored).toMatchObject({
      v: 1,
      question: 'Why is the sky blue?',
      tone: 'kind',
      source: 'hintwise',
      model: 'fake',
      createdAt: '2026-12-10T11:00:00.000Z',
      deleteHash: 'hash(secret-token)',
    });
  });

  it('defaults an unknown tone to snarky', async () => {
    const d = deps();
    await handle(post({ question: 'q?', tone: 'rude' }), undefined, d);
    expect(d.store.clips.get('Code0000')?.tone).toBe('snarky');
  });

  it('refuses bad JSON, a non-object, an empty or a long question, and a huge body', async () => {
    const d = deps();
    expect((await handle(post('{nope'), undefined, d)).status).toBe(400);
    expect((await handle(post('null'), undefined, d)).status).toBe(400);
    const empty = await handle(post({ question: '' }), undefined, d);
    expect(empty.status).toBe(400);
    expect((await empty.json()).error).toBe('empty');
    expect((await handle(post({ question: 'x'.repeat(501) }), undefined, d)).status).toBe(400);
    expect((await handle(post({ question: 'x'.repeat(MAX_BODY_BYTES) }), undefined, d)).status).toBe(413);
    expect(d.store.clips.size).toBe(0);
  });

  it('answers 503 when no provider is configured', async () => {
    const res = await handle(post({ question: 'q?' }), undefined, deps({ provider: null }));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe('not-configured');
  });

  it('when the gateway refuses the app, says free answers are off and offers the own key (RLM.5)', async () => {
    const res = await handle(post({ question: 'q?' }), undefined, deps({ provider: provider({ kind: 'off' }) }));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toBe('not-configured');
    expect(body.message).toMatch(/own Anthropic key/);
    expect(body.message).not.toMatch(/try again in a minute/);
  });

  it('refuses new links without a bot check, and when the check fails', async () => {
    const paused = await handle(post({ question: 'q?' }), undefined, deps({ botCheck: null }));
    expect(paused.status).toBe(503);
    expect((await paused.json()).error).toBe('paused');
    const check = vi.fn(async () => false);
    const d = deps({ botCheck: check, clientIp: '203.0.113.9' });
    const res = await handle(post({ question: 'q?', turnstileToken: 'tok' }), undefined, d);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('bot-check');
    expect(check).toHaveBeenCalledWith('tok', '203.0.113.9');
    expect(d.store.clips.size).toBe(0);
  });

  it('checks the bot before spending a model call', async () => {
    const p = provider({ kind: 'ok', text: 'a', model: 'm', truncated: false });
    await handle(post({ question: 'q?' }), undefined, deps({ provider: p, botCheck: async () => false }));
    expect(p.answer).not.toHaveBeenCalled();
  });

  it('passes a cap on as 429 with its scope and reset time', async () => {
    const res = await handle(
      post({ question: 'q?' }),
      undefined,
      deps({ provider: provider({ kind: 'cap', scope: 'app-day', resetsAt: '2026-12-11T00:00:00Z' }) }),
    );
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ error: 'cap', scope: 'app-day', resetsAt: '2026-12-11T00:00:00Z' });
  });

  it('makes no link for a refusal, an upstream error or an empty answer', async () => {
    const d1 = deps({ provider: provider({ kind: 'refused' }) });
    expect((await handle(post({ question: 'q?' }), undefined, d1)).status).toBe(422);
    const d2 = deps({ provider: provider({ kind: 'error', message: 'boom' }) });
    expect((await handle(post({ question: 'q?' }), undefined, d2)).status).toBe(502);
    const d3 = deps({ provider: provider({ kind: 'ok', text: ' ' + String.fromCodePoint(0x200b) + ' ', model: 'm', truncated: false }) });
    expect((await handle(post({ question: 'q?' }), undefined, d3)).status).toBe(502);
    expect(d1.store.clips.size + d2.store.clips.size + d3.store.clips.size).toBe(0);
  });

  it('marks a truncated answer, cleans it and keeps it within the limit', async () => {
    const d = deps({ provider: provider({ kind: 'ok', text: 'a' + String.fromCodePoint(0x202e) + 'b'.repeat(MAX_ANSWER_CHARS + 50), model: 'm', truncated: true }) });
    await handle(post({ question: 'q?' }), undefined, d);
    const answer = d.store.clips.get('Code0000')?.answer ?? '';
    expect(answer.startsWith('ab')).toBe(true);
    expect(answer.endsWith('…')).toBe(true);
    expect([...answer].length).toBe(MAX_ANSWER_CHARS + 1);
  });

  it('retries a code that is taken, and gives up after five', async () => {
    const d = deps();
    await d.store.put('Code0000', { ...(await seed()), code: 'Code0000' });
    const res = await handle(post({ question: 'q?' }), undefined, d);
    expect((await res.json()).code).toBe('Code0001');

    const always = deps({ randomCode: () => 'SameCode' });
    await always.store.put('SameCode', { ...(await seed()), code: 'SameCode' });
    expect((await handle(post({ question: 'q?' }), undefined, always)).status).toBe(500);
  });

  it('gives the paid call only the time left in the function budget (RLM.4)', async () => {
    expect(DEFAULT_FUNCTION_BUDGET_MS).toBeLessThan(10_000);
    let t = 0;
    const p = provider({ kind: 'ok', text: 'a', model: 'm', truncated: false });
    const d = deps({
      provider: p,
      clockMs: () => t,
      botCheck: async () => {
        t += 3_000; // a slow siteverify
        return true;
      },
    });
    expect((await handle(post({ question: 'q?' }), undefined, d)).status).toBe(201);
    expect(p.answer).toHaveBeenCalledWith('q?', { timeoutMs: DEFAULT_FUNCTION_BUDGET_MS - 3_000 - STORE_RESERVE_MS });
  });

  it('pays for no answer when too little time is left (RLM.4)', async () => {
    let t = 0;
    const p = provider({ kind: 'ok', text: 'a', model: 'm', truncated: false });
    const late = DEFAULT_FUNCTION_BUDGET_MS - STORE_RESERVE_MS - MIN_GATEWAY_MS + 1;
    const d = deps({ provider: p, clockMs: () => t, botCheck: async () => ((t += late), true) });
    const res = await handle(post({ question: 'q?' }), undefined, d);
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe('busy');
    expect(p.answer).not.toHaveBeenCalled();
    expect(d.store.clips.size).toBe(0);
    // One millisecond earlier, the call goes ahead with the minimum time.
    t = 0;
    const d2 = deps({ provider: p, clockMs: () => t, botCheck: async () => ((t += late - 1), true) });
    expect((await handle(post({ question: 'q?' }), undefined, d2)).status).toBe(201);
    expect(p.answer).toHaveBeenCalledWith('q?', { timeoutMs: MIN_GATEWAY_MS });
  });

  it.each([
    [undefined, 9_000, 5_000],
    [9_000, 9_000, 5_000],
    [24_000, 24_000, 20_000],
  ])('splits a budget of %s ms: siteverify at most 3 s, 1 s for the store, the rest to the gateway', async (budgetMs, budget, gateway) => {
    let t = 0;
    const p = provider({ kind: 'ok', text: 'a', model: 'm', truncated: false });
    const d = deps({ provider: p, budgetMs, clockMs: () => t, botCheck: async () => ((t += SITEVERIFY_TIMEOUT_MS), true) });
    expect((await handle(post({ question: 'q?' }), undefined, d)).status).toBe(201);
    expect(p.answer).toHaveBeenCalledWith('q?', { timeoutMs: gateway });
    expect(gateway).toBe(budget - SITEVERIFY_TIMEOUT_MS - STORE_RESERVE_MS);
    // The same 2 s floor applies at any budget.
    t = 0;
    const late = budget - STORE_RESERVE_MS - MIN_GATEWAY_MS + 1;
    const p2 = provider({ kind: 'ok', text: 'a', model: 'm', truncated: false });
    const d2 = deps({ provider: p2, budgetMs, clockMs: () => t, botCheck: async () => ((t += late), true) });
    expect((await (await handle(post({ question: 'q?' }), undefined, d2)).json()).error).toBe('busy');
    expect(p2.answer).not.toHaveBeenCalled();
  });

  it('records how long the gateway took to answer, and stores it with the link', async () => {
    let t = 1_000;
    const p: AnswerProvider = {
      answer: vi.fn(async () => {
        t += 2_340;
        return { kind: 'ok', text: 'a', model: 'm', truncated: false } as const;
      }),
    };
    const d = deps({ provider: p, clockMs: () => t, botCheck: async () => ((t += 500), true) });
    expect((await handle(post({ question: 'q?' }), undefined, d)).status).toBe(201);
    expect(d.store.clips.get('Code0000')?.answerMs).toBe(2_340);
    const read = await handle(new Request('http://x/api/clips/Code0000'), 'Code0000', d);
    expect((await read.json()).answerMs).toBe(2_340);
  });

  it('stores no answer time when the clock gives no sane one', async () => {
    let t = 10_000;
    const p: AnswerProvider = {
      answer: vi.fn(async () => {
        t -= 5; // a clock that went backwards
        return { kind: 'ok', text: 'a', model: 'm', truncated: false } as const;
      }),
    };
    const d = deps({ provider: p, clockMs: () => t });
    await handle(post({ question: 'q?' }), undefined, d);
    expect(d.store.clips.get('Code0000')).not.toHaveProperty('answerMs');
  });

  it('reads the store before the paid call, so a store failure costs nothing (RLM.4)', async () => {
    const p = provider({ kind: 'ok', text: 'a', model: 'm', truncated: false });
    const d = deps({ provider: p });
    d.store.get = vi.fn(async () => {
      throw new Error('blobs 503');
    });
    await expect(handle(post({ question: 'q?' }), undefined, d)).rejects.toThrow('blobs 503');
    expect(p.answer).not.toHaveBeenCalled();
  });

  it('refuses other methods on the collection', async () => {
    const res = await handle(new Request('http://x/api/clips'), undefined, deps());
    expect(res.status).toBe(405);
  });
});

async function seed() {
  const d = deps();
  await handle(post({ question: 'seed?' }), undefined, d);
  return d.store.clips.get('Code0000')!;
}

describe('POST /api/clips with the creator\'s own key', () => {
  const byok = { question: 'q?', tone: 'kind', source: 'byok', answer: ' The answer. ', model: 'claude-haiku-5-5' };

  it('stores the browser\'s answer without calling the provider, even when free answers are off', async () => {
    const d = deps({ provider: null });
    const res = await handle(post(byok), undefined, d);
    expect(res.status).toBe(201);
    expect(d.store.clips.get('Code0000')).toMatchObject({ source: 'byok', answer: 'The answer.', model: 'claude-haiku-5-5', tone: 'kind' });
  });

  it('needs an answer and a known model', async () => {
    const d = deps();
    expect((await handle(post({ ...byok, answer: '' }), undefined, d)).status).toBe(400);
    expect((await handle(post({ ...byok, answer: 7 }), undefined, d)).status).toBe(400);
    expect((await handle(post({ ...byok, model: 'claude-opus-5-5' }), undefined, d)).status).toBe(400);
    expect((await handle(post({ ...byok, model: undefined }), undefined, d)).status).toBe(400);
    expect(d.store.clips.size).toBe(0);
  });

  it('still needs the bot check', async () => {
    expect((await handle(post(byok), undefined, deps({ botCheck: async () => false }))).status).toBe(403);
  });

  it("keeps the browser's answer time when it is a sane whole number, and drops any other", async () => {
    const ok = deps({ provider: null });
    await handle(post({ ...byok, answerMs: 3_210 }), undefined, ok);
    expect(ok.store.clips.get('Code0000')?.answerMs).toBe(3_210);
    for (const bad of [-1, 1.5, MAX_ANSWER_MS + 1, '3210', '<img src=x>', null, 1e308]) {
      const d = deps({ provider: null });
      expect((await handle(post({ ...byok, answerMs: bad }), undefined, d)).status).toBe(201);
      expect(d.store.clips.get('Code0000')).not.toHaveProperty('answerMs');
    }
    const none = deps({ provider: null });
    await handle(post(byok), undefined, none);
    expect(none.store.clips.get('Code0000')).not.toHaveProperty('answerMs');
  });
});

describe('functionBudgetMs (FUNCTION_BUDGET_MS)', () => {
  it('gives the default when the variable is absent or empty, without a warning', () => {
    const warn = vi.fn();
    expect(functionBudgetMs(undefined, warn)).toBe(9_000);
    expect(functionBudgetMs('', warn)).toBe(9_000);
    expect(functionBudgetMs('   ', warn)).toBe(9_000);
    expect(warn).not.toHaveBeenCalled();
  });

  it('takes a whole number of milliseconds within the range', () => {
    expect(functionBudgetMs('24000')).toBe(24_000);
    expect(functionBudgetMs(' 9000 ')).toBe(9_000);
    expect(functionBudgetMs(String(MIN_FUNCTION_BUDGET_MS))).toBe(3_000);
    expect(functionBudgetMs(String(MAX_FUNCTION_BUDGET_MS))).toBe(25_000);
  });

  it('ignores an invalid or out-of-range value: the default, with a warning, never a clamp', () => {
    for (const raw of ['abc', '24s', '24 000', '24_000', '2.4e4', '24000.5', '-9000', '0x5DC0', '2999', '25001', '60000', '9999999999']) {
      const warn = vi.fn();
      expect(functionBudgetMs(raw, warn)).toBe(DEFAULT_FUNCTION_BUDGET_MS);
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/^FUNCTION_BUDGET_MS ignored/));
    }
    expect(functionBudgetMs('60000')).toBe(DEFAULT_FUNCTION_BUDGET_MS);
  });
});

describe('pathCode', () => {
  it('reads the code from the path', () => {
    expect(pathCode('http://x/api/clips')).toBeUndefined();
    expect(pathCode('http://x/api/clips/')).toBeUndefined();
    expect(pathCode('http://x/api/clips/Ab3dE5gH')).toBe('Ab3dE5gH');
    expect(pathCode('http://x/api/clips/Ab3dE5gH/?x=1')).toBe('Ab3dE5gH');
    expect(pathCode('http://x/api/clips/a%20b')).toBe('a b');
    expect(pathCode('http://x/api/clips/%E0%A4%A')).toBe('%E0%A4%A');
    expect(pathCode('http://x/other/Ab3dE5gH')).toBeUndefined();
  });

  it("treats netlify dev's retry paths as the same code", () => {
    expect(pathCode('http://x/api/clips/Ab3dE5gH.html')).toBe('Ab3dE5gH');
    expect(pathCode('http://x/api/clips/Ab3dE5gH.htm')).toBe('Ab3dE5gH');
    expect(pathCode('http://x/api/clips/Ab3dE5gH/index.html')).toBe('Ab3dE5gH');
    expect(pathCode('http://x/api/clips/Ab3dE5gH/index.htm')).toBe('Ab3dE5gH');
  });
});

describe('GET and DELETE /api/clips/<code>', () => {
  it('reads the public part only', async () => {
    const d = deps();
    await handle(post({ question: 'q?' }), undefined, d);
    const res = await handle(new Request('http://x/api/clips/Code0000'), 'Code0000', d);
    expect(res.status).toBe(200);
    // Not cached anywhere, so a deleted link stops working at once (RLM.6).
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = await res.json();
    expect(body).not.toHaveProperty('deleteHash');
    expect(body).not.toHaveProperty('v');
    expect(body).toMatchObject({ code: 'Code0000', question: 'q?', tone: 'snarky' });
  });

  it('still serves a link stored before answer times were kept, with no time', async () => {
    const d = deps();
    const old = await seed();
    delete old.answerMs; // the stored format before 11 Dec 2026
    await d.store.put('OldClip0', { ...old, code: 'OldClip0' });
    const res = await handle(new Request('http://x/api/clips/OldClip0'), 'OldClip0', d);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ code: 'OldClip0', question: 'seed?' });
    expect(body).not.toHaveProperty('answerMs');
  });

  it('answers 404 for a missing or malformed code', async () => {
    const d = deps();
    expect((await handle(new Request('http://x/api/clips/Nope0000'), 'Nope0000', d)).status).toBe(404);
    expect((await handle(new Request('http://x/api/clips/../etc'), '../etc', d)).status).toBe(404);
  });

  it('deletes only with the right token', async () => {
    const d = deps();
    await handle(post({ question: 'q?' }), undefined, d);
    const del = (token?: string) =>
      handle(
        new Request('http://x/api/clips/Code0000', {
          method: 'DELETE',
          headers: token ? { 'x-delete-token': token } : {},
        }),
        'Code0000',
        d,
      );
    expect((await del()).status).toBe(403);
    expect((await del('wrong')).status).toBe(403);
    expect((await del('secret-token')).status).toBe(204);
    expect(d.store.clips.size).toBe(0);
    const gone = await handle(new Request('http://x/api/clips/Code0000'), 'Code0000', d);
    expect(gone.status).toBe(404);
    expect(gone.headers.get('cache-control')).toBe('no-store');
    expect((await del('secret-token')).status).toBe(404);
  });

  it('refuses other methods on a link', async () => {
    const res = await handle(new Request('http://x/api/clips/Code0000', { method: 'PUT' }), 'Code0000', deps());
    expect(res.status).toBe(405);
  });
});
