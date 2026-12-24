import {lazy,Suspense,useEffect,useState,type FormEvent} from 'react';
import {ArrowRight,LoaderCircle,Download} from 'lucide-react';
import {readCloudConfig} from './cloud/config';
import {createCloudClient} from './cloud/transport';
import {setBrowserAccount,matchesBrowserAccount} from './cloud/browser-account';
import {usernameAddress,usernameHelp,usernamePattern} from './cloud/username';
import './access.css';

const Workspace=lazy(()=>import('./App'));
const downloads='https://github.com/joedreschertech/OrbitNotes/releases/latest';
const localMode='orbit.local.session';

export default function AccessGate(){
 const [config]=useState(readCloudConfig);
 const [open,setOpen]=useState(!!window.joeDesktop);
 const [signup,setSignup]=useState(false);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 function guest(){
  setBrowserAccount('local','guest');
  sessionStorage.setItem(localMode,'yes');
  setOpen(true);
 }
 useEffect(()=>{
  if(window.joeDesktop)return;
  if(sessionStorage.getItem(localMode)){guest();return;}
  if(!config)return;
  const host=new URL(config.url).hostname;
  const {data:{subscription}}=createCloudClient(config).auth.onAuthStateChange((_event,session)=>{
   if(sessionStorage.getItem(localMode))return;
   if(!matchesBrowserAccount(host,session?.user.id??null)){
    setOpen(false);location.reload();return;
   }
   if(session){setBrowserAccount(host,session.user.id);setOpen(true);}
  });
  return()=>subscription.unsubscribe();
 },[config]);
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(busy)return;
  if(!config){setMessage('Cloud accounts are unavailable. You can still write on this device.');return;}
  const form=new FormData(event.currentTarget);
  const username=String(form.get('username')||''),password=String(form.get('password')||'');
  setBusy(true);setMessage('');
  try{
   const credentials={email:usernameAddress(username),password};
   const auth=createCloudClient(config).auth;
   const result=signup?await auth.signUp(credentials):await auth.signInWithPassword(credentials);
   if(result.error)throw result.error;
   if(!result.data.session){setMessage('Account signup is not available right now. You can still write on this device.');}
  }catch(error){
   setMessage(error instanceof Error&&!/fetch|network/i.test(error.message)?error.message:'Could not reach cloud accounts. You can still write on this device.');
  }finally{setBusy(false);}
 }
 if(open)return <Suspense fallback={<div className="access-loading" role="status" aria-label="Opening OrbitNotes"/>}><Workspace/></Suspense>;
 return <main className="access-page">
  <div className="access-content">
   <div className="access-identity">
    <img className="access-icon" src="./icons/icon-192.png" width="80" height="80" alt=""/>
    <h1>OrbitNotes</h1>
    <p>Notes, handwriting and spreadsheets in one place.</p>
   </div>
   <form className="access-form" onSubmit={submit} aria-busy={busy}>
    <label className="access-field"><input aria-label="Username" name="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" placeholder="Username" pattern={usernamePattern} title={usernameHelp} required/></label>
    <label className="access-field"><input aria-label="Password" name="password" type="password" autoComplete={signup?'new-password':'current-password'} placeholder={signup?'Password · 8 or more characters':'Password'} minLength={signup?8:1} required/></label>
    {signup&&<p className="access-signup-note">{usernameHelp} Save your password. Accounts don’t use email, so there’s no password reset by email.</p>}
    <button className="access-submit" type="submit" disabled={busy}>{signup?'Create account':'Sign in'}{busy?<LoaderCircle size={17} className="access-spinner"/>:<ArrowRight size={17}/>}</button>
    {message&&<p role="status">{message}</p>}
    <button type="button" disabled={busy} onClick={()=>{setSignup(!signup);setMessage('');}}>{signup?'Sign in':'Create account'}</button>
    <button type="button" disabled={busy} onClick={guest}>Use on this device</button>
    <a href={downloads}><Download size={15}/> Downloads for Mac, Windows and Linux</a>
   </form>
  </div>
 </main>;
}
