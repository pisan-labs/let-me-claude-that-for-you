import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const PLATFORM_SITE_KEY = '0x4AAAAAAF7YqIR2_9E_hu1x';

/** The string keys of each [table] in netlify.toml; enough TOML for this file. */
function tables(toml: string): Map<string, Record<string, string>> {
  const out = new Map<string, Record<string, string>>();
  let current: Record<string, string> | null = null;
  for (const raw of toml.split('\n')) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    const head = /^\[([^[\]]+)\]$/.exec(line);
    if (head) {
      current = out.get(head[1]) ?? {};
      out.set(head[1], current);
      continue;
    }
    if (line.startsWith('[[')) {
      current = null; // arrays of tables (redirects, headers) are not read here
      continue;
    }
    const kv = /^([A-Za-z0-9_.-]+)\s*=\s*"([^"]*)"$/.exec(line);
    if (kv && current) current[kv[1]] = kv[2];
  }
  return out;
}

describe('netlify.toml (acceptance F1)', () => {
  const config = tables(readFileSync(new URL('../netlify.toml', import.meta.url), 'utf8'));

  it('builds production with the platform Turnstile site key', () => {
    expect(config.get('build.environment')?.VITE_TURNSTILE_SITE_KEY).toBe(PLATFORM_SITE_KEY);
  });

  it('gives `netlify dev` an empty key: no widget on localhost, where Cloudflare refuses the platform key', () => {
    expect(config.get('context.dev.environment')).toEqual({ VITE_TURNSTILE_SITE_KEY: '' });
  });

  it('lets no deploy context override the key (production, deploy previews and branch deploys inherit it)', () => {
    const overriding = [...config.entries()]
      .filter(([name, values]) => name.startsWith('context.') && 'VITE_TURNSTILE_SITE_KEY' in values)
      .map(([name]) => name);
    expect(overriding).toEqual(['context.dev.environment']);
  });

  it('reads the table syntax it relies on', () => {
    const t = tables('[a]\n  K = "v"\n# c\n[[r]]\n  K = "x"\n[a.b]\nK = ""\n');
    expect(t.get('a')).toEqual({ K: 'v' });
    expect(t.get('a.b')).toEqual({ K: '' });
    expect(t.has('r')).toBe(false);
  });
});

describe('the page without a site key', () => {
  it('mounts no bot widget when the key is empty, as under `netlify dev`', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    expect(main).toMatch(/mountBot: siteKey \? \(el\) => mountTurnstile\(el, siteKey\) : null/);
  });
});
