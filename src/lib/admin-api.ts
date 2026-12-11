/** The admin page's client for /api/admin/clips (netlify/functions/admin.mts), with the person's session token. */
import type { AdminPage } from '../shared/admin';
import { ApiError } from './api';

export interface ListInput {
  cursor?: string | null;
  q?: string;
  limit?: number;
}

export interface AdminApi {
  list(input: ListInput, token: string): Promise<AdminPage>;
  /** Resolves once the link is gone, also when it was already gone (404). */
  remove(code: string, token: string): Promise<void>;
}

async function errorFrom(res: Response): Promise<ApiError> {
  let body: Record<string, unknown> = {};
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    // not JSON: keep the generic message
  }
  return new ApiError(
    res.status,
    typeof body.error === 'string' ? body.error : 'http',
    typeof body.message === 'string' ? body.message : `Something went wrong (HTTP ${res.status}).`,
  );
}

function isPage(x: unknown): x is AdminPage {
  if (!x || typeof x !== 'object') return false;
  const p = x as Record<string, unknown>;
  return Array.isArray(p.clips) && typeof p.scanned === 'number' && (p.cursor === null || typeof p.cursor === 'string');
}

export function makeAdminApi(fetchFn: typeof fetch = (...a) => fetch(...a), base = ''): AdminApi {
  return {
    async list(input, token) {
      const params = new URLSearchParams();
      if (input.cursor) params.set('cursor', input.cursor);
      if (input.q) params.set('q', input.q);
      if (input.limit) params.set('limit', String(input.limit));
      const qs = params.toString();
      const res = await fetchFn(`${base}/api/admin/clips${qs ? `?${qs}` : ''}`, {
        headers: { authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (!res.ok) throw await errorFrom(res);
      const body: unknown = await res.json();
      if (!isPage(body)) throw new ApiError(502, 'bad-answer', 'The admin API sent an answer this page cannot read.');
      return body;
    },
    async remove(code, token) {
      const res = await fetchFn(`${base}/api/admin/clips/${encodeURIComponent(code)}`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${token}` },
      });
      if (res.status === 404) return;
      if (!res.ok) throw await errorFrom(res);
    },
  };
}
