// Read one overhead roll locally. The detector uses only contrast and geometry,
// so neighboring dice can touch and either the ink or the dice can be light.
const size=56;
const quarter=Math.PI/2;
const key=(x,y)=>x+','+y;

function luminance({data,width,height}){
 const gray=new Uint8Array(width*height);
 for(let i=0,k=0;i<gray.length;i++,k+=4)gray[i]=(77*data[k]+150*data[k+1]+29*data[k+2])>>8;
 return gray;
}

// Compare ink to its local background rather than a single cutoff for the
// whole photo. The summed area table keeps large windows cheap on a phone.
function contrast(gray,w,h){
 const stride=w+1,sum=new Uint32Array(stride*(h+1)),out=new Int16Array(gray.length);
 const radius=Math.max(8,Math.round(Math.max(w,h)/25));
 for(let y=0;y<h;y++){
  let row=0;
  for(let x=0;x<w;x++){
   row+=gray[y*w+x];
   sum[(y+1)*stride+x+1]=sum[y*stride+x+1]+row;
  }
 }
 for(let y=0;y<h;y++){
  const top=Math.max(0,y-radius),bottom=Math.min(h,y+radius+1);
  for(let x=0;x<w;x++){
   const l=Math.max(0,x-radius),r=Math.min(w,x+radius+1);
   const total=sum[bottom*stride+r]-sum[top*stride+r]-sum[bottom*stride+l]+sum[top*stride+l];
   out[y*w+x]=gray[y*w+x]-total/((r-l)*(bottom-top));
  }
 }
 return out;
}

// Connected components on a zero-padded mask. Reuse the queue for every
// component, including the background, and discard tiny texture early.
function components(values,w,h,polarity,cutoff,minSize){
 const stride=w+2,mask=new Uint8Array(stride*(h+2)),queue=new Uint32Array(w*h),regions=[];
 const offsets=[-1,1,-stride,stride,-stride-1,-stride+1,stride-1,stride+1];
 for(let i=0;i<values.length;i++)if(values[i]*polarity>cutoff)mask[i+stride+1+2*Math.floor(i/w)]=1;
 for(let start=stride;start<mask.length;start++){
  if(!mask[start])continue;
  mask[start]=0;queue[0]=start;
  let l=w,r=0,t=h,b=0,n=1;
  for(let k=0;k<n;k++){
   const p=queue[k],x=p%stride-1,y=Math.floor(p/stride)-1;
   if(x<l)l=x;if(x>r)r=x;if(y<t)t=y;if(y>b)b=y;
   for(const offset of offsets)if(mask[p+offset]){
    queue[n++]=p+offset;mask[p+offset]=0;
   }
  }
  if(n<minSize*minSize*.07)continue;
  const width=r-l+1,height=b-t+1,span=Math.max(width,height);
  if(span<minSize||span>Math.min(w,h)*.45||Math.min(width,height)<span*.09)continue;
  if(n<width*height*.18)continue;
  // Convert padded mask indices to offsets in the original image.
  const ink=queue.slice(0,n);
  for(let i=0;i<n;i++)ink[i]-=stride+1+2*(Math.floor(ink[i]/stride)-1);
  regions.push({ink,polarity,x:(r+l)/2,y:(t+b)/2,span});
 }
 return regions.sort((a,b)=>b.span-a.span).slice(0,96);
}

