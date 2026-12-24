// Package the render build and runtime allowlist only. Never copy an existing
// application profile, local environment files, a developer home, or test data.
import fs from 'node:fs/promises';
import path from 'node:path';
import { loadEnv } from 'vite';

export function desktopPolicy(projectURL) {
  let connection = "'self'";
  if (projectURL) {
    const url = new URL(projectURL);
    if (url.protocol !== 'https:' || !/^[-a-z0-9]+\.supabase\.(co|in)$/.test(url.hostname)
      || url.username || url.password || url.search || url.hash || url.port || url.pathname !== '/') {
      throw new Error('Invalid public Supabase project origin for the desktop package.');
    }
    connection += ' ' + url.origin + ' wss://' + url.host;
  }
  return "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src " + connection + "; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-src 'self'";
}

export async function stageDesktop({root,dist,dir,name,version}) {
  const policy = desktopPolicy(loadEnv('production',root,'VITE_SUPABASE_URL').VITE_SUPABASE_URL);
  await fs.cp(dist,path.join(dir,'dist'),{recursive:true,filter:async file=>{
    const base=path.basename(file);
    if(base.startsWith('.') || /\.map$|^(vault|ai-history|ai-credentials|ai-usage)\.json(?:[.-]|$)/i.test(base))return false;
    if((await fs.lstat(file)).isSymbolicLink())throw Error('Unexpected symlink in web build');
    return true;
  }});
  for(const file of ['index.html','notebook.html']){
    const entry=path.join(dir,'dist',file),html=await fs.readFile(entry,'utf8');
    if(!html.includes('<head>'))throw Error('Expected a complete app build');
    await fs.writeFile(entry,html.replace('<head>',`<head><meta http-equiv="Content-Security-Policy" content="${policy}">`));
  }
  await fs.mkdir(path.join(dir,'desktop'));
  for(const file of await fs.readdir(path.join(root,'desktop'),{withFileTypes:true})){
    if(file.isFile() && file.name.endsWith('.cjs') && !file.name.endsWith('.test.cjs')){
      await fs.copyFile(path.join(root,'desktop',file.name),path.join(dir,'desktop',file.name));
    }
  }
  await fs.copyFile(path.join(root,'LICENSE'),path.join(dir,'LICENSE'));
  await fs.writeFile(path.join(dir,'package.json'),JSON.stringify({
    name:name.toLowerCase(),productName:name,version,main:'desktop/main.cjs',
    description:'Notes, handwriting and spreadsheets',author:name+' contributors',license:'MIT'
  }));
}

// Put legal materials outside the asar, where a user can open them without
// specialist tools. Keep Electron's own LICENSE separate from the app license.
export async function copyNotices(root, dist, destination) {
  await fs.mkdir(destination,{recursive:true});
  await fs.copyFile(path.join(root,'LICENSE'),path.join(destination,'OrbitNotes-LICENSE.txt'));
  const sources=[
    ['third-party-licenses.md','Frontend-dependencies.md'],
    ['joecells/THIRD-PARTY-NOTICES.txt','Spreadsheet-notices.txt'],
    ['joecells/ZETAJS-LICENSE','ZetaJS-LICENSE.txt'],
    ['fonts/KATEX-LICENSE','KaTeX-LICENSE.txt'],
    ['fonts/FONT-LICENSE.txt','Math-fonts-LICENSE.txt'],
    ['joecells/ZetaOffice-Licenses.html','ZetaOffice-Licenses.html'],
    ['joecells/PDFJS-APACHE-LICENSE.txt','PDFJS-APACHE-LICENSE.txt'],
  ];
  for(const [src,dest] of sources)await fs.copyFile(path.join(dist,src),path.join(destination,dest));
}
