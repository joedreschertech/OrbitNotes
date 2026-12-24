import { test, expect } from '@playwright/test';
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aDV8AAAAASUVORK5CYII=';

test('image toolbar opens file and link choices and embeds imported files durably', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Formatting tools', exact: true }).click();
  await page.getByRole('button', { name: 'Insert images', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Insert images', exact: true });
  await expect(dialog.getByRole('button', { name: 'Photos', exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Choose files', exact: true })).toBeVisible();
  await page.getByLabel('Insert image file', { exact: true }).setInputFiles({ name: 'diagram.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await expect(page.locator('.note-editor img[alt="diagram.png"]')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('.note-editor img[alt="diagram.png"]')).toHaveCount(1);
});

test('dropped WebP links import through the desktop bridge without inserting URL text', async ({ page }) => {
  await page.addInitScript(({ png }) => { Object.defineProperty(window, 'joeDesktop', { value: { initialVault: null, saveVault: () => ({ ok: true }), importImageURL: async (url: string) => { (window as any).imageImportURL = url; return { ok: true, src: 'data:image/png;base64,' + png, alt: 'Imported diagram' }; } }, configurable: true }); }, { png });
  await page.goto('/');
  await page.locator('.note-editor').evaluate(el => { const transfer = new DataTransfer(); transfer.setData('text/plain', 'https://example.com/diagram.webp'); const rect = el.getBoundingClientRect(); el.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer, clientX: rect.left + 20, clientY: rect.top + 10 })); });
  await expect(page.locator('.note-editor img[alt="Imported diagram"]')).toHaveCount(1);
  expect(await page.evaluate(() => (window as any).imageImportURL)).toBe('https://example.com/diagram.webp');
  await expect(page.locator('.note-editor')).not.toContainText('https://example.com/diagram.webp');
});

test('pasted image files embed while unsupported file drops report a useful error', async ({ page }) => {
  await page.goto('/');
  await page.locator('.note-editor').evaluate((el, png) => { const transfer = new DataTransfer(); const bytes = Uint8Array.from(atob(png), c => c.charCodeAt(0)); transfer.items.add(new File([bytes], 'pasted.png', { type: 'image/png' })); el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: transfer })); }, png);
  await expect(page.locator('.note-editor img[alt="pasted.png"]')).toHaveCount(1);
  await page.locator('.note-editor').evaluate(el => { const transfer = new DataTransfer(); transfer.items.add(new File(['invalid'], 'diagram.svg', { type: 'image/svg+xml' })); const rect = el.getBoundingClientRect(); el.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer, clientX: rect.left + 20, clientY: rect.top + 10 })); });
  await expect(page.getByRole('alert')).toContainText('PNG, JPEG, WebP or GIF');
});

test('image URL dialog imports extensionless links and prevents imports from crossing notes', async ({ page }) => {
  await page.addInitScript(({ png }) => { Object.defineProperty(window, 'joeDesktop', { value: { initialVault: null, saveVault: () => ({ ok: true }), importImageURL: () => new Promise(resolve => { (window as any).finishImage = () => resolve({ ok: true, src: 'data:image/png;base64,' + png, alt: 'Delayed image' }); }) }, configurable: true }); }, { png });
  await page.goto('/');
  await page.getByRole('button', { name: 'Formatting tools', exact: true }).click();
  await page.getByRole('button', { name: 'Insert images', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Insert images', exact: true });
  await dialog.getByLabel('Image link').fill('https://example.com/image?id=20');
  await dialog.getByRole('button', { name: 'Insert image', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Importing…', exact: true })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: /^New note/ }).first().click();
  await page.getByRole('dialog').getByLabel('Note title', { exact: true }).fill('Different note');
  await page.getByRole('button', { name: 'Create note', exact: true }).click();
  await page.evaluate(() => (window as any).finishImage());
  await expect(page.locator('.note-editor img[alt="Delayed image"]')).toHaveCount(0);
});

test('a pending image drop is discarded even after returning to its original note', async ({ page }) => {
  await page.addInitScript(({ png }) => { Object.defineProperty(window, 'joeDesktop', { value: { initialVault: null, saveVault: () => ({ ok: true }), importImageURL: () => new Promise(resolve => { (window as any).finishImage = () => resolve({ ok: true, src: 'data:image/png;base64,' + png, alt: 'Stale image' }); }) }, configurable: true }); }, { png });
  await page.goto('/');
  const original = await page.locator('.tree-note.selected .note-name').textContent();
  await page.locator('.note-editor').evaluate(el => { const transfer = new DataTransfer(); transfer.setData('text/plain', 'https://example.com/diagram.webp'); const rect = el.getBoundingClientRect(); el.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer, clientX: rect.left + 20, clientY: rect.top + 10 })); });
  await expect.poll(() => page.evaluate(() => typeof (window as any).finishImage)).toBe('function');
  await page.getByRole('button', { name: /^New note/ }).first().click();
  await page.getByRole('dialog').getByLabel('Note title', { exact: true }).fill('Different note');
  await page.getByRole('button', { name: 'Create note', exact: true }).click();
  await page.locator('.tree-note').filter({ has: page.locator('.note-name', { hasText: original! }) }).first().click();
  await page.evaluate(() => (window as any).finishImage());
  await expect(page.locator('.note-editor img[alt="Stale image"]')).toHaveCount(0);
});
