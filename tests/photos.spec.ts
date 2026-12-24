import { test, expect, type Page } from '@playwright/test';

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aDV8AAAAASUVORK5CYII=';
async function openImages(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Formatting tools', exact: true }).click();
  await page.getByRole('button', { name: 'Insert images', exact: true }).click();
  return page.getByRole('dialog', { name: 'Insert images', exact: true });
}
async function mockPhotos(page: Page, outcome: 'success' | 'cancel' | 'denied' | 'pending') {
  await page.addInitScript(({ png, outcome }) => {
    Object.defineProperty(window, 'joeDesktop', { configurable: true, value: {
      initialVault: null, saveVault: () => ({ ok: true }),
      pickPhotos: async () => {
        (window as any).photosCalls = ((window as any).photosCalls || 0) + 1;
        if (outcome === 'pending') return new Promise(resolve => { (window as any).finishPhotos = () => resolve({ ok: true, images: [{ src: 'data:image/png;base64,' + png, alt: 'Late photo' }] }); });
        if (outcome === 'denied') return { ok: false, error: 'Allow Photos access in System Settings to choose photos.' };
        if (outcome === 'cancel') return { ok: true, images: [], canceled: true };
        return { ok: true, images: [{ src: 'data:image/png;base64,' + png, alt: 'Library photo' }, { src: 'data:image/png;base64,' + png, alt: 'Second photo' }] };
      },
    } });
  }, { png, outcome });
}

test('Photos uses the native library picker and inserts each selected photo without a file chooser', async ({ page }) => {
  await mockPhotos(page, 'success');
  let fileChoosers = 0;
  page.on('filechooser', () => { fileChoosers += 1; });
  const dialog = await openImages(page);
  await dialog.getByRole('button', { name: 'Photos', exact: true }).click();
  await expect(page.locator('.note-editor img[alt="Library photo"]')).toBeVisible();
  await expect(page.locator('.note-editor img[alt="Second photo"]')).toBeVisible();
  expect(await page.evaluate(() => (window as any).photosCalls)).toBe(1);
  expect(fileChoosers).toBe(0);
});

test('canceling the Photos picker keeps the import dialog available without inserting content', async ({ page }) => {
  await mockPhotos(page, 'cancel');
  const dialog = await openImages(page);
  const imagesBefore = await page.locator('.note-editor img').count();
  await dialog.getByRole('button', { name: 'Photos', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Photos', exact: true })).toBeEnabled();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('.note-editor img')).toHaveCount(imagesBefore);
});

test('Photos denial is actionable and files remain available', async ({ page }) => {
  await mockPhotos(page, 'denied');
  const dialog = await openImages(page);
  await dialog.getByRole('button', { name: 'Photos', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('System Settings');
  await expect(dialog.getByRole('button', { name: 'Choose files', exact: true })).toBeEnabled();
});

test('Photos in a browser explains availability instead of opening a file chooser', async ({ page }) => {
  let fileChoosers = 0;
  page.on('filechooser', () => { fileChoosers += 1; });
  const dialog = await openImages(page);
  await dialog.getByRole('button', { name: 'Photos', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Mac app');
  expect(fileChoosers).toBe(0);
});

test('pending Photos import disables choices and cannot insert into another note', async ({ page }) => {
  await mockPhotos(page, 'pending');
  const dialog = await openImages(page);
  await dialog.getByRole('button', { name: 'Photos', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Photos', exact: true })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Choose files', exact: true })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: /^New note/ }).first().click();
  await page.getByRole('dialog').getByLabel('Note title', { exact: true }).fill('Other photo note');
  await page.getByRole('button', { name: 'Create note', exact: true }).click();
  await page.evaluate(() => (window as any).finishPhotos());
  await expect(page.locator('.note-editor img[alt="Late photo"]')).toHaveCount(0);
});
