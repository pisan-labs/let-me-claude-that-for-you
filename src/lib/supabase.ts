/**
 * The Supabase client for this app (claude-built-apps docs/platform.md,
 * section 1), copied from platform/templates/app/src/lib/supabase.ts with
 * SLUG replaced. Only the admin page (/admin) uses it, for the HintWise
 * sign-in; the public pages never load it.
 *
 * APP_SLUG is the app's sign-in label and its row in platform.llm_apps.
 * APP_SCHEMA follows the template's naming, but this app has no schema of
 * its own: links live in Netlify Blobs, and the client only calls the
 * platform's own functions (ensure_profile).
 *
 * The public URL and anon key come from import.meta.env (VITE_SUPABASE_URL,
 * VITE_SUPABASE_ANON_KEY; set in netlify.toml, public by design). Without
 * them the admin page says sign-in is not set up, so tests never touch the
 * network.
 */
import { createClient } from '@supabase/supabase-js';

export const APP_SLUG = 'letmeclaudethat';
export const APP_SCHEMA = 'app_letmeclaudethat';

export interface SupabaseEnv {
  url: string;
  anonKey: string;
}

/** The public client values, or null when the build has none. */
export function supabaseEnv(env: Record<string, unknown> = import.meta.env): SupabaseEnv | null {
  const url = env.VITE_SUPABASE_URL;
  const anonKey = env.VITE_SUPABASE_ANON_KEY;
  return typeof url === 'string' && url && typeof anonKey === 'string' && anonKey ? { url, anonKey } : null;
}

export function hasSupabase(): boolean {
  return supabaseEnv() !== null;
}

/**
 * PKCE: sign-in returns ?code= in the query instead of tokens in the #hash
 * (safer, and it leaves hash routes alone). A magic link must then be opened
 * in the browser that asked for it.
 */
export const CLIENT_OPTIONS = { db: { schema: APP_SCHEMA }, auth: { flowType: 'pkce' as const } };

function makeClient(url: string, anonKey: string) {
  return createClient(url, anonKey, CLIENT_OPTIONS);
}

/** The app's client type: a SupabaseClient bound to APP_SCHEMA. */
export type AppClient = ReturnType<typeof makeClient>;

let client: AppClient | null = null;

/** One client per page, scoped to the app's schema. Throws when the env is missing. */
export function getSupabase(): AppClient {
  if (client) return client;
  const env = supabaseEnv();
  if (!env) {
    throw new Error('Supabase is not configured: set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (values in platform/supabase.json).');
  }
  client = makeClient(env.url, env.anonKey);
  return client;
}

/** Tests only: forget the cached client. */
export function resetSupabase(): void {
  client = null;
}
