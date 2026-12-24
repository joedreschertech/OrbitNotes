import { test, expect } from '@playwright/test';

test('find highlights across formatting, wraps matches, handles literal search and closes cleanly', async ({ page }) => {
  await page.goto('/');
  const editor = page.locator('.note-editor');
  await editor.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('Alpha ');
  await page.keyboard.press('ControlOrMeta+B');
  await page.keyboard.type('beta');
  await page.keyboard.press('ControlOrMeta+B');
  await page.keyboard.type(' alpha beta A+B');
  const before = await editor.innerHTML();
  await page.keyboard.press('ControlOrMeta+f');
  const find = page.getByRole('searchbox', { name: 'Find in note' });
  await find.fill('alpha beta');
  await expect(page.getByText('1 of 2', { exact: true })).toBeVisible();
  await expect(editor.locator('.note-find-match')).toHaveCount(3);
  await find.press('Enter');
  await expect(page.getByText('2 of 2', { exact: true })).toBeVisible();
  await find.press('Enter');
  await expect(page.getByText('1 of 2', { exact: true })).toBeVisible();
  await find.press('Shift+Enter');
  await expect(page.getByText('2 of 2', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Match case', exact: true }).click();
  await expect(page.getByText('1 of 1', { exact: true })).toBeVisible();
  await find.fill('A+B');
  await expect(page.getByText('1 of 1', { exact: true })).toBeVisible();
  await find.fill('missing');
  await expect(page.getByText('No matches', { exact: true })).toBeVisible();
  await find.press('Escape');
  await expect(find).toHaveCount(0);
  await expect(editor.locator('.note-find-match')).toHaveCount(0);
  expect(await editor.innerHTML()).toBe(before);
});

test('next match scrolls long notes while the find bar stays at the top', async ({ page }) => {
  await page.goto('/');
  const editor = page.locator('.note-editor');
  await editor.click(); await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('Needle top'); await page.keyboard.press('Enter');
  await page.keyboard.type('Needle bottom');
  await page.addStyleTag({ content: '.note-editor p:first-child { min-height: 1600px; }' });
  await page.keyboard.press('ControlOrMeta+f');
  const find = page.getByRole('searchbox', { name: 'Find in note' });
  await find.fill('needle');
  const fixedY = (await find.boundingBox())!.y;
  await find.press('Enter');
  await expect(page.getByText('2 of 2', { exact: true })).toBeVisible();
  await expect(editor.locator('.note-find-current')).toBeInViewport();
  await expect.poll(() => page.locator('.writing-pane').evaluate(element => element.scrollTop)).toBeGreaterThan(600);
  expect((await find.boundingBox())!.y).toBe(fixedY);
});

test('find is fixed above scrolled content and searches table cells', async ({ page }) => {
  await page.goto('/');
  const editor = page.locator('.note-editor');
  await editor.click(); await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('/table ');
  await page.getByRole('button', { name: 'Insert table', exact: true }).click();
  await editor.locator('th').first().click();
  await page.keyboard.type('Economics');
  await page.locator('.writing-pane').evaluate(element => { element.scrollTop = 100; });
  await page.keyboard.press('ControlOrMeta+f');
  await page.getByRole('searchbox', { name: 'Find in note' }).fill('economics');
  await expect(editor.locator('th .note-find-current')).toHaveText('Economics');
  await expect(page.getByRole('searchbox', { name: 'Find in note' })).toBeInViewport();
});
