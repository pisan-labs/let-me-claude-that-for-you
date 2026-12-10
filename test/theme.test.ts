import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Pinned values from claude-built-apps platform/src/theme/README.md ("The values").
const HW_THEME_SHA256 = '8e78682bb6c0f0a30c20687122363ec3a5bf020df14faaa5235a99d065d71d9c';
const THEME_INIT_SNIPPET =
  "<script>(function(){var t;try{t=localStorage.getItem('hw-theme')}catch{}if(t!=='light'&&t!=='dark')t=window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.setAttribute('data-theme',t)})();</script>";

describe('the HintWise theme switch', () => {
  it('hw-theme.js is the unchanged copy', () => {
    const sha = createHash('sha256').update(readFileSync('src/lib/hw-theme.js')).digest('hex');
    expect(sha).toBe(HW_THEME_SHA256);
  });

  it('the head snippet comes first in <head>, before any stylesheet', () => {
    const html = readFileSync('index.html', 'utf8');
    const head = html.slice(html.indexOf('<head>') + '<head>'.length).trimStart();
    expect(head.startsWith(THEME_INIT_SNIPPET)).toBe(true);
    expect(html).toContain('<hw-theme-toggle></hw-theme-toggle>');
  });

  it('main.ts imports the switch before the stylesheet', () => {
    const main = readFileSync('src/main.ts', 'utf8');
    const sw = main.indexOf("import './lib/hw-theme.js'");
    const css = main.indexOf("import './styles.css'");
    expect(sw).toBeGreaterThanOrEqual(0);
    expect(css).toBeGreaterThan(sw);
  });
});
