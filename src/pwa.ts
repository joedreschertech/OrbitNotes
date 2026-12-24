import {applyWebUpdate,isNewRelease,waitForWorkerActivation,type Release} from './web-update';

export const APP_RELEASE:Release={version:__JOENOTES_VERSION__,build:__JOENOTES_BUILD__};
type UpdateState={available:boolean;version:string;busy:boolean;error:string};
let state:UpdateState={available:false,version:'',busy:false,error:''};
const listeners=new Set<()=>void>();
let registration:ServiceWorkerRegistration|undefined,writing=false,checking=false,workerChanged=false;
const update=(patch:Partial<UpdateState>)=>{state={...state,...patch};listeners.forEach(listener=>listener());};
export const getWebUpdate=()=>state;
export function subscribeWebUpdate(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener);};}

async function checkForUpdate(){
 if(checking||!registration||!navigator.onLine)return;
 checking=true;
 try{
  const response=await fetch(new URL('./release.json',document.baseURI),{cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(response.ok){const release:unknown=await response.json();if(isNewRelease(release,APP_RELEASE))update({version:release.version});}
  await registration.update();
  if(registration.waiting)update({available:true});
 }catch{/* Offline writing keeps the current build; retry on reconnect/focus. */}
 finally{checking=false;}
}
export async function installWebUpdate(save:()=>Promise<void>){
 if(state.busy)return;
 update({busy:true,error:''});
 try{
  await applyWebUpdate({isWriting:()=>writing,save,activate:async()=>{
   await checkForUpdate();
   const worker=registration?.waiting;
   if(!worker&&workerChanged)return;
   if(!worker)throw new Error('The update is still downloading. Try again shortly.');
   await waitForWorkerActivation(worker,navigator.serviceWorker);
  },reload:()=>location.reload()});
 }catch(error){update({busy:false,error:error instanceof Error?error.message:'Your notes were kept. Please try updating again.'});}
}
/** New builds are offered explicitly. A writing window never reloads on its own. */
if(import.meta.env.PROD&&'serviceWorker' in navigator&&window.isSecureContext&&location.protocol!=='file:'&&!window.joeDesktop){
 const start=async()=>{
  try{
   registration=await navigator.serviceWorker.register(new URL('./sw.js',document.baseURI),{scope:new URL('./',document.baseURI).href,updateViaCache:'none'});
   let controlled=Boolean(navigator.serviceWorker.controller);
   navigator.serviceWorker.addEventListener('controllerchange',()=>{if(controlled){workerChanged=true;update({available:true});}controlled=true;});
   const announce=()=>{if(registration?.waiting){update({available:true});window.dispatchEvent(new CustomEvent('joenotes-update-ready'));}};
   announce();
   registration.addEventListener('updatefound',()=>{
    const worker=registration?.installing;
    worker?.addEventListener('statechange',()=>{if(worker.state==='installed'&&navigator.serviceWorker.controller)announce();});
   });
   window.addEventListener('joenotes-writing-activity',event=>{writing=Boolean((event as CustomEvent<{active:boolean}>).detail?.active);});
   const visible=()=>{if(document.visibilityState==='visible')void checkForUpdate();};
   document.addEventListener('visibilitychange',visible);window.addEventListener('focus',visible);window.addEventListener('online',visible);
   setInterval(()=>{if(document.visibilityState==='visible')void checkForUpdate();},60000);
   void checkForUpdate();
  }catch{window.dispatchEvent(new CustomEvent('joenotes-offline-unavailable'));}
 };
 if(document.readyState==='complete')void start();else window.addEventListener('load',()=>void start(),{once:true});
}
