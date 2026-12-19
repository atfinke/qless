import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import worker from '../dist/server/index.js';
const html=readFileSync(new URL('../dist/index.html',import.meta.url),'utf8');
test('public rolls always draw one real face per die and expose no debug win',()=>{
 assert.doesNotMatch(html,/preview-win|practiceRolls|practiceSelection/);
 const faceList=html.match(/^const faces=(.*);$/m)[1];
 const definitions=html.slice(html.indexOf('function roll('),html.indexOf('function position('));
 const roll=new Function('const faces='+faceList+';'+definitions+'return roll;')();
 const faces=new Function('return '+faceList)();
 const seen=faces.map(()=>new Set());
 for(let n=0;n<300;n++){
  const result=roll();assert.equal(result.length,faces.length);
  result.forEach((letter,i)=>{assert(faces[i].includes(letter));seen[i].add(letter)});
 }
 seen.forEach((letters,i)=>assert.equal(letters.size,new Set(faces[i]).size));
});
test('the local game serves the page and a test dictionary',async()=>{
 const page=await worker.fetch(new Request('http://localhost/'),{});
 assert.equal(page.status,200);
 assert.match(await page.text(),/<title>Q-Less<\/title>/);
 const words=await worker.fetch(new Request('http://localhost/wordlist.txt'),{});
 assert.equal(words.status,200);
 assert.match(await words.text(),/SNOWBALL/);
});
