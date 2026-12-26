// Pair visible faces for the transition only. The actual dice, their new
// letters and their shuffled cells stay exactly as rolled. Swapping two
// crossed paths always reduces the sum of squared travel distances.
export function pairFaces(starts,ends){
 const from=starts.slice();
 let swapped;
 do{
  swapped=false;
  for(let i=0;i<from.length;i++)for(let j=0;j<i;j++){
   const a=from[i],b=from[j],c=ends[i],d=ends[j];
   if((a.x-b.x)*(c.x-d.x)+(a.y-b.y)*(c.y-d.y)<-.01){
    from[i]=b;from[j]=a;swapped=true;
   }
  }
 }while(swapped);
 return from;
}

// A quarter turn seen from overhead. The projected heights of two adjacent
// faces are cos and sin. They always add up to the full height of the die.
// Share the same curve for every die, regardless of the display refresh rate.
const arc=Array.from({length:13},(_,i)=>{
 const t=i/12,travel=t*t*(3-2*t),angle=travel*Math.PI/2;
 const a=Math.cos(angle),b=Math.sin(angle);
 return {offset:t*.78,travel,lift:4*t*(1-t),depth:a+b,fraction:b/(a+b)};
});
// Avoid a singular transform when a face is edge-on.
const faceScale=f=>'scaleY('+Math.max(.001,f)+')';
const front=arc.map(({offset,fraction})=>({offset,transform:faceScale(1-fraction)}));
const next=arc.map(({offset,fraction})=>({offset,transform:faceScale(fraction)}));
front.push({...front.at(-1),offset:1});
next.push({...next.at(-1),offset:1});

export function toss(from,to,side,zoom){
 const dx=to.x-from.x,dy=to.y-from.y;
 const height=Math.min(side*.58+Math.hypot(dx,dy)*.08,
  Math.max(0,Math.min(from.y-side*zoom*.8,to.y-side*.8)));
 const lean=Math.max(-12,Math.min(12,dx/9+(dx<0?-4:4)));
 function frame(offset,x,y,tilt,size,depth=1){
  const transform='translate3d('+(x-side/2)+'px,'+(y-side/2)+'px,0) '+
   'rotateZ('+tilt+'deg) scale('+size+','+size*depth+')';
  return {offset,transform};
 }
 const body=arc.map(({offset,travel,lift,depth})=>
  frame(offset,from.x+dx*travel,from.y+dy*travel-height*lift,lean*lift,
   zoom+(1-zoom)*travel-.05*lift,depth));
 // One small rebound, with the new letter already facing up.
 body.push(frame(.87,to.x,to.y-side*.046,-lean*.1,1.012),frame(1,to.x,to.y,0,1));
 return {body,front,next};
}
