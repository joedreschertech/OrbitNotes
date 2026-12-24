import {useEffect,useState} from 'react';
import {listWorkspaceBackups,type WorkspaceBackup} from './workspace-backups';
import {download} from './note-io';
import {serializeVault} from './vault';
export function WorkspaceRecovery(){
 const [copies,setCopies]=useState<WorkspaceBackup[]>([]),[error,setError]=useState('');
 useEffect(()=>{void listWorkspaceBackups().then(setCopies).catch(cause=>setError(cause.message));},[]);
 return <>{!!copies.length&&<div className="cloud-choice"><strong>Recovery copies</strong><p>A copy is kept on this device before opening a different workspace. Download one and use Import notes to restore it.</p>{copies.slice(0,5).map(copy=><button className="secondary-button" key={copy.id} onClick={()=>void download(`OrbitNotes-recovery-${copy.createdAt}.json`,serializeVault(copy.vault)).catch(cause=>setError(cause.message))}>Download {new Date(copy.createdAt).toLocaleString()}</button>)}</div>}{error&&<p role="alert">{error}</p>}</>;
}
