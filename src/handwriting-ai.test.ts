import {describe,it,expect} from 'vitest';
import {createNotebook} from './handwriting/model';
import {requestedHandwritingPages,selectionPage} from './handwriting-ai';
it('selected handwriting excludes unselected worksheet images from assistant context',()=>{
 const selected=selectionPage({id:'page',paper:'legal',bookmarked:false,texts:[],images:[{id:'private-image',src:'data:image/png;base64,AAAA',x:0,y:0,width:816,height:1344,sourceName:'Unselected worksheet'}],strokes:[{id:'ink',tool:'pen',penStyle:'ballpoint',color:'#243249',width:2,opacity:1,points:[{x:100,y:100,pressure:.5,time:1}]}]},['ink']);
 expect(selected.page.images??[]).toEqual([]);
});
describe('handwriting AI context',()=>{
 it('resolves requested page numbers and inclusive ranges in reading order',()=>{
  expect(requestedHandwritingPages('Explain pages 4, 2-3 please',6,0,'current','')).toEqual([1,2,3]);
  expect(requestedHandwritingPages('What is on page 3?',6,0,'current','')).toEqual([2]);
  expect(requestedHandwritingPages('Summarize all pages',3,0,'current','')).toEqual([0,1,2]);
 });
 it('validates explicit page choices and never silently truncates',()=>{
  expect(requestedHandwritingPages('Explain this',6,1,'pages','2, 5-6')).toEqual([1,4,5]);
  expect(()=>requestedHandwritingPages('Read page 7',6,0,'current','')).toThrow('between 1 and 6');
  expect(()=>requestedHandwritingPages('Read all pages',20,0,'current','')).toThrow('8 pages');
  expect(requestedHandwritingPages('Explain',3,2,'current','')).toEqual([2]);
 });
 it('captures every selected stroke without mutating the notebook',()=>{
  const book=createNotebook(),page=book.pages[0];
  const ink=(id:string,x:number)=>({id,tool:'pen' as const,color:'#243249',width:2,opacity:1,penStyle:'ballpoint' as const,points:[{x,y:20,pressure:.5,time:1},{x:x+30,y:35,pressure:.5,time:2}]});
  const source={...page,strokes:[ink('a',30),ink('b',70),ink('c',150)]};const before=structuredClone(source);
  const selected=selectionPage(source,['a','c']);
  expect(selected.page.strokes.map(s=>s.id)).toEqual(['a','c']);expect(selected.box.width).toBeGreaterThan(150);expect(source).toEqual(before);
  expect(()=>selectionPage(source,[])).toThrow('Select handwriting');
 });
});
