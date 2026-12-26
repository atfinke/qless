import assert from 'node:assert/strict';
import {test} from 'node:test';
import {cell,LIMIT} from '../dist/board.mjs';
import {assignDice,faces} from '../dist/dice.mjs';
import {wordsOnBoard} from '../dist/rules.mjs';
import worker from '../dist/server/index.js';
import {localDB} from './local-db.mjs';

// Assigning the first available die to B and both Ls would strand W.
const tiles=[
 ...[...'SNOWBALL'].map((letter,x)=>({letter,x,y:2})),
 ...[...'SKTE'].map((letter,i)=>({letter,x:5,y:[0,1,3,4][i]}))
];
const board=assignDice(tiles);
const other=board.map(d=>({...d,x:d.y,y:d.x}));
const host='a'.repeat(32),guest='b'.repeat(32),gameId='c'.repeat(32);
const imported={op:'save',mode:'physical',board,gameId,solvedAt:12345,elapsedMs:null};
const list={op:'list'};

test('a non-greedy match keeps each cell and assigns repeated letters to distinct dice',()=>{
 assert.equal(board.length,12);
 board.forEach(({id,x,y,letter},i)=>{
  assert.equal(id,i);
  assert(faces[id].includes(letter));
  assert(tiles.some(t=>t.letter===letter&&t.x*cell===x&&t.y*cell===y));
 });
 assert.deepEqual(wordsOnBoard(board).words.map(w=>w.word),['SKATE','SNOWBALL']);
 assert.deepEqual(assignDice(tiles.slice().reverse()),board);
 const moved=tiles.map(t=>({...t,x:t.x-5,y:t.y+1}));
 assert.deepEqual(assignDice(moved),board.map(d=>({...d,x:d.x-5*cell,y:d.y+cell})));
});

test('assignment rejects impossible dice, duplicate cells and uncorrected coordinates',()=>{
 for(const change of [{letter:'Q'},{letter:''},{letter:'LL'},{letter:3},{x:1},{y:.5},{x:LIMIT+1},{x:null}]){
  assert.equal(assignDice([{...tiles[0],...change},...tiles.slice(1)]),null);
 }
 for(const input of [null,tiles.slice(1),tiles.concat(tiles[0]),tiles.map(t=>({...t,letter:'E'}))]){
  assert.equal(assignDice(input),null);
 }
});

function setup(t){
 const DB=localDB();
 t.after(()=>DB.close());
 async function call(path,body,device=host,status=200){
  const req=new Request('https://example.test/api/'+path,{method:'POST',
   headers:{'Content-Type':'application/json','X-Qless-Device':device},body:JSON.stringify(body)});
  const res=await worker.fetch(req,{DB});
  const result=await res.json();
  assert.equal(res.status,status,result.error);
  return result;
 }
 return {DB,call};
}

test('history verifies the board, keeps only the untimed solution and deduplicates retries',async t=>{
 const {call,DB}=setup(t);
 const misspelled=board.map(d=>({...d,x:d.x===0?cell:d.x===cell?0:d.x}));
 const endAt=(x,y)=>board.map(d=>d.letter==='E'?{...d,x:x*cell,y:y*cell}:d);
 for(const change of [{elapsedMs:0},{elapsedMs:undefined},{board:misspelled},{board:board.slice(1)},
  {board:endAt(5,3)},{board:endAt(5,8)},{board:endAt(2,1)},{board:endAt(5,3.9)},
  {board:board.map(d=>d.id===0?{...d,letter:'Q'}:d)}]){
  await call('history',{...imported,...change},host,400);
 }
 await call('history',{...imported,photo:'raw image',words:['CLAIMED'],participants:['Stranger'],
  board:board.map(d=>({...d,metadata:'private'}))});
 await call('history',{...imported,solvedAt:23456});
 const {games}=await call('history',list);
 assert.equal(games.length,1);
 const [game]=games;
 assert.equal(game.mode,'physical');
 assert.equal(game.elapsedMs,null);
 assert.deepEqual(game.solutions,[{board,mode:'physical',elapsedMs:null,solvedAt:12345,
  words:['SKATE','SNOWBALL'],participants:[]}]);
 const row=await DB.prepare('SELECT detail FROM qsolutions').bind().first();
 assert.doesNotMatch(row.detail,/private|raw image|CLAIMED|Stranger/);
 assert.deepEqual((await call('history',list,guest)).games,[]);
 assert.deepEqual((await call('challenge',list)).challenges,[]);
});

test('a physical game cannot be overwritten or mixed with Solo or Together layouts',async t=>{
 const {call}=setup(t);
 await call('history',imported);
 for(const change of [{board:other},{mode:'solo'},{mode:'solo',board:other}]){
  await call('history',{...imported,...change},host,409);
 }
 await call('history',{...imported,mode:'solo'},guest);
 await call('history',imported,guest,409);
 // The room trigger writes all players together. A collision on one
 // device must never suppress the other player's earned solution.
 const friend='d'.repeat(32);
 const end=other.find(d=>d.letter==='E');
 const initial=other.map(d=>d===end?{...d,x:0,y:0}:d);
 const {code,round,token}=await call('room',{op:'create',gameId,board:initial});
 await call('room',{op:'join',code},friend);
 await call('room',{op:'grab',code,round,token,i:end.id});
 await call('room',{op:'drop',code,round,token,i:end.id,x:end.x/cell,y:end.y/cell});
 const [game]=(await call('history',list)).games;
 assert.equal(game.mode,'physical');
 assert.equal(game.solutions.length,1);
 assert.deepEqual(game.solutions[0].board,board);
 const [shared]=(await call('history',list,friend)).games;
 assert.equal(shared.mode,'together');
 assert.deepEqual(shared.solutions[0].board,other);
});

test('a shared import is private until a guest solves the same roll and only the guest gets a time',async t=>{
 const {call}=setup(t);
 await call('history',imported);
 const [game]=(await call('history',list)).games;
 const create={op:'create',mode:game.mode,board:game.solutions[0].board,name:'Alex',elapsedMs:null};
 await call('challenge',{...create,elapsedMs:1},host,400);
 const {code}=await call('challenge',create);
 const preview=await call('challenge',{op:'preview',code},guest);
 assert.deepEqual(preview,{name:'Alex',mode:'physical',elapsedMs:null,startedAt:null,solved:false});
 const opened=await call('challenge',{op:'open',code},guest);
 assert.deepEqual(opened,{...preview,createdAt:opened.createdAt,count:null});
 const [row]=(await call('challenge',list,guest)).challenges;
 assert.deepEqual(row,{name:'Alex',code,createdAt:opened.createdAt,elapsedMs:null,mode:'physical',
  status:'play',count:null,unseen:0,owner:false});
 const roll=await call('challenge',{op:'start',code},guest);
 assert.deepEqual(roll,{letters:game.letters,startedAt:roll.startedAt,serverNow:roll.serverNow});
 await call('challenge',{op:'compare',code},guest,403);
 const {solutions}=await call('challenge',{op:'submit',code,board:other,mode:'physical'},guest);
 assert.deepEqual(solutions[0].board,board);
 assert.equal(solutions[0].elapsedMs,null);
 assert.equal(solutions[0].mode,'physical');
 assert.deepEqual(solutions[1].board,other);
 assert.equal(solutions[1].mode,undefined);
 assert(Number.isSafeInteger(solutions[1].elapsedMs));
});
