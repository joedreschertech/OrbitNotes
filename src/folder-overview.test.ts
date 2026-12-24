import {describe,expect,it} from 'vitest';
import {notePreview,previewKey,folderTrail} from './folder-overview';
import type {Note} from './vault';
const note:Note={id:'n',title:'Economics',folderId:null,createdAt:1,updatedAt:1,content:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Supply rises as prices rise. Demand moves in the opposite direction.'}]}]}};
describe('folder note previews',()=>{
 it('makes a short plain preview with no document markup',()=>expect(notePreview(note)).toBe('Supply rises as prices rise. Demand moves in the opposite direction.'));
 it('invalidates cached descriptions when content changes',()=>expect(previewKey(note)).not.toBe(previewKey({...note,content:{type:'doc'}})));
 it('builds clickable ancestors without infinite cycles',()=>expect(folderTrail([{id:'a',name:'School',parentId:null},{id:'b',name:'Economics',parentId:'a'}],'b').map(f=>f.id)).toEqual(['a','b']));
 it('handles blank notes and clamps very long previews',()=>{expect(notePreview({...note,content:{}})).toBe('An empty page, ready for your next thought.');expect(notePreview({...note,content:{text:'word '.repeat(100)}}).length).toBeLessThanOrEqual(110);});
});
