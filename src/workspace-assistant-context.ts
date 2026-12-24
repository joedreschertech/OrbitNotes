import type {Vault} from './vault';

export function buildWorkspaceIndex(vault:Vault,activeFolderId:string|null,activeNoteId:string|null,activePageId:string|null){
 const folders=vault.folders.map(({id,name,parentId})=>({id,name,parentId}));
 const notes=[...vault.notes].sort((left,right)=>Number(right.id===activeNoteId)-Number(left.id===activeNoteId)).map(note=>({
  id:note.id,title:note.title,folderId:note.folderId,kind:note.kind??'note' as const,
  ...(note.notebook?{pages:note.notebook.pages.map((page,index)=>({id:page.id,label:`Page ${index+1}`}))}:{}),
 }));
 return {activeFolderId,activePageId,folders,notes};
}

export type WorkspaceIndex=ReturnType<typeof buildWorkspaceIndex>;
export type WorkspaceProposal={changes:string[];apply:()=>Promise<void>};

export function limitWorkspaceIndex(index:WorkspaceIndex,prompt:string){
 const limit=26_000;
 if(JSON.stringify(index).length<=limit)return index;
 const requested=prompt.toLowerCase();
 const notes=[...index.notes].sort((left,right)=>Number(requested.includes(right.title.toLowerCase()))-Number(requested.includes(left.title.toLowerCase())));
 let remaining=limit-500;
 const fits=(record:unknown)=>{
  const size=JSON.stringify(record).length+1;
  if(size>remaining)return false;
  remaining-=size;return true;
 };
 const folders=index.folders.filter(fits);
 return {...index,truncated:true,folders,notes:notes.filter(fits)};
}

// Only a current, direct request can apply a proposal automatically.
export function requestsWorkspaceChange(prompt:string){
 const clean=prompt.trim();
 if (/^(?:do not|don't|never)\b|\b(?:don't|do not|without)\s+(?:actually\s+)?(?:apply|make|move|create|rename)\b/i.test(clean))return false;
 const match=clean.match(/^(?:(?:please|can you|could you|would you|i want you to|i['’]d like you to)\s+)*(create|make|write|generate|start|add|move|transfer|relocate|put|place|rename|organize|split|extract|set\s+up)\b/i);
 if(!match)return false;
 const command=match[1].toLowerCase();
 const rest=clean.slice(match[0].length).trim();
 if (/^(?:create|make|write|generate|start|add|set\s+up)$/.test(command)) {
  return /^(?:(?:me|us|a|an|the|new|typed|blank)\s+)*(?:folders?|notebooks?|notes?)\b/i.test(rest)
   || /^(?:a|an|the)\s+(?!.*\b(?:to|from|in|into|on)\b)[\w-]+\s+(?:folder|notebook|note)\b/i.test(rest.split(/[,.;]/,1)[0])
   || /\b(?:into|as|in)\s+(?:a|an)\s+new\s+(?:note|notebook)\b/i.test(rest);
 }
 return /\b(?:notes?|notebooks?|folders?|pages?)\b/i.test(rest);
}

export function isWorkspaceOrganization(prompt:string){
 return requestsWorkspaceChange(prompt)
  && !/\b(?:summari[sz]\w*|based on|from (?:the |this |my )?(?:handwriting|writing|pages?)|transcrib\w*)\b/i.test(prompt);
}
