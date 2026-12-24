/* JoeCells connected XY charts, ported from JoeCharts.py. Source cells stay live. */
(function installCharts(root){
 'use strict';
 const PALETTE=Object.freeze([0xBAAAD1,0x9578B1,0xCBC0DE,0x9E8BB7,0xDDD3E9,0x86769A]);
 const numeric=value=>typeof value==='number'&&Number.isFinite(value);
 const get=(object,name)=>typeof object['get'+name]==='function'?object['get'+name]():typeof object.getPropertyValue==='function'?object.getPropertyValue(name):object[name];
 function set(object,values){
  for(const [name,value] of Object.entries(values)){
   if(typeof object.setPropertyValue==='function')object.setPropertyValue(name,value);
   else object[name]=value;
  }
 }
 function selectionPlan(data,bounds){
  if(!Array.isArray(bounds)||bounds.length!==4||!bounds.every(value=>Number.isInteger(value)&&value>=0))throw new Error('Select one rectangular range of X and Y data.');
  const [left,top,right,bottom]=bounds;
  if(right<=left||bottom<=top)throw new Error('Select at least two columns and two data rows, with X first and Y next.');
  const width=right-left+1,height=bottom-top+1;
  if(height>50000||width>32)throw new Error('Select up to 50,000 rows and 32 columns for one chart.');
  if(!Array.isArray(data)||data.length!==height||data.some(row=>!Array.isArray(row)||row.length!==width))throw new Error('The selected data could not be read.');
  const headers=data[0].every(value=>typeof value==='string'&&value.trim());
  const rows=headers?data.slice(1):data;
  for(let column=1;column<width;column++){
   if(rows.filter(row=>numeric(row[0])&&numeric(row[column])).length<2)throw new Error('Every Y column needs at least two numeric X/Y pairs below the headers.');
  }
  return {headers,dataStart:top+Number(headers),dataEnd:bottom,xColumn:left,yColumns:Array.from({length:width-1},(_,index)=>left+index+1),labels:Array.from({length:width-1},(_,index)=>headers?data[0][index+1]:`Series ${index+1}`)};
 }
 function normalizeOptions(input={}){
  const label=value=>{
   if(value===undefined)return '';
   if(typeof value!=='string'||value.length>160||/[\u0000-\u001f]/.test(value))throw new Error('Use chart labels of up to 160 characters on a single line.');
   return value.trim();
  };
  return {smooth:input.smooth===true,markers:input.markers===true,legend:input.legend===true,title:label(input.title),xLabel:label(input.xLabel??input.x_label),yLabel:label(input.yLabel??input.y_label)};
 }
 const seriesColor=index=>PALETTE[index%PALETTE.length];
 function service(api,name){return api.context.getServiceManager().createInstanceWithContext(name,api.context);}
 function dataSequence(api,provider,reference,role){
  const sequence=provider.createDataSequenceByRangeRepresentation(provider.convertRangeFromXML(reference));
  if(!sequence)throw new Error('The chart source range could not be read.');
  set(sequence,{Role:role});return sequence;
 }
 function labeledSequence(api,provider,reference,role){
  const value=service(api,'com.sun.star.chart2.data.LabeledDataSequence');
  value.setValues(dataSequence(api,provider,reference,role));return value;
 }
 function liveSeries(api,chart,sheet,plan){
  const provider=chart.getDataProvider();
  const reference=(column,start,end)=>get(sheet.getCellRangeByPosition(column,start,column,end),'AbsoluteName');
  const series=plan.yColumns.map(column=>{
   const x=labeledSequence(api,provider,reference(plan.xColumn,plan.dataStart,plan.dataEnd),'values-x');
   const y=labeledSequence(api,provider,reference(column,plan.dataStart,plan.dataEnd),'values-y');
   if(plan.headers)y.setLabel(dataSequence(api,provider,reference(column,plan.dataStart-1,plan.dataStart-1),'label'));
   const result=service(api,'com.sun.star.chart2.DataSeries');result.setData([x,y]);return result;
  });
  chart.getFirstDiagram().getCoordinateSystems()[0].getChartTypes()[0].setDataSeries(series);
 }
 function styleChart(api,chart,input={}){
  const options=normalizeOptions(input),css=api.css;
  set(chart,{HasLegend:options.legend,HasMainTitle:!!options.title});
  if(options.legend)set(get(chart,'Legend'),{FillStyle:css.drawing.FillStyle.NONE,LineStyle:css.drawing.LineStyle.NONE,CharHeight:10,CharColor:0xAAA6B0});
  if(options.title)set(get(chart,'Title'),{String:options.title,CharHeight:14,CharColor:0xE3E1E7});
  set(get(chart,'Area'),{FillColor:0x232326,LineStyle:css.drawing.LineStyle.NONE});
  const diagram=get(chart,'Diagram');
  set(diagram,{Lines:true,SymbolType:options.markers?-2:-3,SplineType:options.smooth?1:0,HasXAxisTitle:!!options.xLabel,HasYAxisTitle:!!options.yLabel});
  if(options.xLabel)set(get(diagram,'XAxisTitle'),{String:options.xLabel,CharColor:0xE3E1E7});
  if(options.yLabel)set(get(diagram,'YAxisTitle'),{String:options.yLabel,CharColor:0xE3E1E7});
  for(const name of ['XAxis','YAxis'])set(get(diagram,name),{CharHeight:10,CharColor:0xAAA6B0,LineColor:0x333238});
  set(get(diagram,'YMainGrid'),{LineColor:0x333238,LineWidth:15});
  set(get(diagram,'Wall'),{FillColor:0x252529,LineStyle:css.drawing.LineStyle.NONE});
  for(const coordinate of chart.getFirstDiagram().getCoordinateSystems()){
   for(const type of coordinate.getChartTypes()){
    type.getDataSeries().forEach((series,index)=>set(series,{Color:seriesColor(index),LineWidth:65,Symbol:new css.chart2.Symbol({Style:options.markers?css.chart2.SymbolStyle.AUTO:css.chart2.SymbolStyle.NONE})}));
   }
  }
  return chart;
 }
 function createConnectedScatter(api,input={}){
  const options=normalizeOptions(input),{model,controller,css}=api;
  const selected=controller.getSelection();
  if(!selected||typeof selected.getRangeAddress!=='function')throw new Error('Select X and Y columns in one rectangular range first.');
  const address=selected.getRangeAddress();
  const plan=selectionPlan(selected.getDataArray(),[address.StartColumn,address.StartRow,address.EndColumn,address.EndRow]);
  const sheet=model.getSheets().getByIndex(address.Sheet),charts=get(sheet,'Charts');
  const position=get(selected,'Position'),size=get(selected,'Size');
  const rectangle=new css.awt.Rectangle({X:Math.min(position.X+size.Width+600,24000),Y:position.Y,Width:16000,Height:9500});
  const drawPage=get(sheet,'DrawPage');
  for(let index=0;index<drawPage.getCount();index++){
   const shape=drawPage.getByIndex(index);
   if(shape.getShapeType()==='com.sun.star.drawing.OLE2Shape')rectangle.Y=Math.max(rectangle.Y,get(shape,'Position').Y+get(shape,'Size').Height+600);
  }
  const name='JoeCells_'+(root.crypto?.randomUUID?.()||String(Date.now())+'_'+Math.random().toString(16).slice(2)).replaceAll('-','');
  const undo=model.getUndoManager();undo.enterUndoContext('Create scatter chart');model.lockControllers();
  try{
   charts.addNewByName(name,rectangle,[address],plan.headers,false);
   const chart=get(charts.getByName(name),'EmbeddedObject');
   chart.setDiagram(chart.createInstance('com.sun.star.chart.XYDiagram'));
   liveSeries(api,chart,sheet,plan);return styleChart(api,chart,options);
  }catch(error){if(charts.hasByName(name))charts.removeByName(name);throw error;}
  finally{model.unlockControllers();undo.leaveUndoContext();}
 }
 root.JoeCellsCharts=Object.freeze({PALETTE,seriesColor,selectionPlan,normalizeOptions,styleChart,createConnectedScatter});
})(globalThis);
