import { describe, expect, it, vi } from 'vitest';
import { ApiError, makeApi } from '../src/lib/api';
import { claudeUrl, clipPath, codeFromPath, desktopUrl } from '../src/lib/links';
import { isAnswerMs, isCode, isTone, MAX_ANSWER_MS, measuredMs, toPublic, type StoredClip } from '../src/shared/clip';
import { CAPTIONS, punchline, timeWords } from '../src/shared/tones';

describe('links', () => {
  it('fills the question into claude.ai and the desktop app, encoded', () => {
    expect(claudeUrl('a b&c?')).toBe('https://claude.ai/new?q=a%20b%26c%3F');
    expect(desktopUrl('é')).toBe('claude://claude.ai/new?q=%C3%A9');
  });

  it('builds and reads replay paths', () => {
    expect(clipPath('Ab3dE5gH')).toBe('/c/Ab3dE5gH');
    expect(codeFromPath('/c/Ab3dE5gH')).toBe('Ab3dE5gH');
    expect(codeFromPath('/c/Ab3dE5gH/')).toBe('Ab3dE5gH');
    expect(codeFromPath('/c/short')).toBeNull();
    expect(codeFromPath('/')).toBeNull();
  });

  it('checks codes and tones', () => {
    expect(isCode('Ab3dE5gH')).toBe(true);
    expect(isCode('Ab3dE5g!')).toBe(false);
    expect(isTone('teach')).toBe(true);
    expect(isTone('rude')).toBe(false);
  });
});

describe('tones', () => {
  it('has every caption for every tone, and a punchline with the time and one without', () => {
    for (const c of Object.values(CAPTIONS)) {
      for (const k of ['label', 'hint', 'step1', 'step2', 'step3', 'step4', 'after', 'endUntimed'] as const) expect(c[k]).toBeTruthy();
      expect(c.end('7 seconds')).toMatch(/7 seconds/i);
      expect(c.endUntimed).not.toMatch(/\d/);
    }
  });

  it('says the answer time in whole seconds, with "under a second" below one', () => {
    expect(timeWords(0)).toBe('under a second');
    expect(timeWords(999)).toBe('under a second');
    expect(timeWords(1_000)).toBe('1 second');
    expect(timeWords(1_499)).toBe('1 second');
    expect(timeWords(1_500)).toBe('2 seconds');
    expect(timeWords(10_400)).toBe('10 seconds');
  });

  it('puts the real answer time in each tone, and no number when the link has none', () => {
    expect(punchline(CAPTIONS.snarky, 2_340)).toBe('That took 2 seconds.');
    expect(punchline(CAPTIONS.snarky, 400)).toBe('That took under a second.');
    expect(punchline(CAPTIONS.kind, 1_200)).toBe('Claude answered this one in 1 second.');
    expect(punchline(CAPTIONS.teach, 6_700)).toBe('7 seconds, start to finish.');
    expect(punchline(CAPTIONS.teach, 10)).toBe('Under a second, start to finish.');
    expect(punchline(CAPTIONS.snarky, undefined)).toBe("That's all it took.");
    expect(punchline(CAPTIONS.kind, undefined)).toBe("That's all there is to it.");
    expect(punchline(CAPTIONS.teach, undefined)).toBe("That's it, start to finish.");
  });
});

describe('answer time', () => {
  it('accepts only a whole number of milliseconds from 0 to the cap', () => {
    expect(isAnswerMs(0)).toBe(true);
    expect(isAnswerMs(2_340)).toBe(true);
    expect(isAnswerMs(MAX_ANSWER_MS)).toBe(true);
    for (const bad of [-1, 1.5, MAX_ANSWER_MS + 1, NaN, Infinity, '2340', null, undefined, {}]) expect(isAnswerMs(bad)).toBe(false);
  });

  it('measures between two readings, rounded, or gives nothing for a clock gone wrong', () => {
    expect(measuredMs(100.2, 2_440.6)).toBe(2_340);
    expect(measuredMs(500, 400)).toBeUndefined();
    expect(measuredMs(0, MAX_ANSWER_MS + 1)).toBeUndefined();
  });

  it('keeps a sane stored time in the public part and drops a tampered one', () => {
    const base: StoredClip = {
      v: 1,
      code: 'Ab3dE5gH',
      question: 'q?',
      answer: 'a',
      tone: 'snarky',
      source: 'hintwise',
      model: 'm',
      createdAt: '2026-12-11T00:00:00.000Z',
      deleteHash: 'h',
    };
    expect(toPublic({ ...base, answerMs: 2_340 }).answerMs).toBe(2_340);
    expect(toPublic(base)).not.toHaveProperty('answerMs');
    for (const bad of ['<b>9</b>', -5, 1e12, 2.5]) {
      expect(toPublic({ ...base, answerMs: bad as unknown as number })).not.toHaveProperty('answerMs');
    }
  });
});

function response(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : typeof body === 'string' ? body : JSON.stringify(body), { status });
}

describe('api', () => {
  it('creates, reads and deletes', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(201, { code: 'Ab3dE5gH', url: '/c/Ab3dE5gH', deleteToken: 't' }))
      .mockResolvedValueOnce(response(200, { code: 'Ab3dE5gH' }))
      .mockResolvedValueOnce(response(204));
    const api = makeApi(fetchFn, 'http://x');
    expect(await api.createClip({ question: 'q', tone: 'kind' })).toMatchObject({ code: 'Ab3dE5gH' });
    expect(fetchFn.mock.calls[0][0]).toBe('http://x/api/clips');
    expect(JSON.parse(fetchFn.mock.calls[0][1]?.body as string)).toEqual({ question: 'q', tone: 'kind' });
    expect(await api.getClip('Ab3dE5gH')).toEqual({ code: 'Ab3dE5gH' });
    await api.deleteClip('Ab3dE5gH', 't');
    expect(fetchFn.mock.calls[2][1]).toMatchObject({ method: 'DELETE', headers: { 'x-delete-token': 't' } });
  });

  it('turns error answers into ApiError, with extra fields', async () => {
    const api = makeApi(
      vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(response(429, { error: 'cap', message: 'used up', scope: 'app-day', resetsAt: 'R' }))
        .mockResolvedValueOnce(response(500, 'not json'))
        .mockResolvedValueOnce(response(403, { error: 'forbidden', message: 'no' })),
    );
    const capErr = await api.createClip({ question: 'q', tone: 'snarky' }).catch((e: unknown) => e);
    expect(capErr).toBeInstanceOf(ApiError);
    expect(capErr).toMatchObject({ status: 429, code: 'cap', message: 'used up', extra: { scope: 'app-day', resetsAt: 'R' } });
    await expect(api.getClip('x')).rejects.toMatchObject({ status: 500, code: 'http' });
    await expect(api.deleteClip('x', 't')).rejects.toMatchObject({ status: 403, code: 'forbidden' });
  });
});
