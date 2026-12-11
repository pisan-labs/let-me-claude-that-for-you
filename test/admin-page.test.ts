import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { ADMIN_CSP, CSP, FOOTER_STYLE_CSP, GOOGLE_G_STYLE_ATTRS_CSP, SIGN_IN_STYLE_CSP, THEME_INIT_CSP } from '../csp';
import { SIGN_IN_CSS } from '../src/lib/signin-styles';
import { adminRewrite } from '../vite.config';

const admin = readFileSync('admin.html', 'utf8');
const index = readFileSync('index.html', 'utf8');
const sha256hex = (s: string) => createHash('sha256').update(s).digest('hex');
const cspHash = (s: string) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`;
const footerOf = (html: string) => html.slice(html.indexOf('<site-footer data-site-footer>'), html.indexOf('</site-footer>') + '</site-footer>'.length);
const directive = (csp: string, name: string) => csp.split('; ').find((d) => d.startsWith(`${name} `))?.slice(name.length + 1).split(' ') ?? [];

describe('admin.html (the /admin page)', () => {
  it('carries the same HintWise footer once, last in <body>, outside #main', () => {
    expect(admin.split('data-site-footer').length - 1).toBe(1);
    // test/hintwise.test.ts pins index.html's copy by sha256; this one is byte for byte the same.
    expect(sha256hex(footerOf(admin))).toBe(sha256hex(footerOf(index)));
    expect(admin.indexOf('<site-footer')).toBeGreaterThan(admin.indexOf('<main id="main"></main>'));
    expect(admin.slice(admin.indexOf('</site-footer>') + '</site-footer>'.length).trim()).toBe('</body>\n</html>');
  });

  it('starts <head> with the theme snippet, and has the switch before sign-in in the header', () => {
    const head = admin.slice(admin.indexOf('<head>') + '<head>'.length).trimStart();
    const snippet = index.slice(index.indexOf('<script>'), index.indexOf('</script>') + '</script>'.length);
    expect(head.startsWith(snippet)).toBe(true);
    expect(admin.match(/<script>/g)).toHaveLength(1);
    expect(admin.indexOf('<hw-theme-toggle></hw-theme-toggle>')).toBeLessThan(admin.indexOf('<div id="signin"'));
  });

  it('is kept out of search engines and counted like the other pages', () => {
    expect(admin).toContain('<meta name="robots" content="noindex, nofollow" />');
    expect(admin).toContain('<script defer src="/hw-events.js" data-app="letmeclaudethat" data-mask="/c/"></script>');
    // Not in robots.txt: a crawler kept out would never see the noindex (review RAP.5).
    expect(readFileSync('public/robots.txt', 'utf8')).not.toContain('/admin');
  });

  it('loads its own entry, which loads the switch before the stylesheets', () => {
    expect(admin).toContain('<script type="module" src="/src/admin.ts"></script>');
    const entry = readFileSync('src/admin.ts', 'utf8');
    const sw = entry.indexOf("import './lib/hw-theme.js'");
    expect(sw).toBeGreaterThanOrEqual(0);
    expect(entry.indexOf("import './styles.css'")).toBeGreaterThan(sw);
    expect(entry.indexOf("import './admin.css'")).toBeGreaterThan(sw);
  });
});

describe('the admin page CSP', () => {
  it('allows the sign-in panel style and the two style attributes of Google\'s G by hash', () => {
    expect(cspHash(SIGN_IN_CSS)).toBe(SIGN_IN_STYLE_CSP);
    const svg = readFileSync('src/lib/google-g-light.svg', 'utf8');
    const attrs = [...new Set([...svg.matchAll(/ style="([^"]*)"/g)].map((m) => m[1]))];
    expect(attrs.map(cspHash)).toEqual([...GOOGLE_G_STYLE_ATTRS_CSP]);
    expect(directive(ADMIN_CSP, 'style-src')).toEqual(["'self'", FOOTER_STYLE_CSP, SIGN_IN_STYLE_CSP, "'unsafe-hashes'", ...GOOGLE_G_STYLE_ATTRS_CSP]);
  });

  it('is otherwise the public policy, without Anthropic, and with nothing unsafe-inline or eval', () => {
    for (const name of ['default-src', 'script-src', 'img-src', 'frame-src', 'base-uri', 'form-action', 'object-src']) {
      expect(directive(ADMIN_CSP, name), name).toEqual(directive(CSP, name));
    }
    expect(directive(ADMIN_CSP, 'connect-src')).toEqual(["'self'", 'https://auth.hintwise.org']);
    expect(directive(ADMIN_CSP, 'script-src')).toContain(THEME_INIT_CSP);
    expect(ADMIN_CSP).not.toContain('unsafe-inline');
    expect(ADMIN_CSP).not.toContain('unsafe-eval');
  });

  it('leaves the public pages\' policy as it was', () => {
    expect(CSP).toBe(
      "default-src 'self'; script-src 'self' 'sha256-GhyjaPQKUCt6Zif2GMbTG7M6cUY6iW77/obk7CBvquk=' https://challenges.cloudflare.com; " +
        "style-src 'self' 'sha256-4VDViIffTKl8oDDJg58VHCVBOHSQm7GPM7eZ1fAKuzc='; img-src 'self' data:; " +
        "connect-src 'self' https://auth.hintwise.org https://api.anthropic.com; frame-src https://challenges.cloudflare.com; " +
        "base-uri 'none'; form-action 'self'; object-src 'none'",
    );
  });
});

describe('netlify.toml and the dev servers for /admin', () => {
  const toml = readFileSync('netlify.toml', 'utf8');

  it('serves /admin from admin.html and keeps it and its API out of search', () => {
    expect(toml).toMatch(/from = "\/admin"\s+to = "\/admin.html"\s+status = 200/);
    expect(toml).toMatch(/for = "\/admin"\s+\[headers.values\]\s+X-Robots-Tag = "noindex, nofollow"/);
    expect(toml).toMatch(/for = "\/admin.html"\s+\[headers.values\]\s+X-Robots-Tag = "noindex, nofollow"/);
    expect(toml).toMatch(/for = "\/api\/admin\/\*"\s+\[headers.values\]\s+X-Robots-Tag = "noindex"/);
  });

  it('builds with the platform\'s public Supabase values', () => {
    const supabase = (name: string) => new RegExp(`${name} = "([^"]+)"`).exec(toml)?.[1];
    expect(supabase('VITE_SUPABASE_URL')).toBe('https://auth.hintwise.org');
    expect(supabase('VITE_SUPABASE_ANON_KEY')).toMatch(/^eyJ/);
  });

  it('rewrites /admin to admin.html under vite and vite preview, keeping the query', () => {
    const go = (url: string) => {
      const req = { url } as { url?: string };
      const next = vi.fn();
      adminRewrite(req as never, {} as never, next);
      expect(next).toHaveBeenCalled();
      return req.url;
    };
    expect(go('/admin')).toBe('/admin.html');
    expect(go('/admin/')).toBe('/admin.html');
    expect(go('/admin?code=abc')).toBe('/admin.html?code=abc');
    expect(go('/administrator')).toBe('/administrator');
    expect(go('/c/Ab3dE5gH')).toBe('/c/Ab3dE5gH');
  });
});

describe('the privacy text', () => {
  it('says the site\'s owner can see the questions and answers in links', () => {
    expect(index).toContain('<p>The site’s owner can see the questions and answers in all links, and can delete any link.</p>');
  });
});
