/** Shift restores original proportions, even after an earlier independent stretch. */
export function cornerResizeScale(width:number,height:number,dx:number,dy:number,minimum:number,preserveAspect:boolean,originalRatio=width/height){
 const safeWidth=Math.max(1,width),safeHeight=Math.max(1,height);
 if(preserveAspect&&Number.isFinite(originalRatio)&&originalRatio>0){
  const horizontal=Math.abs(dx/safeWidth)>=Math.abs(dy/safeHeight);
  const proposedWidth=horizontal?safeWidth+dx:(safeHeight+dy)*originalRatio;
  const targetWidth=Math.max(minimum,minimum*originalRatio,proposedWidth);
  return{x:targetWidth/safeWidth,y:targetWidth/originalRatio/safeHeight};
 }
 return{x:Math.max(minimum,safeWidth+dx)/safeWidth,y:Math.max(minimum,safeHeight+dy)/safeHeight};
}
