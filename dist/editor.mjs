import {assignDice} from './dice.mjs';
import {wordsOnBoard} from './rules.mjs';

export const sameCell=(a,b)=>a?.x===b?.x&&a?.y===b?.y;
export const turn=({x,y,...rest})=>({...rest,x:-y||0,y:x});

// Work in whole cells until the user confirms the layout. Swapping onto an
// occupied cell must preserve both letters, including an uncertain reading.
export function moveTile(tiles,from,to){
 if(!tiles.some(t=>sameCell(t,from)))return tiles;
 return tiles.map(t=>{
  const target=sameCell(t,from)?to:sameCell(t,to)?from:null;
  return target?{...t,x:target.x,y:target.y}:t;
 });
}

export function inspectBoard(tiles){
 if(tiles.length===0)return {message:'Tap a dot to place the first die.'};
 if(tiles.length>12){
  const extra=tiles.length-12;
  return {message:'Remove '+extra+(extra===1?' extra die.':' extra dice.')};
 }
 if(new Set(tiles.map(t=>t.x+','+t.y)).size!==tiles.length)return {message:'Move overlapping dice apart.'};
 if(tiles.some(t=>!t.letter))return {message:'Fill in the missing letters.'};
 if(tiles.length<12){
  const missing=12-tiles.length;
  return {message:missing===1?'Add the last die.':'Add '+missing+' dice.'};
 }
 const board=assignDice(tiles);
 if(!board)return {message:'These letters don’t match the 12 dice.'};
 const {complete,words,shortRuns}=wordsOnBoard(board);
 if(shortRuns.length)return {message:shortRuns[0].word+' needs at least 3 letters.'};
 if(!complete)return {message:'Connect all 12 dice.'};
 return {board,words:words.map(w=>w.word)};
}

export async function checkImport(tiles,lookupWords){
 const result=inspectBoard(tiles);
 if(!result.board)return result;
 const valid=await lookupWords(result.words);
 const invalid=[...new Set(result.words.filter(word=>!valid.has(word)))];
 if(invalid.length)return {message:'Not in the word list · '+invalid.join(', ')};
 return result;
}

// Keep the grid still while typing. Expand only at its boundaries, leaving
// enough space for a new crossing. A connected board spans at most 12 cells.
export function frameFor(tiles,prior){
 function axis(key,start,n,min){
  const positions=tiles.map(t=>t[key]);
  if(!positions.length)return [0,min];
  const low=Math.min(...positions),high=Math.max(...positions);
  if(n&&low>start&&high<start+n-1)return [start,n];
  const size=Math.max(min,high-low+3);
  return [low-Math.floor((size-high+low-1)/2),size];
 }
 const [x,cols]=axis('x',prior?.x,prior?.cols,9);
 const [y,rows]=axis('y',prior?.y,prior?.rows,7);
 return {x,y,cols,rows};
}
