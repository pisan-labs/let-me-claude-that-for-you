import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // jsdom gives localStorage only to a page with a real origin.
    environmentOptions: { jsdom: { url: 'http://localhost/' } },
    include: ['test/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text'],
      include: ['src/**/*.ts', 'netlify/functions/lib/**/*.ts'],
      // src/main.ts and src/admin.ts only route; clips.mts and admin.mts only
      // wire the Netlify runtime to lib/handler.ts and lib/admin.ts. The
      // entries are exercised by the Playwright specs.
      exclude: ['src/main.ts', 'src/admin.ts', 'src/**/*.d.ts'],
      thresholds: { statements: 85, branches: 85, functions: 85, lines: 85 },
    },
  },
});
