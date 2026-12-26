import {arrangementKey,wordsOnBoard,validatedWins} from '../dist/rules.mjs';
import {cell,MAX_SPAN,LIMIT,cap,bounds,closest} from '../dist/board.mjs';
import {faces} from '../dist/dice.mjs';
const DAY=86400000, TTL=6500, PRESENCE=11000, MAX=8;
const random=()=>crypto.randomUUID().replaceAll('-','');
const json=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store'}});
const error=(error,status)=>json({error},status);
const hex=(s,len)=>typeof s==='string'&&s.length===len&&/^[a-f0-9]+$/.test(s);
const validCoord=n=>Number.isInteger(n)&&Math.abs(n)<=LIMIT;
function validBoard(b){
 if(!Array.isArray(b)||b.length!==12)return null;
 let cells=new Set();
 for(const [i,d] of b.entries()){
  if(!d||d.id!==i||typeof d.letter!=='string'||d.letter.length!==1||!faces[i].includes(d.letter)||!Number.isInteger(d.x)||!Number.isInteger(d.y)||!validCoord(d.x/cell)||!validCoord(d.y/cell))return null;
  cells.add(d.x+','+d.y);
 }
 return cells.size===12?b.map(({id,letter,x,y})=>({id,letter,x,y,z:id})):null;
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
async function readAction(req){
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
 return a&&typeof a==='object'?a:error('Invalid request.',400);
}
// A private bearer credential is sent only in headers. Never expose it to peers.
async function deviceId(req){
 const key=req.headers.get('X-Qless-Device');
 if(!hex(key,32))return null;
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
function physicalSource(mode){
 return mode==='physical'?{mode:'physical'}:{};
}
function solution(board,solvedAt,elapsedMs,mode){
 const left=Math.min(...board.map(d=>d.x)),top=Math.min(...board.map(d=>d.y));
 return {
  ...physicalSource(mode),
  layout:arrangementKey(board),letters:board.map(d=>d.letter).join(''),solvedAt,elapsedMs,
  board:board.map(({id,letter,x,y})=>({id,letter,x:x-left,y:y-top})),
  words:wordsOnBoard(board).words.map(w=>w.word)
 };
}
function readSolution(row){
 const {letters,board,words,solvedAt,elapsedMs,mode:source}=JSON.parse(row.detail);
 const mode=row.participants?'together':source==='physical'?'physical':'solo';
 const participants=row.participants?JSON.parse(row.participants):[];
 return {gameId:row.game_id,letters,solution:{board,words,solvedAt,elapsedMs,mode,participants}};
}
// History sorts by most recent solve. A later layout moves a whole game
// between pages, so sync records in insertion order over append-only saves.
async function recordEntries(db,device,offset){
 const size=100;
 const {results}=await db.prepare(`
  SELECT game_id,detail,participants FROM qsolutions WHERE device=? ORDER BY rowid LIMIT ? OFFSET ?
 `).bind(device,size+1,offset).all();
 return json({entries:results.slice(0,size).map(readSolution),more:results.length>size});
}
async function listGames(db,device,offset){
 const pageSize=25;
 const {results}=await db.prepare(`
  WITH page AS (
   SELECT game_id,MAX(solved_at) AS latest FROM qsolutions WHERE device=?
   GROUP BY game_id ORDER BY latest DESC, game_id LIMIT ? OFFSET ?
  )
  SELECT s.game_id,s.detail,s.participants FROM page JOIN qsolutions s ON s.game_id=page.game_id
  WHERE s.device=? ORDER BY page.latest DESC,s.game_id,s.solved_at,s.rowid
 `).bind(device,pageSize+1,offset,device).all();
 const games=new Map();
 for(const row of results){
  const {gameId,letters,solution}=readSolution(row);
  const {mode,participants,solvedAt,elapsedMs}=solution;
  if(!games.has(gameId)){
   if(games.size===pageSize)return json({games:[...games.values()],more:true});
   games.set(gameId,{gameId,mode,letters,participants,solvedAt,elapsedMs,solutions:[]});
  }
  const game=games.get(gameId);
  if(mode==='together'){
   game.mode=mode;
   game.participants=participants;
  }
  game.solutions.push(solution);
 }
 return json({games:[...games.values()],more:false});
}
export async function historyApi(req,db,isSolved=()=>false){
 const a=await readAction(req);
 if(a instanceof Response)return a;
 const device=await deviceId(req);
 if(!device)return error('This device has no history key.',401);
 if(a.op==='list'||a.op==='records'){
  const offset=a.offset??0;
  if(!Number.isSafeInteger(offset)||offset<0)return error('Invalid offset.',400);
  return a.op==='list'?listGames(db,device,offset):recordEntries(db,device,offset);
 }
 if(a.op!=='save')return error('Unknown history action.',400);
 const {gameId,solvedAt,elapsedMs}=a,board=validBoard(a.board);
 if(a.mode==='physical'&&elapsedMs!==null)return error('Physical games are untimed.',400);
 if(!hex(gameId,32)||!Number.isSafeInteger(solvedAt)||solvedAt<0||solvedAt>8640000000000000||
    !(elapsedMs===null||Number.isSafeInteger(elapsedMs)&&elapsedMs>=0&&elapsedMs<=solvedAt)){
  return error('Invalid game or solve time.',400);
 }
 if(!board||!isSolved(board))return error('A valid solution is required.',400);
 const entry=solution(board,solvedAt,elapsedMs,a.mode);
 // The game cannot silently change its dice, even on simultaneous submissions.
 const saved=await db.prepare(`
  INSERT OR IGNORE INTO qsolutions (device,game_id,layout,letters,solved_at,detail)
  SELECT ?,?,?,?,?,? WHERE NOT EXISTS (
   SELECT 1 FROM qsolutions WHERE device=? AND game_id=? AND letters<>?
  )
 `).bind(device,gameId,entry.layout,entry.letters,solvedAt,JSON.stringify(entry),device,gameId,entry.letters).run();
 if(!saved.meta.changes){
  const match=await db.prepare('SELECT detail FROM qsolutions WHERE device=? AND game_id=? AND layout=? AND letters=?')
   .bind(device,gameId,entry.layout,entry.letters).first();
  if(!match||JSON.parse(match.detail).mode!==entry.mode)return error('This game conflicts with a saved board.',409);
 }
 return json({saved:true});
}
async function listChallenges(db,device,offset){
 const pageSize=25;
 // Include earlier challenges even if they predate the invitation list.
 // Retrieve only public host metadata and the caller's progress.
 const {results}=await db.prepare(`
  WITH visible AS (
   SELECT code FROM qchallenges WHERE owner=?
   UNION SELECT code FROM qattempts WHERE device=?
   UNION SELECT code FROM qchallenge_views WHERE device=?
  ), ranked AS (
   SELECT c.code,c.name,c.rowid AS seq,c.owner=? AS owner,
    json_extract(c.detail,'$.solvedAt') AS createdAt,
    json_extract(c.detail,'$.elapsedMs') AS elapsedMs,
    json_extract(c.detail,'$.mode') AS mode,
    a.started_at,a.detail IS NOT NULL AS solved,
    (SELECT COUNT(*) FROM qchallenge_reads r WHERE r.device=? AND r.code=c.code) AS receipts
   FROM visible JOIN qchallenges c ON c.code=visible.code
   LEFT JOIN qattempts a ON a.code=c.code AND a.device=?
  ), page AS (
   SELECT * FROM ranked ORDER BY createdAt DESC,seq DESC LIMIT ? OFFSET ?
  )
  SELECT page.*,EXISTS(
   SELECT 1 FROM (SELECT * FROM ranked ORDER BY createdAt DESC,seq DESC LIMIT -1 OFFSET ?) older
   WHERE (older.owner OR older.solved) AND older.receipts <
    (SELECT COUNT(*) FROM qattempts WHERE code=older.code AND detail IS NOT NULL)
  ) AS later_unread,CASE WHEN owner OR solved THEN
   1+(SELECT COUNT(*) FROM qattempts WHERE code=page.code AND detail IS NOT NULL)
   END AS total
  FROM page ORDER BY createdAt DESC,seq DESC
 `).bind(device,device,device,device,device,device,pageSize+1,offset,offset+pageSize).all();
 const challenges=results.slice(0,pageSize).map(row=>{
  const {code,name,createdAt,elapsedMs,total:count}=row;
  const status=count!==null?'compare':row.started_at===null?'play':'resume';
  // The viewer's own board is never stored as a read receipt.
  const unseen=count===null?0:count-1-row.receipts;
  return {code,name,createdAt,elapsedMs,owner:!!row.owner,status,count,unseen,...physicalSource(row.mode)};
 });
 const more=results.length>pageSize;
 // Only expose whether another page has a new board, never a non-solver's results.
 if(more)return json({challenges,more,laterUnread:!!results[0].later_unread});
 return json({challenges,more});
}
export async function challengeApi(req,db,isSolved=()=>false){
 const a=await readAction(req);
 if(a instanceof Response)return a;
 const device=await deviceId(req);
 if(!device)return error('This device has no history key.',401);
 const query=(sql,...args)=>db.prepare(sql).bind(...args),now=Date.now();
 const name=typeof a.name==='string'&&a.name.trim().slice(0,24)||'Player';
 const offset=a.offset??0;
 if(!Number.isSafeInteger(offset)||offset<0)return error('Invalid offset.',400);
 if(a.op==='list')return listChallenges(db,device,offset);
 if(a.op==='create'){
  const board=validBoard(a.board),elapsedMs=a.elapsedMs??null,code=random();
  if(a.mode==='physical'&&elapsedMs!==null)return error('Physical games are untimed.',400);
  if(!board||!isSolved(board))return error('A valid solution is required.',400);
  if(elapsedMs!==null&&(!Number.isSafeInteger(elapsedMs)||elapsedMs<0||elapsedMs>now))return error('Invalid solve time.',400);
  await query('INSERT INTO qchallenges (code,owner,name,detail) VALUES (?,?,?,?)',
   code,device,name,JSON.stringify(solution(board,now,elapsedMs,a.mode))).run();
  return json({code});
 }
 const {code,op}=a;
 if(!['preview','open','start','submit','compare','seen'].includes(op))return error('Unknown challenge action.',400);
 const host=hex(code,32)&&await query(`
  SELECT owner,name,detail,EXISTS(
   SELECT 1 FROM qchallenge_reads r WHERE r.device=? AND r.code=c.code AND r.board_id='host'
  ) AS seen FROM qchallenges c WHERE code=?
 `,device,code).first();
 if(!host)return error('This challenge is unavailable.',404);
 const original=JSON.parse(host.detail),owner=host.owner===device;
 if(op==='start'){
  if(owner)return error('You created this challenge.',409);
  if(a.showTime!==undefined&&typeof a.showTime!=='boolean')return error('Invalid timer setting.',400);
  await query('INSERT OR IGNORE INTO qattempts (code,device,name,started_at,show_time,board_id) VALUES (?,?,?,?,?,?)',
   code,device,name,now,a.showTime===false?0:1,random()).run();
 }
 const attempt=await query('SELECT board_id,started_at,show_time,detail IS NOT NULL AS solved FROM qattempts WHERE code=? AND device=?',code,device).first();
 const startedAt=attempt?.started_at??null,solved=owner||!!attempt?.solved;
 if(op==='preview'||op==='open'){
  const preview={name:host.name,elapsedMs:original.elapsedMs,startedAt,solved,...physicalSource(original.mode)};
  if(op==='preview')return json(preview);
  if(!owner&&!attempt)await query('INSERT OR IGNORE INTO qchallenge_views (device,code) VALUES (?,?)',device,code).run();
  const count=solved?(await query('SELECT 1+COUNT(*) AS n FROM qattempts WHERE code=? AND detail IS NOT NULL',code).first()).n:null;
  return json({...preview,createdAt:original.solvedAt,count});
 }
 if(op==='start')return json({letters:original.letters,startedAt,serverNow:now});
 if(op==='submit'){
  if(!attempt)return error('Start this challenge first.',403);
  const board=validBoard(a.board);
  if(!board||board.some(d=>d.letter!==original.letters[d.id]))return error('Use the original challenge letters.',400);
  if(!isSolved(board))return error('A valid solution is required.',400);
  // Use the winning move, even for an offline retry. The server owns the
  // attempt window and delivery order. Older clients sent no finish timestamp.
  if(a.finishedAt!==undefined&&(!Number.isSafeInteger(a.finishedAt)||a.finishedAt<startedAt))
   return error('Invalid finish time.',400);
  const finish=Math.min(a.finishedAt??now,now);
  // A lost response or a second tab must never replace the first solution.
  await query('UPDATE qattempts SET detail=? WHERE code=? AND device=? AND detail IS NULL',
   JSON.stringify(solution(board,now,attempt.show_time?Math.max(0,finish-startedAt):null)),code,device).run();
 }else if(!solved)return error('Solve the challenge to compare boards.',403);
 if(op==='seen'){
  if(!Array.isArray(a.boardIds)||!a.boardIds.length||
   a.boardIds.some(id=>id!=='host'&&!hex(id,32)))return error('Invalid board identifiers.',400);
  const ids=new Set(a.boardIds);
  ids.delete(owner?'host':attempt.board_id);
  const guests=[...ids].filter(id=>id!=='host');
  // Validate the complete batch before writing. Reading boards out of order
  // or retrying a stale batch cannot dismiss any other player's solution.
  if(guests.length){
   const {n}=await query(`
    SELECT COUNT(*) AS n FROM qattempts WHERE code=? AND detail IS NOT NULL
    AND board_id IN (SELECT value FROM json_each(?))
   `,code,JSON.stringify(guests)).first();
   if(n!==guests.length)return error('Unknown board.',400);
  }
  if(ids.size)await query(`
   INSERT OR IGNORE INTO qchallenge_reads(device,code,board_id)
   SELECT ?,?,value FROM json_each(?)
  `,device,code,JSON.stringify([...ids])).run();
  return json({seen:true});
 }
 // Keep the creator and this device visible even on widely shared links.
 const skip=op==='compare'?offset:0;
 const take=skip?50:49;
 const {results}=await query(`
  SELECT a.board_id,a.device,a.name,a.detail,r.board_id IS NOT NULL AS seen
  FROM qattempts a LEFT JOIN qchallenge_reads r
   ON r.device=? AND r.code=a.code AND r.board_id=a.board_id
  WHERE a.code=? AND a.detail IS NOT NULL
  ORDER BY (a.device=?) DESC,json_extract(a.detail,'$.solvedAt'),a.rowid LIMIT ? OFFSET ?
 `,device,code,device,take+1,Math.max(0,skip-1)).all();
 const show=(row,mine)=>{
  const {board,words,elapsedMs,mode}=JSON.parse(row.detail);
  return {name:row.name,board,words,elapsedMs,mine,boardId:row.board_id,seen:mine||!!row.seen,...physicalSource(mode)};
 };
 const solutions=results.slice(0,take).map(row=>show(row,row.device===device));
 if(!skip)solutions.unshift(show({...host,board_id:'host'},owner));
 return json(results.length>take?{solutions,more:true}:{solutions});
}
export async function roomApi(req,db,isSolved=()=>false){
 const a=await readAction(req);
 if(a instanceof Response)return a;
 if(!a||!['create','join','sync','grab','drop','release','roll','leave','resume','name'].includes(a.op))return error('Unknown room action.',400);
 const query=(sql,...args)=>db.prepare(sql).bind(...args),now=Date.now();
 let {code,token}=a;
 let recordOpening=false;
 if(a.op==='create'){
  const board=validBoard(a.board);if(!board)return error('Reroll the solo board before sharing.',400);
  code=random();
  // Bounded cleanup of abandoned rooms; active rooms are never evicted.
  await query('DELETE FROM qrooms WHERE code IN (SELECT code FROM qrooms WHERE expires < ? LIMIT 12)',now).run();
  const fitted=fitBoard(board);
  const start=Number.isSafeInteger(a.startedAt)&&a.startedAt>1000000000000&&a.startedAt<=now?a.startedAt:0;
  const wins=start&&Array.isArray(a.wins)?validatedWins(fitted,a.wins,isSolved):[];
  const previouslySolved=start&&Number.isSafeInteger(a.solvedAt)&&a.solvedAt>=start&&a.solvedAt<=now?a.solvedAt:null;
  const openingWin=isSolved(fitted);
  recordOpening=openingWin&&!wins.includes(arrangementKey(fitted));
  if(recordOpening)wins.push(arrangementKey(fitted));
  const solved=openingWin||wins.length?previouslySolved??now:null;
  const gameId=hex(a.gameId,32)?a.gameId:random();
  await query('INSERT INTO qrooms (code,expires,v,round,board,locks,solved_at,win_history,game_id) VALUES (?, ?, 0, ?, ?, ?, ?, ?, ?)',code,now+DAY,start,JSON.stringify(fitted),'{}',solved,JSON.stringify(wins),gameId).run();
 }
 if(!hex(code,32))return error('The invite link is invalid.',404);
 const getRoom=()=>query('SELECT v,round,board,locks,expires,solved_at,win_history,game_id FROM qrooms WHERE code=? AND expires>?',code,now).first();
 let row=await getRoom();
 if(!row)return error('This room closed. Start a new one.',404);
 let player,newPlayer=false;
 if(a.op==='create'||a.op==='join'){
  token=random();let id,joined=false;
  const name=String(a.name??'Player').trim().slice(0,24)||'Player';
  await query('DELETE FROM qplayers WHERE room=? AND seen<?',code,now-120000).run();
  for(let slot=0;slot<MAX;slot++){
   id=String(slot)+random().slice(0,11);
   const insert=await query('INSERT INTO qplayers (token,room,id,name,seen) SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM qplayers WHERE room=?)<? AND NOT EXISTS (SELECT 1 FROM qplayers WHERE room=? AND substr(id,1,1)=?)',token,code,id,name,now,code,MAX,code,String(slot)).run();
   if(insert.meta.changes){joined=true;break}
  }
  if(!joined)return error('This room is full.',409);
  player={id,seen:now,cursor:null};newPlayer=true;
 }else{
  if(!hex(token,32))return error('Join the room first.',401);
  player=await query('SELECT id,seen,cursor FROM qplayers WHERE room=? AND token=?',code,token).first();
  if(!player)return error('Your session ended. Open the invite again.',401);
 }
 if(newPlayer||a.op==='resume'){
  const device=await deviceId(req);
  if(device)await query('INSERT OR IGNORE INTO qplayer_devices (token,device) SELECT token,? FROM qplayers WHERE token=?',device,token).run();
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
  // Upgrade existing rooms once, in the same versioned write as the move.
  const legacy=!row.game_id;
  if(legacy){
   row.game_id=random();
   wins=validatedWins(board,wins,isSolved);
   if(row.solved_at&&!wins.length&&isSolved(board))wins.push(arrangementKey(board));
   if(!wins.length)row.solved_at=null;
  }
  const fitted=fitBoard(board);
  let dirty=legacy||recordOpening||fitted!==board||Object.keys(locks).length!==previousLocks.length;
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
   else {board=fitBoard(next);row.game_id=random();row.round=Math.max(now,row.round+1);row.solved_at=null;wins=[];dirty=true}
  }else if(a.op==='sync'&&Array.isArray(a.held)){
   for(const i of a.held.slice(0,12))if(locks[i]?.id===player.id&&locks[i].until-now<TTL/2){locks[i].until=now+TTL;dirty=true}
  }
  if(!dirty)break;
  let capture=null;
  if(!Object.keys(locks).length&&isSolved(board)){
   const key=arrangementKey(board);
   const fresh=!wins.includes(key);
   if(fresh)wins.push(key);
   row.solved_at??=now;
   if(recordOpening||fresh){
    const start=row.round>1000000000000?row.round:row.expires-DAY;
    const elapsed=wins.length===1?Math.max(0,row.solved_at-start):null;
    capture=JSON.stringify({...solution(board,elapsed===null?now:row.solved_at,elapsed),activeSince:now-PRESENCE});
   }
  }
  const result=await query('UPDATE qrooms SET v=v+1,round=?,board=?,locks=?,solved_at=?,win_history=?,game_id=?,solution=? WHERE code=? AND v=?',row.round,JSON.stringify(board),JSON.stringify(locks),row.solved_at,JSON.stringify(wins),row.game_id,capture,code,row.v).run();
  if(result.meta.changes){row.v++;break}
  if(tries===4)return error('The board is busy. Try again.',409);
  recordOpening=false;
  row=await getRoom();
 }
 if(a.op==='leave'){
  await query('DELETE FROM qplayers WHERE room=? AND token=?',code,token).run();
  return json({left:true});
 }
 const {results}=await query('SELECT id,name,cursor FROM qplayers WHERE room=? AND seen>? ORDER BY id',code,now-PRESENCE).all();
 const startedAt=row.round>1000000000000?row.round:row.expires-DAY;
 const elapsedMs=row.solved_at!=null&&wins[0]===arrangementKey(board)?Math.max(0,row.solved_at-startedAt):null;
 return json({code,id:player.id,...(newPlayer?{token}:{}),v:row.v,round:row.round,gameId:row.game_id,startedAt,elapsedMs,solvedAt:row.solved_at,wins,board,locks:Object.fromEntries(Object.entries(locks).map(([k,l])=>[k,l.id])),notice,
  peers:results.map(p=>({...p,cursor:p.cursor?JSON.parse(p.cursor,(k,v)=>v?.hidden?null:v):null}))});
}
