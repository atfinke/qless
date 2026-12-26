import {test} from 'node:test';
import assert from 'node:assert/strict';
import {wordsOnBoard} from '../dist/rules.mjs';
import {localDB} from './local-db.mjs';

function layout(...rows){
 return rows.flatMap((row,y)=>[...row].flatMap((letter,x)=>
  letter==='.'?[]:[{letter,x:x*60,y:y*60}]));
}

const crossedPair=layout('.....H','.H..FI','JERKED','.M..M.');

test('two letters touching across longer words prevent a win in both orientations',()=>{
 const across=wordsOnBoard(crossedPair);
 assert.equal(across.complete,false);
 assert.deepEqual(across.shortRuns,[{word:'FI',x:4,y:1,label:'Across'}]);
 assert.deepEqual(across.words.map(w=>w.word),['HID','HEM','FEM','JERKED']);
 const down=wordsOnBoard(crossedPair.map(({x,y,letter})=>({x:y,y:x,letter})));
 assert.equal(down.complete,false);
 assert.deepEqual(down.shortRuns,[{word:'FI',x:1,y:4,label:'Down'}]);
});

test('valid crossings produce only maximal words, not internal pairs or perpendicular singletons',()=>{
 const result=wordsOnBoard(layout('.....M','.....I','.C...R','BOGGLE','.W...S'));
 assert.equal(result.complete,true);
 assert.deepEqual(result.shortRuns,[]);
 assert.deepEqual(result.words.map(w=>w.word),['MIRES','COW','BOGGLE']);
});

test('pairs are reported even when no full word exists',()=>{
 const result=wordsOnBoard(layout('FI','AT'));
 assert.equal(result.complete,false);
 assert.deepEqual(result.words,[]);
 assert.deepEqual(result.shortRuns.map(run=>run.word).sort(),['AT','FA','FI','IT']);
});

test('disconnected groups, uncovered dice and overlaps remain invalid',()=>{
 assert.equal(wordsOnBoard(layout('FLIGHT','','FOREST')).complete,false);
 assert.equal(wordsOnBoard(layout('CAT..S')).complete,false);
 assert.equal(wordsOnBoard([...layout('CAT'),...layout('DOG')]).overlap,true);
});

test('the built Worker rejects a fresh room where two legal words touch at a short run',async()=>{
 const {default:worker}=await import('../dist/server/index.js');
 // Both words are in examples/wordlist.txt. Only the vertical TF makes this fail.
 const cells=layout('FLIGHT','.....FOREST');
 const board=[...'LFRFGSHTTOIE'].map((letter,id)=>{
  const index=cells.findIndex(cell=>cell.letter===letter);
  assert.notEqual(index,-1);
  return {...cells.splice(index,1)[0],id};
 });
 const request=new Request('https://example.test/api/room',{
  method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({op:'create',board})
 });
 const response=await worker.fetch(request,{DB:localDB()});
 assert.equal(response.status,200);
 const room=await response.json();
 assert.equal(room.solvedAt,null);
 assert.deepEqual(room.wins,[]);
});
