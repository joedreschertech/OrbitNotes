import { test, expect, type Page } from '@playwright/test';

async function freshNote(page: Page, title: string) {
  await page.goto('/');
  await page.getByRole('button', { name: /^New note/ }).first().click();
  await page.getByRole('dialog').getByLabel('Note title', { exact: true }).fill(title);
  await page.getByRole('button', { name: 'Create note', exact: true }).click();
  const editor = page.locator('.note-editor');
  await editor.click();
  return editor;
}

test('explicit fraction command creates an inline fraction and survives reload', async ({ page }) => {
  const editor = await freshNote(page, 'Inline fraction');
  await editor.pressSequentially('Ratio /frack ');
  const field = editor.locator('math-field');
  await expect(field).toHaveCount(1);
  await expect(editor.locator('p').first()).toContainText('Ratio');
  await expect.poll(() => field.evaluate((el: HTMLElement & { value?: string }) => el.value)).toContain('\\frac');
  await page.keyboard.press('Escape');
  await editor.pressSequentially(' next sentence');
  await expect(editor).toContainText('next sentence');
  await expect(editor.locator('p').filter({ has: page.locator('math-field') })).toContainText('next sentence');
  await page.reload();
  await expect(page.locator('.note-editor math-field')).toHaveCount(1);
  await expect(page.locator('.note-editor')).toContainText('next sentence');
});

test('numeric slash-space captures the numerator and slash commands work at the caret', async ({ page }) => {
  const editor = await freshNote(page, 'Math commands');
  await editor.pressSequentially('A ratio 12/ ');
  const field = editor.locator('math-field').first();
  await expect.poll(() => field.evaluate((el: HTMLElement & { value?: string }) => el.value)).toContain('12');
  await expect(editor).toContainText('A ratio');
  await page.keyboard.press('Escape');
  await editor.press('Enter');
  await editor.pressSequentially('/h2 ');
  await editor.pressSequentially('Section title');
  await expect(editor.locator('h2')).toHaveText('Section title');
  await editor.press('Enter');
  await editor.pressSequentially('/todo ');
  await editor.pressSequentially('Remember this');
  await expect(editor.locator('ul[data-type="taskList"]')).toContainText('Remember this');
});

test('Backspace outdents a bullet at its start and preserves ordinary delete behavior', async ({ page }) => {
  const editor = await freshNote(page, 'Backspace bullets');
  await editor.pressSequentially('- First item');
  await editor.press('Tab');
  await expect(editor.locator('li[data-indent="1"]')).toHaveCount(1);
  await editor.press('Backspace');
  await expect(editor.locator('li')).toContainText('First ite');
  await expect(editor.locator('li[data-indent="1"]')).toHaveCount(1);
  for (let index = 0; index < 9; index++) await page.keyboard.press('ArrowLeft');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.keyboard.press('Backspace');
  await expect(editor.locator('li[data-indent="0"]')).toHaveCount(1);
  await expect(editor.locator('li')).toHaveText('First ite');
  await editor.press('Backspace');
  await expect(editor.locator('li')).toHaveCount(0);
  await expect(editor.locator('p').first()).toHaveText('First ite');
});

test('Backspace lifts structural nesting while retaining bullet text', async ({ page }) => {
  const editor = await freshNote(page, 'Nested bullets');
  await editor.pressSequentially('- Parent');
  await editor.press('Enter');
  await editor.pressSequentially('Child');
  await editor.press('Tab');
  await expect(editor.locator('ul ul')).toHaveCount(1);
  for (let index = 0; index < 5; index++) await page.keyboard.press('ArrowLeft');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.keyboard.press('Backspace');
  await expect(editor.locator('ul ul')).toHaveCount(0);
  await expect(editor.locator('li')).toHaveCount(2);
  await expect(editor.locator('li').last()).toHaveText('Child');
});

test('slash commands stay literal in code and in URLs', async ({ page }) => {
  const editor = await freshNote(page, 'Literal commands');
  await editor.pressSequentially('https://example.com/ ');
  await expect(editor.locator('math-field')).toHaveCount(0);
  await expect(editor).toContainText('https://example.com/');
  await editor.press('Enter');
  await editor.pressSequentially('/code ');
  await editor.pressSequentially('/frac ');
  await expect(editor.locator('pre')).toHaveText('/frac ');
  await expect(editor.locator('math-field')).toHaveCount(0);
});

test('fraction and table slash commands insert at the caret without selected text', async ({ page }) => {
  const editor = await freshNote(page, 'Command inserts');
  await editor.pressSequentially('Inline /frac ');
  const field = editor.locator('math-field');
  await expect(field).toHaveCount(1);
  await expect.poll(() => field.evaluate((el: HTMLElement & { value?: string }) => el.value)).toContain('\\frac');
  await expect.poll(() => field.evaluate(el => document.activeElement === el)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(editor).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.type('/table ');
  const dialog = page.getByRole('dialog', { name: 'Insert table', exact: true });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Insert table', exact: true }).click();
  await expect(editor.locator('table')).toHaveCount(1);
  await editor.locator('th').first().click();
  await page.keyboard.type('Heading');
  await expect(editor.locator('th').first()).toContainText('Heading');
});

test('a separated slash stays literal and does not create a fraction',async({page})=>{
 const editor=await freshNote(page,'Literal slashes');await editor.pressSequentially('Read / write / repeat ');await expect(editor.locator('math-field')).toHaveCount(0);await expect(editor).toContainText('Read / write / repeat');await page.reload();await expect(page.locator('.note-editor')).toContainText('Read / write / repeat');await expect(page.locator('.note-editor math-field')).toHaveCount(0);
});
