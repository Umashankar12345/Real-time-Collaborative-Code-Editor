const { test, expect } = require('@playwright/test');

test.describe('Signup functionality', () => {
  test('Successful signup', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Welcome Back' })).toBeVisible();
    await page.waitForTimeout(1500);
    
    // Switch to create account mode
    await page.getByRole('button', { name: 'Create one' }).click();
    
    await expect(page.getByRole('heading', { name: 'Create Account' })).toBeVisible();

    // Fill in the details
    const uniqueId = Date.now();
    await page.getByPlaceholder('John Doe').fill(`Test User ${uniqueId}`);
    await page.getByPlaceholder('john@example.com').fill(`testuser${uniqueId}@example.com`);
    await page.getByPlaceholder('developer').fill(`testuser${uniqueId}`);
    
    const passwordInputs = page.locator('input[type="password"]');
    await passwordInputs.nth(0).fill('password123');
    await passwordInputs.nth(1).fill('password123');
    
    await page.getByRole('button', { name: 'Sign Up' }).click();

    // Verify it navigates to dashboard
    await expect(page.getByText('Create Room')).toBeVisible({ timeout: 10000 });
    await expect(page).toHaveURL(/.*\/$/);
  });
});
