/** Wires the Netlify runtime (Blobs, env, client IP) to the pure handler in lib/handler.ts. */
import { getStore } from '@netlify/blobs';
import type { Config, Context } from '@netlify/functions';
import { randomCode, randomToken, sha256Hex } from './lib/codes';
import { handle, pathCode } from './lib/handler';
import { providerFromEnv } from './lib/provider';
import { BlobsStore } from './lib/store';
import { botCheckFromEnv } from './lib/turnstile';

export default async (req: Request, context: Context): Promise<Response> => {
  const env = Netlify.env.toObject();
  const store = new BlobsStore(getStore({ name: 'clips', consistency: 'strong' }));
  return handle(req, pathCode(req.url), {
    store,
    provider: providerFromEnv(env),
    botCheck: botCheckFromEnv(env),
    clientIp: context.ip,
    now: () => new Date(),
    randomCode: () => randomCode(),
    randomToken,
    sha256Hex,
  });
};

export const config: Config = {
  path: ['/api/clips', '/api/clips/:code'],
};
