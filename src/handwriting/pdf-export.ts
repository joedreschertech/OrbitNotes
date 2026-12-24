import type {Notebook} from './types';
import {PAGE_HEIGHT,PAGE_WIDTH} from './types';
import {drawPage,prepareBackground} from './render';

type PDFImage={jpeg:Uint8Array;width:number;height:number};
type Bytes=Uint8Array<ArrayBuffer>;
const encode=(value:string):Bytes=>new TextEncoder().encode(value);
const LEGAL_WIDTH=612,LEGAL_HEIGHT=1008;

function validImage(image:PDFImage){
 if(!Number.isInteger(image.width)||!Number.isInteger(image.height)||image.width<1||image.height<1||image.width>16384||image.height>16384)throw new Error('Invalid PDF image dimensions.');
 const bytes=image.jpeg;
 if(bytes.length<4||bytes[0]!==255||bytes[1]!==216||bytes.at(-2)!==255||bytes.at(-1)!==217)throw new Error('Invalid JPEG page data.');
}
function object(id:number,body:Bytes[]):Bytes[]{return [encode(`${id} 0 obj\n`),...body,encode('\nendobj\n')];}

/** Raster PDF with legal-size pages. Encoded pages are retained, never live canvases. */
export function createImagePDF(images:readonly PDFImage[]):Blob{
 if(!images.length)throw new Error('Notebook has no pages to export.');
 images.forEach(validImage);
 const objects=[
  object(1,[encode('<< /Type /Catalog /Pages 2 0 R >>')]),
  object(2,[encode(`<< /Type /Pages /Count ${images.length} /Kids [${images.map((_,i)=>`${3+i*3} 0 R`).join(' ')}] >>`)]),
  ...images.flatMap((image,i)=>{
   const page=3+i*3,content=page+1,picture=page+2;
   const commands=encode(`q\n${LEGAL_WIDTH} 0 0 ${LEGAL_HEIGHT} 0 0 cm\n/Im0 Do\nQ\n`);
   return [
    object(page,[encode(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${LEGAL_WIDTH} ${LEGAL_HEIGHT}] /Resources << /XObject << /Im0 ${picture} 0 R >> >> /Contents ${content} 0 R >>`)]),
    object(content,[encode(`<< /Length ${commands.length} >>\nstream\n`),commands,encode('endstream')]),
    object(picture,[encode(`<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.jpeg.length} >>\nstream\n`),Uint8Array.from(image.jpeg),encode('\nendstream')]),
   ];
  }),
 ];
 const header=encode('%PDF-1.4\n%JoeWrites\n');
 const index=objects.reduce((state,parts)=>({offset:state.offset+parts.reduce((sum,part)=>sum+part.length,0),entries:[...state.entries,`${String(state.offset).padStart(10,'0')} 00000 n \n`]}),{offset:header.length,entries:[] as string[]});
 const count=objects.length+1;
 const trailer=encode(`xref\n0 ${count}\n0000000000 65535 f \n${index.entries.join('')}trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${index.offset}\n%%EOF\n`);
 return new Blob([header,...objects.flat(),trailer],{type:'application/pdf'});
}

function encodeCanvas(canvas:HTMLCanvasElement):Promise<Blob>{
 return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Could not encode this page for PDF.')),'image/jpeg',.94));
}

/** Uses one reusable 2x canvas, keeping PDF export independent of notebook DOM mounting. */
export async function exportNotebookPDF(book:Notebook):Promise<Blob>{
 const canvas=document.createElement('canvas');
 try{
  canvas.width=PAGE_WIDTH*2;canvas.height=PAGE_HEIGHT*2;
  const context=canvas.getContext('2d');if(!context)throw new Error('Could not render pages for PDF.');
  let images:PDFImage[]=[];
  for(const page of book.pages){
   await prepareBackground(page);
   drawPage(context,page,{paper:true,scale:2});
   const jpeg=new Uint8Array(await (await encodeCanvas(canvas)).arrayBuffer());
   images=[...images,{jpeg,width:canvas.width,height:canvas.height}];
   await new Promise<void>(resolve=>setTimeout(resolve,0));
  }
  return createImagePDF(images);
 }finally{canvas.width=0;canvas.height=0;}
}
