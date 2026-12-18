import { expect, test } from '@playwright/test';

test.describe('auth entry flow (frontend only)', () => {
  test('login page boots with the email step and demo shortcut', async ({ page }) => {
    await page.goto('/login');

    await expect(page.getByRole('heading', { name: 'AI Trader' })).toBeVisible();
    await expect(page.getByLabel('Work Email')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Fill Demo Credentials' })).toBeVisible();
  });

  test('demo shortcut fills credentials and advances to the password step', async ({ page }) => {
    await page.goto('/login');

    await page.getByRole('button', { name: 'Fill Demo Credentials' }).click();

    // The demo shortcut advances straight to the password step (email field unmounts).
    const password = page.getByPlaceholder('••••••••');
    await expect(password).toBeVisible();
    await expect(password).toHaveValue('Demo@2025');
    await expect(page.getByRole('button', { name: 'Show password' })).toBeVisible();
  });

  test('password visibility toggle keeps the field accessible', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Fill Demo Credentials' }).click();

    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(page.getByRole('button', { name: 'Hide password' })).toBeVisible();
  });

  test('forgot-password page renders and links back to login', async ({ page }) => {
    await page.goto('/forgot-password');

    await expect(page.getByRole('heading', { name: 'Reset Password' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send Reset Link' })).toBeVisible();

    await page.getByRole('link', { name: 'Back to login' }).click();
    await expect(page).toHaveURL(/\/login$/);
  });
});
