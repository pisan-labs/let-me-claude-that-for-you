import { CODE_ALPHABET, CODE_LENGTH } from '../../../src/shared/clip';

/** A link code: CODE_LENGTH characters, uniform over the alphabet (rejection sampling). */
type Fill = (a: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer>;

export function randomCode(getRandom: Fill = (a) => crypto.getRandomValues(a)): string {
  const n = CODE_ALPHABET.length; // 62
  const limit = 256 - (256 % n); // 248: bytes at or above it would bias the result
  let out = '';
  while (out.length < CODE_LENGTH) {
    for (const b of getRandom(new Uint8Array(CODE_LENGTH * 2))) {
      if (b < limit) out += CODE_ALPHABET[b % n];
      if (out.length === CODE_LENGTH) break;
    }
  }
  return out;
}

/** A delete token: 24 random bytes, base64url. Only its sha256 is stored. */
export function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export async function sha256Hex(s: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
