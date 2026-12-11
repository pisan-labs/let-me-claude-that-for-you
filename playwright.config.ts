import { defineConfig } from '@playwright/test';
import { PUBLIC_ANON_KEY } from './netlify/functions/lib/gateway';

// The walkthrough runs against `vite preview`. The API (/api/clips) is faked
// with page.route in each test, so nothing reaches Netlify or a model. The
// build gets the platform's public Supabase values, as netlify.toml gives
// them, so the admin page has its sign-in; e2e/admin.spec.ts fakes the
// session and every call to auth.hintwise.org.
export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  use: { baseURL: 'http://localhost:4173' },
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: true,
    timeout: 120_000,
    env: { VITE_SUPABASE_URL: 'https://auth.hintwise.org', VITE_SUPABASE_ANON_KEY: PUBLIC_ANON_KEY },
  },
});
