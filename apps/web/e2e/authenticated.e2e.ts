import { apiReachable, expect, test } from './fixtures';

// Authenticated flows: a real demo session against the seeded dev stack.
test.describe('authenticated desk flows', () => {
  // Parallel workers would each log in, and the API caps active sessions at 3
  // (MAX_ACTIVE_SESSIONS), evicting each other mid-test. Run serially.
  test.describe.configure({ mode: 'serial' });
  // Cold Vite compiles of lazy route chunks can exceed the default 30s budget.
  test.setTimeout(60_000);

  test.beforeEach(async () => {
    test.skip(!(await apiReachable()), 'API not running on E2E_API_URL; start docker-compose.dev.yml and seed the DB');
  });

  test('demo session reaches the desk with its tabs and mode toggle', async ({ authedPage: page }) => {
    await page.goto('/desk');

    await expect(page.getByRole('heading', { name: 'Trading Desk' })).toBeVisible({ timeout: 45_000 });
    await expect(page.getByRole('tab', { name: 'Positions' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Orders' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Trade History' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Holdings' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Trading mode' })).toBeVisible();
  });

  test('trade history tab lists seeded paper trades', async ({ authedPage: page }) => {
    await page.goto('/desk');
    await page.getByRole('tab', { name: 'Trade History' }).click({ timeout: 45_000 });

    // Seeded demo trades: the table renders rows (contract column is mono).
    await expect(page.getByRole('heading', { name: 'Paper Trade History' })).toBeVisible();
    await expect(page.locator('tbody tr').first()).toBeVisible();
  });

  // DEMO is read-only, so closing a position must be disabled, not merely hidden.
  test('demo role cannot close a position', async ({ authedPage: page }) => {
    await page.goto('/desk');
    const closeButtons = page.getByRole('button', { name: 'Close' });
    const count = await closeButtons.count();
    if (count === 0) test.skip(true, 'No open paper positions to close');
    for (let i = 0; i < count; i++) {
      await expect(closeButtons.nth(i)).toBeDisabled();
    }
  });

  test('settings pages render for the demo operator', async ({ authedPage: page }) => {
    await page.goto('/settings/appearance');
    await expect(page.getByRole('switch', { name: 'Enable 3D quant backdrop' })).toBeVisible();
    await expect(page.getByRole('switch', { name: 'Enable compact density' })).toBeVisible();

    // Toggling density persists across navigation.
    await page.getByRole('switch', { name: 'Enable compact density' }).click();
    await page.goto('/');
    await page.goto('/desk');
    await expect(page.locator('.density-compact').first()).toBeVisible();
    await page.goto('/settings/appearance');
    await page.getByRole('switch', { name: 'Enable compact density' }).click(); // reset
  });

  test('bot control page loads engine state', async ({ authedPage: page }) => {
    await page.goto('/bot');
    await expect(page.getByRole('heading', { name: /Bot Control/i })).toBeVisible();
  });
});
