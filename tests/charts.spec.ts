import { test, expect } from '@playwright/test';

test('chart commands create editable charts that retain their data after reload', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /^New note/ }).first().click();
  await page.getByRole('dialog').getByLabel('Note title', { exact: true }).fill('Chart data');
  await page.getByRole('button', { name: 'Create note', exact: true }).click();
  const body = page.locator('.note-editor');
  await body.click();
  await body.pressSequentially('/chart ');
  const dialog = page.getByRole('dialog', { name: 'Insert chart', exact: true });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Chart title', exact: true }).fill('Reading each week');
  await dialog.getByLabel('Chart type', { exact: true }).selectOption('line');
  await dialog.getByLabel('Category 1', { exact: true }).fill('Monday');
  await dialog.getByLabel('Value row 1 series 1', { exact: true }).fill('42');
  const negative = dialog.getByLabel('Value row 2 series 1', { exact: true });
  await negative.fill('');
  await negative.pressSequentially('-2.5');
  await expect(negative).toHaveValue('-2.5');
  await dialog.getByRole('button', { name: 'Insert chart', exact: true }).click();
  await expect(body.locator('[data-type="chart"]')).toHaveCount(1);
  await expect(body.locator('.chart-graphic')).toContainText('Reading each week');
  await page.reload();
  await page.getByRole('button', { name: 'Edit chart', exact: true }).click();
  const edit = page.getByRole('dialog', { name: 'Edit chart', exact: true });
  await expect(edit.getByLabel('Category 1', { exact: true })).toHaveValue('Monday');
  await expect(edit.getByLabel('Value row 1 series 1', { exact: true })).toHaveValue('42');
  await edit.getByRole('button', { name: 'Save chart', exact: true }).click();
});

test('graph alias imports spreadsheet data and supports adding series and categories', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /^New note/ }).first().click();
  await page.getByRole('dialog').getByLabel('Note title', { exact: true }).fill('Pasted chart');
  await page.getByRole('button', { name: 'Create note', exact: true }).click();
  await page.locator('.note-editor').click();
  await page.keyboard.type('/graph ');
  const dialog = page.getByRole('dialog', { name: 'Insert chart', exact: true });
  await dialog.getByText('Paste CSV or spreadsheet data', { exact: true }).click();
  await dialog.getByLabel('Paste CSV or spreadsheet data').fill('Category\tActual\tTarget\nJan\t12\t20\nFeb\t18\t20');
  await dialog.getByRole('button', { name: 'Use pasted data', exact: true }).click();
  await expect(dialog.getByLabel('Series 2 name', { exact: true })).toHaveValue('Target');
  await expect(dialog.getByLabel('Value row 2 series 1', { exact: true })).toHaveValue('18');
  await dialog.getByRole('button', { name: 'Add category', exact: true }).click();
  await dialog.getByRole('button', { name: 'Add series', exact: true }).click();
  await expect(dialog.getByLabel('Category 3', { exact: true })).toBeVisible();
  await expect(dialog.getByLabel('Series 3 name', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Insert chart', exact: true }).click();
  await expect(page.locator('.note-editor [data-type="chart"]')).toHaveCount(1);
});

test('unselected note text exposes chart creation in the universal Insert menu', async ({ page }) => {
  await page.goto('/');
  await page.locator('.note-editor').click({ button: 'right' });
  await page.getByRole('menuitem', { name: /^Insert/ }).hover();
  await page.getByRole('menuitem', { name: /^Chart/ }).click();
  await expect(page.getByRole('dialog', { name: 'Insert chart', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('valid pasted data resets incomplete drafts and removed rows clear errors', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /^New note/ }).first().click();
  await page.getByRole('dialog').getByLabel('Note title', { exact: true }).fill('Chart draft recovery');
  await page.getByRole('button', { name: 'Create note', exact: true }).click();
  await page.locator('.note-editor').click();
  await page.keyboard.type('/chart ');
  const dialog=page.getByRole('dialog',{name:'Insert chart',exact:true});
  const value=dialog.getByLabel('Value row 1 series 1',{exact:true});
  await value.fill('');
  await expect(dialog.getByRole('button',{name:'Insert chart',exact:true})).toBeDisabled();
  await dialog.getByText('Paste CSV or spreadsheet data',{exact:true}).click();
  await dialog.getByLabel('Paste CSV or spreadsheet data').fill('Category,Series 1\nA,4\nB,7');
  await dialog.getByRole('button',{name:'Use pasted data',exact:true}).click();
  await expect(value).toHaveValue('4');
  await value.fill('');
  await dialog.getByRole('button',{name:'Remove category 1',exact:true}).click();
  await expect(dialog.getByRole('button',{name:'Insert chart',exact:true})).toBeEnabled();
  await expect(value).toHaveValue('7');
  await dialog.getByRole('button',{name:'Insert chart',exact:true}).click();
  await expect(page.locator('.note-editor [data-type="chart"]')).toHaveCount(1);
});
