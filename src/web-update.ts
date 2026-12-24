export type Release={version:string;build:string};
export function isNewRelease(value:unknown,current:Release):value is Release{
 if(!value||typeof value!=='object')return false;
 const release=value as Partial<Release>;
 return typeof release.version==='string'&&/^\d+\.\d+\.\d+$/.test(release.version)&&typeof release.build==='string'&&release.build.length>0&&release.build.length<100&&release.build!==current.build;
}
export async function applyWebUpdate({isWriting,save,activate,reload}:{isWriting:()=>boolean;save:()=>Promise<void>;activate:()=>Promise<void>;reload:()=>void}){
 if(isWriting())throw new Error('Finish writing before updating.');
 await save();
 if(isWriting())throw new Error('Finish writing before updating.');
 await activate();reload();
}
export function waitForWorkerActivation(worker:Pick<ServiceWorker,'postMessage'>,events:Pick<ServiceWorkerContainer,'addEventListener'|'removeEventListener'>,timeout=15000):Promise<void>{
 return new Promise((resolve,reject)=>{
  const finish=()=>{clearTimeout(timer);events.removeEventListener('controllerchange',changed);};
  const changed=()=>{finish();resolve();};
  const timer=setTimeout(()=>{finish();reject(new Error('The update could not activate. Your notes are saved; try updating again.'));},timeout);
  events.addEventListener('controllerchange',changed,{once:true});
  try{worker.postMessage({type:'JOENOTES_ACTIVATE_UPDATE'});}catch(error){finish();reject(error);}
 });
}
