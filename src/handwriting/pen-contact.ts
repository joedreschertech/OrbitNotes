export type PenSample={pointerType:string;type:string;buttons:number;pressure:number;button?:number};

/** Pressure remains useful when a browser briefly reports an empty buttons mask. */
export function isPenContact(event:PenSample):boolean{
 if(event.pointerType!=='pen'||event.type==='pointerup'||event.type==='pointercancel')return false;
 if(event.pressure>0||(event.buttons&35)!==0)return true;
 return event.type==='pointerdown'&&(event.button===0||event.button===2||event.button===5);
}
