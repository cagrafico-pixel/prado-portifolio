// MP4 sizes are read from every video sample description, including portrait tracks.
function checkMp4(buffer){
 const view=new DataView(buffer);
 const typeAt=i=>String.fromCharCode(...new Uint8Array(buffer,i,4));
 function boxes(start,end){
  const result=[];
  while(start<end){
   if(end-start<8)throw Error();
   let size=view.getUint32(start),header=8;
   if(size===1){size=Number(view.getBigUint64(start+8));header=16;}
   if(!size)size=end-start;
   if(size<header||size>end-start||result.length>=20000)throw Error();
   result.push({type:typeAt(start+4),start:start+header,end:start+size});start+=size;
  }
  return result;
 }
 const children=b=>boxes(b.start,b.end);
 const child=(b,type)=>children(b).find(x=>x.type===type);
 const top=boxes(0,buffer.byteLength);
 if(!top.some(b=>b.type==='ftyp')||!top.some(b=>b.type==='mdat'))throw Error();
 let count=0;
 for(const track of children(top.find(b=>b.type==='moov')).filter(b=>b.type==='trak')){
  const media=child(track,'mdia'),handler=child(media,'hdlr');
  if(typeAt(handler.start+8)!=='vide')continue;
  const descriptions=child(child(child(media,'minf'),'stbl'),'stsd');
  for(const entry of boxes(descriptions.start+8,descriptions.end)){
   if(!['avc1','avc3'].includes(entry.type)||entry.end-entry.start<78)throw Error();
   const w=view.getUint16(entry.start+24),h=view.getUint16(entry.start+26);
   if(!w||!h||Math.max(w,h)>1920||Math.min(w,h)>1080)throw Error('resolution');
   count++;
  }
 }
 if(!count)throw Error();
}
const videoPath=/^\/videos\/[a-f0-9-]{36}\.mp4$/;
function directVideo(src){
 try{const u=new URL(src);return u.protocol==='https:'&&!u.username&&!u.password&&/\.mp4$/i.test(u.pathname);}catch{return false;}
}
function validVideo(item){
 if(item.video)return (videoPath.test(item.video)||directVideo(item.video))&&item.src==='/img/videos.webp'&&!item.url&&!item.original;
 if(!item.url)return false;
 const id=/^https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})$/.exec(item.url)?.[1];
 return !!id&&item.src==='https://img.youtube.com/vi/'+id+'/hqdefault.jpg'&&(!item.original||item.original===item.src);
}
async function serveVideo(request,bucket,path){
 const key=path.slice(1),head=await bucket.head(key);
 if(!head)return textResponse('Vídeo não encontrado.',404);
 const size=head.size,headers={'Content-Type':'video/mp4','Accept-Ranges':'bytes','Content-Length':String(size),'Cache-Control':'private, max-age=86400'};
 let range,status=200;
 if(request.headers.has('Range')){
  const match=/^bytes=(\d*)-(\d*)$/.exec(request.headers.get('Range'));
  const start=match&&(match[1]?Number(match[1]):Math.max(0,size-Number(match[2]))),end=match&&(match[1]&&match[2]?Math.min(size-1,Number(match[2])):size-1);
  if(!match||(!match[1]&&!match[2])||start>end||start>=size)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
  range={offset:start,length:end-start+1};status=206;headers['Content-Length']=String(range.length);headers['Content-Range']='bytes '+start+'-'+end+'/'+size;
 }
 const obj=request.method==='HEAD'?null:await bucket.get(key,range?{range}:undefined);
 return new Response(obj?.body,{status,headers});
}
