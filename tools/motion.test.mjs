import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../dist/index.html',import.meta.url),'utf8');
const code=html.slice(html.indexOf('function smoothAxis'),html.indexOf('function stepRemotePose'));
const sample=new Function('const cap=(v,min,max)=>Math.max(min,Math.min(v,max));'+code+'return sampleTrack;')();
test('cubic interpolation stays between adjacent observations on irregular delivery and reversals',()=>{
 const track=[{t:10,cursor:[0,0,0]},{t:110,cursor:[4,2,1]},{t:290,cursor:[7,1,1]},{t:360,cursor:[3,4,0]}];
 for(let i=0;i<track.length-1;i++){
  const a=track[i],b=track[i+1];
  assert.deepEqual(sample(track,a.t,'cursor'),a.cursor);
  for(let t=a.t;t<b.t;t++){
   sample(track,t,'cursor').forEach((x,k)=>assert(x>=Math.min(a.cursor[k],b.cursor[k])-1e-12&&x<=Math.max(a.cursor[k],b.cursor[k])+1e-12));
  }
 }
 assert.deepEqual(sample(track,700,'cursor'),track.at(-1).cursor);
});
test('a held die identity never blends into another die',()=>{
 const a={t:0,pose:[0,3,2,9,4,.8]},b={t:100,pose:[9,4,2,5,6,.7]};
 assert.deepEqual(sample([a,b],55,'pose'),a.pose);
 assert.deepEqual(sample([a,b],100,'pose'),b.pose);
});
test('local easing covers equal distance in equal time at 60 and 120 Hz',()=>{
 const [,callback]=html.match(/const frameGain=(.*);/);
 const gain=new Function('return '+callback)();
 const steps=hz=>{let x=0;for(let n=0;n<hz/5;n++)x+=(100-x)*gain(.39,1000/hz);return x};
 assert(Math.abs(steps(60)-steps(120))<1e-10);
});
test('a moving die preserves velocity when its target changes',()=>{
 const start=html.indexOf('function spring('),end=html.indexOf('function steer(',start);
 const spring=new Function(html.slice(start,end)+'return spring;')();
 const [x,v]=spring(20,230,0,1/120,28);
 assert(x>20&&v<230,'a reversal changes acceleration, not instantaneous direction');
 let position=x,velocity=v;
 for(let j=0;j<120;j++)[position,velocity]=spring(position,velocity,0,1/120,28);
 assert(Math.abs(position)<.01&&Math.abs(velocity)<.01);
});
test('a lifted tile keeps its screen position and velocity when the grid pans or zooms underneath',()=>{
 const code=html.slice(html.indexOf('function rebasePose('),html.indexOf('table.onpointerdown='));
 const rebase=new Function(code+'return rebasePose;')();
 const pose=[249.3,128.2,-6,12,.83],v=[410,180,-5,1,2];
 const start={x:30,y:0,scale:390/540};
 const project=({x,y,scale})=>[
  (pose[0]-x)*scale,(pose[1]-y-8*pose[4])*scale,
  v[0]*scale,(v[1]-8*v[4])*scale
 ];
 const expected=project(start);
 let from=start;
 for(const to of [{...start,x:63.69},{x:70,y:-12,scale:.62},start]){
  rebase(pose,from,to,v);
  project(to).forEach((value,i)=>assert(Math.abs(value-expected[i])<1e-9));
  assert.deepEqual(pose.slice(2),[-6,12,.83]);
  from=to;
 }
});
test('first remote sample starts from the displayed tile and continues toward the pointer',()=>{
 const a=html.slice(html.indexOf('function spring('),html.indexOf('function steer('));
 const b=html.slice(html.indexOf('function stepRemotePose('),html.indexOf('let networkFrame'));
 const step=new Function(a+b+'return stepRemotePose;')();
 const target=[130,55,19,13,1],initial=[0,0,0,0,0];
 let [p,v,busy]=step(initial,initial,target,1/120,false);
 assert(busy&&p[0]>0&&p[0]<4,'the first frame must not jump to an advanced packet');
 const first=p;
 [p,v]=step(p,v,target,1/120,false);
 assert(p[0]>first[0]&&p[3]>first[3]);
 for(let i=0;i<150;i++)[p,v,busy]=step(p,v,target,1/120,false);
 assert.deepEqual(p,target);assert(!busy);
});
test('the celebration rises from both sides and stays scaled to the board',()=>{
 const a=html.indexOf('function boardConfetti('),b=html.indexOf('function stopConfetti(',a);
 const emit=new Function(html.slice(a,b)+'return boardConfetti;')();
 for(const [w,h] of [[260,128],[400,242]]){
  for(const seed of [0,.5,.999]){
   const pieces=emit(w,h,['#fff'],()=>seed);
   assert.equal(pieces.filter(p=>p.x<w/2).length,pieces.length/2);
   for(const p of pieces){
    assert(p.x>w/2?p.vx<0:p.vx>0);
    assert(p.y>h*.8&&p.vy<0);
    const apex=p.y-p.vy*p.vy/(2*p.gravity);
    assert(apex>=0&&apex<h*.6);
    assert(-2*p.vy/p.gravity+p.t<1.8);
   }
  }
 }
});

