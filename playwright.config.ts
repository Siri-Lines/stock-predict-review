import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests: a real browser against a real Next server against the real
 * local database.
 *
 * Deliberately one worker. Every test signs up its own account, GoTrue rate
 * limits sign-ups, and the point of this suite is to prove the frozen-write path
 * works end to end — not to run in parallel. Speed comes from there being one
 * test, not from concurrency.
 *
 * Locally it reuses a dev server if one is already listening, so `npm run dev`
 * in another terminal is not fought over. In CI it runs the production build,
 * because that is what the deployment will be.
 */
const PORT = 3000;
/**
 * `localhost`, not `127.0.0.1`: Next's dev server treats the two as different
 * origins and blocks its own dev resources (HMR, and in Turbopack the client
 * runtime) when the browser asks from the other one.
 */
const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results',
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },

  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]]
    : [['list']],

  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },

  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],

  webServer: {
    command: process.env.CI ? 'npm run start' : 'npm run dev',
    url: `${BASE_URL}/login`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    stdout: 'pipe',
    stderr: 'pipe',
  },
});
