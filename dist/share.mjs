import {cell} from './board.mjs';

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
