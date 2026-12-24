import {describe,it,expect} from 'vitest';
import {createRequire} from 'node:module';
import {resizeSelection} from './selection-geometry';
import {resizeMedia} from './media-import';
import {recognizeShape,resizeRecognizedShape} from './shape-recognition';
import {transformStrokes} from './ink';
import {createNotebook,validateNotebook} from './model';
import type {Stroke} from './types';
const native=createRequire(import.meta.url)('../../desktop/notebook-validation.cjs').validateNotebook;
const p=(x:number,y:number)=>({x,y,pressure:.5,time:1});
const ink:Stroke={id:'original',tool:'pen',color:'#123456',width:2,opacity:1,penStyle:'ballpoint',points:[p(100,100),p(300,200)]};
const box={x:100,y:100,width:200,height:100};
const dimensions=(stroke:Stroke)=>{const xs=stroke.points.map(p=>p.x),ys=stroke.points.map(p=>p.y);return{width:Math.max(...xs)-Math.min(...xs),height:Math.max(...ys)-Math.min(...ys)};};
describe('original aspect ratio restoration',()=>{
 it('restores the original ink geometry after free stretching, serialization and reselecting',()=>{
  const distorted=resizeSelection([ink],['original'],box,'se',p(309,209),p(509,209));
  const book=createNotebook();book.pages[0].strokes=distorted;
  const restored=validateNotebook(native(JSON.stringify(book))).pages[0].strokes;
  const result=resizeSelection(restored,['original'],{...box,width:400},'se',p(509,209),p(549,219),true)[0];
  expect(dimensions(result).width/dimensions(result).height).toBeCloseTo(2);
  expect(result.points[0]).toEqual(p(100,100));
 });
 it('moves and rotates original ink references with the selected content',()=>{
  const distorted=resizeSelection([ink],['original'],box,'se',p(309,209),p(509,209));
  const moved=transformStrokes(distorted,['original'],{dx:50,dy:70});
  expect(moved[0].originalPoints?.[0]).toEqual(p(150,170));
  const rotated=transformStrokes(distorted,['original'],{dx:0,dy:0,rotation:Math.PI/2});
  const original=rotated[0].originalPoints!;
  expect(Math.abs((original[1].x-original[0].x)/(original[1].y-original[0].y))).toBeCloseTo(.5);
 });
 it('restores intrinsic image proportions after stretching and save/reopen',()=>{
  const image={id:'i',src:'data:image/png;base64,iVBORw0KGgo=',x:100,y:100,width:300,height:200,sourceName:'Image'};
  const stretched=resizeMedia(image,'se',300,-100);
  const book=createNotebook();book.pages[0].images=[stretched];
  const saved=validateNotebook(native(JSON.stringify(book))).pages[0].images![0];
  const result=resizeMedia(saved,'nw',-60,0,true);
  expect(result.width/result.height).toBeCloseTo(1.5);
  expect(result.x+result.width).toBeCloseTo(saved.x+saved.width);
  expect(result.y+result.height).toBeCloseTo(saved.y+saved.height);
 });
 it('restores a recognized rectangle after an earlier nonproportional shape resize',()=>{
  const shape=recognizeShape({...ink,shape:'rectangle'});
  const distorted=resizeRecognizedShape(shape,p(500,200),p(300,200));
  const restored=resizeRecognizedShape(distorted,p(520,200),p(500,200),true);
  const d=dimensions(restored);expect(d.width/d.height).toBeCloseTo(2);
 });
 it('rejects malformed or unbounded original geometry at browser and native boundaries',()=>{
  const book=createNotebook();
  for(const originalPoints of [[],[p(Infinity,1)],[{...p(1,1),pressure:2}]]){
   const invalid={...book,pages:[{...book.pages[0],strokes:[{...ink,originalPoints}]}]};
   expect(()=>validateNotebook(invalid)).toThrow();expect(()=>native(invalid)).toThrow();
  }
  for(const originalWidth of [0,Infinity,-1]){
   const invalid={...book,pages:[{...book.pages[0],images:[{id:'i',src:'data:image/png;base64,iVBORw0KGgo=',x:0,y:0,width:30,height:20,originalWidth,originalHeight:20,sourceName:'Image'}]}]};
   expect(()=>validateNotebook(invalid)).toThrow();expect(()=>native(invalid)).toThrow();
  }
 });
});
