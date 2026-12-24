import {beforeAll,expect,it} from 'vitest';
beforeAll(async()=>{await import('../public/joecells/smart-fill.js');await import('../public/joecells/smart-fill-hooks.js');});
function fixture(protectedSheet=false){
 const data:any[][]=[[10],[20],[30],['']],events:any[]=[],contexts:string[]=[],registrations=new Map<string,any>();
 const address=(left:number,top:number,right:number,bottom:number)=>({Sheet:0,StartColumn:left,StartRow:top,EndColumn:right,EndRow:bottom});
 const cell=(x:number,y:number)=>({setValue(value:number){data[y]??=[];data[y][x]=value;},setString(value:string){data[y]??=[];data[y][x]=value;}});
 const range=(left:number,top:number,right:number,bottom:number)=>({
  getRangeAddress:()=>address(left,top,right,bottom),getIsMerged:()=>false,
  queryVisibleCells:()=>({getRangeAddresses:()=>[address(left,top,right,bottom)]}),
  getDataArray:()=>Array.from({length:bottom-top+1},(_,y)=>Array.from({length:right-left+1},(_,x)=>data[top+y]?.[left+x]??'')),
  getFormulaArray:()=>Array.from({length:bottom-top+1},(_,y)=>Array.from({length:right-left+1},(_,x)=>String(data[top+y]?.[left+x]??''))),
  getPropertyValue:()=>'$Sheet1.$A$4',getCellByPosition:(x:number,y:number)=>cell(left+x,top+y),
 });
 const sheet={getCellRangeByPosition:range,getCellByPosition:cell,isProtected:()=>protectedSheet,getRows:()=>({getCount:()=>30}),getColumns:()=>({getCount:()=>10}),createCursorByRange:(cells:any)=>({collapseToMergedArea(){},getRangeAddress:()=>cells.getRangeAddress()})};
 const owner=(kinds:string[])=>Object.fromEntries(kinds.flatMap(kind=>[[`add${kind}`,(listener:any)=>registrations.set(kind,listener)],[`remove${kind}`,()=>registrations.delete(kind)]]));
 const undo={...owner(['UndoManagerListener']),enterUndoContext:(name:string)=>contexts.push(name),leaveUndoContext:()=>contexts.push('leave'),enterHiddenUndoContext:()=>contexts.push('hidden'),getCurrentUndoActionTitle:()=> 'Fill'};
 const model={...owner(['ModifyListener']),getUndoManager:()=>undo,getSheets:()=>({getByIndex:()=>sheet,getCount:()=>1}),isReadonly:()=>false};
 let selection=[0,3,0,3];
 const controller={...owner(['SelectionChangeListener','KeyHandler','EnhancedMouseClickHandler']),getSelection:()=>range(...selection as [number,number,number,number])};
 const css={awt:{Key:{RETURN:1280,ESCAPE:1281},KeyModifier:{MOD1:2,MOD2:4}},view:{},util:{},document:{}};
 const hooks=(globalThis as any).installJoeCellsSmartFill({model,controller,css,zetajs:{unoObject:(_types:any,value:any)=>value},context:{getServiceManager:()=>({createInstanceWithContext:()=>({addCallback:(cb:any)=>cb.notify()})})},emit:(event:any)=>events.push(event)});
 return {data,events,contexts,registrations,hooks,setSelection:(value:number[])=>{selection=value;}};
}
it('suggests and accepts into the actual selected cell using native Undo',()=>{
 const {hooks,data,events,contexts,registrations}=fixture();
 expect(events.at(-1)).toMatchObject({cmd:'suggestion',suggestion:{value:40,address:'A4'}});
 expect(hooks.accept()).toBe(true);expect(data[3][0]).toBe(40);expect(contexts).toEqual(['Accept Smart Fill suggestion','leave']);
 hooks.cleanup();expect(registrations.size).toBe(0);
});
it('preserves protected cells and dismisses suggestions until selection changes',()=>{
 const locked=fixture(true);expect(locked.events.at(-1).suggestion).toBeNull();expect(locked.hooks.accept()).toBe(false);locked.hooks.cleanup();
 const open=fixture();open.hooks.dismiss();expect(open.hooks.accept()).toBe(false);expect(open.data[3][0]).toBe('');open.hooks.cleanup();
});

it('continues a native fill extension while retaining one native undo operation',()=>{
 const {data,contexts,registrations,hooks,setSelection}=fixture();
 setSelection([0,0,0,2]);
 registrations.get('EnhancedMouseClickHandler').mousePressed({Buttons:1,Modifiers:0});
 data.splice(3,1,[10],[20],[30]);setSelection([0,0,0,5]);
 registrations.get('UndoManagerListener').undoActionAdded({UndoActionTitle:'Fill'});
 registrations.get('EnhancedMouseClickHandler').mouseReleased({Modifiers:0});
 expect(data.map(row=>row[0])).toEqual([10,20,30,40,50,60]);
 expect(contexts).toEqual(['hidden','leave']);hooks.cleanup();
});
it('ignores non-fill undo operations after a mouse press',()=>{
 const {data,registrations,hooks,setSelection}=fixture();setSelection([0,0,0,2]);
 registrations.get('EnhancedMouseClickHandler').mousePressed({Buttons:1,Modifiers:0});
 data.splice(3,1,[10],[20],[30]);setSelection([0,0,0,5]);
 registrations.get('UndoManagerListener').undoActionAdded({UndoActionTitle:'Paste'});
 registrations.get('EnhancedMouseClickHandler').mouseReleased({Modifiers:0});
 expect(data.map(row=>row[0])).toEqual([10,20,30,10,20,30]);hooks.cleanup();
});
