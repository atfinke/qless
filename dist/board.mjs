export const cell=60, MAX_SPAN=12, LIMIT=48;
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
// Leave a complete spare cell at either edge without recentering every move.
export function axisFrame(values,minCells,preferred){
 const lo=Math.min(...values)-cell,hi=Math.max(...values)+cell;
 const span=Math.max((minCells-1)*cell,hi-lo);
 const start=cap((preferred??(lo+hi)/2)-span/2,hi-span,lo);
 return {center:start+span/2,size:span+cell};
}
// Crossing the edge zone requests the first cell beyond the initial viewport.
export function dragAxis(from,delta,pixels,size,scale,origin){
 let target=Math.round((from+delta/scale)/cell);
 const edge=Math.min(18,cell*scale*.38), half=size/(2*scale)-27;
 if(delta<0&&pixels<=edge)target=Math.min(target,Math.ceil((origin-half)/cell)-1);
 if(delta>0&&pixels>=size-edge)target=Math.max(target,Math.floor((origin+half)/cell)+1);
 return target;
}
