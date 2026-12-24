import {afterEach,describe,it,expect,vi} from 'vitest';
import {validateCloudConfig,parseRemoteWorkspace,readCloudConfig,storeCloudConfig,vaultFingerprint} from './config';
const vault={version:1 as const,folders:[],notes:[],activeNoteId:null};
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
describe('cloud configuration boundary',()=>{
 it('accepts a public hosted project and trims its key',()=>expect(validateCloudConfig({url:'https://abc.supabase.co/',publishableKey:' sb_publishable_test '})).toEqual({url:'https://abc.supabase.co',publishableKey:'sb_publishable_test'}));
 it('rejects secrets, non-HTTPS, arbitrary origins and malformed anon JWTs',()=>{
  for(const value of [{url:'http://abc.supabase.co',publishableKey:'sb_publishable_x'},{url:'https://example.com',publishableKey:'sb_publishable_x'},{url:'https://abc.supabase.co/path',publishableKey:'sb_publishable_x'},{url:'https://abc.supabase.co',publishableKey:'sb_secret_x'},{url:'https://abc.supabase.co',publishableKey:'eyJ.invalid.fake'}])expect(()=>validateCloudConfig(value)).toThrow();
 });
 it('accepts only legacy anon JWT keys, never service-role keys',()=>{
  const jwt=(role:string)=>`e30.${btoa(JSON.stringify({role}))}.signature`;
  expect(validateCloudConfig({url:'https://abc.supabase.co',publishableKey:jwt('anon')}).publishableKey).toContain('signature');
  expect(()=>validateCloudConfig({url:'https://abc.supabase.co',publishableKey:jwt('service_role')})).toThrow(/public/);
 });
 it('validates remote revision and rejects data normalization that would lose records',()=>{
  expect(parseRemoteWorkspace({vault,revision:2})).toEqual({vault,revision:2});
  for(const row of [{vault,revision:-1},{vault,revision:'2'},{vault:{...vault,notes:[{id:'bad'}]},revision:2},{vault:null,revision:2}])expect(()=>parseRemoteWorkspace(row)).toThrow();
 });
 it('stores only validated public configuration and recovers malformed preferences',()=>{
  const values=new Map<string,string>();vi.stubGlobal('localStorage',{getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>values.set(key,value)});
  const config={url:'https://abc.supabase.co',publishableKey:'sb_publishable_test'};
  expect(storeCloudConfig(config)).toEqual(config);expect(readCloudConfig()).toEqual(config);values.set('joenotes.supabase.public-config.v1','bad json');expect(readCloudConfig()).toBeNull();
  expect(()=>validateCloudConfig(null)).toThrow(/Enter/);expect(JSON.parse(vaultFingerprint(vault))).toEqual(vault);
 });
 it('reads the configured project from public build variables when no override exists',()=>{
  vi.stubGlobal('localStorage',{getItem:()=>null});vi.stubEnv('VITE_SUPABASE_URL','https://abc.supabase.co');vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY','sb_publishable_test');expect(readCloudConfig()).toEqual({url:'https://abc.supabase.co',publishableKey:'sb_publishable_test'});
  vi.stubEnv('VITE_SUPABASE_URL','');expect(readCloudConfig()).toBeNull();
 });
 it('ignores JSON key order after notebook validation without ignoring any saved values',()=>{
  const first={...vault,notes:[{id:'n',title:'Ink',folderId:null,content:{type:'doc',content:[{type:'paragraph'}]},createdAt:1,updatedAt:1}]};
  const reordered=JSON.parse(JSON.stringify(first,(_key,value)=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.entries(value).reverse()):value));
  expect(vaultFingerprint(first)).toBe(vaultFingerprint(reordered));
  expect(vaultFingerprint({...first,activeNoteId:'n'})).not.toBe(vaultFingerprint(first));
 });
});
