import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
let application: ElectronApplication;
let directory: string;
let page: Page;
test.beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'joenotes-native-'));
  application = await _electron.launch({ args: [process.env.JOENOTES_TEST_MAIN || path.resolve('desktop/main.cjs')], env: { ...process.env, JOENOTES_TEST_DATA_DIR: directory } });
  page = await application.firstWindow();
  await page.getByRole('button', { name: /^New note/ }).first().waitFor();
});
test.afterEach(async () => {
  await application?.close();
  await rm(directory, { recursive: true, force: true });
});
async function newNote(title: string) {
  await page.getByRole('button', { name: /^New note/ }).first().click();
  await page.getByRole('dialog').getByLabel('Note title', { exact: true }).fill(title);
  await page.getByRole('button', { name: 'Create note', exact: true }).click();
  const editor = page.locator('.note-editor'); await editor.click(); return editor;
}
test('native named-unit requests identify the source section without importing other units',async()=>{
 const editor=await newNote('Native economics units');
 await editor.pressSequentially('# Markets');await editor.press('Enter');await editor.pressSequentially('Supply and demand determine price.');await editor.press('Enter');
 await editor.pressSequentially('# Production');await editor.press('Enter');await editor.pressSequentially('Costs belong to another unit.');
 const sectionSource=await readFile(path.resolve('desktop/ai-sections.cjs'),'utf8');
 await application.evaluate(({ipcMain},source)=>{
  const module={exports:{} as {resolveNoteSection?:(input:any)=>any}};
  new Function('module',source)(module);
  const resolveNoteSection=module.exports.resolveNoteSection!;
  ipcMain.removeHandler('ai:request');ipcMain.handle('ai:request',(_event,input)=>{
   const resolved=resolveNoteSection(input);
   if(!resolved.scope||JSON.stringify(resolved.input).includes('Costs belong'))throw Error('Section was not isolated');
   return{ok:true,reply:'Markets section only.',placement:'reply',blocks:[],provider:'test',model:'test',scope:{title:resolved.scope.title}};
  });
 },sectionSource);
 await page.getByRole('button',{name:'Show AI assistant',exact:true}).click();
 await page.getByRole('textbox',{name:'Ask AI',exact:true}).fill('Make a study guide from the market unit.');
 await page.getByRole('button',{name:'Send to AI',exact:true}).click();
 await expect(page.locator('.ai-section-scope')).toHaveText('Using: Markets');
 await expect(page.locator('.ai-reply')).toContainText('Markets section only.');
});
test('native table selection stays structured while typing an AI question',async()=>{
  const editor=await newNote('Native AI table');
  await editor.pressSequentially('/table ');
  await page.getByRole('dialog',{name:'Insert table',exact:true}).getByRole('button',{name:'Insert table',exact:true}).click();
  const cells=editor.locator('th,td');
  for(const [index,value]of ['Quantity','Demand','Supply','20','10','30','10','30','10'].entries()){
    await cells.nth(index).click();await page.keyboard.type(value);
  }
  await page.evaluate(()=>window.addEventListener('joenotes:ai-context',event=>{(window as any).capturedTableContext=(event as CustomEvent).detail;}));
  await page.getByRole('button',{name:'Select entire table',exact:true}).click();
  await page.getByRole('button',{name:'Show AI assistant',exact:true}).click();
  await expect(page.getByText('Selected table',{exact:true})).toBeVisible();
  await expect(page.getByRole('table',{name:'Selected table preview',exact:true}).locator('tr')).toHaveCount(3);
  await page.getByRole('textbox',{name:'Ask AI',exact:true}).fill('Explain the demand and supply columns.');
  const selection=await page.evaluate(()=>(window as any).capturedTableContext.selection);
  expect(selection.kind).toBe('table');
  expect(selection.content[0].content.map((row:any)=>row.content.map((cell:any)=>cell.content[0].content[0].text))).toEqual([['Quantity','Demand','Supply'],['20','10','30'],['10','30','10']]);
});
test('native text and highlight colors survive saving and reopening',async()=>{
  const editor=await newNote('Native color notes');
  await editor.pressSequentially('Colorful lecture notes');
  await editor.press('Meta+a');
  await page.getByRole('button',{name:'Formatting tools',exact:true}).click();
  await page.getByRole('button',{name:'Highlight',exact:true}).click();
  await page.getByRole('dialog',{name:'Highlight color',exact:true}).getByRole('button',{name:'Yellow highlight',exact:true}).click();
  await page.getByRole('button',{name:'Text color',exact:true}).click();
  await page.getByRole('dialog',{name:'Text color',exact:true}).getByRole('button',{name:'Blue text',exact:true}).click();
  await expect(editor.locator('[data-text-color]')).toHaveText('Colorful lecture notes');
  await expect(editor.locator('mark')).toHaveText('Colorful lecture notes');
  await page.reload();
  await expect(page.locator('.note-editor [data-text-color]')).toHaveAttribute('data-text-color','#96bcf4');
  await expect(page.locator('.note-editor mark')).toHaveAttribute('data-color','#66562b');
  await page.close();await application.evaluate(({app})=>app.emit('activate'));page=await application.firstWindow();
  await expect(page.locator('.note-editor [data-text-color]')).toHaveAttribute('data-text-color','#96bcf4');
  await expect(page.locator('.note-editor mark')).toHaveAttribute('data-color','#66562b');
});
test('native image imports retain resize and alignment across reopening', async () => {
  await newNote('Native images');
  expect(await page.evaluate(() => typeof window.joeDesktop?.importImageURL)).toBe('function');
  const blocked = await page.evaluate(() => window.joeDesktop!.importImageURL!('http://127.0.0.1/private.png'));
  expect(blocked?.ok).toBe(false);
  await page.getByRole('button', {name:'Formatting tools',exact:true}).click();
  await page.getByRole('button', {name:'Insert images',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Insert images',exact:true})).toBeVisible();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aDV8AAAAASUVORK5CYII=', 'base64');
  await page.getByLabel('Insert image file',{exact:true}).setInputFiles({name:'Native diagram.png',mimeType:'image/png',buffer:png});
  const image=page.locator('.note-image');
  await expect(page.getByRole('toolbar',{name:'Image tools',exact:true})).toBeVisible();
  await page.getByLabel('Image width',{exact:true}).fill('360');
  await page.getByLabel('Image width',{exact:true}).press('Enter');
  await page.getByRole('button',{name:'Align image center',exact:true}).click();
  await page.reload();
  await expect(image).toHaveAttribute('width','360');
  await expect(page.locator('[data-type="image"]')).toHaveAttribute('data-align','center');
  await image.click({button:'right'});
  await expect(page.getByRole('menu',{name:'Image actions',exact:true})).toBeVisible();
  await expect(page.getByRole('menu',{name:'Note actions',exact:true})).toHaveCount(0);
  await page.getByRole('menuitem',{name:/Wrap Text/}).hover();
  await page.getByRole('menuitemradio',{name:'In Front of Text',exact:true}).click();
  await expect(page.locator('[data-type="image"]')).toHaveAttribute('data-layout','front');
  await page.close();
  await application.evaluate(({app})=>app.emit('activate'));
  page=await application.firstWindow();
  await expect(page.locator('.note-image')).toHaveAttribute('width','360');
  await expect(page.locator('[data-type="image"]')).toHaveAttribute('data-align','center');
  await expect(page.locator('[data-type="image"]')).toHaveAttribute('data-layout','front');
});
test('isolated native renderer saves notes across reloads and reopening a Mac window', async () => {
  expect(await page.evaluate(() => typeof (window as unknown as { require?: unknown }).require)).toBe('undefined');
  expect(await application.evaluate(({ app }) => app.getPath('userData'))).toBe(directory);
  const editor = await newNote('Native persistence');
  await editor.pressSequentially('Notes stay on this Mac.');
  await expect.poll(async () => JSON.parse(await readFile(path.join(directory, 'vault.json'), 'utf8')).notes.some((note: {title:string}) => note.title === 'Native persistence')).toBe(true);
  await page.reload();
  await expect(page.locator('.note-editor')).toContainText('Notes stay on this Mac.');
  expect(await page.evaluate(() => (window as unknown as {joeDesktop:{saveVault:(text:string)=>{ok:boolean}}}).joeDesktop.saveVault('{}').ok)).toBe(false);
  await page.close();
  await application.evaluate(({ app }) => app.emit('activate'));
  page = await application.firstWindow();
  await expect(page.locator('.note-editor')).toContainText('Notes stay on this Mac.');
});
test('offline native math fonts load and last equation edit survives an immediate reload', async () => {
  const editor = await newNote('Native equation');
  await editor.pressSequentially('/math ');
  const field = editor.locator('math-field');
  await expect(field).toHaveCount(1);
  await expect(field.locator('[part=keyboard-sink]')).toBeAttached();
  await field.click();
  await expect.poll(() => field.evaluate(element => document.activeElement === element)).toBe(true);
  await page.keyboard.type('1/2');
  await expect.poll(() => field.evaluate((element: HTMLElement) => (element as HTMLElement & {value:string}).value)).toContain('\\frac');
  await expect.poll(() => page.evaluate(() => document.fonts.check('16px KaTeX_Main'))).toBe(true);
  await page.keyboard.type('+3');
  const latex = await field.evaluate((element: HTMLElement) => (element as HTMLElement & {value:string}).value);
  await page.reload();
  await expect.poll(() => page.locator('math-field').evaluate((element: HTMLElement) => (element as HTMLElement & {value:string}).value)).toBe(latex);
});

test('native Insert menu sends only supported actions and subscriptions can be removed', async () => {
  const labels = await application.evaluate(({ Menu }) => Menu.getApplicationMenu()?.items.map(item => item.label));
  expect(labels?.slice(1, 5)).toEqual(['File', 'Edit', 'Insert', 'View']);
  await page.evaluate(() => {
    const state = window as unknown as { joeDesktop: { onInsert: (callback: (action: string) => void) => () => void }; insertActions: string[]; stopInsert: () => void };
    state.insertActions = [];
    state.stopInsert = state.joeDesktop.onInsert(action => state.insertActions.push(action));
  });
  await application.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0];
    window.webContents.send('editor:insert', 'not-a-command');
    window.webContents.send('editor:insert', { action: 'image' });
    window.webContents.send('editor:insert', 'fraction');
  });
  await expect.poll(() => page.evaluate(() => (window as unknown as { insertActions: string[] }).insertActions)).toEqual(['fraction']);
  await page.evaluate(() => (window as unknown as { stopInsert: () => void }).stopInsert());
  await application.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById('insert:table')?.click());
  await expect(page.getByRole('dialog', { name: 'Insert table' })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { insertActions: string[] }).insertActions)).toEqual(['fraction']);
});

