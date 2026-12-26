import {test} from 'node:test';
import assert from 'node:assert/strict';
import {localDB} from './local-db.mjs';
import {arrangementKey} from '../dist/rules.mjs';
import worker from '../dist/server/index.js';

const hostKey='a'.repeat(32),guestKey='b'.repeat(32),gameId='c'.repeat(32);
const solvedAt=Date.now()-10000;
function snowball(){
 const points=[...[...'SNOWBALL'].map((letter,x)=>[letter,x,2]),['S',5,0],['K',5,1],['T',5,3],['E',5,4]];
 return [...'LKNWLSTBSOAE'].map((letter,id)=>{
  const [point]=points.splice(points.findIndex(p=>p[0]===letter),1);
  return {id,letter,x:point[1]*60,y:point[2]*60};
 });
}
function setup(t){
 const DB=localDB();
 t.after(()=>DB.close());
 const call=async(path,body,key,status=200)=>{
  const headers=new Headers({'Content-Type':'application/json'});
  if(key)headers.set('X-Qless-Device',key);
  const req=new Request('https://example.test/api/'+path,{method:'POST',headers,body:JSON.stringify(body)});
  const res=await worker.fetch(req,{DB});
  const result=await res.json();
  assert.equal(res.status,status,result.error);
  return result;
 };
 const list=(key=hostKey,offset=0)=>call('history',{op:'list',offset},key);
 const save=(props={},status=200)=>call('history',{op:'save',board:snowball(),gameId,solvedAt,elapsedMs:800,...props},hostKey,status);
 return {DB,call,list,save};
}

test('private games retain distinct normalized layouts and first times across retries',async t=>{
 const {list,save}=setup(t);
 const shifted=snowball().map(d=>({...d,x:d.x-300,y:d.y+120}));
 await save({board:shifted});
 const swapped=snowball();
 [swapped[0].x,swapped[4].x]=[swapped[4].x,swapped[0].x];
 await save({board:swapped,elapsedMs:1111,solvedAt:solvedAt+1000});
 const other=snowball().map(d=>({...d,x:d.y,y:d.x}));
 await save({board:other,solvedAt:solvedAt+2000,elapsedMs:null});
 await save({gameId:'d'.repeat(32),solvedAt:solvedAt+3000,elapsedMs:null});
 const {games,more}=await list();
 assert.equal(more,false);
 assert.equal(games.length,2);
 assert.equal(games[0].elapsedMs,null);
 const saved=games[1];
 assert.equal(saved.gameId,gameId);
 assert.equal(saved.mode,'solo');
 assert.equal(saved.letters,'LKNWLSTBSOAE');
 assert.equal(saved.solvedAt,solvedAt);
 assert.equal(saved.elapsedMs,800);
 assert.equal(saved.solutions.length,2);
 assert.deepEqual(saved.solutions[0].board,snowball());
 assert.deepEqual(saved.solutions[0].words,['SKATE','SNOWBALL']);
 assert.deepEqual(saved.solutions[1].board,other);
 assert.equal(saved.solutions[1].elapsedMs,null);
 assert.deepEqual((await list(guestKey)).games,[]);
});

test('the Worker derives words and rejects invalid credentials, layouts, dice, timestamps and unknown actions',async t=>{
 const {save,call,list}=setup(t);
 await call('history',{op:'list'},null,401);
 await call('history',{op:'save',device:hostKey},'wrong',401);
 await call('history',{op:'list',offset:-1},hostKey,400);
 await call('history',{op:'delete'},hostKey,400);
 await save({elapsedMs:-1},400);
 await save({gameId:'invalid'},400);
 for(const change of [{letter:'Q'},{letter:'M'},{x:null},{x:0.25},{x:0,y:0},{x:420,y:120}]){
  const board=snowball();
  Object.assign(board[0],change);
  await save({board},400);
 }
 await save({device:guestKey,words:['INVALID'],mode:'together',participants:['Injected']});
 assert.equal((await list(guestKey)).games.length,0);
 const [game]=(await list()).games;
 assert.deepEqual(game.participants,[]);
 assert.deepEqual(game.solutions[0].words,['SKATE','SNOWBALL']);
});

