/**
 * Who may use the admin API (/api/admin/*): a person signed in with the
 * HintWise sign-in who is a HintWise admin (platform.admins). Checked on the
 * server on every request; the browser's word is never taken for it.
 *
 * 1. The session: GET <auth>/auth/v1/user with the person's token and the
 *    public anon key. Supabase Auth answers the user (id, email) only for a
 *    valid, unexpired session token. No secret is needed.
 * 2. The admin check: the platform's credits-grant function, which only a
 *    HintWise admin may call (it verifies the token again and looks the user
 *    up in platform.admins). It is asked for the person's own balance in this
 *    app, `{ app, email, credits: 0 }`, which only reads (credits 0 changes
 *    nothing and writes no ledger row: claude-built-apps
 *    platform/supabase/shared/0008_credits.sql, credit_grant). 200 with its
 *    answer `{ email, balance }` for this person's email (ignoring case) means
 *    an admin; 403 `admin` means signed in but not an admin. Anything else,
 *    a 200 of another shape included, is an outage, never a yes.
 *
 * platform.admins itself is readable by the service role only, and this app
 * holds no service-role key: credits-grant is the platform's own way for an
 * app to have a person's admin status checked.
 */

/** Public by design: the platform's Auth address and anon key (gateway.ts has the same key). */
export const AUTH_URL = 'https://auth.hintwise.org';
export const CREDITS_GRANT_PATH = '/functions/v1/credits-grant';
/** The app's row in platform.llm_apps, which credits-grant needs to exist. */
export const ADMIN_APP = 'letmeclaudethat';
/** Each of the two checks; both together stay well inside the function's 9 s. */
export const AUTH_TIMEOUT_MS = 2_500;

const TOKEN = /^Bearer ([A-Za-z0-9._~+/=-]{10,8192})$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AdminUser {
  id: string;
  email: string;
}

export type AdminCheck =
  | { kind: 'admin'; user: AdminUser }
  | { kind: 'not-admin'; user: AdminUser }
  /** No token, or one Supabase does not accept (expired, forged, signed out). */
  | { kind: 'signed-out' }
  /** Auth or credits-grant could not answer: never treated as a yes. */
  | { kind: 'unavailable'; why: string };

/** The session token in an Authorization header, or null. */
export function bearerToken(header: string | null | undefined): string | null {
  if (typeof header !== 'string') return null;
  const m = TOKEN.exec(header.trim());
  return m ? m[1] : null;
}

export interface AdminAuthOptions {
  anonKey: string;
  url?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  log?: (message: string) => void;
}

export type AdminAuth = (token: string | null) => Promise<AdminCheck>;

async function jsonOf(res: Response): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await res.json();
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function platformAdminAuth(o: AdminAuthOptions): AdminAuth {
  const send = o.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const base = (o.url ?? AUTH_URL).replace(/\/+$/, '');
  const limit = o.timeoutMs ?? AUTH_TIMEOUT_MS;
  const log = o.log ?? ((m: string) => console.error(m));

  return async (token) => {
    if (!token) return { kind: 'signed-out' };

    // 1. The session.
    let res: Response;
    try {
      res = await send(`${base}/auth/v1/user`, {
        headers: { apikey: o.anonKey, authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(limit),
      });
    } catch {
      log('admin: sign-in check unreachable');
      return { kind: 'unavailable', why: 'auth-unreachable' };
    }
    if (res.status === 401 || res.status === 403) return { kind: 'signed-out' };
    if (!res.ok) {
      log(`admin: sign-in check answered ${res.status}`);
      return { kind: 'unavailable', why: `auth-${res.status}` };
    }
    const u = await jsonOf(res);
    const id = u?.id;
    const email = u?.email;
    if (typeof id !== 'string' || !UUID.test(id)) return { kind: 'signed-out' };
    const user: AdminUser = { id, email: typeof email === 'string' ? email : '' };
    // An admin is added by email (Supabase admin workflow, `admin add`): an account without one is not an admin.
    if (!user.email) return { kind: 'not-admin', user };

    // 2. The admin check (a read: credits 0).
    try {
      res = await send(`${base}${CREDITS_GRANT_PATH}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', apikey: o.anonKey, authorization: `Bearer ${token}` },
        body: JSON.stringify({ app: ADMIN_APP, email: user.email, credits: 0 }),
        signal: AbortSignal.timeout(limit),
      });
    } catch {
      log('admin: admin check unreachable');
      return { kind: 'unavailable', why: 'admin-unreachable' };
    }
    const body = await jsonOf(res);
    if (res.status === 200) {
      // Only credits-grant's own answer for this person counts: { email, balance } with their email.
      // Any other 200 (an HTML page, another shape, another account) is an outage, never a yes.
      if (typeof body?.email === 'string' && typeof body.balance === 'number' && body.email.toLowerCase() === user.email.toLowerCase()) {
        return { kind: 'admin', user };
      }
      log('admin: admin check answered 200 without its usual answer');
      return { kind: 'unavailable', why: 'admin-200-unexpected' };
    }
    if (res.status === 403 && body?.error === 'admin') return { kind: 'not-admin', user };
    // The token expired between the two calls.
    if (res.status === 401) return { kind: 'signed-out' };
    // 404 not_found: no llm_apps row for the app (DEPLOY.md); 500: the database.
    const word = typeof body?.error === 'string' ? body.error.slice(0, 60) : '';
    log(`admin: admin check answered ${res.status} ${word}`.trim());
    return { kind: 'unavailable', why: `admin-${res.status}` };
  };
}
