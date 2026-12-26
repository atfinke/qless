import assert from 'node:assert/strict';
import test from 'node:test';
import {axisFrame, boardView, cell, dieSize, dragPoint, closest} from '../dist/board.mjs';

const drop=(...args)=>dragPoint(...args).map(value=>Math.round(value/cell)+0);
test('dragging through the top edge creates a new reachable row with room above it',()=>{
 const grab={ox:0,oy:0,x:210,y:210,view:{scale:1,x:0,y:0}};
 const [,y]=drop(grab,210,3,420,420);
 assert.equal(y,-4);
 const frame=axisFrame([0,-2*cell,y*cell],7);
 assert.ok(frame.center-frame.size/2<y*cell-cell);
 assert.ok(frame.center+frame.size/2>cell);
});

const area=(left,right,top,bottom)=>[
 {x:left*cell,y:top*cell},{x:right*cell,y:bottom*cell}
];

test('ordinary drops use the full visible table without chasing the newest letter',()=>{
 const portrait=boardView(area(-3,3,-2,2),402,620);
 assert.deepEqual(boardView(area(-2,3,-2,5),402,620,portrait),portrait);
 const landscape=boardView(area(-3,3,-2,2),844,270);
 assert.deepEqual(boardView(area(-3,8,-1,2),844,270,landscape),landscape);
});

test('use even the last full cell before moving the view or zooming out',()=>{
 const start=boardView(area(-3,3,-2,2),402,620);
 for(const board of [area(-3,4,-2,2),area(-4,3,-2,2),area(-4,4,-2,2)]){
  assert.deepEqual(boardView(board,402,620,start),start);
 }
 const grab={ox:0,oy:0,x:201,y:310,view:start};
 assert.deepEqual(drop(grab,391,310,402,620),[4,0]);
 assert.deepEqual(drop(grab,399,310,402,620),[5,0]);
});

test('place T three columns past I before filling the two gaps with G and H',()=>{
 const view={scale:390/540,x:30,y:0};
 // F L I occupy columns 0, 1 and 2. Pick T up near its top edge.
 const grab={ox:-120,oy:120,x:201-150*view.scale,y:310+120*view.scale-16,view};
 const board=[0,1,2].map(x=>({x:x*cell,y:0}));
 const [x,y]=drop(grab,398,294,402,620);
 assert.deepEqual(closest(board,3,x,y),[5*cell,0]);
 const after=boardView([...board,{x:x*cell,y:y*cell}],402,620,view);
 assert.deepEqual(drop(grab,398,294,402,620,after),[5,0]);
 // Dragging back follows the new grid. The spare cells are still usable.
 for(const col of [3,4]){
  const px=201+(col*cell-after.x)*after.scale;
  assert.deepEqual(drop(grab,px,294,402,620,after),[col,0]);
 }
});

test('a high grip can reach the top bezel while the actual die still fits',()=>{
 const grab={ox:0,oy:0,x:210,y:184,view:{scale:1,x:0,y:0}};
 assert.deepEqual(drop(grab,210,3,420,420),[0,-3]);
});

test('a deliberate edge push can extend any side even with no neighboring letters',()=>{
 const grab={ox:0,oy:0,x:210,y:210,view:{scale:1,x:0,y:0}};
 for(const x of [-3,0,3])for(const y of [-3,0,3]){
  assert.deepEqual(drop(grab,210+x*60,210+y*60,420,420),[x,y]);
  assert.deepEqual(drop(grab,210+x*69,210+y*69,420,420),[x+Math.sign(x),y+Math.sign(y)]);
 }
});

test('a clipped die brings just that edge a quarter cell inside and stays put on return',()=>{
 const start=boardView(area(-3,3,-2,2),402,620);
 const right=boardView(area(-2,5,-2,3),402,620,start);
 assert.equal(right.scale,start.scale);
 assert.equal(right.y,start.y);
 const gap=201/right.scale-(5*cell+dieSize/2-right.x);
 assert(Math.abs(gap-cell/4)<.001);
 assert.deepEqual(boardView(area(-2,3,-2,3),402,620,right),right);
 const up=boardView(area(-2,3,-7,2),402,620,right);
 assert.equal(up.x,right.x);
 assert(up.y<0&&up.y>-cell);
});

test('a fully visible cluster can stay off center even on a large table',()=>{
 const start=boardView(area(-2,2,-1,1),1212,812);
 assert.deepEqual(boardView(area(5,9,-1,2),1212,812,start),start);
});

test('expanding the board leaves room without zooming back and forth over one column',()=>{
 const start=boardView(area(-3,3,-2,2),402,620);
 const wide=boardView(area(-4,5,-2,2),402,620,start);
 assert(wide.scale<start.scale);
 const narrower=boardView(area(-4,4,-2,2),402,620,wide);
 assert.deepEqual(narrower,wide);
 assert.deepEqual(boardView(area(-4,5,-2,2),402,620,narrower),wide);
 assert.deepEqual(boardView(area(1,5,-2,2),402,620,wide),wide);
 assert.equal(boardView(area(-2,2,-2,2),402,620,wide).scale,start.scale);
});

test('the shared placement resolver skips occupied edge cells without changing the rest',()=>{
 const board=[{id:0,x:0,y:0},{id:1,x:0,y:-240},{id:2,x:0,y:-300}];
 assert.deepEqual(closest(board,0,0,-4),[-60,-240]);
 assert.equal(board[1].y,-240);
});
