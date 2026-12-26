let dictionary;
function getDictionary(){
 return dictionary??=fetch('wordlist.txt').then(r=>{
  if(!r.ok)throw Error('Word list unavailable');
  return r.text();
 }).then(t=>{
  const set=new Set(t.trim().toUpperCase().split(/\s+/));
  if(!set.size)throw Error('Incomplete word list');
  return set;
 }).catch(e=>{dictionary=undefined;throw e});
}
self.onmessage=async({data:{id,words,guesses}})=>{
 try{
  const dict=await getDictionary();
  // Reuse the game dictionary without loading a second copy per photo.
  const result=guesses
   ? (await import('./photo-resolver.mjs')).resolveRoll(guesses,dict)
   : new Set(words.filter(word=>dict.has(word)));
  self.postMessage({id,result});
 }catch{self.postMessage({id,error:true})}
};
