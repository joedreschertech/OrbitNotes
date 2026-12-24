import {PAGE_HEIGHT,PAGE_WIDTH} from './types';
type ClientBox={left:number;top:number;width:number;height:number};
/** Render only the visible sheet plus a small scroll guard at the device's density.
 * A full sheet at 250% on a Retina iPad exceeds safe canvas budgets. */
export function canvasViewport(page:ClientBox,clip:ClientBox,pixelRatio:number){
 const zoom=Math.max(.01,page.width/PAGE_WIDTH),guard=96,tile=64;
 const minX=Math.max(0,clip.left-page.left),minY=Math.max(0,clip.top-page.top);
 const maxX=Math.min(page.width,clip.left+clip.width-page.left),maxY=Math.min(page.height,clip.top+clip.height-page.top);
 const visible=maxX>minX&&maxY>minY;
 // Raster boundaries move in tiles, not on every scroll pixel. The guard
 // keeps the newly exposed paper painted before the next tile is needed.
 const lower=(value:number)=>Math.max(0,Math.floor((value-guard)/tile)*tile);
 const upper=(value:number,limit:number)=>Math.min(limit,Math.ceil((value+guard)/tile)*tile);
 const left=visible?lower(minX):0,top=visible?lower(minY):0;
 const cssWidth=visible?Math.max(1,upper(maxX,page.width)-left):1;
 const cssHeight=visible?Math.max(1,upper(maxY,page.height)-top):1;
 const density=visible?Math.min(Math.max(1,Math.min(4,Number.isFinite(pixelRatio)?pixelRatio:1)),4096/Math.max(cssWidth,cssHeight),Math.sqrt(6_000_000/(cssWidth*cssHeight))):1;
 return {left,top,cssWidth,cssHeight,x:left/zoom,y:top/zoom,width:cssWidth/zoom,height:cssHeight/zoom,pixelWidth:Math.max(1,Math.floor(cssWidth*density)),pixelHeight:Math.max(1,Math.floor(cssHeight*density)),zoom};
}
/** Keep zoomed ink sharp while remaining within iPad canvas dimension limits. */
export function canvasResolution(cssWidth:number,pixelRatio:number){
 const zoom=Math.max(1,Number.isFinite(cssWidth)?cssWidth/PAGE_WIDTH:1);
 const ratio=Math.max(1,Math.min(3,Number.isFinite(pixelRatio)?pixelRatio:1));
 const scale=Math.min(4096/Math.max(PAGE_WIDTH,PAGE_HEIGHT),Math.sqrt(6_000_000/(PAGE_WIDTH*PAGE_HEIGHT)),zoom*ratio);
 return {width:Math.floor(PAGE_WIDTH*scale),height:Math.floor(PAGE_HEIGHT*scale)};
}
