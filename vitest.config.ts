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
      // main.ts only routes; clips.mts only wires the Netlify runtime to
      // handler.ts. Both are exercised by the Playwright walkthrough.
      exclude: ['src/main.ts', 'src/**/*.d.ts'],
      thresholds: { statements: 85, branches: 85, functions: 85, lines: 85 },
    },
  },
});
