import type {Vault} from '../vault';
export class CloudConflictError extends Error{constructor(){super('This workspace changed on another device. Choose which workspace to keep before syncing.');this.name='CloudConflictError';}}
export class CloudTimeoutError extends Error{constructor(){super('Cloud sync took too long. Your notes are safe locally; syncing will retry.');this.name='CloudTimeoutError';}}
type Writer={save:(vault:Vault,expectedRevision:number)=>Promise<number>};
/** One writer per signed-in workspace. Pending edits survive network errors. */
export class WorkspaceSync{
 private pending:Vault|null=null;
 private retrySnapshot:{snapshot:Vault;expectedRevision:number}|null=null;
 private activeSnapshot:Vault|null=null;
 private active:Promise<void>|null=null;
 private conflict=false;
 private disposed=false;
 constructor(private writer:Writer,public revision:number,private onSaved?:(vault:Vault,revision:number)=>void){}
 get isDirty(){return this.pending!==null||this.retrySnapshot!==null||this.active!==null;}
 // Idle timers and manual sync can observe the same immutable snapshot while
 // its request is still running. They must not duplicate it or replace newer ink.
 enqueue(vault:Vault){if(!this.disposed&&vault!==this.activeSnapshot&&vault!==this.retrySnapshot?.snapshot)this.pending=vault;}
 dispose(){this.disposed=true;this.pending=null;this.retrySnapshot=null;}
 flush():Promise<void>{
  if(this.active)return this.active;
  if(this.conflict)return Promise.reject(new CloudConflictError());
  if(this.disposed||(!this.pending&&!this.retrySnapshot))return Promise.resolve();
  this.active=this.writePending().finally(()=>{this.active=null;});return this.active;
 }
 private async writePending(){
  while((this.retrySnapshot||this.pending)&&!this.disposed){
   // A failed response may follow a committed save. Reconcile that exact
   // snapshot/revision first; newer ink must wait without replacing the retry.
   const retry=this.retrySnapshot,snapshot=retry?.snapshot??this.pending!,expectedRevision=retry?.expectedRevision??this.revision;
   if(!retry)this.pending=null;
   this.activeSnapshot=snapshot;
   try{const revision=await this.writer.save(snapshot,expectedRevision);this.revision=revision;this.retrySnapshot=null;if(!this.disposed)this.onSaved?.(snapshot,revision);}
   catch(error){if(!this.disposed)this.retrySnapshot={snapshot,expectedRevision};if(error instanceof CloudConflictError)this.conflict=true;throw error;}
   finally{this.activeSnapshot=null;}
  }
 }
}
