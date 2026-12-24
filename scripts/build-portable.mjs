import { stageDesktop, copyNotices } from './stage-desktop.mjs';
// Cross-package Windows and Linux from a macOS or Linux build host after npm run build.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { packager } from '@electron/packager';

const run = promisify(execFile);
const require = createRequire(import.meta.url);
const project = fileURLToPath(new URL('../', import.meta.url));
// ICO accepts a PNG payload, so no external icon conversion tools are needed.
async function windowsIcon(dir, temp) {
  const png = await fs.readFile(path.join(dir,'dist','icons','icon-192.png'));
  if (png.readUInt32BE(16) !== 192 || png.readUInt32BE(20) !== 192) throw new Error('Expected a 192px app icon');
  const header = Buffer.from([0,0,1,0,1,0,192,192,0,0,1,0,32,0,0,0,0,0,22,0,0,0]);
  header.writeUInt32LE(png.length,14);
  const icon = path.join(temp,'icon.ico');
  await fs.writeFile(icon,Buffer.concat([header,png]));
  return icon;
}

async function archive(bundle, name, platform, output) {
  const cwd = path.dirname(bundle);
  const app = path.join(cwd,name);
  const windows = platform === 'win32';
  await fs.rename(bundle,app);
  await fs.access(path.join(app,windows ? name+'.exe' : name));
  await fs.access(path.join(app,'resources','app.asar'));
  const file = name + (windows ? '-Windows-x64.zip' : '-Linux-x64.tar.gz');
  const dest = path.join(cwd,file);
  const options = {cwd, env:{...process.env,COPYFILE_DISABLE:'1'}};
  if (windows) {
    await run('zip',['-q','-X','-r',dest,name],options);
    await run('unzip',['-tq',dest]);
  } else {
    const ownership = process.platform === 'darwin'
      ? ['--uid','0','--gid','0','--uname','root','--gname','root','--no-xattrs']
      : ['--owner=0','--group=0','--numeric-owner'];
    await run('tar',[...ownership,'-czf',dest,name],options);
    await run('tar',['-tzf',dest]);
  }
  await fs.mkdir(output,{recursive:true});
  await fs.copyFile(dest,path.join(output,file));
  console.log('Verified',path.join(output,file));
}

export async function buildPortable({
  root=project, output=path.join(os.homedir(),'.cache','joenotes-build'), target='all',
  dist=process.env.JOENOTES_BUILD_OUTPUT || path.join(root,'dist'),
  name=process.env.PRODUCT_NAME || 'OrbitNotes', pack=packager,
}={}) {
  if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,50}$/.test(name)) throw new Error('Invalid product name');
  if (!['all','win32','linux'].includes(target)) throw new Error('Unknown platform. Use win32, linux or all.');
  const {version} = JSON.parse(await fs.readFile(path.join(root,'package.json'),'utf8'));
  const temp = await fs.mkdtemp(path.join(os.tmpdir(),'portable-'));
  try {
    const dir = path.join(temp,'stage');
    await stageDesktop({root,dist,dir,name,version});
    for (const platform of target === 'all' ? ['win32','linux'] : [target]) {
      const [bundle] = await pack({dir,name,platform,arch:'x64',asar:true,prune:false,
        appVersion:version, out:path.join(temp,platform),electronVersion:require('electron/package.json').version,
        ...(platform === 'win32' ? {icon:await windowsIcon(dir,temp)} : {})});
      await copyNotices(root,dist,path.join(bundle,'licenses'));
      await archive(bundle,name,platform,output);
    }
  } finally {
    await fs.rm(temp,{recursive:true,force:true});
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildPortable({output:process.argv[2],target:process.argv[3]});
}
