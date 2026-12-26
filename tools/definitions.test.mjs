import {test} from 'node:test';
import assert from 'node:assert/strict';
import {definitionFor} from '../dist/definitions.mjs';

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
