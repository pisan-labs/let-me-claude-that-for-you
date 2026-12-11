import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isInvisible } from '../src/shared/text';

// The app strips invisible characters from what people send; its own source
// must not hold any either. Tests build such characters from code points
// (String.fromCodePoint), never as literals.
const ROOTS = ['src', 'test', 'netlify', 'e2e', 'index.html', 'admin.html'];
const EXT = /\.(ts|mts|js|html|css|md)$/;

function files(path: string): string[] {
  if (statSync(path).isFile()) return [path];
  return readdirSync(path).flatMap((name) => files(join(path, name)));
}

describe('source hygiene', () => {
  it('no source file holds a literal invisible character', () => {
    const hits: string[] = [];
    for (const f of ROOTS.flatMap(files).filter((f) => EXT.test(f))) {
      readFileSync(f, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          for (const ch of line) {
            if (ch !== '\t' && isInvisible(ch.codePointAt(0) ?? 0)) {
              hits.push(`${f}:${i + 1} U+${(ch.codePointAt(0) ?? 0).toString(16).toUpperCase()}`);
            }
          }
        });
    }
    expect(hits).toEqual([]);
  });
});
