import {test,expect} from '@playwright/test';
test('public entrance offers accounts, downloads and local writing',async({page})=>{
 await page.goto('/');
 await expect(page.getByRole('heading',{name:'OrbitNotes'})).toBeVisible();
 await expect(page.getByRole('link',{name:/Downloads/})).toHaveAttribute('href',/OrbitNotes\/releases/);
 await page.getByRole('button',{name:'Create account'}).click();
 await expect(page.getByLabel('Username')).toBeVisible();
 await page.getByRole('button',{name:'Use on this device'}).click();
 await expect(page.getByRole('textbox',{name:'Note body'})).toBeVisible();
});
