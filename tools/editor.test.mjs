import {test} from 'node:test';
import assert from 'node:assert/strict';
import {moveTile,turn,frameFor,inspectBoard,checkImport} from '../dist/editor.mjs';
import {arrangementKey} from '../dist/rules.mjs';
import {readFileSync} from 'node:fs';

const tiles=['.....S','.....K','SNOWBALL','.....T','.....E'].flatMap((row,y)=>
 [...row].flatMap((letter,x)=>letter==='.'?[]:[{letter,x,y}]));
const dictionary=new Set(readFileSync(new URL('../examples/wordlist.txt',import.meta.url),'utf8').trim().split(/\s+/));
const check=board=>checkImport(board,async words=>new Set(words.filter(word=>dictionary.has(word))));

test('confirm only a possible connected roll with valid words, never a guess for a missing die',async()=>{
 for(const [input,error] of [
  [[],/Tap/],[tiles.slice(1),/last die/],[tiles.concat({x:0,y:0,letter:'S'}),/extra die/],
  [[...tiles.slice(1),{...tiles[1]}],/overlap/],
  [tiles.map(t=>t.letter==='E'?{...t,letter:''}:t),/missing letters/],
  [tiles.map(t=>t.letter==='E'?{...t,letter:'Q'}:t),/don’t match/],
  [moveTile(tiles,tiles.at(-1),{x:1,y:1}),/3 letters/],
  [moveTile(tiles,tiles.at(-1),{x:8,y:4}),/Connect/],
  [moveTile(tiles,{x:0,y:2},{x:1,y:2}),/NSOWBALL/]
 ]){
  const result=await check(input);
  assert.match(result.message,error);
  assert(!result.board);
 }
 const checked=await check(tiles);
 assert.deepEqual(checked.words,['SKATE','SNOWBALL']);
 assert.equal(arrangementKey(checked.board),arrangementKey(tiles,1));
});

test('moving, swapping or rotating corrections preserves each original die and its confidence',()=>{
 const original=tiles.map(t=>({...t,uncertain:t.letter==='E'}));
 const swapped=moveTile(original,tiles[0],tiles.at(-1));
 assert.equal(swapped.length,12);
 assert.equal(swapped[0].letter,'S');
 assert.equal(swapped[0].y,4);
 assert(swapped.at(-1).uncertain);
 assert.deepEqual(moveTile(swapped,tiles[0],tiles.at(-1)),original);
 let rotated=original;
 for(let i=0;i<4;i++)rotated=rotated.map(turn);
 assert.deepEqual(rotated,original);
 assert.deepEqual(inspectBoard(rotated).words,['SKATE','SNOWBALL']);
});

test('the next cell remains reachable at every edge while entering a long word',()=>{
 for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
  const row=[];
  let prior=frameFor(row);
  for(let i=0;i<12;i++){
   row.push({x:i*dx,y:i*dy,letter:'A'});
   const {x,y,rows,cols}=prior=frameFor(row,prior);
   for(const p of row){
    assert(p.x>x&&p.x<x+cols-1);
    assert(p.y>y&&p.y<y+rows-1);
   }
   assert.deepEqual(frameFor(row,prior),prior);
  }
 }
});
