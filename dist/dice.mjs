import {cell,LIMIT} from './board.mjs';

// Face sets transcribed by owners of the physical game.
export const faces=['MMLLBY','VFGKPP','HHNNRR','DFRLLW','RRDLGG','XKBSZN','WHHTTP','CCBTJD','CCMTTS','OIINNY','AEIOUU','AAEEOO'];

// The camera gives us cells, not die IDs. A flexible letter may need
// to give up its die so a later letter can use the only match it has.
export function assignDice(tiles){
 if(!Array.isArray(tiles)||tiles.length!==faces.length)return null;
 const cells=new Set(),matched=[];
 function place(tile,seen){
  for(const [id,options] of faces.entries()){
   if(seen.has(id)||!options.includes(tile.letter))continue;
   seen.add(id);
   if(!matched[id]||place(matched[id],seen)){
    matched[id]=tile;
    return true;
   }
  }
  return false;
 }
 for(const tile of tiles){
  if(!tile||typeof tile.letter!=='string'||tile.letter.length!==1)return null;
  const {x,y}=tile;
  if(!Number.isInteger(x)||!Number.isInteger(y)||Math.abs(x)>LIMIT||Math.abs(y)>LIMIT)return null;
  const key=x+','+y;
  if(cells.has(key))return null;
  cells.add(key);
 }
 // The same letters always produce the same roll, independent of the order
 // the reader found them or where the player moved them during correction.
 const order=tiles.slice().sort((a,b)=>a.letter.charCodeAt(0)-b.letter.charCodeAt(0)||a.y-b.y||a.x-b.x);
 for(const tile of order)if(!place(tile,new Set()))return null;
 return matched.map(({letter,x,y},id)=>({id,letter,x:x*cell,y:y*cell}));
}
