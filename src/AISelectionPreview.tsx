import type {AISelection} from './ai-types';
import {extractText} from './vault';
const span=(value:unknown)=>typeof value==='number'&&Number.isInteger(value)?Math.max(1,Math.min(1000,value)):1;
export function AISelectionPreview({selection}:{selection:AISelection}){
 const table=selection.kind==='table'?selection.content?.find(node=>node.type==='table'):undefined;
 if(!table)return <p>{selection.text.slice(0,220)}{selection.text.length>220?'…':''}</p>;
 const rows=table.content||[];
 return <div className="ai-selected-table">
  <span>{rows.length} rows · Table structure included</span>
  <div className="ai-selected-table-scroll"><table aria-label="Selected table preview"><tbody>
   {rows.slice(0,5).map((row,index)=><tr key={index}>{row.content?.slice(0,6).map((cell,column)=>{
    const Cell=cell.type==='tableHeader'?'th':'td';
    return <Cell key={column} colSpan={span(cell.attrs?.colspan)} rowSpan={Math.min(span(cell.attrs?.rowspan),5-index)}>{extractText(cell)||'\u00a0'}</Cell>;
   })}</tr>)}
  </tbody></table></div>
  {(rows.length>5||rows.some(row=>(row.content?.length||0)>6))&&<span>Preview shortened; AI receives the full selected table.</span>}
 </div>;
}
