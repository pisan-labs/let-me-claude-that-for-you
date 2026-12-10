import { describe, expect, it, vi } from 'vitest';
import { ApiError, makeApi } from '../src/lib/api';
import { claudeUrl, clipPath, codeFromPath, desktopUrl } from '../src/lib/links';
import { isCode, isTone } from '../src/shared/clip';
import { CAPTIONS, secondsLabel } from '../src/shared/tones';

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
  it('has every caption for every tone, and a punchline with the seconds', () => {
    for (const c of Object.values(CAPTIONS)) {
      for (const k of ['label', 'hint', 'step1', 'step2', 'step3', 'step4', 'after'] as const) expect(c[k]).toBeTruthy();
      expect(c.end(7)).toContain('7');
    }
    expect(secondsLabel(10_400)).toBe(10);
    expect(secondsLabel(100)).toBe(1);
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
