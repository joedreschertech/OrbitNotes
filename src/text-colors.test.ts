import {describe,expect,it} from 'vitest';
import {HIGHLIGHT_COLORS,TEXT_COLORS,highlightForeground,normalizeCSSColor,normalizeTextColor} from './text-colors';
import {TextColor} from './TextColor';
import {NoteHighlight} from './NoteHighlight';

describe('note text colors',()=>{
  it('offers distinct named text and highlight colors',()=>{
    for(const palette of [TEXT_COLORS,HIGHLIGHT_COLORS]){
      expect(palette.length).toBeGreaterThanOrEqual(6);
      expect(new Set(palette.map(color=>color.value)).size).toBe(palette.length);
      for(const color of palette){expect(color.name.length).toBeGreaterThan(1);expect(normalizeTextColor(color.value)).toBe(color.value);}
    }
  });
  it('normalizes only safe six digit hex colors for storage',()=>{
    expect(normalizeTextColor('#AaBbcC')).toBe('#aabbcc');
    for(const value of [null,undefined,3,'red','#abc',' #abcdef','#abcdef;display:none','url(javascript:alert(1))','rgb(1, 2, 3)'])expect(normalizeTextColor(value)).toBeNull();
  });
  it('imports browser serialized RGB without accepting CSS expressions or alpha',()=>{
    expect(normalizeCSSColor('rgb(170, 187, 204)')).toBe('#aabbcc');
    expect(normalizeCSSColor('rgb(0 128 255)')).toBe('#0080ff');
    expect(normalizeCSSColor('#AABBCC')).toBe('#aabbcc');
    for(const value of ['rgba(1,2,3,0.2)','rgb(256,0,0)','rgb(-1,0,0)','rgb(1.5,0,0)','rgb(1%,2%,3%)','var(--color)','red'])expect(normalizeCSSColor(value)).toBeNull();
  });
  it('defines a dedicated text color mark that does not import background color',()=>{
    expect(TextColor.name).toBe('textColor');
    const rules=TextColor.config.parseHTML?.call(TextColor as never) as Array<{tag:string;getAttrs:(element:HTMLElement)=>unknown}>;
    expect(rules[0].getAttrs({style:{color:'rgb(170, 187, 204)'}} as HTMLElement)).toEqual({color:'#aabbcc'});
    expect(rules[0].getAttrs({style:{backgroundColor:'#aabbcc',color:''}} as HTMLElement)).toBe(false);
    const attributes=TextColor.config.addAttributes!.call(TextColor as never) as {color:{parseHTML:(element:HTMLElement)=>unknown}};
    expect(attributes.color.parseHTML!({style:{color:'rgb(170, 187, 204)'}} as HTMLElement)).toBe('#aabbcc');
    const render=TextColor.config.renderHTML!;
    expect(render.call(TextColor as never,{HTMLAttributes:{color:'#AaBbCc'}} as never)).toEqual(['span',{style:'color: #aabbcc','data-text-color':'#aabbcc'},0]);
    expect(render.call(TextColor as never,{HTMLAttributes:{color:'red;display:none'}} as never)).toEqual(['span',{},0]);
  });
  it('normalizes pasted highlight colors before they reach saved notes',()=>{
    const attributes=NoteHighlight.config.addAttributes!.call(NoteHighlight as never) as {color:{parseHTML:(element:HTMLElement)=>unknown;renderHTML:(attrs:{color:unknown})=>unknown}};
    const element=(data:string|null,backgroundColor:string)=>({getAttribute:()=>data,style:{backgroundColor}} as unknown as HTMLElement);
    expect(attributes.color.parseHTML(element(null,'rgb(48, 78, 115)'))).toBe('#304e73');
    expect(attributes.color.parseHTML(element('rgb(48, 78, 115)',''))).toBe('#304e73');
    expect(attributes.color.parseHTML(element('invalid','#304e73'))).toBe('#304e73');
    expect(attributes.color.parseHTML(element('url(javascript:alert(1))',''))).toBeNull();
    expect(attributes.color.renderHTML({color:'#304E73'})).toEqual({'data-color':'#304e73',style:'background-color: #304e73; --highlight-ink: #f4f2f7'});
    expect(attributes.color.renderHTML({color:'red;background:url(evil)'})).toEqual({});
  });
  it('chooses readable highlight ink independently of the active theme',()=>{
    for(const color of HIGHLIGHT_COLORS)expect(highlightForeground(color.value)).toBe('#f4f2f7');
    expect(highlightForeground('#ffff00')).toBe('#19191d');
    expect(highlightForeground('#ffffff')).toBe('#19191d');
    expect(highlightForeground('#000000')).toBe('#f4f2f7');
    expect(highlightForeground('invalid')).toBe('#f4f2f7');
  });
});
