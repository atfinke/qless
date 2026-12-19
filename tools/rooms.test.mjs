import {test} from 'node:test';
import assert from 'node:assert/strict';
import {localDB} from './local-db.mjs';
import {roomApi} from '../worker/api.mjs';
test('two players see the same board; conflicting grabs and occupied drops are resolved',async()=>{
 const DB=localDB();
 const call=async a=>roomApi(new Request('https://example.test/api/room',{method:'POST',body:JSON.stringify(a),headers:{'content-type':'application/json','origin':'https://example.test'}}),DB);
 const board=[...'MVHDRXWCCOAA'].map((letter,id)=>({letter,id,x:(id%4-2)*60,y:(Math.floor(id/4)-1)*60,z:id}));
 const create=await call({op:'create',board,name:'Ollie'});
 assert.equal(create.status,200);
 const {code,token,id}=await create.json();
 const second=await (await call({op:'join',code,name:'Jan'})).json();
 assert.equal(second.peers.length,2);
 assert.deepEqual(second.board,board);
 const grab=await (await call({op:'grab',code,token,i:0,round:0})).json();
 assert.equal(grab.locks[0],id);
 const blocked=await (await call({op:'grab',code,token:second.token,i:0,round:0})).json();
 assert.match(blocked.notice,/holding/);
 const drop=await (await call({op:'drop',code,token,i:0,x:-1,y:-1})).json();
 assert.notDeepEqual([drop.board[0].x,drop.board[0].y],[-60,-60]);
 assert.equal(new Set(drop.board.map(d=>d.x+','+d.y)).size,12);
 const sync=await (await call({op:'sync',code,token:second.token,cursor:{x:2,y:1,grab:false}})).json();
 assert.deepEqual(sync.board,drop.board);
 const check=await (await call({op:'sync',code,token})).json();
 assert.deepEqual(check.peers.find(p=>p.id===second.id).cursor,{x:2,y:1,grab:false});
 const reroll=await (await call({op:'roll',code,token,round:0,board})).json();
 assert(reroll.round>0);
 assert.equal(reroll.startedAt,reroll.round);
 assert.equal((await call({op:'sync',code,token:'wrong'})).status,401);
});
test('shared boards preserve fitting arrangements and clamp all drops',async()=>{
 const DB=localDB();
 const api=async a=>(await roomApi(new Request('https://example.test/api/room',{method:'POST',body:JSON.stringify(a),headers:{'content-type':'application/json'}}),DB)).json();
 const board=[...'MVHDRXWCCOAA'].map((letter,id)=>({letter,id,x:(id%4+7)*60,y:(Math.floor(id/4)+5)*60,z:id}));
 const {code,token,board:shared}=await api({op:'create',board});
 assert.equal(new Set(shared.map(d=>(d.x-board[d.id].x)+','+(d.y-board[d.id].y))).size,1);
 assert.deepEqual(shared,board,'compact groups retain their coordinates even far from world zero');
 await api({op:'grab',code,token,i:0,round:0});
 const {board:placed}=await api({op:'drop',code,token,i:0,x:-25,y:30});
 assert.deepEqual([placed[0].x,placed[0].y],[-120,1020]);
 assert.equal(new Set(placed.map(d=>d.x+','+d.y)).size,12);
});
test('an older cursor update cannot restore a hidden cursor',async()=>{
 const DB=localDB();
 const api=async a=>(await roomApi(new Request('https://example.test/api/room',{method:'POST',body:JSON.stringify(a),headers:{'content-type':'application/json'}}),DB)).json();
 const board=[...'MVHDRXWCCOAA'].map((letter,id)=>({letter,id,x:(id%4-2)*60,y:(Math.floor(id/4)-1)*60,z:id}));
 const {code,token,id}=await api({op:'create',board});
 await api({op:'sync',code,token,cursorSeq:3,cursor:{x:1,y:2,seq:3}});
 await api({op:'sync',code,token,cursorSeq:4,cursor:null});
 const r=await api({op:'sync',code,token,cursorSeq:3,cursor:{x:1,y:2,seq:3}});
 assert.equal(r.peers.find(p=>p.id===id).cursor,null);
});

