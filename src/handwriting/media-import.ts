import {createPage} from './model';
import {cornerResizeScale} from './resize-geometry';
import {PAGE_HEIGHT,PAGE_WIDTH,type Page,type PageImage} from './types';
import pdfWorkerURL from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
export const MEDIA_LIMITS={files:20,fileBytes:25*1024*1024,pages:30,encodedBytes:12*1024*1024} as const;
export type MediaMode='current'|'pages';
export type MediaResult={pages:Page[];images:PageImage[]};
export type MediaCorner='nw'|'ne'|'sw'|'se';
type FileInfo={name:string;type:string;size:number};
const isPDF=(file:FileInfo)=>file.type==='application/pdf'||/\.pdf$/i.test(file.name);
export function validateMediaFiles(files:readonly FileInfo[]){
 if(!files.length||files.length>MEDIA_LIMITS.files)throw new Error(`Choose between 1 and ${MEDIA_LIMITS.files} files.`);
 for(const file of files){
  if(!Number.isFinite(file.size)||file.size<=0||file.size>MEDIA_LIMITS.fileBytes)throw new Error('Each file must be smaller than 25 MB.');
  if(!isPDF(file)&&!/^image\//.test(file.type)&&!(/\.(png|jpe?g|webp|gif|avif|heic|heif)$/i).test(file.name))throw new Error('Choose an image or a PDF worksheet.');
 }
}
export function fitMedia(width:number,height:number){
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)throw new Error('This image has invalid dimensions.');
 const scale=Math.min((PAGE_WIDTH-96)/width,(PAGE_HEIGHT-96)/height,1);
 return {x:(PAGE_WIDTH-width*scale)/2,y:(PAGE_HEIGHT-height*scale)/2,width:width*scale,height:height*scale};
}
export function resizeMedia(image:PageImage,corner:MediaCorner,dx:number,dy:number,preserveAspect=false):PageImage{
 const left=corner.includes('w'),top=corner.includes('n');
 const scale=cornerResizeScale(image.width,image.height,left?-dx:dx,top?-dy:dy,24,preserveAspect,(image.originalWidth??image.width)/(image.originalHeight??image.height));
 const width=image.width*scale.x,height=image.height*scale.y;
 return {...image,width,height,originalWidth:image.originalWidth??image.width,originalHeight:image.originalHeight??image.height,x:left?image.x+image.width-width:image.x,y:top?image.y+image.height-height:image.y};
}
const sourceName=(name:string)=>name.replace(/[\u0000-\u001f\u007f]/g,'').slice(0,200);
function encode(canvas:HTMLCanvasElement):string{
 let src=canvas.toDataURL('image/png');
 if(src.length>1500000){const ctx=canvas.getContext('2d')!;ctx.globalCompositeOperation='destination-over';ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.globalCompositeOperation='source-over';src=canvas.toDataURL('image/jpeg',.9);}
 if(src.length>4*1024*1024)throw new Error('This page is too detailed to import. Try a smaller image or PDF.');
 return src;
}
async function decodeImage(file:File):Promise<{src:string;width:number;height:number}>{
 const url=URL.createObjectURL(file),image=new Image(),canvas=document.createElement('canvas');
 try{
  await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(new Error(`“${file.name}” could not be opened. Try PNG, JPEG, or PDF.`));image.src=url;});
  const width=image.naturalWidth,height=image.naturalHeight;if(!width||!height)throw new Error('This image is empty.');
  const scale=Math.min(1,3072/Math.max(width,height),Math.sqrt(5000000/(width*height)));
  canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
  const context=canvas.getContext('2d');if(!context)throw new Error('Your browser could not open an image canvas.');
  context.drawImage(image,0,0,canvas.width,canvas.height);return {src:encode(canvas),width,height};
 }finally{URL.revokeObjectURL(url);canvas.width=0;canvas.height=0;}
}
async function decodePDF(file:File,onProgress?:(message:string)=>void):Promise<{src:string;width:number;height:number}[]>{
 const pdf=await import('pdfjs-dist/legacy/build/pdf.mjs');
 pdf.GlobalWorkerOptions.workerSrc=pdfWorkerURL;
 const assets=new URL(`${import.meta.env.BASE_URL}pdfjs/6.4.299/`,document.baseURI).href;
 const task=pdf.getDocument({data:new Uint8Array(await file.arrayBuffer()),useSystemFonts:false,cMapUrl:`${assets}cmaps/`,cMapPacked:true,standardFontDataUrl:`${assets}standard_fonts/`,wasmUrl:`${assets}wasm/`,iccUrl:`${assets}iccs/`});
 try{
  const pdfDocument=await task.promise;if(!pdfDocument.numPages||pdfDocument.numPages>MEDIA_LIMITS.pages)throw new Error(`Choose a PDF with 1–${MEDIA_LIMITS.pages} pages. Split longer PDFs before inserting.`);
  const pages=[];let bytes=0;
  for(let index=1;index<=pdfDocument.numPages;index++){
   onProgress?.(`Opening PDF page ${index} of ${pdfDocument.numPages}…`);
   const page=await pdfDocument.getPage(index),original=page.getViewport({scale:1}),scale=Math.min(2,1632/original.width,2688/original.height),view=page.getViewport({scale});
   const canvas=document.createElement('canvas');canvas.width=Math.ceil(view.width);canvas.height=Math.ceil(view.height);
   try{
    const context=canvas.getContext('2d');if(!context)throw new Error('Your browser could not render this PDF.');
    await page.render({canvas,canvasContext:context,viewport:view,background:'#ffffff'}).promise;
    const src=encode(canvas);bytes+=src.length;if(bytes>MEDIA_LIMITS.encodedBytes)throw new Error('This PDF is too large for one import. Insert fewer pages at a time.');
    pages.push({src,width:original.width,height:original.height});
   }finally{page.cleanup();canvas.width=0;canvas.height=0;}
   await new Promise<void>(resolve=>setTimeout(resolve,0));
  }
  return pages;
 }catch(error){if(error instanceof Error&&error.name==='PasswordException')throw new Error('This PDF is password protected. Save an unlocked copy before inserting.');throw error;}
 finally{await task.destroy();}
}
export async function importNotebookMedia(files:readonly File[],mode:MediaMode,onProgress?:(message:string)=>void):Promise<MediaResult>{
 validateMediaFiles(files);let result:MediaResult={pages:[],images:[]},bytes=0;
 for(const file of files){
  onProgress?.(`Opening ${file.name}…`);const decoded=isPDF(file)?await decodePDF(file,onProgress):[await decodeImage(file)];
  for(const [index,image] of decoded.entries()){
   bytes+=image.src.length;if(bytes>MEDIA_LIMITS.encodedBytes)throw new Error('These files are too large for one import. Choose fewer files.');
   const name=sourceName(`${file.name}${decoded.length>1?` · ${index+1}`:''}`);
   result=mode==='pages'?{...result,pages:[...result.pages,{...createPage('blank'),background:image.src,sourceName:name}]}:{...result,images:[...result.images,{id:crypto.randomUUID(),src:image.src,sourceName:name,originalWidth:image.width,originalHeight:image.height,...fitMedia(image.width,image.height)}]};
   if(result.pages.length+result.images.length>MEDIA_LIMITS.pages)throw new Error(`Insert at most ${MEDIA_LIMITS.pages} pages or images at once.`);
  }
 }
 return result;
}