// A tilted phone projects a square into a parallelogram. Estimate each
// direction and spacing independently from repeated neighbor offsets.
function axes(points,minRatio){
 const edges=[];
 for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++){
  const a=points[i],b=points[j];
  if(b.span<a.span*minRatio)continue;
  const x=b.x-a.x,y=b.y-a.y,d=Math.hypot(x,y);
  if(d<a.span||d>3.55*b.span)continue;
  edges.push({i,j,x,y,d});
 }
 // Very busy backgrounds can produce many similar offsets. Bound the
 // number of votes before comparing them to each other.
 if(edges.length>512){
  edges.sort((a,b)=>Math.abs(a.d/points[a.i].span-2)-Math.abs(b.d/points[b.i].span-2));
  edges.length=512;
 }
 const votes=[];
 for(const e of edges){
  const links=[];
  let x=0,y=0;
  for(const t of edges){
   const sign=t.x*e.x+t.y*e.y>0?1:-1;
   const dx=sign*t.x,dy=sign*t.y;
   const error=Math.hypot(dx-e.x,dy-e.y)/e.d;
   if(error>.265)continue;
   links.push({i:t.i,j:t.j,sign,error});
   x+=dx;y+=dy;
  }
  if(links.length<2)continue;
  x/=links.length;y/=links.length;
  votes.push({x,y,d:Math.hypot(x,y),links});
 }
 const result=[];
 for(const v of votes.sort((a,b)=>b.links.length-a.links.length)){
  if(result.some(a=>Math.min(Math.hypot(a.x-v.x,a.y-v.y),Math.hypot(a.x+v.x,a.y+v.y))<v.d*.15))continue;
  result.push(v);
  if(result.length===16)break;
 }
 return result;
}

function grids(points,gaps=false){
 // Require more consistent mark sizes when the graph may cross a gap.
 const vectors=axes(points,gaps ? .62 : .48),found=[];
 for(const [k,u] of vectors.entries())for(const v of vectors.slice(k+1)){
  const det=u.x*v.y-u.y*v.x;
  if(Math.abs(det)<.73*u.d*v.d||u.d<v.d*.62||u.d>v.d*1.62)continue;
  const sign=det>0?1:-1;
  const across=u,down={x:v.x*sign,y:v.y*sign};
  const around=points.map(()=>[]);
  for(const [axis,x,y] of [[u,1,0],[v,0,sign]]){
   for(const {i,j,sign:s,error} of axis.links){
    around[i].push({id:j,dx:x*s,dy:y*s,error});
    around[j].push({id:i,dx:-x*s,dy:-y*s,error});
   }
  }
  // Join separate clusters across a single empty cell.
  if(gaps)for(const [i,a] of points.entries()){
   for(let j=i+1;j<points.length;j++){
    if(!around[i].length&&!around[j].length)continue;
    const b=points[j],dx=b.x-a.x,dy=b.y-a.y;
    for(const [axis,x,y] of [[across,2,0],[down,0,2]]){
     const s=dx*axis.x+dy*axis.y>0?1:-1;
     if(Math.hypot(dx-2*s*axis.x,dy-2*s*axis.y)>.17*u.d)continue;
     if(around[i].some(e=>e.dx===x*s/2&&e.dy===y*s/2)||around[j].some(e=>e.dx===-x*s/2&&e.dy===-y*s/2))continue;
     around[i].push({id:j,dx:x*s,dy:y*s,error:.4});
     around[j].push({id:i,dx:-x*s,dy:-y*s,error:.4});
    }
   }
  }
  for(const links of around)links.sort((a,b)=>a.error-b.error);
  const visited=new Set();
  for(let i=0;i<points.length;i++){
   if(visited.has(i)||!around[i].length)continue;
   visited.add(i);
   const cells=[{id:i,x:0,y:0}],taken=new Set(['0,0']);
   let error=0;
   for(const cell of cells)for(const edge of around[cell.id]){
    if(visited.has(edge.id))continue;
    const x=cell.x+edge.dx,y=cell.y+edge.dy;
    if(taken.has(key(x,y)))continue;
    taken.add(key(x,y));visited.add(edge.id);
    cells.push({id:edge.id,x,y});
    error+=edge.error;
   }
   if(cells.length<4||cells.length>22)continue;
   found.push({cells,across,down,points,error});
  }
 }
 return found;
}

