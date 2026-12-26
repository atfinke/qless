// Measure the whole change in one task, before the browser paints its new size.
// During rapid navigation continue from the size currently on screen.
const resizing=new WeakMap();
export function fitPanel(dialog,change){
 const visible=dialog.open&&!dialog.hasAttribute('data-waiting');
 const before=visible&&[dialog.offsetWidth,dialog.offsetHeight];
 resizing.get(dialog)?.cancel();
 change();
 if(!visible||!dialog.open||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const after=[dialog.offsetWidth,dialog.offsetHeight];
 if(after.every((n,i)=>Math.abs(n-before[i])<2))return;
 const frames=[before,after].map(([width,height])=>({width:width+'px',height:height+'px'}));
 const animation=dialog.animate(frames,{duration:210,easing:'cubic-bezier(.2,.75,.25,1)'});
 resizing.set(dialog,animation);
 animation.onfinish=animation.oncancel=()=>{
  if(resizing.get(dialog)===animation)resizing.delete(dialog);
 };
}

// ResizeObserver also catches delayed definitions and changes of panel content.
export function watchEdges(scroller,depth=32){
 function update(){
  const {scrollTop,clientHeight,scrollHeight}=scroller;
  // Clamp elastic overscroll. A panel that fits never needs a fade.
  const end=Math.max(0,scrollHeight-clientHeight);
  const top=Math.min(end,Math.max(0,scrollTop));
  const above=Math.min(16,top);
  const below=Math.min(depth,clientHeight/3,end-top);
  scroller.style.setProperty('--above',above+'px');
  scroller.style.setProperty('--below',below+'px');
 }
 scroller.addEventListener('scroll',update,{passive:true});
 const head=scroller.querySelector(':scope > .panel-head');
 const size=new ResizeObserver(()=>{
  if(head){
   const pin=scroller.querySelector('#history-list:not([hidden]) .history-switch,.player-caption,.detail-board');
   scroller.style.setProperty('--head',head.offsetHeight+'px');
   scroller.style.setProperty('--pin',(pin?.offsetHeight??0)+'px');
  }
  update();
 });
 size.observe(scroller);
 for(const child of scroller.children)size.observe(child);
 return update;
}

// Reverse at the current progress, including when Escape arrives mid-entry.
export function dismissPanel(dialog){
 if(dialog.classList.contains('leaving'))return;
 const entrance=dialog.getAnimations().find(a=>a.animationName==='preview-in');
 if(!entrance||matchMedia('(prefers-reduced-motion: reduce)').matches)return dialog.close();
 dialog.classList.add('leaving');
 entrance.reverse();
 const finish=()=>{if(dialog.open&&dialog.classList.contains('leaving'))dialog.close()};
 entrance.finished.then(finish,finish);
}
