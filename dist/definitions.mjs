// Word Check is authoritative locally. This lookup only supplies optional text.
const cache=new Map();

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
    const text=definition.trim();
    if(!text||text.length>180||/[<>]/.test(text)||/^(plural|alternative (form|spelling)) of /i.test(text))continue;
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
