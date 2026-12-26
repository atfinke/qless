import {cell} from './board.mjs';
import {wordsOnBoard} from './rules.mjs';

const home='https://qless.j3d1.chatgpt.site/';

// Only accept a published homepage. In particular, never use location.href.
export function publicHome(configured){
 try{
  const url=new URL(configured);
  const host=url.hostname;
  if(url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&url.pathname==='/'&&
     /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(host)&&
     !/\.(localhost|local|internal|test|invalid|example|lan)$/.test(host))return url.origin+'/';
 }catch{}
 return home;
}

export function timeLabel(ms){
 if(!Number.isFinite(ms)||ms<0)return '';
 const total=Math.floor(ms/1000), hours=Math.floor(total/3600);
 const two=n=>String(n).padStart(2,'0');
 return (hours?hours+':':'')+two(Math.floor(total/60)%60)+':'+two(total%60);
}

// Fit the occupied grid, independent of camera scale, DOM positions and die IDs.
export function tileLayout(board,{x,y,width,height}){
 const xs=board.map(d=>d.x),ys=board.map(d=>d.y);
 const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
 const step=Math.min(width/((right-left)/cell+1),height/((bottom-top)/cell+1));
 return board.map(d=>({
  letter:d.letter,
  x:x+width/2+(d.x-(left+right)/2)*step/cell,
  y:y+height/2+(d.y-(top+bottom)/2)*step/cell,
  step,size:step*.88
 }));
}

// The anchor is a die center. Extend its rows and columns through empty cells.
export function* gridPoints({x,y,step},rect){
 if(!Number.isFinite(step)||step<1)return;
 const left=Math.ceil((rect.x-x)/step),right=Math.floor((rect.x+rect.width-x)/step);
 const top=Math.ceil((rect.y-y)/step),bottom=Math.floor((rect.y+rect.height-y)/step);
 if(![left,right,top,bottom].every(Number.isSafeInteger))return;
 for(let row=top;row<=bottom;row++)for(let col=left;col<=right;col++){
  yield [x+col*step,y+row*step];
 }
}

export function drawGrid(ctx,anchor,rect,radius){
 ctx.fillStyle='#394e43';
 ctx.beginPath();
 for(const [x,y] of gridPoints(anchor,rect)){
  ctx.moveTo(x+radius,y);
  ctx.arc(x,y,radius,0,Math.PI*2);
 }
 ctx.fill();
}

const ink='#162921',ivory='#f4f2e4',mint='#d4f879';
function box(ctx,x,y,w,h,r,color){
 ctx.beginPath();ctx.roundRect(x,y,w,h,r);
 ctx.fillStyle=color;ctx.fill();
}

function type(ctx,text,x,y,color,font,maxWidth){
 ctx.font=font+' system-ui,sans-serif';
 ctx.fillStyle=color;
 ctx.textAlign='center';
 ctx.textBaseline='alphabetic';
 const metrics=ctx.measureText(text);
 const baseline=y+(metrics.actualBoundingBoxAscent-metrics.actualBoundingBoxDescent)/2;
 ctx.fillText(text,x,baseline,maxWidth);
}

export function drawBoard(ctx,board,rect,gridRect){
 const tiles=tileLayout(board,rect);
 ctx.save();
 if(gridRect&&tiles.length)drawGrid(ctx,tiles[0],gridRect,Math.max(2.5,tiles[0].step*.019));
 for(const {x,y,size,letter} of tiles){
  const l=x-size/2,t=y-size/2,r=size*.22;
  box(ctx,l,t,size,size,r,'#ceccba');
  box(ctx,l,t,size,size*.925,r,ivory);
  type(ctx,letter,x,y-size*.037,ink,'820 '+size*.58+'px',size*.85);
 }
 ctx.restore();
}

function wordmark(ctx,x,y){
 ctx.save();
 ctx.translate(x,y);
 ctx.rotate(-8*Math.PI/180);
 box(ctx,-46,-41,92,92,22,'#8cae4a');
 box(ctx,-46,-46,92,92,22,mint);
 type(ctx,'Q',0,0,ink,'850 68px',83);
 ctx.restore();
 type(ctx,'less',x+125,y,ivory,'820 74px',145);
}

