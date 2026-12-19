import { expect, test } from '@playwright/test';

test.describe('routing guards', () => {
  for (const path of ['/', '/desk', '/bot', '/settings/risk']) {
    test(`unauthenticated visit to ${path} lands on login`, async ({ page }) => {
      await page.goto(path);
      // AuthGuard redirects to /login once the session probe settles (no backend here).
      await expect(page).toHaveURL(/\/login$/, { timeout: 15_000 });
      await expect(page.getByLabel('Work Email')).toBeVisible();
    });
  }

  test('unknown routes are guarded too', async ({ page }) => {
    await page.goto('/definitely-not-a-page');
    await expect(page).toHaveURL(/\/login$/, { timeout: 15_000 });
  });
});
