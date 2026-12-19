import {arrangementKey} from '../dist/rules.mjs';
const faces=['MMLLBY','VFGKPP','HHNNRR','DFRLLW','RRDLGG','XKBSZN','WHHTTP','CCBTJD','CCMTTS','OIINNY','AEIOUU','AAEEOO'];
const cell=60, MAX_SPAN=12, LIMIT=48, DAY=86400000, TTL=6500, PRESENCE=11000, MAX=8;
const random=()=>crypto.randomUUID().replaceAll('-','');
const json=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store'}});
const error=(error,status)=>json({error},status);
const hex=(s,len)=>typeof s==='string'&&s.length===len&&/^[a-f0-9]+$/.test(s);
const validCoord=n=>Number.isInteger(n)&&Math.abs(n)<=48;
function validBoard(b){
 if(!Array.isArray(b)||b.length!==12)return null;
 let cells=new Set();
 for(const [i,d] of b.entries()){
  if(!d||d.id!==i||typeof d.letter!=='string'||d.letter.length!==1||!faces[i].includes(d.letter)||!validCoord(d.x/cell)||!validCoord(d.y/cell))return null;
  cells.add(d.x+','+d.y);
 }
 return cells.size===12?b.map(({id,letter,x,y})=>({id,letter,x,y,z:id})):null;
}
const cap=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
function bounds(board,i){
 const rest=board.filter(d=>d.id!==i),x=rest.map(d=>d.x/cell),y=rest.map(d=>d.y/cell);
 return [Math.max(-LIMIT,Math.max(...x)-MAX_SPAN),Math.min(LIMIT,Math.min(...x)+MAX_SPAN),
  Math.max(-LIMIT,Math.max(...y)-MAX_SPAN),Math.min(LIMIT,Math.min(...y)+MAX_SPAN)];
}
function closest(board,i,x,y,[l,r,t,b]=bounds(board,i)){
 const taken=new Set(board.filter(d=>d.id!==i).map(d=>d.x/cell+','+d.y/cell));
 x=cap(x,l,r);y=cap(y,t,b);
 let best=null,dist=Infinity;
 for(let gy=t;gy<=b;gy++)for(let gx=l;gx<=r;gx++){
  if(taken.has(gx+','+gy))continue;
  const d=(gx-x)**2+(gy-y)**2;
  if(d<dist){dist=d;best=[gx*cell,gy*cell]}
 }
 return best;
}
function fitBoard(board){
 const xs=board.map(d=>d.x/cell).sort((a,b)=>a-b),ys=board.map(d=>d.y/cell).sort((a,b)=>a-b);
 if(xs.at(-1)-xs[0]<=MAX_SPAN&&ys.at(-1)-ys[0]<=MAX_SPAN)return board;
 // Oversized solo layouts only: preserve the central cluster and tuck in outliers.
 const half=MAX_SPAN/2,left=cap(xs[5]-half,-LIMIT,LIMIT-MAX_SPAN),top=cap(ys[5]-half,-LIMIT,LIMIT-MAX_SPAN);
 const window=[left,left+MAX_SPAN,top,top+MAX_SPAN];
 const inside=d=>d.x/cell>=window[0]&&d.x/cell<=window[1]&&d.y/cell>=window[2]&&d.y/cell<=window[3];
 const placed=board.filter(inside);
 for(const d of board)if(!inside(d)){
  const [x,y]=closest(placed,d.id,d.x/cell,d.y/cell,window);
  placed.push({...d,x,y});
 }
 return placed.sort((a,b)=>a.id-b.id);
}
function cursorOf(c){
 if(!c||!Number.isFinite(c.x)||!Number.isFinite(c.y)||Math.abs(c.x)>64||Math.abs(c.y)>64)return null;
 const round=n=>Math.round(n*100)/100;
 const p=c.pose;
 const pose=p&&Number.isInteger(p.i)&&p.i>=0&&p.i<12&&[p.x,p.y,p.tilt,p.pitch,p.lift].every(Number.isFinite)&&Math.abs(p.x)<=50&&Math.abs(p.y)<=50
  ?{i:p.i,x:round(p.x),y:round(p.y),tilt:round(cap(p.tilt,-42,42)),pitch:round(cap(p.pitch,-35,35)),lift:round(cap(p.lift,0,1))}:null;
 return JSON.stringify({x:round(c.x),y:round(c.y),grab:c.grab===true,...(Number.isSafeInteger(c.seq)&&c.seq>=0?{seq:c.seq}:{}),...(Number.isFinite(c.time)&&c.time>=0?{time:Math.round(c.time)}:{}),...(pose?{pose}:{})});
}
export async function roomApi(req,db,isSolved=()=>false){
 if(req.method!=='POST')return error('Method not allowed.',405);
 const origin=req.headers.get('origin');
 if(origin&&origin!==new URL(req.url).origin)return error('That origin can’t join this room.',403);
 if(!req.headers.get('content-type')?.startsWith('application/json'))return error('Expected JSON.',415);
 let a;
 try{
  const reader=req.body?.getReader();let chunks=[],size=0;
  if(!reader)return error('Missing request.',400);
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>32768){await reader.cancel();return error('Request too large.',413)}chunks.push(value)}
  const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength}
  a=JSON.parse(new TextDecoder().decode(bytes));
 }catch{return error('Invalid request.',400)}
 if(!a||!['create','join','sync','grab','drop','release','roll','leave','resume','name'].includes(a.op))return error('Unknown room action.',400);
 const query=(sql,...args)=>db.prepare(sql).bind(...args),now=Date.now();
 let {code,token}=a;
 if(a.op==='create'){
  const board=validBoard(a.board);if(!board)return error('Reroll the solo board before sharing.',400);
  code=random();
  // Bounded cleanup of abandoned rooms; active rooms are never evicted.
  await query('DELETE FROM qrooms WHERE code IN (SELECT code FROM qrooms WHERE expires < ? LIMIT 12)',now).run();
  const fitted=fitBoard(board);
  const start=Number.isSafeInteger(a.startedAt)&&a.startedAt>1000000000000&&a.startedAt<=now?a.startedAt:0;
  const validWinKey=key=>typeof key==='string'&&key.length<=125&&/^(?:\d{1,3},\d{1,3},[A-Z];){11}\d{1,3},\d{1,3},[A-Z]$/.test(key);
  const wins=new Set(start&&Array.isArray(a.wins)?a.wins.slice(-240).filter(validWinKey):[]);
  const previouslySolved=start&&Number.isSafeInteger(a.solvedAt)&&a.solvedAt>=start&&a.solvedAt<=now?a.solvedAt:null;
  const openingWin=isSolved(fitted);
  if(openingWin)wins.add(arrangementKey(fitted));
  const solved=openingWin||wins.size?previouslySolved??now:null;
  await query('INSERT INTO qrooms (code,expires,v,round,board,locks,solved_at,win_history) VALUES (?, ?, 0, ?, ?, ?, ?, ?)',code,now+DAY,start,JSON.stringify(fitted),'{}',solved,JSON.stringify([...wins])).run();
 }
 if(!hex(code,32))return error('The invite link is invalid.',404);
 const getRoom=()=>query('SELECT v,round,board,locks,expires,solved_at,win_history FROM qrooms WHERE code=? AND expires>?',code,now).first();
 let row=await getRoom();
 if(!row)return error('This room closed. Start a new one.',404);
 let player,newPlayer=false;
 if(a.op==='create'||a.op==='join'){
  token=random();let id,joined=false;
  const name=String(a.name??'Player').trim().slice(0,24)||'Player';
  await query('DELETE FROM qplayers WHERE room=? AND seen<?',code,now-120000).run();
  for(let slot=0;slot<MAX;slot++){
   id=String(slot)+random().slice(0,11);
   const insert=await query('INSERT INTO qplayers SELECT ?,?,?,?,?,NULL WHERE (SELECT COUNT(*) FROM qplayers WHERE room=?)<? AND NOT EXISTS (SELECT 1 FROM qplayers WHERE room=? AND substr(id,1,1)=?)',token,code,id,name,now,code,MAX,code,String(slot)).run();
   if(insert.meta.changes){joined=true;break}
  }
  if(!joined)return error('This room is full.',409);
  player={id,seen:now,cursor:null};newPlayer=true;
 }else{
  if(!hex(token,32))return error('Join the room first.',401);
  player=await query('SELECT id,seen,cursor FROM qplayers WHERE room=? AND token=?',code,token).first();
  if(!player)return error('Your session ended. Open the invite again.',401);
 }
 if(a.op==='name'){
  if(typeof a.name!=='string')return error('Enter a name.',400);
  const name=a.name.trim().slice(0,24)||'Player';
  await query('UPDATE qplayers SET name=? WHERE room=? AND token=?',name,code,token).run();
 }
 if(Object.hasOwn(a,'cursor')){
  const seq=Number.isSafeInteger(a.cursorSeq)&&a.cursorSeq>=0?a.cursorSeq:null;
  const c=cursorOf(a.cursor)??(seq===null?null:JSON.stringify({hidden:true,seq}));
  if(c!==player.cursor||now-player.seen>2400)await query(
   "UPDATE qplayers SET seen=?,cursor=? WHERE token=? AND seen<=? AND (? IS NULL OR COALESCE(json_extract(cursor,'$.seq'),-1)<=?)",
   now,c,token,now,seq,seq).run();
 }else if(now-player.seen>2400)await query('UPDATE qplayers SET seen=? WHERE token=? AND seen<=?',now,token,now).run();
 let notice='', locks={}, board=[], wins=[];
 for(let tries=0;tries<5;tries++){
  if(!row)return error('This room closed.',404);
  notice='';
  const previousLocks=Object.entries(JSON.parse(row.locks));
  locks=Object.fromEntries(previousLocks.filter(([,l])=>l.until>now));
  board=JSON.parse(row.board);
  wins=JSON.parse(row.win_history);
  // Older rooms stored only the first solve time. Seed their current winning layout.
  if(row.solved_at&&!wins.length&&isSolved(board))wins.push(arrangementKey(board));
  const fitted=fitBoard(board);
  let dirty=fitted!==board||Object.keys(locks).length!==previousLocks.length;
  board=fitted;
  const i=a.i,l=locks[i];
  if(a.op==='leave'||a.op==='resume'){
   for(const [index,lock] of Object.entries(locks))if(lock.id===player.id){delete locks[index];dirty=true}
  }else if(a.op==='grab'&&Number.isInteger(i)&&i>=0&&i<12){
   if(a.round!==row.round)notice='The dice were rerolled.';
   else if(l&&l.id!==player.id)notice='Someone is holding that die.';
   else {locks[i]={id:player.id,until:now+TTL,...(hex(a.lease,32)?{lease:a.lease}:{})};dirty=true}
  }else if(['drop','release'].includes(a.op)&&Number.isInteger(i)&&i>=0&&i<12){
   if(l?.id!==player.id||(l.lease&&l.lease!==a.lease))notice='That die isn’t held anymore.';
   else{
    if(a.op==='drop'&&validCoord(a.x)&&validCoord(a.y)){
     const [x,y]=closest(board,i,a.x,a.y);Object.assign(board[i],{x,y});
    }
    delete locks[i];dirty=true;
   }
  }else if(a.op==='roll'){
   const next=validBoard(a.board);
   if(a.round!==row.round)notice='The dice were already rerolled.';
   else if(Object.keys(locks).length)notice='Wait until everyone puts their dice down.';
   else if(!next)notice='Couldn’t reroll that board.';
   else {board=fitBoard(next);row.round=Math.max(now,row.round+1);row.solved_at=null;wins=[];dirty=true}
  }else if(a.op==='sync'&&Array.isArray(a.held)){
   for(const i of a.held.slice(0,12))if(locks[i]?.id===player.id&&locks[i].until-now<TTL/2){locks[i].until=now+TTL;dirty=true}
  }
  if(!dirty)break;
  if(!Object.keys(locks).length&&isSolved(board)){
   const key=arrangementKey(board);
   if(!wins.includes(key))wins.push(key);
   row.solved_at??=now;
  }
  const result=await query('UPDATE qrooms SET v=v+1,round=?,board=?,locks=?,solved_at=?,win_history=? WHERE code=? AND v=?',row.round,JSON.stringify(board),JSON.stringify(locks),row.solved_at,JSON.stringify(wins),code,row.v).run();
  if(result.meta.changes){row.v++;break}
  if(tries===4)return error('The board is busy. Try again.',409);
  row=await getRoom();
 }
 if(a.op==='leave'){
  await query('DELETE FROM qplayers WHERE room=? AND token=?',code,token).run();
  return json({left:true});
 }
 const {results}=await query('SELECT id,name,cursor FROM qplayers WHERE room=? AND seen>? ORDER BY id',code,now-PRESENCE).all();
 return json({code,id:player.id,...(newPlayer?{token}:{}),v:row.v,round:row.round,startedAt:row.round>1000000000000?row.round:row.expires-DAY,solvedAt:row.solved_at,wins,board,locks:Object.fromEntries(Object.entries(locks).map(([k,l])=>[k,l.id])),notice,
  peers:results.map(p=>({...p,cursor:p.cursor?JSON.parse(p.cursor,(k,v)=>v?.hidden?null:v):null}))});
}