// Preserve the aspect ratio for narrow letters even after normalizing the
// ink to a 16 by 16 descriptor. A small box filter tolerates camera blur.
const side=16;
function describe(pixels){
 let l=size,t=size,r=-1,b=-1;
 for(let i=0;i<pixels.length;i++){
  if(pixels[i]>=128)continue;
  const x=i%size,y=Math.floor(i/size);
  if(x<l)l=x;if(x>r)r=x;if(y<t)t=y;if(y>b)b=y;
 }
 const w=r-l+1,h=b-t+1;
 if(w<3||h<3||Math.max(w,h)<size*.25)return null;
 const bins=new Float32Array(side*side);
 for(let y=0;y<side*3;y++){
  const row=(t+Math.floor((y+.5)*h/(side*3)))*size;
  for(let x=0;x<side*3;x++){
   const pixel=pixels[row+l+Math.floor((x+.5)*w/(side*3))];
   if(pixel<128)bins[Math.floor(y/3)*side+Math.floor(x/3)]+=1/9;
  }
 }
 return {aspect:Math.log(w/h),bins};
}
function rotate({bins,aspect}){
 const next=new Float32Array(bins.length);
 for(let i=0;i<bins.length;i++)next[i%side*side+(side-1-Math.floor(i/side))]=bins[i];
 return {bins:next,aspect:-aspect};
}

// Generate reference shapes once, with installed fonts and no network access.
export function makeTemplates(canvas){
 canvas.width=canvas.height=size;
 const ctx=canvas.getContext('2d',{willReadFrequently:true}),templates=[];
 ctx.textAlign='center';ctx.textBaseline='middle';
 for(const font of ['bold 43px Arial','43px Arial','bold 43px Verdana','bold 43px serif','bold 43px system-ui']){
  ctx.font=font;
  for(const letter of 'ABCDEFGHIJKLMNOPRSTUVWXYZ'){
   ctx.fillStyle='white';ctx.fillRect(0,0,size,size);
   ctx.fillStyle='black';ctx.fillText(letter,size/2,size/2);
   const shape=describe(luminance(ctx.getImageData(0,0,size,size)));
   if(shape)templates.push({letter,...shape});
  }
 }
 return templates;
}
function match(shape,templates){
 if(!shape)return {letter:'',uncertain:true,error:.3};
 // A sans-serif I can be only a few pixels wide. Counteract a slight
 // tilt of that individual die, which otherwise distorts its whole mask.
 if(shape.aspect<Math.log(.36)){
  const density=shape.bins.reduce((sum,n)=>sum+n,0)/shape.bins.length;
  if(density>.48&&(shape.aspect<Math.log(.32)||density>.65)){
   const error=(1-density)*.18;
   return {letter:'I',options:[{letter:'I',error}],uncertain:density<.62,error};
  }
 }
 const scores=new Map();
 for(const sample of templates){
  let distance=.09*Math.abs(sample.aspect-shape.aspect);
  if(distance>.3)continue;
  let sum=0;
  for(let j=0;j<shape.bins.length;j++){
   const diff=sample.bins[j]-shape.bins[j];
   sum+=diff*diff;
  }
  distance+=sum/shape.bins.length;
  if(distance<(scores.get(sample.letter)??Infinity))scores.set(sample.letter,distance);
 }
 const options=[...scores].sort((a,b)=>a[1]-b[1]).slice(0,5).map(([letter,error])=>({letter,error}));
 const [{letter,error}={letter:'',error:.3},runner]=options;
 if(error>.21)return {letter:'',uncertain:true,error:.3};
 return {letter,error,options,uncertain:error>.12||!!runner&&runner.error-error<.025};
}