test('a signed-in room player can change only their own name without rejoining',async()=>{
 const DB=localDB();
 const api=async a=>roomApi(new Request('https://example.test/api/room',{method:'POST',body:JSON.stringify(a),headers:{'content-type':'application/json'}}),DB);
 const board=[...'MVHDRXWCCOAA'].map((letter,id)=>({letter,id,x:(id%4-2)*60,y:(Math.floor(id/4)-1)*60,z:id}));
 const {code,token,id}=await (await api({op:'create',board,name:'Ollie'})).json();
 const guest=await (await api({op:'join',code,name:'Jan'})).json();
 const bad=await api({op:'name',code,token:'bogus',name:'Nope'});
 assert.equal(bad.status,401);
 await api({op:'name',code,token,name:'  Lavender  ',id:guest.id});
 const {peers}=await (await api({op:'sync',code,token:guest.token})).json();
 assert.equal(peers.find(p=>p.id===id).name,'Lavender');
 assert.equal(peers.find(p=>p.id===guest.id).name,'Jan');
});
test('a final placement publishes one persisted win and timer to both players',async()=>{
 const {default:worker}=await import('../dist/server/index.js');
 const DB=localDB();
 const api=async a=>(await worker.fetch(new Request('https://example.test/api/room',{method:'POST',body:JSON.stringify(a),headers:{'content-type':'application/json'}}),{DB})).json();
 const points=[...[...'SNOWBALL'].map((l,x)=>[l,x-3,0]),['S',2,-2],['K',2,-1],['T',2,1],['E',2,2]];
 const board=[...'LKNWLSTBSOAE'].map((letter,id)=>{
  const m=points.find(d=>d[0]===letter);m[0]=null;
  return {letter,id,x:m[1]*60,y:m[2]*60,z:id};
 });
 const placed={...board[11]};board[11].x=-60;board[11].y=180;
 const h=await api({op:'create',board});
 assert.equal(h.solvedAt,null);
 const g=await api({op:'join',code:h.code});
 const send=(p,a)=>api({...a,code:h.code,token:p.token});
 assert.equal((await send(h,{op:'grab',i:11,round:h.round})).solvedAt,null);
 await send(g,{op:'grab',i:0,round:h.round});
 const drop=await send(h,{op:'drop',i:11,x:placed.x/60,y:placed.y/60});
 assert.equal(drop.solvedAt,null,'wait until the last held die is put down');
 const release=await send(g,{op:'release',i:0});
 assert(Number.isFinite(release.solvedAt));
 for(const peer of [h,g]){
  const sync=await send(peer,{op:'sync'});
  assert.equal(sync.solvedAt,release.solvedAt);
  assert.equal(sync.startedAt,release.startedAt);
  assert.deepEqual(sync.board,release.board);
 }
 const reroll=await send(h,{op:'roll',round:h.round,board});
 assert.equal(reroll.solvedAt,null);
 assert(reroll.round!==h.round);
});
test('refresh reuses the same seat and releases that player’s abandoned grabs',async()=>{
 const db=localDB(),board=[...'MVHDRXWCCOAA'].map((letter,id)=>({letter,id,x:(id%4-2)*60,y:(Math.floor(id/4)-1)*60,z:id}));
 const api=async a=>(await roomApi(new Request('https://example.test/api/room',{method:'POST',body:JSON.stringify(a),headers:{'content-type':'application/json'}}),db)).json();
 const host=await api({op:'create',board}), guest=await api({op:'join',code:host.code,name:'Rider'});
 const send=(player,op,extras={})=>api({code:host.code,token:player.token,op,...extras});
 await send(guest,'grab',{i:0,round:guest.round,lease:'a'.repeat(32)});
 await send(host,'grab',{i:1,round:host.round,lease:'b'.repeat(32)});
 for(let i=0;i<9;i++){
  const resumed=await send(guest,'resume');
  assert.equal(resumed.id,guest.id);
  assert.equal(resumed.peers.length,2);
  assert.equal(resumed.locks[0],undefined);
  assert.equal(resumed.locks[1],host.id);
 }
 assert.deepEqual(await send(guest,'leave'),{left:true});
 await send(host,'leave');
 const next=await api({op:'join',code:host.code,name:'Next'});
 assert.equal(next.peers.length,1);
 assert.equal(next.locks[1],undefined);
 assert.equal(next.id[0],'0','the oldest seat may be reused without waiting');
});
test('a retried placement cannot move a tile from a newer grab',async()=>{
 const db=localDB(),board=[...'MVHDRXWCCOAA'].map((letter,id)=>({letter,id,x:(id%4-2)*60,y:(Math.floor(id/4)-1)*60,z:id}));
 const api=async a=>(await roomApi(new Request('https://example.test/api/room',{method:'POST',body:JSON.stringify(a),headers:{'content-type':'application/json'}}),db)).json();
 const host=await api({op:'create',board});
 const send=(op,extras={})=>api({op,code:host.code,token:host.token,...extras});
 const old='a'.repeat(32),fresh='b'.repeat(32);
 await send('grab',{i:0,round:host.round,lease:old});
 const committed=await send('drop',{i:0,x:3,y:2,lease:old});
 await send('grab',{i:0,round:host.round,lease:fresh});
 const duplicate=await send('drop',{i:0,x:-3,y:-2,lease:old});
 assert.match(duplicate.notice,/isn’t held/);
 assert.deepEqual(duplicate.board,committed.board);
 assert.equal(duplicate.locks[0],host.id);
 assert.equal((await send('drop',{i:0,x:-2,y:3,lease:fresh})).notice,'');
});

