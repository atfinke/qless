import test from 'node:test';
import assert from 'node:assert/strict';
import {comparisonGrid,participants,highlightIndices} from '../dist/comparison.mjs';
import {tileLayout} from '../dist/share.mjs';

function read(...rows){
 return rows.flatMap((row,y)=>[...row].flatMap((letter,x)=>letter==='.'?[]:[{x:x*60,y:y*60,letter}]));
}
const first=read('..W..S','FLIGHT','..N..A','..D..R');
const second=read('..W...','FLIGHT','..N..S','..D..A','.....R');

test('viewer first, then family in original order with distinct labels even for matching names',()=>{
 const others=['Sam','Sam','You','A','B','C','D','E','F'];
 const input=others.map(name=>({name,mine:false}));
 input.splice(2,0,{name:'Sam',mine:true});
 assert.deepEqual(participants(input).map(p=>p.label),['You','Sam 1','Sam 2','You 1','A','B','C','D','E','F']);
 assert.equal(input[0].name,'Sam');
});
test('only an alternate solve labels your submitted board, keeping long duplicate names distinct',()=>{
 const name='W'.repeat(24);
 const players=[{name,mine:false},{name,mine:true},{name,mine:false},{name:'Your Submitted Board',mine:false}];
 assert.deepEqual(participants(players).map(p=>p.label),['You',name+' 1',name+' 2','Your Submitted Board']);
 assert.deepEqual(participants(players,true).map(p=>p.label),['Your Submitted Board',name+' 1',name+' 2','Your Submitted Board 1']);
});
test('boards with a common crossword align on a consistent grid while long outliers fit',()=>{
 const long=read('ABCDEFGHIJKL');
 const grid=comparisonGrid([first,second,long].map(board=>({board})));
 const [a,b,c]=[first,second,long].map(board=>tileLayout(board,{x:0,y:0,width:800,height:500,...grid}));
 const shared=tiles=>tiles.filter(t=>'FLIGHTWIND'.includes(t.letter));
 assert.deepEqual(shared(a),shared(b));
 assert(c.every(({x,size})=>x-size/2>=0&&x+size/2<=800));
 assert.equal(a[0].step,100);
});
test('word inspection highlights the crossing tile and each repeated placement',()=>{
 const letters=(board,word)=>[...highlightIndices(board,[word])].map(i=>board[i].letter).join('');
 assert.equal(letters(first,'FLIGHT'),'FLIGHT');
 assert.equal(letters(first,'STAR'),'STAR');
 assert.equal(letters(second,'TSAR'),'TSAR');
 assert.equal(letters(read('CAT','A..','T..'),'CAT'),'CATAT');
 assert.equal(letters(second,'STAR'),'');
});
