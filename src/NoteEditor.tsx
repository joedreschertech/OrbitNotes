import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as ContextMenu from '@radix-ui/react-context-menu';
import { EditorContent, ReactNodeViewRenderer, useEditor, useEditorState } from '@tiptap/react';
import type { ChainedCommands, JSONContent } from '@tiptap/core';
import type { SelectionBookmark } from '@tiptap/pm/state';
import { closeHistory } from '@tiptap/pm/history';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { TableKit } from '@tiptap/extension-table';
import TextAlign from '@tiptap/extension-text-align';
import {NoteHighlight} from './NoteHighlight';
import Typography from '@tiptap/extension-typography';
import { AlignCenter, AlignLeft, AlignRight, Bold, Braces, ChartColumn, Code, Heading1, Heading2, Heading3, Highlighter, Images, Italic, Link, List, ListOrdered, ListTodo, Minus, Quote, Redo2, Sigma, Strikethrough, Table, Underline, Undo2, Palette, Sheet } from 'lucide-react';
import { Equation, WritingShortcuts, ListIndent, TextSize, safeLink, SlashCommands, Superscript, Subscript, ImageNode } from './editor-extensions';
import type { Note } from './vault';
import { TEXT_SIZES } from './text-format';
import { Modal } from './Dialogs';
import { EquationView } from './EquationView';
import { runInsert } from './insert-commands';
import { InsertSubmenu, TableSubmenu, TableChartSubmenu, SlashPicker } from './InsertMenus';
import { InsertTableDialog } from './InsertDialog';
import { ChartNode } from './ChartNode';
import {SheetReference} from './SheetReference';
import { ChartDialog } from './ChartDialog';
import { normalizeChartData, type ChartData } from './chart-model';
import { SelectableTableView, selectedTable } from './SelectableTable';
import { tableToChart, type TableChartType } from './table-chart';
import { AIEditorBridge } from './AIEditorBridge';
import { NoteFindExtension } from './note-find';
import { NoteFind } from './NoteFind';
import { ImageInsertDialog } from './ImageInsertDialog';
import { IMAGE_ACCEPT, importImageFile, importImageURL, imageTransferURL, type ImportedImage } from './image-import';
import {TextColor} from './TextColor';
import {ColorPaletteDialog,ColorPaletteSubmenu,type ColorMode} from './TextColorControls';

const MathEquation = Equation.extend({
  addNodeView() { return ReactNodeViewRenderer(EquationView, {
    stopEvent: ({ event }) => event.target instanceof Element && Boolean(event.target.closest('.equation-wrap')),
  }); },
});

type Props = {
  showToolbar?: boolean;
  toolbarHost?: HTMLElement | null;
  note: Note;
  onChange: (content: object) => void;
  onCreateSheet?: (title: string) => string;
  onOpenSheet?: (id: string) => void;
  onDeleteSheet?: (id: string) => void;
  onHeadings?: (headings: { text: string; level: number; pos: number }[]) => void;
};

