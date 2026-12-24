import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { desktopPolicy } from './stage-desktop.mjs';
import { buildPortable } from './build-portable.mjs';

test('reject unknown targets and path-like product names', async () => {
  await assert.rejects(buildPortable({ target: 'mac' }), /platform/);
  await assert.rejects(buildPortable({ name: '../Escape' }), /name/);
});

test('build portable archives with the desktop runtime and no development or private data', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'portable-fixture-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const output = path.join(root, 'archives');
  const dist = path.join(root, 'dist');
  for (const folder of ['desktop', 'dist/icons','dist/joecells','dist/fonts']) await fs.mkdir(path.join(root, folder), { recursive: true });
  for (const file of ['index.html','notebook.html']) await fs.writeFile(path.join(dist,file), '<head></head>');
  for (const file of ['desktop/main.cjs','desktop/test.test.cjs','desktop/vault.json','dist/.env','dist/secret.map']) {
    await fs.writeFile(path.join(root, file), 'fixture');
  }
  await fs.copyFile(new URL('../public/icons/icon-192.png',import.meta.url), path.join(dist,'icons/icon-192.png'));
  await fs.writeFile(path.join(root,'package.json'), JSON.stringify({ version: '1.0.0' }));
  for (const file of ['LICENSE','dist/third-party-licenses.md','dist/joecells/THIRD-PARTY-NOTICES.txt','dist/joecells/ZETAJS-LICENSE','dist/fonts/KATEX-LICENSE','dist/fonts/FONT-LICENSE.txt','dist/joecells/ZetaOffice-Licenses.html','dist/joecells/PDFJS-APACHE-LICENSE.txt'])await fs.writeFile(path.join(root,file),'Fixture license');
  const pack = async ({dir, out, name, platform, arch, asar, icon}) => {
    assert.equal(arch,'x64');
    assert.equal(asar,true);
    if (platform === 'win32') assert.equal((await fs.readFile(icon)).readUInt16LE(2),1);
    assert.deepEqual(await fs.readdir(path.join(dir,'desktop')),['main.cjs']);
    assert.deepEqual((await fs.readdir(path.join(dir,'dist'))).sort(),['fonts','icons','index.html','joecells','notebook.html','third-party-licenses.md']);
    assert.equal(JSON.parse(await fs.readFile(path.join(dir,'package.json'))).productName,name);
    for (const file of ['index.html','notebook.html']) {
      assert.match(await fs.readFile(path.join(dir,'dist',file),'utf8'),/Content-Security-Policy/);
    }
    const folder = path.join(out, name + '-' + platform);
    await fs.mkdir(path.join(folder,'resources'), {recursive:true});
    await fs.writeFile(path.join(folder,'resources','app.asar'),'data');
    await fs.writeFile(path.join(folder, platform === 'win32' ? name+'.exe' : name),'runner',{mode:0o755});
    return [folder];
  };
  await buildPortable({ root, output, dist, pack, name:'OrbitNotes' });
  const windows = path.join(output,'OrbitNotes-Windows-x64.zip');
  const linux = path.join(output,'OrbitNotes-Linux-x64.tar.gz');
  assert.match(execFileSync('unzip',['-Z1',windows],{encoding:'utf8'}),/OrbitNotes\/OrbitNotes\.exe/);
  assert.match(execFileSync('tar',['-tzf',linux],{encoding:'utf8'}),/OrbitNotes\/OrbitNotes/);
});

test('native frames, app menus and profile naming are platform-aware', async () => {
  const {runInNewContext} = await import('node:vm');
  const {createRequire} = await import('node:module');
  const entry = new URL('../desktop/main.cjs',import.meta.url);
  const source = await fs.readFile(entry,'utf8');
  const require = createRequire(entry);
  for (const platform of ['win32','linux','darwin']) {
    let options, template, title='OrbitNotes', ready;
    const noop = () => {};
    const electron = {
      app:{ on:noop, whenReady:()=>({then:fn=>{ready=fn;return {catch:noop}}}),
        setName:value=>{title=value},getName:()=>title,getPath:()=>os.tmpdir() },
      BrowserWindow:class {
        constructor(config){options=config}
        webContents={setWindowOpenHandler:noop,on:noop,once:noop};
        on=noop;once=noop;loadURL=async()=>{};
      },
      protocol:{registerSchemesAsPrivileged:noop},ipcMain:{on:noop,handle:noop},
      Menu:{setApplicationMenu:noop,buildFromTemplate:config=>{template=config}},
    };
    const dependencies = {
      electron, 'node:fs/promises':{readFile:async()=>'"complete"'},
      './app-protocol.cjs':{installAppProtocol:noop}, './storage.cjs':{loadVault:()=>({})},
      './ai-service.cjs':{createAIService:noop}, './photos-picker.cjs':{createPhotosPicker:()=>({close:noop})},
    };
    runInNewContext(source,{require:id=>dependencies[id] || require(id),
      process:{platform,resourcesPath:'/resources',env:{}},__dirname:'/desktop'});
    await ready();
    assert.equal(options.titleBarStyle,platform==='darwin'?'hiddenInset':undefined);
    assert.equal(options.webPreferences.sandbox,true);
    assert.equal(template[0].submenu.some(item=>item.role==='services'),platform==='darwin');
    assert.equal(template[0].label,title);
    if(platform!=='darwin')assert.equal(title,'OrbitNotes');
  }
});

test('desktop connections match the configured HTTPS project without adding credentials or wildcards', () => {
  assert.ok(desktopPolicy('https://example.supabase.co/').includes("connect-src 'self' https://example.supabase.co wss://example.supabase.co;"));
  assert.ok(desktopPolicy().includes("connect-src 'self';"));
  for (const value of ['https://evil.invalid/', 'https://user@example.supabase.co/', 'https://example.supabase.co/?key=foo','https://example.supabase.co/path'])
    assert.throws(()=>desktopPolicy(value));
});
