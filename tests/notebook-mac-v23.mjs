import {_electron,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
const directory=await fs.mkdtemp(path.join(os.tmpdir(),'joenotes-mac-v23-'));
const executable=process.env.JOENOTES_TEST_EXECUTABLE||path.join(os.homedir(),'.cache/joenotes-build/OrbitNotes.app/Contents/MacOS/OrbitNotes');
const read=async()=>JSON.parse(await fs.readFile(path.join(directory,'vault.json'),'utf8'));
const book=async()=>(await read()).notes.find(note=>note.title==='Mac update verification').notebook;
let app;
const errors=[];
const checks=[];
function worksheetPDF(){
 const contents=['1 0 0 rg 20 20 160 260 re f 0 0 0 rg BT /F1 14 Tf 25 240 Td (Worksheet ABC 123) Tj ET','0 0 1 rg 20 20 160 260 re f 0 0 0 rg BT /F1 14 Tf 25 240 Td (Second page XYZ) Tj ET'];
 const bodies=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 2 /Kids [3 0 R 5 0 R] >>',...contents.flatMap((content,index)=>[`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 300] /Resources << /Font << /F1 7 0 R >> >> /Contents ${4+index*2} 0 R >>`,`<< /Length ${content.length} >>\nstream\n${content}\nendstream`]),'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
 let raw='%PDF-1.4\n',offsets=[0];for(const [index,body]of bodies.entries()){offsets.push(raw.length);raw+=`${index+1} 0 obj\n${body}\nendobj\n`;}
 const xref=raw.length;raw+=`xref\n0 ${bodies.length+1}\n0000000000 65535 f \n${offsets.slice(1).map(offset=>`${String(offset).padStart(10,'0')} 00000 n \n`).join('')}trailer\n<< /Size ${bodies.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;return Buffer.from(raw);
}
async function launch(){
 app=await _electron.launch({executablePath:executable,env:{...process.env,JOENOTES_TEST_DATA_DIR:directory}});
 const page=await app.firstWindow();page.on('pageerror',error=>errors.push(error.message));
 await expect(page.getByRole('button',{name:'New notebook',exact:true})).toBeVisible();return page;
}
async function insert(page,frame,mode,file){
 await frame.getByRole('button',{name:'Insert',exact:true}).click();
 const chooser=page.waitForEvent('filechooser');await frame.getByRole('button',{name:mode,exact:true}).click();await(await chooser).setFiles(file);
}
try{
 let page=await launch();await page.evaluate(()=>localStorage.setItem('joenotes.handwriting.settings.v1',JSON.stringify({tool:'pen',scribbleErase:false,circleLasso:false,holdToShape:false,stabilization:0})));await page.reload();
 await page.getByRole('button',{name:'New notebook',exact:true}).click();await page.locator('#new-name').fill('Mac update verification');await page.getByRole('button',{name:'Create notebook',exact:true}).click();
 let frame=page.frameLocator('.notebook-frame'),canvas=frame.getByTestId('ink-canvas').first();await expect(canvas).toBeVisible();
 await canvas.evaluate(element=>{
  const target=element,rect=target.getBoundingClientRect();target.setPointerCapture=()=>{};target.hasPointerCapture=()=>false;
  for(let i=0;i<120;i++)for(const [type,dx,dy]of [['pointerdown',0,0],['pointermove',8,12],['pointerup',16,0]]){
   const x=150+i%15*35+dx,y=220+Math.floor(i/15)*40+dy;target.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:81,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:rect.left+x*rect.width/816,clientY:rect.top+y*rect.height/1344}));
  }
 });
 await expect.poll(async()=>(await book()).pages[0].strokes.length).toBe(120);checks.push('120 rapid strokes saved through native validation');
 await canvas.evaluate(element=>element.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,key:'a',metaKey:true})));
 await expect(frame.getByLabel('Selected ink actions')).toContainText('120 selected');
 await frame.getByRole('button',{name:'Selection color',exact:true}).click();await frame.getByRole('button',{name:'Selection color #bf4d50',exact:true}).click();
 await frame.getByRole('button',{name:'Selection color sliders',exact:true}).click();
 await frame.getByLabel('Custom selection color',{exact:true}).fill('#12ab89');
 await frame.getByRole('button',{name:'Add color to palette',exact:true}).click();
 await frame.getByRole('button',{name:'Close color sliders',exact:true}).click();
 await expect(frame.getByRole('button',{name:'Selection color #12ab89',exact:true})).toBeVisible();
 await frame.getByRole('button',{name:'Selection color #bf4d50',exact:true}).click();
 await frame.getByRole('button',{name:'Selection color',exact:true}).click();
 await expect.poll(async()=>(await book()).pages[0].strokes.every(s=>s.color==='#bf4d50')).toBe(true);checks.push('selection palette changes saved native ink');
 const ratio=strokes=>{const points=strokes.flatMap(stroke=>stroke.points),xs=points.map(point=>point.x),ys=points.map(point=>point.y);return(Math.max(...xs)-Math.min(...xs))/(Math.max(...ys)-Math.min(...ys));};
 const inkRatio=ratio((await book()).pages[0].strokes);
 const resizeInk=async(dx,dy,shift)=>{const points=(await book()).pages[0].strokes.flatMap(s=>s.points),x=Math.min(...points.map(p=>p.x))-9,y=Math.min(...points.map(p=>p.y))-9;await canvas.evaluate((element,{x,y,dx,dy,shift})=>{const r=element.getBoundingClientRect();for(const type of ['pointerdown','pointermove','pointerup'])element.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:81,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:r.left+(x+(type==='pointerdown'?0:dx))*r.width/816,clientY:r.top+(y+(type==='pointerdown'?0:dy))*r.height/1344,shiftKey:shift}));},{x,y,dx,dy,shift});};
 await resizeInk(-65,-5,false);await expect.poll(async()=>ratio((await book()).pages[0].strokes)).toBeGreaterThan(inkRatio+.1);
 await resizeInk(-30,-5,true);await expect.poll(async()=>ratio((await book()).pages[0].strokes)).toBeCloseTo(inkRatio,5);checks.push('Shift restores ORIGINAL selected ink proportions after a free stretch');
 const initialWidth=await canvas.evaluate(el=>el.getBoundingClientRect().width);await frame.getByRole('button',{name:'Zoom in',exact:true}).click();await expect.poll(()=>canvas.evaluate(el=>el.getBoundingClientRect().width)).toBeGreaterThan(initialWidth+40);checks.push('toolbar zoom works in packaged app');
 await insert(page,frame,'Add to this page',{name:'diagram.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120"><rect width="200" height="120" fill="blue"/></svg>')});
 await expect.poll(async()=>(await book()).pages[0].images?.length).toBe(1);await expect(frame.getByRole('button',{name:'Resize image se',exact:true})).toBeVisible();checks.push('image insertion saved in native vault');
 const imageBefore=(await book()).pages[0].images[0];
 await frame.getByRole('button',{name:'Resize image se',exact:true}).evaluate(element=>{const r=element.getBoundingClientRect();for(const[type,dx,dy]of[['pointerdown',0,0],['pointermove',100,5],['pointerup',100,5]])element.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:882,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,clientX:r.left+r.width/2+dx,clientY:r.top+r.height/2+dy}));});
 await expect.poll(async()=>{const i=(await book()).pages[0].images[0];return i.width/i.height;}).toBeGreaterThan(imageBefore.width/imageBefore.height+.2);

 await frame.getByRole('button',{name:'Resize image se',exact:true}).evaluate(element=>{const r=element.getBoundingClientRect();for(const[type,dx,dy]of[['pointerdown',0,0],['pointermove',70,15],['pointerup',70,15]])element.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:882,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:r.left+r.width/2+dx,clientY:r.top+r.height/2+dy,shiftKey:true}));});
 await expect.poll(async()=>{const image=(await book()).pages[0].images[0];return image.width/image.height;}).toBeCloseTo(imageBefore.width/imageBefore.height,5);
 const resized=(await book()).pages[0].images[0];expect(resized.width/resized.height).toBeCloseTo(imageBefore.width/imageBefore.height,5);checks.push('Shift image resizing restores ORIGINAL aspect ratio after distortion');
 await insert(page,frame,'Create new pages',{name:'worksheet.pdf',mimeType:'application/pdf',buffer:worksheetPDF()});
 await expect(frame.getByRole('status').filter({hasText:'worksheet page'})).toBeAttached({timeout:20000});await expect.poll(async()=>(await book()).pages.length).toBe(3);
 const latest=await book(),worksheet=frame.locator(`[data-page-id="${latest.pages[1].id}"]`);
 await expect.poll(()=>worksheet.getByTestId('ink-base').evaluate(el=>{const data=el.getContext('2d').getImageData(0,0,el.width,el.height).data;let red=0,black=0;for(let i=0;i<data.length;i+=4){if(data[i]>180&&data[i+1]<60&&data[i+2]<60)red++;if(data[i]<70&&data[i+1]<70&&data[i+2]<70&&data[i+3]>100)black++;}return red>1000&&black>20;})).toBe(true);checks.push('two-page PDF and bundled-font text render under desktop CSP');
 const before=await book();await app.close();app=null;page=await launch();frame=page.frameLocator('.notebook-frame');await expect(frame.getByTestId('ink-canvas').first()).toBeVisible();expect(await book()).toEqual(before);checks.push('ink, colors, transforms, images and PDFs survive native relaunch');
 const penButton=frame.getByRole('button',{name:'Pen (P)',exact:true});
 if(await penButton.getAttribute('aria-pressed')!=='true'||await penButton.getAttribute('aria-expanded')!=='true')await penButton.click();
 await expect(frame.getByRole('button',{name:'Ink color #12ab89',exact:true})).toBeVisible();checks.push('saved custom palette color survives native relaunch');
 await page.getByRole('button',{name:'Workspace settings',exact:true}).click();await expect(page.getByRole('region',{name:'Supabase sync'})).toBeVisible();await page.getByRole('button',{name:'Close dialog',exact:true}).click();checks.push('Supabase settings retained');
 const report={passed:true,version:await app.evaluate(({app})=>app.getVersion()),checks,rendererErrors:errors,testDirectory:directory};
 expect(errors).toEqual([]);await fs.mkdir('verification',{recursive:true});await page.screenshot({path:'verification/native-mac-1.23.png'});await fs.writeFile('verification/native-mac-1.23.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}catch(error){console.error(JSON.stringify({passed:false,checks,rendererErrors:errors,error:String(error),testDirectory:directory}));throw error;}
finally{if(app)await app.close();}
