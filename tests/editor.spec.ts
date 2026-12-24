import { test, expect, type Page } from '@playwright/test';
import {readBrowserVault} from './browser-vault';

async function freshNote(page: Page, title: string) {
  await page.goto('/');
  await page.getByRole('button', { name: /^New note/ }).first().click();
  await page.getByRole('dialog').getByLabel('Note title', { exact: true }).fill(title);
  await page.getByRole('button', { name: 'Create note', exact: true }).click();
  const editor = page.locator('.note-editor');
  await editor.click();
  return editor;
}

test('real typing creates rules, arrows, wiki links and nested lists', async ({ page }) => {
  const editor = await freshNote(page, 'Shortcut test');
  await editor.pressSequentially('---');
  await expect(editor.locator('hr')).toHaveCount(1);
  await editor.pressSequentially('Direction ->');
  await expect(editor).toContainText('Direction →');
  await editor.press('Enter');
  await editor.pressSequentially('[[Welcome to OrbitNotes]]');
  await expect(editor.locator('a[href="joenote:Welcome%20to%20OrbitNotes"]')).toHaveText('Welcome to OrbitNotes');
  await editor.press('Enter');
  await editor.pressSequentially('- First item');
  await editor.press('Enter');
  await editor.pressSequentially('Nested item');
  await editor.press('Tab');
  await expect(editor.locator('ul ul')).toHaveCount(1);
  await editor.press('Shift+Tab');
  await expect(editor.locator('ul ul')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.note-editor hr')).toHaveCount(1);
  await expect(page.locator('.note-editor')).toContainText('Direction →');
});

test('equation slash creates a persistent stacked fraction', async ({ page }) => {
  const editor = await freshNote(page, 'Equation test');
  await editor.pressSequentially('/math ');
  const field = editor.locator('math-field');
  await expect(field).toHaveCount(1);
  await expect(field.locator('[part=keyboard-sink]')).toBeAttached();
  await field.click();
  await expect.poll(() => field.evaluate(e => document.activeElement === e)).toBe(true);
  await page.keyboard.type('1/2');
  await expect.poll(() => field.evaluate((element: HTMLElement) => (element as HTMLElement & {value:string}).value)).toContain('\\frac');
  await page.keyboard.type('/3');
  await expect.poll(async () => (await field.evaluate((element: HTMLElement) => (element as HTMLElement & {value:string}).value)).match(/\\frac/g)?.length).toBe(2);
  const latex = await field.evaluate((element: HTMLElement) => (element as HTMLElement & {value:string}).value);
  expect(latex).toContain('1');
  expect(latex).toContain('2');
  await page.keyboard.press('Escape');
  await editor.pressSequentially(' after equation');
  await page.reload();
  await expect(page.locator('.note-editor math-field')).toHaveCount(1);
  await expect.poll(() => page.locator('.note-editor math-field').evaluate((element: HTMLElement) => (element as HTMLElement & {value:string}).value)).toBe(latex);
  await expect(page.locator('.note-editor')).toContainText('after equation');
  const restored = page.locator('.note-editor math-field');
  await expect(restored.locator('[part=keyboard-sink]')).toBeAttached();
  await restored.click();
  await expect.poll(() => restored.evaluate(e => document.activeElement === e)).toBe(true);
  await page.keyboard.type('+4');
  await expect.poll(() => restored.evaluate((element: HTMLElement) => (element as HTMLElement & {value:string}).value)).toContain('4');
  const editedLatex = await restored.evaluate((element: HTMLElement) => (element as HTMLElement & {value:string}).value);
  await page.keyboard.press('Escape');
  await expect.poll(async () => {
    const vault = await readBrowserVault(page);
    const note = vault.notes?.find((item: {id:string}) => item.id === vault.activeNoteId);
    const findLatex = (node: {type?:string;attrs?:{latex?:string};content?:unknown[]}): string | undefined => {
      if (node.type === 'equation') return node.attrs?.latex;
      return node.content?.map(child => findLatex(child as typeof node)).find(Boolean);
    };
    return note?.content ? findLatex(note.content) : undefined;
  }).toBe(editedLatex);
  await page.reload();
  await expect.poll(() => page.locator('.note-editor math-field').evaluate((element: HTMLElement) => (element as HTMLElement & {value:string}).value)).toBe(editedLatex);
  const finalField = page.locator('.note-editor math-field');
  await expect(finalField.locator('[part=keyboard-sink]')).toBeAttached();
  await finalField.click();
  await expect.poll(() => finalField.evaluate(e => document.activeElement === e)).toBe(true);
  await page.keyboard.type('+5');
  // Reload immediately while still inside math: beforeunload must flush its value.
  await page.reload();
  await expect.poll(() => page.locator('.note-editor math-field').evaluate((element: HTMLElement) => (element as HTMLElement & {value:string}).value)).toContain('5');
});

test('toolbar applies document formatting and editable tables', async ({ page }) => {
  const editor = await freshNote(page, 'Formatting test');
  await page.getByRole('button', { name: 'Formatting tools', exact: true }).click();
  await page.getByRole('button', { name: 'Bold (⌘B)', exact: true }).click();
  await editor.pressSequentially('Bold text');
  await expect(editor.locator('strong')).toHaveText('Bold text');
  await page.getByRole('button', { name: 'Bold (⌘B)', exact: true }).click();
  await editor.press('Enter');
  await page.getByRole('button', { name: 'Heading 2', exact: true }).click();
  await editor.pressSequentially('Outline heading');
  await expect(editor.locator('h2')).toHaveText('Outline heading');
  await editor.press('Enter');
  await page.getByRole('button', { name: 'Insert 3 × 3 table', exact: true }).click();
  await expect(editor.locator('table tr')).toHaveCount(3);
  await expect(editor.locator('table th')).toHaveCount(3);
  await editor.locator('table th').first().click();
  await page.keyboard.type('First column');
  await expect(editor.locator('table th').first()).toContainText('First column');
});


test('first bullet indents without blank bullets and restores on Shift Tab', async ({ page }) => {
  const editor = await freshNote(page, 'First bullet');
  await editor.pressSequentially('- First bullet');
  await editor.press('Tab');
  await expect(editor.locator('li[data-indent="1"]')).toHaveText('First bullet');
  await expect(editor.locator('li')).toHaveCSS('list-style-type', 'circle');
  await expect(editor.locator('li')).toHaveCSS('margin-left', '32px');
  await expect(editor.locator('li')).toHaveCount(1);
  await editor.press('Tab');
  await expect(editor.locator('li[data-indent="2"]')).toHaveCount(1);
  await expect(editor.locator('li')).toHaveCSS('list-style-type', 'square');
  await page.reload();
  await expect(page.locator('.note-editor li[data-indent="2"]')).toHaveCount(1);
  await page.locator('.note-editor li p').click({ position: { x: 8, y: 8 } });
  await page.waitForTimeout(50);
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('.note-editor li[data-indent="1"]')).toHaveCount(1);
});

