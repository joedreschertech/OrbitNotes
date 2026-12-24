'use strict';
const {execFile}=require('node:child_process');
const ERROR='Photos could not open. Please try again, or choose an image file.';
const validImage=image=>image&&typeof image==='object'&&typeof image.src==='string'&&image.src.length<=2_800_000&&/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(image.src)&&typeof image.alt==='string'&&image.alt.length<=500;
function createPhotosPicker({executable,platform=process.platform,run,availableBytes=()=>Infinity}={}){
  let pending=null;
  let child=null;
  const execute=run||((file,args,options)=>new Promise((resolve,reject)=>{
    child=execFile(file,args,options,(error,stdout)=>{child=null;if(error)reject(error);else resolve({stdout});});
  }));
  async function launch(){
    if(platform!=='darwin'||!executable)return{ok:false,error:'The Photos library is available in the Mac app. Choose files to import images here.'};
    try{
      const {stdout}=await execute(executable,[],{maxBuffer:15_000_000,encoding:'utf8'});
      const result=JSON.parse(stdout);
      if(result?.ok===false&&typeof result.error==='string'&&result.error.length<=500)return{ok:false,error:result.error};
      if(result?.ok!==true||!Array.isArray(result.images)||result.images.length>5||!result.images.every(validImage))throw Error('Invalid Photos response');
      if(result.images.length&&Buffer.byteLength(JSON.stringify(result.images),'utf8')+4096>availableBytes())return{ok:false,error:'Those photos would make your notes too large to save. Choose fewer photos or smaller image files.'};
      return{ok:true,images:result.images.map(({src,alt})=>({src,alt})),...(result.canceled===true?{canceled:true}:{})};
    }catch{return{ok:false,error:ERROR};}
  }
  return{
    pick(){if(!pending)pending=launch().finally(()=>{pending=null;});return pending;},
    close(){child?.kill();child=null;},
  };
}
module.exports={createPhotosPicker};
