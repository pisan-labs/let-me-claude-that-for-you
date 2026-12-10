/**
 * The bot check in front of every new link (Cloudflare Turnstile). The site
 * key is public (VITE_TURNSTILE_SITE_KEY at build time); the secret stays in
 * the function's environment (TURNSTILE_SECRET).
 */

export type BotCheck = (token: unknown, ip?: string | null) => Promise<boolean>;

export const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const MAX_TOKEN_CHARS = 2048; // Cloudflare's documented maximum
/** Part of the function's time budget (handler.ts, FUNCTION_BUDGET_MS); Cloudflare usually answers in well under a second. */
export const SITEVERIFY_TIMEOUT_MS = 3_000;
/** The action the page's widget names (src/lib/turnstile.ts). */
export const TURNSTILE_ACTION = 'create-link';
/** The one host this app's tokens are solved on. */
export const SITE_HOST = 'letmeclaudethat.hintwise.org';

export interface TurnstileOptions {
  /**
   * Check that the token was solved on SITE_HOST for TURNSTILE_ACTION (the
   * default). The widget is the platform's shared one, so without this a
   * token solved for sign-in on any HintWise host would pass here (RLM.3).
   */
  checkOrigin?: boolean;
}

export function turnstileCheck(
  secret: string,
  send: typeof fetch = (...a) => fetch(...a),
  { checkOrigin = true }: TurnstileOptions = {},
): BotCheck {
  return async (token, ip) => {
    if (typeof token !== 'string' || !token || token.length > MAX_TOKEN_CHARS) return false;
    const form = new URLSearchParams({ secret, response: token });
    if (ip) form.set('remoteip', ip);
    try {
      const res = await send(SITEVERIFY_URL, { method: 'POST', body: form, signal: AbortSignal.timeout(SITEVERIFY_TIMEOUT_MS) });
      const body = (await res.json()) as { success?: unknown; action?: unknown; hostname?: unknown };
      if (body.success !== true) return false;
      if (!checkOrigin) return true;
      return body.action === TURNSTILE_ACTION && typeof body.hostname === 'string' && body.hostname.toLowerCase() === SITE_HOST;
    } catch {
      return false;
    }
  };
}

/** Local work with the fake provider only. */
export const noBotCheck: BotCheck = async () => true;

/**
 * TURNSTILE_SECRET set: the real check. Unset: no check with the fake
 * provider, and none at all otherwise, so the function refuses new links
 * (503) rather than run the owner's allowance without one.
 *
 * With the fake provider and a secret (local work with Cloudflare's test
 * keys, .env.example), host and action are not checked: the page is on
 * localhost, test keys do not report the real host, and no answer is paid for.
 */
export function botCheckFromEnv(env: Record<string, string | undefined>): BotCheck | null {
  if (env.TURNSTILE_SECRET) {
    return turnstileCheck(env.TURNSTILE_SECRET, undefined, { checkOrigin: env.LLM_PROVIDER !== 'fake' });
  }
  return env.LLM_PROVIDER === 'fake' ? noBotCheck : null;
}
