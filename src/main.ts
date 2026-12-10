// The theme switch first, so <hw-theme-toggle> is defined before the header is drawn.
import './lib/hw-theme.js';
import './styles.css';
import { makeApi } from './lib/api';
import { codeFromPath } from './lib/links';
import { mountTurnstile } from './lib/turnstile';
import { mountCreate } from './views/create';
import { mountReplay } from './views/replay';

const main = document.getElementById('main');
if (!main) throw new Error('index.html needs <main id="main">');

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Public by design; set at build time (netlify.toml). Empty locally: no bot check with the fake provider. */
const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;

const api = makeApi();
const code = codeFromPath(location.pathname);

if (code) {
  void mountReplay(main, code, {
    api,
    reducedMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  });
} else {
  mountCreate(main, {
    api,
    origin: location.origin,
    storage: safeStorage(),
    clipboard: navigator.clipboard ?? null,
    share: typeof navigator.share === 'function' ? (data) => navigator.share(data) : null,
    mountBot: siteKey ? (el) => mountTurnstile(el, siteKey) : null,
  });
}
