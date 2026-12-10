/**
 * The bot check in front of every new link (Cloudflare Turnstile). The site
 * key is public (VITE_TURNSTILE_SITE_KEY at build time); the secret stays in
 * the function's environment (TURNSTILE_SECRET).
 */

export type BotCheck = (token: unknown, ip?: string | null) => Promise<boolean>;

export const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const MAX_TOKEN_CHARS = 2048; // Cloudflare's documented maximum

export function turnstileCheck(secret: string, send: typeof fetch = (...a) => fetch(...a)): BotCheck {
  return async (token, ip) => {
    if (typeof token !== 'string' || !token || token.length > MAX_TOKEN_CHARS) return false;
    const form = new URLSearchParams({ secret, response: token });
    if (ip) form.set('remoteip', ip);
    try {
      const res = await send(SITEVERIFY_URL, { method: 'POST', body: form, signal: AbortSignal.timeout(5_000) });
      const body = (await res.json()) as { success?: unknown };
      return body.success === true;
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
 */
export function botCheckFromEnv(env: Record<string, string | undefined>): BotCheck | null {
  if (env.TURNSTILE_SECRET) return turnstileCheck(env.TURNSTILE_SECRET);
  return env.LLM_PROVIDER === 'fake' ? noBotCheck : null;
}
