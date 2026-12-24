import {test,expect} from '@playwright/test';

const src='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
for(const layout of ['square','topBottom','behind','front']){
  test(`image ${layout} layout has real text geometry and survives reload`,async({page})=>{
    await page.addInitScript(({src,layout})=>{
      if(sessionStorage.getItem('image-layout-seeded'))return;
      sessionStorage.setItem('image-layout-seeded','1');
      localStorage.setItem('joenotes.vault.v1',JSON.stringify({version:1,folders:[],activeNoteId:'layout',notes:[{id:'layout',title:'Image layouts',folderId:null,createdAt:1,updatedAt:1,content:{type:'doc',content:[{type:'image',attrs:{src,width:160,layout,offsetX:0,offsetY:0}},{type:'paragraph',content:[{type:'text',text:'Economics diagrams help explain how prices and output change. '.repeat(18)}]}]}}]}));
    },{src,layout});
    await page.goto('/');
    await expect(page.locator('.image-node')).toHaveAttribute('data-layout',layout);
    const geometry=await page.locator('.note-editor').evaluate(el=>{
      const image=el.querySelector('img')!.getBoundingClientRect();
      const text=el.querySelector('p')!;const range=document.createRange();range.setStart(text.firstChild!,0);range.setEnd(text.firstChild!,1);
      const start=range.getBoundingClientRect();
      return {image:{x:image.x,y:image.y,right:image.right,bottom:image.bottom},start:{x:start.x,y:start.y},outerHeight:el.querySelector('.node-image')!.getBoundingClientRect().height};
    });
    if(layout==='square'){
      expect(geometry.start.x).toBeGreaterThanOrEqual(geometry.image.right);
      expect(geometry.start.y).toBeLessThan(geometry.image.bottom);
    }else if(layout==='topBottom')expect(geometry.start.y).toBeGreaterThanOrEqual(geometry.image.bottom);
    else{
      expect(geometry.outerHeight).toBe(0);
      expect(geometry.start.y).toBeLessThan(geometry.image.bottom);
      const topImage=await page.locator('.note-image').evaluate(image=>{
        const rect=image.getBoundingClientRect();
        return document.elementFromPoint(rect.left+30,rect.top+30)?.closest('.image-frame')!==null;
      });
      expect(topImage).toBe(layout==='front');
      const handle=page.getByLabel('Drag to move image');
      await expect(handle).toBeVisible();
      const handleOnTop=await handle.evaluate(el=>{
        const rect=el.getBoundingClientRect();return el.contains(document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2));
      });
      expect(handleOnTop).toBe(true);
    }
    await page.reload();
    await expect(page.locator('.image-node')).toHaveAttribute('data-layout',layout);
  });
}

for(const container of ['list','table','blockquote']){
  for(const layout of ['square','behind','front']){
    test(`nested ${container} image supports ${layout} layout`,async({page})=>{
      await page.addInitScript(({src,container,layout})=>{
        const paragraph={type:'paragraph',content:[{type:'text',text:'Nested image text should wrap and remain editable. '.repeat(20)}]};
        const content=[{type:'paragraph',content:[{type:'text',text:'Before image'}]},{type:'image',attrs:{src,width:120,layout}},paragraph];
        const block=container==='list'?{type:'bulletList',content:[{type:'listItem',content}]}:container==='blockquote'?{type:'blockquote',content}:{type:'table',content:[{type:'tableRow',content:[{type:'tableCell',content}]}]};
        localStorage.setItem('joenotes.vault.v1',JSON.stringify({version:1,folders:[],activeNoteId:'nested',notes:[{id:'nested',title:'Nested images',folderId:null,createdAt:1,updatedAt:1,content:{type:'doc',content:[block]}}]}));
      },{src,container,layout});
      await page.goto('/');
      await expect(page.locator('.image-node')).toHaveAttribute('data-layout',layout);
      const geometry=await page.locator('.note-image').evaluate(image=>{
        const outer=image.closest('.node-image')!;const text=outer.nextElementSibling!;
        const rect=image.getBoundingClientRect();const range=document.createRange();range.setStart(text.firstChild!,0);range.setEnd(text.firstChild!,1);
        const first=range.getBoundingClientRect();
        const anchor=outer.getBoundingClientRect();
        return {imageRight:rect.right,imageBottom:rect.bottom,imageTop:rect.top,textX:first.x,textY:first.y,anchorTop:anchor.top,anchorHeight:anchor.height};
      });
      expect(geometry.textY).toBeLessThan(geometry.imageBottom);
      if(layout==='square')expect(geometry.textX).toBeGreaterThanOrEqual(geometry.imageRight);
      else{expect(geometry.anchorHeight).toBe(0);expect(geometry.imageTop).toBeCloseTo(geometry.anchorTop,0);}
    });
  }
}
