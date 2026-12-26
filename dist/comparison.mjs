import {cell} from './board.mjs';
import {wordsOnBoard} from './rules.mjs';
import {boardImage} from './history.mjs';
import {timeLabel} from './share.mjs';
import {definitionFor,resultDefinition} from './definitions.mjs';

const unique=words=>[...new Set(words)];
const title=word=>word[0]+word.slice(1).toLowerCase();

// Include every occurrence, including crossings and repeated letters.
export function highlightIndices(board,words){
 const cells=new Set();
 for(const run of wordsOnBoard(board).words){
  if(!words.includes(run.word))continue;
  for(let i=0;i<run.word.length;i++){
   const x=run.x+(run.label==='Across'?i:0),y=run.y+(run.label==='Down'?i:0);
   cells.add(x*cell+','+y*cell);
  }
 }
 return new Set(board.flatMap(({x,y},i)=>cells.has(x+','+y)?[i]:[]));
}

export function participants(solutions,alternate=false){
 const ownLabel=alternate?'Your Submitted Board':'You';
 const counts=new Map(),seen=new Map();
 for(const {name,mine} of solutions)if(!mine)counts.set(name,(counts.get(name)||0)+1);
 return solutions.map(s=>{
  const n=(seen.get(s.name)||0)+1;
  if(!s.mine)seen.set(s.name,n);
  const suffix=counts.get(s.name)>1||s.name==='You'||s.name===ownLabel?' '+n:'';
  return {...s,label:s.mine?ownLabel:s.name+suffix};
 }).sort((a,b)=>Number(b.mine)-Number(a.mine));
}
function el(tag,style,text){
 const node=document.createElement(tag);
 node.className=style;
 if(text!=null)node.textContent=text;
 return node;
}
export function timer(player){
 const time=el('time','game-time',timeLabel(player.elapsedMs));
 time.prepend(document.querySelector('#clock-toggle svg').cloneNode(true));
 return time;
}
function tileView(player,frame){
 const btn=el('button','compare-board');
 btn.innerHTML='<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M14 4h6v6m0-6-7 7m-3 9H4v-6m0 6 7-7"/></svg>';
 btn.prepend(boardImage(player,false,null,frame));
 return btn;
}

export function boardDetails(player,update){
 const detail=el('div','board-details'),list=el('ul','board-words');
 const credit=document.getElementById('definition-credit').cloneNode(true);
 credit.removeAttribute('id');credit.hidden=true;
 const figure=el('div','detail-board');
 figure.append(boardImage(player));
 detail.append(figure,list,credit);
 const words=unique(player.words);
 for(const word of words){
  const item=el('li',''),name=el('button','detail-word',title(word));
  name.type='button';
  name.setAttribute('aria-label','Highlight '+title(word)+' on the board');
  name.setAttribute('aria-pressed','false');
  name.onclick=()=>{
   const select=name.getAttribute('aria-pressed')==='false';
   for(const button of list.querySelectorAll('button'))button.setAttribute('aria-pressed','false');
   name.setAttribute('aria-pressed',String(select));
   figure.replaceChildren(boardImage(player,false,select?highlightIndices(player.board,[word]):null));
  };
  item.append(name);
  list.append(item);
 }
 // Display the board and word controls immediately. Settle all optional
 // definitions in one layout pass, regardless of request completion order.
 list.setAttribute('aria-busy','true');
 Promise.all(words.map(definitionFor)).then(meanings=>{
  if(!detail.isConnected)return;
  update(()=>{
   list.removeAttribute('aria-busy');
   meanings.forEach((meaning,index)=>{
    if(!meaning)return;
    const item=list.children[index];
    const desc=el('p','',resultDefinition(meaning.text));
    const source=el('a','',meaning.part);
    source.href=meaning.source;source.target='_blank';source.rel='noreferrer';
    source.setAttribute('aria-label',words[index]+' '+meaning.part+' on Wiktionary');
    item.append(source,desc);credit.hidden=false;
   });
  });
 });
 return detail;
}

// Use a common grid for the collection. Outliers with long runs can shrink
// independently so one wide board doesn't make every other board tiny.
export function comparisonGrid(players){
 const span=(board,axis)=>{
  const positions=board.map(d=>d[axis]);
  return 1+(Math.max(...positions)-Math.min(...positions))/cell;
 };
 return {
  columns:Math.min(8,Math.max(...players.map(p=>span(p.board,'x')))),
  rows:Math.min(6,Math.max(...players.map(p=>span(p.board,'y'))))
 };
}
export function comparison(solutions,clockOn,expand,alternate=false,list=el('div','comparison')){
 const people=participants(solutions,alternate);
 const cards=new Map([...list.children].map(card=>[card.dataset.boardId,card]));
 // A new arrival must not redraw or rescale the boards already on screen.
 const grid=list.grid??=comparisonGrid(people);
 list.id='challenge-compare';
 for(const [index,player] of people.entries()){
  let section=cards.get(player.boardId);
  if(!section){
   section=el('section','player-board');
   const caption=el('div','player-caption');
   section.dataset.boardId=player.boardId;
   caption.append(el('strong',player.mine&&alternate?'submitted-label':'',player.label));
   if(!player.seen&&!player.mine){
    const mark=el('span','unread-mark');
    mark.append(el('span','sr-only','New'));
    caption.append(mark);
   }
   if(clockOn&&player.elapsedMs!=null)caption.append(timer(player));
   section.append(caption,tileView(player,grid));
   list.insertBefore(section,list.children[index]??null);
  }
  // Another player may have picked the same nickname.
  const label=section.querySelector('strong'),button=section.querySelector('button');
  if(label.textContent!==player.label)label.textContent=player.label;
  if(player.seen)section.querySelector('.unread-mark')?.remove();
  const board=player.mine?(alternate?'your submitted board':'your board'):player.label+'’s board';
  button.setAttribute('aria-label','View '+board+' and definitions');
  button.onclick=()=>expand(player,index);
 }
 return list;
}
