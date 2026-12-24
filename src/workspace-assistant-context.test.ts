import {expect,test} from 'vitest';
import {createNotebookNote} from './vault';
import {seed} from './seed';
import {buildWorkspaceIndex,isWorkspaceOrganization} from './workspace-assistant-context';

test('indexes the current folder, notebook page order and labels, without document contents',()=>{
 const vault=createNotebookNote(seed,'Economics','learning');
 const index=buildWorkspaceIndex(vault,'learning',vault.activeNoteId,null);
 expect(index.activeFolderId).toBe('learning');
 expect(index.notes.find(note=>note.title==='Economics')).toMatchObject({kind:'notebook',folderId:'learning',pages:[{label:'Page 1'}]});
 expect(JSON.stringify(index)).not.toContain('Good ideas deserve');
});

test('keeps page organization out of image attachment while preserving notebook reading',()=>{
 expect(isWorkspaceOrganization('Move all pages into a new notebook')).toBe(true);
 expect(isWorkspaceOrganization('Put pages 1 and 2 in Economics')).toBe(true);
 expect(isWorkspaceOrganization('Create a notebook called Midterm')).toBe(true);
 expect(isWorkspaceOrganization('Summarize page 2 in a new note')).toBe(false);
 expect(isWorkspaceOrganization('Create a note from the handwriting on page 2')).toBe(false);
 expect(isWorkspaceOrganization('What happens when supply moves?')).toBe(false);
});
