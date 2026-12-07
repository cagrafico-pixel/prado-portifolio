import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';

// Only safe, fixed diagnostic fields leave this module: never URLs, keys or bodies.
export class StorageError extends Error{
 constructor(operation,code,status){super('Supabase: '+operation+' ('+code+')');this.name='StorageError';this.operation=operation;this.code=code;this.status=status;}
}
function failure(operation,error,signal){
 if(error instanceof StorageError)return error;
 const cause=signal?.aborted?signal.reason:error;
 return new StorageError(operation,cause?.name==='TimeoutError'?'TIMEOUT':'CONNECTION');
}
function timeout(){return new DOMException('Tempo limite excedido.','TimeoutError');}
function retryable(error){return ['TIMEOUT','CONNECTION','INVALID_RESPONSE'].includes(error.code)||[408,429,500,502,503,504].includes(error.status);}

export function openSupabaseStorage({url,key,bucket='prado-media',timeouts={}}){
 const base=new URL(url);if(base.protocol!=='https:' && base.hostname!=='localhost' && base.hostname!=='127.0.0.1')throw Error('SUPABASE_URL inválida');
 const origin=base.origin;
 const headers={apikey:key,...(key.startsWith('eyJ')?{Authorization:'Bearer '+key}:{})};
 const media=k=>/^(images\/[a-f0-9-]{36}|videos\/[a-f0-9-]{36}\.mp4)$/.test(k);
 const object=k=>origin+'/storage/v1/object/'+encodeURIComponent(bucket)+'/'+k.split('/').map(encodeURIComponent).join('/');
 const table=origin+'/rest/v1/prado_objects';
 const filter=k=>'?'+new URLSearchParams({key:'eq.'+k});
 // Optional overrides are for local regression tests, not new environment variables.
 const metadataMs=timeouts.metadata??15000,writeMs=timeouts.write??120000;
 const headerMs=timeouts.mediaHeaders??30000,idleMs=timeouts.mediaIdle??30000;
 const retryMs=timeouts.retryDelay??350;

 function scoped(parent){
  function lifetime(ms){
   const controller=new AbortController();let timer;
   const abort=()=>controller.abort(parent.reason);
   if(parent?.aborted)abort();else parent?.addEventListener('abort',abort,{once:true});
   const clear=()=>{clearTimeout(timer);timer=undefined;};
   const arm=ms=>{clear();timer=setTimeout(()=>controller.abort(timeout()),ms);timer.unref?.();};
   const dispose=()=>{clear();parent?.removeEventListener('abort',abort);};
   arm(ms);
   return {controller,signal:controller.signal,arm,clear,dispose};
  }
  async function retry(operation,run){
   for(let attempt=0;;attempt++){
    parent?.throwIfAborted();
    try{return await run();}catch(error){
     if(attempt||parent?.aborted||!retryable(error))throw error;
     console.warn('Supabase: nova tentativa de leitura',operation,error.code,error.status??'');
     await delay(retryMs,undefined,{signal:parent});
    }
   }
  }
  function fetchWith(url,opts,life){return fetch(url,{...opts,headers:{...headers,...opts.headers},signal:life.signal});}
  async function jsonRequest(operation,url,opts={},allowConflict=false){
   const life=lifetime(opts.method&&opts.method!=='GET'?writeMs:metadataMs);
   try{
    const res=await fetchWith(url,opts,life);
    if(allowConflict&&res.status===409){life.controller.abort();return null;}
    if(!res.ok)throw new StorageError(operation,'HTTP',res.status);
    try{const data=await res.json();if(!Array.isArray(data))throw new StorageError(operation,'INVALID_RESPONSE');return data;}catch(error){
     if(error instanceof SyntaxError)throw new StorageError(operation,'INVALID_RESPONSE');
     throw error;
    }
   }catch(error){life.controller.abort();throw failure(operation,error,life.signal.reason?.name==='TimeoutError'?life.signal:undefined);}
   finally{life.dispose();}
  }
  async function row(k){
   return retry('metadata',async()=>{
    const rows=await jsonRequest('metadata',table+filter(k)+'&select=key,etag,mime,size,body');
    if(!Array.isArray(rows))throw new StorageError('metadata','INVALID_RESPONSE');
    return rows[0]??null;
   });
  }
  async function upload(k,bytes,mime){
   const life=lifetime(writeMs);
   try{
    const res=await fetchWith(object(k),{method:'POST',headers:{'Content-Type':mime,'x-upsert':'false'},body:bytes},life);
    if(!res.ok)throw new StorageError('media-upload','HTTP',res.status);
    // Consume the acknowledgment; a timeout is not permission to repeat a write.
    await res.arrayBuffer();
   }catch(error){life.controller.abort();throw failure('media-upload',error,life.signal.reason?.name==='TimeoutError'?life.signal:undefined);}
   finally{life.dispose();}
  }
  async function mediaBody(k,size,range){
   return retry('media-open',async()=>{
    const life=lifetime(headerMs);let reader;
    try{
     const res=await fetchWith(object(k),{headers:range?{Range:`bytes=${range.offset}-${range.offset+range.length-1}`}:{ }},life);
     life.clear();
     if(!res.ok)throw new StorageError('media-open','HTTP',res.status);
     if(!res.body)throw new StorageError('media-open','INVALID_RESPONSE');
     let skip=0,remaining=range?range.length:size;
     if(range){
      if(res.status===206){
       const m=/^bytes (\d+)-(\d+)\/(\d+|\*)$/.exec(res.headers.get('content-range')||'');
       if(!m||Number(m[1])!==range.offset||Number(m[2])!==range.offset+range.length-1||(m[3]!=='*'&&Number(m[3])!==size))throw new StorageError('media-open','INVALID_RESPONSE');
      }else if(res.status===200){skip=range.offset;}
      else throw new StorageError('media-open','INVALID_RESPONSE');
     }else if(res.status!==200)throw new StorageError('media-open','INVALID_RESPONSE');
     reader=res.body.getReader();
     // Observe early stream failure even before the HTTP consumer starts reading.
     reader.closed.catch(()=>{});
     let finished=false;
     const finish=()=>{if(finished)return;finished=true;life.dispose();};
     const cancel=()=>{finish();life.controller.abort();return reader.cancel().catch(()=>{});};
     return new ReadableStream({
      async pull(controller){
       try{
        while(remaining>0){
         // A deadline for a stalled read, not for the complete video transfer.
         life.arm(idleMs);
         const {done,value}=await reader.read();
         life.clear();
         if(done)throw new StorageError('media-stream','INCOMPLETE');
         if(skip>=value.byteLength){skip-=value.byteLength;continue;}
         const chunk=value.subarray(skip,skip+remaining);skip=0;remaining-=chunk.byteLength;
         if(chunk.byteLength)controller.enqueue(chunk);
         if(remaining===0){controller.close();await cancel();}
         return;
        }
        controller.close();await cancel();
       }catch(error){
        const err=failure('media-stream',error,life.signal);await cancel();controller.error(err);
       }
      },cancel
     },{highWaterMark:0});
    }catch(error){const err=failure('media-open',error,life.signal);life.controller.abort();life.dispose();if(reader)await reader.cancel().catch(()=>{});throw err;}
   });
  }
  return {
   withSignal(signal){return scoped(signal);},
   async head(k){const r=await row(k);return r?{size:r.size,etag:r.etag,mime:r.mime}:null;},
   async get(k,options={}){
    const r=await row(k);if(!r)return null;
    const body=media(k)?await mediaBody(k,r.size,options.range):Buffer.from(r.body,'utf8');
    return {size:r.size,etag:r.etag,body,httpMetadata:{contentType:r.mime},json:()=>JSON.parse(r.body)};
   },
   async put(k,value,options={}){
    const bytes=Buffer.from(value),etag=randomUUID(),mime=options.httpMetadata?.contentType||'application/octet-stream';
    const condition=options.onlyIf||{};
    const payload={key:k,etag,mime,size:bytes.length,body:media(k)?null:bytes.toString('utf8')};
    if(media(k))await upload(k,bytes,mime);
    let rows;
    if(condition.etagMatches){
     rows=await jsonRequest('metadata-write',table+filter(k)+'&'+new URLSearchParams({etag:'eq.'+condition.etagMatches}),{method:'PATCH',headers:{'Content-Type':'application/json',Prefer:'return=representation'},body:JSON.stringify(payload)});
    }else{
     const createOnly=condition.etagDoesNotMatch==='*'||media(k);
     rows=await jsonRequest('metadata-write',table+(createOnly?'':'?on_conflict=key'),{method:'POST',headers:{'Content-Type':'application/json',Prefer:createOnly?'return=representation':'resolution=merge-duplicates,return=representation'},body:JSON.stringify(payload)},createOnly&&!media(k));
    }
    return rows?.length?{etag}:null;
   }
  };
 }
 return scoped();
}
