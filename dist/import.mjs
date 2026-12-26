import {fitPanel} from './panel.mjs';
import {checkImport,frameFor,moveTile,sameCell,turn} from './editor.mjs';
import {drawBoard} from './share.mjs';
import {cell} from './board.mjs';

const icon=path=>'<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'"/></svg>';
const picture=icon('M3 4h18v16H3z M3 17l6-6 4 4 3-3 5 5 M16 8h.1');
const camera=()=>document.querySelector('#history-add svg').outerHTML;

// The file and its metadata never leave this page. Image decoding applies
// the phone's EXIF orientation before the reader tries the four grid turns.
async function scaledPhoto(file){
 const url=URL.createObjectURL(file);
 try{
  const source=new Image();
  source.src=url;
  await source.decode();
  const surface=document.createElement('canvas');
  const scale=1100/Math.max(source.naturalWidth,source.naturalHeight);
  surface.width=Math.max(1,Math.round(source.naturalWidth*scale));
  surface.height=Math.max(1,Math.round(source.naturalHeight*scale));
  surface.getContext('2d').drawImage(source,0,0,surface.width,surface.height);
  surface.setAttribute('role','img');surface.setAttribute('aria-label','Original photo');
  return surface;
 }finally{URL.revokeObjectURL(url)}
}
async function scan(canvas,signal){
 const image=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
 let templates;
 if(typeof OffscreenCanvas==='undefined'){
  const {makeTemplates}=await import('./photo-reader.mjs');
  templates=makeTemplates(document.createElement('canvas'));
 }
 signal.throwIfAborted();
 const worker=new Worker('./photo-worker.mjs',{type:'module'});
 try{
  return await new Promise((resolve,reject)=>{
   worker.onmessage=({data})=>resolve(data);
   worker.onerror=reject;
   signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
   worker.postMessage({image,templates},[image.data.buffer]);
  });
 }finally{worker.terminate()}
}

function example(canvas){
 const board=['..W..S','FLIGHT','..N..A','..D..R'].flatMap((row,y)=>
  [...row].flatMap((letter,x)=>letter==='.'?[]:[{letter,x:x*cell,y:y*cell}]));
 drawBoard(canvas.getContext('2d'),board,{x:100,y:26,width:520,height:268},
  {x:0,y:0,width:720,height:320,minRadius:2});
}

