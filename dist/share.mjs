import {watchEdges,dismissPanel} from './panel.mjs';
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
export function tileLayout(board,{x,y,width,height,columns=0,rows=0}){
 const xs=board.map(d=>d.x),ys=board.map(d=>d.y);
 const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
 const nx=(right-left)/cell+1,ny=(bottom-top)/cell+1;
 const step=Math.min(width/Math.max(nx,columns),height/Math.max(ny,rows));
 // Snap the centers to the same grid even when one board has an extra row.
 if(columns>nx&&(columns-nx)%2)x-=step/2;
 if(rows>ny&&(rows-ny)%2)y-=step/2;
 return board.map(d=>({
  letter:d.letter,
  x:x+width/2+(d.x-(left+right)/2)*step/cell,
  y:y+height/2+(d.y-(top+bottom)/2)*step/cell,
  step,size:step*.90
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

export function drawBoard(ctx,board,rect,gridRect,highlight){
 const tiles=tileLayout(board,rect);
 ctx.save();
 if(gridRect&&tiles.length)drawGrid(ctx,tiles[0],gridRect,Math.max(gridRect.minRadius??2.5,tiles[0].step*.019));
 for(const [i,{x,y,size,letter}] of tiles.entries()){
  const lit=highlight?.has(i);
  const l=x-size/2,t=y-size/2,r=size*.22;
  box(ctx,l,t,size,size,r,lit?'#93b55a':'#ceccba');
  box(ctx,l,t,size,size*.925,r,lit?mint:ivory);
  type(ctx,letter,x,y-size*.037,ink,'820 '+size*.58+'px',size*.85);
 }
 ctx.restore();
 return tiles[0]?.step;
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

// Test the file alone first. A URL-only implementation may ignore files.
export function shareData(file,url,platform){
 if(typeof platform.share!=='function'||typeof platform.canShare!=='function')return null;
 const image={files:[file]},linked={...image,url};
 try{if(!platform.canShare(image))return null}catch{return null}
 try{if(platform.canShare(linked))return linked}catch{/* Files only. */}
 return image;
}

// Freeze the visual ingredients before another tile moves or a room sync arrives.
export function shareSnapshot({board,elapsedMs,clockOn}){
 const tiles=board.map(({letter,x,y})=>({letter,x,y}));
 const time=timeLabel(elapsedMs);
 return {tiles,time,includeTime:!!time&&!!clockOn};
}

// The image, download, and share sheet must always describe the same PNG.
async function preparePreview(tiles,label,url,words,filename){
 const image=new Image();
 try{
  const blob=await new Promise(resolve=>renderImage(tiles,label,url).toBlob(resolve,'image/png'));
  if(!blob)return null;
  image.id='share-preview';
  image.alt='Solved Q-Less board: '+words+(label?' in '+label:'');
  image.src=URL.createObjectURL(blob);
  await image.decode();
  let data=null;
  try{
   const file=new File([blob],filename,{type:'image/png'});
   data=shareData(file,url,navigator);
  }catch{/* A download still works without native file support. */}
  return {image,data};
 }catch{
  if(image.src)URL.revokeObjectURL(image.src);
  return null;
 }
}

export async function openShare(solution){
 if(document.getElementById('share-solution'))return;
 const parent=document.querySelector('dialog[open]');
 const opener=parent?document.activeElement:document.getElementById('share-open');
 const {tiles,time,includeTime}=shareSnapshot(solution);
 const url=publicHome(document.querySelector('meta[name="qless-home"]')?.content);
 const words=wordsOnBoard(tiles).words.map(w=>w.word).join(', ');
 const dialog=document.createElement('dialog');
 dialog.id='share-solution';
 dialog.setAttribute('aria-labelledby','share-title');
 dialog.className='game-panel';
 dialog.innerHTML=`
 <header class="panel-head"><h2 id="share-title">Share Image</h2>
  <button type="button" class="panel-action panel-icon" aria-label="Close preview" autofocus></button>
 </header>
 <div class="panel-body">
  <div class="share-options">
   <label>Include time<input type="checkbox" id="share-time"></label>
   <footer>
    <a id="share-save" class="panel-action" download="qless.png"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>Save Image</a>
    <button id="share-send" type="button" class="panel-action main-action" hidden>Share</button>
   </footer>
   <p role="status"></p>
  </div>
 </div>`;
 const toggle=dialog.querySelector('input');
 const save=dialog.querySelector('a'),send=dialog.querySelector('#share-send');
 const status=dialog.querySelector('p');
 const glyph=id=>document.querySelector('#'+id+' svg').cloneNode(true);
 dialog.querySelector('button').append(glyph('history-done'));
 send.prepend(glyph('share-open'));
 dialog.querySelector('label').prepend(glyph('clock-toggle'));
 // Reserve the dialog during encoding to coalesce double taps. Keep the
 // existing panel visible until the first paint can include every control.
 document.body.append(dialog);
 const abandon=()=>dialog.remove();
 parent?.addEventListener('close',abandon);
 const previews=await Promise.all((time?['',time]:['']).map(label=>
  preparePreview(tiles,label,url,words,save.download)));
 parent?.removeEventListener('close',abandon);
 function dispose(){
  for(const item of previews)if(item)URL.revokeObjectURL(item.image.src);
  dialog.remove();
 }
 if(parent!==document.querySelector('dialog[open]')||parent?.classList.contains('leaving')||
   !opener?.isConnected||opener.hidden||!dialog.isConnected)return dispose();
 let data;
 function selectPreview(){
  const item=previews[Number(toggle.checked)];
  const previous=dialog.querySelector('#share-preview');
  if(previous)previous.replaceWith(item.image);
  else dialog.querySelector('.panel-body').prepend(item.image);
  save.href=item.image.src;
  data=item.data;
  send.hidden=!data;
  save.classList.toggle('main-action',!data);
  status.textContent='';
 }
 send.onclick=async()=>{
  send.disabled=toggle.disabled=true;
  status.textContent='';
  try{await navigator.share(data)}
  catch(err){
   if(err?.name==='AbortError')return;
   if(data.url){
    // A new tap provides a fresh user gesture for the files-only retry.
    data={files:data.files};
    status.textContent='Tap Share to send the image without a link.';
   }else status.textContent='Couldn’t share. Try Save Image.';
  }finally{send.disabled=toggle.disabled=false}
 };
 dialog.querySelector('label').hidden=!previews[0]||!previews[1];
 // A failed timed render can omit the time, never the reverse.
 toggle.checked=includeTime&&!!previews[1];
 toggle.onchange=selectPreview;
 if(previews[Number(toggle.checked)]){
  selectPreview();
  if(includeTime&&!toggle.checked)status.textContent='Couldn’t include the time in this image.';
 }else{
  save.hidden=true;
  status.textContent='Could not create the image. Please try again.';
 }
 const dismiss=()=>dismissPanel(dialog);
 dialog.querySelector('button').onclick=dismiss;
 dialog.oncancel=event=>{event.preventDefault();dismiss()};
 dialog.onclose=dispose;
 watchEdges(dialog);
 dialog.showModal();
}