test('a buffered drag never takes a tile back from its new owner',()=>{
 const start=html.indexOf('function canRenderCarry(');
 const canRender=new Function(html.slice(start,html.indexOf('function stepRemotePose(',start))+'return canRenderCarry;')();
 assert(canRender(undefined,'A','A',true));
 assert(!canRender(undefined,'A','A',false));
 for(const prior of ['A','B']){
  assert(!canRender('B','A',prior,true));
  assert(canRender('B','B',prior,true));
 }
});

test('the broadcast cursor follows the same finger as its tile through multi-touch',()=>{
 const active=new Map();
 const source=html.slice(html.indexOf('function cursorPayload('),html.indexOf('function pokeRoom('));
 const payload=new Function('active','let cursorKey="",cursorStamp=0,cursorSeq=0,lastCursor=null;const cell=60,viewDrag=null;'+source+'return cursorPayload;')(active);
 const first={i:4,started:true,pose:[60,120,0,0,1],cursor:{x:1,y:2}};
 const second={i:9,started:true,pose:[-60,0,0,0,1],cursor:{x:-1,y:0}};
 active.set(1,first);active.set(2,second);
 const a=payload();
 assert.deepEqual([a.pose.i,a.x,a.y],[4,1,2]);
 first.dropping=true;
 const b=payload();
 assert.deepEqual([b.pose.i,b.x,b.y],[9,-1,0]);
 assert(b.seq>a.seq);
 second.dropping=true;
 assert.equal(payload(),null);
});

test('immediate mouse reuse during a delayed grab still commits both drops',async()=>{
 const {cell,cap,closest,dragPoint}=await import('../dist/board.mjs');
 const source=html.slice(html.indexOf('async function release(e)'),html.indexOf('table.onpointerup='));
 const board=[{id:0,x:0,y:0},{id:1,x:60,y:60}],active=new Map(),sent=[];
 const release=new Function('active','roomState','cell','cap','closest','dragPoint','act',`
  const boardLeft=0,boardTop=48,boardW=420,boardH=420,scale=1,originX=0,originY=0;
  const table={classList:{remove(){}},setAttribute(){}},dice=roomState.board,elements=dice.map(()=>table);
  function describeDie(i){return String(i)}
  function cancelAnimationFrame(){} function dropCell(i,x,y){return [x,y]}
  function landDie(){} function layout(){}
 `+source+'return release;')(active,{board},cell,cap,closest,dragPoint,action=>sent.push(action));
 let acknowledge;
 const claim=new Promise(resolve=>{acknowledge=resolve});
 function gesture(i){
  const pos=i*cell;
  active.set(1,{i,lease:'lease-'+i,started:true,claim,v:[0,0,0,0,0],
   x:210+pos,y:210+pos,ox:pos,oy:pos,view:{scale:1,x:0,y:0}});
  return release({pointerType:'mouse',pointerId:1,type:'pointerup',clientX:210+pos,clientY:48+210+2*cell});
 }
 const drops=[gesture(0),gesture(1)];
 acknowledge(true);
 await Promise.all(drops);
 assert.deepEqual(sent,[0,1].map(i=>({op:'drop',i,lease:'lease-'+i,x:i,y:2})));
 assert.equal(active.size,0);
});

test('synchronous landing reads the new cell without losing the original pose',async()=>{
 const {closest}=await import('../dist/board.mjs');
 const code=html.slice(html.indexOf('function localDrop('),html.indexOf('function applyView('));
 const dice=[{id:0,letter:'A',x:0,y:0},{id:1,letter:'B',x:60,y:0}];
 const elements=[{setAttribute(){}}];
 const drop=new Function('closest','dice','elements','landDie',`
  function describeDie(){} function layout(){} function save(){}
  `+code+'return localDrop;')(closest,dice,elements,(i,target)=>{
   assert.deepEqual([dice[i].x,dice[i].y],target);
   assert.deepEqual(elements[i]._render,[0,0,0,0,0]);
  });
 drop(0,-1,0);
 assert.equal(dice[0].x,-60);
});
