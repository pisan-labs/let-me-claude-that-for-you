/** The Cloudflare Turnstile widget on the creator's page (explicit rendering). */

interface TurnstileApi {
  render(el: HTMLElement, options: Record<string, unknown>): string;
  reset(id?: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
    lmctTurnstileReady?: () => void;
  }
}

export const TURNSTILE_SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=lmctTurnstileReady';

export interface BotWidget {
  /** The current token, or undefined until the check passes (or after it expires). */
  token(): string | undefined;
  /** Tokens are single-use: call after every submission. */
  reset(): void;
}

export function mountTurnstile(container: HTMLElement, siteKey: string, win: Window = window): BotWidget {
  let token: string | undefined;
  let id: string | undefined;

  const render = () => {
    if (!win.turnstile || id !== undefined) return;
    id = win.turnstile.render(container, {
      sitekey: siteKey,
      action: 'create-link',
      theme: 'auto',
      callback: (t: string) => {
        token = t;
      },
      'expired-callback': () => {
        token = undefined;
      },
      'error-callback': () => {
        token = undefined;
      },
    });
  };

  if (win.turnstile) {
    render();
  } else {
    // Chain, so a second widget mounted before the script loads keeps the first.
    const previous = win.lmctTurnstileReady;
    win.lmctTurnstileReady = () => {
      previous?.();
      render();
    };
    const doc = win.document;
    if (!doc.querySelector(`script[src="${TURNSTILE_SCRIPT}"]`)) {
      const s = doc.createElement('script');
      s.src = TURNSTILE_SCRIPT;
      s.async = true;
      s.defer = true;
      doc.head.append(s);
    }
  }

  return {
    token: () => token,
    reset: () => {
      token = undefined;
      if (id !== undefined) win.turnstile?.reset(id);
    },
  };
}
