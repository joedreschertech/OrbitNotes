import {useSyncExternalStore} from 'react';
import {getWebUpdate,installWebUpdate,subscribeWebUpdate} from './pwa';
import './web-update.css';
export function WebUpdateNotice({save}:{save:()=>Promise<void>}){
 const state=useSyncExternalStore(subscribeWebUpdate,getWebUpdate);
 if(!state.available)return null;
 return <aside className="web-update-notice" aria-label="OrbitNotes update" aria-live="polite"><div><strong>{state.version?`OrbitNotes ${state.version} is ready`:'A OrbitNotes update is ready'}</strong><p>{state.error||'Your notes will be saved before updating.'}</p></div><button type="button" className="primary-button" disabled={state.busy} onClick={()=>void installWebUpdate(save)}>{state.busy?'Saving and updating…':'Update OrbitNotes'}</button>{state.busy&&<div className="web-update-shield" aria-label="Saving notes before updating"/>}</aside>;
}