test('native AI bridge exposes connection status without keys and handles unconfigured requests quietly',async()=>{
 const status=await page.evaluate(()=>window.joeDesktop!.aiStatus!());
 expect(status.providers).toEqual({groq:false,nvidia:false});
 expect(JSON.stringify(status)).not.toMatch(/nvapi-|gsk_/);
 const result=await page.evaluate(()=>window.joeDesktop!.requestAI!({requestId:'native-test',prompt:'Summarize',note:{id:'note',title:'Test',content:{type:'doc',content:[{type:'paragraph'}]}}}));
 expect(result.ok).toBe(false);
 await page.getByRole('button',{name:'Show AI assistant'}).click();
 await expect(page.getByRole('complementary',{name:'AI assistant'})).toBeVisible();
 await page.getByRole('button',{name:'Summarize',exact:true}).click();
 await expect(page.locator('.ai-message')).toContainText('Connect NVIDIA or Groq');
});

test('native chat history survives reload and Find menu searches note text',async()=>{
 const editor=await newNote('Native history and find');
 await editor.pressSequentially('Demand and demand.');
 const history=[{id:'native-chat',noteId:'native-note',noteTitle:'Test',updatedAt:1,messages:[{id:'m1',role:'user',content:'A saved question'}]}];
 expect(await page.evaluate(value=>window.joeDesktop!.writeAIHistory!(JSON.stringify(value)),history)).toEqual({ok:true});
 await page.reload();expect(await page.evaluate(()=>window.joeDesktop!.readAIHistory!())).toEqual(history);
 await application.evaluate(({Menu})=>Menu.getApplicationMenu()?.getMenuItemById('note:find')?.click());
 await page.getByRole('searchbox',{name:'Find in note'}).fill('demand');
 await expect(page.getByRole('search',{name:'Search current note'})).toContainText('1 of 2');
 await page.getByRole('searchbox',{name:'Find in note'}).press('Enter');
 await expect(page.getByRole('search',{name:'Search current note'})).toContainText('2 of 2');
});
test('native Chart menu creates an editable chart and retains native data after reload', async () => {
  const editor = await newNote('Native chart');
  await application.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById('insert:chart')?.click());
  const dialog = page.getByRole('dialog', { name: 'Insert chart', exact: true });
  await dialog.getByRole('textbox', { name: 'Chart title', exact: true }).fill('Native saved chart');
  await dialog.getByLabel('Value row 1 series 1', { exact: true }).fill('31');
  await dialog.getByRole('button', { name: 'Insert chart', exact: true }).click();
  await expect(editor.locator('[data-type="chart"]')).toHaveCount(1);
  await page.reload();
  await page.getByRole('button', { name: 'Edit chart', exact: true }).click();
  await expect(page.getByRole('dialog').getByLabel('Value row 1 series 1', { exact: true })).toHaveValue('31');
  await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Chart title', exact: true })).toHaveValue('Native saved chart');
});
test('native Insert menu creates an inline fraction and table that survive reload', async () => {
  const editor = await newNote('Native inserts');
  await editor.pressSequentially('A fraction fits here: ');
  await application.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById('insert:fraction')?.click());
  await expect(editor.locator('p math-field')).toHaveCount(1);
  await editor.click();
  await editor.press('ControlOrMeta+End');
  await editor.press('ArrowRight');
  await editor.press('Enter');
  await application.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById('insert:table')?.click());
  await page.getByRole('dialog', { name: 'Insert table' }).getByRole('button', { name: 'Insert table', exact: true }).click();
  await expect(editor.locator('table')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('.note-editor p math-field')).toHaveCount(1);
  await expect(page.locator('.note-editor table')).toHaveCount(1);
});
test('embedded image with default dimensions saves to disk and survives reload', async () => {
  const editor = await newNote('Native image');
  await editor.pressSequentially('A local diagram:');
  await page.getByLabel('Insert image file').setInputFiles({
    name: 'diagram.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aU1sAAAAASUVORK5CYII=', 'base64'),
  });
  await expect(editor.locator('img')).toHaveCount(1);
  await expect.poll(async () => {
    const vault = JSON.parse(await readFile(path.join(directory, 'vault.json'), 'utf8'));
    return JSON.stringify(vault.notes.find((note: {title:string}) => note.title === 'Native image').content);
  }).toContain('data:image/png;base64,');
  await page.reload();
  await expect(page.locator('.note-editor img')).toHaveCount(1);
});

