import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
export function localDB(){
 const sql=new DatabaseSync(':memory:');
 sql.exec('PRAGMA foreign_keys=ON;');
 const migrations=new URL('../drizzle/',import.meta.url);
 for(const name of readdirSync(migrations).filter(name=>name.endsWith('.sql')).sort())sql.exec(readFileSync(new URL(name,migrations),'utf8'));
 return {prepare:query=>({bind:(...args)=>({
   first:async()=>sql.prepare(query).get(...args)??null,
   all:async()=>({results:sql.prepare(query).all(...args)}),
   run:async()=>({meta:{changes:sql.prepare(query).run(...args).changes}})
 })})};
}
