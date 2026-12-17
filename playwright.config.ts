import { defineConfig } from '@playwright/test';

/* Starts a local MQTT broker and a dev server pointed at it, with votes kept in memory instead of ClickHouse.
   YouTube is replaced by tests/e2e/fake-youtube.js. */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  fullyParallel: true,
  reporter: 'list',
  use: { baseURL: 'http://localhost:5199' },
  webServer: [
    { command: 'node tests/e2e/broker.mjs', port: 18830, env: { BROKER_PORT: '18830' }, reuseExistingServer: false },
    { command: 'npx vite --port 5199 --strictPort --bypass-lock', port: 5199, env: { VITE_BROKERS: 'ws://localhost:18830', VAR_STORE: process.env.VAR_STORE ?? 'memory' }, reuseExistingServer: false },
  ],
});
