'use strict';
const record=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const name=value=>typeof value==='string'&&!!value.trim()&&value.length<=200&&!/[\u0000-\u001f\u007f]/.test(value);
const invalid=()=>new Error('This embedded workbook could not be read. Its original data has been preserved.');
function validateEmbeddedSheets(value){
 if(!Array.isArray(value)||value.length>100)throw invalid();
 const ids=new Set();
 for(const item of value){
  if(!record(item)||!name(item.id)||ids.has(item.id)||!name(item.title)||item.format!=='ods'||typeof item.data!=='string'||item.data.length>64*1024*1024||!Number.isFinite(item.updatedAt))throw invalid();
  if(item.data&&(item.data.length%4!==0||!/^UEs[A-Za-z0-9+/]*={0,2}$/.test(item.data)))throw invalid();
  ids.add(item.id);
  if(item.previews!==undefined){
   if(!Array.isArray(item.previews)||item.previews.length>50)throw invalid();
   for(const preview of item.previews){
    if(!record(preview)||!name(preview.name)||typeof preview.image!=='string'||preview.image.length>8*1024*1024||!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(preview.image))throw invalid();
   }
  }
 }
 return value;
}
module.exports={validateEmbeddedSheets};
