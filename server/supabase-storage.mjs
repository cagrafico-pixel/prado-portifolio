import {randomUUID} from 'node:crypto';
export function openSupabaseStorage({url,key,bucket='prado-media'}){
 const base=new URL(url);if(base.protocol!=='https:' && base.hostname!=='localhost' && base.hostname!=='127.0.0.1')throw Error('SUPABASE_URL inválida');
 const origin=base.origin;
 const headers={apikey:key,...(key.startsWith('eyJ')?{Authorization:'Bearer '+key}:{})};
 const media=k=>/^(images\/[a-f0-9-]{36}|videos\/[a-f0-9-]{36}\.mp4)$/.test(k);
 const object=k=>origin+'/storage/v1/object/'+encodeURIComponent(bucket)+'/'+k.split('/').map(encodeURIComponent).join('/');
 const table=origin+'/rest/v1/prado_objects';
 const filter=k=>'?'+new URLSearchParams({key:'eq.'+k});
 const request=(url,opts={})=>fetch(url,{...opts,headers:{...headers,...opts.headers},signal:AbortSignal.timeout(120000)});
 async function checked(res){if(!res.ok)throw Error('Supabase HTTP '+res.status);return res;}
 async function row(k){const res=await checked(await request(table+filter(k)+'&select=key,etag,mime,size,body'));return (await res.json())[0]??null;}
 return {
  async head(k){const r=await row(k);return r?{size:r.size,etag:r.etag,mime:r.mime}:null;},
  async get(k,options={}){
   const r=await row(k);if(!r)return null;
   let body;
   if(media(k)){
    const range=options.range;
    const res=await checked(await request(object(k),{headers:range?{Range:`bytes=${range.offset}-${range.offset+range.length-1}`}:{}}));
    if(range&&res.status!==206){const all=Buffer.from(await res.arrayBuffer());body=all.subarray(range.offset,range.offset+range.length);}
    else body=res.body;
   }else body=Buffer.from(r.body,'utf8');
   return {size:r.size,etag:r.etag,body,httpMetadata:{contentType:r.mime},json:()=>JSON.parse(r.body)};
  },
  async put(k,value,options={}){
   const bytes=Buffer.from(value),etag=randomUUID(),mime=options.httpMetadata?.contentType||'application/octet-stream';
   const condition=options.onlyIf||{};
   const payload={key:k,etag,mime,size:bytes.length,body:media(k)?null:bytes.toString('utf8')};
   if(media(k)){
    await checked(await request(object(k),{method:'POST',headers:{'Content-Type':mime,'x-upsert':'false'},body:bytes}));
   }
   let res;
   if(condition.etagMatches){
    res=await checked(await request(table+filter(k)+'&'+new URLSearchParams({etag:'eq.'+condition.etagMatches}),{method:'PATCH',headers:{'Content-Type':'application/json',Prefer:'return=representation'},body:JSON.stringify(payload)}));
   }else{
    const createOnly=condition.etagDoesNotMatch==='*'||media(k);
    res=await request(table+(createOnly?'':'?on_conflict=key'),{method:'POST',headers:{'Content-Type':'application/json',Prefer:createOnly?'return=representation':'resolution=merge-duplicates,return=representation'},body:JSON.stringify(payload)});
    if(res.status===409&&createOnly&&!media(k))return null;
    await checked(res);
   }
   return (await res.json()).length?{etag}:null;
  }
 };
}
