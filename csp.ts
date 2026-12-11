/**
 * The pages' Content-Security-Policy, added to the built HTML as a <meta>
 * tag (vite.config.ts), so `vite dev` keeps working. What a meta tag cannot
 * carry (frame-ancestors) is a header in netlify.toml.
 *
 * Hashes, each checked against its file by the tests:
 * - THEME_INIT_CSP: the HintWise theme snippet, inline at the top of <head>;
 * - FOOTER_STYLE_CSP: the <style> inside the HintWise footer's shadow root;
 * - SIGN_IN_STYLE_CSP: the sign-in panel's one <style> block
 *   (src/lib/signin-styles.ts, added by mountSignIn), admin page only;
 * - GOOGLE_G_STYLE_ATTRS_CSP: the two style attributes inside Google's G
 *   (src/lib/google-g-light.svg, unmodified as Google's branding rules ask),
 *   allowed by hash with 'unsafe-hashes', admin page only.
 *
 * CSP is the public pages' policy (index.html), unchanged by the admin
 * panel. ADMIN_CSP is admin.html's: the same, plus only what the HintWise
 * sign-in needs (the three style hashes above), and without Anthropic, which
 * the admin page never calls.
 */
export const THEME_INIT_CSP = "'sha256-GhyjaPQKUCt6Zif2GMbTG7M6cUY6iW77/obk7CBvquk='";
export const FOOTER_STYLE_CSP = "'sha256-4VDViIffTKl8oDDJg58VHCVBOHSQm7GPM7eZ1fAKuzc='";
export const SIGN_IN_STYLE_CSP = "'sha256-riDx+e8PuqEqVZnqIQJuEdyilsR6UvNLZlmo1dcUBUQ='";
export const GOOGLE_G_STYLE_ATTRS_CSP = [
  "'sha256-QIjW/+aUzfg58HcITJNHkkCTGmLovNUIQbL+Zq2TsIE='",
  "'sha256-2LBff+ZJlJxkM8SFdDjtw2nmc28qZvirrWOZ1lfthg8='",
] as const;

const TURNSTILE = 'https://challenges.cloudflare.com';

export const CSP = [
  "default-src 'self'",
  `script-src 'self' ${THEME_INIT_CSP} ${TURNSTILE}`,
  `style-src 'self' ${FOOTER_STYLE_CSP}`,
  "img-src 'self' data:",
  // auth.hintwise.org: the HintWise analytics beacon. api.anthropic.com: own-key answers.
  "connect-src 'self' https://auth.hintwise.org https://api.anthropic.com",
  `frame-src ${TURNSTILE}`,
  "base-uri 'none'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');

export const ADMIN_CSP = [
  "default-src 'self'",
  // Turnstile: the sign-in panel's check, when sign-in-link asks for one.
  `script-src 'self' ${THEME_INIT_CSP} ${TURNSTILE}`,
  `style-src 'self' ${FOOTER_STYLE_CSP} ${SIGN_IN_STYLE_CSP} 'unsafe-hashes' ${GOOGLE_G_STYLE_ATTRS_CSP.join(' ')}`,
  "img-src 'self' data:",
  // auth.hintwise.org: sign-in (Supabase Auth, sign-in-link, delete-account) and the analytics beacon.
  "connect-src 'self' https://auth.hintwise.org",
  `frame-src ${TURNSTILE}`,
  "base-uri 'none'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');
