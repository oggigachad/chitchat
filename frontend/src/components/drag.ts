import type {PointerEvent} from 'react';
export function drag(e:PointerEvent<HTMLElement>){
  if(e.button!==0 || (e.target as HTMLElement).closest('button,input,textarea,a,video,[contenteditable],.overflow-y-auto'))return;
  const el=e.currentTarget, box=el.getBoundingClientRect();
  const dx=e.clientX-box.left,dy=e.clientY-box.top;
  el.setPointerCapture(e.pointerId);
  el.onpointermove=ev=>{
    el.style.right=Math.max(0,Math.min(innerWidth-box.width,innerWidth-ev.clientX+dx-box.width))+'px';
    el.style.bottom=Math.max(0,Math.min(innerHeight-box.height,innerHeight-ev.clientY+dy-box.height))+'px';
  };
  el.onlostpointercapture=()=>el.onpointermove=null;
}
