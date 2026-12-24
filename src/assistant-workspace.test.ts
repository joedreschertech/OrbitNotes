import {describe, expect, it} from 'vitest';
import {applyWorkspaceActions} from './assistant-workspace';
import {createPage} from './handwriting/model';
import type {Page} from './handwriting/types';
import {createFolder, createNote, createNotebookNote, normalizeVault, serializeVault, updateNote, type Vault} from './vault';

const image = 'data:image/png;base64,iVBORw0KGgo=';
const richPage: Page = {
  ...createPage('dots'), id:'rich', bookmarked:true, background:image, sourceName:'Worksheet.pdf',
  strokes:[{id:'ink',tool:'pen',color:'#112233',width:2,opacity:1,penStyle:'fountain',points:[{x:1,y:2,time:3,pressure:.5}]}],
  texts:[{id:'text',text:'Hello',x:3,y:4,color:'#112233',size:12}],
  images:[{id:'picture',src:image,x:5,y:6,width:20,height:25,originalWidth:100,originalHeight:125,sourceName:'Diagram.png'}],
};
const empty = ():Vault => ({version:1,folders:[],notes:[],activeNoteId:null});
const byId = (vault:Vault,id:string) => vault.notes.find(note=>note.id===id)!;
function fixture() {
  let vault=createFolder(empty(),'School',null,'school');
  vault=createNote(vault,'Draft',null,'draft',1);
  vault=createNotebookNote(vault,'Source','school','source',1);
  vault=createNotebookNote(vault,'Destination',null,'destination',1);
  const source=byId(vault,'source').notebook!;
  vault=updateNote(vault,'source',{notebook:{...source,pages:[{...createPage('grid'),id:'first'},richPage]}},1);
  return {...vault,activeNoteId:'source'};
}

describe('Assistant workspace actions',()=>{
  it('creates nested folders and rich notes, renames an existing note, and moves items using references',()=>{
    const original=fixture();
    const result=applyWorkspaceActions(original,[
      {type:'create_folder',name:'Projects',parentId:'school',ref:'projects'},
      {type:'create_folder',name:'Archive',ref:'archive'},
      {type:'create_note',title:'Guide',folderId:'@projects',markdown:'# **Plan**\n\n- Write',ref:'guide'},
      {type:'rename_note',noteId:'draft',title:'Research'},
      {type:'move_note',noteId:'draft',folderId:'@projects'},
      {type:'move_folder',folderId:'@projects',parentId:'@archive'},
      {type:'move_note',noteId:'@guide',folderId:null},
      {type:'create_notebook',title:'Scratch',folderId:'@projects'},
    ],5);
    const projects=result.vault.folders.find(folder=>folder.name==='Projects')!;
    const archive=result.vault.folders.find(folder=>folder.name==='Archive')!;
    const guide=result.vault.notes.find(note=>note.title==='Guide')!;
    expect(projects.parentId).toBe(archive.id);
    expect(guide.folderId).toBeNull();
    expect(guide.content).toMatchObject({content:[{type:'heading',content:[{text:'Plan',marks:[{type:'bold'}]}]},{type:'bulletList'}]});
    expect(byId(result.vault,'draft')).toMatchObject({title:'Research',folderId:projects.id,updatedAt:5});
    expect(result.vault.notes.find(note=>note.title==='Scratch')).toMatchObject({folderId:projects.id,kind:'notebook'});
    expect(result.vault.activeNoteId).toBe(original.activeNoteId);
    expect(byId(original,'draft').title).toBe('Draft');
    expect(result.changedNotebookIds).toEqual([]);
    expect(result.changes).toHaveLength(8);
  });

  it('transfers ink, typed text, imported backgrounds and images as complete pages',()=>{
    const original=fixture();
    const result=applyWorkspaceActions(original,[{type:'move_pages',sourceNotebookId:'source',pageIds:['rich'],destinationNotebookId:'destination'}],5);
    expect(byId(result.vault,'destination').notebook!.pages).toEqual([...byId(original,'destination').notebook!.pages,richPage]);
    expect(byId(result.vault,'source').notebook!.pages.map(page=>page.id)).toEqual(['first']);
    expect(byId(original,'source').notebook!.pages[1]).toEqual(richPage);
    expect(result.changedNotebookIds).toEqual(['source','destination']);
    expect(normalizeVault(JSON.parse(serializeVault(result.vault)))).toEqual(result.vault);
  });

  it('creates a dedicated notebook with just the moved pages and leaves an empty source page when needed',()=>{
    const result=applyWorkspaceActions(fixture(),[{type:'move_pages',sourceNotebookId:'source',pageIds:['first','rich'],newNotebook:{title:'Collected',folderId:'school'}}],5);
    const destination=result.vault.notes.find(note=>note.title==='Collected')!;
    expect(destination).toMatchObject({kind:'notebook',folderId:'school'});
    expect(destination.notebook!.pages.map(page=>page.id)).toEqual(['first','rich']);
    expect(byId(result.vault,'source').notebook!.pages).toMatchObject([{paper:'grid',strokes:[],texts:[]}]);
    expect(result.changedNotebookIds).toEqual(['source',destination.id]);
  });

  it('preserves both copies when a duplicated notebook shares a page ID',()=>{
    const original=fixture();
    const destination=byId(original,'destination').notebook!;
    const vault=updateNote(original,'destination',{notebook:{...destination,pages:[richPage]}},2);
    const result=applyWorkspaceActions(vault,[{type:'move_pages',sourceNotebookId:'source',pageIds:['rich'],destinationNotebookId:'destination'}]);
    const pages=byId(result.vault,'destination').notebook!.pages;
    expect(pages[0].id).toBe('rich');
    expect(pages[1].id).not.toBe('rich');
    expect(pages[1]).toEqual({...richPage,id:pages[1].id});
  });

  it.each([
    {type:'delete_note',noteId:'draft'},
    {type:'move_note',noteId:'draft',folderId:'missing'},
    {type:'move_note',noteId:'draft'},
    {type:'move_note',noteId:'draft',folderId:'@later'},
    {type:'move_folder',folderId:'school',parentId:'school'},
    {type:'move_pages',sourceNotebookId:'source',pageIds:['stale'],destinationNotebookId:'destination'},
    {type:'move_pages',sourceNotebookId:'source',pageIds:['rich','rich'],destinationNotebookId:'destination'},
    {type:'move_pages',sourceNotebookId:'source',pageIds:['rich'],destinationNotebookId:'source'},
    {type:'move_pages',sourceNotebookId:'source',pageIds:['rich'],destinationNotebookId:'draft'},
    {type:'move_pages',sourceNotebookId:'source',pageIds:['rich'],destinationNotebookId:'destination',newNotebook:{title:'Both'}},
    {type:'create_note',title:'',content:'unexpected'},
    {type:'create_folder',name:'Invalid\nname'},
  ])('rejects an invalid operation without committing an earlier action: %j',action=>{
    const vault=fixture();
    const previous=serializeVault(vault);
    expect(()=>applyWorkspaceActions(vault,[{type:'create_folder',name:'Uncommitted'},action])).toThrow();
    expect(serializeVault(vault)).toBe(previous);
  });

  it('rejects malformed plans and reused aliases',()=>{
    const vault=fixture();
    for(const value of [null,{},[],Array(21).fill({type:'create_folder',name:'Many'}),[{type:'create_folder',name:'Wrong',ref:'@malformed'}],[{type:'create_folder',name:'One',ref:'same'},{type:'create_note',title:'Two',ref:'same'}]]){
      expect(()=>applyWorkspaceActions(vault,value)).toThrow();
    }
  });
});
