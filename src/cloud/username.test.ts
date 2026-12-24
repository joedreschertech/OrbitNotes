import {describe,it,expect} from 'vitest';
import {usernameAddress,displayAccount} from './username';
describe('OrbitNotes account identifiers',()=>{
 it('normalizes case and whitespace consistently between signup and login',()=>{
  expect(usernameAddress('  Writer-7_X ')).toBe('writer-7_x@users.orbitnotes.invalid');
  expect(displayAccount(usernameAddress('Writer-7_X'))).toBe('writer-7_x');
 });
 it('does not accept arbitrary email addresses or invalid user IDs',()=>{
  for(const name of ['ab','a b','abc@somewhere.com','.abc','-abc','x'.repeat(33),'αbc'])expect(()=>usernameAddress(name)).toThrow();
  expect(usernameAddress('a'.repeat(32))).toContain('@users.orbitnotes.invalid');
 });
 it('preserves actual addresses on user-managed projects',()=>expect(displayAccount('writer@example.test')).toBe('writer@example.test'));
});
