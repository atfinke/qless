import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {localDB} from './local-db.mjs';
import worker from '../dist/server/index.js';
const DB=localDB(process.env.QLESS_DB || 'qless.local.sqlite');
const arg=process.argv.slice(2);
const port=Number(arg[arg.indexOf('--port')+1])||Number(process.env.PORT)||4173;
createServer(async(req,res)=>{
 try{
  const href='http://'+req.headers.host+req.url;
  if(req.url==='/__qa'){
   res.setHeader('Content-Type','text/html');
   res.end('<!doctype html><title>Q-less layout test</title><style>body{margin:0;background:#14231d;color:white;display:flex;gap:8px;flex-wrap:wrap}iframe{border:0;display:block}</style><div>320 × 560<iframe title="Phone portrait" src="/" width="320" height="560"></iframe></div><div>653 × 280<iframe title="Phone landscape" src="/" width="653" height="280"></iframe></div><div>820 × 740<iframe title="Tablet" src="/" width="820" height="740"></iframe></div>');
   return;
  }
  const reply=await worker.fetch(new Request(href,{method:req.method,headers:req.headers,...(req.method==='GET'||req.method==='HEAD'?{}:{body:Readable.toWeb(req),duplex:'half'})}),{DB});
  res.writeHead(reply.status,Object.fromEntries(reply.headers));
  if(reply.body)Readable.fromWeb(reply.body).pipe(res);else res.end();
 }catch(e){console.error(e);res.writeHead(500).end()}
}).listen(port,process.env.QLESS_HOST||'0.0.0.0');