test('school note identity survives native save and application restart', async () => {
  await newNote('Native school identity');
  await page.getByRole('button', { name: 'Note options', exact: true }).click();
  await page.getByRole('button', { name: 'Edit note details', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Physics icon', exact: true }).click();
  await dialog.getByRole('button', { name: 'Blue icon color', exact: true }).click();
  await dialog.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect.poll(async () => {
    const vault = JSON.parse(await readFile(path.join(directory, 'vault.json'), 'utf8'));
    const note = vault.notes.find((note: {title:string}) => note.title === 'Native school identity');
    return [note.icon, note.iconColor];
  }).toEqual(['atom', 'blue']);
  await application.close();
  application = await _electron.launch({ args: [process.env.JOENOTES_TEST_MAIN || path.resolve('desktop/main.cjs')], env: { ...process.env, JOENOTES_TEST_DATA_DIR: directory } });
  page = await application.firstWindow();
  await expect(page.locator('.tree-note.selected [data-note-icon="atom"][data-note-color="blue"]')).toBeVisible();
  await expect(page.locator('.note-title')).toHaveValue('Native school identity');
});

test('native usage telemetry updates the assistant ring without a provider request', async () => {
  const initial = await page.evaluate(() => window.joeDesktop!.aiUsage!());
  expect(initial.providers.groq.remainingFraction).toBeNull();
  expect(initial.providers.nvidia.remainingFraction).toBeNull();
  await page.getByRole('button', { name: 'Show AI assistant', exact: true }).click();
  const ring = page.getByRole('button', { name: /^AI usage:/ });
  await expect(ring).toHaveAccessibleName(/Groq usage unreported/);
  await application.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].webContents.send('ai:usage-updated', {
      updatedAt: Date.now(), providers: {
        groq: { remainingFraction: .2, state: 'reported' },
        nvidia: { remainingFraction: null, state: 'unknown' },
      },
    });
  });
  await expect(ring).toHaveAccessibleName(/Groq low headroom.*NVIDIA usage unreported/);
  await expect(ring.locator('[data-provider="groq"]')).toHaveAttribute('stroke-dasharray', '8 100');
  await ring.click();
  await expect(page.getByRole('dialog')).toContainText('Usage unreported');
  await expect(page.getByRole('dialog')).not.toContainText('%');
});
