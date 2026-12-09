const documentKey='portfolio/content.json';
const mediaPath=/^\/media\/[a-f0-9-]{36}$/;
const seeded=new Map(seed.galleries.flatMap(g=>g.items.map(i=>[i.src,i])));
const textResponse=(message,status)=>new Response(message,{status,headers:{'Cache-Control':'no-store'}});
const json=value=>Response.json(value,{headers:{'Cache-Control':'no-store'}});
async function snapshot(bucket){
 const stored=await bucket.get(documentKey);
 const state=stored?await stored.json():structuredClone(seed);
 if(state.copy.archive==='Acervo do estúdio')state.copy.archive='Acervo do studio';
 state.contactEmail??='contato@pradodesign.com.br';
 for(const g of state.galleries){
  if(!Object.hasOwn(g,'coverId'))g.coverId=g.items[0]?.id??null;
 }
 return {state,revision:stored?.etag??'initial'};
}
function valid(data){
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
