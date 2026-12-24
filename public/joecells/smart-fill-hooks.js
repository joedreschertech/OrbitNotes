/* Bind JoeCells' conservative pattern inference to Calc's own edit/undo events. */
(function installHooks(root){
 'use strict';
 root.installJoeCellsSmartFill=function({model,controller,zetajs,css,context,emit}){
  const smart=root.JoeCellsSmartFill,undo=model.getUndoManager(),removers=[];
  let alive=true,queued=false,previous=null,axis=null,preview=null,dismissed=null,gesture=null,completed=null,revision=0,writing=false;
  const equal=(left,right)=>JSON.stringify(left)===JSON.stringify(right);
  const get=(object,name)=>typeof object['get'+name]==='function'?object['get'+name]():object.getPropertyValue(name);
  const address=()=>{
   const selected=controller.getSelection();if(typeof selected?.getRangeAddress!=='function')return null;
   const range=selected.getRangeAddress();return [range.Sheet,range.StartColumn,range.StartRow,range.EndColumn,range.EndRow];
  };
  const sheet=bounds=>model.getSheets().getByIndex(bounds[0]);
  const range=(tab,bounds)=>tab.getCellRangeByPosition(...bounds.slice(1));
  const single=bounds=>bounds&&bounds[1]===bounds[3]&&bounds[2]===bounds[4];
  const flatten=(rows,dimension,direction)=>{
   const values=dimension===0?rows.map(row=>row[0]):[...rows[0]];
   return direction===1?values:values.reverse();
  };
  function hide(){preview=null;emit({cmd:'suggestion',suggestion:null});}
  function plain(tab,cells){
   const original=cells.getRangeAddress(),cursor=tab.createCursorByRange(cells);cursor.collapseToMergedArea();
   return !cells.getIsMerged()&&equal(original,cursor.getRangeAddress())&&equal(cells.queryVisibleCells().getRangeAddresses(),[original]);
  }
  function oneSheet(index){
   if(typeof controller.getSelectedSheets==='function')return equal(controller.getSelectedSheets(),[index]);
   return model.getSheets().getCount()===1;
  }
  function line(tab,bounds,dimension,direction,count,following=false){
   const [,left,top,right,bottom]=bounds,fixed=dimension===0?left:top;
   const low=dimension===0?top:left,high=dimension===0?bottom:right;
   const limit=(dimension===0?tab.getRows():tab.getColumns()).getCount();
   const edge=direction===1?high:low,start=following?edge+direction:edge-direction*(count-1),end=following?edge+direction*count:edge;
   const first=Math.max(0,Math.min(start,end)),last=Math.min(limit-1,Math.max(start,end));
   if(first>last)return null;
   return dimension===0?tab.getCellRangeByPosition(fixed,first,fixed,last):tab.getCellRangeByPosition(first,fixed,last,fixed);
  }
  function examples(tab,bounds,dimension,direction,following=false){
   const cells=line(tab,bounds,dimension,direction,smart.MAX_VALUES,following);
   if(!cells)return [];
   return smart.adjacentExamples(flatten(cells.getDataArray(),dimension,direction),flatten(cells.getFormulaArray(),dimension,direction));
  }
  function recent(values){
   for(let start=Math.max(0,values.length-smart.MAX_VALUES);start<values.length-2;start++){
    const inputs=values.slice(start),prediction=smart.inferNext(inputs);if(prediction)return {inputs,prediction};
   }
   return null;
  }
  function suggest(bounds){
   if(!single(bounds)||model.isReadonly()||equal(dismissed,bounds))return null;
   const tab=sheet(bounds),target=range(tab,bounds);
   if(tab.isProtected()||!plain(tab,target)||!equal(target.getFormulaArray(),[['']]))return null;
   const predictions=[0,1].map(dimension=>{
    const direction=axis?.[0]===dimension?axis[1]:1;
    const preceding=line(tab,bounds,dimension,-direction,smart.MAX_VALUES,true);
    if(!preceding)return null;
    return recent(smart.adjacentExamples(flatten(preceding.getDataArray(),dimension,direction),flatten(preceding.getFormulaArray(),dimension,direction)))?.prediction||null;
   });
   return smart.pickPrediction(predictions,axis?.[0]);
  }
  function refresh(){
   const current=address();
   if(!equal(current,previous)){
    axis=null;dismissed=null;
    if(single(current)&&single(previous)&&current[0]===previous[0]){
     const dx=current[1]-previous[1],dy=current[2]-previous[2];
     if(Math.abs(dy)===1&&dx===0)axis=[0,dy>0?1:-1];
     if(Math.abs(dx)===1&&dy===0)axis=[1,dx>0?1:-1];
    }
    previous=current;
   }
   const prediction=suggest(current);if(!prediction){hide();return;}
   preview={bounds:current,prediction};
   const label=get(range(sheet(current),current),'AbsoluteName').split('.').at(-1).replaceAll('$','');
   emit({cmd:'suggestion',suggestion:{address:label,value:prediction.value,reason:prediction.reason}});
  }
  function accept(){
   if(!preview||!alive)return false;
   const expected=preview;
   if(!equal(address(),expected.bounds)||!equal(suggest(expected.bounds),expected.prediction)){hide();return false;}
   const cell=sheet(expected.bounds).getCellByPosition(expected.bounds[1],expected.bounds[2]);
   undo.enterUndoContext('Accept Smart Fill suggestion');
   try{typeof expected.prediction.value==='string'?cell.setString(expected.prediction.value):cell.setValue(expected.prediction.value);}
   finally{undo.leaveUndoContext();hide();}
   return true;
  }
  function press(event){
   hide();completed=null;gesture=null;
   if(event.Buttons!==1||event.Modifiers||model.isReadonly())return;
   const bounds=address();if(!bounds||(bounds[1]!==bounds[3]&&bounds[2]!==bounds[4]))return;
   const tab=sheet(bounds);if(tab.isProtected()||!oneSheet(bounds[0])||!plain(tab,range(tab,bounds)))return;
   const candidates=new Map();
   for(const [dimension,direction] of [[0,1],[1,1],[0,-1],[1,-1]]){
    if(dimension===0&&bounds[1]!==bounds[3]||dimension===1&&bounds[2]!==bounds[4])continue;
    const inputs=examples(tab,bounds,dimension,direction),pattern=recent(inputs);
    const seedCount=(dimension===0?bounds[4]-bounds[2]:bounds[3]-bounds[1])+1;
    if(!pattern||pattern.inputs.length<seedCount)continue;
    const following=line(tab,bounds,dimension,direction,smart.MAX_FILL,true);if(!following)continue;
    const formulas=flatten(following.getFormulaArray(),dimension,direction),firstUsed=formulas.findIndex(value=>value!=='');
    const blankCount=firstUsed===-1?formulas.length:firstUsed;
    if(blankCount)candidates.set(dimension+':'+direction,{inputs,blankCount});
   }
   if(candidates.size)gesture={bounds,candidates,revision,title:null};
  }
  function action(title){
   revision++;
   if(!gesture||writing)return;
   if((title==='Fill'||title==='AutoFill')&&revision===gesture.revision+1){gesture.title=title;if(completed){completed=gesture;schedule();}}
   else gesture=null;
  }
  function finishFill(){
   const pending=completed;completed=null;gesture=null;
   if(!pending?.title||revision!==pending.revision+1||undo.getCurrentUndoActionTitle()!==pending.title)return;
   const extension=smart.fillExtension(pending.bounds,address());if(!extension)return;
   const candidate=pending.candidates.get(extension.axis+':'+extension.direction);
   if(!candidate||extension.count>candidate.blankCount)return;
   let values=smart.continuation(candidate.inputs,extension.count);if(!values)return;
   const tab=sheet(extension.range),target=range(tab,extension.range);
   if(model.isReadonly()||tab.isProtected()||!oneSheet(extension.range[0])||!plain(tab,target))return;
   if(extension.direction<0)values=[...values].reverse();
   if(target.getFormulaArray().flat().some(value=>!value||value.startsWith('=')))return;
   const data=extension.axis===0?values.map(value=>[value]):[values],original=target.getDataArray();
   if(equal(original,data))return;
   writing=true;
   try{
    undo.enterHiddenUndoContext();
    try{
     data.forEach((row,y)=>row.forEach((value,x)=>{
      if(value===original[y][x])return;
      const cell=target.getCellByPosition(x,y);
      typeof value==='string'?cell.setString(value):cell.setValue(value);
     }));
    }finally{undo.leaveUndoContext();}
   }finally{writing=false;}
  }
  function update(){
   queued=false;if(!alive)return;
   try{if(completed)finishFill();refresh();}catch(error){hide();console.error('Smart Fill could not update',error);}
  }
  const callback=zetajs.unoObject([css.awt.XCallback],{notify:update});
  const service=context.getServiceManager().createInstanceWithContext('com.sun.star.awt.AsyncCallback',context);
  function schedule(){if(queued||!alive)return;queued=true;try{service.addCallback(callback,null);}catch(error){queued=false;throw error;}}
  function cleanup(){
   if(!alive)return;alive=false;hide();
   for(const remove of removers.reverse()){try{remove();}catch(error){console.debug('Smart Fill listener disposed',error);}}
  }
  const safe=fn=>{try{return fn();}catch(error){console.error('Smart Fill could not complete',error);}};
  const listener=zetajs.unoObject([css.view.XSelectionChangeListener,css.util.XModifyListener,css.awt.XEnhancedMouseClickHandler,css.awt.XKeyHandler,css.document.XUndoManagerListener],{
   disposing:cleanup,selectionChanged:schedule,modified:schedule,
   mousePressed(event){safe(()=>press(event));return true;},
   mouseReleased(event){safe(()=>{if(event.Modifiers)gesture=null;if(gesture){completed=gesture;schedule();}});return true;},
   keyPressed(event){
    gesture=null;completed=null;
    if(event.KeyCode===css.awt.Key.RETURN&&event.Modifiers===(css.awt.KeyModifier.MOD1|css.awt.KeyModifier.MOD2))return !!safe(accept);
    if(event.KeyCode===css.awt.Key.ESCAPE&&preview)dismissed=preview.bounds;
    if(event.KeyChar&&event.KeyChar!=='\0'||event.KeyCode===css.awt.Key.ESCAPE)hide();return false;
   },keyReleased(){return false;},
   undoActionAdded(event){action(event.UndoActionTitle);},actionUndone(){action(null);},actionRedone(){action(null);},allActionsCleared(){action(null);},resetAll(){action(null);},
   redoActionsCleared(){},enteredContext(){},enteredHiddenContext(){},leftContext(){action(null);},leftHiddenContext(){action(null);},cancelledContext(){},
  });
  try{
   for(const [owner,kind] of [[controller,'SelectionChangeListener'],[controller,'KeyHandler'],[controller,'EnhancedMouseClickHandler'],[model,'ModifyListener'],[undo,'UndoManagerListener']]){
    owner['add'+kind](listener);removers.push(()=>owner['remove'+kind](listener));
   }
   schedule();
  }catch(error){cleanup();throw error;}
  return {cleanup,accept,dismiss(){dismissed=preview?.bounds;hide();}};
 };
})(globalThis);
