import {describe,it,expect} from 'vitest';
import {createRequire} from 'node:module';
import {createNotebook,duplicatePage,validateNotebook} from './model';
import {fitMedia,resizeMedia,validateMediaFiles,MEDIA_LIMITS} from './media-import';
const native=createRequire(import.meta.url)('../../desktop/notebook-validation.cjs').validateNotebook;
const image={id:'image',src:'data:image/png;base64,iVBORw0KGgo=',x:100,y:150,width:300,height:200,sourceName:'Worksheet.png'};
describe('notebook media boundaries and geometry',()=>{
 it.each(['nw','ne','sw','se'] as const)('holds image aspect ratio and opposite anchor with Shift from %s',corner=>{
  const left=corner.includes('w'),top=corner.includes('n');
  const result=resizeMedia(image,corner,left?-90:90,top?-10:10,true);
  expect(result.width/result.height).toBeCloseTo(image.width/image.height);
  expect(result.width).toBeCloseTo(390);expect(result.height).toBeCloseTo(260);
  expect(left?result.x+result.width:result.x).toBe(left?image.x+image.width:image.x);
  expect(top?result.y+result.height:result.y).toBe(top?image.y+image.height:image.y);
 });
 it('uses a proportional minimum rather than independently clamping the dimensions',()=>{
  const result=resizeMedia(image,'nw',1000,1000,true);
  expect(result.width).toBeCloseTo(36);expect(result.height).toBeCloseTo(24);
  expect(result.width/result.height).toBeCloseTo(1.5);
  expect(result.x+result.width).toBeCloseTo(image.x+image.width);expect(result.y+result.height).toBeCloseTo(image.y+image.height);
 });
 it('fits wide and portrait images inside the page without changing aspect ratio',()=>{
  expect(fitMedia(1600,800)).toEqual({x:48,y:492,width:720,height:360});
  const portrait=fitMedia(400,1600);expect(portrait.width/portrait.height).toBeCloseTo(.25);expect(portrait.y).toBe(48);
  for(const size of [[0,1],[1,NaN],[Infinity,2]])expect(()=>fitMedia(...size as [number,number])).toThrow();
 });
 it('resizes each corner independently while preserving the opposite corner and minimum size',()=>{
  expect(resizeMedia(image,'nw',-40,30)).toMatchObject({x:60,y:180,width:340,height:170});
  expect(resizeMedia(image,'se',60,80)).toMatchObject({x:100,y:150,width:360,height:280});
  expect(resizeMedia(image,'ne',60,30)).toMatchObject({x:100,y:180,width:360,height:170});
  expect(resizeMedia(image,'sw',-40,80)).toMatchObject({x:60,y:150,width:340,height:280});
  const tiny=resizeMedia(image,'nw',500,500);expect(tiny.width).toBe(24);expect(tiny.height).toBe(24);expect(tiny.x+tiny.width).toBe(400);expect(tiny.y+tiny.height).toBe(350);
  expect(image).toMatchObject({x:100,y:150,width:300,height:200});
 });
 it('accepts images and PDFs with bounded batch/file sizes and rejects unsupported files',()=>{
  expect(()=>validateMediaFiles([{name:'a.PNG',type:'',size:100},{name:'b.pdf',type:'application/pdf',size:200}])).not.toThrow();
  for(const files of [[],[{name:'file.docx',type:'application/zip',size:20}],[{name:'large.pdf',type:'application/pdf',size:MEDIA_LIMITS.fileBytes+1}],Array.from({length:MEDIA_LIMITS.files+1},()=>({name:'a.png',type:'image/png',size:2}))])expect(()=>validateMediaFiles(files)).toThrow();
 });
 it('preserves bounded media through browser/native validation and duplicates fresh image identifiers',()=>{
  const book=createNotebook(),withImage={...book,pages:[{...book.pages[0],images:[image]}]};
  expect(validateNotebook(withImage).pages[0].images).toEqual([image]);expect(native(withImage).pages[0].images).toEqual([image]);
  const duplicate=duplicatePage(withImage,book.pages[0].id);expect(duplicate.pages[1].images?.[0]).toMatchObject({...image,id:expect.any(String)});expect(duplicate.pages[1].images?.[0].id).not.toBe(image.id);
  for(const bad of [{...image,width:0},{...image,src:'https://example.com/image.png'},{...image,src:'data:image/svg+xml;base64,iVBORw0KGgo='},{...image,x:Infinity},{...image,sourceName:'\u0000bad'}]){
   const invalid={...withImage,pages:[{...withImage.pages[0],images:[bad]}]};expect(()=>validateNotebook(invalid)).toThrow();expect(()=>native(invalid)).toThrow();
  }
  const duplicateIds={...withImage,pages:[{...withImage.pages[0],images:[image,image]}]};expect(()=>validateNotebook(duplicateIds)).toThrow();expect(()=>native(duplicateIds)).toThrow();
 });
});
