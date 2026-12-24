import {expect,test} from '@playwright/test';

test('assistant creates and moves workspace items, preserving notebook ink after reload',async({page})=>{
 await page.addInitScript(()=>{
  const noteContent={type:'doc',content:[{type:'paragraph'}]};
  const ink={id:'stroke',tool:'pen',penStyle:'ballpoint',color:'#212121',width:4,opacity:1,points:[{x:100,y:100,pressure:.5,time:1},{x:180,y:120,pressure:.5,time:2}]};
  const makePage=(id:string,strokes:unknown[]=[])=>({id,paper:'blank',bookmarked:false,texts:[],strokes});
  const stored=localStorage.getItem('assistant-workspace-test');
  const start={version:1,activeNoteId:'economics',folders:[],notes:[
   {id:'economics',title:'Economics',kind:'notebook',folderId:null,createdAt:1,updatedAt:1,content:noteContent,notebook:{version:1,id:'economics',title:'Economics',updatedAt:new Date(1).toISOString(),pages:[makePage('p1',[ink]),makePage('p2')]}},
   {id:'summary',title:'Summary',folderId:null,createdAt:1,updatedAt:1,content:noteContent},
  ]};
  window.joeDesktop={
   initialVault:stored?JSON.parse(stored):start,
   saveVault:json=>{localStorage.setItem('assistant-workspace-test',json);return {ok:true};},
   download:async()=>({ok:true}),aiStatus:async()=>({available:true,providers:{groq:true,nvidia:false},secureStorage:true}),
   requestAI:async input=>{
    if(input.handwriting)throw new Error('Organizing pages should not send images');
    if(!input.workspace?.notes.find(note=>note.id==='economics')?.pages?.length)throw new Error('Missing workspace page metadata');
    if(input.prompt.startsWith('Move'))return {ok:true,reply:'I can move page 1 to its own notebook.',placement:'reply',model:'mock',provider:'mock',workspaceActions:[
     {type:'move_pages',sourceNotebookId:'economics',pageIds:['p1'],newNotebook:{title:'Exam Prep',folderId:null}},
    ]};
    return {ok:true,reply:'I can organize your study materials.',placement:'reply',model:'mock',provider:'mock',workspaceActions:[
     {type:'create_folder',name:'Study',ref:'study'},
     {type:'create_note',title:'Checklist',folderId:'@study',markdown:'## Before the exam'},
     {type:'move_note',noteId:'summary',folderId:'@study'},
    ]};
   },
  };
 });
 await page.goto('/');
 await expect(page.frameLocator('.notebook-frame').getByTestId('ink-canvas').first()).toBeVisible();
 await page.getByRole('button',{name:'Show AI assistant'}).click();
 await page.getByRole('textbox',{name:'Ask AI'}).fill('Move page 1 into a new notebook called Exam Prep');
 await page.getByRole('button',{name:'Send to AI'}).click();
 await expect(page.getByRole('region',{name:'Applied workspace changes'})).toContainText('Exam Prep');
 await expect(page.getByRole('status').filter({hasText:'Workspace updated.'})).toBeVisible();
 await expect(page.frameLocator('.notebook-frame').getByTestId('ink-canvas').first()).toBeVisible();
 await page.getByRole('button',{name:'Notes',exact:true}).first().click();
 await page.getByRole('textbox',{name:'Ask AI'}).fill('Create a Study folder, write a note called Checklist and move Summary there');
 await page.getByRole('button',{name:'Send to AI'}).click();
 await expect(page.getByRole('region',{name:'Applied workspace changes'})).toContainText('Checklist');
 await expect(page.getByRole('status').filter({hasText:'Workspace updated.'})).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('assistant-workspace-test')??'{}').notes?.length)).toBe(4);
 await page.reload();
 await expect(page.frameLocator('.notebook-frame').getByTestId('ink-canvas').first()).toBeVisible();
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('assistant-workspace-test')!));
 expect(saved.notes.find((note:{title:string})=>note.title==='Exam Prep').notebook.pages[0].strokes[0].id).toBe('stroke');
 expect(saved.notes.find((note:{id:string})=>note.id==='economics').notebook.pages.map((p:{id:string})=>p.id)).toEqual(['p2']);
 const folder=saved.folders.find((item:{name:string})=>item.name==='Study');
 expect(saved.notes.find((note:{title:string})=>note.title==='Checklist')).toMatchObject({folderId:folder.id,content:{content:[{type:'heading'}]}});
 expect(saved.notes.find((note:{id:string})=>note.id==='summary').folderId).toBe(folder.id);
});
