import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright smoke config for Canvas V2. It runs the built Hono server rather
 * than the split Vite/Hono dev pair so browser tests exercise the embedded app
 * entrypoint used in Railway-style deployments.
 */
export default defineConfig({
  expect: {
    timeout: 10_000,
  },
  forbidOnly: Boolean(process.env.CI),
  fullyParallel: false,
  maxFailures: process.env.CI ? undefined : 3,
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  reporter: process.env.CI ? 'dot' : 'list',
  testDir: './tests/e2e',
  timeout: 90_000,
  use: {
    baseURL: 'http://127.0.0.1:3150',
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'HOST=127.0.0.1 PORT=3150 AUTH_CALLBACK=http://127.0.0.1:3150/api/auth/callback CANVAS_V2_DEV_STORE_HASH=e2esmoke CANVAS_V2_TARGET_ADAPTER=fixture CANVAS_V2_STORAGE_ADAPTER=memory DATABASE_URL= pnpm --filter @arcane/canvas-v2 start:hono',
    reuseExistingServer: true,
    timeout: 120_000,
    url: 'http://127.0.0.1:3150',
  },
  workers: 1,
});
