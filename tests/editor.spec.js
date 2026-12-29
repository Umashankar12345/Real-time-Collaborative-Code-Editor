const { test, expect } = require('@playwright/test');

test.describe('Editor functionality', () => {
  test('Type code in editor', async ({ page }) => {
    // Login
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Welcome Back' })).toBeVisible();
    await page.waitForTimeout(2500);
    await page.getByPlaceholder('developer').fill('testuser');
    await page.getByPlaceholder('••••••••').fill('password123');
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByText('Create Room')).toBeVisible({ timeout: 10000 });
    
    // Create a room and a file
    await page.getByText('Create Room', { exact: true }).click();
    await expect(page).toHaveURL(/\/room\/[a-f0-9]{24}$/, { timeout: 10000 });
    await page.locator('button[title="New File"]').click();
    await page.getByPlaceholder('Filename...').fill('editor-test.js');
    await page.keyboard.press('Enter');
    await expect(page.getByText('editor-test.js').first()).toBeVisible({ timeout: 10000 });
    
    // Wait for Monaco editor
    const editorElement = page.locator('.monaco-editor').first();
    await expect(editorElement).toBeVisible({ timeout: 15000 });

    // Click inside the editor to focus
    await editorElement.click();
    
    // Type some code
    const testCode = '// Playwright test code';
    await page.keyboard.type(testCode);
    
    // Verify code is in the editor
    await expect(page.locator('.view-lines')).toContainText('Playwright test code');
  });

  test('Real-time sync between two users', async ({ browser }) => {
    // We create two separate browser contexts to represent User A and User B
    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();
    
    // User A Login
    await pageA.goto('/login');
    await expect(pageA.getByRole('heading', { name: 'Welcome Back' })).toBeVisible();
    await pageA.waitForTimeout(2500);
    await pageA.getByPlaceholder('developer').fill('userA');
    await pageA.getByPlaceholder('••••••••').fill('password123');
    await pageA.getByRole('button', { name: 'Sign In' }).click();
    await expect(pageA.getByText('Create Room')).toBeVisible({ timeout: 10000 });
    
    // User B Login
    await pageB.goto('/login');
    await expect(pageB.getByRole('heading', { name: 'Welcome Back' })).toBeVisible();
    await pageB.waitForTimeout(2500);
    await pageB.getByPlaceholder('developer').fill('userB');
    await pageB.getByPlaceholder('••••••••').fill('password123');
    await pageB.getByRole('button', { name: 'Sign In' }).click();
    await expect(pageB.getByText('Create Room')).toBeVisible({ timeout: 10000 });
    
    // User A creates room and file; User B joins the same room
    await pageA.getByText('Create Room', { exact: true }).click();
    await expect(pageA).toHaveURL(/\/room\/[a-f0-9]{24}$/, { timeout: 10000 });
    const roomUrl = pageA.url();

    await pageA.locator('button[title="New File"]').click();
    await pageA.getByPlaceholder('Filename...').fill('sync.js');
    await pageA.keyboard.press('Enter');
    await expect(pageA.getByText('sync.js').first()).toBeVisible({ timeout: 10000 });

    await pageB.goto(roomUrl);
    await expect(pageB.getByText('sync.js').first()).toBeVisible({ timeout: 10000 });
    await pageB.getByText('sync.js').first().click();
    
    // Wait for editors to load
    await expect(pageA.locator('.monaco-editor').first()).toBeVisible({ timeout: 15000 });
    await expect(pageB.locator('.monaco-editor').first()).toBeVisible({ timeout: 15000 });
    await expect(pageA.getByText('Synced with room')).toBeVisible({ timeout: 10000 });
    
    // User A types code
    await pageA.locator('.monaco-editor').first().click();
    const syncText = '// Hello from User A';
    await pageA.keyboard.type(syncText);
    
    // Verify User B sees the code
    await expect(pageB.locator('.view-lines')).toContainText('Hello from User A', { timeout: 5000 });
    
    await contextA.close();
    await contextB.close();
  });
});
