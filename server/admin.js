const el=id=>document.getElementById(id);
let state, revision, labels, dirty=false, uploading=false;
const status=text=>{el('status').textContent=text;};
function modified(){dirty=true;el('save').disabled=uploading;status('Há alterações para publicar.');}
function field(parent,label,value,update){
 const box=document.createElement('label'),input=document.createElement('textarea');
 box.append(label,input);input.rows=value.length>100?4:2;input.value=value;
 input.oninput=()=>{update(input.value);modified();};parent.append(box);
}
const gallery=()=>state.galleries.find(g=>g.id===el('select').value);
function options(selected){
 el('select').replaceChildren(...state.galleries.map(g=>new Option(g.id==='featured'?'Projeto em destaque':g.title,g.id)));
 el('select').value=selected;
}
// Order only the public collections; the featured project stays in its slot.
const orderedGalleries=()=>state.galleries.filter(g=>g.id!=='featured');
function renderGalleryOrder(){
 const groups=orderedGalleries(),index=groups.indexOf(gallery());
 el('galleryOrder').hidden=index<0;
 el('galleryPosition').textContent=index<0?'':`Posição ${index+1} de ${groups.length} no acervo`;
 el('galleryUp').disabled=index<=0;
 el('galleryDown').disabled=index<0||index>=groups.length-1;
}
function moveGallery(direction){
 if(!state||uploading||el('editor').disabled)return;
 const groups=orderedGalleries(),active=gallery(),index=groups.indexOf(active);
 if(index<0)return;
 const target=groups[index+direction];
 if(!target)return;
 const a=state.galleries.indexOf(active),b=state.galleries.indexOf(target);
 [state.galleries[a],state.galleries[b]]=[state.galleries[b],state.galleries[a]];
 options(active.id);renderGalleryOrder();modified();
}
el('galleryUp').onclick=()=>moveGallery(-1);
el('galleryDown').onclick=()=>moveGallery(1);
function reorder(from,to){
 const items=gallery().items;
 if(from<0||to<0||to>=items.length||from===to)return;
 items.splice(to,0,items.splice(from,1)[0]);modified();tiles();
}
function tiles(){
 const g=gallery(),list=el('tiles');list.replaceChildren();
 if(!g.items.length){list.textContent='Galeria vazia. Adicione a primeira imagem para exibi-la no portfólio.';return;}
 g.items.forEach((item,i)=>{
  const tile=document.createElement('article'),img=new Image(),footer=document.createElement('footer');
  tile.className='tile';tile.draggable=true;img.loading='lazy';img.draggable=false;img.src=item.src;img.alt='Peça '+(i+1);
  tile.ondragstart=e=>{e.dataTransfer.setData('application/x-prado-item',item.id);};
  tile.ondragover=e=>{e.preventDefault();tile.classList.add('over');};
  tile.ondragleave=()=>tile.classList.remove('over');
  tile.ondrop=e=>{
   tile.classList.remove('over');
   if(e.dataTransfer.files.length)return;
   e.preventDefault();reorder(g.items.findIndex(x=>x.id===e.dataTransfer.getData('application/x-prado-item')),i);
  };
  function action(text,label,click,disabled=false){const b=document.createElement('button');b.textContent=text;b.ariaLabel=label+' · peça '+(i+1);b.disabled=disabled;b.onclick=click;footer.append(b);}
  action('←','Mover para antes',()=>reorder(i,i-1),i===0);action('→','Mover para depois',()=>reorder(i,i+1),i===g.items.length-1);
  action('Remover','Remover da galeria',()=>{g.items.splice(i,1);if(g.coverId===item.id)g.coverId=null;modified();tiles();});
  const cover=document.createElement('button');
  cover.className='cover';cover.textContent=item.id===g.coverId?'Capa atual':'Definir capa';
  cover.setAttribute('aria-pressed',String(item.id===g.coverId));
  cover.onclick=()=>{g.coverId=item.id;modified();tiles();};
  if(item.video){
   const preview=document.createElement('video');preview.src=item.video+'#t=0.1';preview.preload='metadata';preview.muted=true;preview.playsInline=true;tile.append(preview);
  }else tile.append(img);
  tile.append(cover,footer);list.append(tile);
 });
}
function renderGallery(){
 const active=gallery();renderGalleryOrder();
 el('galleryContent').hidden=!active;el('removeGallery').hidden=active?.id==='featured';
 el('removeGallery').disabled=!active||active.id==='featured';el('select').disabled=!active;
 el('restoreFeature').hidden=state.galleries.some(g=>g.id==='featured');
 if(!active)return;
 el('videoNote').textContent='';el('videoUrl').value='';const g=gallery(),meta=el('meta');meta.replaceChildren();el('choose').hidden=g.id!=='featured';
 if(g.id==='featured') field(meta,'Título do destaque',state.copy.featuredTitle,v=>{state.copy.featuredTitle=v;renderCopy();});
 else {
 field(meta,'Título da galeria',g.title,v=>{g.title=v;el('select').selectedOptions[0].textContent=v;});
 field(meta,'Descrição da galeria',g.desc,v=>{g.desc=v;});
 }
 tiles();
}
function renderCopy(){
 const root=el('fields'),opened=new Set([...root.querySelectorAll('details[open]')].map(n=>n.dataset.group));root.replaceChildren();
 const groups=[
 ['Identidade e navegação',k=>/^(brand|nav|page)/.test(k)],
 ['Abertura',k=>['main','intro','credit'].includes(k)],
 ['Projeto em destaque',k=>k.startsWith('feature')],
 ['Acervo e visualizador',k=>/^(archive|gallery|viewer)/.test(k)],
 ['Instagram',k=>k.startsWith('social')],
 ['Processo de criação',k=>k.startsWith('process')],
 ['Design e estratégia de negócio',k=>k.startsWith('value')],
 ['O estúdio',k=>k.startsWith('studio')||k==='bio'],
 ['Perguntas frequentes',k=>k==='faq'||/^[qa]\d+$/.test(k)],
 ['Contato e rodapé',k=>/^(contact|footer)/.test(k)]
 ];
 const remaining=new Set(Object.keys(labels));
 for(const [name,match] of [...groups,['Outros textos',()=>true]]){
  const keys=[...remaining].filter(match);if(!keys.length)continue;
  const group=document.createElement('details'),summary=document.createElement('summary'),grid=document.createElement('div');
  group.dataset.group=name;group.open=opened.has(name);summary.textContent=name;grid.className='copy-fields-grid';group.append(summary,grid);root.append(group);
  for(const key of keys){remaining.delete(key);field(grid,labels[key],state.copy[key]??'',v=>{state.copy[key]=v;if(key==='featuredTitle'&&gallery()?.id==='featured')renderGallery();});}
 }
}
async function readResponse(r){if(!r.ok)throw new Error((await r.text())||'Falha de conexão.');return r.json();}
async function init(){
 const data=await readResponse(await fetch('/api/editor',{cache:'no-store'}));
 ({state,revision,labels}=data);
 for(const key of ['showInstagramFeed','showInstagramIcon'])el(key).checked=state[key]===true;
 el('studioPreview').src=state.studioPhoto||'/img/portrait.webp';
 el('contactEmail').value=state.contactEmail;options(state.galleries[0]?.id||'');renderCopy();renderGallery();el('theme').value=state.theme;el('editor').disabled=false;status('Versão publicada carregada.');
}
for(const key of ['showInstagramFeed','showInstagramIcon'])el(key).onchange=e=>{state[key]=e.target.checked;modified();};
el('theme').onchange=e=>{state.theme=e.target.value;modified();};
el('select').onchange=renderGallery;
el('contactEmail').oninput=e=>{state.contactEmail=e.target.value.trim();modified();};
el('removeGallery').onclick=()=>{
 const current=gallery();
 if(!current||current.id==='featured')return;
 const name=current.title;
 if(!confirm('Apagar a galeria “'+name+'”? Ela sairá do site ao publicar as alterações.'))return;
 const index=state.galleries.indexOf(current);
 state.galleries.splice(index,1);
 options(state.galleries[Math.min(index,state.galleries.length-1)]?.id||'');
 renderGallery();modified();
};
el('restoreFeature').onclick=()=>{
 state.galleries.push({id:'featured',title:'Projeto em destaque',desc:'',items:[],coverId:null});
 options('featured');renderGallery();modified();
};
el('create').onclick=()=>{const g={id:crypto.randomUUID(),title:'Nova galeria',desc:'',coverId:null,items:[]};state.galleries.push(g);options(g.id);renderGallery();modified();el('meta').querySelector('textarea').select();};
el('studioFile').onchange=async e=>{
 const input=e.target,file=input.files[0];
 if(!file||uploading||el('editor').disabled)return;
 uploading=true;el('editor').disabled=el('save').disabled=true;
 status('Enviando foto do estúdio…');
 try{
  if(file.size>16*1024*1024)throw Error('Imagem maior que 16 MB.');
  const photo=await readResponse(await fetch('/api/images',{method:'POST',headers:{'Content-Type':file.type},body:file}));
  const preview=new Image();
  preview.src=photo.src;
  await preview.decode();
  state.studioPhoto=photo.src;
  el('studioPreview').src=photo.src;
  modified();
 }catch(err){status(err.message);}
 finally{input.value='';uploading=false;el('editor').disabled=false;el('save').disabled=!dirty;}
};
async function uploadFiles(files){
 if(!gallery()||!files.length||uploading||el('editor').disabled)return;
 const group=gallery();
 uploading=true;el('editor').disabled=el('save').disabled=true;
 try{for(const [i,file] of files.entries()){
 const video=(file.type.startsWith('video/')||/\.mp4$/i.test(file.name));
 if(video&&file.size>48*1024*1024)throw Error(file.name+' ultrapassa 48 MB.');
 if(!video&&file.size>16*1024*1024)throw new Error(file.name+' ultrapassa 16 MB.');
 status('Enviando '+(i+1)+' de '+files.length+'…');
 const item=await readResponse(await fetch(video?'/api/videos':'/api/images',{method:'POST',headers:{'Content-Type':file.type},body:file}));
 group.items.push(item);modified();
 }status('Arquivos adicionados. Publique para atualizar o portfólio.');
 }catch(err){status(err.message);}finally{uploading=false;el('videos').value='';el('files').value='';el('editor').disabled=false;el('save').disabled=!dirty;tiles();}
};
el('files').onchange=e=>uploadFiles(Array.from(e.target.files));
const zone=el('galleryArea');
for(const event of ['dragenter','dragover']){
 zone.addEventListener(event,e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();zone.classList.add('dropping');}});
}
zone.ondragleave=e=>{if(!zone.contains(e.relatedTarget))zone.classList.remove('dropping');};
zone.ondrop=e=>{zone.classList.remove('dropping');if(e.dataTransfer.files.length){e.preventDefault();uploadFiles(Array.from(e.dataTransfer.files));}};
el('save').onclick=async()=>{
 if(!el('contactEmail').reportValidity())return;
 el('save').disabled=el('editor').disabled=true;
 try{const result=await readResponse(await fetch('/api/editor',{method:'PUT',headers:{'Content-Type':'application/json','If-Match':revision},body:JSON.stringify(state)}));
 revision=result.revision;dirty=false;status('Alterações publicadas.');}catch(err){status(err.message);}
 finally{el('editor').disabled=false;el('save').disabled=!dirty;}
};
addEventListener('beforeunload',e=>{if(dirty||uploading){e.preventDefault();e.returnValue='';}});
init().catch(err=>status(err.message));
const selected=new Map();
function updateSelection(){
 el('total').textContent=selected.size+' selecionada(s)';
 el('add').disabled=!selected.size;
}
function showChoices(){
 const featuredSources=new Set(gallery().items.map(i=>i.src));
 const shown=new Set(),choices=el('choices');
 choices.replaceChildren();
 const groups=state.galleries.filter(g=>g.id!=='featured'&&(!el('origin').value||el('origin').value===g.id));
 for(const g of groups){
  for(const [index,item] of g.items.entries()){
   if(shown.has(item.src)||item.url||item.video)continue;
   shown.add(item.src);
   const label=document.createElement('label'),box=document.createElement('input'),img=new Image(),caption=document.createElement('span');
   box.type='checkbox';box.disabled=featuredSources.has(item.src);box.checked=box.disabled||selected.has(item.src);
   box.onchange=()=>{if(box.checked)selected.set(item.src,item);else selected.delete(item.src);updateSelection();};
   img.src=item.src;img.alt='';img.loading='lazy';caption.textContent=g.title+' · '+(index+1)+(box.disabled?' · já no destaque':'');
   label.append(img,box,caption);choices.append(label);
  }
 }
 if(!shown.size)choices.textContent='Nenhuma imagem nesta galeria.';
 updateSelection();
}
el('choose').onclick=()=>{
 selected.clear();
 el('origin').replaceChildren(new Option('Todas as galerias',''),...state.galleries.filter(g=>g.id!=='featured').map(g=>new Option(g.title,g.id)));
 showChoices();el('library').showModal();
};
el('origin').onchange=showChoices;
el('cancel').onclick=()=>el('library').close();
el('add').onclick=()=>{
 for(const item of selected.values())gallery().items.push({...item,id:crypto.randomUUID()});
 el('library').close();modified();tiles();
};
el('videos').onchange=e=>uploadFiles(Array.from(e.target.files));
el('videoLink').onsubmit=e=>{
 e.preventDefault();
 const note=el('videoNote');
 try{
  const u=new URL(el('videoUrl').value.trim()),host=u.hostname.toLowerCase();
  let id;
  if(host==='youtu.be')id=u.pathname.slice(1);
  else if(['www.youtube.com','youtube.com','m.youtube.com','www.youtube-nocookie.com'].includes(host)){
   id=u.pathname==='/watch'?u.searchParams.get('v'):u.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)\/?$/)?.[1];
  }
  const item={id:crypto.randomUUID()};
  if(id&&/^[\w-]{11}$/.test(id)){item.url='https://www.youtube.com/watch?v='+id;item.src='https://img.youtube.com/vi/'+id+'/hqdefault.jpg';}
  else if(u.protocol==='https:'&&!u.username&&!u.password&&/\.mp4$/i.test(u.pathname)){item.video=u.href;item.src='/img/videos.webp';}
  else throw Error();
  gallery().items.push(item);el('videoUrl').value='';modified();tiles();note.textContent='Vídeo adicionado. Publique para exibi-lo no site.';
 }catch{note.textContent='Informe um link do YouTube ou um endereço HTTPS direto de arquivo MP4.';}
};