test('standalone x becomes multiplication while words and code remain intact', async ({ page }) => {
  const editor = await freshNote(page, 'Multiplication');
  await editor.pressSequentially('2 x 3 box xylophone ');
  await expect(editor).toContainText('2 × 3 box xylophone');
  await editor.press('Enter');
  await editor.pressSequentially('`x` ');
  await expect(editor.locator('code')).toHaveText('x');
  await editor.pressSequentially('next x ');
  await expect(editor).toContainText('next ×');
});

async function selectText(page: Page) {
  await page.locator('.note-editor').evaluate(element => {
    const text = element.querySelector('p')!.firstChild!;
    const range = document.createRange();
    range.setStart(text, 0);
    range.setEnd(text, text.textContent!.length);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
  });
  await page.waitForTimeout(50);
}

test('selection context menu applies headings and sizes with persistence', async ({ page }) => {
  const editor = await freshNote(page, 'Context formatting');
  await editor.pressSequentially('Selected paragraph');
  await selectText(page);
  await editor.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Text size', exact: true }).hover();
  await page.getByRole('menuitem', { name: '24 px', exact: true }).click();
  await expect(editor.locator('span[style*="font-size: 24px"]')).toHaveText('Selected paragraph');
  await editor.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Heading 2', exact: true }).click();
  await expect(editor.locator('h2')).toHaveText('Selected paragraph');
  await page.reload();
  await expect(page.locator('.note-editor h2 span[style*="font-size: 24px"]')).toHaveText('Selected paragraph');
});

test('link dialog validates URLs and restores selected text in desktop-safe form', async ({ page }) => {
  const editor = await freshNote(page, 'Link dialog');
  await editor.pressSequentially('Linked words');
  await selectText(page);
  await page.getByRole('button', { name: 'Formatting tools', exact: true }).click();
  await page.getByRole('button', { name: 'Insert link', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Insert link', exact: true });
  await expect(dialog).toBeVisible({ timeout: 3000 });
  await dialog.getByLabel('Link URL', { exact: true }).fill('javascript:alert(1)');
  await dialog.getByRole('button', { name: 'Apply link', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('http://');
  await expect(editor.locator('a')).toHaveCount(0);
  await dialog.getByLabel('Link URL', { exact: true }).fill('https://example.com/notes');
  await dialog.getByRole('button', { name: 'Apply link', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(editor.locator('a[href="https://example.com/notes"]')).toHaveText('Linked words');
  await page.reload();
  await expect(page.locator('.note-editor a[href="https://example.com/notes"]')).toHaveText('Linked words');
});
