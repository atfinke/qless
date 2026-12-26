export function wordsOnBoard(dice,cell=60){
 const grid=new Map(), words=[], shortRuns=[], used=new Set();
 for(const d of dice){
  const x=Math.round(d.x/cell),y=Math.round(d.y/cell), id=x+','+y;
  if(grid.has(id))return {overlap:true,words,shortRuns,complete:false};
  grid.set(id,d.letter);
 }
 for(const id of grid.keys()){
  const [x,y]=id.split(',').map(Number);
  for(const [dx,dy,label] of [[1,0,'Across'],[0,1,'Down']]){
   if(grid.has((x-dx)+','+(y-dy)))continue;
   let word='',n=0;
   while(grid.has((x+dx*n)+','+(y+dy*n))){word+=grid.get((x+dx*n)+','+(y+dy*n));n++}
   // A pair can be fully covered by perpendicular words and still invalidate the board.
   if(n===2)shortRuns.push({word,label,x,y});
   if(n>=3){words.push({word,label,x,y});for(let k=0;k<n;k++)used.add((x+dx*k)+','+(y+dy*k));}
  }
 }
 const readingOrder=(a,b)=>a.y-b.y||a.x-b.x||a.label.localeCompare(b.label);
 words.sort(readingOrder);
 shortRuns.sort(readingOrder);
 const visited=new Set(), pending=grid.size?[grid.keys().next().value]:[];
 while(pending.length){
  const key=pending.pop();if(visited.has(key))continue;visited.add(key);
  const [x,y]=key.split(',').map(Number);
  for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
   const next=(x+dx)+','+(y+dy);
   if(grid.has(next)&&!visited.has(next))pending.push(next);
  }
 }
 return {overlap:false,words,shortRuns,complete:!shortRuns.length&&used.size===dice.length&&visited.size===dice.length};
}

// Board identity ignores translation and the IDs of interchangeable letters.
export function arrangementKey(board,cell=60){
 const left=Math.min(...board.map(d=>d.x)),top=Math.min(...board.map(d=>d.y));
 return board.map(({letter,x,y})=>Math.round((x-left)/cell)+','+Math.round((y-top)/cell)+','+letter).sort().join(';');
}

// Carried wins can come from an older client with different crossword rules.
// Rebuild each layout using this roll's dice before trusting the saved key.
export function validatedWins(board,keys,isSolved,cell=60){
 const wins=new Set();
 const left=Math.min(...board.map(d=>d.x)),top=Math.min(...board.map(d=>d.y));
 for(const key of keys.slice(-240)){
  if(typeof key!=='string'||key.length>125||!/^(?:\d{1,2},\d{1,2},[A-Z];){11}\d{1,2},\d{1,2},[A-Z]$/.test(key))continue;
  const remaining=board.slice(),layout=[];
  for(const item of key.split(';')){
   const [x,y,letter]=item.split(',');
   const index=remaining.findIndex(d=>d.letter===letter);
   if(index<0)break;
   const [die]=remaining.splice(index,1);
   layout[die.id]={...die,x:left+x*cell,y:top+y*cell};
  }
  if(!remaining.length&&arrangementKey(layout)===key&&isSolved(layout))wins.add(key);
 }
 return [...wins];
}
