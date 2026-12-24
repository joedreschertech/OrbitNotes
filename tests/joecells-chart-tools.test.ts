import {beforeAll,expect,it} from 'vitest';
let charts:any;
beforeAll(async()=>{await import('../public/joecells/chart-tools.js');charts=(globalThis as any).JoeCellsCharts;});
it('builds live XY series with first-column X and retains source ordering',()=>{
 const data=[['Quantity','Demand','Supply'],[2,4,8],[1,8,4],[3,2,10]];
 expect(charts.selectionPlan(data,[4,2,6,5])).toEqual({headers:true,dataStart:3,dataEnd:5,xColumn:4,yColumns:[5,6],labels:['Demand','Supply']});
 expect(data[1]).toEqual([2,4,8]);
});
it('accepts sparse pairs and rejects underspecified or excessive data',()=>{
 expect(charts.selectionPlan([[1,2],[2,''],[3,4]],[0,0,1,2]).headers).toBe(false);
 for(const [data,bounds] of [[[['x','y'],[1,2]],[0,0,1,1]],[[[1,2]],[0,0,1,2]],[[[1,true],[2,4]],[0,0,1,1]],[[[1,2],[2,4]],[0,0,32,50000]],[[[1,2],[2,4]],[-1,0,1,1]]])expect(()=>charts.selectionPlan(data,bounds)).toThrow();
});
it('normalizes bounded chart labels and defaults connected lines without points',()=>{
 expect(charts.normalizeOptions()).toEqual({smooth:false,markers:false,legend:false,title:'',xLabel:'',yLabel:''});
 expect(charts.normalizeOptions({smooth:true,title:' Economics ',x_label:'Quantity',yLabel:'Price'})).toMatchObject({smooth:true,title:'Economics',xLabel:'Quantity',yLabel:'Price'});
 expect(()=>charts.normalizeOptions({title:'a'.repeat(161)})).toThrow();
});
it('cycles the original JoeCells palette',()=>{
 expect(charts.seriesColor(0)).toBe(0xBAAAD1);expect(charts.seriesColor(6)).toBe(charts.seriesColor(0));
});
function chartFixture(){
 const calls:string[]=[],series:any[]=[],chart:any={Area:{},Legend:{},Title:{},getDataProvider:()=>({convertRangeFromXML:(r:string)=>r,createDataSequenceByRangeRepresentation:(r:string)=>({reference:r})})};
 const type={getDataSeries:()=>series,setDataSeries:(s:any[])=>series.push(...s)};
 const diagram:any={XAxis:{},YAxis:{},YMainGrid:{},Wall:{},XAxisTitle:{},YAxisTitle:{}};
 chart.createInstance=()=>diagram;chart.setDiagram=(d:any)=>{chart.Diagram=d;};chart.getFirstDiagram=()=>({getCoordinateSystems:()=>[{getChartTypes:()=>[type]}]});
 const tableCharts={addNewByName:()=>calls.push('add'),getByName:()=>({EmbeddedObject:chart}),hasByName:()=>true,removeByName:()=>calls.push('remove')};
 const selected={getRangeAddress:()=>({Sheet:0,StartColumn:0,StartRow:0,EndColumn:1,EndRow:2}),getDataArray:()=>[['X','Y'],[2,5],[1,8]],Position:{X:0,Y:0},Size:{Width:1000}};
 const sheet={Charts:tableCharts,DrawPage:{getCount:()=>0},getCellRangeByPosition:(c:number,s:number,_c:number,e:number)=>({AbsoluteName:`Sheet1.${c}:${s}-${e}`})};
 const create=(name:string)=>name.endsWith('DataSeries')?{setData:(data:any)=>({data}),Color:0}: {setValues(value:any){this.value=value;},setLabel(value:any){this.label=value;}};
 function Struct(this:any,fields:any){Object.assign(this,fields);}
 const api={model:{getSheets:()=>({getByIndex:()=>sheet}),getUndoManager:()=>({enterUndoContext:()=>calls.push('enter'),leaveUndoContext:()=>calls.push('leave')}),lockControllers:()=>calls.push('lock'),unlockControllers:()=>calls.push('unlock')},controller:{getSelection:()=>selected},context:{getServiceManager:()=>({createInstanceWithContext:create})},css:{awt:{Rectangle:Struct},chart2:{Symbol:Struct,SymbolStyle:{AUTO:1,NONE:0}},drawing:{FillStyle:{NONE:0},LineStyle:{NONE:0}}}};
 return {api,chart,calls,series,diagram};
}
it('creates a chart from live references with native undo and preserves cells',()=>{
 const {api,chart,calls,series,diagram}=chartFixture();
 charts.createConnectedScatter(api,{title:'Economics'});
 expect(calls).toEqual(['enter','lock','add','unlock','leave']);expect(series).toHaveLength(1);expect(diagram.Lines).toBe(true);expect(diagram.SymbolType).toBe(-3);expect(chart.Title.String).toBe('Economics');
});

it('styles labels, points, smooth lines, and the legend through UNO properties',()=>{
 const {api,chart,diagram,series}=chartFixture();
 charts.createConnectedScatter(api,{title:'Economic chart',smooth:true,markers:true,legend:true,xLabel:'Quantity',yLabel:'Price'});
 expect(diagram.SplineType).toBe(1);expect(diagram.SymbolType).toBe(-2);expect(diagram.XAxisTitle.String).toBe('Quantity');expect(diagram.YAxisTitle.String).toBe('Price');
 expect(chart.HasLegend).toBe(true);expect(series[0].Symbol.Style).toBe(1);
});
it('cleans up a partial chart and releases the native undo context on failure',()=>{
 const {api,chart,calls}=chartFixture();chart.setDiagram=()=>{throw new Error('runtime failure');};
 expect(()=>charts.createConnectedScatter(api)).toThrow('runtime failure');
 expect(calls).toEqual(['enter','lock','add','remove','unlock','leave']);
});
