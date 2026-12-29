const { test, expect } = require('@playwright/test');

test.describe('Room functionality', () => {
  test.beforeEach(async ({ page }) => {
    // Login before each test
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Welcome Back' })).toBeVisible();
    await page.waitForTimeout(2500);
    await page.getByPlaceholder('developer').fill('testuser');
    await page.getByPlaceholder('••••••••').fill('password123');
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByText('Create Room')).toBeVisible({ timeout: 10000 });
    await expect(page).toHaveURL(/.*\/$/);
  });

  test('Create Room', async ({ page }) => {
    // Click on Create Room card
    await page.getByText('Create Room', { exact: true }).click();
    
    // Verify it navigates to a real MongoDB room URL
    await expect(page).toHaveURL(/\/room\/[a-f0-9]{24}$/, { timeout: 10000 });
    await expect(page.getByText('EXPLORER')).toBeVisible();
  });

  test('Join Room directly via URL', async ({ page }) => {
    // Create a room first, then navigate directly to its URL
    await page.getByText('Create Room', { exact: true }).click();
    await expect(page).toHaveURL(/\/room\/[a-f0-9]{24}$/, { timeout: 10000 });
    const roomUrl = page.url();
    await page.goto('/');
    await page.goto(roomUrl);
    
    // Verify we are in the room
    await expect(page).toHaveURL(roomUrl);
    await expect(page.getByText('EXPLORER')).toBeVisible();
  });
});