// Sample the connected ink itself. Text on the sides of adjacent dice and
// cast shadows can otherwise become part of the letter.
function glyph(point,u,v,w){
 const {ink,x:cx,y:cy}=point;
 const det=u.x*v.y-u.y*v.x;
 let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
 for(const index of ink){
  const dx=index%w-cx,dy=Math.floor(index/w)-cy;
  const x=(dx*v.y-dy*v.x)/det,y=(dy*u.x-dx*u.y)/det;
  l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
 }
 const width=r-l,height=b-t;
 const span=Math.max(width,height);
 if(span>.90||span<.26||Math.min(width,height)<.075)return null;
 const bins=new Float32Array(side*side);
 for(const index of ink){
  const dx=index%w-cx,dy=Math.floor(index/w)-cy;
  const x=Math.max(0,Math.min(side-1,((dx*v.y-dy*v.x)/det-l)/width*side-.5));
  const y=Math.max(0,Math.min(side-1,((dy*u.x-dx*u.y)/det-t)/height*side-.5));
  const ix=Math.floor(x),iy=Math.floor(y),fracX=x-ix,fracY=y-iy;
  bins[iy*side+ix]+=(1-fracX)*(1-fracY);
  if(ix+1<side)bins[iy*side+ix+1]+=fracX*(1-fracY);
  if(iy+1<side)bins[(iy+1)*side+ix]+=(1-fracX)*fracY;
  if(iy+1<side&&ix+1<side)bins[(iy+1)*side+ix+1]+=fracX*fracY;
 }
 const density=side**2/(width*height*det);
 for(let i=0;i<bins.length;i++)bins[i]=Math.min(1,bins[i]*density);
 return {aspect:Math.log(width/height),bins,width,height};
}

// A damaged or broken mark can split into fragments too small to detect.
// Show a blank only where there is actual ink between two adjacent runs.
function damagedCells(cells,points,u,v,gray,w){
 const byCell=new Map(cells.map(({x,y,id})=>[key(x,y),points[id]]));
 const blanks=[];
 for(const {x,y,id} of cells)for(const [dx,dy] of [[1,0],[0,1]]){
  if(byCell.has(key(x+dx,y+dy)))continue;
  const a=points[id],b=byCell.get(key(x+2*dx,y+2*dy));
  if(!b)continue;
  const cx=(a.x+b.x)/2,cy=(a.y+b.y)/2;
  let min=255,max=0;
  for(let j=-5;j<=5;j++)for(let i=-5;i<=5;i++){
   const px=Math.round(cx+(u.x*i+v.x*j)/20),py=Math.round(cy+(u.y*i+v.y*j)/20);
   if(px<0||px>=w||py<0||py*w>=gray.length)continue;
   const value=gray[py*w+px];
   min=Math.min(min,value);max=Math.max(max,value);
  }
  if(max-min<80)continue;
  blanks.push({x:x+dx,y:y+dy});
  byCell.set(key(x+dx,y+dy),null);
 }
 return blanks;
}

// Re-estimate face directions using the closest neighboring pairs. In a
// perspective view the near end of a word is wider than the far end.
function localBasis({cells,points,across,down}){
 const edges=[];
 for(let i=0;i<cells.length;i++)for(let j=i+1;j<cells.length;j++){
  const a=cells[i],b=cells[j];
  const dx=b.x-a.x,dy=b.y-a.y;
  if(Math.abs(dx)+Math.abs(dy)!==1)continue;
  const origin=points[a.id],target=points[b.id];
  const x=(target.x-origin.x)*(dx+dy),y=(target.y-origin.y)*(dx+dy);
  const axis=dx?across:down;
  if(Math.hypot(x-axis.x,y-axis.y)>.30*Math.hypot(axis.x,axis.y))continue;
  edges.push({axis,x,y,cx:a.x+dx/2,cy:a.y+dy/2});
 }
 return (cell,axis)=>{
  let weight=1,x=axis.x,y=axis.y;
  for(const edge of edges){
   if(edge.axis!==axis)continue;
   const f=1/(.5+(cell.x-edge.cx)**2+(cell.y-edge.cy)**2);
   weight+=f;x+=edge.x*f;y+=edge.y*f;
  }
  return {x:x/weight,y:y/weight};
 };
}

