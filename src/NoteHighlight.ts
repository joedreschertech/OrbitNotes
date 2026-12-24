import Highlight from '@tiptap/extension-highlight';
import {highlightForeground,normalizeCSSColor,normalizeTextColor} from './text-colors';

/** Keep imported highlight colors within the same safe format as the vault. */
export const NoteHighlight=Highlight.extend({
  addAttributes(){
    return {color:{
      default:null,
      parseHTML:element=>normalizeCSSColor(element.getAttribute('data-color'))
        ??normalizeCSSColor(element.style.backgroundColor),
      renderHTML:attributes=>{
        const color=normalizeTextColor(attributes.color);
        return color?{'data-color':color,style:`background-color: ${color}; --highlight-ink: ${highlightForeground(color)}`}:{};
      },
    }};
  },
}).configure({multicolor:true});
