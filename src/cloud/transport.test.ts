import {describe,it,expect,vi} from 'vitest';
import type {SupabaseClient} from '@supabase/supabase-js';
import {workspaceTransport,createCloudClient,getCloudAISession,releaseCloudClient} from './transport';
import {encodeWorkspace,decodeWorkspace} from './codec';
import {CloudConflictError,CloudTimeoutError} from './sync';
const vault={version:1 as const,folders:[],notes:[],activeNoteId:null};
function fixture(row:unknown=null,error:unknown=null){
 const maybeSingle=vi.fn(async()=>({data:row,error})),gt=vi.fn(()=>({maybeSingle})),retry=vi.fn(()=>({maybeSingle})),eq=vi.fn(()=>({maybeSingle,gt,retry})),select=vi.fn(()=>({eq})),from=vi.fn(()=>({select})),rpc=vi.fn(async(_name:string,_args:Record<string,unknown>)=>({data:2,error:null as unknown}));
 return {from,select,eq,gt,retry,rpc,client:{from,rpc} as unknown as SupabaseClient};
}
describe('Supabase workspace transport',()=>{
 it('shares the active auth session with hosted AI and releases it when disconnected',async()=>{
  const client=createCloudClient({url:'https://ai-auth.supabase.co',publishableKey:'sb_publishable_test'});
  const data={access_token:'session-token',user:{id:'owner'}};
  vi.spyOn(client.auth,'getSession').mockResolvedValue({data:{session:data as never},error:null});
  expect(await getCloudAISession()).toBe(data);releaseCloudClient(client);expect(await getCloudAISession()).toBeNull();client.auth.stopAutoRefresh();
 });
 it('surfaces expired auth instead of sending a request with a stale token',async()=>{
  const client=createCloudClient({url:'https://ai-expired.supabase.co',publishableKey:'sb_publishable_test'});
  vi.spyOn(client.auth,'getSession').mockResolvedValue({data:{session:null},error:{message:'expired'} as never});
  await expect(getCloudAISession()).rejects.toThrow('Sign in again');releaseCloudClient(client);client.auth.stopAutoRefresh();
 });
 it('initializes a project-isolated persistent Auth client using a public key',()=>{
  const client=createCloudClient({url:'https://abc.supabase.co',publishableKey:'sb_publishable_test'});expect(client.auth).toBeTruthy();expect(client.storage).toBeTruthy();client.auth.stopAutoRefresh();
 });
 it('reads only lightweight owner-bound revision metadata',async()=>{
  const f=fixture();f.rpc.mockResolvedValue({data:{revision:7} as never,error:null});expect(await workspaceTransport(f.client,'owner').metadata()).toEqual({revision:7});expect(f.rpc).toHaveBeenCalledWith('joenotes_workspace_metadata',{p_expected_user_id:'owner'});expect(f.from).not.toHaveBeenCalled();
  f.rpc.mockResolvedValue({data:null as never,error:null});expect(await workspaceTransport(f.client,'owner').metadata()).toBeNull();
  f.rpc.mockResolvedValue({data:{revision:-1} as never,error:null});await expect(workspaceTransport(f.client,'owner').metadata()).rejects.toThrow('invalid revision');
 });
 it('verifies and decodes compressed remote ink snapshots',async()=>{const f=fixture();f.rpc.mockResolvedValue({data:{...await encodeWorkspace(vault),revision:3} as never,error:null});expect(await workspaceTransport(f.client,'owner').load()).toEqual({vault,revision:3});});
 it('loads large workspaces through the bounded owner-bound read RPC',async()=>{
  const f=fixture();f.rpc.mockResolvedValue({data:{vault,revision:1} as never,error:null});expect(await workspaceTransport(f.client,'owner-id').load()).toEqual({vault,revision:1});expect(f.rpc).toHaveBeenCalledWith('load_joenotes_workspace',{p_expected_user_id:'owner-id',p_min_revision:-1});expect(f.from).not.toHaveBeenCalled();
 });
 it('handles empty cloud rows and read errors without an unbounded fallback',async()=>{
  const f=fixture();f.rpc.mockResolvedValue({data:null as never,error:null});expect(await workspaceTransport(f.client,'owner').load()).toBeNull();f.rpc.mockResolvedValue({data:null as never,error:{code:'57014',message:'statement timeout'}});await expect(workspaceTransport(f.client,'owner').load()).rejects.toBeInstanceOf(CloudTimeoutError);expect(f.from).not.toHaveBeenCalled();
  f.rpc.mockResolvedValue({data:null as never,error:{message:'Not allowed'}});await expect(workspaceTransport(f.client,'owner').metadata()).rejects.toThrow('Not allowed');
 });
 it('binds the full editable vault and expected revision to the captured owner',async()=>{
  const f=fixture();expect(await workspaceTransport(f.client,'owner').save(vault,1)).toBe(2);expect(f.rpc.mock.calls[0][0]).toBe('save_joenotes_workspace_compressed');const args=f.rpc.mock.calls[0][1];expect(args).toMatchObject({p_expected_revision:1,p_expected_user_id:'owner'});expect((await decodeWorkspace({encoding:'gzip-base64',payload:args.p_payload,content_hash:args.p_content_hash,raw_bytes:args.p_raw_bytes},2)).vault).toEqual(vault);
 });
 it('keeps an earlier owner bound after an auth switch and surfaces a server mismatch',async()=>{
  const f=fixture(),ownerA=workspaceTransport(f.client,'owner-a'),ownerB=workspaceTransport(f.client,'owner-b');
  f.rpc.mockImplementation(async(_name,args)=>args.p_expected_user_id==='owner-b'?{data:2,error:null}:{data:0,error:{code:'42501',message:'Workspace account changed. Sign in again before saving.'}});
  await expect(ownerA.save(vault,1)).rejects.toThrow('Workspace account changed');await expect(ownerB.save(vault,1)).resolves.toBe(2);
  expect(f.rpc.mock.calls[0]?.[1]).toMatchObject({p_expected_user_id:'owner-a'});
 });
 it('turns SQL revision conflict into a blocked sync error',async()=>{
  const f=fixture();f.rpc.mockResolvedValue({data:null as unknown as number,error:{code:'40001',message:'workspace_revision_conflict'}});await expect(workspaceTransport(f.client,'owner').save(vault,1)).rejects.toBeInstanceOf(CloudConflictError);
 });
 it('filters unchanged revisions inside the bounded read RPC',async()=>{
  const f=fixture();f.rpc.mockResolvedValue({data:{vault,revision:8} as never,error:null});expect(await workspaceTransport(f.client,'owner').loadIfNewer(7)).toEqual({vault,revision:8});expect(f.rpc).toHaveBeenCalledWith('load_joenotes_workspace',{p_expected_user_id:'owner',p_min_revision:7});
  f.rpc.mockResolvedValue({data:null as never,error:null});expect(await workspaceTransport(f.client,'owner').loadIfNewer(8)).toBeNull();
 });
 it('reports a database timeout as retryable while preserving local notes',async()=>{
  const f=fixture();f.rpc.mockResolvedValue({data:0,error:{code:'57014',message:'canceling statement due to statement timeout'}});
  await expect(workspaceTransport(f.client,'owner').save(vault,1)).rejects.toBeInstanceOf(CloudTimeoutError);
  await expect(workspaceTransport(f.client,'owner').save(vault,1)).rejects.toThrow('safe locally');
 });
 it('rejects malformed save replies and surfaces other database errors',async()=>{
  const f=fixture();f.rpc.mockResolvedValue({data:-1,error:null});await expect(workspaceTransport(f.client,'owner').save(vault,1)).rejects.toThrow(/invalid revision/);
  f.rpc.mockResolvedValue({data:0,error:{code:'42501',message:'Permission denied'}});await expect(workspaceTransport(f.client,'owner').save(vault,1)).rejects.toThrow('Permission denied');
 });
});
