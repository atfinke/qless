import {fitPanel,dismissPanel} from './panel.mjs';
import {timeLabel} from './share.mjs';
import {arrangementKey} from './rules.mjs';
import {comparison,boardDetails,timer} from './comparison.mjs';
import {dayHeading} from './history.mjs';

const $=id=>document.getElementById(id);
const icon=id=>$(id).querySelector('svg').cloneNode(true);
const link=code=>new URL('/?challenge='+code,location.origin).href;
function node(tag,text,style=''){
 const el=document.createElement(tag);
 if(text!=null)el.textContent=text;
 el.className=style;
 return el;
}
function button(id,title,action,primary=false){
 const el=node('button',title,'panel-action'+(primary?' main-action':''));
 el.id=id;el.onclick=action;
 return el;
}
function field(name){
 const input=node('input');
 input.value=name;input.placeholder='Optional';
 input.maxLength=24;input.autocomplete='nickname';input.setAttribute('aria-label','Your name');
 const label=node('label','Your name','challenge-name');
 label.append(input);
 return label;
}
function timeOption(label,checked){
 const option=node('label',label,'time-option');
 const toggle=node('input');
 toggle.type='checkbox';toggle.checked=checked;
 option.prepend(icon('clock-toggle'));option.append(toggle);
 return option;
}

