import {test} from 'node:test';
import assert from 'node:assert/strict';
import {personalRecords,highlights} from '../dist/records.mjs';

function read(...rows){
 return rows.flatMap((row,y)=>[...row].flatMap((letter,x)=>letter==='.'?[]:[{x:x*60,y:y*60,letter}]));
}
const crossing=read('.....S','.....K','SNOWBALL','.....T','.....E');
const alternate=crossing.map(({letter,x,y})=>({letter,x:y,y:x}));
const three=read('..B','SKATES','N.L','O.L','W');
const four=read('..S','B.I.R','APPLE','L...D','L');
const repeat=read('.....D','DOLPHINS','I....G','G');
const solve=(board,solvedAt,elapsedMs=null,mode='solo')=>({board,solvedAt,elapsedMs,mode});
const game=(gameId,...solutions)=>({gameId,mode:solutions[0].mode,solutions});

test('empty and incomplete histories have no records',()=>{
 const empty={games:0,solutions:0,longest:null,fewest:null,twoWord:null,fastest:null,together:{games:0,solutions:0}};
 assert.deepEqual(personalRecords([]),empty);
 assert.deepEqual(personalRecords([game('a',solve(crossing.slice(1),100),solve(read('FLIGHT','','FOREST'),200))]),empty);
});

test('count across and down placements even if the saved word list merged repeats',()=>{
 const entry=game('a',{...solve(repeat,100),words:['DIG','DOLPHINS']});
 const records=personalRecords([entry]);
 assert.equal(records.longest.value,'DOLPHINS');
 assert.equal(records.fewest.value,3);
 assert.equal(records.twoWord,null);
 assert.equal(records.fastest,null);
});

test('a longer later layout can set word records while time belongs to the first solve',()=>{
 const early=solve(three,1000,500),late=solve(crossing,2000,100),third=solve(alternate,3000);
 const roll=game('a',late,early,third);
 const translated=early.board.map(tile=>({...tile,x:tile.x+60})).reverse();
 const records=personalRecords([roll,game('a',solve(translated,1000,500)),structuredClone(roll)]);
 assert.equal(records.games,1);
 assert.equal(records.solutions,3);
 assert.equal(records.fastest.solution,early);
 assert.equal(records.fastest.value,500);
 assert.equal(records.longest.value,'SNOWBALL');
 assert.equal(records.longest.game,roll);
 assert.equal(records.longest.solution,late);
 assert.equal(records.longest.ties,2);
 assert.equal(records.fewest.value,2);
 assert.equal(records.fewest.ties,2);
 assert.equal(records.twoWord.value,1);
 assert.deepEqual(records.twoWord.matches,[{game:roll,solution:late}]);
 assert.deepEqual(records.fewest.matches,[{game:roll,solution:late},{game:roll,solution:third}]);
});

test('earliest tied layout is shown first, even if the history page was delivered newest first',()=>{
 const a=game('a',solve(repeat,100,70)),b=game('b',solve(crossing,200,70)),c=game('c',solve(alternate,300,80));
 const records=personalRecords([c,b,a]);
 assert.equal(records.longest.value,'DOLPHINS');
 assert.equal(records.longest.ties,3);
 assert.equal(records.fastest.ties,2);
 assert.equal(records.fastest.game,a);
 assert.equal(records.twoWord.value,2);
 for(const [name,expected] of [['longest',[a,b,c]],['fastest',[a,b]],['twoWord',[b,c]],['fewest',[b,c]]])
  assert.deepEqual(records[name].matches.map(entry=>entry.game),expected);
});

test('cooperative layouts and challenges stay separate, physical layouts only earn word records',()=>{
 const solo=solve(three,10,5);
 const mixed=game('a',solve(crossing,20,null,'together'),solo);
 const coop=game('b',solve(crossing,30,1,'together'),solve(alternate,31,null,'together'));
 const invite=game('c',solve(crossing,40,2,'challenge'));
 const photo=game('d',solve(repeat,50,null,'physical'));
 const records=personalRecords([mixed,coop,invite,photo]);
 assert.deepEqual(records.together,{games:2,solutions:3});
 assert.equal(records.games,2);
 assert.equal(records.solutions,2);
 assert.equal(records.twoWord,null);
 assert.equal(records.longest.game,photo);
 assert.equal(records.fastest.solution,solo);
 assert.equal(personalRecords([game('p',solve(three,5,3,'physical'))]).fastest,null);
});

test('a later time cannot replace an untimed or cooperative first solve',()=>{
 for(const mode of ['solo','together']){
  const first=solve(three,100,null,mode);
  const records=personalRecords([game('a',first,solve(crossing,200,1))]);
  assert.equal(records.fastest,null);
 }
 assert.equal(personalRecords([game('b',solve(three,100,0))]).fastest.value,0);
});

test('first play sets quiet baselines, with a two-word solve still worth noting',()=>{
 assert.deepEqual(highlights([],'a',three,100,50),[]);
 assert.deepEqual(highlights([],'a',crossing,100,50),['Two-word solve']);
 assert.deepEqual(highlights([game('a',solve(crossing,100,50))],'a',alternate,200,null),['Two-word solve']);
});

test('a compact solution can beat a higher word count without a running timer',()=>{
 const previous=game('a',solve(four,100,null,'physical'));
 assert.deepEqual(highlights([previous],'b',three,200,40,false),['Longest word · SKATES','Fewest words · 3']);
});

test('highlight strict improvements once before or after sync and respect hidden times',()=>{
 const previous=game('a',solve(three,100,50));
 const current=game('b',solve(crossing,200,40));
 const badges=['Two-word solve','Longest word · SNOWBALL','Fastest solve'];
 for(const history of [[previous],[current,previous]]){
  assert.deepEqual(highlights(history,'b',crossing,200,40),badges);
  assert.deepEqual(highlights(history,'b',crossing,200,40,false),badges.slice(0,2));
 }
 assert.deepEqual(highlights([previous],'a',crossing,200,null),badges.slice(0,2));
 assert.deepEqual(highlights([previous],'b',three,200,50),[]);
 assert.deepEqual(highlights([previous,current],'b',crossing,300,null),[]);
 assert.deepEqual(highlights([previous,current],'b',crossing.slice(1),300,1),[]);
});