export function NoteEditor({ note, onChange, onHeadings, showToolbar = false, toolbarHost, onCreateSheet, onOpenSheet, onDeleteSheet }: Props) {
  const [sheetOpen,setSheetOpen]=useState(false);
  const [sheetTitle,setSheetTitle]=useState('');
  const [sheetError,setSheetError]=useState('');
  const sheetBookmark=useRef<SelectionBookmark|null>(null);
  const liveSheetProps=useRef({note,onCreateSheet,onOpenSheet,onDeleteSheet});
  liveSheetProps.current={note,onCreateSheet,onOpenSheet,onDeleteSheet};
  const [tableOpen, setTableOpen] = useState(false);
  const [chartSession, setChartSession] = useState<{ pos?: number; data?: ChartData } | null>(null);
  const chartSelection = useRef<{ from: number; to: number } | null>(null);
  const [imageError, setImageError] = useState('');
  const [imageOpen, setImageOpen] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageDrag, setImageDrag] = useState(false);
  const imageTransfer = useRef<((event: DragEvent | ClipboardEvent, moved?: boolean) => boolean) | null>(null);
  const liveNoteID = useRef(note.id);
  const imageSession = useRef(0);
  if (liveNoteID.current !== note.id) imageSession.current += 1;
  liveNoteID.current = note.id;
  const imageBookmark = useRef<SelectionBookmark | null>(null);
  const [tableChartError, setTableChartError] = useState('');
  const [contextTable, setContextTable] = useState(false);
  const imageInput = useRef<HTMLInputElement>(null);
  const insertSelection = useRef<{ from: number; to: number } | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkURL, setLinkURL] = useState('');
  const [linkError, setLinkError] = useState('');
  const linkSelection = useRef<{ from: number; to: number } | null>(null);
  const contextSelection = useRef<{ from: number; to: number } | null>(null);
  const colorSelection = useRef<{ from: number; to: number } | null>(null);
  const [colorMode,setColorMode]=useState<ColorMode|null>(null);
  const callbacks = useRef({ onChange, onHeadings });
  callbacks.current = { onChange, onHeadings };
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, protocols: ['joenote'], isAllowedUri: (url) => Boolean(safeLink(url)) } }),
      Placeholder.configure({ placeholder: 'Start writing, or type / for insert commands…' }),
      TaskList, TaskItem.configure({ nested: true }), TableKit.configure({ table: { resizable: true, View: SelectableTableView } }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }), NoteHighlight.configure({multicolor:true}), TextColor, Typography,
      WritingShortcuts, ListIndent, TextSize, MathEquation, SlashCommands, Superscript, Subscript, ImageNode, ChartNode, SheetReference.configure({getSheet:id=>liveSheetProps.current.note.embeddedSheets?.find(sheet=>sheet.id===id),openSheet:id=>liveSheetProps.current.onOpenSheet?.(id),...(onDeleteSheet?{deleteSheet:(id:string)=>liveSheetProps.current.onDeleteSheet?.(id)}:{})}), NoteFindExtension,
    ],
    content: note.content as JSONContent,
    editorProps: {
      attributes: { class: 'prose note-editor', 'aria-label': 'Note body', spellcheck: 'true' },
      handleDrop: (_view, event, _slice, moved) => imageTransfer.current?.(event, moved) ?? false,
      handlePaste: (_view, event) => imageTransfer.current?.(event) ?? false,
    },
    onUpdate: ({ editor: current }) => {
      callbacks.current.onChange(current.getJSON());
      if (callbacks.current.onHeadings) {
        const headings: { text: string; level: number; pos: number }[] = [];
        current.state.doc.descendants((node, pos) => { if (node.type.name === 'heading') headings.push({ text: node.textContent, level: node.attrs.level, pos }); });
        callbacks.current.onHeadings(headings);
      }
    },
  });
  const selectedNote = useRef<string | null>(null);
  const previousSheetIds=useRef(new Set(note.embeddedSheets?.map(sheet=>sheet.id)));
  useEffect(() => {
    if (!editor) return;
    const mapBookmark = ({ transaction }: { transaction: import('@tiptap/pm/state').Transaction }) => {
      if (imageBookmark.current) imageBookmark.current = imageBookmark.current.map(transaction.mapping);
      if (sheetBookmark.current) sheetBookmark.current=sheetBookmark.current.map(transaction.mapping);
    };
    editor.on('transaction', mapBookmark);
    return () => { editor.off('transaction', mapBookmark); };
  }, [editor]);
  useEffect(() => {
    if (editor && selectedNote.current !== note.id) {
      selectedNote.current = note.id;
      imageBookmark.current = null;
      sheetBookmark.current=null;setSheetOpen(false);setSheetError('');
      setImageOpen(false);
      setImageBusy(false);
      setImageError('');
      setColorMode(null);
      editor.commands.setContent(note.content as JSONContent, { emitUpdate: false });
      const headings: { text: string; level: number; pos: number }[] = [];
      editor.state.doc.descendants((node, pos) => { if (node.type.name === 'heading') headings.push({ text: node.textContent, level: node.attrs.level, pos }); });
      callbacks.current.onHeadings?.(headings);
    }
  }, [editor, note.id, note.content]);
  useEffect(()=>{
    const currentIds=new Set(note.embeddedSheets?.map(sheet=>sheet.id));
    const removed=[...previousSheetIds.current].some(id=>!currentIds.has(id));
    previousSheetIds.current=currentIds;
    if(removed&&editor)editor.chain().setMeta('addToHistory',false).setContent(liveSheetProps.current.note.content as JSONContent,{emitUpdate:false}).run();
    window.dispatchEvent(new Event('joenotes:sheet-previews'));
  },[editor,note.embeddedSheets]);
  const state = useEditorState({ editor, selector: ({ editor: current }) => ({
    bold: current?.isActive('bold'), italic: current?.isActive('italic'), underline: current?.isActive('underline'),
    strike: current?.isActive('strike'), bullet: current?.isActive('bulletList'), ordered: current?.isActive('orderedList'),
    task: current?.isActive('taskList'), quote: current?.isActive('blockquote'), code: current?.isActive('codeBlock'),
    highlight: current?.isActive('highlight'), h1: current?.isActive('heading', { level: 1 }), h2: current?.isActive('heading', { level: 2 }), h3: current?.isActive('heading', { level: 3 }),
    highlightColor:current?.getAttributes('highlight').color as string|undefined,textColor:current?.getAttributes('textColor').color as string|undefined,
  }) });
  useEffect(() => {
    const handle = (event: Event) => {
      const action = (event as CustomEvent<string>).detail;
      if (!editor) return;
      if (action === 'link') linkRef.current?.();
      if (action === 'table') { insertSelection.current = { from: editor.state.selection.from, to: editor.state.selection.to }; setTableOpen(true); }
      if (action === 'image') { imageBookmark.current = editor.state.selection.getBookmark(); setImageError(''); setImageOpen(true); }
      if (action === 'sheet') { sheetBookmark.current=editor.state.selection.getBookmark();setSheetTitle('');setSheetError('');setSheetOpen(true); }
      if (action === 'chart') { chartSelection.current = { from: editor.state.selection.from, to: editor.state.selection.to }; setChartSession({}); }
    };
    const editChart = (event: Event) => {
      if (!editor) return;
      const detail = (event as CustomEvent<{ pos: number; data: unknown }>).detail;
      if (typeof detail?.pos !== 'number' || editor.state.doc.nodeAt(detail.pos)?.type.name !== 'chart') return;
      setChartSession({ pos: detail.pos, data: normalizeChartData(detail.data) });
    };
    window.addEventListener('joenotes:insert', handle);
    window.addEventListener('joenotes:chart-edit', editChart);
    const unsubscribe = window.joeDesktop?.onInsert?.(action => {
      if (!editor || editor.isDestroyed) return;
      runInsert(editor, action, {
        link: () => linkRef.current?.(),
        table: () => handle(new CustomEvent('joenotes:insert', { detail: 'table' })),
        image: () => handle(new CustomEvent('joenotes:insert', { detail: 'image' })),
        chart: () => handle(new CustomEvent('joenotes:insert', { detail: 'chart' })),
        sheet: () => handle(new CustomEvent('joenotes:insert', { detail: 'sheet' })),
      });
    });
    return () => { window.removeEventListener('joenotes:insert', handle); window.removeEventListener('joenotes:chart-edit', editChart); unsubscribe?.(); };
  }, [editor]);
  const linkRef = useRef<(() => void) | null>(null);
  if (!editor) return null;
  const openImages = () => { imageBookmark.current = editor.state.selection.getBookmark(); setImageError(''); setImageOpen(true); };
  const importImages = async (imports: (() => Promise<ImportedImage>)[] | (() => Promise<ImportedImage[]>)) => {
    const owner = note.id;
    const session = ++imageSession.current;
    let bookmark = imageBookmark.current || editor.state.selection.getBookmark();
    const map = ({ transaction }: { transaction: import('@tiptap/pm/state').Transaction }) => { bookmark = bookmark.map(transaction.mapping); };
    editor.on('transaction', map);
    setImageBusy(true); setImageError(''); setImageDrag(false);
    try {
      const images = await (typeof imports === 'function' ? imports() : Promise.all(imports.map(run => run())));
      if (editor.isDestroyed || liveNoteID.current !== owner || imageSession.current !== session) return;
      if (!images.length) return;
      const selection = bookmark.resolve(editor.state.doc);
      editor.chain().focus().setTextSelection({ from: selection.from, to: selection.to }).insertContent(images.map(image => ({ type: 'image', attrs: image }))).run();
      setImageOpen(false);
    } catch (cause) {
      if (!editor.isDestroyed && liveNoteID.current === owner && imageSession.current === session) setImageError(cause instanceof Error ? cause.message : 'The image could not be imported. Try choosing the image file instead.');
    } finally {
      editor.off('transaction', map);
      if (!editor.isDestroyed && liveNoteID.current === owner && imageSession.current === session) { setImageBusy(false); imageBookmark.current = null; }
    }
  };
  const choosePhotos = () => importImages(async () => {
    if (!window.joeDesktop?.pickPhotos) throw new Error('Open OrbitNotes in the Mac app to choose from your Photos library. You can still use Choose files here.');
    const result = await window.joeDesktop.pickPhotos();
    if (!result.ok) throw new Error(result.error || 'Photos could not be opened. Please try again.');
    return result.canceled ? [] : result.images;
  });
  imageTransfer.current = (event, moved) => {
    if (moved || ('dataTransfer' in event && editor.view.dragging)) { setImageDrag(false); return false; }
    const transfer = 'dataTransfer' in event ? event.dataTransfer : event.clipboardData;
    if (!transfer) return false;
    const files = Array.from(transfer.files);
    const url = files.length ? null : imageTransferURL(transfer, 'dataTransfer' in event);
    if (!files.length && !url) return false;
    event.preventDefault();
    if ('clientX' in event) {
      const pos = editor.view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
      if (pos !== undefined) editor.commands.setTextSelection(pos);
    }
    imageBookmark.current = editor.state.selection.getBookmark();
    void importImages(files.length ? files.map(file => () => importImageFile(file)) : [() => importImageURL(url!)]);
    return true;
  };
  const button = (label: string, Icon: typeof Bold, action: () => void, active = false) =>
    <button key={label} type="button" className={`tool-button ${active ? 'active' : ''}`} title={label} aria-label={label} aria-pressed={active} onMouseDown={(e) => e.preventDefault()} onClick={action}><Icon size={16} strokeWidth={1.7} /></button>;
  const convertTable = (type: TableChartType) => {
    const table = selectedTable(editor);
    if (!table) return;
    try {
      const data = tableToChart(table.node.toJSON(), type);
      editor.view.dispatch(closeHistory(editor.state.tr));
      editor.chain().focus().insertContentAt({ from: table.pos, to: table.pos + table.node.nodeSize }, { type: 'chart', attrs: { data } }).run();
      setTableChartError('');
    } catch (cause) { setTableChartError(cause instanceof Error ? cause.message : 'The graph could not be created. Your table has not been changed.'); }
  };
  const equation = (latex = '') => { runInsert(editor, latex ? 'fraction' : 'equation'); };
  const link = () => {
    linkSelection.current = { from: editor.state.selection.from, to: editor.state.selection.to };
    setLinkURL(editor.getAttributes('link').href ?? 'https://');
    setLinkError('');
    setLinkOpen(true);
  };
  linkRef.current = link;
  const insert = (id: string) => {
    if (contextSelection.current) editor.commands.setTextSelection(contextSelection.current);
    runInsert(editor, id, { sheet: () => {sheetBookmark.current=editor.state.selection.getBookmark();setSheetTitle('');setSheetError('');setSheetOpen(true);}, link, image: openImages, table: () => { insertSelection.current = { from: editor.state.selection.from, to: editor.state.selection.to }; setTableOpen(true); }, chart: () => { chartSelection.current = { from: editor.state.selection.from, to: editor.state.selection.to }; setChartSession({}); } });
  };
  const closeLink = () => {
    setLinkOpen(false);
    const selection = linkSelection.current;
    requestAnimationFrame(() => {
      if (selection && !editor.isDestroyed) editor.chain().focus().setTextSelection(selection).run();
    });
  };
  const applyLink = (remove = false) => {
    const href = remove ? null : safeLink(linkURL);
    if (!remove && !href) {
      setLinkError('Use an http://, https://, or joenote: link.');
      return;
    }
    setLinkOpen(false);
    const selection = linkSelection.current;
    requestAnimationFrame(() => {
      if (!selection || editor.isDestroyed) return;
      const chain = editor.chain().focus().setTextSelection(selection).extendMarkRange('link');
      if (href && selection.from === selection.to) chain.insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }).run();
      else if (href) chain.setLink({ href }).run();
      else chain.unsetLink().run();
    });
  };
  const formatSelection = (action: (chain: ChainedCommands) => ChainedCommands) => {
    const selection = contextSelection.current;
    if (!selection) return;
    action(editor.chain().focus().setTextSelection(selection)).run();
  };
  const colorAction=(chain:ChainedCommands,mode:ColorMode,color:string|null)=>mode==='highlight'?(color?chain.setHighlight({color}):chain.unsetHighlight()):(color?chain.setMark('textColor',{color}):chain.unsetMark('textColor'));
  const openColors=(mode:ColorMode,context=false)=>{
    colorSelection.current=context?contextSelection.current:{from:editor.state.selection.from,to:editor.state.selection.to};setColorMode(mode);
  };
  const closeColors=()=>{setColorMode(null);const selection=colorSelection.current;requestAnimationFrame(()=>{if(selection&&!editor.isDestroyed)editor.chain().focus().setTextSelection(selection).run();});};
  const item = (label: string, action: (chain: ChainedCommands) => ChainedCommands, shortcut?: string) =>
    <ContextMenu.Item className="format-menu-item" onSelect={() => formatSelection(action)}>
      <span>{label}</span>{shortcut && <span className="format-menu-shortcut" aria-hidden="true">{shortcut}</span>}
    </ContextMenu.Item>;
  const toolbar = <div className="editor-toolbar" role="toolbar" aria-label="Note formatting">
      <div className="toolbar-group">
        {button('Undo (⌘Z)', Undo2, () => { editor.chain().focus().undo().run(); })}
        {button('Redo (⌘⇧Z)', Redo2, () => { editor.chain().focus().redo().run(); })}
      </div>
      <div className="toolbar-group">
        {button('Heading 1', Heading1, () => { editor.chain().focus().toggleHeading({ level: 1 }).run(); }, state?.h1)}
        {button('Heading 2', Heading2, () => { editor.chain().focus().toggleHeading({ level: 2 }).run(); }, state?.h2)}
        {button('Heading 3', Heading3, () => { editor.chain().focus().toggleHeading({ level: 3 }).run(); }, state?.h3)}
      </div>
      <div className="toolbar-group">
        {button('Bold (⌘B)', Bold, () => { editor.chain().focus().toggleBold().run(); }, state?.bold)}
        {button('Italic (⌘I)', Italic, () => { editor.chain().focus().toggleItalic().run(); }, state?.italic)}
        {button('Underline (⌘U)', Underline, () => { editor.chain().focus().toggleUnderline().run(); }, state?.underline)}
        {button('Strikethrough', Strikethrough, () => { editor.chain().focus().toggleStrike().run(); }, state?.strike)}
        {button('Highlight', Highlighter, () => openColors('highlight'), state?.highlight)}
        {button('Text color', Palette, () => openColors('text'), Boolean(state?.textColor))}
      </div>
      <div className="toolbar-group">
        {button('Bullet list', List, () => { editor.chain().focus().toggleBulletList().run(); }, state?.bullet)}
        {button('Numbered list', ListOrdered, () => { editor.chain().focus().toggleOrderedList().run(); }, state?.ordered)}
        {button('Checklist', ListTodo, () => { editor.chain().focus().toggleTaskList().run(); }, state?.task)}
        {button('Quote', Quote, () => { editor.chain().focus().toggleBlockquote().run(); }, state?.quote)}
      </div>
      <div className="toolbar-group">
        {button('Align left', AlignLeft, () => { editor.chain().focus().setTextAlign('left').run(); })}
        {button('Align center', AlignCenter, () => { editor.chain().focus().setTextAlign('center').run(); })}
        {button('Align right', AlignRight, () => { editor.chain().focus().setTextAlign('right').run(); })}
      </div>
      <div className="toolbar-group">
        {button('Insert link', Link, link)}
        {button('Insert images', Images, openImages)}
        {button('Horizontal line (---)', Minus, () => { editor.chain().focus().setHorizontalRule().run(); })}
        {button('Insert 3 × 3 table', Table, () => { editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); })}
        {button('Insert JoeCells sheet', Sheet, () => {sheetBookmark.current=editor.state.selection.getBookmark();setSheetTitle('');setSheetError('');setSheetOpen(true);})}
        {button('Insert chart', ChartColumn, () => { chartSelection.current = { from: editor.state.selection.from, to: editor.state.selection.to }; setChartSession({}); })}
        {button('Code block', Code, () => { editor.chain().focus().toggleCodeBlock().run(); }, state?.code)}
      </div>
      <div className="toolbar-group math-tools">
        {button('Insert equation (/math)', Sigma, () => equation())}
        {button('Insert fraction', Braces, () => equation('\\frac{\\placeholder{}}{\\placeholder{}}'))}
      </div>
    </div>;
  return <>
    <AIEditorBridge editor={editor} noteId={note.id} />
    <Modal title="New JoeCells sheet" description="Name the spreadsheet linked to this note." open={sheetOpen} onClose={()=>setSheetOpen(false)}>
     <form onSubmit={event=>{
      event.preventDefault();
      const title=sheetTitle.trim();
      if(!title||title.length>200){setSheetError('Use a sheet name between 1 and 200 characters.');return;}
      if(!liveSheetProps.current.onCreateSheet){setSheetError('This note cannot create a sheet yet.');return;}
      try{
       const id=liveSheetProps.current.onCreateSheet(title);
       const selection=sheetBookmark.current?.resolve(editor.state.doc);
       if(selection)editor.view.dispatch(editor.state.tr.setSelection(selection));
       const inserted=editor.chain().focus().insertContent([{type:'sheetReference',attrs:{sheetId:id}},{type:'paragraph'}]).run();
       if(!inserted)throw new Error('The sheet was created, but the link could not be inserted at this position.');
       setSheetOpen(false);sheetBookmark.current=null;
       requestAnimationFrame(()=>liveSheetProps.current.onOpenSheet?.(id));
      }catch(error){setSheetError(error instanceof Error?error.message:'The sheet could not be created.');}
     }}>
      <label className="field-label" htmlFor="sheet-name">Sheet name</label>
      <input id="sheet-name" className="form-input" value={sheetTitle} maxLength={200} onChange={event=>{setSheetTitle(event.target.value);setSheetError('');}} autoFocus/>
      {sheetError&&<p className="form-error" role="alert">{sheetError}</p>}
      <div className="modal-actions"><button className="secondary-button" type="button" onClick={()=>setSheetOpen(false)}>Cancel</button><button className="primary-button" type="submit">Create sheet</button></div>
     </form>
    </Modal>
    {colorMode&&<ColorPaletteDialog key={colorMode} mode={colorMode} current={colorMode==='highlight'?state?.highlightColor:state?.textColor} onClose={closeColors} onApply={color=>{const selection=colorSelection.current;const mode=colorMode;setColorMode(null);requestAnimationFrame(()=>{if(selection&&!editor.isDestroyed)colorAction(editor.chain().focus().setTextSelection(selection),mode,color).run();});}}/>}
    {showToolbar && (toolbarHost ? createPortal(toolbar, toolbarHost) : toolbar)}
    <NoteFind editor={editor} noteId={note.id} host={toolbarHost} />
    <ImageInsertDialog open={imageOpen} busy={imageBusy} error={imageError} onClose={() => { imageSession.current += 1; setImageOpen(false); setImageBusy(false); }} onChoose={photos => { if (photos) void choosePhotos(); else imageInput.current?.click(); }} onURL={url => { void importImages([() => importImageURL(url)]); }} />
    {chartSession && <ChartDialog initial={chartSession.data} editing={chartSession.pos !== undefined} onClose={() => setChartSession(null)} onSave={data => {
      const chain = editor.chain().focus();
      if (chartSession.pos !== undefined) {
        if (editor.state.doc.nodeAt(chartSession.pos)?.type.name === 'chart') chain.setNodeSelection(chartSession.pos).updateAttributes('chart', { data }).run();
      } else {
        if (chartSelection.current) chain.setTextSelection(chartSelection.current);
        chain.insertContent([{ type: 'chart', attrs: { data } }, { type: 'paragraph' }]).run();
      }
      setChartSession(null);
    }} />}
    <Modal title="Insert link" description="Link selected text to a website or another OrbitNotes note." open={linkOpen} onClose={closeLink}>
      <form onSubmit={event => { event.preventDefault(); applyLink(); }}>
        <label className="field-label" htmlFor="editor-link-url">Link URL</label>
        <input id="editor-link-url" className="form-input" value={linkURL}
          aria-invalid={Boolean(linkError)} aria-describedby={linkError ? 'editor-link-error' : undefined}
          onChange={event => { setLinkURL(event.target.value); setLinkError(''); }} autoFocus />
        {linkError && <p id="editor-link-error" className="form-error" role="alert">{linkError}</p>}
        <div className="modal-actions">
          <button type="button" className="secondary-button" onClick={closeLink}>Cancel</button>
          <button type="button" className="secondary-button" onClick={() => applyLink(true)}>Remove link</button>
          <button type="submit" className="primary-button">Apply link</button>
        </div>
      </form>
    </Modal>
    <InsertTableDialog open={tableOpen} onClose={() => setTableOpen(false)} onInsert={(rows, cols) => {
      setTableOpen(false);
      const selection = insertSelection.current;
      const chain = editor.chain().focus();
      if (selection) chain.setTextSelection(selection);
      chain.insertTable({ rows, cols, withHeaderRow: true }).run();
    }} />
    <input ref={imageInput} type="file" accept={IMAGE_ACCEPT} multiple hidden aria-label="Insert image file" onChange={event => {
      const files = Array.from(event.target.files || []); event.target.value = '';
      if (files.length) void importImages(files.map(file => () => importImageFile(file)));
    }} />
    {imageError && !imageOpen && <div className="form-error" role="alert">{imageError}<button onClick={() => setImageError('')}>Dismiss</button></div>}
    {tableChartError && <div className="table-chart-error" role="alert">{tableChartError}<button type="button" onClick={() => setTableChartError('')}>Dismiss</button></div>}
    <SlashPicker editor={editor} />
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>
        <div className={`editor-content-surface${imageDrag ? ' image-drop-active' : ''}`} onDragOver={event => {
          if (event.dataTransfer.types.includes('Files') || event.dataTransfer.types.includes('text/uri-list') || event.dataTransfer.types.includes('text/html')) { event.preventDefault(); setImageDrag(true); }
        }} onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setImageDrag(false); }} onDrop={() => setImageDrag(false)} onMouseDownCapture={event => {
          if (event.button === 2) contextSelection.current = { from: editor.state.selection.from, to: editor.state.selection.to };
        }} onContextMenuCapture={event => {
          const target = event.target instanceof Element ? event.target : null;
          if (target?.closest('[data-type="image"]')) return;
          contextSelection.current={from:editor.state.selection.from,to:editor.state.selection.to};
          const clickedTable = target?.closest('table') ?? target?.closest('.selectable-table')?.querySelector('table');
          const currentTable = selectedTable(editor);
          const currentDOM = currentTable ? editor.view.nodeDOM(currentTable.pos) : null;
          const insideSameTable = Boolean(clickedTable && currentDOM instanceof Element && currentDOM.contains(clickedTable));
          if ((clickedTable && !insideSameTable) || editor.state.selection.empty) {
            const pos = editor.view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? editor.state.doc.content.size - 1;
            editor.commands.setTextSelection(Math.max(1, pos));
            contextSelection.current = { from: editor.state.selection.from, to: editor.state.selection.to };
          }
          setContextTable(Boolean(clickedTable && selectedTable(editor)));
        }}>
          <EditorContent editor={editor} />
        </div>
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content className="format-menu" aria-label="Note actions" onCloseAutoFocus={event => event.preventDefault()}>
          <ContextMenu.Label className="format-menu-label">Note actions</ContextMenu.Label>
          <InsertSubmenu onInsert={insert} />
          {contextTable && <><TableChartSubmenu onConvert={convertTable} /><TableSubmenu editor={editor} /></>}
          <ContextMenu.Separator className="format-menu-separator" />
          {item('Bold', chain => chain.toggleBold(), '⌘B')}
          {item('Italic', chain => chain.toggleItalic(), '⌘I')}
          {item('Underline', chain => chain.toggleUnderline(), '⌘U')}
          <ColorPaletteSubmenu mode="highlight" current={state?.highlightColor} onApply={color=>formatSelection(chain=>colorAction(chain,'highlight',color))} onCustom={()=>openColors('highlight',true)}/>
          <ColorPaletteSubmenu mode="text" current={state?.textColor} onApply={color=>formatSelection(chain=>colorAction(chain,'text',color))} onCustom={()=>openColors('text',true)}/>
          <ContextMenu.Separator className="format-menu-separator" />
          {item('Paragraph', chain => chain.setParagraph())}
          {item('Heading 1', chain => chain.setHeading({ level: 1 }))}
          {item('Heading 2', chain => chain.setHeading({ level: 2 }))}
          {item('Heading 3', chain => chain.setHeading({ level: 3 }))}
          <ContextMenu.Sub>
            <ContextMenu.SubTrigger className="format-menu-item">Text size <span aria-hidden="true">›</span></ContextMenu.SubTrigger>
            <ContextMenu.Portal>
              <ContextMenu.SubContent className="format-menu format-menu-sizes" aria-label="Text sizes">
                {item('Default size', chain => chain.unsetMark('textSize'))}
                {TEXT_SIZES.map(size => <ContextMenu.Item className="format-menu-item" key={size}
                  onSelect={() => formatSelection(chain => chain.setMark('textSize', { fontSize: `${size}px` }))}>
                  {size} px
                </ContextMenu.Item>)}
              </ContextMenu.SubContent>
            </ContextMenu.Portal>
          </ContextMenu.Sub>
          <ContextMenu.Separator className="format-menu-separator" />
          {item('Clear text formatting', chain => chain.unsetAllMarks())}
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  </>;
}
