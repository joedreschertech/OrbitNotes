import type {Page} from './types';
export type PageSession={page:Page;received:Page;pending:Page[];revision:number;historyRevision:number};
export function beginPageSession(page:Page,historyRevision=0):PageSession{return {page,received:page,pending:[],revision:0,historyRevision};}
/** Publish locally before React renders so another pointer stream cannot use an old page. */
export function commitSessionPage(session:PageSession,page:Page):PageSession{
 return {...session,page,pending:[...session.pending,page]};
}
/** Local acknowledgements never roll newer ink back; undo/import starts a fresh revision. */
export function receiveSessionPage(session:PageSession,page:Page,historyRevision=session.historyRevision):PageSession{
 if(historyRevision!==session.historyRevision)return {page,received:page,pending:[],revision:session.revision+1,historyRevision};
 if(page===session.received)return session;
 const index=session.pending.indexOf(page);
 if(index>=0)return {...session,received:page,pending:session.pending.slice(index+1)};
 const metadataOnly=page.id===session.page.id&&page.strokes===session.page.strokes&&page.texts===session.page.texts;
 return {page,received:page,pending:[],revision:session.revision+(metadataOnly?0:1),historyRevision};
}
