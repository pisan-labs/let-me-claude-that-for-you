import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CSP, FOOTER_STYLE_CSP, THEME_INIT_CSP } from '../csp';

// Values from claude-built-apps (origin/main, 10 December 2026):
// footerHtml('letmeclaudethat') from scripts/site-footer.mjs, and
// platform/src/analytics/hw-events.js. A footer change by the owner means
// regenerating the copy and these pins (docs/new-app-guide.md, section 6).
const FOOTER_SHA256 = 'ffbcb5fcd9ff3605e0dff73f1c0553325124dc105f60668e137a5a1840396738';
const HW_EVENTS_SHA256 = '60a5d0f1b298e7e2d9f2d64108bdc6a4543488d6abb60d5f3cb6506d20eba9ff';

const html = readFileSync('index.html', 'utf8');
const sha256hex = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');
const cspHash = (s: string) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`;

describe('HintWise footer', () => {
  const start = html.indexOf('<site-footer data-site-footer>');
  const end = html.indexOf('</site-footer>') + '</site-footer>'.length;
  const footer = html.slice(start, end);

  it('appears once, byte for byte, in the HTML the server sends, outside #main', () => {
    expect(html.split('data-site-footer').length - 1).toBe(1);
    expect(sha256hex(footer)).toBe(FOOTER_SHA256);
    expect(start).toBeGreaterThan(html.indexOf('<main id="main"></main>'));
    expect(html.slice(end).trim()).toBe('</body>\n</html>');
  });

  it('names this app in its email subject', () => {
    expect(footer).toContain('subject=Project%20idea%20(via%20letmeclaudethat)');
  });

  it('its style is allowed by the CSP hash', () => {
    const style = footer.slice(footer.indexOf('<style>') + '<style>'.length, footer.indexOf('</style>'));
    expect(cspHash(style)).toBe(FOOTER_STYLE_CSP);
    expect(CSP).toContain(FOOTER_STYLE_CSP);
  });
});

describe('HintWise analytics', () => {
  it('hw-events.js is the unchanged copy', () => {
    expect(sha256hex(readFileSync('public/hw-events.js'))).toBe(HW_EVENTS_SHA256);
  });

  it('is loaded in <head> for this app, masking link codes', () => {
    const head = html.slice(0, html.indexOf('</head>'));
    expect(head).toContain('<script defer src="/hw-events.js" data-app="letmeclaudethat" data-mask="/c/"></script>');
  });
});

describe('Content-Security-Policy', () => {
  it('allows the inline theme snippet by its hash, and nothing else inline', () => {
    const script = html.slice(html.indexOf('<script>') + '<script>'.length, html.indexOf('</script>'));
    expect(cspHash(script)).toBe(THEME_INIT_CSP);
    expect(CSP).toContain(`script-src 'self' ${THEME_INIT_CSP} https://challenges.cloudflare.com`);
    expect(CSP).not.toContain('unsafe-inline');
    expect(CSP).not.toContain('unsafe-eval');
    // One inline script only: the snippet. Everything else is a file.
    expect(html.match(/<script>/g)).toHaveLength(1);
  });

  it('lets the page reach only itself, the analytics beacon, Anthropic (own key) and Turnstile', () => {
    expect(CSP).toContain("connect-src 'self' https://auth.hintwise.org https://api.anthropic.com");
    expect(CSP).toContain('frame-src https://challenges.cloudflare.com');
    expect(CSP).toContain("object-src 'none'");
    expect(CSP).toContain("base-uri 'none'");
  });
});

describe('netlify.toml', () => {
  const toml = readFileSync('netlify.toml', 'utf8');

  it('sets the security headers and keeps link pages out of search engines', () => {
    expect(toml).toContain(`Content-Security-Policy = "frame-ancestors 'none'"`);
    expect(toml).toContain('Referrer-Policy = "strict-origin"');
    expect(toml).toContain('X-Content-Type-Options = "nosniff"');
    expect(toml).toMatch(/for = "\/c\/\*"\s+\[headers.values\]\s+X-Robots-Tag = "noindex"/);
    expect(readFileSync('public/robots.txt', 'utf8')).toContain('Disallow: /c/');
  });

  it('serves replay pages from the app shell and builds with the public Turnstile site key', () => {
    expect(toml).toMatch(/from = "\/c\/\*"\s+to = "\/index.html"\s+status = 200/);
    expect(toml).toContain('VITE_TURNSTILE_SITE_KEY = "0x4AAAAAAF7YqIR2_9E_hu1x"');
  });
});
