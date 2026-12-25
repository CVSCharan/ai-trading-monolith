import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright smoke E2E for the web app.
 *
 * These specs are intentionally backend-free: they exercise app boot, routing
 * guards and the auth entry flow against the Vite dev server only. On this
 * machine the browser cache lives off the system disk, so run with:
 *
 *   PLAYWRIGHT_BROWSERS_PATH="/Volumes/CVS Sandisk 1TB SkyBlue/.playwright-browsers" bun run test:e2e
 */
export default defineConfig({
  testDir: './e2e',
  // Named *.e2e.ts (not *.spec.ts) so Bun's unit runner never discovers them.
  testMatch: '**/*.e2e.ts',
  // Serial execution avoids parallel cold-Vite compile timeouts and Better Auth MAX_ACTIVE_SESSIONS=3 collisions.
  fullyParallel: false,
  workers: 1,
  // Vite compiles routes on demand; give cold parallel workers room to settle.
  expect: { timeout: 15_000 },
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 2 : 0,
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'bun run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env['CI'],
    timeout: 60_000,
  },
});
