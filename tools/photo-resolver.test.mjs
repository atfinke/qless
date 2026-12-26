import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveRoll} from '../dist/photo-resolver.mjs';

const rows=['.....S','.....K','SNOWBALL','.....T','.....E'];
const tiles=rows.flatMap((row,y)=>[...row].flatMap((letter,x)=>
 letter==='.'?[]:[{x,y,letter,uncertain:false,options:[{letter,error:.04}]}]));
const words=new Set(['SNOWBALL','SKATE']);
const guess=(tiles,score=2)=>({tiles,rotation:90,score});
function vary(board,original,letters,errors){
 return board.map(t=>t.letter!==original?t:{
  ...t,letter:letters[0]||'',uncertain:true,
  options:[...letters].map((letter,i)=>({letter,error:errors[i]}))
 });
}

test('use crossing words and a distinct die per cell to settle close letters',()=>{
 // SLATE fits the dictionary but this roll cannot supply a third L.
 const first=vary(tiles,'K','LK',[.092,.11]);
 const both=vary(first,'A','EA',[.105,.11]);
 const original=structuredClone(both);
 const dict=new Set([...words,'SLATE','SKETE']);
 const result=resolveRoll([guess(both)],dict);
 assert.deepEqual(result.tiles,tiles.map(({x,y,letter})=>({x,y,letter,uncertain:false})));
 assert.equal(result.rotation,90);
 assert.deepEqual(both,original);
});

test('when two real rolls are close, keep the better read and flag only disputed cells',()=>{
 const board=vary(vary(tiles,'K','KP',[.081,.087]),'B','BF',[.098,.105]);
 const result=resolveRoll([guess(board)],new Set([...words,'SPATE','SNOWFALL']));
 assert.deepEqual(result.tiles.filter(t=>t.uncertain).map(t=>t.letter),['K','B']);
 assert.equal(result.score,2);
});

test('do not invent letters or override strong visual evidence to make a word',()=>{
 const far=vary(tiles,'B','RB',[.03,.18]);
 const blank=vary(tiles,'A','',[]);
 const missing=tiles.slice(1);
 const extra=[...tiles,{x:1,y:0,letter:'B'}];
 const overlap=[...missing,missing[0]];
 for(const board of [far,blank,missing,extra,overlap])assert.equal(resolveRoll([guess(board)],words),null);
 assert.equal(resolveRoll([guess(tiles)],new Set(['SKATE'])),null);
});

test('prefer the unmodified board over a much less certain repair with similar geometry',()=>{
 const repair=guess(vary(tiles,'B','RB',[.09,.118]),2.005);
 const exact={...guess(tiles),rotation:180};
 const result=resolveRoll([repair,exact],words);
 assert.equal(result.rotation,180);
 assert(!result.tiles.some(t=>t.uncertain));
});

test('consider close, different readings from separate detection passes',()=>{
 const first=guess(tiles);
 const second=guess(vary(tiles,'B','F',[.065]).reverse(),1.99);
 const result=resolveRoll([first,second],new Set([...words,'SNOWFALL']));
 assert.deepEqual(result.tiles.filter(t=>t.uncertain).map(t=>t.letter),['B']);
});

test('bound the number of changes even when a dictionary completion exists',()=>{
 let board=tiles;
 for(const letter of 'KNB')board=vary(board,letter,'R'+letter,[.084,.095]);
 assert(resolveRoll([guess(board)],words));
 assert.equal(resolveRoll([guess(vary(board,'E','RE',[.09,.102]))],words),null);
});

test('a very weak visual match still needs review even when uniquely spelled',()=>{
 const board=vary(tiles,'K','K',[.19]);
 const result=resolveRoll([guess(board)],words);
 assert.deepEqual(result.tiles.filter(t=>t.uncertain).map(t=>t.letter),['K']);
});
