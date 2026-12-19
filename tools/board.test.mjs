import assert from 'node:assert/strict';
import test from 'node:test';
import {axisFrame, cell, dragAxis, closest} from '../dist/board.mjs';

test('dragging through the top edge creates a new reachable row with room above it',()=>{
 const size=420,scale=1,origin=0;
 const y=dragAxis(0,-207,3,size,scale,origin);
 assert.equal(y,-4);
 const frame=axisFrame([0,-2*cell,y*cell],7,0);
 assert.ok(frame.center-frame.size/2<y*cell-cell);
 assert.ok(frame.center+frame.size/2>cell);
});

test('the shared placement resolver skips occupied edge cells without changing the rest',()=>{
 const board=[{id:0,x:0,y:0},{id:1,x:0,y:-240},{id:2,x:0,y:-300}];
 assert.deepEqual(closest(board,0,0,-4),[-60,-240]);
 assert.equal(board[1].y,-240);
});
