import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDefinitionPreloader,definitionFor,resultDefinition} from '../dist/definitions.mjs';

test('results keep one readable sense, preserving short definitions and internal punctuation',()=>{
 assert.equal(resultDefinition('To move quickly.'),'To move quickly.');
 assert.equal(resultDefinition('A thin coating of frozen water. See also ice.'),'A thin coating of frozen water.');
 const first='A cloth used to shade a window from direct sunlight';
 assert.equal(resultDefinition(first+', especially during the warmest months of the year.'),first+'.');
 assert.equal(resultDefinition('A small, quick movement; a twitch.'),'A small, quick movement; a twitch.');
});

const source='https://en.wiktionary.org/wiki/boat';
const entry={
 word:'boats',license:{name:'CC BY-SA 3.0'},sourceUrls:[source,source+'s'],
 meanings:[{partOfSpeech:'noun',definitions:[
  {definition:'Plural of boat.'},{definition:'A small watercraft.'}
 ]}]
};

test('Word Check shares lookups without sending credentials, referrer or nonwords',async t=>{
 const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json([entry]));
 for(const word of ['FI','ab/c','a'.repeat(13),null])assert.equal(await definitionFor(word),null);
 const result={text:'A small watercraft.',part:'noun',source};
 assert.deepEqual(await Promise.all(['BOATS','boats'].map(definitionFor)),[result,result]);
 assert.deepEqual(await definitionFor('Boats'),result);
 assert.equal(fetch.mock.callCount(),1);
 const [url,options]=fetch.mock.calls[0].arguments;
 assert.equal(url,'https://api.dictionaryapi.dev/api/v2/entries/en/boats');
 assert.equal(options.credentials,'omit');
 assert.equal(options.referrerPolicy,'no-referrer');
 assert.ok(options.signal instanceof AbortSignal);
});

test('missing, unusable or uncredited entries have no definition',async t=>{
 const fetch=t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:404}));
 assert.equal(await definitionFor('abc'),null);
 assert.equal(await definitionFor('ABC'),null);
 assert.equal(fetch.mock.callCount(),1);
 fetch.mock.mockImplementation(async()=>Response.json([
  entry,{...entry,word:'boat',sourceUrls:['https://en.wiktionary.org.example.com/wiki/boat']},
  {...entry,word:'boat',license:null},
  {...entry,word:'boat',meanings:[{partOfSpeech:'noun',definitions:[{definition:'<b>boat</b>'}]}]}
 ]));
 assert.equal(await definitionFor('boat'),null);
});

test('temporary failures resolve quietly and allow another check',async t=>{
 const fetch=t.mock.method(globalThis,'fetch',async()=>{throw new DOMException('timeout','TimeoutError')});
 assert.equal(await definitionFor('oar'),null);
 fetch.mock.mockImplementation(async()=>new Response(null,{status:503}));
 assert.equal(await definitionFor('oar'),null);
 fetch.mock.mockImplementation(async()=>Response.json([{...entry,word:'oar',sourceUrls:['https://en.wiktionary.org/wiki/oar'],
  meanings:[{partOfSpeech:'noun',definitions:[{definition:'A blade for rowing.'}]}]}]));
 assert.equal((await definitionFor('oar')).text,'A blade for rowing.');
});

test('settled boards prefetch only distinct accepted words and share the result with Word Check',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json([{
  ...entry,word:'cloud',sourceUrls:['https://en.wiktionary.org/wiki/cloud'],
  meanings:[{partOfSpeech:'noun',definitions:[
   {definition:'A mass of droplets in the air; '+'additional detail '.repeat(10)},
   {definition:'A secondary sense.'}
  ]}]
 }]));
 const checked=[];
 const preload=createDefinitionPreloader(async words=>{
  checked.push(words);return new Set(words.filter(word=>word==='CLOUD'));
 });
 preload.schedule([{word:'DOG'}]);
 t.mock.timers.tick(200);
 preload.schedule([{word:'CLOUD'},{word:'CLOUD'},{word:'ZZZ'}]);
 t.mock.timers.tick(319);
 assert.deepEqual(checked,[]);
 t.mock.timers.tick(1);
 await Promise.resolve();
 assert.deepEqual(checked,[['CLOUD','ZZZ']]);
 assert.equal(fetch.mock.callCount(),1);
 assert.equal(fetch.mock.calls[0].arguments[0],'https://api.dictionaryapi.dev/api/v2/entries/en/cloud');
 assert.equal((await definitionFor('CLOUD')).text,'A mass of droplets in the air.');
 assert.equal(fetch.mock.callCount(),1);
});

test('moving a die while validation is pending cancels the stale lookup',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json([]));
 const worker=Promise.withResolvers();
 const preload=createDefinitionPreloader(()=>worker.promise);
 preload.schedule([{word:'WIND'}]);
 t.mock.timers.tick(320);
 preload.cancel();
 worker.resolve(new Set(['WIND']));
 await Promise.resolve();
 assert.equal(fetch.mock.callCount(),0);
});
