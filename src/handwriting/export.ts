import type {Notebook,Page} from './types';
import {PAGE_WIDTH,PAGE_HEIGHT} from './types';
import {drawPage,prepareBackground} from './render';
import {exportName} from './export-name';
export function downloadBlob(name:string,blob:Blob){
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);return true;
}
export async function exportData(name:string,data:string,kind:'json'|'svg'|'png'){
 name=exportName(name,kind);
 if(window.joeWrites)return window.joeWrites.exportFile(name,data,kind);
 const blob=kind==='png'?await fetch(data).then(r=>r.blob()):new Blob([data],{type:kind==='json'?'application/json':'image/svg+xml'});
 return downloadBlob(name,blob);
}
export async function pagePNG(page:Page){await prepareBackground(page);const c=document.createElement('canvas');c.width=PAGE_WIDTH*2;c.height=PAGE_HEIGHT*2;drawPage(c.getContext('2d')!,page,{paper:true,scale:2});return c.toDataURL('image/png');}
export function backup(book:Notebook){return exportData(`${book.title||'JoeWrites'}.joewrites.json`,JSON.stringify(book,null,2),'json');}
