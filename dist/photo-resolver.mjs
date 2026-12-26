import {assignDice,faces} from './dice.mjs';
import {wordsOnBoard} from './rules.mjs';

// Costs are in the same units as the reader's template error. A plausible
// spelling alone must never supply a missing die or an unseen letter.
const reviewMargin=.035,maxChanges=3;
function choices(tile){
 const options=tile.options?.length?tile.options:[{letter:tile.letter,error:0}];
 const best=options[0].error;
 const spread=tile.uncertain||best>.10 ? .065 : .018;
 return options.slice(0,5).flatMap(({letter,error})=>{
  const gap=error-best;
  if(!/^[A-Z]$/.test(letter)||!Number.isFinite(gap)||gap>spread||error>.21)return [];
  const changed=letter!==tile.letter;
  return [{letter,changed,cost:gap+(changed ? .012 : 0),uncertain:!tile.letter||error>.175||gap>.045}];
 });
}

// Try the most constrained word first. Crossings share the same cell, so
// each optical alternative is charged only once, even in two words.
function runsFor(tiles,options){
 const shape=tiles.map(({x,y})=>({x,y,letter:'_'}));
 const {complete,words}=wordsOnBoard(shape,1);
 if(!complete)return [];
 const runs=words.map(({x,y,word,label})=>Array.from(word,(_,i)=>
  tiles.findIndex(t=>t.x===x+(label==='Across'?i:0)&&t.y===y+(label==='Down'?i:0))));
 const size=run=>run.reduce((n,i)=>n*options[i].length,1);
 return runs.sort((a,b)=>size(a)-size(b));
}

export function resolveRoll(guesses,dictionary){
 if(!dictionary?.size)return null;
 let best=null;
 const rivals=[];
 for(const {score,rotation,tiles} of guesses){
  if(tiles.length!==faces.length||!Number.isFinite(score)||best&&score<best.score-reviewMargin)continue;
  if(tiles.some(t=>!Number.isInteger(t.x)||!Number.isInteger(t.y)))continue;
  const options=tiles.map(choices);
  if(options.some(list=>!list.length))continue;
  const runs=runsFor(tiles,options);
  if(!runs.length)continue;
  const board=tiles.map(({x,y})=>({x,y,letter:'',uncertain:false}));
  // Bound memory by the number of visual options. Only the best score
  // supporting each letter in this grid can affect the final warnings.
  const support=tiles.map(({x,y})=>({x,y,scores:new Map()}));
  let peak=-Infinity;
  function visit(index,offset,word,points,changes){
   if(changes>maxChanges||best&&points<best.score-reviewMargin)return;
   if(index===runs.length){
    if(!assignDice(board))return;
    if(!best||points>best.score)best={score:points,rotation,tiles:board.map(t=>({...t}))};
    peak=Math.max(peak,points);
    board.forEach(({letter},i)=>{
     const {scores}=support[i];
     scores.set(letter,Math.max(points,scores.get(letter)??-Infinity));
    });
    return;
   }
   const run=runs[index];
   if(offset===run.length){
    if(dictionary.has(word))visit(index+1,0,'',points,changes);
    return;
   }
   const id=run[offset],tile=board[id];
   if(tile.letter)return visit(index,offset+1,word+tile.letter,points,changes);
   for(const option of options[id]){
    tile.letter=option.letter;
    tile.uncertain=option.uncertain;
    visit(index,offset+1,word+tile.letter,points-option.cost,changes+Number(option.changed));
   }
   tile.letter='';
  }
  visit(0,0,'',score,0);
  if(peak>-Infinity)rivals.push({peak,support});
 }
 if(!best)return null;
 // A second plausible roll matters only where it disagrees. Multiple ways
 // of finding the same grid should never create extra warnings.
 const threshold=best.score-reviewMargin;
 for(const {peak,support} of rivals){
  if(peak<threshold)continue;
  for(const t of best.tiles){
   const cell=support.find(u=>u.x===t.x&&u.y===t.y);
   if(!cell||[...cell.scores].some(([letter,score])=>letter!==t.letter&&score>=threshold))t.uncertain=true;
  }
 }
 return best;
}
