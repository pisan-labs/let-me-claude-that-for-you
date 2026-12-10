import { describe, expect, it, vi } from 'vitest';
import { APP_SLUG, gatewayProvider, GATEWAY_TIMEOUT_MS, GATEWAY_URL, PUBLIC_ANON_KEY } from '../netlify/functions/lib/gateway';
import { providerFromEnv } from '../netlify/functions/lib/provider';
import { botCheckFromEnv, noBotCheck, SITE_HOST, SITEVERIFY_TIMEOUT_MS, SITEVERIFY_URL, TURNSTILE_ACTION, turnstileCheck } from '../netlify/functions/lib/turnstile';

const APP_KEY = 'k'.repeat(44);

function reply(status: number, body: unknown): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
}

function setup(res: Response | Error) {
  const fetchFn = vi.fn<typeof fetch>(async () => {
    if (res instanceof Error) throw res;
    return res;
  });
  const log = vi.fn();
  return { provider: gatewayProvider({ appKey: APP_KEY, fetch: fetchFn, log }), fetchFn, log };
}

describe('gateway provider', () => {
  it('asks the gateway as this app, with the anon key and the app key', async () => {
    const { provider, fetchFn } = setup(
      reply(200, { model: 'claude-haiku-5-5', content: [{ type: 'text', text: 'Rayleigh scattering.' }], stop_reason: 'end_turn' }),
    );
    expect(await provider.answer('Why is the sky blue?')).toEqual({
      kind: 'ok',
      text: 'Rayleigh scattering.',
      model: 'claude-haiku-5-5',
      truncated: false,
    });
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe(GATEWAY_URL);
    expect(init?.headers).toMatchObject({
      authorization: `Bearer ${PUBLIC_ANON_KEY}`,
      'x-hintwise-app-key': APP_KEY,
    });
    const body = JSON.parse(init?.body as string);
    expect(body).toMatchObject({
      app: APP_SLUG,
      model: 'claude-haiku-5-5',
      thinking: { type: 'disabled' },
      output_config: { effort: 'low' },
      messages: [{ role: 'user', content: 'Why is the sky blue?' }],
    });
    expect(body).not.toHaveProperty('stream');
  });

  it('passes a cap on with its scope and reset time', async () => {
    const { provider } = setup(reply(429, { error: 'cap', scope: 'app-month', resets_at: '2027-01-01T00:00:00Z' }));
    expect(await provider.answer('q')).toEqual({ kind: 'cap', scope: 'app-month', resetsAt: '2027-01-01T00:00:00Z' });
  });

  it('fills in a cap answer missing its fields', async () => {
    const { provider } = setup(reply(429, { error: 'cap' }));
    expect(await provider.answer('q')).toEqual({ kind: 'cap', scope: 'app-day', resetsAt: '' });
  });

  it('reports refusals, truncation and a missing model name', async () => {
    expect(await setup(reply(200, { content: [], stop_reason: 'refusal' })).provider.answer('q')).toEqual({ kind: 'refused' });
    expect(
      await setup(reply(200, { content: [{ type: 'text', text: 'Part' }], stop_reason: 'max_tokens' })).provider.answer('q'),
    ).toEqual({ kind: 'ok', text: 'Part', model: 'claude-haiku-5-5', truncated: true });
  });

  it('reports the app switched off or not set up as off, not as a passing error (RLM.5)', async () => {
    const auth = setup(reply(401, { error: 'auth', anonymous: true, message: 'The app key is not valid.' }));
    expect(await auth.provider.answer('q')).toEqual({ kind: 'off' });
    expect(auth.log).toHaveBeenCalledWith('gateway 401 auth');
    expect(await setup(reply(403, { error: 'app', message: 'not enabled' })).provider.answer('q')).toEqual({ kind: 'off' });
    // Other refusals stay errors.
    expect((await setup(reply(403, 'Forbidden')).provider.answer('q')).kind).toBe('error');
    expect((await setup(reply(403, { error: 'origin' })).provider.answer('q')).kind).toBe('error');
    expect((await setup(reply(500, { error: 'app' })).provider.answer('q')).kind).toBe('error');
  });

  it('logs errors by status only, never the question', async () => {
    const { provider, log } = setup(reply(400, { error: 'model not allowed' }));
    expect(await provider.answer('secret question')).toEqual({ kind: 'error', message: 'gateway 400' });
    expect(log).toHaveBeenCalledWith('gateway 400 model not allowed');
    expect(JSON.stringify(log.mock.calls)).not.toContain('secret question');

    const other = setup(reply(502, 'not json'));
    expect(await other.provider.answer('q')).toEqual({ kind: 'error', message: 'gateway 502' });
    expect(other.log).toHaveBeenCalledWith('gateway 502 ');
    const notCap = setup(reply(429, { error: 'rate' }));
    expect((await notCap.provider.answer('q')).kind).toBe('error');
  });

  it('turns network failures and timeouts into errors', async () => {
    const net = setup(new TypeError('fetch failed'));
    expect(await net.provider.answer('q')).toEqual({ kind: 'error', message: 'network' });
    const slow = new Error('timed out');
    slow.name = 'TimeoutError';
    let clock = 1_000;
    const fetchFn = vi.fn<typeof fetch>(async () => {
      clock += 5_002;
      throw slow;
    });
    const log = vi.fn();
    const timed = gatewayProvider({ appKey: APP_KEY, fetch: fetchFn, log, now: () => clock });
    expect(await timed.answer('q', { timeoutMs: 5_000 })).toEqual({ kind: 'error', message: 'timeout' });
    expect(log).toHaveBeenCalledWith('gateway timeout after 5002 ms (limit 5000 ms)');
  });

  it('uses the time the handler gives it, else its own default (RLM.4)', async () => {
    const seen: number[] = [];
    const spy = vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms: number) => {
      seen.push(ms);
      return new AbortController().signal;
    });
    try {
      const { provider } = setup(reply(200, { content: [{ type: 'text', text: 'x' }], stop_reason: 'end_turn' }));
      await provider.answer('q', { timeoutMs: 4_321 });
      await provider.answer('q');
      expect(seen).toEqual([4_321, GATEWAY_TIMEOUT_MS]);
      expect(GATEWAY_TIMEOUT_MS).toBeLessThan(10_000);
    } finally {
      spy.mockRestore();
    }
  });

  it('gives siteverify 3 s at most (RLM.4)', async () => {
    expect(SITEVERIFY_TIMEOUT_MS).toBe(3_000);
  });

  it('is chosen only with a long enough app key', () => {
    expect(providerFromEnv({ LLM_PROVIDER: 'gateway', HINTWISE_APP_KEY: APP_KEY })).not.toBeNull();
    expect(providerFromEnv({ LLM_PROVIDER: 'gateway', HINTWISE_APP_KEY: 'short' })).toBeNull();
    expect(providerFromEnv({ LLM_PROVIDER: 'gateway' })).toBeNull();
  });
});

