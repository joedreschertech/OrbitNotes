/* OrbitNotes Calc worker, based on the MIT ZetaJS web-office integration example. */
'use strict';
importScripts('./smart-fill.js','./chart-tools.js','./smart-fill-hooks.js');
let zetajs,css,context,desktop,model,controller,listener,timer,loadedId,saving=false,revision=0,snapshotRevision=-1,saveSequence=0,smartFill,previewTimer;
function property(Name,Value){return new css.beans.PropertyValue({Name,Value});}
function dispatch(command){css.frame.DispatchHelper.create(context).executeDispatch(controller.getFrame(),command,'',0,[]);}
// The embedded frame is a single OrbitNotes workbook, never an office launcher.
const applicationCommands=['NewDoc','New','Open','OpenFromCalc','OpenRemote','OpenUrl','OpenHyperlink','RecentFileList','CloseDoc','CloseWin','Quit','StartCenter','SwitchToStartModule','NewWindow','HelpIndex','OnlineHelp','Documentation','About','AddDirect','AdditionsDialog'];
function disableOfficeCommands(config){
 const disabled=config.getByHierarchicalName('/org.openoffice.Office.Commands/Execute/Disabled');
 for(const command of applicationCommands){
  if(disabled.hasByName(command))continue;
  const entry=disabled.createInstance();
  entry.setPropertyValue('Command',command);
  disabled.insertByName(command,entry);
 }
 config.commitChanges();
}
function configureClearKeys(){
 const supplier=context.getServiceManager().createInstanceWithContext('com.sun.star.ui.ModuleUIConfigurationManagerSupplier',context);
 const shortcuts=supplier.getUIConfigurationManager('com.sun.star.sheet.SpreadsheetDocument').getShortCutManager();
 for(const code of [css.awt.Key.BACKSPACE,css.awt.Key.DELETE]){
  shortcuts.setKeyEvent(new css.awt.KeyEvent({KeyCode:code,Modifiers:0,KeyChar:'\0',KeyFunc:0}),'.uno:ClearContents');
 }
 shortcuts.store();
}
let closeGuard,rangeClearHandler;
function installRangeClear(){
 rangeClearHandler=zetajs.unoObject([css.awt.XKeyHandler],{
  disposing(){},
  keyReleased(){return false;},
  keyPressed(event){
   if(event.Modifiers!==0||(event.KeyCode!==css.awt.Key.BACKSPACE&&event.KeyCode!==css.awt.Key.DELETE))return false;
   const selection=controller.getSelection();
   const ranges=selection?.getRangeAddresses?.()??[selection?.getRangeAddress?.()].filter(Boolean);
   if(ranges.length<2&&!ranges.some(range=>range.EndRow>range.StartRow||range.EndColumn>range.StartColumn))return false;
   dispatch('.uno:ClearContents');
   return true;
  },
 });
 controller.addKeyHandler(rangeClearHandler);
}
function protectWorkbook(){
 closeGuard=zetajs.unoObject([css.util.XCloseListener],{
  disposing(){},
  notifyClosing(){},
  queryClosing(){zetajs.throwUnoException(new css.util.CloseVetoException({Message:'Use the OrbitNotes breadcrumb to leave the sheet.'}));},
 });
 model.addCloseListener(closeGuard);
}
function preview(saveId,id,version){
 if(!model||id!==loadedId||version!==revision)return;
 const filename='/tmp/joenotes-preview-'+saveSequence+'.pdf';
 try{
  const sheets=model.getSheets(),names=sheets.getElementNames();
  const used=names.map(name=>{
   const sheet=sheets.getByName(name);
   return sheet.queryContentCells(23).getRangeAddresses().length>0||sheet.getDrawPage().getCount()>0;
  });
  if(used.some(Boolean)){
   const filter=new zetajs.Any(zetajs.type.sequence(zetajs.type.struct(css.beans.PropertyValue)),[property('SinglePageSheets',true)]);
   model.storeToURL('file://'+filename,[property('FilterName','calc_pdf_Export'),property('Overwrite',true),property('FilterData',filter)]);
  }
  zetajs.mainPort.postMessage({cmd:'preview',id,saveId,names,used,filename:used.some(Boolean)?filename:undefined});
 }catch(error){
  console.error('JoeCells could not export the note preview',error);
  zetajs.mainPort.postMessage({cmd:'preview',id,saveId,warning:'The workbook is saved. Its note preview could not be refreshed.'});
 }
}
function save(requestId){
 if(!model)return;
 let saveId;
 try{
  if(requestId)dispatch('.uno:AcceptFormula');
  clearTimeout(timer);timer=undefined;
  if(snapshotRevision===revision){
   if(requestId)zetajs.mainPort.postMessage({cmd:'flushed',id:loadedId,requestId});
   return;
  }
  saving=true;
  saveId=++saveSequence;
  const id=loadedId,version=revision,filename='/tmp/joenotes-save-'+saveId+'.ods';
  zetajs.mainPort.postMessage({cmd:'saving',id,saveId});
  model.storeToURL('file://'+filename,[property('FilterName','calc8'),property('Overwrite',true)]);
  model.setModified(false);
  snapshotRevision=version;
  zetajs.mainPort.postMessage({cmd:'saved',id,requestId,saveId,filename});
  clearTimeout(previewTimer);
  previewTimer=setTimeout(()=>preview(saveId,id,version),180);
 }catch(error){
  console.error('JoeCells could not write the ODS workbook',error);
  zetajs.mainPort.postMessage({cmd:'save-error',id:loadedId,saveId,requestId,message:'The sheet could not be saved. Keep it open and try again.'});
 }finally{saving=false;}
}
function load(input){
 clearTimeout(timer);timer=undefined;clearTimeout(previewTimer);
 if(smartFill){smartFill.cleanup();smartFill=undefined;}
 if(model){controller.removeKeyHandler(rangeClearHandler);model.removeCloseListener(closeGuard);model.removeModifyListener(listener);model.close(true);}
 model=desktop.loadComponentFromURL(input.filename?'file:///tmp/'+input.filename:input.existing?'file:///tmp/joenotes.ods':'private:factory/scalc','_default',0,[property('MacroExecutionMode',0),property('UpdateDocMode',0)]);
 loadedId=input.id;revision=0;snapshotRevision=input.existing&&!input.filename?0:-1;controller=model.getCurrentController();controller.getFrame().getContainerWindow().FullScreen=true;
 listener=zetajs.unoObject([css.util.XModifyListener],{disposing(){},modified(){if(!saving){zetajs.mainPort.postMessage({cmd:'dirty',id:loadedId,revision:++revision});clearTimeout(timer);timer=setTimeout(()=>save(),650);}}});
 model.addModifyListener(listener);
 protectWorkbook();
 installRangeClear();
 smartFill=installJoeCellsSmartFill({model,controller,zetajs,css,context,emit:value=>zetajs.mainPort.postMessage(value)});
 zetajs.mainPort.postMessage({cmd:'loaded',id:loadedId});
 if(!input.existing||input.filename){
  zetajs.mainPort.postMessage({cmd:'dirty',id:loadedId});
  save();
 }else{
  const id=loadedId;
  const version=revision;
  saveSequence+=1;
  previewTimer=setTimeout(()=>preview(null,id,version),250);
 }
}
Module.zetajs.then(instance=>{
 zetajs=instance;css=zetajs.uno.com.sun.star;context=zetajs.getUnoComponentContext();desktop=css.frame.Desktop.create(context);
 try {
  const config=css.configuration.ReadWriteAccess.create(context,'en-US');
  // Feed the dark canvas filter a consistent light palette on every Mac.
  const light=new zetajs.Any(zetajs.type.short,1);
  config.replaceByHierarchicalName('/org.openoffice.Office.Common/Misc/Appearance',light);
  config.replaceByHierarchicalName('/org.openoffice.Office.Common/Misc/ApplicationAppearance',light);
  config.commitChanges();
 }catch(error){console.debug('Application theme follows embedded engine defaults',String(error));}
 try{disableOfficeCommands(css.configuration.ReadWriteAccess.create(context,'en-US'));configureClearKeys();}
 catch(error){console.warn('Office commands could not be hidden',String(error));}
 zetajs.mainPort.onmessage=event=>{
  try{
   const input=event.data;
   if(input.cmd==='load')load(input);
   else if(input.cmd==='save'&&input.id===loadedId)save(input.requestId);
   else if(input.cmd==='dispatch'&&controller)dispatch(input.command);
   else if(input.cmd==='selectRange'&&/^[A-Za-z]{1,3}[1-9][0-9]{0,6}(?::[A-Za-z]{1,3}[1-9][0-9]{0,6})?$/.test(input.range))controller.select(controller.getActiveSheet().getCellRangeByName(input.range));
   else if(input.cmd==='acceptSuggestion'&&smartFill)smartFill.accept();
   else if(input.cmd==='scatter'&&model){
    try{JoeCellsCharts.createConnectedScatter({model,controller,zetajs,css,context},{});}
    catch(error){zetajs.mainPort.postMessage({cmd:'warning',id:loadedId,message:String(error.message||'Select X and Y columns before creating a chart.')});}
   }
   else if(input.cmd==='export'&&model){
    dispatch('.uno:AcceptFormula');
    const extension=input.format==='xlsx'?'xlsx':'ods';
    model.storeToURL('file:///tmp/joenotes-export.'+extension,[property('FilterName',extension==='xlsx'?'Calc MS Excel 2007 XML':'calc8'),property('Overwrite',true)]);
    zetajs.mainPort.postMessage({cmd:'exported',format:extension});
   }
  }catch(error){console.error(error);zetajs.mainPort.postMessage({cmd:'error',id:loadedId,message:'JoeCells could not complete this action. Your last saved sheet has been kept.'});}
 };
 zetajs.mainPort.postMessage({cmd:'ready'});
});
