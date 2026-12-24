import { test, expect } from '@playwright/test';

test('Georgia is restricted to the oversized unboxed title header and long titles wrap', async ({ page }) => {
  await page.goto('/');
  const title = page.getByRole('textbox', { name: 'Note title', exact: true });
  await expect(title).toHaveJSProperty('tagName', 'TEXTAREA');
  const font = await title.evaluate(async element => {
    await document.fonts.ready;
    return { family: getComputedStyle(element).fontFamily, size: parseFloat(getComputedStyle(element).fontSize), loaded: document.fonts.check('80px Georgia') };
  });
  expect(font.family).toContain('Georgia'); expect(font.size).toBeGreaterThan(72); expect(font.loaded).toBe(true);
  expect(await page.locator('.note-heading').evaluate(element=>{const style=getComputedStyle(element);return{radius:style.borderRadius,top:style.borderTopWidth,bottom:style.borderBottomWidth,background:style.backgroundColor};})).toEqual({radius:'0px',top:'0px',bottom:'1px',background:'rgba(0, 0, 0, 0)'});
  for (const selector of ['.note-editor', '.topbar', '.sidebar']) {
    expect(await page.locator(selector).evaluate(element => getComputedStyle(element).fontFamily)).not.toContain('Georgia');
  }
  await title.fill('A long title that deserves room to breathe and wraps across several lines');
  await expect.poll(() => title.evaluate(element => element.clientHeight >= element.scrollHeight)).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await title.evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThan(72);
  await expect.poll(() => title.evaluate(element => element.clientHeight >= element.scrollHeight)).toBe(true);
});

test('title scrolls away while formatting tools always appear beneath the top bar', async ({ page }) => {
  await page.goto('/');
  await page.locator('.note-editor').evaluate(element => { element.style.minHeight = '2400px'; });
  await page.locator('.writing-pane').evaluate(element => { element.scrollTop = 650; });
  const topbar = await page.locator('.topbar').boundingBox();
  await expect.poll(async()=>{const heading=await page.locator('.note-heading').boundingBox();return heading!.y+heading!.height;}).toBeLessThan(topbar!.y + topbar!.height);
  await page.getByRole('button', { name: 'Formatting tools', exact: true }).click();
  const toolbar = page.locator('.editor-toolbar'); await expect(toolbar).toBeVisible();
  expect(await toolbar.evaluate(element => element.parentElement?.classList.contains('format-toolbar-host'))).toBe(true);
  const bounds = await toolbar.boundingBox();
  expect(bounds!.y).toBeGreaterThanOrEqual(topbar!.y + topbar!.height);
  expect(bounds!.y).toBeLessThan(topbar!.y + topbar!.height + 12);
  await page.locator('.writing-pane').evaluate(element => { element.scrollTop += 500; });
  expect((await toolbar.boundingBox())!.y).toBe(bounds!.y);
});
