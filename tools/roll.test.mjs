import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pairFaces,toss} from '../dist/roll.mjs';
import {faces} from '../dist/dice.mjs';

test('reroll untangles crossing paths without changing either game',()=>{
 const old=faces.map(([letter],i)=>({letter,x:(i%4)*60,y:Math.floor(i/4)*60}));
 const next=old.map((_,i)=>({x:(3-i%4)*60+10,y:(2-Math.floor(i/4))*60-10,letter:faces[i][2]}));
 const saved=structuredClone([old,next]);
 const paired=pairFaces(old,next);
 assert.deepEqual([old,next],saved);
 assert.equal(new Set(paired).size,12);
 paired.forEach((p,i)=>assert.equal(p,old[11-i]));
});

test('reroll starts in the old camera and finishes on the new grid, including zoom changes',()=>{
 const from={x:129.5,y:224.25},to={x:220.5,y:315.5};
 for(const ratio of [.625,1,1.5]){
  const {body}=toss(from,to,40,ratio);
  assert.equal(body[0].transform,'translate3d(109.5px,204.25px,0) rotateZ(0deg) scale('+ratio+','+ratio+')');
  assert.equal(body.at(-1).transform,'translate3d(200.5px,295.5px,0) rotateZ(0deg) scale(1,1)');
  for(const [i,f] of body.entries()){
   assert.deepEqual(Object.keys(f).sort(),['offset','transform']);
   if(i)assert(f.offset>body[i-1].offset);
  }
 }
});

test('both letters stay opaque as the die turns and the new face settles before the rebound',()=>{
 const from={x:80,y:85};
 const {body,front,next}=toss(from,from,54,1);
 const scale=f=>Number(f.transform.slice(7,-1));
 for(const [i,f] of front.entries()){
  assert(!('opacity' in f));
  assert(!('opacity' in next[i]));
  assert.equal(f.offset,next[i].offset);
  assert(Math.abs(scale(f)+scale(next[i])-1)<.002);
  if(i){
   assert(scale(f)<=scale(front[i-1]));
   assert(scale(next[i])>=scale(next[i-1]));
  }
 }
 assert.equal(scale(front[0]),1);
 assert(scale(front.at(-2))<.002);
 assert.equal(scale(next.at(-2)),1);
 assert(next.at(-2).offset<body.at(-2).offset);
});
