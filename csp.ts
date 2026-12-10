/**
 * The page's Content-Security-Policy, added to the built index.html as a
 * <meta> tag (vite.config.ts), so `vite dev` keeps working. What a meta tag
 * cannot carry (frame-ancestors) is a header in netlify.toml.
 *
 * Hashes, both checked against the files by test/hintwise.test.ts:
 * - THEME_INIT_CSP: the HintWise theme snippet, inline at the top of <head>;
 * - FOOTER_STYLE_CSP: the <style> inside the HintWise footer's shadow root.
 */
export const THEME_INIT_CSP = "'sha256-GhyjaPQKUCt6Zif2GMbTG7M6cUY6iW77/obk7CBvquk='";
export const FOOTER_STYLE_CSP = "'sha256-4VDViIffTKl8oDDJg58VHCVBOHSQm7GPM7eZ1fAKuzc='";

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
