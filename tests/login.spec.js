const { test, expect } = require('@playwright/test');

test.describe('Login functionality', () => {
  test('Successful login navigates to dashboard', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Welcome Back' })).toBeVisible();
    await page.waitForTimeout(1500);

    await page.getByPlaceholder('developer').fill('testuser');
    await page.getByPlaceholder('••••••••').fill('password123');
    await expect(page.getByPlaceholder('developer')).toHaveValue('testuser');
    
    await page.getByRole('button', { name: 'Sign In' }).click();

    await expect(page.getByText('Create Room')).toBeVisible({ timeout: 10000 });
    await expect(page).toHaveURL(/.*\/$/);
  });

  test('Invalid login shows error message', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Welcome Back' })).toBeVisible();
    await page.waitForTimeout(1500);

    await page.getByPlaceholder('developer').fill('wronguser');
    await page.getByPlaceholder('••••••••').fill('wrongpassword');
    await expect(page.getByPlaceholder('developer')).toHaveValue('wronguser');
    
    await page.getByRole('button', { name: 'Sign In' }).click();

    const errorElement = page.locator('.text-\\[\\#FF4D8D\\]');
    await expect(errorElement).toBeVisible({ timeout: 10000 });
  });
});
