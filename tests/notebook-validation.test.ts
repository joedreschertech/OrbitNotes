import {describe,it,expect} from 'vitest';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {validateNotebook}=require('../desktop/notebook-validation.cjs');
const point={x:10,y:20,pressure:.5,time:1,tiltX:2,tiltY:3};
const stroke={id:'s',tool:'pencil',color:'#243249',width:2,opacity:1,penStyle:'brush',points:[point],shape:'arrow',lineStyle:'dashed',pressureSensitivity:1,tipSharpness:.2,tipFlatness:.3,revealed:false};
const text={id:'t',x:10,y:20,text:'Legacy annotation',color:'#123456',size:22};
const page={id:'p',paper:'legal',strokes:[stroke],texts:[text],bookmarked:false,sourceName:'Paper.png',background:'data:image/png;base64,iVBORw0KGgo='};
const book={version:1,id:'b',title:'Notebook',updatedAt:'2026-10-21T00:00:00Z',pages:[page]};
describe('native handwriting payload validation',()=>{
 it('accepts full-fidelity notebooks and safely parses serialized records',()=>{expect(validateNotebook(book)).toEqual(book);expect(validateNotebook(JSON.stringify(book))).toEqual(book);expect(validateNotebook({...book,pages:[{...page,background:'data:image/jpeg;base64,/9j/'}]}).pages[0].paper).toBe('legal');});
 it('rejects bad outer records and limits',()=>{
  for(const bad of [undefined,'not JSON',null,{},[],{...book,version:2},{...book,id:''},{...book,title:3},{...book,updatedAt:'bad'},{...book,pages:[]},{...book,pages:Array.from({length:3001},()=>page)}])expect(()=>validateNotebook(bad)).toThrow();
 });
 it('rejects malformed or duplicate page, stroke and text records',()=>{
  for(const bad of [{...page,id:''},{...page,paper:'stripes'},{...page,bookmarked:0},{...page,strokes:null},{...page,texts:null},{...page,sourceName:'\0bad'},{...page,strokes:[stroke,stroke]},{...page,texts:[{...text,id:'s'}]},{...page,texts:[{...text,size:0}]},{...page,texts:[{...text,text:3}]}])expect(()=>validateNotebook({...book,pages:[bad]})).toThrow();
  expect(()=>validateNotebook({...book,pages:[page,page]})).toThrow();
 });
 it('validates every nib and pressure/tilt field at the native boundary',()=>{
  for(const bad of [{...stroke,tool:'laser'},{...stroke,width:-1},{...stroke,opacity:2},{...stroke,color:'red'},{...stroke,penStyle:'invalid'},{...stroke,shape:'invalid'},{...stroke,lineStyle:'invalid'},{...stroke,revealed:'yes'},{...stroke,pressureSensitivity:3},{...stroke,tipSharpness:2},{...stroke,tipFlatness:-1},{...stroke,points:[]},{...stroke,points:[{...point,x:Infinity}]},{...stroke,points:[{...point,pressure:2}]},{...stroke,points:[{...point,tiltX:91}]},{...stroke,points:[{...point,tiltY:-91}]}])expect(()=>validateNotebook({...book,pages:[{...page,strokes:[bad]}]})).toThrow();
  const minimal={id:'minimal',tool:'pen',color:'#000000',width:1,opacity:1,penStyle:'ballpoint',points:[{x:1,y:2,time:1,pressure:.5}]};
  expect(()=>validateNotebook({...book,pages:[{id:'p',paper:'blank',strokes:[minimal],texts:[],bookmarked:false}]})).not.toThrow();
 });
 it('rejects malformed embedded raster backgrounds without accepting executable image types',()=>{
  for(const background of [4,'https://example.com/paper.png','data:image/svg+xml;base64,iVBORw0KGgo=','data:image/png;base64,abc','data:image/png;base64,aGVsbG8=','data:image/jpeg;base64,aGVsbG8=','data:image/png;base64,'+'A'.repeat(5600004)])expect(()=>validateNotebook({...book,pages:[{...page,background}]})).toThrow();
 });
});
