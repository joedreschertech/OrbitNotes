import type {HandwritingScope} from './handwriting-ai';
import './handwriting-attachments.css';
export function HandwritingAttachments({pageNumber,pageCount,selectedCount,scope,onScope,pages,onPages}:{pageNumber:number;pageCount:number;selectedCount:number;scope:HandwritingScope;onScope:(scope:HandwritingScope)=>void;pages:string;onPages:(value:string)=>void}){
 return <section className="handwriting-attachments" aria-label="Handwriting attached to AI"><strong>Read handwriting</strong><div>
  {!!selectedCount&&<button type="button" className="secondary-button" aria-pressed={scope==='selection'} onClick={()=>onScope('selection')}>Selected ink · {selectedCount} strokes</button>}
  <button type="button" className="secondary-button" aria-pressed={scope==='current'} onClick={()=>onScope('current')}>Page {pageNumber}</button>
  <button type="button" className="secondary-button" aria-pressed={scope==='pages'} onClick={()=>onScope('pages')}>Choose pages</button>
 </div>{scope==='pages'&&<label>Notebook pages<input aria-label="Notebook pages" placeholder="1, 3-5" value={pages} maxLength={100} onChange={event=>onPages(event.target.value)}/></label>}
 <p>{scope==='selection'?`Your selected handwriting on page ${pageNumber} will be attached.`:scope==='pages'?`Choose from ${pageCount} pages. Up to 8 pages per message.`:`Page ${pageNumber} will be attached.`} You can also ask for a page number or range in your message.</p></section>;
}
