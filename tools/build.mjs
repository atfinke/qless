import {readFile,writeFile,mkdir} from 'node:fs/promises';
const assets={};
for(const name of [
 'index.html','roll.mjs','rules.mjs','board.mjs','dice.mjs','word-worker.mjs','history.mjs','records.mjs',
 'panel.mjs','share.mjs','definitions.mjs','challenge.mjs','comparison.mjs',
 'import.mjs','editor.mjs','photo-reader.mjs','photo-worker.mjs','photo-resolver.mjs','history.css'
])assets['/'+name]=await readFile('dist/'+name,'utf8');
if(process.env.QLESS_HOME){
 const home=new URL(process.env.QLESS_HOME);
 if(home.protocol!=='https:'||home.username||home.password||home.pathname!=='/'||home.search||home.hash)
  throw new Error('QLESS_HOME must be an HTTPS origin');
 assets['/index.html']=assets['/index.html'].replace('</head>',`<meta name="qless-home" content="${home.origin}"></head>`);
}
assets['/wordlist.txt']=await readFile(process.env.QLESS_WORDLIST||'examples/wordlist.txt','utf8');
const shared=['rules','board','dice'].map(name=>assets['/'+name+'.mjs']).join('\n');
const source=(shared+'\n'+await readFile('worker/api.mjs','utf8')).replace(/^import .*\.mjs.*;\n/gm,'').replace(/^export /gm,'');
const worker=source+'\nconst assets='+JSON.stringify(assets)+';\n'+`
let dict;
function isSolved(board){
 const {complete,words}=wordsOnBoard(board);
 if(!complete)return false;
 dict??=new Set(assets['/wordlist.txt'].trim().toUpperCase().split(/\\s+/));
 return words.every(({word})=>dict.has(word));
}
export default {async fetch(req,env){
 const p=new URL(req.url).pathname;
 if(p==='/api/challenge'){
  try{return env.DB?await challengeApi(req,env.DB,isSolved):error('Challenges are unavailable.',503)}
  catch(e){console.error('Q-less challenge:',e.message);return error('Could not access this challenge.',503)}
 }
 if(p==='/api/history'){
  try{return env.DB?await historyApi(req,env.DB,isSolved):error('History is unavailable.',503)}
  catch(e){console.error('Q-less history:',e.message);return error('Could not access game history.',503)}
 }
 if(p==='/api/room'){
  try{return env.DB?await roomApi(req,env.DB,isSolved):error('Rooms aren’t available right now.',503)}
  catch(e){console.error('Q-less room:',e.message);return error('Room connection interrupted. Try again.',503)}
 }
 if(req.method!=='GET'&&req.method!=='HEAD')return new Response(null,{status:405});
 const body=assets[p==='/'?'/index.html':p];
 if(typeof body!=='string')return new Response('Not found',{status:404});
 return new Response(req.method==='HEAD'?null:body,{headers:{'Content-Type':p.endsWith('.txt')?'text/plain; charset=utf-8':p.endsWith('.mjs')?'text/javascript; charset=utf-8':p.endsWith('.css')?'text/css; charset=utf-8':'text/html; charset=utf-8','Cache-Control':p.endsWith('.txt')?'public, max-age=604800':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
}};
`;
await mkdir('dist/server',{recursive:true});await writeFile('dist/server/index.js',worker);
