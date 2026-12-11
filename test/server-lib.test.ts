import { describe, expect, it } from 'vitest';
import { randomCode, randomToken, sha256Hex } from '../netlify/functions/lib/codes';
import { fakeProvider, providerFromEnv } from '../netlify/functions/lib/provider';
import { BlobsStore, isStoredClip, MemoryStore, type BlobsLike } from '../netlify/functions/lib/store';
import { isCode, type StoredClip } from '../src/shared/clip';

const clip: StoredClip = {
  v: 1,
  code: 'Ab3dE5gH',
  question: 'q',
  answer: 'a',
  tone: 'kind',
  source: 'hintwise',
  model: 'claude-haiku-5-5',
  createdAt: '2026-12-10T11:00:00.000Z',
  deleteHash: 'h',
};

describe('codes', () => {
  it('makes 8-character base62 codes', () => {
    for (let i = 0; i < 200; i++) expect(isCode(randomCode())).toBe(true);
  });

  it('skips biased bytes (248 and above)', () => {
    let calls = 0;
    const fill = (a: Uint8Array<ArrayBuffer>) => {
      calls += 1;
      a.fill(calls === 1 ? 250 : 61); // first batch all rejected, then 'z'
      return a;
    };
    expect(randomCode(fill)).toBe('zzzzzzzz');
    expect(calls).toBe(2);
  });

  it('makes url-safe delete tokens', () => {
    const t = randomToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(randomToken()).not.toBe(t);
  });

  it('hashes with sha256', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('stores', () => {
  it('validates stored records', () => {
    expect(isStoredClip(clip)).toBe(true);
    expect(isStoredClip({ ...clip, v: 2 })).toBe(false);
    expect(isStoredClip({ ...clip, tone: 'rude' })).toBe(false);
    expect(isStoredClip({ ...clip, source: 'other' })).toBe(false);
    expect(isStoredClip(null)).toBe(false);
    expect(isStoredClip('x')).toBe(false);
  });

  it('memory store puts, gets and deletes', async () => {
    const s = new MemoryStore();
    expect(await s.get(clip.code)).toBeNull();
    await s.put(clip.code, clip);
    expect(await s.get(clip.code)).toEqual(clip);
    await s.delete(clip.code);
    expect(await s.get(clip.code)).toBeNull();
    await s.put('Ab000000', clip);
    await s.put('Zz000000', clip);
    expect(await s.keys('A')).toEqual(['Ab000000']);
  });

  it('blobs store goes through the blobs API and drops malformed records', async () => {
    const data = new Map<string, unknown>();
    const blobs: BlobsLike = {
      get: async (k) => data.get(k) ?? null,
      setJSON: async (k, v) => data.set(k, v),
      delete: async (k) => data.delete(k),
      // Two pages, as Netlify Blobs answers past 1,000 keys.
      async *list({ prefix }) {
        const keys = [...data.keys()].filter((k) => k.startsWith(prefix));
        yield { blobs: keys.slice(0, 1).map((key) => ({ key })) };
        yield { blobs: keys.slice(1).map((key) => ({ key })) };
      },
    };
    const s = new BlobsStore(blobs);
    await s.put(clip.code, clip);
    expect(await s.get(clip.code)).toEqual(clip);
    data.set('BADBAD00', { v: 1 });
    expect(await s.get('BADBAD00')).toBeNull();
    await s.delete(clip.code);
    expect(data.has(clip.code)).toBe(false);
    data.set('Bb000001', clip);
    data.set('Bb000002', clip);
    expect(await s.keys('B')).toEqual(['BADBAD00', 'Bb000001', 'Bb000002']);
    expect(await s.keys('x')).toEqual([]);
  });
});

describe('provider', () => {
  it('gives the fake only when asked, and nothing otherwise', () => {
    expect(providerFromEnv({ LLM_PROVIDER: 'fake' })).toBe(fakeProvider);
    expect(providerFromEnv({})).toBeNull();
    expect(providerFromEnv({ LLM_PROVIDER: 'something' })).toBeNull();
  });

  it('fake answers echo the question without Markdown emphasis characters', async () => {
    const r = await fakeProvider.answer('Is *this* `code`?');
    expect(r).toMatchObject({ kind: 'ok', model: 'fake', truncated: false });
    if (r.kind === 'ok') expect(r.text).toContain('*Is this code?*');
  });
});
