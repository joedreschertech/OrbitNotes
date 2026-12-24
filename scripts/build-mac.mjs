import { stageDesktop, copyNotices } from './stage-desktop.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { packager } from '@electron/packager';
import { buildPhotosPicker } from './build-photos.mjs';
const require = createRequire(import.meta.url);
const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const webDist = process.env.JOENOTES_BUILD_OUTPUT ? path.resolve(process.env.JOENOTES_BUILD_OUTPUT) : path.join(project, 'dist');
// Keep build intermediates off cloud-backed Documents volumes.
const buildRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'joenotes-build-'));
try {
const staging = path.join(buildRoot, 'stage');
const buildDirectory = path.join(buildRoot, 'bundles');
const version = JSON.parse(await fs.readFile(path.join(project, 'package.json'), 'utf8')).version;
const destination = path.join(buildRoot, 'signed', 'OrbitNotes.app');
const outputBundle = path.join(os.homedir(), '.cache','joenotes-build',process.env.MAC_ARCH==='x64'?'Intel/OrbitNotes.app':'OrbitNotes.app');
await fs.mkdir(path.dirname(outputBundle),{recursive:true});
await fs.access(path.join(webDist, 'index.html'));
await fs.rm(staging, { recursive: true, force: true });
await fs.mkdir(staging, { recursive: true });
await stageDesktop({root:project,dist:webDist,dir:staging,name:'OrbitNotes',version});
const icon = path.join(project, 'desktop', 'icon.icns');
const hasIcon = await fs.access(icon).then(() => true, () => false);
const bundles = await packager({
  dir: staging, out: buildDirectory, name: 'OrbitNotes', platform: 'darwin', arch: process.env.MAC_ARCH==='x64'?'x64':'arm64',
  electronVersion: require('electron/package.json').version,
  appBundleId: 'com.josephdrescher.joenotes', appCategoryType: 'public.app-category.productivity',
  appVersion: version, buildVersion: version, overwrite: true, asar: true,
  extendInfo: {NSPhotoLibraryUsageDescription:'Choose photos from your library to insert into your OrbitNotes notes. Only photos you select are copied into a note.'},
  ...(hasIcon ? { icon } : {}),
});
const source = path.join(bundles[0], 'OrbitNotes.app');
await fs.rm(destination, { recursive: true, force: true });
await fs.cp(source, destination, { recursive: true, dereference: false, verbatimSymlinks: true });
const notices = path.join(destination,'Contents','Resources','licenses');
await copyNotices(project,webDist,notices);
for (const [from,to] of [['LICENSE','Electron-LICENSE.txt'],['LICENSES.chromium.html','Chromium-licenses.html']]) {
  await fs.copyFile(path.join(bundles[0],from),path.join(notices,to));
}
await buildPhotosPicker(path.join(destination,'Contents','Resources','PhotosPicker.app'));
async function verifyLinks(directory) {
  for (const item of await fs.readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, item.name);
    if (item.isDirectory()) await verifyLinks(file);
    if (item.isSymbolicLink()) {
      const target = await fs.readlink(file);
      const resolved = path.resolve(path.dirname(file), target);
      if (path.isAbsolute(target) || !resolved.startsWith(destination + path.sep)) throw new Error(`Bundle link escapes the app: ${file}`);
      await fs.access(file);
    }
  }
}
await verifyLinks(destination);
const run = promisify(execFile);
await run('/usr/bin/xattr', ['-cr', destination]);
await run('/usr/bin/xattr', ['-dr', 'com.apple.FinderInfo', destination]).catch(error => {
  if (!String(error.stderr).includes('No such xattr')) throw error;
});
await run('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', destination]);
// Finder may assign bundle flags while signing. Clear them after signing too.
await run('/usr/bin/xattr', ['-cr', destination]);
await run('/usr/bin/xattr', ['-dr', 'com.apple.FinderInfo', destination]).catch(error => {
  if (!String(error.stderr).includes('No such xattr')) throw error;
});
await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', destination]);
await fs.rm(outputBundle, { recursive: true, force: true });
await run('/usr/bin/ditto', ['--norsrc', destination, outputBundle]);
await run('/usr/bin/xattr', ['-cr', outputBundle]);
console.log(`Built ${outputBundle}`);
} finally {
  await fs.rm(buildRoot, { recursive: true, force: true });
}
