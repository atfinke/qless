import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gridPoints,timeLabel,tileLayout} from '../dist/share.mjs';

const rect={x:68,y:211,width:1064,height:808};
const board=cols=>[...'TREETREETREE'].map((letter,i)=>({letter,x:60*(i%cols),y:60*Math.floor(i/cols)}));

test('share layout fits tall, wide and compact boards without changing letters or orientation',()=>{
 for(const cols of [1,3,4,12]){
  const dice=board(cols),tiles=tileLayout(dice,rect);
  const step=Math.min(rect.width/cols,rect.height/(12/cols));
  assert.deepEqual(tiles.map(t=>t.letter),dice.map(d=>d.letter));
  for(const [i,t] of tiles.entries()){
   assert.ok(t.x-t.size/2>=rect.x&&t.x+t.size/2<=rect.x+rect.width);
   assert.ok(t.y-t.size/2>=rect.y&&t.y+t.size/2<=rect.y+rect.height);
   assert.ok(Math.abs(t.x-tiles[0].x-(i%cols)*step)<1e-8);
   assert.ok(Math.abs(t.y-tiles[0].y-Math.floor(i/cols)*step)<1e-8);
  }
  assert.equal(tiles[0].x+tiles.at(-1).x,2*rect.x+rect.width);
  assert.equal(tiles[0].y+tiles.at(-1).y,2*rect.y+rect.height);
 }
});

test('share layout preserves interior spaces and ignores grid translation and private metadata',()=>{
 const dice=board(4);
 dice[1].y=-60;
 dice[1].name='Guest';
 const moved=dice.map(d=>({...d,x:d.x-420,y:d.y+120}));
 const tiles=tileLayout(dice,rect);
 assert.deepEqual(tileLayout(moved,rect),tiles);
 assert.equal(tiles[5].y-tiles[1].y,2*(tiles[4].y-tiles[0].y));
 assert.ok(!('name' in tiles[1]));
});

test('saved and shared grids continue through die centers and gaps at any fitted scale',()=>{
 for(const frame of [rect,{x:38,y:38,width:824,height:584}]){
  for(const cols of [1,3,4,12]){
   const dice=board(cols);
   const gap=dice.splice(5,1)[0];
   const tiles=tileLayout(dice,frame);
   const dots=[...gridPoints(tiles.at(-1),frame)];
   const near=(a,b)=>Math.abs(a-b)<1e-8;
   for(const {x,y} of tileLayout([...dice,gap],frame)){
    assert.ok(dots.some(([dx,dy])=>near(x,dx)&&near(y,dy)));
   }
   const step=Math.min(frame.width/cols,frame.height/(12/cols));
   for(const [x,y] of dots){
    assert.ok(x>=frame.x&&x<=frame.x+frame.width&&y>=frame.y&&y<=frame.y+frame.height);
    for(const delta of [x-tiles[0].x,y-tiles[0].y])assert.ok(near(delta/step,Math.round(delta/step)));
   }
  }
 }
});

test('live grid projects empty cells across a panned, fractional viewport without rounding drift',()=>{
 for(const [width,height,scale] of [[390,655,378/540],[1280,680,1],[844,270,258/420]]){
  const camera={x:width/2-90*scale,y:height/2+30*scale,step:60*scale};
  const dots=[...gridPoints(camera,{x:0,y:0,width,height})];
  for(let col=-2;col<=5;col++)for(let row=-3;row<=2;row++){
   const x=width/2+(col*60-90)*scale,y=height/2+(row*60+30)*scale;
   assert.ok(dots.some(([dx,dy])=>Math.hypot(x-dx,y-dy)<1e-8));
  }
 }
});

test('share time distinguishes an untimed or unavailable solution from zero elapsed',()=>{
 for(const t of [null,undefined,NaN,-1,Infinity])assert.equal(timeLabel(t),'');
 assert.equal(timeLabel(0),'00:00');
 assert.equal(timeLabel(31999),'00:31');
 assert.equal(timeLabel(3690000),'1:01:30');
});
