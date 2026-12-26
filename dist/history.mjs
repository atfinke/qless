import {personalRecords} from './records.mjs';
import {setupImport} from './import.mjs';
import {fitPanel} from './panel.mjs';
import {arrangementKey} from './rules.mjs';
import {drawBoard,openShare,timeLabel as duration} from './share.mjs';

export function newId(){
 return Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
}

export function deviceId(storage){
 const key='qless-device';
 const current=storage.getItem(key);
 if(/^[a-f0-9]{32}$/.test(current))return current;
 const id=newId();
 storage.setItem(key,id);
 return id;
}

// One entry per layout means two open tabs can drain the queue independently.
// Persist before sending so a reroll, offline session or reload cannot lose a win.
export function createArchive(storage,send){
 const prefix='qless-outbox:';
 const pending=new Map();
 try{
  for(const key of Object.keys(storage)){
   if(!key.startsWith(prefix))continue;
   try{pending.set(key,JSON.parse(storage.getItem(key)))}catch{}
  }
 }catch{}
 const inFlight=new Map();
 function flush(){
  return Promise.all([...pending].map(([key,item])=>{
   if(!inFlight.has(key)){
    const task=send(item).then(()=>{
     pending.delete(key);
     try{storage.removeItem(key)}catch{}
    }).catch(()=>{}).finally(()=>inFlight.delete(key));
    inFlight.set(key,task);
   }
   return inFlight.get(key);
  }));
 }
 function record(gameId,dice,solvedAt,elapsedMs){
  const board=dice.map(({id,x,y,letter})=>({id,x,y,letter}));
  const item={op:'save',gameId,board,solvedAt,elapsedMs};
  const key=prefix+gameId+':'+arrangementKey(board);
  if(!pending.has(key)){
   pending.set(key,item);
   try{storage.setItem(key,JSON.stringify(item))}catch{}
  }
  return flush();
 }
 const list=offset=>send({op:'list',offset});
 // Keep a session-only index, never an independent set of counters. On
 // subsequent solves only the new layouts need to cross the network.
 const byId=new Map();
 let offset=0,reading=Promise.resolve();
 async function sync(){
  for(;;){
   const {entries,more}=await send({op:'records',offset});
   for(const {gameId,letters,solution} of entries){
    if(!byId.has(gameId))byId.set(gameId,{gameId,letters,solutions:[]});
    byId.get(gameId).solutions.push(solution);
   }
   offset+=entries.length;
   if(!more||!entries.length)return [...byId.values()];
  }
 }
 function all(){
  // A save can land during a previous read. Always start after that
  // read advances the offset, even when it only fetched a partial page.
  reading=reading.then(sync,sync);
  return reading;
 }
 function savePhysical(gameId,board,solvedAt){
  return send({op:'save',gameId,mode:'physical',board,solvedAt,elapsedMs:null});
 }
 return {record,flush,savePhysical,all,list,get unsaved(){return pending.size}};
}

function node(tag,className,text){
 const el=document.createElement(tag);
 el.className=className;
 if(text!=null)el.textContent=text;
 return el;
}
export function boardImage(solution,thumb=false,highlight,frame){
 const canvas=node('canvas',thumb?'game-thumb':'game-board');
 // Comparison cards are capped at 259 CSS pixels high. Match their backing
 // size to the display density instead of allocating a full export per player.
 const unit=frame?Math.min(60,24*Math.ceil(devicePixelRatio||1)):60;
 canvas.width=thumb?192:15*unit;
 canvas.height=thumb?168:11*unit;
 canvas.setAttribute('role','img');
 canvas.setAttribute('aria-label',solution.words.join(', '));
 const inset=thumb?12:38*unit/60;
 const step=drawBoard(canvas.getContext('2d'),solution.board,{
  x:inset,y:inset,width:canvas.width-2*inset,height:canvas.height-2*inset,...frame
 },thumb?null:{x:0,y:0,width:canvas.width,height:canvas.height,minRadius:unit/24},highlight);
 if(step)canvas.dataset.step=step;
 return canvas;
}
const dayLabel=new Intl.DateTimeFormat(undefined,{month:'long',day:'numeric'});
const clockLabel=new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'});
const shortDate=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric'});
function playedAt(ms){
 const date=new Date(ms);
 const day=date.getFullYear()===new Date().getFullYear()?shortDate.format(date):date.toLocaleDateString();
 return day+', '+clockLabel.format(date).replace(/\s/g,'\u00a0');
}
const modeLabel=game=>game.mode==='physical'?'Physical · Untimed':game.mode==='together'?'Together':'Solo';

