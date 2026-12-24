import {describe,it,expect} from 'vitest';
import {addPaletteColor,DEFAULT_PALETTES,parsePalette,removePaletteColor,reorderPaletteColor} from './ink-palette';

describe('saved handwriting palette',()=>{
 it('starts with two rows worth of distinct safe colors for both tools',()=>{
  for(const palette of Object.values(DEFAULT_PALETTES)){expect(palette).toHaveLength(12);expect(new Set(palette).size).toBe(12);expect(palette.every(color=>/^#[0-9a-f]{6}$/.test(color))).toBe(true);}
 });
 it('adds custom colors immutably and keeps duplicates out',()=>{
  const original=parsePalette(null);const result=addPaletteColor(original,'pen','#22AA77');
  expect(result.pen).toContain('#22aa77');expect(original.pen).not.toContain('#22aa77');expect(result.highlighter).toEqual(original.highlighter);
  expect(addPaletteColor(result,'pen','#22aa77').pen.filter(color=>color==='#22aa77')).toHaveLength(1);
  expect(addPaletteColor(result,'pen','red;display:none')).toEqual(result);
 });
 it('removes presets and custom colors and remembers an intentionally empty palette',()=>{
  const initial=parsePalette(null);const removed=removePaletteColor(initial,'pen',initial.pen[0]);
  expect(removed.pen).not.toContain(initial.pen[0]);expect(initial.pen).toHaveLength(12);
  expect(parsePalette(JSON.stringify({pen:[],highlighter:[]}))).toEqual({pen:[],highlighter:[]});
 });
 it('repairs malformed settings and bounds palette sizes',()=>{
  expect(parsePalette('broken')).toEqual(DEFAULT_PALETTES);
  expect(parsePalette(JSON.stringify({pen:['#AABBCC','#aabbcc','url(bad)',null],highlighter:'no'}))).toEqual({pen:['#aabbcc'],highlighter:DEFAULT_PALETTES.highlighter});
  const many=Array.from({length:100},(_,index)=>`#${index.toString(16).padStart(6,'0')}`);
  expect(parsePalette(JSON.stringify({pen:many,highlighter:[]})).pen.length).toBeLessThanOrEqual(32);
 });
 it('reorders the chosen palette immutably and preserves the other tool',()=>{
  const initial=parsePalette(null),color=initial.pen[0];
  const reordered=reorderPaletteColor(initial,'pen',color,3);
  expect(reordered.pen.slice(0,4)).toEqual([...initial.pen.slice(1,4),color]);
  expect(initial.pen[0]).toBe(color);expect(reordered.highlighter).toBe(initial.highlighter);
  expect(parsePalette(JSON.stringify(reordered))).toEqual(reordered);
  expect(reorderPaletteColor(reordered,'pen',color,0).pen).toEqual(initial.pen);
 });
 it('ignores unknown colors and invalid reorder destinations',()=>{
  const initial=parsePalette(null);
  for(const destination of [-1,12,NaN,1.5])expect(reorderPaletteColor(initial,'pen',initial.pen[0],destination)).toBe(initial);
  expect(reorderPaletteColor(initial,'pen','#badbad',2)).toBe(initial);
  expect(reorderPaletteColor(initial,'pen',initial.pen[0],0)).toBe(initial);
 });
});
