import {describe,it,expect} from 'vitest';
import {DEFAULT_SETTINGS} from './types';
import {loadSettings,notebookSettingsKey,readNotebookSettings,writeNotebookSettings,readNotebookPresets,writeNotebookPresets} from './settings';
function storage(){const values=new Map<string,string>();return{getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>{values.set(key,value);}};}
describe('notebook writing preferences',()=>{
 it('keeps each notebook last tool, color, width and eraser settings independent',()=>{
  const saved=storage();writeNotebookSettings(saved,'book-a',{...DEFAULT_SETTINGS,tool:'highlighter',color:'#112233',width:17.6,eraserSize:32});
  writeNotebookSettings(saved,'book-b',{...DEFAULT_SETTINGS,tool:'pencil',color:'#abcdef',width:2.8});
  expect(readNotebookSettings(saved,'book-a')).toMatchObject({tool:'highlighter',color:'#112233',width:18,eraserSize:32});
  expect(readNotebookSettings(saved,'book-b')).toMatchObject({tool:'pencil',color:'#abcdef',width:2.8});
 });
 it('uses legacy settings only as an initial baseline, then scoped preferences win',()=>{
  const saved=storage();saved.setItem('joenotes.handwriting.settings.v1',JSON.stringify({...DEFAULT_SETTINGS,color:'#aabbcc'}));
  writeNotebookSettings(saved,'a',readNotebookSettings(saved,'a'));saved.setItem('joenotes.handwriting.settings.v1',JSON.stringify({...DEFAULT_SETTINGS,color:'#112233'}));
  expect(readNotebookSettings(saved,'a').color).toBe('#aabbcc');expect(readNotebookSettings(saved,'b').color).toBe('#112233');
  writeNotebookSettings(saved,'a',{...DEFAULT_SETTINGS,color:'#ff0000'});expect(readNotebookSettings(saved,'b').color).toBe('#112233');
 });
 it('rounds highlighter widths to whole pixels while retaining decimal pen widths',()=>{
  expect(loadSettings({tool:'highlighter',width:10.4}).width).toBe(10);expect(loadSettings({tool:'highlighter',width:.3}).width).toBe(1);expect(loadSettings({tool:'pen',width:2.4}).width).toBe(2.4);
 });
 it('persists isolated tool presets and normalizes highlight presets regardless of the active tool',()=>{
  const saved=storage();writeNotebookPresets(saved,'a',{'pen:brush':{color:'#111111',width:4.6},highlighter:{color:'#ffeeaa',width:18.7}});
  writeNotebookPresets(saved,'b',{'pen:brush':{color:'#222222',width:2.3}});
  expect(readNotebookPresets(saved,'a').highlighter).toMatchObject({width:19,color:'#ffeeaa'});expect(readNotebookPresets(saved,'a')['pen:brush']).toMatchObject({width:4.6,color:'#111111'});expect(readNotebookPresets(saved,'b')['pen:brush']?.color).toBe('#222222');
 });
 it('rejects malformed stored preferences and unrelated preset keys',()=>{
  const saved=storage();saved.setItem(notebookSettingsKey('broken'),'not JSON');expect(readNotebookSettings(saved,'broken')).toEqual(DEFAULT_SETTINGS);
  saved.setItem('joewrites-writing-presets-v2',JSON.stringify({highlighter:{color:'red',width:Infinity},bad:{width:5}}));
  expect(readNotebookPresets(saved,'a')).not.toHaveProperty('bad');expect(readNotebookPresets(saved,'a').highlighter?.color).toBe(DEFAULT_SETTINGS.color);
 });
});
