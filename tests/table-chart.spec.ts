import { test, expect, type Page } from '@playwright/test';

async function economicTable(page: Page, invalid = false) {
  await page.goto('/');
  await page.getByRole('button', { name: /^New note/ }).first().click();
  await page.getByRole('dialog').getByLabel('Note title', { exact: true }).fill('Economics graph');
  await page.getByRole('button', { name: 'Create note', exact: true }).click();
  const editor = page.locator('.note-editor');
  await editor.click(); await editor.pressSequentially('/table ');
  const dialog = page.getByRole('dialog', { name: 'Insert table', exact: true });
  await dialog.getByRole('button', { name: 'Insert table', exact: true }).click();
  const cells = editor.locator('th, td');
  const values = ['Quantity', 'Demand', 'Supply', '20', invalid ? 'unknown' : '10', '30', '10', '30', '10'];
  for (let i = 0; i < values.length; i++) { await cells.nth(i).click(); await page.keyboard.type(values[i]); }
  return editor;
}

test('select entire table, right click into a graph submenu, preserve pairs and undo', async ({ page }) => {
  const editor = await economicTable(page);
  await editor.getByRole('button', { name: 'Select entire table', exact: true }).click();
  await expect(editor.locator('.selectedCell')).toHaveCount(9);
  await editor.locator('td').first().click({ button: 'right' });
  await expect(editor.locator('.selectedCell')).toHaveCount(9);
  await page.getByRole('menuitem', { name: 'Turn into graph', exact: false }).hover();
  await page.getByRole('menuitem', { name: 'Scatter with connected points', exact: true }).click();
  await expect(editor.locator('table')).toHaveCount(0);
  await expect(editor.locator('[data-type="chart"]')).toHaveCount(1);
  await expect(editor.locator('[data-connected-series]')).toHaveCount(2);
  await expect(editor.locator('svg desc')).toContainText('Demand: 10 30; 20 10');
  await page.keyboard.press('Meta+z');
  await expect(editor.locator('table')).toHaveCount(1);
  await expect(editor.locator('table')).toContainText('Quantity');
  await editor.locator('td').first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Turn into graph', exact: false }).hover();
  await page.getByRole('menuitem', { name: 'Scatter with connected points', exact: true }).click();
  await expect(editor.locator('[data-connected-series]')).toHaveCount(2);
  await page.reload();
  await expect(page.locator('[data-connected-series]')).toHaveCount(2);
  await page.locator('[data-type="chart"]').getByRole('button', { name: 'Edit chart' }).click();
  await expect(page.getByLabel('Connect points with lines')).toBeChecked();
});

test('invalid table data is preserved and clearly identified', async ({ page }) => {
  const editor = await economicTable(page, true);
  await editor.locator('td').first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Turn into graph', exact: false }).hover();
  await page.getByRole('menuitem', { name: 'Scatter with connected points', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('needs a number');
  await expect(editor.locator('table')).toHaveCount(1);
  await expect(editor.locator('table')).toContainText('unknown');
  await expect(editor.locator('[data-type="chart"]')).toHaveCount(0);
});
