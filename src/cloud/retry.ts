/** Slow failed background requests down, while keeping manual Sync Now immediate. */
export function createCloudRetry(now:()=>number=Date.now){
 let failures=0,after=0;
 return{ready:()=>now()>=after,failed:()=>{failures=Math.min(4,failures+1);after=now()+Math.min(120000,15000*2**failures);},reset:()=>{failures=0;after=0;}};
}
export function cloudErrorMessage(error:unknown){
 const raw=error instanceof Error?error.message:String((error as {message?:string})?.message||'');
 if(/<\/?(?:!doctype|html|head|body)|web server is down|failed to fetch|fetch failed|connection.*timeout/i.test(raw))return 'Cloud is temporarily unavailable. Your notes are saved on this device; syncing will retry.';
 return raw||'Cloud sync could not finish. Your local notes are preserved.';
}
