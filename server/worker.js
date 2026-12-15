const documentKey='portfolio/content.json';
const mediaPath=/^\/media\/[a-f0-9-]{36}$/;
const seeded=new Map(seed.galleries.flatMap(g=>g.items.map(i=>[i.src,i])));
const textResponse=(message,status)=>new Response(message,{status,headers:{'Cache-Control':'no-store'}});
const json=value=>Response.json(value,{headers:{'Cache-Control':'no-store'}});
async function snapshot(bucket){
 const stored=await bucket.get(documentKey);
 const state=stored?await stored.json():structuredClone(seed);
 // Backfill only missing fields in stored portfolios; preserve existing published copy and media.
 state.copy={...seed.copy,...state.copy};
 state.contactEmail??='contato@pradodesign.com.br';
 // Existing installations start with both Instagram displays hidden.
 state.showInstagramFeed=state.showInstagramFeed===true;
 state.showInstagramIcon=state.showInstagramIcon===true;
 for(const g of state.galleries){
  if(!Object.hasOwn(g,'coverId'))g.coverId=g.items[0]?.id??null;
 }
 return {state,revision:stored?.etag??'initial'};
}
function valid(data){
 if(!data||['showInstagramFeed','showInstagramIcon'].some(key=>Object.hasOwn(data,key)&&typeof data[key]!=='boolean'))return false;
 if(!data || !['light','dark'].includes(data.theme)||!data.copy||!Object.keys(labels).every(k=>typeof data.copy[k]==='string'&&data.copy[k].length<=12000))return false;
 if(typeof data.contactEmail!=='string'||data.contactEmail.length>254||!/^[^\s@?#&,;:<>]+@[^\s@?#&,;:<>]+\.[^\s@?#&,;:<>]+$/.test(data.contactEmail))return false;
 if(data.studioPhoto!==undefined&&(typeof data.studioPhoto!=='string'||!mediaPath.test(data.studioPhoto)))return false;
 const groups=data.galleries;
 return Array.isArray(groups)&&new Set(groups.map(g=>g.id)).size===groups.length&&groups.every(g=>
 typeof g.id==='string'&&typeof g.title==='string'&&g.title.trim()&&typeof g.desc==='string'&&Array.isArray(g.items)&&(g.coverId==null||g.items.some(i=>i.id===g.coverId))&&new Set(g.items.map(i=>i.id)).size===g.items.length&&g.items.every(i=>typeof i.id==='string'&&(
 validVideo(i)||(!i.video&&seeded.has(i.src)&& (i.url||null)===(seeded.get(i.src).url||null)&& (i.original||null)===(seeded.get(i.src).original||null)) ||
 (mediaPath.test(i.src)&&!i.video&&!i.url&&!i.original))));
}
function imageType(bytes){
 const match=(pos,sequence)=>sequence.every((n,i)=>bytes[pos+i]===n);
 if(match(0,[137,80,78,71,13,10,26,10]))return 'image/png';
 if(match(0,[255,216,255]))return 'image/jpeg';
 if(match(0,[82,73,70,70])&&match(8,[87,69,66,80]))return 'image/webp';
 if(match(0,[71,73,70,56])&&[55,57].includes(bytes[4])&&bytes[5]===97)return 'image/gif';
 // AVIF uses an ISO Base Media File Format file-type box. Check the
 // major/compatible brands (not the minor version or arbitrary payload).
 if(bytes.length>=16&&match(4,[102,116,121,112])){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let end=view.getUint32(0),header=8;
  if(end===1){
   if(bytes.length<24)return;
   const size=view.getBigUint64(8);
   if(size>BigInt(bytes.length))return;
   end=Number(size);header=16;
  }else if(end===0)end=bytes.length;
  if(end<header+8||end>bytes.length||(end-header-8)%4!==0)return;
  const avifBrand=pos=>match(pos,[97,118,105,102])||match(pos,[97,118,105,115]);
  if(avifBrand(header))return 'image/avif';
  for(let pos=header+8;pos+4<=end;pos+=4)if(avifBrand(pos))return 'image/avif';
 }
}
// Read-only Instagram integration. The access token is never returned to the browser.
const instagramFeedCache={until:0,posts:[],pending:null,status:200};
function instagramHttps(value){
 try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url:null;}catch{return null;}
}
function instagramPost(item){
 if(!item||typeof item.id!=='string')return null;
 const permalink=instagramHttps(item.permalink);
 const image=instagramHttps(item.media_type==='VIDEO'?item.thumbnail_url:item.media_url);
 if(!permalink||!['www.instagram.com','instagram.com'].includes(permalink.hostname)||!/^\/(p|reel|tv)\/[\w-]+\/?$/.test(permalink.pathname)||!image)return null;
 if(!['IMAGE','VIDEO','CAROUSEL_ALBUM'].includes(item.media_type)||!Number.isFinite(Date.parse(item.timestamp)))return null;
 return {id:item.id,permalink:permalink.origin+permalink.pathname,image:image.href,caption:typeof item.caption==='string'?item.caption.slice(0,500):'',timestamp:item.timestamp};
}
async function instagramGraph(path,token,version,query){
 const endpoint=new URL('https://graph.facebook.com/'+version+'/'+path);
 for(const [key,value] of Object.entries(query))endpoint.searchParams.set(key,value);
 const reply=await fetch(endpoint,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},signal:AbortSignal.timeout(4000),redirect:'error'});
 if(!reply.ok){
  // Log only numeric diagnostics, never the upstream body, URL or token.
  const error=await reply.json().catch(()=>null);
  const e=new Error('Instagram API');e.status=reply.status;
  e.code=Number.isInteger(error?.error?.code)?error.error.code:undefined;
  e.subcode=Number.isInteger(error?.error?.error_subcode)?error.error.error_subcode:undefined;
  throw e;
 }
 return reply.json();
}
async function refreshInstagramFeed(token,version,id){
 try{
  const account=await instagramGraph(id,token,version,{fields:'id,username'});
  if(String(account.id)!==id||String(account.username||'').toLowerCase()!=='prado_dsgn')throw new Error('Conta incorreta');
  const payload=await instagramGraph(id+'/media',token,version,{fields:'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp',limit:'12'});
  if(!Array.isArray(payload.data))throw new Error('Resposta inválida');
  instagramFeedCache.posts=payload.data.map(instagramPost).filter(Boolean).sort((a,b)=>Date.parse(b.timestamp)-Date.parse(a.timestamp)).slice(0,3);
  instagramFeedCache.status=200;
 }catch(error){
  instagramFeedCache.posts=[];instagramFeedCache.status=503;
  console.warn('Instagram feed: indisponível',Number.isInteger(error?.status)?error.status:'',Number.isInteger(error?.code)?error.code:'',Number.isInteger(error?.subcode)?error.subcode:'');
 }finally{instagramFeedCache.until=Date.now()+60000;}
}
async function instagramFeedResponse(){
 const token=process.env.INSTAGRAM_ACCESS_TOKEN?.trim();
 const version=process.env.INSTAGRAM_API_VERSION?.trim()||'v27.0';
 const id=process.env.INSTAGRAM_USER_ID?.trim();
 if(!token||!id||!/^\d{5,25}$/.test(id)||!/^v\d+\.\d+$/.test(version))return Response.json({posts:[]},{status:503,headers:{'Cache-Control':'no-store'}});
 if(Date.now()>=instagramFeedCache.until){
  if(!instagramFeedCache.pending)instagramFeedCache.pending=refreshInstagramFeed(token,version,id).finally(()=>{instagramFeedCache.pending=null;});
  await instagramFeedCache.pending;
 }
 return Response.json({posts:instagramFeedCache.posts},{status:instagramFeedCache.status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}

export default {async fetch(request,env){
 const url=new URL(request.url),path=url.pathname,method=request.method;
 if(!['GET','HEAD'].includes(method)&&request.headers.get('Origin')!==url.origin)return textResponse('Origem inválida.',403);
 if(method==='POST'&&['/api/recovery/request','/api/recovery/reset'].includes(path)){
  const config=recoveryConfig();
  if(!config||url.origin!==config.origin)return textResponse('Recuperação indisponível. Contate o administrador.',503);
  if(Number(request.headers.get('Content-Length'))>4096)return textResponse('Requisição inválida.',413);
  const sending=path==='/api/recovery/request';
  if(!recoveryAllowed(sending?'request':'reset'))return textResponse('Muitas tentativas. Tente novamente em um minuto.',429);
  return sending?requestRecovery(request,env.BUCKET,config):finishRecovery(request,env.BUCKET);
 }
 const protectedPaths=['/admin/editor','/api/editor','/api/images','/api/videos','/api/password','/api/logout'];
 if(protectedPaths.includes(path)||path==='/api/login'){
  const record=await account(env.BUCKET);
  if(path!=='/api/login'&&!await authenticated(request,record.data)){
   return path==='/admin/editor'?Response.redirect(url.origin+'/admin',302):textResponse('Entre novamente no painel.',401);
  }
  if(method==='POST'&&['/api/login','/api/password','/api/logout'].includes(path))return changeAccess(path,request,env.BUCKET,record);
 }
 if(method==='GET'&&pageAssets[path]){const [type,body]=pageAssets[path];return new Response(body,{headers:{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store',...(['/admin','/admin/','/admin/login.php'].includes(path)?{'Referrer-Policy':'no-referrer'}:{})}});}
 if(path==='/api/instagram-feed'&&method==='GET'){
  if(!(await snapshot(env.BUCKET)).state.showInstagramFeed)return json({posts:[]});
  return instagramFeedResponse();
 }
 if(path==='/api/portfolio'&&method==='GET')return json((await snapshot(env.BUCKET)).state);
 if(path==='/api/editor'&&method==='GET')return json({...await snapshot(env.BUCKET),labels});
 if(path==='/api/editor'&&method==='PUT'){
 const revision=request.headers.get('If-Match');
 if(!revision)return textResponse('Versão ausente. Atualize a página.',428);
 const raw=await request.text();if(raw.length>4e6)return textResponse('O acervo ultrapassa o limite desta versão.',413);
 let state;try{state=JSON.parse(raw);if(!valid(state))throw Error();}catch{return textResponse('Revise os títulos e os dados das galerias antes de publicar.',400);}
 const onlyIf=revision==='initial'?{etagDoesNotMatch:'*'}:{etagMatches:revision};
 const result=await env.BUCKET.put(documentKey,raw,{onlyIf,httpMetadata:{contentType:'application/json'}});
 return result?json({revision:result.etag}):textResponse('Outra edição foi publicada. Atualize a página antes de editar novamente.',409);
 }
 if(path==='/api/videos'&&method==='POST'){
  const max=48*1024*1024,length=Number(request.headers.get('Content-Length'));
  if(!length||length>max)return textResponse('Envie um arquivo de até 48 MB.',413);
  const bytes=await request.arrayBuffer();
  if(bytes.byteLength!==length||bytes.byteLength>max)return textResponse('Arquivo incompleto ou maior que 48 MB.',400);
  try{checkMp4(bytes);}catch(err){return textResponse(err.message==='resolution'?'A resolução máxima é 1920 × 1080, ou 1080 × 1920 na vertical.':'Envie um MP4 com vídeo H.264.',422);}
  const id=crypto.randomUUID(),key='videos/'+id+'.mp4';
  await env.BUCKET.put(key,bytes,{httpMetadata:{contentType:'video/mp4'}});
  return json({id,video:'/'+key,src:'/img/videos.webp'});
 }
 if(videoPath.test(path)&&['GET','HEAD'].includes(method))return serveVideo(request,env.BUCKET,path);
 if(path==='/api/images'&&method==='POST'){
 const max=16*1024*1024;if(Number(request.headers.get('Content-Length'))>max)return textResponse('Imagem maior que 16 MB.',413);
 const bytes=new Uint8Array(await request.arrayBuffer());if(bytes.length>max)return textResponse('Imagem maior que 16 MB.',413);
 const type=imageType(bytes);if(!type)return textResponse('Use PNG, JPEG, WebP, GIF ou AVIF.',415);
 const id=crypto.randomUUID();await env.BUCKET.put('images/'+id,bytes,{httpMetadata:{contentType:type}});
 return json({id,src:'/media/'+id});
 }
 if(mediaPath.test(path)&&method==='GET'){const item=await env.BUCKET.get('images/'+path.slice(7));return item?new Response(item.body,{headers:{'Content-Type':item.httpMetadata.contentType,'X-Content-Type-Options':'nosniff','Cache-Control':'private, max-age=86400'}}):textResponse('Imagem indisponível.',404);}
 if(path.startsWith('/img/')&&env.ASSETS)return env.ASSETS.fetch(request);
 return textResponse('Página não encontrada.',404);
}};
