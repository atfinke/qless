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
self.onmessage=async({data:{id,words}})=>{
 try{
  const dict=await getDictionary();
  self.postMessage({id,valid:words.filter(word=>dict.has(word))});
 }catch{self.postMessage({id,error:true})}
};
