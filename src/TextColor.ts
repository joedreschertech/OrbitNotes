import {Mark} from '@tiptap/core';
import {normalizeCSSColor,normalizeTextColor} from './text-colors';

/** Text foreground color remains separate from the highlight mark. */
export const TextColor=Mark.create({
  name:'textColor',
  addAttributes(){return {color:{default:null,parseHTML:element=>normalizeCSSColor(element.style.color)}};},
  parseHTML(){
    return [{tag:'span[style]',getAttrs:element=>{
      const color=normalizeCSSColor((element as HTMLElement).style.color);
      return color?{color}:false;
    }}];
  },
  renderHTML({HTMLAttributes}){
    const color=normalizeTextColor(HTMLAttributes.color);
    return ['span',color?{style:`color: ${color}`,'data-text-color':color}:{},0];
  },
});
