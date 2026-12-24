import {extractText,type Folder,type Note} from './vault';
export function folderTrail(folders:Folder[],id:string|null):Folder[]{
 const trail:Folder[]=[];let cursor=id;
 while(cursor!==null&&!trail.some(f=>f.id===cursor)){const folder=folders.find(f=>f.id===cursor);if(!folder)break;trail.unshift(folder);cursor=folder.parentId;}
 return trail;
}
export function notePreview(note:Note):string{
 if(note.kind==='notebook'&&note.notebook){const pages=note.notebook.pages.length,strokes=note.notebook.pages.reduce((sum,page)=>sum+page.strokes.length,0);return `Notebook · ${pages} ${pages===1?'page':'pages'} · ${strokes} ${strokes===1?'stroke':'strokes'}`;}
 const text=extractText(note.content).replace(/\s+/g,' ').trim();
 if(!text)return 'An empty page, ready for your next thought.';
 return text.length>110?`${text.slice(0,106).replace(/\s+\S*$/,'')}…`:text;
}
export function previewKey(note:Note):string{
 const text=note.title+'\n'+(note.kind==='notebook'?JSON.stringify(note.notebook):extractText(note.content));let hash=2166136261;
 for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),16777619);
 return `${note.id}:${hash>>>0}`;
}