function recognize(grid,templates,w,gray){
 const {cells,across,down,points}=grid;
 const blanks=cells.length<12?damagedCells(cells,points,across,down,gray,w):[];
 const local=localBasis(grid);
 const shapes=cells.map(cell=>glyph(points[cell.id],local(cell,across),local(cell,down),w));
 // A ring around the ink estimates the face color. Exclude marks on
 // much darker side faces or on the table, accounting for inverted dice.
 const light=cells.map(({id})=>{
  const {x,y}=points[id],ring=[];
  for(let j=0;j<24;j++){
   const a=Math.cos(j*Math.PI/12)*.37,b=Math.sin(j*Math.PI/12)*.37;
   const px=Math.round(x+across.x*a+down.x*b),py=Math.round(y+across.y*a+down.y*b);
   if(px>=0&&px<w&&py>=0&&py*w<gray.length)ring.push(gray[py*w+px]);
  }
  if(!ring.length)return 0;
  const level=ring.sort((a,b)=>a-b)[Math.floor(ring.length/2)];
  return points[id].polarity===1?255-level:level;
 });
 const mid=[...light].sort((a,b)=>a-b)[Math.floor(light.length/2)];
 const guesses=[],upright=shapes.slice();
 for(let n=0;n<4;n++){
  const a=n*quarter,c=Math.round(Math.cos(a)),s=Math.round(Math.sin(a));
  let score=-grid.error*.025;
  const tiles=blanks.map(({x,y})=>({x:x*c-y*s,y:x*s+y*c,letter:'',uncertain:true,options:[]}));
  for(const [i,{x,y}] of cells.entries()){
   const shape=shapes[i];
   if(!shape||Math.abs(light[i]-mid)>42)continue;
   if(n)upright[i]=rotate(upright[i]);
   const height=n%2?shape.width:shape.height;
   if(height<.29||height>.74)continue;
   const {letter,uncertain,error,options}=match(upright[i],templates);
   score+=.20-error;
   tiles.push({x:x*c-y*s,y:x*s+y*c,letter,uncertain,options});
  }
  if(tiles.length<4)continue;
  score-=Math.abs(12-tiles.length)*.07;
  const left=Math.min(...tiles.map(t=>t.x)),top=Math.min(...tiles.map(t=>t.y));
  for(const tile of tiles){tile.x-=left;tile.y-=top}
  tiles.sort((a,b)=>a.y-b.y||a.x-b.x);
  const rotation=Math.round((n-Math.atan2(across.y,across.x)/quarter+4)%4)%4*90;
  guesses.push({tiles,score,rotation});
 }
 return guesses;
}

function candidates(imageData,templates){
 const {width:w,height:h}=imageData,gray=luminance(imageData);
 const local=contrast(gray,w,h),out=[];
 const min=Math.max(8,Math.round(Math.max(w,h)/65));
 const dark=components(local,w,h,-1,32,min);
 const light=components(local,w,h,1,32,min);
 const evaluate=(groups,gaps)=>{
  const priority=g=>Math.abs(12-g.cells.length)+g.error;
  const proposals=groups.flatMap(group=>grids(group,gaps)).sort((a,b)=>priority(a)-priority(b));
  for(const grid of proposals.slice(0,20))out.push(...recognize(grid,templates,w,gray));
  out.sort((a,b)=>b.score-a.score);
 };
 evaluate([dark,light],false);
 // The second pass also allows a one-cell gap or a mix of light and dark dice.
 if((dark.length||light.length)&&(!out.length||out[0].tiles.length<12)){
  const mixed=[...dark,...light].sort((a,b)=>b.span-a.span).slice(0,96);
  evaluate([dark,light,mixed],true);
 }
 return out;
}

// Never force an incomplete or extra-die photo into a dictionary match.
// Only send close visual contenders to the word worker, never the pixels.
export function readPhoto(imageData,templates){
 const readings=candidates(imageData,templates);
 const best=readings[0];
 if(!best||best.score<=0)return {tiles:[],rotation:0,guesses:[]};
 const tiles=best.tiles.map(({x,y,letter,uncertain})=>({x,y,letter,uncertain}));
 const guesses=tiles.length===12?readings.filter(g=>g.tiles.length===12&&g.score>=best.score-.12).slice(0,8):[];
 return {tiles,rotation:best.rotation,guesses};
}
