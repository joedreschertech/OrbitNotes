import { test, expect, type Page } from '@playwright/test';
async function note(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: /^New note/ }).first().click();
  await page.getByRole('dialog').getByLabel('Note title', { exact: true }).fill('Inline tools');
  await page.getByRole('button', { name: 'Create note', exact: true }).click();
  const editor = page.locator('.note-editor'); await editor.click(); return editor;
}
test('slash space creates inline fraction and Return continues same paragraph', async ({ page }) => {
  const editor = await note(page); await editor.pressSequentially('The ratio is / ');
  const field = editor.locator('math-field'); await expect(field).toHaveCount(1);
  await expect.poll(() => field.evaluate(e => document.activeElement === e)).toBe(true);
  await page.keyboard.type('1'); await page.keyboard.press('ArrowDown'); await page.keyboard.type('2');
  await expect.poll(() => field.evaluate((element: HTMLElement & { value?: string }) => element.value)).toMatch(/\\frac(?:\{1\}\{2\}|12)/);
  await page.keyboard.press('Enter'); await page.keyboard.type(' and more');
  await expect(editor.locator('p')).toHaveCount(1); await expect(editor).toContainText('and more');
  await expect(editor.locator('.equation-wrap')).toHaveAttribute('data-display', 'false');
  const positions = await editor.locator('p').evaluate(p => [...p.childNodes].filter(n=>n.nodeType===Node.TEXT_NODE&&n.textContent?.trim()).map(n=>{const r=document.createRange();r.selectNode(n);return r.getBoundingClientRect().top;}));
  expect(positions.length).toBeGreaterThanOrEqual(2);expect(Math.abs(positions[0]-positions[positions.length-1])).toBeLessThan(2);
});
test('empty selection context has insert table dimensions and table editing', async ({ page }) => {
  const editor = await note(page); await editor.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Insert', exact: true }).hover();
  await page.getByRole('menuitem', { name: 'Table', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Insert table', exact: true });
  await dialog.getByLabel('Rows', { exact: true }).fill('2'); await dialog.getByLabel('Columns', { exact: true }).fill('4');
  await dialog.getByRole('button', { name: 'Insert table', exact: true }).click();
  await expect(editor.locator('table tr')).toHaveCount(2); await expect(editor.locator('table th')).toHaveCount(4);
  await editor.locator('table th').first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Table actions', exact: true }).hover();
  await page.getByRole('menuitem', { name: 'Add row below', exact: true }).click(); await expect(editor.locator('table tr')).toHaveCount(3);
});
test('slash commands provide searchable picker and insert dates', async ({ page }) => {
  const editor = await note(page); await editor.pressSequentially('/dat');
  await expect(page.getByRole('listbox', { name: 'Insert commands' })).toBeVisible();
  await page.keyboard.press('Enter'); await expect(editor).not.toContainText('/dat');
  await expect(editor).toContainText(String(new Date().getFullYear()));
});
test('right click inside math still opens universal Insert and image survives reload', async ({ page }) => {
  const editor = await note(page); await editor.pressSequentially('/frac ');
  const field = editor.locator('math-field'); await expect(field).toHaveCount(1);
  await field.click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Insert', exact: true })).toBeVisible();
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.reload();
  await page.locator('.note-editor p').first().click({ position: { x: 5, y: 5 } });
  await editor.click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Insert', exact: true }).hover();
  await page.getByRole('menuitem', { name: 'Image', exact: true }).click();
  const dialog = page.getByRole('dialog', {name:'Insert images',exact:true});
  await expect(dialog).toBeVisible();
  const chooser = page.waitForEvent('filechooser'); await dialog.getByRole('button', {name:'Choose files',exact:true}).click();
  await (await chooser).setFiles({ name: 'small.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9YG6Y6kAAAAASUVORK5CYII=', 'base64') });
  await expect(editor.locator('img.note-image')).toHaveCount(1); await page.reload(); await expect(page.locator('.note-editor img.note-image')).toHaveCount(1);
});
test('keyboard slash picker inserts a fraction with numerator focused', async ({ page }) => {
  const editor = await note(page); await editor.pressSequentially('/fr'); await page.keyboard.press('Enter');
  const field = editor.locator('math-field'); await expect(field).toHaveCount(1);
  await expect.poll(() => field.evaluate(element => document.activeElement === element)).toBe(true);
  await page.keyboard.type('3'); await page.keyboard.press('ArrowDown'); await page.keyboard.type('4');
  await expect.poll(() => field.evaluate((element: HTMLElement & { value?: string }) => element.value)).toMatch(/\\frac(?:\{3\}\{4\}|34)/);
});

test('right click on blank writing space opens Insert without highlighted text',async({page})=>{
 await note(page);const pane=page.locator('.writing-pane');const box=await pane.boundingBox();await pane.click({button:'right',position:{x:20,y:Math.min(650,box!.height-20)}});await expect(page.getByRole('menuitem',{name:'Insert',exact:true})).toBeVisible();await page.getByRole('menuitem',{name:'Insert',exact:true}).hover();await page.getByRole('menuitem',{name:'Current date',exact:true}).click();await expect(page.locator('.note-editor')).toContainText(String(new Date().getFullYear()));
});

for (const numerator of ['12', 'velocity']) {
  test(`immediate slash captures ${numerator} and focuses denominator`, async ({ page }) => {
    const editor = await note(page);
    await editor.pressSequentially(`The ratio is ${numerator}/`);
    const field = editor.locator('math-field');
    await expect(field).toHaveCount(1);
    await expect.poll(() => field.evaluate(element => document.activeElement === element)).toBe(true);
    await page.keyboard.type('2');
    await expect.poll(() => field.evaluate((element: HTMLElement & { value?: string }) => element.value))
      .toMatch(new RegExp(`\\\\frac\\{${numerator}\\}\\{2\\}`));
    await page.keyboard.press('Enter'); await page.keyboard.type(' afterward');
    await expect(editor.locator('p')).toHaveCount(1);
    await expect(editor).toContainText('The ratio is');
    await expect(editor).toContainText('afterward');
  });
}
