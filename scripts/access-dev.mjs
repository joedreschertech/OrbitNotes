import {loadEnv} from 'vite';
import {createRequire} from 'node:module';

/** Mirror the hosted endpoint locally; private settings never enter Vite's client env. */
export function accessDev(){
 return {name:'joenotes-private-access',configureServer(server){
  const require=createRequire(`${server.config.root}/package.json`);
  const access=require(`${server.config.root}/server/site-access.cjs`);
  const environment={...loadEnv(server.config.mode,server.config.root,''),...process.env};
  const handle=access.createAccessHandler({environment});
  server.middlewares.use('/api/access',async(req,res)=>{
   const chunks=[];let bytes=0;
   for await(const chunk of req){bytes+=chunk.length;if(bytes>2048){res.statusCode=413;res.end();return;}chunks.push(chunk);}
   req.body=Buffer.concat(chunks).toString('utf8');
   res.status=code=>{res.statusCode=code;return res;};
   res.json=value=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value));};
   await handle(req,res);
  });
 }};
}
