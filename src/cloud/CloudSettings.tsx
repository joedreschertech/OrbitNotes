import {isBrowserAccount} from './browser-account';
import {usesAppUsernames,usernameHelp,usernamePattern} from './username';
import {useState,type FormEvent} from 'react';
import {WorkspaceRecovery} from '../WorkspaceRecovery';
import {Cloud,RefreshCw,LogOut,Check} from 'lucide-react';
import type {CloudController} from './useCloudWorkspace';
import './cloud.css';

export function CloudSettings({cloud}:{cloud:CloudController}){
 const usernames=usesAppUsernames(cloud.config);
 const [url,setURL]=useState(cloud.config?.url||''),[publishableKey,setKey]=useState(cloud.config?.publishableKey||'');
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[createAccount,setCreateAccount]=useState(false),[showProject,setShowProject]=useState(!cloud.config);
 const [confirmChoice,setConfirmChoice]=useState<'local'|'cloud'|null>(null);
 const [confirmationEmail,setConfirmationEmail]=useState<string|null>(null),[resent,setResent]=useState(false);
 async function authenticate(event:FormEvent){
  event.preventDefault();if(cloud.busy)return;
  const signingUp=createAccount,address=email.trim();
  const ok=await (signingUp?cloud.signUp(address,password):cloud.signIn(address,password));
  if(!ok)return;
  setPassword('');
  if(signingUp&&!usernames){setConfirmationEmail(address);setResent(false);}
 }
 if(!window.joeDesktop&&sessionStorage.getItem('orbit.local.session'))return <section className="cloud-settings"><h3>On this device</h3><p>Local notes stay in this browser. Export a backup before switching if you want to import them into your account.</p><button className="secondary-button" onClick={()=>{sessionStorage.removeItem('orbit.local.session');location.reload();}}>Return to sign in</button></section>;
 return <section className="cloud-settings"  aria-label="Supabase sync">
  <div className="cloud-settings-heading"><Cloud size={20}/><div><h3>Supabase sync</h3><p role="status">{cloud.status}</p></div>{cloud.connected&&<span className="cloud-connected"><Check size={13}/>Connected</span>}</div>
  <p className="settings-note">Signing in opens your account’s notes, notebooks, handwriting and folders automatically. A recovery copy protects the previous local workspace, and your notes remain available offline.</p>
  {cloud.error&&<p className="form-error" role="alert">{cloud.error}</p>}
  {!isBrowserAccount()&&(showProject?<form onSubmit={event=>{event.preventDefault();void cloud.connect({url,publishableKey}).then(ok=>{if(ok)setShowProject(false);});}}>
   <label className="field-label" htmlFor="cloud-project-url">Supabase project URL</label><input id="cloud-project-url" className="form-input" type="url" value={url} onChange={event=>setURL(event.target.value)} placeholder="https://your-project.supabase.co" required/>
   <label className="field-label" htmlFor="cloud-public-key">Publishable key</label><input id="cloud-public-key" className="form-input" value={publishableKey} onChange={event=>setKey(event.target.value)} placeholder="sb_publishable_…" required autoComplete="off"/>
   <p className="settings-note">Use the public publishable key. Secret and service-role keys are rejected.</p>
   <button className="secondary-button" disabled={cloud.busy}>Connect project</button>
  </form>:window.joeDesktop&&<button className="cloud-subtle" onClick={()=>setShowProject(true)}>Project settings</button>)}
  {!isBrowserAccount()&&cloud.config&&!cloud.connected&&(confirmationEmail?<section className="cloud-choice cloud-auth" aria-label="Confirm your email">
   <h4>Confirm your email</h4>
   <p role="status">Supabase accepted your signup for <strong>{confirmationEmail}</strong>. Check your inbox for the confirmation link, including your spam folder.</p>
   <p>Open the confirmation link, then return here and sign in with your OrbitNotes password. Your notes stay saved locally until you sign in and start syncing.</p>
   {resent&&<p role="status">Confirmation email requested again. Check your inbox and spam folder.</p>}
   <div className="cloud-actions"><button className="primary-button" disabled={cloud.busy} onClick={()=>{setEmail(confirmationEmail);setCreateAccount(false);setConfirmationEmail(null);}}>I've confirmed my email</button><button className="secondary-button" disabled={cloud.busy} onClick={()=>{setResent(false);void cloud.resendConfirmation(confirmationEmail).then(ok=>{if(ok)setResent(true);});}}>{cloud.busy?'Requesting…':'Resend confirmation email'}</button></div>
  </section>:<form className="cloud-auth" onSubmit={event=>void authenticate(event)} aria-busy={cloud.busy}>
   <label className="field-label" htmlFor="cloud-email">{usernames?'Username':'Email'}</label><input id="cloud-email" className="form-input" type={usernames?'text':'email'} value={email} onChange={event=>setEmail(event.target.value)} autoComplete={usernames?'username':'email'} autoCapitalize="none" spellCheck={false} title={usernames?usernameHelp:undefined} pattern={usernames?usernamePattern:undefined} disabled={cloud.busy} required/>
   <label className="field-label" htmlFor="cloud-password">Password</label><input id="cloud-password" className="form-input" type="password" value={password} onChange={event=>setPassword(event.target.value)} autoComplete={createAccount?'new-password':'current-password'} minLength={createAccount?8:undefined} aria-describedby={createAccount?'cloud-password-help':undefined} disabled={cloud.busy} required/>
   {createAccount&&<p id="cloud-password-help" className="settings-note">Choose a password for OrbitNotes with at least 8 characters. {usernames?'Save it somewhere safe. There is no email password reset.':''}</p>}
   <div className="cloud-actions"><button className="primary-button" disabled={cloud.busy}>{cloud.busy?(createAccount?'Creating account…':'Signing in…'):(createAccount?'Create account':'Sign in')}</button><button className="secondary-button" type="button" disabled={cloud.busy} onClick={()=>setCreateAccount(value=>!value)}>{createAccount?'Use existing account':'Create an account'}</button></div>
  </form>)}
  {cloud.connected&&<>
   <p className="cloud-account">Signed in as {cloud.userEmail}</p>
   {cloud.needsChoice?<div className="cloud-choice">
    <strong>Choose a workspace to start syncing</strong>
    <p>{cloud.remoteAvailable?'This account already has cloud notes. Download a local backup before replacing either workspace.':'This account is empty. Your existing notes stay on this device unless you choose to upload them.'}</p>
    {confirmChoice?<><p>{confirmChoice==='cloud'?'Opening the cloud workspace replaces the workspace shown on this device.':'Using this workspace replaces the workspace saved in this cloud account.'}</p><div className="cloud-actions"><button className="primary-button" disabled={cloud.busy} onClick={()=>{void (confirmChoice==='cloud'?cloud.chooseCloud():cloud.chooseLocal());setConfirmChoice(null);}}>Confirm {confirmChoice==='cloud'?'open cloud workspace':'use this workspace'}</button><button className="secondary-button" onClick={()=>setConfirmChoice(null)}>Cancel</button></div></>:<div className="cloud-actions"><button className="primary-button" disabled={cloud.busy} onClick={()=>setConfirmChoice('local')}>Use this workspace</button>{cloud.remoteAvailable&&<button className="secondary-button" disabled={cloud.busy} onClick={()=>setConfirmChoice('cloud')}>Open cloud workspace</button>}</div>}
   </div>:<button className="secondary-button" disabled={cloud.busy} onClick={()=>void cloud.syncNow()}><RefreshCw size={15}/>Sync now</button>}
   <button className="cloud-subtle" disabled={cloud.busy} onClick={()=>void cloud.signOut()}><LogOut size={13}/>{window.joeDesktop?'Sign out · keep local copy':'Sign out'}</button>
  </>}
 <WorkspaceRecovery/>
 </section>;
}