export function setupImport(root,dialog,title,{lookupWords,resolvePhoto},save,newId){
 const find=id=>root.querySelector('#'+id);
 let session,stage,saving=false;
 function close(){
  session?.abort();
  session=null;
  root.replaceChildren();
  root.inert=false;
  saving=false;
 }
 function show(name){
  close();
  session=new AbortController();
  stage=name;
  dialog.scrollTop=0;
  return session.signal;
 }
 function open(message=''){
  const signal=show('source');
  title.textContent='Add Board';
  root.innerHTML=`
   <div class="sample-photo"><canvas width="720" height="320" aria-hidden="true"></canvas></div>
   <p id="photo-note" role="status"></p>
   <div class="source-actions">
    <button class="panel-action main-action" id="take-photo">${camera()} Take Photo</button>
    <button class="panel-action" id="choose-photo">${picture} Choose Photo</button>
   </div>
   <button class="panel-action" id="enter-board">Enter Manually</button>
   <input type="file" id="camera-input" hidden accept="image/*" capture="environment">
   <input type="file" id="file-input" hidden accept="image/*">`;
  example(root.querySelector('canvas'));
  const note=find('photo-note');
  note.textContent=message||'Photograph all 12 dice from above.';
  find('enter-board').onclick=()=>fitPanel(dialog,()=>edit([]));
  for(const [button,input] of [['take-photo','camera-input'],['choose-photo','file-input']]){
   const file=find(input);
   find(button).onclick=()=>file.click();
   file.onchange=async()=>{
    const picked=file.files[0];
    if(!picked||signal.aborted)return;
    for(const action of root.querySelectorAll('button'))action.disabled=true;
    note.textContent='Reading dice…';
    try{
     const photo=await scaledPhoto(picked);
     const reading=await scan(photo,signal);
     if(signal.aborted)return;
     // Even if the dictionary is offline, let the player review the optical read.
     const resolved=reading.guesses.length?await resolvePhoto(reading.guesses).catch(()=>null):null;
     const tiles=resolved?.tiles??reading.tiles;
     if(signal.aborted)return;
     const frame=frameFor(tiles);
     if(!tiles.length||frame.cols>18||frame.rows>18)open('Couldn’t read the dice. Try a closer photo or enter them manually.');
     else fitPanel(dialog,()=>edit(tiles,photo));
    }catch{
     if(!signal.aborted)open('Couldn’t read this photo. Try another or enter the dice manually.');
    }
   };
  }
 }
 function edit(tiles,photo){
  const signal=show('editing');
  title.textContent=photo?'Check Board':'Enter Board';
  root.innerHTML=`
   <div class="board-tools">
    <span id="dice-count"></span>
    <button id="original" class="panel-action panel-icon" aria-label="Show photo" title="Show photo" aria-pressed="false">${picture}</button>
    <button id="rotate" class="panel-action panel-icon" aria-label="Rotate board" title="Rotate board">${icon('M20 10a8 8 0 1 1-3-5l3 3m0-6v6h-6')}</button>
    <button id="undo" class="panel-action panel-icon" aria-label="Undo" title="Undo">${icon('M9 4 3 10l6 6M4 10h10a6 6 0 0 1 0 12')}</button>
   </div>
   <div id="edit-surface"><div id="edit-grid" role="group" aria-label="Board editor"></div></div>
   <p id="edit-status" role="status"></p>
   <div id="letter-keys" role="group" aria-label="Letters"></div>
   <button id="save-board" class="panel-action main-action" disabled>Save Board</button>`;
  const grid=find('edit-grid'),surface=find('edit-surface'),keys=find('letter-keys');
  const note=find('edit-status'),saveButton=find('save-board'),original=find('original');
  const undo=find('undo'),rotate=find('rotate');
  const stack=[];
  let active=null,down=false,frame=frameFor(tiles),revision=0,result,drag,photoVisible=false;
  let saveId,submittedAt;
  const cellAt=point=>tiles.find(t=>sameCell(t,point));
  const coords=button=>({x:Number(button.dataset.x),y:Number(button.dataset.y)});
  const step=(p,dx,dy)=>({x:p.x+dx,y:p.y+dy});
  const advance=(p,direction)=>step(p,down?0:direction,down?direction:0);
  function cellButton(p){
   return grid.querySelector('[data-x="'+p.x+'"][data-y="'+p.y+'"]');
  }
  original.hidden=!photo;
  if(photo){
   photo.hidden=true;surface.append(photo);
   original.onclick=()=>{
    photoVisible=!photoVisible;
    photo.hidden=!photoVisible;
    original.setAttribute('aria-pressed',String(photoVisible));
    original.setAttribute('aria-label',photoVisible?'Show board':'Show photo');
    original.title=original.getAttribute('aria-label');
    grid.inert=keys.inert=photoVisible;
    keys.classList.toggle('dimmed',photoVisible);
    updateControls();
   };
  }
  function updateControls(){
   undo.disabled=!stack.length||photoVisible;
   rotate.disabled=!tiles.length||photoVisible;
   saveButton.disabled=photoVisible||!result;
  }
  function select(p,focus=false){
   const next=p&&cellButton(p);
   if(!next)return;
   active=p;
   const prior=grid.querySelector('[tabindex="0"]');
   if(prior){prior.tabIndex=-1;prior.removeAttribute('aria-pressed')}
   next.tabIndex=0;
   next.setAttribute('aria-pressed','true');
   if(focus)next.focus({preventScroll:true});
  }
  function paint(){
   const {x,y,cols,rows}=frame;
   const cells=document.createDocumentFragment();
   grid.style.setProperty('--cols',cols);grid.style.setProperty('--rows',rows);
   const focused=grid.contains(document.activeElement);
   for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const p={x:x+i,y:y+j},tile=cellAt(p);
    const b=document.createElement('button');
    b.dataset.x=p.x;b.dataset.y=p.y;b.tabIndex=-1;
    const name=tile?(tile.letter||'Unknown')+(tile.uncertain?', check letter':''):'Empty';
    b.setAttribute('aria-label',name+', column '+(i+1)+', row '+(j+1));
    if(tile){
     b.textContent=tile.letter||'?';
     b.className=tile.uncertain?'uncertain':'';
    }
    cells.append(b);
   }
   grid.replaceChildren(cells);
   if(active&&cellButton(active))select(active,focused);
   else{
    active=null;
    const entry=grid.querySelector('.uncertain')||grid.querySelector(':not(:empty)')||grid.firstChild;
    entry.tabIndex=0;
    if(focused)entry.focus({preventScroll:true});
   }
   find('dice-count').textContent=tiles.length+' / 12 dice';
   updateControls();
  }
  async function check(){
   const id=++revision;
   result=null;
   saveButton.textContent='Save Board';
   updateControls();
   const unsure=tiles.some(t=>t.uncertain&&t.letter);
   try{
    const checked=await checkImport(tiles,lookupWords);
    if(signal.aborted||revision!==id)return;
    const ready=!!checked.board;
    if(ready)result=checked;
    note.classList.toggle('invalid',!ready&&tiles.length>=12);
    note.textContent=checked.message||(unsure?'Check the highlighted letters.':checked.words.join(' · '));
   }catch{
    if(signal.aborted||revision!==id)return;
    note.textContent='Word list unavailable.';
    result={retry:true};
    saveButton.textContent='Try Again';
   }
   updateControls();
  }
  function change(next,p,reset=false){
   if(saving||photoVisible)return;
   const nextFrame=frameFor(next,reset?null:frame);
   if(nextFrame.cols>18||nextFrame.rows>18){note.textContent='Move the dice closer together.';return}
   stack.push({tiles,frame,active});
   if(stack.length>80)stack.shift();
   tiles=next;active=p;frame=nextFrame;
   saveId=null;
   paint();check();
  }
  undo.onclick=()=>{
   if(!stack.length||saving||photoVisible)return;
   ({tiles,active,frame}=stack.pop());
   saveId=null;
   paint();check();
  };
  rotate.onclick=()=>change(tiles.map(turn),null,true);
  function type(letter){
   if(!active){note.textContent='Tap a cell first.';return}
   const target=cellAt(active);
   if(!target&&tiles.length>=12){note.textContent='Select a die to change it.';return}
   const tile={x:active.x,y:active.y,letter};
   const next=target?tiles.map(t=>t===target?tile:t):[...tiles,tile];
   // Continue through an existing crossing when entering a whole word.
   const correcting=target&&(target.letter!==letter||target.uncertain);
   change(next,correcting||next.length>=12?active:advance(active,1));
  }
  function erase(){
   if(!active)return;
   const target=cellAt(active)??cellAt(advance(active,-1));
   if(target)change(tiles.filter(t=>t!==target),{x:target.x,y:target.y});
  }
  function pick(p){
   select(p,true);
   const target=cellAt(p);
   if(target?.uncertain&&target.letter)type(target.letter);
  }
  grid.onpointerdown=e=>{
   if(e.button!==0||!e.isPrimary||drag||e.target===grid)return;
   const point=coords(e.target);
   if(!cellAt(point))return;
   drag={id:e.pointerId,button:e.target,point,x:e.clientX,y:e.clientY};
   e.target.setPointerCapture(e.pointerId);
  };
  grid.onpointermove=e=>{
   if(e.pointerId!==drag?.id)return;
   const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
   if(!drag.moving&&Math.hypot(dx,dy)<5)return;
   drag.moving=true;
   drag.button.style.transform='translate('+dx+'px,'+dy+'px)';
   drag.button.classList.add('dragging');
  };
  grid.onpointerup=e=>{
   if(drag?.id!==e.pointerId)return;
   const {moving,point,button}=drag;
   drag=null;
   if(!moving)return;
   const rect=grid.getBoundingClientRect();
   const x=frame.x+Math.floor((e.clientX-rect.left)*frame.cols/rect.width);
   const y=frame.y+Math.floor((e.clientY-rect.top)*frame.rows/rect.height);
   const to={x,y};
   if(cellButton(to)&&!sameCell(to,point))change(moveTile(tiles,point,to),to);
   else{button.style.transform='';button.classList.remove('dragging')}
  };
  grid.onlostpointercapture=grid.onpointercancel=e=>{
   if(drag?.id===e.pointerId){drag=null;paint()}
  };
  grid.onclick=e=>{if(e.target!==grid)pick(coords(e.target))};
  for(const letters of ['WERTYUIOP','ASDFGHJKL','>ZXCVBNM<']){
   const row=document.createElement('div');
   for(const letter of letters){
    const button=document.createElement('button');
    if(letter==='>'){
     button.innerHTML=icon('M4 12h16m-6-6 6 6-6 6');
     button.id='direction';
     const label=()=>{
      button.setAttribute('aria-label',down?'Type down, switch to across':'Type across, switch to down');
      button.title=button.getAttribute('aria-label');
      button.firstChild.style.transform=down?'rotate(90deg)':'';
     };
     label();
     button.onclick=()=>{down=!down;label()};
    }else if(letter==='<'){
     button.innerHTML=icon('M10 5h12v14H10l-8-7z M12 9l6 6m0-6-6 6');
     button.setAttribute('aria-label','Delete letter');
     button.onclick=erase;
    }else{
     button.textContent=letter;
     button.onclick=()=>type(letter);
    }
    row.append(button);
   }
   keys.append(row);
  }
  dialog.addEventListener('keydown',e=>{
   if(saving||photoVisible||e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return;
   const k=e.key;
   const move={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[k];
   if(move&&grid.contains(e.target)){
    const p=coords(e.target),to=step(p,...move);
    if(e.shiftKey&&cellAt(p)&&cellButton(to))change(moveTile(tiles,p,to),to);
    else select(to,true);
   }else if(/^[a-z]$/i.test(k))type(k.toUpperCase());
   else if(k==='Backspace'||k==='Delete')erase();
   else return;
   e.preventDefault();
  },{signal});
  saveButton.onclick=async()=>{
   if(saving||!result||photoVisible)return;
   if(result.retry)return check();
   if(!saveId){saveId=newId();submittedAt=Date.now()}
   root.inert=saving=true;
   saveButton.textContent='Saving…';
   try{await save(result.board,result.words,saveId,submittedAt,signal)}
   catch{
    if(!signal.aborted){
     note.textContent='Couldn’t save this board.';
     saveButton.textContent='Try Again';
    }
   }finally{if(!signal.aborted)root.inert=saving=false}
  };
  paint();check();
 }
 function back(){
  if(saving)return true;
  if(stage!=='editing')return false;
  fitPanel(dialog,()=>open());
  return true;
 }
 return {open,back,close};
}
