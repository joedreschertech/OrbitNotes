import {describe,it,expect} from 'vitest';
import {imageLayouts,normalizeImageLayout,imageOffset,floatingImage} from '../src/image-layout';

describe('image layout document attributes',()=>{
  it('accepts supported layout names and repairs malformed external attributes',()=>{
    for(const layout of imageLayouts)expect(normalizeImageLayout(layout)).toBe(layout);
    for(const value of [null,undefined,{},'fixed','BEHIND',42])expect(normalizeImageLayout(value)).toBe('inline');
  });
  it('keeps image offsets finite, integral and inside the document positioning limit',()=>{
    expect(imageOffset(42.7)).toBe(43);
    expect(imageOffset(-42.7)).toBe(-43);
    expect(imageOffset(2400)).toBe(1200);
    expect(imageOffset(-2400)).toBe(-1200);
    for(const value of [NaN,Infinity,-Infinity,null,'20',{}])expect(imageOffset(value)).toBe(0);
  });
  it('only allows free positioning for overlay image layouts',()=>{
    for(const value of ['behind','front'])expect(floatingImage(value)).toBe(true);
    for(const value of ['inline','square','topBottom',null])expect(floatingImage(value)).toBe(false);
  });
});
