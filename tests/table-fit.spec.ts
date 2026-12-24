import { test, expect } from '@playwright/test';

test('tables fit a narrow writing pane proportionally and remain selectable and editable', async ({ page }) => {
  await page.goto('/');
  const editor = page.locator('.note-editor');
  await editor.evaluate(element => {
    const instance = (element as HTMLElement & { editor: any }).editor;
    instance.commands.setContent({ type: 'doc', content: [{ type: 'table', content: [
      { type: 'tableRow', content: ['Marginal benefit', 'Opportunity cost', 'Equilibrium quantity'].map(text => ({ type: 'tableHeader', attrs: { colwidth: [250] }, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })) },
      { type: 'tableRow', content: ['Economics', 'Consumption', 'Production'].map(text => ({ type: 'tableCell', attrs: { colwidth: [250] }, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })) },
    ] }, { type: 'paragraph' }] });
  });
  const table = editor.locator('table');
  await expect(table).toBeVisible();
  const originalHeight = (await table.boundingBox())!.height;
  const originalZoom = await table.evaluate(element => Number(getComputedStyle(element).zoom));
  await page.setViewportSize({ width: 1000, height: 900 });
  await page.getByRole('button', { name: 'Show AI assistant' }).click();
  await expect.poll(async () => table.evaluate(element => ({
    width: element.getBoundingClientRect().width,
    available: element.closest('.note-editor')!.getBoundingClientRect().width,
    height: element.getBoundingClientRect().height,
  })).then(size => size.width <= size.available + 2 && size.height < originalHeight + 5)).toBe(true);
  await page.setViewportSize({ width: 800, height: 900 });
  await expect.poll(async () => table.evaluate(element => element.getBoundingClientRect().width <= element.closest('.note-editor')!.getBoundingClientRect().width + 2)).toBe(true);
  await editor.getByRole('button', { name: 'Select entire table', exact: true }).click();
  await expect(editor.locator('.selectedCell')).toHaveCount(6);
  await table.locator('td').first().click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Turn into graph', exact: false })).toBeVisible();
  await page.keyboard.press('Escape');
  await table.locator('td').first().dblclick();
  await page.keyboard.type('Changed');
  await expect(table).toContainText('Changed');
  await page.setViewportSize({ width: 1600, height: 1000 });
  await expect.poll(async () => table.evaluate(element => Number(getComputedStyle(element).zoom))).toBe(originalZoom);
  await expect(table).toContainText('Changed');
  expect(await table.locator('col').first().evaluate(element => (element as HTMLElement).style.width)).toBe('250px');
});
