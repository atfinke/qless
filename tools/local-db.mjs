import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
export function localDB(path=':memory:'){
 const sql=new DatabaseSync(path);
 sql.exec('PRAGMA foreign_keys=ON;');
 const migrations=new URL('../drizzle/',import.meta.url);
 sql.exec('BEGIN IMMEDIATE');
 try{
  sql.exec('CREATE TABLE IF NOT EXISTS local_migrations (name TEXT PRIMARY KEY)');
  for(const name of readdirSync(migrations).filter(name=>name.endsWith('.sql')).sort()){
   if(sql.prepare('SELECT 1 FROM local_migrations WHERE name=?').get(name))continue;
   sql.exec(readFileSync(new URL(name,migrations),'utf8'));
   sql.prepare('INSERT INTO local_migrations VALUES (?)').run(name);
  }
  sql.exec('COMMIT');
 }catch(error){
  sql.exec('ROLLBACK');
  sql.close();
  throw error;
 }
 return {close:()=>sql.close(),prepare:query=>({bind:(...args)=>({
   first:async()=>sql.prepare(query).get(...args)??null,
   all:async()=>({results:sql.prepare(query).all(...args)}),
   run:async()=>({meta:{changes:sql.prepare(query).run(...args).changes}})
 })})};
}
