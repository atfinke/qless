export const cell=60, dieSize=54, MAX_SPAN=12, LIMIT=48;
export const cap=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
export function bounds(board,i){
 const rest=board.filter(d=>d.id!==i),x=rest.map(d=>d.x/cell),y=rest.map(d=>d.y/cell);
 const axis=values=>{
  const lo=Math.min(...values),hi=Math.max(...values);
  // Older local layouts can exceed today's span. Keep existing tiles playable.
  return [Math.max(-LIMIT,hi-Math.max(MAX_SPAN,hi-lo)),Math.min(LIMIT,lo+Math.max(MAX_SPAN,hi-lo))];
 };
 return [...axis(x),...axis(y)];
}
export function closest(board,i,x,y,[l,r,t,b]=bounds(board,i)){
 const taken=new Set(board.filter(d=>d.id!==i).map(d=>d.x/cell+','+d.y/cell));
 x=cap(x,l,r);y=cap(y,t,b);
 let best=null,dist=Infinity;
 for(let gy=t;gy<=b;gy++)for(let gx=l;gx<=r;gx++){
  if(taken.has(gx+','+gy))continue;
  const d=(gx-x)**2+(gy-y)**2;
  if(d<dist){dist=d;best=[gx*cell,gy*cell]}
 }
 return best;
}
export function axisFrame(values,minCells){
 const lo=Math.min(...values),hi=Math.max(...values);
 return {center:(lo+hi)/2,occupied:hi-lo+dieSize,size:Math.max(minCells*cell,hi-lo+3*cell)};
}

// Fit once on entry. On subsequent drops use the actual space on the screen,
// including spare rows on a tall phone and spare columns in landscape.
export function boardView(board,width,height,previous){
 const x=axisFrame(board.map(d=>d.x),9),y=axisFrame(board.map(d=>d.y),7);
 const w=Math.max(1,width-12),h=Math.max(1,height-12);
 let scale=Math.min(1,w/x.size,h/y.size);
 if(!previous)return {x:x.center,y:y.center,scale};

 // Use the last visible row or column before zooming out. When we really
 // need more room, allow one more cell across. Wait for three spare cells
 // before zooming in again so one move back doesn't undo the adjustment.
 const spare=Math.min(width/previous.scale-x.occupied,height/previous.scale-y.occupied);
 if(spare<-.01)scale=Math.min(width/(x.occupied+cell),height/(y.occupied+cell));
 else if(spare<=3*cell)scale=previous.scale;
 // Don't let a zoom back in cause a pan that the move didn't need.
 if(scale>previous.scale&&(
  (x.occupied+2*Math.abs(x.center-previous.x))*scale>width||
  (y.occupied+2*Math.abs(y.center-previous.y))*scale>height
 ))scale=previous.scale;
 function follow(axis,pixels,anchor){
  // Only a clipped die moves the view. Bring that edge a quarter cell
  // inside the table without moving the other axis.
  const limit=(pixels/scale-axis.occupied)/2;
  if(Math.abs(axis.center-anchor)<=limit+.01)return anchor;
  const room=Math.max(0,limit-cell/4);
  return cap(anchor,axis.center-room,axis.center+room);
 }
 return {x:follow(x,width,previous.x),y:follow(y,height,previous.y),scale};
}
// Preserve where the die was grabbed. Extending a word depends on the die's
// projected center, independent of the letters (or gaps) between its ends.
export function dragPoint(grab,px,py,width,height,view=grab.view){
 const start=grab.view;
 function axis(from,delta,size,origin,anchor){
  const offset=(from-origin)*start.scale+delta;
  const point=anchor+offset/view.scale;
  // One new cell per edge push. Moving the view under a stationary finger
  // must never carry it another square or start an endless scroll.
  const half=size/(2*start.scale)-dieSize/2;
  const first=Math.ceil((origin-half)/cell),last=Math.floor((origin+half)/cell);
  const edge=size/2-Math.min(6,cell*start.scale*.15);
  if(offset<=-edge&&delta<0||Math.round(point/cell)<first)return (first-1)*cell;
  if(offset>=edge&&delta>0||Math.round(point/cell)>last)return (last+1)*cell;
  return point;
 }
 return [axis(grab.ox,px-grab.x,width,start.x,view.x),axis(grab.oy,py-grab.y,height,start.y,view.y)];
}
