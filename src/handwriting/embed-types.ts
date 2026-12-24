import type {Notebook} from './types';

/** Same-origin host contract. The owning OrbitNotes record is the only notebook store. */
export interface NotebookHost {
 load():Notebook;
 save(book:Notebook):void;
 theme:'dark'|'light';
 title?:string;
 onReady?():void;
 onContext?(value:{pageId:string;selectedStrokeIds:string[]}):void;
}
declare global {
 interface Window {
  __joeNotebookHosts?:Record<string,NotebookHost>;
  __joeNotebookHost?:NotebookHost;
 }
}

export function resolveNotebookHost(parentWindow:Pick<Window,'__joeNotebookHosts'>,token:string):NotebookHost {
 const hosts=parentWindow.__joeNotebookHosts;
 if(!token||token.length>200||!hosts||!Object.prototype.hasOwnProperty.call(hosts,token))throw new Error('Open this notebook from OrbitNotes.');
 const host=hosts[token];
 if(!host||typeof host.load!=='function'||typeof host.save!=='function')throw new Error('The notebook connection is unavailable. Reopen it from OrbitNotes.');
 return host;
}
export function notebookHost():NotebookHost {
 const host=window.__joeNotebookHost;
 if(!host)throw new Error('Open this notebook from OrbitNotes.');
 return host;
}
