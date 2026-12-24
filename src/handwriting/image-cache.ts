type CachedImage={image:HTMLImageElement;ready:boolean;promise:Promise<void>;pixels:number;used:number};
type CacheOptions={maxPixels?:number;maxEntries?:number;createImage?:()=>HTMLImageElement};

/** Decoded pixels, rather than compressed file size, determine an image's iPad memory cost. */
export function createImageCache({maxPixels=20_000_000,maxEntries=8,createImage=()=>new Image()}:CacheOptions={}){
 const entries=new Map<string,CachedImage>(),pins=new Map<string,number>();let clock=0;
 const decodedPixels=()=>Array.from(entries.values()).reduce((sum,entry)=>sum+entry.pixels,0);
 const prune=()=>{
  const eligible=Array.from(entries).filter(([source,entry])=>entry.ready&&!pins.has(source)).sort((a,b)=>a[1].used-b[1].used);
  let pixels=decodedPixels();
  for(const [source,entry] of eligible){
   if(entries.size<=maxEntries&&pixels<=maxPixels)break;
   entries.delete(source);pixels-=entry.pixels;
   entry.image.onload=null;entry.image.onerror=null;entry.image.removeAttribute('src');
  }
 };
 const retainImages=(sources:readonly string[])=>{
  const unique=[...new Set(sources)];let retained=true;
  for(const source of unique)pins.set(source,(pins.get(source)??0)+1);
  return ()=>{
   if(!retained)return;retained=false;
   for(const source of unique){const remaining=(pins.get(source)??1)-1;if(remaining)pins.set(source,remaining);else pins.delete(source);}
   prune();
  };
 };
 const prepareImage=(source:string):Promise<void>=>{
  const cached=entries.get(source);
  if(cached){entries.set(source,{...cached,used:++clock});return cached.promise;}
  const image=createImage();let resolve!:()=>void,reject!:(error:Error)=>void;
  const promise=new Promise<void>((yes,no)=>{resolve=yes;reject=no;});
  entries.set(source,{image,ready:false,promise,pixels:0,used:++clock});
  image.onload=()=>{
   const entry=entries.get(source);
   if(entry)entries.set(source,{...entry,ready:true,pixels:image.naturalWidth*image.naturalHeight,used:++clock});
   resolve();prune();
  };
  image.onerror=()=>{entries.delete(source);image.onload=null;image.onerror=null;image.removeAttribute('src');reject(new Error('This page image could not be decoded.'));};
  image.src=source;return promise;
 };
 const prepareImages=async(sources:readonly string[]):Promise<void>=>{
  const unique=[...new Set(sources)],release=retainImages(unique);
  try{await Promise.all(unique.map(prepareImage));}
  finally{
   // Keep the complete batch alive through the caller's immediate await/draw continuation.
   // A mounted visible canvas also holds a lifetime lease for subsequent ink repaints.
   setTimeout(release,0);
  }
 };
 const readyImage=(source:string):HTMLImageElement|undefined=>{
  const entry=entries.get(source);if(!entry?.ready)return;
  entries.set(source,{...entry,used:++clock});return entry.image;
 };
 return {prepareImages,readyImage,retainImages,get size(){return entries.size;},get decodedPixels(){return decodedPixels();}};
}

export const imageCache=createImageCache();