export function dayHeading(at){
 const day=new Date(at),now=new Date(),yesterday=new Date(now);
 yesterday.setDate(now.getDate()-1);
 if(day.toDateString()===now.toDateString())return 'Today';
 if(day.toDateString()===yesterday.toDateString())return 'Yesterday';
 if(day.getFullYear()!==now.getFullYear())return day.toLocaleDateString(undefined,{dateStyle:'medium'});
 return dayLabel.format(day);
}
function wordLabel(words){
 return [...words].sort((a,b)=>b.length-a.length)
  .map(w=>w[0]+w.slice(1).toLowerCase()).join(' · ');
}

export function setupHistory(archive,clockVisible,durable,challenges,dictionary){
 const get=id=>document.getElementById(id);
 const dialog=get('history-dialog'),list=get('history-list'),detail=get('history-detail');
 const back=get('history-back'),title=get('history-title'),more=get('history-more');
 const status=get('history-status'),retry=get('history-retry'),rows=get('history-rows');
 let request=0,offset=0,selected,scroll=0,lastDay;
 const seen=new Set();
 const add=get('history-add'),importer=get('import-board'),records=get('personal-records');
 const tabs=[['games','history-saved'],['challenges','challenge-recent'],['records','personal-records']];
 let recordRequest=0,completeHistory;
 function selectTab(name){
  for(const [tab,section] of tabs){
   get('history-'+tab).setAttribute('aria-pressed',String(tab===name));
   get(section).hidden=tab!==name;
  }
  dialog.scrollTop=0;
 }
 for(const [name] of tabs)get('history-'+name).onclick=()=>{
  fitPanel(dialog,()=>{
   selectTab(name);
   if(name==='records'&&!records.childElementCount){
    if(completeHistory)renderRecords(personalRecords(completeHistory));
    else loadRecords();
   }
  });
 };
 const glyph=id=>get(id).querySelector('svg').cloneNode(true);
 function addTime(el,ms){
  if(!clockVisible()||ms==null)return;
  const time=node('span','game-time',duration(ms));
  time.prepend(glyph('clock-toggle'));
  time.setAttribute('aria-label','Solve time '+duration(ms));
  el.append(time);
 }
 function view(game,index,moveFocus){
  fitPanel(dialog,()=>renderGame(game,index,moveFocus));
 }
 function renderGame(game,index,moveFocus){
  const solution=game.solutions[index];
  title.textContent='Saved Game';title.className='sr-only';
  list.hidden=add.hidden=true;detail.hidden=false;back.hidden=false;
  back.lastChild.textContent=records.hidden?'History':'Records';
  back.setAttribute('aria-label',records.hidden?'Back to history':'Back to records');
  const caption=node('div','game-caption'),text=node('div','');
  text.append(node('strong','',wordLabel(solution.words)),
   node('p','',modeLabel(solution)+' · '+playedAt(solution.solvedAt)));
  if(solution.participants.length)text.append(node('p','',solution.participants.join(', ')));
  caption.append(text);
  addTime(caption,solution.elapsedMs);
  const controls=node('div','game-controls');
  const share=node('button','panel-action main-action','Share Image');
  share.prepend(glyph('share-open'));
  share.onclick=()=>openShare({...solution,clockOn:clockVisible()});
  detail.replaceChildren(boardImage(solution),caption,controls);
  if(game.solutions.length>1){
   const nav=node('div','solution-nav');
   const arrow=(direction,label)=>{
    const btn=node('button','panel-action panel-icon');
    btn.setAttribute('aria-label',label+' solution');
    const icon=glyph('history-back');
    if(direction>0)icon.style.transform='rotate(180deg)';
    btn.append(icon);
    btn.disabled=!game.solutions[index+direction];
    btn.onclick=()=>view(game,index+direction,direction);
    return btn;
   };
   const prev=arrow(-1,'Previous'),next=arrow(1,'Next');
   const label=node('span','',(index+1)+' of '+game.solutions.length);
   label.setAttribute('aria-live','polite');
   nav.append(prev,label,next);
   controls.append(nav);
   if(moveFocus){
    const target=moveFocus===1?next:prev;
    (target.disabled?(moveFocus===1?prev:next):target).focus({preventScroll:true});
   }
  }
  const challenge=node('button','panel-action invite','Challenge');
  challenge.prepend(glyph('result-challenge'));
  challenge.onclick=()=>challenges.invite({...solution,clockOn:clockVisible()});
  controls.append(challenge,share);
  if(!moveFocus){dialog.scrollTop=0;back.focus({preventScroll:true})}
 }
 function row(game){
  const first=game.solutions[0],n=game.solutions.length;
  const btn=node('button','game-row');
  const meta=node('span','game-meta');
  const when=game.solutions.at(-1).solvedAt;
  const thumb=boardImage(first,true);
  thumb.setAttribute('aria-hidden','true');
  meta.append(node('strong','',wordLabel(first.words)),
   node('span','game-when',modeLabel(game)+' · '+clockLabel.format(when)));
  if(n>1)meta.append(node('span','game-count',n+' solutions'));
  btn.append(thumb,meta);
  addTime(btn,game.elapsedMs);
  btn.onclick=()=>{
   selected=btn;scroll=dialog.scrollTop;
   view(game,0);
  };
  return btn;
 }
 function showList(){
  detail.hidden=back.hidden=importer.hidden=true;list.hidden=add.hidden=false;
  title.className='';title.textContent='Game History';
 }
 function renderRecords(data){
  const totals=node('div','record-totals');
  for(const [label,count] of [['Games solved',data.games],['Solutions',data.solutions]]){
   const group=node('div','');
   group.append(node('strong','',count.toLocaleString()),node('span','',label));
   totals.append(group);
  }
  records.replaceChildren(totals);
  function metric(label,item,value){
   const button=node('button','record-row');
   const caption=node('span','',label);
   if(item?.ties>1)caption.append(node('small','',item.ties+' tied'));
   button.append(caption,node('strong','',value));
   button.disabled=!item;
   if(item){
    button.append(glyph('history-back'));
    button.onclick=()=>{
     selected=button;scroll=dialog.scrollTop;
     view({solutions:item.matches.map(match=>match.solution)},0);
    };
   }
   records.append(button);
  }
  if(data.games){
   const {longest,fewest,twoWord,fastest}=data;
   metric('Longest word',longest,longest.value[0]+longest.value.slice(1).toLowerCase());
   metric('Fewest words',fewest,fewest.value);
   metric('Two-word games',twoWord,twoWord?.value??0);
   if(clockVisible()&&fastest)metric('Fastest Solo',fastest,duration(fastest.value));
  }else records.append(node('p','records-empty','Solve a game or add a physical board to set a record.'));
  if(data.together.games){
   const {games,solutions}=data.together;
   const group=node('div','shared-totals');
   group.append(node('strong','','Together'),node('span','',
    games+(games===1?' game':' games')+' · '+solutions+(solutions===1?' solution':' solutions')));
   records.append(group);
  }
 }
 async function loadRecords(){
  const id=++recordRequest;
  records.replaceChildren();
  const slow=setTimeout(()=>{
   if(recordRequest===id)records.textContent='Loading records…';
  },180);
  try{
   await archive.flush();
   const data=personalRecords(await archive.all());
   if(recordRequest!==id)return;
   if(records.hidden||list.hidden)renderRecords(data);
   else fitPanel(dialog,()=>renderRecords(data));
  }catch{
   if(recordRequest!==id)return;
   const again=node('button','panel-action','Try Again');
   again.onclick=loadRecords;
   records.replaceChildren(node('p','records-empty','Couldn’t load your records.'),again);
  }finally{clearTimeout(slow)}
 }
 const editor=setupImport(importer,dialog,title,dictionary,async(board,words,gameId,solvedAt,signal)=>{
  await archive.savePhysical(gameId,board,solvedAt);
  if(signal.aborted||!dialog.open||importer.hidden)return;
  fitPanel(dialog,()=>{
   editor.close();
   importer.hidden=true;
   const solution={board,words,mode:'physical',solvedAt,elapsedMs:null,participants:[]};
   const game={...solution,gameId,solutions:[solution]};
   records.replaceChildren();recordRequest++;
   selectTab('games');
   renderGames({games:[game],more:true},true);
   selected=rows.querySelector('.game-row');scroll=0;
   renderGame(game,0);
  });
  load(true);
 },newId);
 add.onclick=()=>fitPanel(dialog,()=>{
  list.hidden=add.hidden=true;
  back.hidden=false;back.lastChild.textContent='';
  back.setAttribute('aria-label','Back to history');
  importer.hidden=false;
  dialog.scrollTop=0;
  editor.open();
  back.focus({preventScroll:true});
 });
 back.onclick=()=>{
  if(!importer.hidden){
   if(editor.back())return;
   fitPanel(dialog,()=>{editor.close();showList()});add.focus({preventScroll:true});
  }else{
   fitPanel(dialog,showList);
   (selected?.isConnected?selected:get('history-games')).focus({preventScroll:true});
   dialog.scrollTop=scroll;
  }
 };
 function renderGames(result,reset){
  if(reset){
   completeHistory=result.more?null:result.games;
   rows.replaceChildren();seen.clear();offset=0;lastDay=null;
  }
  for(const game of result.games){
   if(seen.has(game.gameId))continue;
   const day=dayHeading(game.solutions.at(-1).solvedAt);
   if(day!==lastDay)rows.append(node('h3','history-day',day));
   lastDay=day;
   rows.append(row(game));seen.add(game.gameId);
  }
  offset+=result.games.length;
  more.hidden=!result.more;
  status.textContent=seen.size?'':'No saved games yet.';
  if(!seen.size)status.prepend(glyph('history-open'));
  retry.hidden=!archive.unsaved;
  if(archive.unsaved)status.textContent='Some solutions are waiting to save.';
 }
 async function load(reset){
  const id=++request;
  more.disabled=retry.disabled=true;
  // Open directly onto the list on a fast connection. On a slow one, show
  // progress in the space reserved for the first row, keeping Close available.
  const slow=setTimeout(()=>{
   if(id!==request||!dialog.open)return;
   if(dialog.hasAttribute('data-waiting')){
    status.textContent='Loading games…';
    dialog.removeAttribute('data-waiting');
   }else (reset?retry:more).textContent='Loading…';
  },180);
  try{
   await archive.flush();
   if(id!==request)return;
   const result=await archive.list(reset?0:offset);
   if(id!==request)return;
   if(list.hidden||get('history-saved').hidden)renderGames(result,reset);
   else fitPanel(dialog,()=>renderGames(result,reset));
  }catch{
   if(id!==request)return;
   fitPanel(dialog,()=>{
    status.textContent=archive.unsaved?'Your solution is waiting to save.':navigator.onLine?'Couldn’t load your games.':'You’re offline.';
    more.hidden=true;retry.hidden=false;
   });
  }finally{
   clearTimeout(slow);
   if(id===request){
    more.disabled=retry.disabled=false;
    more.textContent='More Games';retry.textContent='Try Again';
    dialog.removeAttribute('data-waiting');
   }
  }
 }
 if(!durable)get('history-device').textContent='Storage unavailable. History lasts until this tab closes.';
 get('history-open').onclick=()=>{
  if(dialog.open)return;
  records.replaceChildren();completeHistory=null;
  showList();selectTab('games');
  rows.replaceChildren();status.textContent='';
  more.hidden=retry.hidden=true;
  dialog.setAttribute('data-waiting','');
  dialog.showModal();dialog.scrollTop=0;
  load(true);
  // Populate both tabs once per visit. Switching back keeps the existing rows.
  challenges.recent(get('challenge-recent'));
 };
 more.onclick=()=>load(false);
 retry.onclick=()=>load(true);
 get('history-done').onclick=()=>dialog.close();
 dialog.onclose=()=>{
  if(dialog.open)return;
  request++;recordRequest++;
  editor.close();
 };
}
