const { test, expect } = require('@playwright/test');

test.describe('Real-time Collaboration & Synchronization', () => {
  let roomId;

  test('The "Killer" 2-Browser Collaboration Test', async ({ browser }) => {
    // We launch two entirely separate incognito browser contexts
    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    // ---------------------------------------------------------
    // STEP 1: USER A LOGS IN AND CREATES A ROOM
    // ---------------------------------------------------------
    await pageA.goto('/login');
    await expect(pageA.getByRole('heading', { name: 'Welcome Back' })).toBeVisible();
    await pageA.waitForTimeout(2500);
    // We create or fill the user credentials
    await pageA.fill('input[placeholder*="developer"]', 'testuserA');
    await pageA.fill('input[type="password"]', 'password123');
    await pageA.click('button[type="submit"]');
    
    // Wait for Dashboard
    await expect(pageA.getByText('Create Room')).toBeVisible({ timeout: 10000 });
    
    // Click 'Create Room' quick action
    await pageA.click('text=Create Room');
    await pageA.waitForURL(/\/room\/[a-f0-9]{24}$/, { timeout: 10000 });
    
    // Extract Room ID from URL
    const url = pageA.url();
    roomId = url.split('/room/')[1];

    // User A creates a new file in the room
    await pageA.click('button[title="New File"]');
    await pageA.fill('input[placeholder="Filename..."]', 'app.js');
    await pageA.keyboard.press('Enter');
    await expect(pageA.locator('.monaco-editor').first()).toBeVisible({ timeout: 15000 });
    await expect(pageA.getByText('Synced with room')).toBeVisible({ timeout: 10000 });

    // User A invites User B as Editor via Team & Access Control modal
    await pageA.click('button:has-text("Invite / Team")');
    await pageA.fill('input[placeholder="collaborator@company.com"]', 'testuserB@example.com');
    await pageA.click('button:has-text("Send Invite")');
    await expect(pageA.getByText(/Invitation created/)).toBeVisible({ timeout: 10000 });
    await pageA.locator('h2:has-text("Team & Access Control")').locator('..').locator('..').locator('button').first().click();

    // ---------------------------------------------------------
    // STEP 2: USER B LOGS IN AND ACCEPTS THE INVITATION
    // ---------------------------------------------------------
    await pageB.goto('/login');
    await expect(pageB.getByRole('heading', { name: 'Welcome Back' })).toBeVisible();
    await pageB.waitForTimeout(2500);
    await pageB.fill('input[placeholder*="developer"]', 'testuserB');
    await pageB.fill('input[type="password"]', 'password123');
    await pageB.click('button[type="submit"]');
    
    await expect(pageB.getByText('Create Room')).toBeVisible({ timeout: 10000 });
    
    // User B accepts the room invitation from Notifications
    await pageB.click('button[title="Notifications"]');
    await pageB.click('button:has-text("Accept")');

    // Wait for User B to load the room and open the same file
    await pageB.waitForURL(`**/room/${roomId}`, { timeout: 10000 });
    await pageB.click('text=app.js');
    await expect(pageB.locator('.monaco-editor').first()).toBeVisible({ timeout: 15000 });

    // ---------------------------------------------------------
    // STEP 3: CONCURRENT EDITING VERIFICATION (YJS CRDT)
    // ---------------------------------------------------------
    
    // 3a. User A types "hello"
    // Click inside the monaco editor
    await pageA.click('.monaco-editor'); 
    await pageA.keyboard.type('hello');

    // 3b. Verify User B immediately sees "hello"
    await expect(pageB.locator('.monaco-editor')).toContainText('hello', { timeout: 2000 });

    // 3c. User B types " world"
    await pageB.click('.monaco-editor');
    // Move cursor to end just in case
    await pageB.keyboard.press('End');
    await pageB.keyboard.type(' world');

    // 3d. Verify User A immediately sees "hello world"
    await expect(pageA.locator('.monaco-editor')).toContainText('hello world', { timeout: 2000 });

    // ---------------------------------------------------------
    // STEP 4: DISCONNECT & RECONNECT HANDLING
    // ---------------------------------------------------------
    
    // Simulate User B dropping network connection
    await contextB.setOffline(true);
    
    // User A continues typing while B is offline
    await pageA.keyboard.press('Enter');
    await pageA.keyboard.type('const a = 1;');

    // User B comes back online
    await contextB.setOffline(false);

    // Verify Yjs syncs the missed offline changes automatically
    await expect(pageB.locator('.monaco-editor')).toContainText('const a = 1;', { timeout: 5000 });

    // Close browsers
    await contextA.close();
    await contextB.close();
  });
});
