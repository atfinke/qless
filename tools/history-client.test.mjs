import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createArchive,deviceId,newId} from '../dist/history.mjs';
import {localDB} from './local-db.mjs';
import worker from '../dist/server/index.js';

class Store{
 getItem(k){return this[k]??null}
 setItem(k,v){this[k]=v}
 removeItem(k){delete this[k]}
}
const snapshot=()=>[...'LKNWLSTBSOAE'].map((letter,id)=>({
 letter,id,x:id*60,y:0
}));

test('a reload after an interrupted save retries the original solution with a stable browser identity',async()=>{
 const storage=new Store(), device=deviceId(storage), id=newId();
 const offline=createArchive(storage,async()=>{throw Error('offline')});
 const board=snapshot();
 await offline.record(id,board,12345,3210);
 board[3].x+=120;
 assert.equal(offline.unsaved,1);
 assert.equal(deviceId(storage),device);
 assert.notEqual(deviceId(new Store()),device);
 const received=[];
 const online=createArchive(storage,async payload=>received.push(payload));
 await Promise.all([online.flush(),online.flush()]);
 assert.deepEqual(received,[{op:'save',gameId:id,board:snapshot(),solvedAt:12345,elapsedMs:3210}]);
 assert.equal(online.unsaved,0);
 assert.equal(createArchive(storage,async()=>{}).unsaved,0);
});

test('blocked storage does not prevent session-only history or retries',async()=>{
 let online=false;
 const archive=createArchive(undefined,async()=>{if(!online)throw Error('offline')});
 await archive.record(newId(),snapshot(),1000,null);
 assert.equal(archive.unsaved,1);
 online=true;
 await archive.flush();
 assert.equal(archive.unsaved,0);
});

test('the preview database reopens with existing games and migrations intact',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'qless-test-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const file=join(dir,'test.sqlite');
 const headers={'Content-Type':'application/json','X-Qless-Device':newId()};
 async function visit(action){
  const DB=localDB(file);
  try{
   const response=await worker.fetch(new Request('https://example.test/api/history',{
    method:'POST',headers,body:JSON.stringify(action)
   }),{DB});
   assert.equal(response.status,200);
   return await response.json();
  }finally{DB.close()}
 }
 const board=snapshot(),gameId=newId();
 const positions=[[6,2],[5,1],[1,2],[3,2],[7,2],[0,2],[5,3],[4,2],[5,0],[2,2],[5,2],[5,4]];
 for(const d of board)[d.x,d.y]=positions[d.id].map(n=>n*60);
 await visit({op:'save',board,gameId,elapsedMs:7000,solvedAt:Date.now()});
 const {games}=await visit({op:'list'});
 assert.equal(games.length,1);
 assert.equal(games[0].gameId,gameId);
 assert.deepEqual(games[0].solutions[0].words,['SKATE','SNOWBALL']);
});

test('records sync spans older pages, appends later layouts once and stays private',async t=>{
 const DB=localDB();
 t.after(()=>DB.close());
 const a=newId(),b=newId(),requests=[];
 async function post(payload,device=a){
  const response=await worker.fetch(new Request('https://example.test/api/history',{
   method:'POST',headers:{'Content-Type':'application/json','X-Qless-Device':device},body:JSON.stringify(payload)
  }),{DB});
  assert.equal(response.status,200);
  return response.json();
 }
 const history=createArchive(undefined,body=>{
  if(body.op==='records')requests.push(body.offset);
  return post(body);
 });
 const positions=[[6,2],[5,1],[1,2],[3,2],[7,2],[0,2],[5,3],[4,2],[5,0],[2,2],[5,2],[5,4]];
 const board=snapshot().map((d,i)=>({...d,x:positions[i][0]*60,y:positions[i][1]*60}));
 const first=newId();
 await history.record(first,board,1000,100);
 for(let i=0;i<100;i++)await history.savePhysical(newId(),board,2000+i);
 assert.equal((await history.all()).length,101);
 assert.deepEqual(requests,[0,100]);
 const next=board.map(t=>({...t,x:t.y,y:t.x}));
 await history.record(first,next,5050,null);
 await history.record(first,next,5051,null);
 const games=await history.all();
 assert.deepEqual(requests,[0,100,101]);
 assert.equal(games.length,101);
 assert.equal(games[0].solutions.length,2);
 assert.equal(games[1].solutions[0].mode,'physical');
 assert.equal((await history.all())[0].solutions.length,2);
 assert.equal(requests.at(-1),102);
 assert.deepEqual(await post({op:'records'},b),{entries:[],more:false});
});
