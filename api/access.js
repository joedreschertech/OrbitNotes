import access from '../server/site-access.cjs';
const handle=access.createAccessHandler();
export default function siteAccess(req,res){return handle(req,res);}
