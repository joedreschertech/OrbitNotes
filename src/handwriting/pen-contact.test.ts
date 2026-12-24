import {describe,expect,it} from 'vitest';
import {isPenContact} from './pen-contact';
const move={pointerType:'pen',type:'pointermove',buttons:0,pressure:0,button:-1};
describe('physical Pencil contact evidence',()=>{
 it('accepts pressure-bearing moves even when the buttons mask is temporarily empty',()=>{
  expect(isPenContact({...move,pressure:.05})).toBe(true);
  expect(isPenContact({...move,buttons:1})).toBe(true);
  expect(isPenContact({...move,buttons:32})).toBe(true);
  expect(isPenContact({...move,type:'pointerdown',button:0})).toBe(true);
 });
 it('never treats hover, touch pressure, or a completed pointer stream as pen contact',()=>{
  expect(isPenContact(move)).toBe(false);
  expect(isPenContact({...move,pointerType:'touch',pressure:.5,buttons:1})).toBe(false);
  expect(isPenContact({...move,type:'pointerup',pressure:.5,buttons:1})).toBe(false);
  expect(isPenContact({...move,type:'pointercancel',pressure:.5,buttons:1})).toBe(false);
 });
});
