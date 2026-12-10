import { defineConfig } from '@playwright/test';

// The walkthrough runs against `vite preview`. The API (/api/clips) is faked
// with page.route in each test, so nothing reaches Netlify or a model.
export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  use: { baseURL: 'http://localhost:4173' },
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
