export function exportName(name:string,kind:'json'|'svg'|'png'|'pdf'):string{
 const extension=`.${kind}`;
 const base=name.replace(/[\\/]/g,'-').replace(/[\u0000-\u001f]/g,'').replace(/^\.+/,'').replace(new RegExp(`\\.${kind}$`,'i'),'').trim();
 return `${base.slice(0,180-extension.length)||'JoeWrites'}${extension}`;
}