function renderImage(board,time,url){
 const canvas=document.createElement('canvas');
 canvas.width=canvas.height=1200;
 const ctx=canvas.getContext('2d');
 ctx.fillStyle='#172a25';ctx.fillRect(0,0,1200,1200);
 wordmark(ctx,time?126:525,119);
 if(time){
  ctx.font='750 51px system-ui,sans-serif';
  const width=ctx.measureText(time).width+68;
  box(ctx,1120-width,76,width,86,20,mint);
  type(ctx,time,1120-width/2,119,ink,'750 51px',width-46);
 }
 drawBoard(ctx,board,{x:68,y:211,width:1064,height:808},{x:0,y:211,width:1200,height:808});
 type(ctx,new URL(url).host,600,1110,'#c9d9cc','650 46px',1040);
 return canvas;
}

// Some share targets accept files alone but reject a file plus a link.
export function shareData(file,url,platform){
 if(!platform.share||!platform.canShare)return null;
 for(const data of [{files:[file],url},{files:[file]}]){
  if(platform.canShare(data))return data;
 }
 return null;
}

// Freeze the visual ingredients before another tile moves or a room sync arrives.
export function shareSnapshot({board,elapsedMs,clockOn}){
 const tiles=board.map(({letter,x,y})=>({letter,x,y}));
 const time=timeLabel(elapsedMs);
 return {tiles,time,includeTime:!!time&&!!clockOn};
}

export function openShare(solution){
 const {tiles,time,includeTime}=shareSnapshot(solution);
 const url=publicHome(document.querySelector('meta[name="qless-home"]')?.content);
 const words=wordsOnBoard(tiles).words.map(w=>w.word).join(', ');
 const dialog=document.createElement('dialog');
 dialog.id='share-solution';
 dialog.setAttribute('aria-labelledby','share-title');
 dialog.className='game-panel';
 dialog.innerHTML=`
 <header class="panel-head"><h2 id="share-title">Share Solution</h2>
  <button type="button" class="panel-action panel-icon" aria-label="Close preview" autofocus></button>
 </header>
 <div class="panel-body">
  <img id="share-preview" alt="Solved Q-Less board">
  <div class="share-options">
   <label>Include time<input type="checkbox" id="share-time"></label>
   <footer>
    <a id="share-save" class="panel-action" download="qless.png"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>Save Image</a>
    <button id="share-send" type="button" class="panel-action main-action" hidden>Share</button>
   </footer>
   <p role="status"></p>
  </div>
 </div>`;
 const preview=dialog.querySelector('img'),toggle=dialog.querySelector('input');
 const save=dialog.querySelector('a'),send=dialog.querySelector('#share-send');
 const status=dialog.querySelector('p');
 const glyph=id=>document.querySelector('#'+id+' svg').cloneNode(true);
 dialog.querySelector('button').append(glyph('history-done'));
 send.prepend(glyph('share-open'));
 dialog.querySelector('label').prepend(glyph('clock-toggle'));
 let src,data,version=0;
 function render(){
  const current=++version;
  const label=toggle.checked?time:'';
  save.removeAttribute('href');
  send.disabled=true;
  status.textContent='';
  save.setAttribute('aria-disabled','true');
  renderImage(tiles,label,url).toBlob(blob=>{
   if(current!==version||!dialog.open)return;
   if(!blob){status.textContent='Could not create the image. Please try again.';return}
   if(src)URL.revokeObjectURL(src);
   save.removeAttribute('aria-disabled');
   src=URL.createObjectURL(blob);
   preview.alt='Solved Q-Less board: '+words+(label?' in '+label:'');
   preview.src=save.href=src;
   const file=new File([blob],save.download,{type:'image/png'});
   data=shareData(file,url,navigator);
   send.hidden=!data;
   send.disabled=false;
   save.classList.toggle('main-action',!data);
  },'image/png');
 }
 send.onclick=async()=>{
  send.disabled=true;
  status.textContent='';
  try{await navigator.share(data)}
  catch(err){
   if(err.name!=='AbortError')status.textContent='Unable to share. Try saving the image instead.';
  }finally{send.disabled=false}
 };
 dialog.querySelector('label').hidden=!time;
 toggle.checked=includeTime;
 toggle.onchange=render;
 dialog.querySelector('button').onclick=()=>dialog.close();
 dialog.onclose=()=>{
  if(src)URL.revokeObjectURL(src);
  dialog.remove();
 };
 document.body.append(dialog);
 dialog.showModal();
 render();
}
