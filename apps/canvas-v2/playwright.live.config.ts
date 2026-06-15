import { defineConfig, devices } from '@playwright/test';
import { config as loadDotenv } from 'dotenv';

loadDotenv({ path: new URL('.env', import.meta.url) });

/**
 * Playwright config for live BigCommerce smoke tests. Unlike the fixture e2e
 * config, this never starts a local server; it targets an already-running app
 * through `CANVAS_V2_LIVE_BASE_URL` and authenticates with a supplied test
 * session cookie.
 */
export default defineConfig({
  expect: {
    timeout: 15_000,
  },
  forbidOnly: true,
  fullyParallel: false,
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  reporter: 'list',
  testDir: './tests/e2e-live',
  timeout: 90_000,
  use: {
    baseURL: process.env.CANVAS_V2_LIVE_BASE_URL ?? 'http://127.0.0.1:3050',
    trace: 'on-first-retry',
  },
  workers: 1,
});
