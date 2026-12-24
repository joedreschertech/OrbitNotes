import {useEffect, useState} from 'react';
import {Node, mergeAttributes} from '@tiptap/core';
import {NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps} from '@tiptap/react';
import {ArrowUpRight, Sheet, Trash2} from 'lucide-react';
import type {EmbeddedSheet} from './sheets-model';
import './sheet-reference.css';

type SheetReferenceOptions = {
  getSheet: (id: string) => EmbeddedSheet | undefined;
  openSheet: (id: string) => void;
  deleteSheet?: (id: string) => void;
};

function SheetReferenceView({node, extension, selected}: NodeViewProps) {
  const [, refresh] = useState(0);
  useEffect(() => {
    const update = () => refresh(value => value + 1);
    window.addEventListener('joenotes:sheet-previews', update);
    return () => window.removeEventListener('joenotes:sheet-previews', update);
  }, []);

  const options = extension.options as SheetReferenceOptions;
  const id = String(node.attrs.sheetId ?? '');
  const sheet = options.getSheet(id);
  return <NodeViewWrapper
    contentEditable={false}
    className={`sheet-reference${selected ? ' is-selected' : ''}`}
    data-type="sheetReference"
  >
    {sheet ? <>
      <div className="sheet-reference-heading">
      <a className="sheet-reference-link" href={`#sheet-${encodeURIComponent(id)}`} onClick={event => {
        event.preventDefault();
        options.openSheet(id);
      }}>
        <Sheet size={18}/><span>{sheet.title}</span><ArrowUpRight size={15}/>
      </a>
      {options.deleteSheet&&<button type="button" className="icon-button sheet-reference-delete"
        title="Delete sheet" aria-label={`Delete sheet ${sheet.title}`}
        onClick={event=>{event.stopPropagation();options.deleteSheet?.(id);}}><Trash2 size={15}/></button>}
      </div>
      {sheet.previews?.length ? <div className="sheet-reference-previews" onDoubleClick={() => options.openSheet(id)}>
        {sheet.previews.map((preview, index) => <figure key={`${preview.name}-${index}`}>
          {sheet.previews!.length > 1 && <figcaption>{preview.name}</figcaption>}
          <img src={preview.image} alt={`${preview.name} used sheet contents`} loading="lazy" draggable={false}/>
        </figure>)}
      </div> : <button className="sheet-reference-empty" type="button" onClick={() => options.openSheet(id)}>
        Open sheet
      </button>}
    </> : <span className="sheet-reference-missing">This sheet is unavailable in this note.</span>}
  </NodeViewWrapper>;
}

export const SheetReference = Node.create<SheetReferenceOptions>({
  name: 'sheetReference',
  group: 'block',
  atom: true,
  draggable: true,
  addOptions() {
    return {getSheet: () => undefined, openSheet: () => {}};
  },
  addAttributes() {
    return {sheetId: {
      default: '',
      parseHTML: element => element.getAttribute('data-sheet-id'),
      renderHTML: attributes => ({'data-sheet-id': attributes.sheetId}),
    }};
  },
  parseHTML() {
    return [{tag: 'figure[data-type="sheetReference"]'}];
  },
  renderHTML({HTMLAttributes}) {
    return ['figure', mergeAttributes(HTMLAttributes, {'data-type': 'sheetReference'}), 'Linked spreadsheet'];
  },
  addNodeView() {
    return ReactNodeViewRenderer(SheetReferenceView);
  },
});
