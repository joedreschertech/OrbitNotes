import { useState, type DragEvent, type ReactNode } from 'react'
import { NotebookPen, Search, Plus, FolderPlus, Files, Star, ChevronDown, ChevronRight, Folder, MoreHorizontal, Settings, Keyboard } from 'lucide-react'
import { extractText, type Vault } from './vault'
import * as ContextMenu from '@radix-ui/react-context-menu'
import './folders.css'
import './sidebar-drag.css'
import {NoteIcon} from './NoteIcon'

type DraggedItem = {kind:'note'|'folder';id:string}

interface SidebarProps {
  vault: Vault
  selectedFolder: string | null
  onSelectFolder: (id: string | null) => void
  onSelectNote: (id: string) => void
  onNewNote: () => void
  onNewNotebook: () => void
  onNewFolder: () => void
  onFolderMenu: (id: string) => void
  onMoveNote: (id: string, folderId: string | null) => void
  onSettings: () => void
  onHelp: () => void
  onNoteAction: (id: string, action: string, destination?: string | null) => void
  onFolderAction: (id: string, action: string, destination?: string | null) => void
  activeNoteId?: string | null
}

export function Sidebar(props: SidebarProps) {
  const { vault, selectedFolder } = props
  const [query, setQuery] = useState('')
  const [favorites, setFavorites] = useState(false)
  const [collapsed, setCollapsed] = useState<string[]>([])
  const [dragged, setDragged] = useState<DraggedItem|null>(null)
  const [dropTarget, setDropTarget] = useState<string|null|undefined>(undefined)
  const normalizedQuery = query.trim().toLocaleLowerCase()
  const results = vault.notes.filter(note =>
    (!favorites || note.starred) && (!normalizedQuery ||
      `${note.title} ${extractText(note.content)}`.toLocaleLowerCase().includes(normalizedQuery)))

  function draggedItem(event: DragEvent): DraggedItem|null {
    const folderId=event.dataTransfer.getData('application/x-joenotes-folder')
    const noteId=event.dataTransfer.getData('application/x-joenotes-note')
    if(folderId)return {kind:'folder',id:folderId}
    if(noteId)return {kind:'note',id:noteId}
    return dragged
  }

  function validDestination(item:DraggedItem|null,folderId:string|null):boolean {
    if(!item)return false
    if(item.kind==='note')return vault.notes.some(note=>note.id===item.id&&note.folderId!==folderId)
    const source=vault.folders.find(folder=>folder.id===item.id)
    if(!source||source.parentId===folderId)return false
    const seen=new Set<string>()
    let cursor=folderId
    while(cursor!==null){
      if(cursor===item.id||seen.has(cursor))return false
      seen.add(cursor)
      cursor=vault.folders.find(folder=>folder.id===cursor)?.parentId??null
    }
    return true
  }

  function dragOver(event:DragEvent,folderId:string|null){
    event.stopPropagation()
    const valid=validDestination(draggedItem(event),folderId)
    setDropTarget(valid?folderId:undefined)
    if(valid){event.preventDefault();event.dataTransfer.dropEffect='move'}
    else event.dataTransfer.dropEffect='none'
  }

  function dragLeave(event:DragEvent,folderId:string|null){
    if(event.relatedTarget instanceof Node&&event.currentTarget.contains(event.relatedTarget))return
    setDropTarget(previous=>previous===folderId?undefined:previous)
  }

  function dropItem(event: DragEvent, folderId: string | null) {
    event.preventDefault()
    event.stopPropagation()
    const item=draggedItem(event)
    if(item&&validDestination(item,folderId)){
      if(item.kind==='note')props.onMoveNote(item.id,folderId)
      else props.onFolderAction(item.id,'Move',folderId)
    }
    setDropTarget(undefined)
    setDragged(null)
  }

  function startDrag(event:DragEvent,item:DraggedItem){
    event.stopPropagation()
    event.dataTransfer.setData(`application/x-joenotes-${item.kind}`,item.id)
    event.dataTransfer.effectAllowed='move'
    setDragged(item)
    setDropTarget(undefined)
  }

  function endDrag(){
    setDragged(null)
    setDropTarget(undefined)
  }

  function noteRow(note: Vault['notes'][number], depth = 0) {
    return <ContextMenu.Root key={note.id}><ContextMenu.Trigger asChild><button
      type="button"
      className={`tree-note ${props.activeNoteId === note.id ? 'selected' : ''} ${(normalizedQuery||favorites)&&dragged&&note.id!==dragged.id&&dropTarget===note.folderId?'drag-destination':''}`}
      style={{ paddingLeft: 14 + depth * 16 }}
      draggable
      onDragStart={event => startDrag(event,{kind:'note',id:note.id})}
      onDragEnd={endDrag}
      onDragOver={event=>dragOver(event,note.folderId)}
      onDragLeave={event=>dragLeave(event,note.folderId)}
      onDrop={event=>dropItem(event,note.folderId)}
      onClick={() => props.onSelectNote(note.id)}
      title={note.title}
      aria-current={props.activeNoteId === note.id ? 'page' : undefined}
    >
      <NoteIcon note={note} size={15}/>
      <span className="note-name">{note.title}</span>
      {note.starred && <Star size={12} className="note-star" aria-label="Favorite" />}
    </button></ContextMenu.Trigger><ContextMenu.Portal><ContextMenu.Content className="navigation-context-menu" aria-label={`${note.title} actions`}>
      {['Open','Edit details','Rename',note.starred?'Remove favorite':'Add favorite','Duplicate'].map(label=><ContextMenu.Item key={label} onSelect={()=>props.onNoteAction(note.id,label)}>{label}</ContextMenu.Item>)}
      {moveMenu('note',note.id,note.folderId)}
      <ContextMenu.Separator/>
      {note.kind!=='notebook'&&<ContextMenu.Item onSelect={()=>props.onNoteAction(note.id,'Export Markdown')}>Export Markdown</ContextMenu.Item>}
      <ContextMenu.Item onSelect={()=>props.onNoteAction(note.id,'Export note')}>{note.kind==='notebook'?'Export notebook':'Export note'}</ContextMenu.Item>
      <ContextMenu.Separator/><ContextMenu.Item className="danger-text" onSelect={()=>props.onNoteAction(note.id,'Delete')}>{note.kind==='notebook'?'Delete notebook':'Delete note'}</ContextMenu.Item>
    </ContextMenu.Content></ContextMenu.Portal></ContextMenu.Root>
  }
  function moveMenu(kind:'note'|'folder',id:string,current:string|null){
    const allowed=vault.folders.filter(f=>{
      if(kind==='note')return true;
      let parent:string|null=f.id;
      while(parent){if(parent===id)return false;parent=vault.folders.find(x=>x.id===parent)?.parentId??null;}
      return true;
    });
    const move=(destination:string|null)=>kind==='note'?props.onNoteAction(id,'Move',destination):props.onFolderAction(id,'Move',destination);
    return <ContextMenu.Sub><ContextMenu.SubTrigger>Move to <ChevronRight size={12}/></ContextMenu.SubTrigger><ContextMenu.Portal><ContextMenu.SubContent className="navigation-context-menu" aria-label="Move destination"><ContextMenu.Item disabled={current===null} onSelect={()=>move(null)}>Workspace root</ContextMenu.Item>{allowed.map(f=><ContextMenu.Item key={f.id} disabled={current===f.id} onSelect={()=>move(f.id)}>{f.name}</ContextMenu.Item>)}</ContextMenu.SubContent></ContextMenu.Portal></ContextMenu.Sub>;
  }

  function folders(parentId: string | null, depth = 0): ReactNode {
    return vault.folders.filter(folder => folder.parentId === parentId).map(folder => {
      const open = !collapsed.includes(folder.id)
      return <div key={folder.id} className={`folder-group ${dropTarget===folder.id?'drag-destination':''}`}
        data-folder-id={folder.id}
        onDragOver={event=>dragOver(event,folder.id)}
        onDragLeave={event=>dragLeave(event,folder.id)}
        onDrop={event=>dropItem(event,folder.id)}>
        <ContextMenu.Root><ContextMenu.Trigger asChild><div
          className={`tree-folder ${selectedFolder === folder.id ? 'selected' : ''}`}
          style={{ paddingLeft: 8 + depth * 16 }}
          draggable
          onDragStart={event=>startDrag(event,{kind:'folder',id:folder.id})}
          onDragEnd={endDrag}
        >
          <button type="button" className="folder-toggle" aria-label={`${open ? 'Collapse' : 'Expand'} ${folder.name}`} aria-expanded={open}
            onClick={() => setCollapsed(previous => open ? [...previous, folder.id] : previous.filter(id => id !== folder.id))}>
            {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          </button>
          <button type="button" className="folder-name" draggable
            onDragStart={event=>startDrag(event,{kind:'folder',id:folder.id})} onDragEnd={endDrag}
            onClick={() => props.onSelectFolder(folder.id)} title={folder.name}>
            <Folder size={15} aria-hidden="true" /><span>{folder.name}</span>
          </button>
          <button type="button" className="folder-actions" onClick={() => props.onFolderMenu(folder.id)} aria-label={`Options for ${folder.name}`}>
            <MoreHorizontal size={15} />
          </button>
        </div></ContextMenu.Trigger><ContextMenu.Portal><ContextMenu.Content className="navigation-context-menu" aria-label={`${folder.name} actions`}>
          {['Open folder','New note','New notebook','New subfolder','Rename'].map(label=><ContextMenu.Item key={label} onSelect={()=>props.onFolderAction(folder.id,label)}>{label}</ContextMenu.Item>)}
          {moveMenu('folder',folder.id,folder.parentId)}
          <ContextMenu.Separator/><ContextMenu.Item className="danger-text" onSelect={()=>props.onFolderAction(folder.id,'Delete')}>Delete folder</ContextMenu.Item>
        </ContextMenu.Content></ContextMenu.Portal></ContextMenu.Root>
        {open && <div className="folder-children">
          {folders(folder.id, depth + 1)}
          {vault.notes.filter(note => note.folderId === folder.id).map(note => noteRow(note, depth + 1))}
        </div>}
      </div>
    })
  }

  return <aside className="sidebar" aria-label="Notes navigation">
    <div className="brand">
      <div className="brand-mark"><NotebookPen size={23} aria-hidden="true" /></div>
      <div><strong>OrbitNotes</strong><small>YOUR PERSONAL WORKSPACE</small></div>
    </div>
    <label className="sidebar-search">
      <Search size={16} aria-hidden="true" />
      <input aria-label="Search notes" placeholder="Search your notes..." value={query} onChange={event => setQuery(event.target.value)} />
      {query && <button type="button" aria-label="Clear search" onClick={() => setQuery('')}>×</button>}
    </label>
    <div className="sidebar-create">
      <button type="button" className="new-note" aria-label="New note" onClick={props.onNewNote}><Plus size={17} />New note<span>⌘N</span></button>
      <button type="button" className="new-folder" onClick={props.onNewFolder} aria-label="Create folder" title="Create folder"><FolderPlus size={18} /></button>
      <button type="button" className="new-notebook" onClick={props.onNewNotebook}><NotebookPen size={17}/>New notebook</button>
    </div>
    <nav className="sidebar-nav" aria-label="Note views">
      <button type="button" className={`${!favorites?'active':''} ${dropTarget===null?'drag-destination':''}`}
        aria-label={dragged?'Move to workspace root':undefined} title={dragged?'Move outside folders':'Everything'} aria-pressed={!favorites}
        onDragOver={event=>dragOver(event,null)} onDragLeave={event=>dragLeave(event,null)} onDrop={event=>dropItem(event,null)}
        onClick={() => { setFavorites(false); props.onSelectFolder(null) }}><Files size={16} />{dragged?'Move out':'Everything'}<span>{vault.notes.length}</span></button>
      <button type="button" className={favorites ? 'active' : ''} aria-pressed={favorites} onClick={() => setFavorites(true)}><Star size={16} />Favorites<span>{vault.notes.filter(note => note.starred).length}</span></button>
    </nav>
    <div className="sidebar-section-label"><span>{normalizedQuery ? 'SEARCH RESULTS' : favorites ? 'FAVORITES' : 'YOUR NOTES'}</span><span>{normalizedQuery || favorites ? results.length : vault.folders.length}</span></div>
    <div className={`sidebar-tree ${dragged?'is-dragging':''}`}
      onDragOver={event=>dragOver(event,null)} onDragLeave={event=>dragLeave(event,null)} onDrop={event=>dropItem(event,null)}>
      {normalizedQuery || favorites ? <>
        {results.map(note => noteRow(note))}
        {results.length === 0 && <p className="sidebar-empty">{normalizedQuery ? 'No matching notes.' : 'Star a note to find it here.'}</p>}
      </> : <>
        {folders(null)}
        {vault.notes.filter(note => note.folderId === null).map(note => noteRow(note))}
        {vault.notes.length === 0 && vault.folders.length === 0 && <p className="sidebar-empty">A little space for your next big idea.</p>}
      </>}
    </div>
    <div className="workspace-footer">
      <button type="button" className="shortcut-help" onClick={props.onHelp}><Keyboard size={15} />Keyboard shortcuts<span>?</span></button>
      <div className="workspace-card"><div className="workspace-avatar">J</div><div><strong>Joe’s workspace</strong><small>{vault.notes.length} {vault.notes.length === 1 ? 'note' : 'notes'} · Saved locally</small></div><button type="button" aria-label="Workspace settings" onClick={props.onSettings}><Settings size={17} /></button></div>
    </div>
  </aside>
}

export default Sidebar
