/**
 * Where links are kept (PLAN.md, section 4). Netlify Blobs today; a move to
 * Supabase would replace BlobsStore and nothing else.
 */
import { isCode, isTone, type StoredClip } from '../../../src/shared/clip';

export interface ClipStore {
  get(code: string): Promise<StoredClip | null>;
  put(code: string, clip: StoredClip): Promise<void>;
  delete(code: string): Promise<void>;
}

/** The admin panel also lists the store, one key prefix at a time (admin.ts pages through it). */
export interface ListableStore extends ClipStore {
  /** Every key that starts with this prefix, in any order. */
  keys(prefix: string): Promise<string[]>;
}

export function isStoredClip(x: unknown): x is StoredClip {
  if (!x || typeof x !== 'object') return false;
  const c = x as Record<string, unknown>;
  return (
    c.v === 1 &&
    isCode(c.code) &&
    typeof c.question === 'string' &&
    typeof c.answer === 'string' &&
    isTone(c.tone) &&
    (c.source === 'hintwise' || c.source === 'byok') &&
    typeof c.model === 'string' &&
    typeof c.createdAt === 'string' &&
    typeof c.deleteHash === 'string'
  );
}

export class MemoryStore implements ListableStore {
  readonly clips = new Map<string, StoredClip>();
  async get(code: string) {
    return this.clips.get(code) ?? null;
  }
  async put(code: string, clip: StoredClip) {
    this.clips.set(code, clip);
  }
  async delete(code: string) {
    this.clips.delete(code);
  }
  async keys(prefix: string) {
    return [...this.clips.keys()].filter((k) => k.startsWith(prefix));
  }
}

/** The part of a Netlify Blobs store this app uses. */
export interface BlobsLike {
  get(key: string, options: { type: 'json' }): Promise<unknown>;
  setJSON(key: string, value: unknown): Promise<unknown>;
  delete(key: string): Promise<unknown>;
  list(options: { prefix: string; paginate: true }): AsyncIterable<{ blobs: { key: string }[] }>;
}

export class BlobsStore implements ListableStore {
  constructor(private readonly blobs: BlobsLike) {}
  async get(code: string) {
    const value = await this.blobs.get(code, { type: 'json' });
    return isStoredClip(value) ? value : null;
  }
  async put(code: string, clip: StoredClip) {
    await this.blobs.setJSON(code, clip);
  }
  async delete(code: string) {
    await this.blobs.delete(code);
  }
  /** Netlify Blobs lists up to 1,000 keys a request; paginate reads every page for the prefix. */
  async keys(prefix: string) {
    const out: string[] = [];
    for await (const page of this.blobs.list({ prefix, paginate: true })) {
      for (const b of page.blobs) out.push(b.key);
    }
    return out;
  }
}