describe('turnstile', () => {
  it('verifies the token with the secret and the visitor\'s address', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => reply(200, { success: true, action: 'create-link', hostname: SITE_HOST }));
    const check = turnstileCheck('sec', fetchFn);
    expect(await check('tok', '203.0.113.9')).toBe(true);
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe(SITEVERIFY_URL);
    const form = init?.body as URLSearchParams;
    expect(form.get('secret')).toBe('sec');
    expect(form.get('response')).toBe('tok');
    expect(form.get('remoteip')).toBe('203.0.113.9');
  });

  it('accepts only a token solved for this action on this site (RLM.3)', async () => {
    const answer = (body: Record<string, unknown>) => turnstileCheck('sec', vi.fn<typeof fetch>(async () => reply(200, { success: true, ...body })));
    expect(TURNSTILE_ACTION).toBe('create-link');
    expect(SITE_HOST).toBe('letmeclaudethat.hintwise.org');
    expect(await answer({ action: 'create-link', hostname: 'letmeclaudethat.hintwise.org' })('tok')).toBe(true);
    expect(await answer({ action: 'create-link', hostname: 'LetMeClaudeThat.HintWise.org' })('tok')).toBe(true);
    // A sign-in token from the same widget, on this host or another HintWise host.
    expect(await answer({ action: 'sign-in', hostname: 'letmeclaudethat.hintwise.org' })('tok')).toBe(false);
    expect(await answer({ action: 'create-link', hostname: 'auth.hintwise.org' })('tok')).toBe(false);
    expect(await answer({ action: 'create-link', hostname: 'letmeclaudethat.hintwise.org.evil.example' })('tok')).toBe(false);
    expect(await answer({ action: 'create-link', hostname: 'localhost' })('tok')).toBe(false);
    expect(await answer({ action: 'create-link' })('tok')).toBe(false);
    expect(await answer({ hostname: 'letmeclaudethat.hintwise.org' })('tok')).toBe(false);
  });

  it('checks host and action on the real site, not with the fake provider', async () => {
    const solvedLocally = vi.fn<typeof fetch>(async () => reply(200, { success: true, action: '', hostname: 'example.com' }));
    vi.stubGlobal('fetch', solvedLocally);
    try {
      expect(await botCheckFromEnv({ TURNSTILE_SECRET: 's', LLM_PROVIDER: 'fake' })!('tok')).toBe(true);
      expect(await botCheckFromEnv({ TURNSTILE_SECRET: 's', LLM_PROVIDER: 'gateway' })!('tok')).toBe(false);
      expect(await botCheckFromEnv({ TURNSTILE_SECRET: 's' })!('tok')).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('fails closed', async () => {
    const no = turnstileCheck('sec', vi.fn<typeof fetch>(async () => reply(200, { success: false })));
    expect(await no('tok')).toBe(false);
    const broken = turnstileCheck('sec', vi.fn<typeof fetch>(async () => Promise.reject(new Error('down'))));
    expect(await broken('tok')).toBe(false);
    const never = vi.fn<typeof fetch>();
    const check = turnstileCheck('sec', never);
    expect(await check(undefined)).toBe(false);
    expect(await check('')).toBe(false);
    expect(await check('x'.repeat(3000))).toBe(false);
    expect(never).not.toHaveBeenCalled();
  });

  it('is required unless the site runs the fake provider', async () => {
    expect(botCheckFromEnv({ TURNSTILE_SECRET: 's' })).not.toBeNull();
    expect(botCheckFromEnv({ LLM_PROVIDER: 'fake' })).toBe(noBotCheck);
    expect(botCheckFromEnv({ LLM_PROVIDER: 'gateway' })).toBeNull();
    expect(await noBotCheck(undefined)).toBe(true);
  });
});
