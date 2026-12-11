/**
 * Answers on the owner's allowance, through the HintWise LLM gateway in its
 * anonymous-visitor mode (claude-built-apps docs/new-app-guide.md, section 7;
 * platform/src/gateway/anon.ts). The owner's Anthropic key stays in the
 * gateway: this app holds only its own app key, whose sha256 the gateway
 * knows. Caps, the model allow-list and max_tokens are enforced there.
 */
import { ANSWER_MODEL, answerRequest, answerText } from '../../../src/shared/answer';
import type { AnswerProvider, AnswerResult } from './provider';

export const GATEWAY_URL = 'https://auth.hintwise.org/functions/v1/llm-gateway';
/** The app's row in platform.llm_apps. */
export const APP_SLUG = 'letmeclaudethat';
/** The platform's public anon key: public by design (claude-built-apps platform/supabase.json). */
export const PUBLIC_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFya3R4bHJseWNlZmZ5b3pkd2hxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY4ODEwMTAsImV4cCI6MjA5MjQ1NzAxMH0.Vuku-irT3kAHZYibK23q6dpyOEqV_Eg5zB78I3dyshE';
/** The gateway refuses shorter app keys (anon.ts MIN_KEY_CHARS). */
export const MIN_APP_KEY_CHARS = 32;
/**
 * Used only when the caller names no time. The handler passes what is left
 * of its budget (handler.ts, FUNCTION_BUDGET_MS, 9 s by default), less
 * siteverify's 3 s at most, less 1 s kept for the store. RLM.4.
 */
export const GATEWAY_TIMEOUT_MS = 5_000;

export interface GatewayOptions {
  appKey: string;
  url?: string;
  anonKey?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  log?: (message: string) => void;
  /** Milliseconds, for the time a timed-out call took. */
  now?: () => number;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

export function gatewayProvider(o: GatewayOptions): AnswerProvider {
  const send = o.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const log = o.log ?? ((m: string) => console.error(m));
  return {
    async answer(question, options = {}): Promise<AnswerResult> {
      const now = o.now ?? Date.now;
      const limit = options.timeoutMs ?? o.timeoutMs ?? GATEWAY_TIMEOUT_MS;
      const started = now();
      let res: Response;
      try {
        res = await send(o.url ?? GATEWAY_URL, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${o.anonKey ?? PUBLIC_ANON_KEY}`,
            'x-hintwise-app-key': o.appKey,
          },
          body: JSON.stringify({ app: APP_SLUG, ...answerRequest(question) }),
          signal: AbortSignal.timeout(limit),
        });
      } catch (err) {
        const why = err instanceof Error && err.name === 'TimeoutError' ? 'timeout' : 'network';
        // The gateway may still finish, and charge, a call this side gave up on.
        log(why === 'timeout' ? `gateway timeout after ${now() - started} ms (limit ${limit} ms)` : `gateway ${why}`);
        return { kind: 'error', message: why };
      }

      let body: unknown = null;
      try {
        body = await res.json();
      } catch {
        // not JSON: handled by the status checks below
      }
      if (res.status === 429 && isObject(body) && body.error === 'cap') {
        return {
          kind: 'cap',
          scope: typeof body.scope === 'string' ? body.scope : 'app-day',
          resetsAt: typeof body.resets_at === 'string' ? body.resets_at : '',
        };
      }
      if (!res.ok) {
        // Status and the gateway's error word only: never the question or a key.
        const word = isObject(body) && typeof body.error === 'string' ? body.error.slice(0, 120) : '';
        log(`gateway ${res.status} ${word}`);
        // 401 auth: the app key is not (yet) known, before anon-setup or after
        // anon-off; 403 app: the kill switch. Retrying will not help (RLM.5).
        if ((res.status === 401 && word === 'auth') || (res.status === 403 && word === 'app')) return { kind: 'off' };
        return { kind: 'error', message: `gateway ${res.status}` };
      }
      const t = answerText(body);
      if (t.refused) return { kind: 'refused' };
      const model = isObject(body) && typeof body.model === 'string' ? body.model : ANSWER_MODEL;
      return { kind: 'ok', text: t.text, model, truncated: t.truncated };
    },
  };
}
