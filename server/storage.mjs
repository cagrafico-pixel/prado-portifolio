import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
export function openStorage(filename){
 const db=new DatabaseSync(filename);
 db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS objects (key TEXT PRIMARY KEY, body BLOB NOT NULL, etag TEXT NOT NULL, mime TEXT NOT NULL)');
 const meta=db.prepare('SELECT length(body) AS size, etag, mime FROM objects WHERE key=?');
 const full=db.prepare('SELECT body FROM objects WHERE key=?');
 const partial=db.prepare('SELECT substr(body,?,?) AS body FROM objects WHERE key=?');
 const upsert=db.prepare('INSERT INTO objects VALUES (?,?,?,?) ON CONFLICT(key) DO UPDATE SET body=excluded.body,etag=excluded.etag,mime=excluded.mime');
 return {
  head(key){return meta.get(key);},
  get(key,options={}){
   const info=meta.get(key);if(!info)return null;
   const range=options?.range;
   const {body}=range?partial.get(range.offset+1,range.length,key):full.get(key);
   return {...info,body,httpMetadata:{contentType:info.mime},json:()=>JSON.parse(Buffer.from(body).toString('utf8'))};
  },
  put(key,value,options={}){
   const body=typeof value==='string'?Buffer.from(value):Buffer.from(value);
   db.exec('BEGIN IMMEDIATE');
   try{
    const info=meta.get(key),condition=options.onlyIf||{};
    if((condition.etagMatches&&condition.etagMatches!==info?.etag)||(condition.etagDoesNotMatch==='*'&&info)){db.exec('ROLLBACK');return null;}
    const etag=randomUUID();upsert.run(key,body,etag,options.httpMetadata?.contentType||'application/octet-stream');db.exec('COMMIT');return {etag};
   }catch(error){db.exec('ROLLBACK');throw error;}
  }
 };
}
