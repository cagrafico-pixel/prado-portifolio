import http from 'node:http';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {once} from 'node:events';
import app from './server/build.mjs';
import {openSupabaseStorage,StorageError} from './server/supabase-storage.mjs';
const root=path.dirname(fileURLToPath(import.meta.url));
const {SUPABASE_URL,SUPABASE_SECRET_KEY}=process.env;
if(!SUPABASE_URL||!SUPABASE_SECRET_KEY)throw Error('Configure SUPABASE_URL e SUPABASE_SECRET_KEY.');
const bucket=openSupabaseStorage({url:SUPABASE_URL,key:SUPABASE_SECRET_KEY});
const snapshot=path.join(root,'data/portfolio-import.json');
// The existing import is single-flight and retried on the next data request
// if Storage is temporarily unavailable. Never seed over an existing record.
let initialization;
function ensureImported(){
 if(!initialization)initialization=(async()=>{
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
 })().catch(error=>{initialization=undefined;throw error;});
 return initialization;
}
function readyBucket(signal){
 const scoped=bucket.withSignal(signal);
 return Object.fromEntries(['head','get','put'].map(method=>[method,async(...args)=>{
  signal.throwIfAborted();await ensureImported();signal.throwIfAborted();
  return scoped[method](...args);
 }]));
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
// Keep the Web stream as a Web stream. Each read/write is awaited in the
// request handler; a rejected upstream body cannot emit an orphan Node error.
async function sendReply(reply,incoming,out,signal){
 const headers=Object.fromEntries(reply.headers);
 if(!reply.body||incoming.method==='HEAD'){
  if(reply.body)await reply.body.cancel().catch(()=>{});
  signal.throwIfAborted();out.writeHead(reply.status,headers).end();return;
 }
 const reader=reply.body.getReader();reader.closed.catch(()=>{});
 let complete=false;
 try{
  let chunk=await reader.read();signal.throwIfAborted();
  out.writeHead(reply.status,headers);
  while(!chunk.done){
   if(!out.write(chunk.value))await once(out,'drain',{signal});
   signal.throwIfAborted();chunk=await reader.read();signal.throwIfAborted();
  }
  complete=true;out.end();
 }finally{
  if(!complete)await reader.cancel().catch(()=>{});
  reader.releaseLock();
 }
}
function routeType(pathname){
 if(pathname.startsWith('/media/'))return 'image';
 if(pathname.startsWith('/videos/'))return 'video';
 if(pathname.startsWith('/img/'))return 'asset';
 if(pathname.startsWith('/admin'))return 'admin';
 if(['/api/portfolio','/api/editor','/api/images','/api/videos','/api/login','/api/logout','/api/password'].includes(pathname))return pathname;
 return 'page';
}
http.createServer(async(incoming,out)=>{
 const controller=new AbortController(),signal=controller.signal;
 const disconnect=()=>{if(!signal.aborted)controller.abort(new DOMException('Conexão encerrada.','AbortError'));};
 // ServerResponse can emit asynchronous errors, even after the handler returns.
 out.on('error',disconnect);
 out.once('close',()=>{if(!out.writableFinished)disconnect();});
 incoming.on('error',disconnect);
 let route='page';
 try{
  const uri=new URL(incoming.url,origin);route=routeType(uri.pathname);
  if(uri.pathname==='/healthz'&&incoming.method==='GET'){out.writeHead(200).end('ok');return;}
  if(uri.origin!==origin){out.writeHead(400).end();return;}
  const hasBody=!['HEAD','GET'].includes(incoming.method);
  const cap=uri.pathname==='/api/videos'?48*1024**2:uri.pathname==='/api/images'?16*1024**2:4*1024**2;
  let body;
  if(hasBody){const parts=[];let size=0;for await(const part of incoming){size+=part.length;if(size>cap){out.writeHead(413).end('Arquivo excede o limite.');return;}parts.push(part);}body=Buffer.concat(parts); }
  const headers=new Headers();for(const [name,value] of Object.entries(incoming.headers)){if(value!==undefined)headers.set(name,String(value));}
  if(hasBody)headers.set('Content-Length',String(body.length));
  const req=new Request(uri,{method:incoming.method,headers,body,signal});
  const reply=await app.fetch(req,{BUCKET:readyBucket(signal),ASSETS:assets});
  await sendReply(reply,incoming,out,signal);
 }catch(error){
  if(signal.aborted||out.destroyed)return;
  const storage=error instanceof StorageError;
  const status=storage?(error.code==='TIMEOUT'?504:error.status===429||error.status===503?503:502):500;
  // Never log request URLs, error messages, stacks or credentials from upstream.
  console.error('Erro ao processar requisição:',route,storage?error.operation:'internal',storage?error.code:'UNEXPECTED',storage?(error.status??''):'', 'HTTP',status);
  if(out.headersSent){out.destroy();return;} // A partially sent body cannot become an HTTP error page.
  out.writeHead(status,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store',...(status===503?{'Retry-After':'5'}:{})});
  out.end(storage?'Serviço de armazenamento temporariamente indisponível. Tente novamente.':'Erro ao processar requisição.');
 }
}).listen(port,process.env.HOST||'127.0.0.1',()=>console.log('Prado em '+origin));
