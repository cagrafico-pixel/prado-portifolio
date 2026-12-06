import http from 'node:http';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import app from './server/build.mjs';
import {openSupabaseStorage} from './server/supabase-storage.mjs';
const root=path.dirname(fileURLToPath(import.meta.url));
const {SUPABASE_URL,SUPABASE_SECRET_KEY}=process.env;
if(!SUPABASE_URL||!SUPABASE_SECRET_KEY)throw Error('Configure SUPABASE_URL e SUPABASE_SECRET_KEY.');
const bucket=openSupabaseStorage({url:SUPABASE_URL,key:SUPABASE_SECRET_KEY});
const snapshot=path.join(root,'data/portfolio-import.json');
if(!await bucket.head('portfolio/content.json')&&existsSync(snapshot)){
 const state=JSON.parse(readFileSync(snapshot,'utf8'));
 for(const item of state.galleries.flatMap(g=>g.items)){
  for(const p of [item.src,item.video]){
   if(!p||!/^\/(media\/[a-f0-9-]{36}|videos\/[a-f0-9-]{36}\.mp4)$/.test(p))continue;
   const key=p.startsWith('/media/')?'images/'+p.slice(7):p.slice(1);
   if(await bucket.head(key))continue;
   const local=path.join(root,'data/import',p.slice(1));
   await bucket.put(key,readFileSync(local),{httpMetadata:{contentType:readFileSync(local+'.mime','utf8').trim()}});
  }
 }
 await bucket.put('portfolio/content.json',JSON.stringify(state),{onlyIf:{etagDoesNotMatch:'*'}});
}
const port=Number(process.env.PORT||3000);
const origin=new URL(process.env.PUBLIC_ORIGIN||process.env.RENDER_EXTERNAL_URL||'http://localhost:'+port).origin;
const assets={fetch(req){
 const name=new URL(req.url).pathname.slice(5);
 if(!/^[a-zA-Z0-9_-]+\.(png|webp)$/i.test(name))return new Response(null,{status:404});
 const local=path.join(root,'public/img',name);
 if(!existsSync(local))return new Response(null,{status:404});
 return new Response(readFileSync(local),{headers:{'Content-Type':name.endsWith('.png')?'image/png':'image/webp'}});
}};
http.createServer(async(incoming,out)=>{
 try{
  const uri=new URL(incoming.url,origin);
  if(uri.pathname==='/healthz'&&incoming.method==='GET'){out.writeHead(200).end('ok');return;}
  if(uri.origin!==origin){out.writeHead(400).end();return;}
  const hasBody=!['HEAD','GET'].includes(incoming.method);
  const cap=uri.pathname==='/api/videos'?48*1024**2:uri.pathname==='/api/images'?16*1024**2:4*1024**2;
  let body;
  if(hasBody){const parts=[];let size=0;for await(const part of incoming){size+=part.length;if(size>cap){out.writeHead(413).end('Arquivo excede o limite.');return;}parts.push(part);}body=Buffer.concat(parts); }
  const headers=new Headers();for(const [name,value] of Object.entries(incoming.headers)){if(value!==undefined)headers.set(name,String(value));}
  if(hasBody)headers.set('Content-Length',String(body.length));
  const req=new Request(uri,{method:incoming.method,headers,body});
  const reply=await app.fetch(req,{BUCKET:bucket,ASSETS:assets});
  out.writeHead(reply.status,Object.fromEntries(reply.headers));
  if(!reply.body||incoming.method==='HEAD'){out.end();return;}
  await pipeline(Readable.fromWeb(reply.body),out);
 }catch(error){if(!out.headersSent)out.writeHead(500);out.end();console.error('Erro ao processar requisição:',error.name);}
}).listen(port,process.env.HOST||'127.0.0.1',()=>console.log('Prado em '+origin));
