/** Wires the Netlify runtime (Blobs) to the admin API in lib/admin.ts; the checks are in lib/admin-auth.ts. */
import { getStore } from '@netlify/blobs';
import type { Config } from '@netlify/functions';
import { handleAdmin } from './lib/admin';
import { platformAdminAuth } from './lib/admin-auth';
import { PUBLIC_ANON_KEY } from './lib/gateway';
import { BlobsStore } from './lib/store';

// Public values only: the platform's Auth address and anon key. No secret.
const auth = platformAdminAuth({ anonKey: PUBLIC_ANON_KEY });

export default async (req: Request): Promise<Response> => {
  const store = new BlobsStore(getStore({ name: 'clips', consistency: 'strong' }));
  return handleAdmin(req, { store, auth });
};

export const config: Config = {
  path: ['/api/admin/clips', '/api/admin/clips/:code'],
};
