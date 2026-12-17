import { defineConfig } from '@playwright/test';

/* Starts a dev server with votes and room state kept in memory instead of ClickHouse.
   YouTube is replaced by tests/e2e/fake-youtube.js. */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  fullyParallel: true,
  reporter: 'list',
  use: { baseURL: 'http://localhost:5199' },
  webServer: [
    { command: 'npx vite --port 5199 --strictPort --bypass-lock', port: 5199, env: { VAR_STORE: process.env.VAR_STORE ?? 'memory' }, reuseExistingServer: false },
  ],
});
