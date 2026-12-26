// Word Check is authoritative locally. This lookup only supplies optional text.
const cache=new Map();

// Use a complete first sense in the summary. Word Check keeps the extra context.
export function resultDefinition(text){
 const first=text.split(/(?<=[.!?])\s+(?=[A-Z])/)[0];
 if(first.length<80)return first;
 const short=first.split(/, (?:especially |usually |frequently |comprising |when |of (?:highly |various )|cultivated )|; /)[0];
 return short.length>=30&&short!==first?short+'.':first;
}

// Wait for a settled board. A move can invalidate the list even while the
// local word worker is still loading its dictionary.
export function createDefinitionPreloader(acceptedWords){
 let timer,revision=0;
 function cancel(){
  clearTimeout(timer);
  revision++;
 }
 function schedule(words){
  cancel();
  const current=revision;
  const unique=[...new Set(words.map(({word})=>word))];
  if(!unique.length)return;
  timer=setTimeout(async()=>{
   try{
    const valid=await acceptedWords(unique);
    if(current===revision)for(const word of valid)void definitionFor(word);
   }catch{/* Word Check can retry the local dictionary later. */}
  },320);
 }
 return {schedule,cancel};
}

async function lookup(word){
 const response=await fetch('https://api.dictionaryapi.dev/api/v2/entries/en/'+word,{
  credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(3500)
 });
 if(response.status===404)return null;
 if(!response.ok)throw new Error('Dictionary unavailable');
 for(const entry of await response.json()){
  if(entry?.word!==word||entry.license?.name!=='CC BY-SA 3.0')continue;
  // Inflected entries can credit the root word first.
  const source=entry.sourceUrls?.find(url=>typeof url==='string'&&/^https:\/\/en\.wiktionary\.org\/wiki\/[a-zA-Z'-]+$/.test(url));
  if(!source)continue;
  for(const {partOfSpeech:part,definitions} of entry.meanings){
   if(typeof part!=='string'||!/^[a-z -]{1,28}$/.test(part))continue;
   for(const {definition} of definitions){
    if(typeof definition!=='string')continue;
    let text=definition.trim();
    // Keep the primary sense when a second clause is what made it long.
    if(text.length>180&&text.includes(';'))text=text.split(';',1)[0].trimEnd()+'.';
    if(!text||text.length>280||/[<>]/.test(text)||/^(plural|alternative (form|spelling)) of /i.test(text))continue;
    return {text,part,source};
   }
  }
 }
 return null;
}

export async function definitionFor(word){
 if(typeof word!=='string'||!/^[a-z]{3,12}$/i.test(word))return null;
 const key=word.toLowerCase();
 if(!cache.has(key)){
  // Share in-flight requests and misses. Allow a retry after network failures.
  const request=lookup(key).catch(()=>{
   if(cache.get(key)===request)cache.delete(key);
   return null;
  });
  if(cache.size>=96)cache.delete(cache.keys().next().value);
  cache.set(key,request);
 }
 return cache.get(key);
}