test('new valid layouts celebrate once, and moving back does not restart the clock',async()=>{
 const db=localDB(),board=[...'MVHDRXWCCOAA'].map((letter,id)=>({letter,id,x:(id%4-2)*60,y:(Math.floor(id/4)-1)*60,z:id}));
 const allowed=b=>[0,60].includes(b[0].x)&&b[0].y===-120;
 const api=async a=>(await roomApi(new Request('https://example.test/api/room',{method:'POST',body:JSON.stringify(a),headers:{'content-type':'application/json'}}),db,allowed)).json();
 const startedAt=Date.now()-10000,host=await api({op:'create',board,startedAt});
 assert.equal(host.startedAt,startedAt);
 const guest=await api({op:'join',code:host.code});
 const send=(p,op,extra={})=>api({op,code:host.code,token:p.token,...extra});
 const drop=async (x,y)=>{
  await send(host,'grab',{i:0,round:host.round});
  return send(host,'drop',{i:0,x,y});
 };
 const first=await drop(0,-2);
 assert.equal(first.wins.length,1);assert(first.solvedAt>=startedAt);
 const again=await drop(0,-2);
 assert.deepEqual(again.wins,first.wins);
 const second=await drop(1,-2);
 assert.equal(second.wins.length,2);assert.equal(second.solvedAt,first.solvedAt);
 const back=await drop(0,-2);
 assert.deepEqual(back.wins,second.wins);
 assert.deepEqual((await send(guest,'sync')).wins,second.wins);
 await send(host,'leave');
 assert.deepEqual((await send(guest,'sync')).board,back.board);
 const next=await api({op:'create',board:back.board,startedAt,solvedAt:back.solvedAt,wins:back.wins});
 assert.deepEqual(next.wins,second.wins);assert.equal(next.solvedAt,first.solvedAt);
 const reroll=await api({op:'roll',code:next.code,token:next.token,round:next.round,board});
 assert.deepEqual(reroll.wins,[]);assert.equal(reroll.solvedAt,null);
});
