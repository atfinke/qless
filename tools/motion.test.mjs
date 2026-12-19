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
test('confetti launches evenly from all four edges toward the board',()=>{
 const a=html.indexOf('function cornerConfetti('),b=html.indexOf('function celebrate(',a);
 const emit=new Function(html.slice(a,b)+'return cornerConfetti;')();
 for(const [w,h] of [[320,560],[1280,720]]){
  const quadrants=[0,0,0,0];
  for(const p of emit(w,h,['#fff'],()=>.5)){
   const right=p.x>w/2,bottom=p.y>h/2;
   quadrants[Number(right)+2*Number(bottom)]++;
   assert(Math.min(p.x,w-p.x)<20&&Math.min(p.y,h-p.y)<20);
   assert(right?p.vx<0:p.vx>0);
   assert(bottom?p.vy<0:p.vy>0);
  }
  assert(quadrants[0]>0&&quadrants.every(n=>n===quadrants[0]));
 }
});
