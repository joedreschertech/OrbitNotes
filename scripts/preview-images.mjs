import {chromium} from '@playwright/test';
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  await page.addInitScript(()=>{
    const canvas=document.createElement('canvas');canvas.width=800;canvas.height=450;
    const c=canvas.getContext('2d');c.fillStyle='#eeeaf5';c.fillRect(0,0,800,450);
    c.strokeStyle='#b4a8c7';c.lineWidth=2;c.beginPath();c.moveTo(85,60);c.lineTo(85,365);c.lineTo(730,365);c.stroke();
    c.font='24px system-ui';c.fillStyle='#665779';c.fillText('Price',38,40);c.fillText('Quantity',615,410);
    c.strokeStyle='#8b5db3';c.lineWidth=6;c.beginPath();c.moveTo(140,90);c.lineTo(650,330);c.stroke();
    c.strokeStyle='#467c89';c.beginPath();c.moveTo(140,330);c.lineTo(650,90);c.stroke();
    c.fillStyle='#665779';c.font='22px system-ui';c.fillText('Demand',620,355);c.fillText('Supply',660,90);
    const src=canvas.toDataURL('image/png');localStorage.setItem('joenotes.vault.v1',JSON.stringify({version:1,folders:[],activeNoteId:'preview',notes:[{id:'preview',title:'Market equilibrium',folderId:null,createdAt:1,updatedAt:1,content:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'An imported diagram becomes part of the note. Drag it to move, or use the corner handle to resize.'}]},{type:'image',attrs:{src,alt:'Supply and demand diagram',width:580,align:'center'}},{type:'paragraph',content:[{type:'text',text:'Equilibrium is where supply meets demand.'}]}]}}]}));
  });
  await page.goto('http://127.0.0.1:5173');await page.locator('.note-image').click();
  await page.getByRole('toolbar',{name:'Image tools'}).waitFor();
  await page.screenshot({path:'../work/images-editor.png'});
  console.log('Saved work/images-editor.png');
}finally{await browser.close();}
