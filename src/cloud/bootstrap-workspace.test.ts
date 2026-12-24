import {describe,it,expect} from 'vitest';
import {planCloudWorkspace} from './bootstrap-workspace';
const local={version:1 as const,folders:[],notes:[],activeNoteId:null};
const cloud={vault:local,revision:3};
describe('automatic cloud workspace choice',()=>{
 it('opens existing account cloud even when a different local workspace exists',()=>{
  expect(planCloudWorkspace({remote:cloud,owner:null,userId:'account-a',remembered:null,localDigest:'local'})).toBe('cloud');
  expect(planCloudWorkspace({remote:cloud,owner:'account-b',userId:'account-a',remembered:{revision:3,digest:'old'},localDigest:'edited'})).toBe('cloud');
 });
 it('keeps known same-account local changes when the cloud revision has not advanced',()=>{
  expect(planCloudWorkspace({remote:cloud,owner:'account-a',userId:'account-a',remembered:{revision:3,digest:'saved'},localDigest:'edited'})).toBe('resume');
  expect(planCloudWorkspace({remote:cloud,owner:'account-a',userId:'account-a',remembered:{revision:3,digest:'saved'},localDigest:'saved'})).toBe('resume');
 });
 it('opens newer cloud and relies on durable local recovery instead of silently overwriting it',()=>{
  expect(planCloudWorkspace({remote:cloud,owner:'account-a',userId:'account-a',remembered:{revision:2,digest:'saved'},localDigest:'edited'})).toBe('cloud');
 });
 it('initializes a first unbound account or resumes its known local workspace without settings choices',()=>{
  expect(planCloudWorkspace({remote:null,owner:null,userId:'account-a',remembered:null,localDigest:'local'})).toBe('initialize-local');
  expect(planCloudWorkspace({remote:null,owner:'account-a',userId:'account-a',remembered:{revision:3,digest:'local'},localDigest:'local'})).toBe('initialize-local');
 });
 it('never uploads the prior account local workspace to a different empty account',()=>{
  expect(planCloudWorkspace({remote:null,owner:'account-a',userId:'account-b',remembered:null,localDigest:'account-a-notes'})).toBe('initialize-empty');
 });
});

describe('legacy cloud ownership',()=>{
 it('recognizes a previous account binding before auto-initializing a different empty account',async()=>{
  const {readWorkspaceOwner}=await import('./bootstrap-workspace');
  const values=new Map([['joenotes.cloud-binding.cloud-test.supabase.co.account-a',JSON.stringify({revision:4,digest:'a'.repeat(64)})]]);
  const storage={getItem:(key:string)=>values.get(key)??null,key:(index:number)=>[...values.keys()][index]??null,length:values.size};
  expect(readWorkspaceOwner(storage,'cloud-test.supabase.co','account-b')).toBe('account-a');
  expect(planCloudWorkspace({remote:null,owner:readWorkspaceOwner(storage,'cloud-test.supabase.co','account-b'),userId:'account-b',remembered:null,localDigest:'local'})).toBe('initialize-empty');
 });
 it('prefers the explicit current owner and ignores unrelated or malformed bindings',async()=>{
  const {readWorkspaceOwner}=await import('./bootstrap-workspace');
  const values=new Map([['joenotes.cloud-workspace-owner.cloud-test.supabase.co','account-b'],['joenotes.cloud-binding.cloud-test.supabase.co.account-a',JSON.stringify({revision:4,digest:'a'.repeat(64)})]]);
  const storage={getItem:(key:string)=>values.get(key)??null,key:(index:number)=>[...values.keys()][index]??null,length:values.size};
  expect(readWorkspaceOwner(storage,'cloud-test.supabase.co','account-b')).toBe('account-b');
  values.clear();values.set('joenotes.cloud-binding.another.supabase.co.account-a',JSON.stringify({revision:4,digest:'a'.repeat(64)}));
  expect(readWorkspaceOwner({...storage,length:values.size},'cloud-test.supabase.co','account-b')).toBeNull();
 });
});
