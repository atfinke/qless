import test from 'node:test';
import assert from 'node:assert/strict';
import {readPhoto} from '../dist/photo-reader.mjs';

// Independent, high-contrast raster alphabet for deterministic tests without
// browser fonts, a canvas package or anyone's photographs.
const glyphs={
 S:(x,y)=>y<3||y>=13||y>=7&&y<10||(y<8?x<3:x>=13),
 K:(x,y)=>x<3||Math.abs(x-2-Math.abs(y-7.5)*1.6)<2,
 N:(x,y)=>x<3||x>=13||Math.abs(x-y)<2,
 O:(x,y)=>x<3||x>=13||y<3||y>=13,
 W:(x,y)=>x<3||x>=13||y>=13||y>=7&&x>=7&&x<10,
 B:(x,y)=>x<3||y<3||y>=13||y>=7&&y<10||x>=13,
 A:(x,y)=>x<3||x>=13||y<3||y>=7&&y<10,
 L:(x,y)=>x<3||y>=13,
 T:(x,y)=>y<3||x>=6&&x<10,
 E:(x,y)=>x<3||y<3||y>=13||y>=7&&y<10
};
const templates=Object.entries(glyphs).map(([letter,ink])=>({
 letter,aspect:0,bins:Float32Array.from({length:256},(_,i)=>+ink(i%16,Math.floor(i/16)))
}));
const rows=['.....S..','.....K..','SNOWBALL','.....T..','.....E..'];
const board=rows.flatMap((row,y)=>Array.from(row,(letter,x)=>({x,y,letter}))).filter(t=>t.letter!=='.');

function picture(tiles,{angle=0,perspective=0,invert=false,skew=0,compression=1}={}){
 const width=540,height=540,data=new Uint8ClampedArray(width*height*4);
 const c=Math.cos(angle),s=Math.sin(angle);
 for(let j=0;j<height;j++)for(let i=0;i<width;i++){
  const u=(i-width/2)/48,v=(j-height/2)/48;
  const dy=(v*c-u*s)/compression,dx=(u*c+v*s-dy*skew)/(1+dy*perspective);
  const gx=Math.round(dx+3.5),gy=Math.round(dy+2);
  const tile=tiles.find(t=>t.x===gx&&t.y===gy);
  const x=dx+3.5-gx,y=dy+2-gy;
  let value=75;
  if(tile&&Math.max(Math.abs(x),Math.abs(y))<.46){
   const ink=glyphs[tile.letter]??((a,b)=>(a+b)%3===0);
   value=Math.max(Math.abs(x),Math.abs(y))<.25&&ink(Math.floor(16*(x*2+.5)),Math.floor(16*(y*2+.5)))?20:235;
  }
  const at=(j*width+i)*4;
  data.fill(invert?255-value:value,at,at+3);data[at+3]=255;
 }
 return {width,height,data};
}
for(const [name,settings] of [
 ['straight',{}],['dark dice',{invert:true}],['quarter turn',{angle:Math.PI/2}],
 ['slightly tilted and foreshortened',{angle:-.11,perspective:.025}],
 ['oblique with unequal row and column spacing',{angle:-.35,skew:.32,compression:.78}]
]){
 test('read repeated letters and gaps ('+name+')',()=>{
  const {tiles,rotation}=readPhoto(picture(board,settings),templates);
  assert.equal(rotation,settings.angle===Math.PI/2?270:0);
  assert.deepEqual(tiles.map(({x,y,letter})=>({x,y,letter})),board);
 });
}
test('never fill in a missing die or guess a board on an empty table',()=>{
 const fewer=board.filter(t=>t.letter!=='K');
 const {tiles}=readPhoto(picture(fewer),templates);
 assert.deepEqual(tiles.map(({x,y,letter})=>({x,y,letter})),fewer);
 assert.deepEqual(readPhoto(picture([]),templates).tiles,[]);
});
test('an ambiguous face needs review',()=>{
 const damaged=board.map(t=>t.letter==='K'?{...t,letter:'?'}:t);
 const {tiles}=readPhoto(picture(damaged),templates);
 const mark=tiles.find(t=>t.x===5&&t.y===1);
 assert(mark?.uncertain);
});
test('include an extra die for the player to remove rather than silently truncating',()=>{
 const extra=[...board,{x:6,y:4,letter:'L'}];
 const {tiles}=readPhoto(picture(extra),templates);
 assert.deepEqual(tiles.map(({x,y,letter})=>({x,y,letter})),extra);
});
test('ignore a die-sized mark aligned to the board on a darker surface',()=>{
 const frame=picture(board);
 // Same geometry as a real extra die, with a letter-shaped mark on the table.
 for(let y=0;y<24;y++)for(let x=0;x<24;x++){
  if(!glyphs.L(Math.floor(x*2/3),Math.floor(y*2/3)))continue;
  const offset=((354+y)*frame.width+378+x)*4;
  frame.data.fill(0,offset,offset+3);
 }
 const {tiles}=readPhoto(frame,templates);
 assert.deepEqual(tiles.map(({x,y,letter})=>({x,y,letter})),board);
});