test('room wins reach both active players before the next poll, survive expiry and keep a stable game ID',async t=>{
 const {DB,call,list,save}=setup(t);
 const board=snowball();
 board[11].x=0;
 const host=await call('room',{op:'create',name:'One',board,gameId,startedAt:solvedAt},hostKey);
 const guest=await call('room',{op:'join',name:'Two',code:host.code},guestKey);
 assert.equal(guest.gameId,gameId);
 assert(!JSON.stringify(guest).includes(hostKey));
 const send=(op,updates={})=>call('room',{op,code:host.code,token:host.token,round:host.round,...updates},hostKey);
 await send('grab',{i:11});
 const won=await send('drop',{i:11,x:5,y:4});
 assert.equal(won.elapsedMs,won.solvedAt-solvedAt);
 assert(won.elapsedMs>=10000);
 assert.deepEqual(await list(guestKey),await list());
 const [saved]=(await list()).games;
 assert.equal(saved.gameId,gameId);
 assert.equal(saved.mode,'together');
 assert.deepEqual(saved.participants,['One','Two']);
 assert.equal(saved.elapsedMs,won.elapsedMs);
 await Promise.all([send('sync'),send('sync')]);
 await send('grab',{i:11});
 await send('release',{i:11});
 assert.notEqual((await send('roll',{board})).gameId,gameId);
 await DB.prepare('DELETE FROM qrooms WHERE code=?').bind(host.code).run();
 await save({board:snowball()});
 await save({board:snowball().map(d=>({...d,x:d.y,y:d.x})),solvedAt:won.solvedAt+2000,elapsedMs:null});
 const [hostSaved]=(await list()).games;
 assert.equal(hostSaved.solutions.length,2);
 assert.equal(hostSaved.solutions[1].mode,'solo');
 assert.equal((await list(guestKey)).games[0].solutions.length,1);
 assert.equal((await list('e'.repeat(32))).games.length,0);
});

test('pagination returns complete games in newest-first order',async t=>{
 const {list,save}=setup(t);
 for(let i=0;i<26;i++)await save({gameId:i.toString(16).padStart(32,'0'),solvedAt:solvedAt+i});
 const first=await list();
 assert.equal(first.games.length,25);
 assert.equal(first.more,true);
 assert.equal(first.games[0].solvedAt,solvedAt+25);
 const last=await list(hostKey,25);
 assert.equal(last.games.length,1);
 assert.equal(last.more,false);
 assert.equal(last.games[0].solvedAt,solvedAt);
});

test('room creation and legacy migration reject spoofed or no longer valid wins',async t=>{
 const {DB,call,list}=setup(t);
 const board=snowball();
 board[11].x=0;
 const wins=[arrangementKey(board),arrangementKey(snowball()).replace('A','Q')];
 const host=await call('room',{op:'create',gameId,board,startedAt:solvedAt-1000,solvedAt,wins},hostKey);
 assert.deepEqual(host.wins,[]);
 assert.equal(host.solvedAt,null);
 assert.equal(host.elapsedMs,null);
 await DB.prepare('UPDATE qrooms SET game_id=NULL,solved_at=?,win_history=? WHERE code=?')
  .bind(solvedAt,JSON.stringify(wins),host.code).run();
 const updated=await call('room',{op:'sync',code:host.code,token:host.token},hostKey);
 assert.match(updated.gameId,/^[0-9a-f]{32}$/);
 assert.deepEqual(updated.wins,[]);
 assert.equal(updated.solvedAt,null);
 assert.deepEqual((await list()).games,[]);
});

test('opening a solved board preserves prior Solo credit without retroactive credit for a guest',async t=>{
 const {save,call,list}=setup(t);
 const board=snowball(),wins=[arrangementKey(board)];
 await save();
 const host=await call('room',{op:'create',board,gameId,startedAt:solvedAt-800,solvedAt,wins},hostKey);
 const guest=await call('room',{op:'join',code:host.code},guestKey);
 assert.equal(guest.gameId,gameId);
 assert.deepEqual(guest.wins,wins);
 assert.equal(guest.elapsedMs,800);
 assert.equal((await list()).games[0].mode,'solo');
 assert.deepEqual((await list(guestKey)).games,[]);
 const fresh=await call('room',{op:'create',board},guestKey);
 const [saved]=(await list(guestKey)).games;
 assert.equal(saved.gameId,fresh.gameId);
 assert.equal(saved.mode,'together');
 assert.equal(saved.elapsedMs,fresh.elapsedMs);
});

test('older Workers can still add seats and deleting a room clears private device mappings',async t=>{
 const {DB,call}=setup(t);
 const host=await call('room',{op:'create',board:snowball()},hostKey);
 await DB.prepare('INSERT INTO qplayers SELECT ?,?,?,?,?,NULL')
  .bind('d'.repeat(32),host.code,'legacy','Player',Date.now()).run();
 const mappings=async()=>DB.prepare('SELECT COUNT(*) AS n FROM qplayer_devices').bind().first();
 assert.equal((await mappings()).n,1);
 await DB.prepare('DELETE FROM qrooms WHERE code=?').bind(host.code).run();
 assert.equal((await mappings()).n,0);
});