export function createChallenges(headers,storage,clockVisible){
 const dialog=$('challenge-dialog'),body=$('challenge-body'),back=$('challenge-back');
 back.append(icon('history-back'));
 let run=0,landing=false,poll,returnTo,feed=0,stopTracking;
 let attemptStart;
 const pending=new Map();
 const dismiss=()=>landing?dialog.close():dismissPanel(dialog);
 $('challenge-done').onclick=dismiss;
 dialog.oncancel=e=>{e.preventDefault();if(returnTo)returnTo();else dismiss()};
 dialog.onclose=()=>{
  dialog.classList.remove('leaving');
  ++run;clearTimeout(poll);stopTracking?.();
  returnTo=back.onclick=null;
  body.replaceChildren();
  if(landing)location.replace('/');
 };
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 function setCount(size){
  const count=$('challenge-count');
  count.replaceChildren();
  if(size>2)count.append(icon('room-count'),String(size));
 }
 function show(title,nodes,options={}){
  clearTimeout(poll);stopTracking?.();
  returnTo=options.back;
  fitPanel(dialog,()=>{
   back.hidden=!returnTo;back.onclick=returnTo||null;
   setCount(options.count);
   $('challenge-done').hidden=!!returnTo;
   dialog.querySelector('.panel-head time')?.remove();
   if(options.time!=null&&clockVisible())$('challenge-done').before(timer({elapsedMs:options.time}));
   dialog.dataset.view=options.view||(options.loading?'loading':'');
   $('challenge-title').textContent=title;
   $('challenge-title').classList.toggle('long-name',options.view==='detail'&&title.length>16);
   body.replaceChildren(...nodes);
   if(!dialog.open)dialog.showModal();
   dialog.scrollTop=0;
   $('challenge-title').focus({preventScroll:true});
  });
  if(!options.loading)run++;
  return run;
 }
 async function request(action){
  const response=await fetch('/api/challenge',{method:'POST',headers,
   body:JSON.stringify(action),signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw Error('Challenge unavailable');
  return response.json();
 }
 function saved(key){
  try{return storage?.getItem(key)}catch{return null}
 }
 function remember(key,value){
  try{storage?.setItem(key,value)}catch{}
 }
 function failed(retry,title='Challenge Unavailable'){
  show(navigator.onLine?title:'You’re Offline',[
   button('challenge-retry','Try Again',retry,true)]);
 }

 // Sending a time and displaying a clock are separate preferences. Together's
 // nickname is just the initial suggestion, never changed by a challenge.
 function preferences(timeLabel,canShareTime=true){
  const options=node('div',null,'invite-options');
  const name=field(saved('qless-challenge-name')??saved('qless-name')??'');
  const preferred=saved('qless-challenge-time');
  const time=timeOption(timeLabel,preferred===null?clockVisible():preferred==='on');
  const input=name.querySelector('input'),toggle=time.querySelector('input');
  options.append(name);
  if(canShareTime)options.append(time);
  function values(){
   return {name:input.value.trim(),showTime:canShareTime&&toggle.checked};
  }
  function save({name,showTime}){
   remember('qless-challenge-name',name);
   if(canShareTime)remember('qless-challenge-time',showTime?'on':'off');
  }
  return {options,values,save};
 }

 function invite(solution){
  const physical=solution.mode==='physical';
  const key='qless-invite:'+(physical?'physical:':'')+solution.board.map(d=>d.letter).join('')+':'+arrangementKey(solution.board)+':'+solution.elapsedMs;
  const note=node('p','Friends solve the same 12 letters to see your board.');
  const {options,values,save}=preferences('Include time',solution.elapsedMs!=null);
  const actions=node('div',null,'challenge-actions');
  const message=node('p','','challenge-message');
  message.setAttribute('role','status');
  const copy=button('challenge-copy','Copy Link',()=>send(false),!navigator.share);
  const native=button('challenge-send','Share Link',()=>send(true),true);
  native.prepend(icon('share-open'));
  actions.append(copy);
  if(navigator.share)actions.append(native);

  // Never silently send a previously generated link with different settings.
  // Leave the controls in place even when the share sheet is cancelled.
  const linkKey=()=>key+':'+JSON.stringify(values());
  let code,feedback,fallback;
  const results=button('challenge-results','View Boards',()=>compare(code));
  function update(){
   clearTimeout(feedback);
   code=saved(linkKey());
   if(!/^[a-f0-9]{32}$/.test(code))code=null;
   const changing=results.hidden===!!code||message.textContent||fallback?.isConnected;
   if(!changing){copy.textContent='Copy Link';return}
   fitPanel(dialog,()=>{
    results.hidden=!code;
    copy.hidden=false;copy.textContent='Copy Link';
    fallback?.remove();message.textContent='';
   });
  }
  options.oninput=update;
  update();
  const current=show('Challenge Friends',[note,options,actions,message,results],{view:'invite'});
  async function send(useSheet){
   copy.disabled=native.disabled=options.inert=true;
   message.textContent='';
   const choice=values(),cacheKey=linkKey();
   try{
    if(!code){
     const elapsedMs=choice.showTime?solution.elapsedMs:null;
     const result=await request({op:'create',name:choice.name,board:solution.board,elapsedMs,...(physical?{mode:'physical'}:{})});
     code=result.code;
     remember(cacheKey,code);
     if($('history-dialog').open)recent($('challenge-recent'));
     if(current!==run||!dialog.open)return;
     fitPanel(dialog,()=>{results.hidden=false});
    }
    save(choice);
    const url=link(code);
    if(useSheet){
     await navigator.share({title:'Q-Less Challenge',text:'What can you make with these 12 letters?',url});
    }else{
     await navigator.clipboard.writeText(url);
     copy.textContent='Link Copied';
     clearTimeout(feedback);
     feedback=setTimeout(()=>copy.textContent='Copy Link',2200);
    }
   }catch(error){
    if(error.name==='AbortError'||run!==current)return;
    fitPanel(dialog,()=>{
     if(!code)message.textContent='Couldn’t create a link. Try again when connected.';
     else if(useSheet)message.textContent='Your link is ready. Tap Share Link again or copy it.';
     else{
      fallback=node('input');
      fallback.value=link(code);fallback.readOnly=true;
      fallback.setAttribute('aria-label','Challenge link');
      actions.before(fallback);copy.hidden=true;fallback.focus();fallback.select();
     }
    });
   }finally{copy.disabled=native.disabled=options.inert=false}
  }
 }

 // Keep the first finished arrangement intact if a response is lost or the
 // player moves tiles before reconnecting.
 function submit(code,board,elapsedMs){
  const key='qless-submission:'+code;
  const previous=pending.get(code);
  if(previous?.task)return previous.task;
  let first=previous?.first;
  if(!first)try{first=JSON.parse(saved(key))}catch{}
  // Older queue entries stored only the tiles.
  if(Array.isArray(first))first={board:first};
  if(!first){
   if(!board)return null;
   first={board:board.map(({id,x,y,letter})=>({id,x,y,letter}))};
   if(elapsedMs!=null&&attemptStart!=null)first.finishedAt=attemptStart+elapsedMs;
   remember(key,JSON.stringify(first));
  }
  const entry={first};
  entry.task=request({op:'submit',code,board:first.board,finishedAt:first.finishedAt}).then(()=>{
   try{storage.removeItem(key)}catch{}
   return true;
  }).catch(()=>{entry.task=null;return false});
  pending.set(code,entry);
  return entry.task;
 }

 async function boards(code,token){
  const items=[];
  while(token===run){
   const page=await request({op:'compare',code,offset:items.length});
   items.push(...page.solutions);
   if(!page.more)return items;
  }
 }
 async function compare(code,board){
  const token=++run;
  clearTimeout(poll);
  // Defer the loading state so fast requests crossfade directly to the boards.
  const slow=setTimeout(()=>{
   if(token!==run)return;
   show('Compare Boards',[node('p','Loading boards…')],{loading:true});
  },300);
  try{
   if(board&&!await submit(code,board)){
    if(token===run)failed(()=>compare(code,board),'Couldn’t Send Board');
    return;
   }
   const solutions=await boards(code,token);
   if(token===run){
    const first=solutions.find(s=>s.mine);
    const alternate=board&&first&&arrangementKey(first.board)!==arrangementKey(board);
    render(code,solutions,alternate);
   }
  }catch{if(token===run)failed(()=>compare(code,board),'Couldn’t Load Boards')}
  finally{clearTimeout(slow)}
 }
 // Keep an anchor within a particular board, even if the viewport changes.
 // Save only after scrolling settles. Passing over a board isn't a read.
 function trackBoards(code,solutions,content,restore){
  const key='qless-position:'+code;
  const unread=new Map(solutions.filter(s=>!s.seen&&!s.mine).map(s=>[s.boardId,s]));
  const rows=[...content.children],sending=new Set();
  const header=dialog.querySelector('.panel-head'),jump=$('challenge-new');
  let timer,target,active=true;
  function refreshRow(){
   const row=[...$('challenge-recent').querySelectorAll('.recent-row')].find(el=>el.dataset.code===code);
   if(row){
    const newCount=unread.size;
    if(row.entry.count!==solutions.length||row.entry.unseen!==newCount){
     row.entry.count=solutions.length;row.entry.unseen=newCount;
     row.replaceChildren(...recentRow(row.entry).childNodes);
    }
    updateIndicator();
   }
  }
  function savePosition(){
   if(!dialog.open||!content.isConnected)return;
   const top=dialog.scrollTop+header.offsetHeight;
   const row=rows.find(el=>el.offsetTop+el.offsetHeight>top);
   if(row)remember(key,JSON.stringify({id:row.dataset.boardId,delta:top-row.offsetTop}));
  }
  function restorePosition(){
   try{
    const position=JSON.parse(saved(key));
    const row=rows.find(el=>el.dataset.boardId===position?.id);
    if(row&&Number.isFinite(position.delta))dialog.scrollTop=row.offsetTop-header.offsetHeight+position.delta;
   }catch{}
  }
  // The fade belongs only to the caption currently covering a board.
  const captions=rows.map(row=>row.querySelector('.player-caption'));
  function fadeBoards(top){
   // The wide layout has two independent sticky captions in a single row.
   const depths=rows.map(row=>row.offsetTop<top&&row.offsetTop+row.offsetHeight>top?
    Math.min(16,top-row.offsetTop):0);
   captions.forEach((caption,i)=>{
    const depth=depths[i]?depths[i]+'px':'';
    if(caption.style.getPropertyValue('--above')!==depth)caption.style.setProperty('--above',depth);
   });
  }
  function showNext(){
   const top=dialog.scrollTop+header.offsetHeight,bottom=dialog.scrollTop+dialog.clientHeight;
   fadeBoards(top);
   let above,below;
   for(const row of rows){
    if(!unread.has(row.dataset.boardId))continue;
    const y=row.offsetTop,h=row.offsetHeight;
    if(y+h*.35<top)above=row;
    else if(y+h*.65>bottom){below=row;break}
   }
   target=below||above;
   jump.hidden=!target;
   if(!target)return;
   const text=unread.size+' new';
   if(jump.firstElementChild.textContent!==text)jump.firstElementChild.textContent=text;
   jump.classList.toggle('above',!below);
   jump.setAttribute('aria-label',text+'. Jump to '+target.querySelector('strong').textContent+'’s board');
  }
  jump.onclick=()=>{
   if(!target)return;
   target.querySelector('button').focus({preventScroll:true});
   dialog.scrollTo({top:target.offsetTop-header.offsetHeight,behavior:reduced.matches?'instant':'smooth'});
  };
  async function read(boards){
   const ids=boards.map(el=>el.dataset.boardId).filter(id=>unread.has(id)&&!sending.has(id));
   if(!ids.length)return;
   ids.forEach(id=>sending.add(id));
   try{
    await request({op:'seen',code,boardIds:ids});
    for(const id of ids){
     unread.get(id).seen=true;
     unread.delete(id);
    }
    for(const el of boards){
     const mark=el.querySelector('.unread-mark');
     if(mark){mark.classList.add('read');mark.setAttribute('aria-hidden','true')}
    }
    if(active)showNext();
    if(active||!dialog.open||dialog.dataset.view==='detail')refreshRow();
   }catch{/* Leave unread until the next visit if the request failed. */}
   finally{ids.forEach(id=>sending.delete(id))}
  }
  function settled(){
   if(!active||document.hidden||!dialog.open||dialog.classList.contains('leaving'))return;
   savePosition();
   const top=dialog.scrollTop+header.offsetHeight,bottom=dialog.scrollTop+dialog.clientHeight;
   read(rows.filter(row=>{
    if(!unread.has(row.dataset.boardId))return false;
    const visible=Math.min(bottom,row.offsetTop+row.offsetHeight)-Math.max(top,row.offsetTop);
    return visible>=.65*Math.min(row.offsetHeight,bottom-top);
   }));
  }
  function changed(){
   clearTimeout(timer);
   if(document.hidden||!dialog.open)return;
   showNext();
   timer=setTimeout(settled,180);
  }
  function onBoardClick(event){
   const row=event.target.closest('.player-board');
   if(row)read([row]);
  }
  const size=new ResizeObserver(changed);
  size.observe(dialog);size.observe(header);
  if(restore)restorePosition();
  refreshRow();changed();
  dialog.addEventListener('scroll',changed,{passive:true});
  document.addEventListener('visibilitychange',changed);
  window.addEventListener('pagehide',savePosition);
  content.addEventListener('click',onBoardClick,true);
  stopTracking=()=>{
   active=false;
   // Focusing the sticky Close button can move the scroll container. Retain
   // the last settled reading position instead of sampling it during dismissal.
   clearTimeout(timer);size.disconnect();
   jump.hidden=true;jump.onclick=null;
   dialog.removeEventListener('scroll',changed);
   document.removeEventListener('visibilitychange',changed);
   window.removeEventListener('pagehide',savePosition);
   content.removeEventListener('click',onBoardClick,true);
   stopTracking=null;
  };
 }
 function render(code,solutions,alternate,scroll,previous){
  function expand(player,index){
   const position=dialog.scrollTop;
   show(player.label,[boardDetails(player,change=>fitPanel(dialog,change))],{view:'detail',time:player.elapsedMs,back:()=>{
    render(code,solutions,alternate,position,content);
    body.querySelectorAll('.compare-board')[index]?.focus({preventScroll:true});
   }});
  }
  const content=comparison(solutions,clockVisible(),expand,alternate,previous);
  let count=solutions.length;
  const current=show('Compare Boards',[content],{view:'boards',count});
  if(scroll!=null)dialog.scrollTop=scroll;
  trackBoards(code,solutions,content,scroll==null);
  // Append new solves without moving the reader back to the top.
  async function check(){
   if(current!==run||!dialog.open)return;
   if(!document.hidden){
    try{
     const update=await request({op:'open',code});
     if(current!==run)return;
     if(update.count>count){
      const next=await boards(code,current);
      if(current!==run||!dialog.open)return;
      stopTracking?.();
      solutions=next;
      count=next.length;
      fitPanel(dialog,()=>{
       setCount(count);
       comparison(solutions,clockVisible(),expand,alternate,content);
      });
      trackBoards(code,solutions,content);
     }
    }catch{/* Keep the current boards during transient network errors. */}
   }
   if(current===run)poll=setTimeout(check,12000);
  }
  poll=setTimeout(check,count===1?5000:12000);
 }
 async function land(code,play){
  landing=true;
  let current=++run;
  const slow=setTimeout(()=>{
   if(current===run)show('Q-Less Challenge',[node('p','Opening challenge…')],{loading:true});
  },250);
  try{
   const preview=await request({op:'open',code});
   if(!preview.solved&&preview.startedAt!=null&&saved('qless-submission:'+code)){
    const recovered=await submit(code);
    if(current!==run)return;
    if(recovered)return compare(code);
   }
   if(current!==run)return;
   if(preview.solved)return compare(code);
   const {options,values,save}=preferences('Share my time');
   const start=async()=>{
    try{
     action.disabled=true;
     const choice=values();
     const roll=await request({op:'start',code,...choice});
     if(current!==run||(!dialog.open&&preview.startedAt==null))return;
     if(preview.startedAt==null)save(choice);
     attemptStart=roll.startedAt;
     // Measure locally from the server's elapsed duration, not the absolute
     // wall time on a possibly skewed device.
     const elapsed=Math.max(0,roll.serverNow-roll.startedAt);
     landing=false;
     if(dialog.open)dialog.close();
     play({letters:roll.letters,startedAt:Date.now()-elapsed});
    }catch{if(current===run)failed(()=>land(code,play))}
   };
   const action=button('challenge-play','Play Challenge',start,true);
   // Reuse the initial delay across both requests, even on an automatic resume.
   if(preview.startedAt!=null)return await start();
   const header=node('div',null,'challenge-host');
   header.append(node('strong',preview.name),node('span',dayHeading(preview.createdAt)));
   if(preview.mode==='physical')header.append(node('span','Untimed'));
   if(preview.elapsedMs!=null&&clockVisible())header.append(node('time',timeLabel(preview.elapsedMs)));
   current=show('Q-Less Challenge',[header,node('p','Solve to see everyone’s boards.'),
    options,action],{view:'landing'});
  }catch{if(current===run)failed(()=>land(code,play))}
  finally{clearTimeout(slow)}
 }

 let laterUnread=false;
 function updateIndicator(){
  const tab=$('history-challenges');
  const hasNew=laterUnread||!!$('challenge-recent').querySelector('.new-boards');
  tab.toggleAttribute('data-unread',hasNew);
  tab.setAttribute('aria-label',hasNew?'Challenges, new boards':'Challenges');
 }
 function recentRow(entry){
  const {code,name,owner,count,status,unseen,createdAt}=entry;
  const row=node('button',null,'game-row recent-row');
  row.dataset.code=code;row.entry=entry;
  const meta=node('span',null,'game-meta'),label=node('strong',owner?'Your challenge':name);
  const clock=new Date(createdAt).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
  const info=[clock];
  if(entry.mode==='physical')info.push('Physical · Untimed');
  if(count>1)info.push(count+' boards');
  if(unseen)label.append(node('span',unseen+' new','new-boards'));
  meta.append(label,node('span',info.join(' · ')));
  const text={play:'Play',resume:'Resume',compare:count===1?'View':'Compare'}[status];
  const action=node('span',text,'recent-action');
  action.append(icon('history-back'));
  row.append(meta,action);
  row.onclick=()=>{
   if(status==='compare')return compare(code);
   if(new URL(location.href).searchParams.has('room'))window.open(link(code),'_blank','noopener');
   else location.assign(link(code));
  };
  return row;
 }
 function recent(root){
  const id=++feed,seen=new Set();
  let offset=0,lastDay;
  const list=node('div'),status=node('p','','recent-status');
  const more=button('challenge-more','More Challenges',load);
  more.hidden=true;
  status.setAttribute('role','status');
  root.replaceChildren(list,status,more);
  laterUnread=false;updateIndicator();
  const update=change=>root.hidden?change():fitPanel($('history-dialog'),change);
  async function load(){
   more.disabled=true;
   const slow=setTimeout(()=>{
    if(id!==feed)return;
    if(more.hidden)status.textContent='Loading challenges…';
    else more.textContent='Loading…';
   },180);
   try{
    const result=await request({op:'list',offset});
    if(id!==feed)return;
    update(()=>{
     for(const entry of result.challenges){
      if(seen.has(entry.code))continue;
      const day=dayHeading(entry.createdAt);
      if(day!==lastDay)list.append(node('h3',day,'history-day'));
      lastDay=day;
      list.append(recentRow(entry));seen.add(entry.code);
     }
     offset+=result.challenges.length;
     laterUnread=!!result.laterUnread;
     updateIndicator();
     status.textContent=seen.size?'':'No challenges yet.';
     if(!seen.size)status.prepend(icon('result-challenge'));
     more.textContent=laterUnread?'More Challenges · New':'More Challenges';more.hidden=!result.more;
    });
   }catch{
    if(id!==feed)return;
    update(()=>{
     status.textContent=navigator.onLine?'Couldn’t load challenges.':'You’re offline.';
     more.hidden=false;more.textContent='Try Again';
    });
   }finally{clearTimeout(slow);more.disabled=false}
  }
  load();
 }
 return {invite,land,submit,compare,recent};
}
