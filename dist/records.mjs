import {arrangementKey,wordsOnBoard} from './rules.mjs';

// The server checks dice and dictionary membership. Count placements from the
// layout itself so repeated spellings still count in both directions.
function measure(board){
 if(board?.length!==12)return null;
 const {complete,words}=wordsOnBoard(board);
 if(!complete)return null;
 const longest=words.reduce((a,b)=>a.word.length>=b.word.length?a:b).word;
 return {longest,count:words.length};
}

// Entries arrive in chronological order. Keep the first board on ties and
// count tied layouts, not individual words on the same board.
function best(record,entry,value,score){
 if(!record||score(value)>score(record.value))return {...entry,value,ties:1,matches:[entry]};
 if(score(value)===score(record.value))record.ties=record.matches.push(entry);
 return record;
}
const longer=word=>word.length;
const lower=n=>-n;

function byTime(games){
 return games.flatMap(game=>game.solutions.map(solution=>({game,solution})))
  .sort((a,b)=>a.solution.solvedAt-b.solution.solvedAt);
}

export function personalRecords(games){
 const personal=new Set(),together=new Set(),pairs=new Set(),seen=new Set();
 let solutions=0,shared=0,longest=null,fewest=null,fastest=null,twoWord=null;
 for(const entry of byTime(games)){
  const {game,solution}=entry,{gameId}=game;
  const mode=solution.mode??game.mode;
  if(mode!=='solo'&&mode!=='physical'&&mode!=='together')continue;
  const metric=measure(solution.board);
  if(!metric)continue;
  const key=gameId+':'+arrangementKey(solution.board);
  if(seen.has(key))continue;
  seen.add(key);
  if(mode==='together'){
   together.add(gameId);
   shared++;
   continue;
  }
  const {elapsedMs}=solution;
  if(!personal.has(gameId)&&!together.has(gameId)&&mode==='solo'&&Number.isSafeInteger(elapsedMs)&&elapsedMs>=0)
   fastest=best(fastest,entry,elapsedMs,lower);
  personal.add(gameId);
  solutions++;
  longest=best(longest,entry,metric.longest,longer);
  fewest=best(fewest,entry,metric.count,lower);
  if(metric.count===2&&!pairs.has(gameId)){
   pairs.add(gameId);
   twoWord??={...entry,matches:[]};
   twoWord.value=twoWord.matches.push(entry);
  }
 }
 return {games:personal.size,solutions,longest,fewest,twoWord,fastest,together:{games:together.size,solutions:shared}};
}

// The archive can already include this exact save by the time history loads.
// Ignore it for the comparison, but never celebrate a layout solved earlier.
export function highlights(games,gameId,board,solvedAt,elapsedMs,clockVisible=true){
 const current=measure(board);
 if(!current)return [];
 const key=arrangementKey(board),previous=[];
 let first=true;
 for(const game of games){
  if(game.gameId!==gameId){previous.push(game);continue}
  const solutions=[];
  for(const solution of game.solutions){
   if(arrangementKey(solution.board)===key){
    if(solution.solvedAt!==solvedAt)return [];
    continue;
   }
   first=false;
   solutions.push(solution);
  }
  if(solutions.length)previous.push({...game,solutions});
 }
 const {longest,fewest,fastest}=personalRecords(previous);
 const badges=[];
 if(current.count===2)badges.push('Two-word solve');
 if(longest&&current.longest.length>longest.value.length)badges.push('Longest word · '+current.longest);
 if(current.count!==2&&fewest&&current.count<fewest.value)badges.push('Fewest words · '+current.count);
 if(clockVisible&&first&&fastest&&Number.isSafeInteger(elapsedMs)&&elapsedMs>=0&&elapsedMs<fastest.value)
  badges.push('Fastest solve');
 return badges;
}
