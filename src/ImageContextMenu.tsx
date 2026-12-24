import {useRef,type ReactNode} from 'react';
import * as ContextMenu from '@radix-ui/react-context-menu';

const layouts=[['inline','In Line with Text'],['square','Square'],['topBottom','Top and Bottom'],['behind','Behind Text'],['front','In Front of Text']] as const;
type Props={children:ReactNode;layout:string;align:string;select:()=>void;update:(attrs:Record<string,unknown>)=>void;resize:()=>void;remove:()=>void};

export function ImageContextMenu({children,layout,align,select,update,resize,remove}:Props){
  const returnFocus=useRef<HTMLElement|null>(null);
  const sizing=useRef(false);
  return <ContextMenu.Root>
    <ContextMenu.Trigger asChild onContextMenu={event=>{event.stopPropagation();const active=document.activeElement;returnFocus.current=active instanceof HTMLElement&&event.currentTarget.contains(active)?active:null;sizing.current=false;select();}} onKeyDown={event=>{
      if(event.key!=='ContextMenu'&&!(event.shiftKey&&event.key==='F10'))return;
      event.preventDefault();event.stopPropagation();const box=event.currentTarget.getBoundingClientRect();
      event.currentTarget.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:box.left+20,clientY:box.top+20}));
    }}>{children}</ContextMenu.Trigger>
    <ContextMenu.Portal><ContextMenu.Content className="format-menu" aria-label="Image actions" onCloseAutoFocus={event=>{event.preventDefault();if(!sizing.current&&returnFocus.current?.isConnected)returnFocus.current.focus({preventScroll:true});}} onContextMenu={event=>event.stopPropagation()}>
      <ContextMenu.Label className="format-menu-label">Image</ContextMenu.Label>
      <ContextMenu.Sub><ContextMenu.SubTrigger className="format-menu-item">Wrap Text <span aria-hidden="true">›</span></ContextMenu.SubTrigger>
        <ContextMenu.Portal><ContextMenu.SubContent className="format-menu" aria-label="Image wrapping">
          <ContextMenu.RadioGroup value={layout} onValueChange={value=>update({layout:value})}>
            {layouts.map(([value,label])=><ContextMenu.RadioItem className="format-menu-item" key={value} value={value}>{label}<span aria-hidden="true">{layout===value?'✓':''}</span></ContextMenu.RadioItem>)}
          </ContextMenu.RadioGroup>
        </ContextMenu.SubContent></ContextMenu.Portal>
      </ContextMenu.Sub>
      <ContextMenu.Sub><ContextMenu.SubTrigger className="format-menu-item">Align Image <span aria-hidden="true">›</span></ContextMenu.SubTrigger>
        <ContextMenu.Portal><ContextMenu.SubContent className="format-menu" aria-label="Image alignment"><ContextMenu.RadioGroup value={align} onValueChange={value=>update({align:value})}>
          {['left','center','right'].map(value=><ContextMenu.RadioItem className="format-menu-item" key={value} value={value}>{value[0].toUpperCase()+value.slice(1)}<span aria-hidden="true">{align===value?'✓':''}</span></ContextMenu.RadioItem>)}
        </ContextMenu.RadioGroup></ContextMenu.SubContent></ContextMenu.Portal>
      </ContextMenu.Sub>
      <ContextMenu.Separator className="format-menu-separator"/>
      <ContextMenu.Item className="format-menu-item" onSelect={()=>{sizing.current=true;resize();}}>Size…</ContextMenu.Item>
      <ContextMenu.Item className="format-menu-item" onSelect={()=>update({width:null})}>Reset Size</ContextMenu.Item>
      <ContextMenu.Item className="format-menu-item" onSelect={()=>update({offsetX:0,offsetY:0})}>Reset Position</ContextMenu.Item>
      <ContextMenu.Separator className="format-menu-separator"/>
      <ContextMenu.Item className="format-menu-item" onSelect={remove}>Delete Image</ContextMenu.Item>
    </ContextMenu.Content></ContextMenu.Portal>
  </ContextMenu.Root>;
}
