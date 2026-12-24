import {createRequire} from 'node:module';
import {describe,it,expect} from 'vitest';
import {defaultChartData,isChartData} from './chart-model';
import {createNote,updateNote,normalizeVault,serializeVault,sanitizeDocument,extractText,type Vault} from './vault';
import {markdown,parseMarkdown} from './note-io';
const {validateVault}=createRequire(import.meta.url)('../desktop/storage.cjs');
const {validChartData}=createRequire(import.meta.url)('../desktop/chart-validation.cjs');
const empty:Vault={version:1,folders:[],notes:[],activeNoteId:null};
const document=(data:unknown)=>({type:'doc',content:[{type:'chart',attrs:{data}},{type:'paragraph'}]});
describe('chart persistence boundaries',()=>{
 it('keeps renderer and native chart validation in agreement',()=>{
  const data=defaultChartData();
  const invalid:unknown[]=[null,[],0,{},...Object.keys(data).map(key=>({...data,[key]:undefined})),
   {...data,version:2},{...data,title:'x'.repeat(201)},{...data,xAxisTitle:4},{...data,yAxisTitle:'x'.repeat(121)},
   {...data,categories:Array(41).fill('x')},{...data,categories:[4]},{...data,categories:['x'.repeat(121)]},
   {...data,series:[]},{...data,series:Array(9).fill(data.series[0])},{...data,series:[null]},
   {...data,series:[{name:4,values:[1]}]},{...data,series:[{name:'x',values:[]}]},
   ...[NaN,Infinity,1e13,'5'].map(n=>({...data,series:[{name:'x',values:data.categories.map(()=>n)}]})),
   {...data,palette:[]},{...data,palette:Array(9).fill('#ffffff')},{...data,palette:['evil']},{...data,palette:[1]},{...data,connectPoints:'yes'},
   ...['showLegend','showGrid','showLabels'].map(key=>({...data,[key]:'yes'}))];
  for(const value of invalid){expect(isChartData(value)).toBe(false);expect(validChartData(value)).toBe(false);}
  expect(validChartData(data)).toBe(true);expect(isChartData(data)).toBe(true);
  expect(validChartData({...data,connectPoints:true})).toBe(true);expect(isChartData({...data,connectPoints:true})).toBe(true);
 });
 it('preserves chart data through native validation and renderer reload',()=>{
  const data={...defaultChartData('scatter'),connectPoints:true,title:'Weekly progress'};
  const vault=updateNote(createNote(empty,'Charts',null,'chart-note',1),'chart-note',{content:document(data)},2);
  const raw=serializeVault(vault);
  expect(validateVault(raw)).toEqual(vault);
  expect(normalizeVault(JSON.parse(raw))).toEqual(vault);
  expect(JSON.stringify(vault.notes[0].content)).toContain('Weekly progress');
  expect(extractText(vault.notes[0].content)).toContain('Weekly progress');
 });
 it('rejects corrupt chart payloads at disk boundary and drops them on import',()=>{
  const valid=defaultChartData();
  for(const data of [null,{...valid,type:'script'},{...valid,categories:[]},{...valid,series:[{name:'Bad',values:[null]}]},{...valid,palette:['url(javascript:evil)']},{...valid,title:'a'.repeat(201)}]){
   const vault={...createNote(empty,'Charts',null,'chart-note',1),notes:[{...createNote(empty,'Charts',null,'chart-note',1).notes[0],content:document(data)}]};
   expect(()=>validateVault(JSON.stringify(vault))).toThrow();
   expect(JSON.stringify(sanitizeDocument(document(data)))).not.toContain('"chart"');
  }
 });
 it('exports and reimports charts without losing editable data',()=>{
  const data={...defaultChartData('line'),title:'A `quoted` chart <script>'};
  expect(parseMarkdown(markdown(document(data)))).toEqual({type:'doc',content:[{type:'chart',attrs:{data}}]});
  expect(JSON.stringify(parseMarkdown('```joenotes-chart\n{"type":"script"}\n```'))).not.toContain('"type":"chart"');
 });
});
