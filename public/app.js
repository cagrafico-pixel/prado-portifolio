// Text is rendered as text nodes only, including editorial accents.
let publicCopy={};
const copyText=(key,fallback)=>typeof publicCopy[key]==='string'?publicCopy[key]:fallback;
function renderPublicCopy(node,value){
 const key=node.dataset.copy;
 if(['main','archiveHeadline','socialTitle'].includes(key)&&value.endsWith('.')){
  const accent=document.createElement('span');accent.className='copy-accent';accent.textContent='.';
  node.replaceChildren(document.createTextNode(value.slice(0,-1)),accent);
 }else if(key==='valueTitle'){
  node.replaceChildren();for(const part of value.split(/(\b(?:valor|percebido)\b)/gi)){
   if(/^(valor|percebido)$/i.test(part)){const strong=document.createElement('strong');strong.textContent=part;node.append(strong);}
   else node.append(document.createTextNode(part));
  }
 }else node.textContent=value;
}
const dialog = document.querySelector('dialog');
const viewer = document.querySelector('#viewer');
const previous = document.querySelector('#prev');
const next = document.querySelector('#next');
let slides = [];
let isCollection = false;
let position = 0;
function showSlide() {
  const item = slides[position];
  const image = new Image();
  image.alt = document.querySelector('#galleryTitle').textContent + ', peça ' + (position + 1);
  image.src = item.src;
  image.onerror = () => { image.onerror = null; if (item.original) image.src = item.original; };
  if(item.video){
    const player=document.createElement('video');player.controls=true;player.muted=false;player.autoplay=true;player.playsInline=true;
    player.src=item.video;viewer.replaceChildren(player);
    // Start during the gallery click; if autoplay is blocked, keep sound on and native controls available.
    player.play().catch(() => {});
  } else if (item.url) {
    const id=new URL(item.url).searchParams.get('v');
    const player=document.createElement('iframe');
    player.title=document.querySelector('#galleryTitle').textContent+' · vídeo '+(position+1);
    player.allow='autoplay; fullscreen; encrypted-media; picture-in-picture';
    player.allowFullscreen=true;
    player.referrerPolicy='strict-origin-when-cross-origin';
    player.src='https://www.youtube-nocookie.com/embed/'+encodeURIComponent(id)+'?autoplay=1&mute=0&playsinline=1&rel=0';
    viewer.replaceChildren(player);
  } else {
    viewer.replaceChildren(image);
  }
  document.querySelector('#count').textContent = (position + 1) + ' ' + copyText('viewerCounter','de') + ' ' + slides.length;
  previous.disabled = !isCollection && position === 0;
  next.disabled = !isCollection && position === slides.length - 1;
}
function openGallery(title, items, collection = false) {
  isCollection = collection;
  slides = items;
  position = 0;
  document.querySelector('#galleryTitle').textContent = title;
  dialog.showModal();
  showSlide();
}
// Never paint a previous project's cover while the live portfolio is loading.
function prepareFeatured(featured,copy){
  const feature=document.querySelector('.feature');
  const status=feature.querySelector('.feature-status');
  const button=feature.querySelector('[data-feature]');
  if(!featured?.items.length){feature.hidden=true;feature.removeAttribute('aria-busy');return;}
  const title=copy.featuredTitle || featured.title || 'Projeto em destaque';
  feature.querySelector('[data-copy="featuredTitle"]').textContent=title;
  const selected=featured.items.find(i=>i.id===featured.coverId);
  let media=feature.querySelector('.feature-img');
  let settled=false,timer;
  const finish=(ok,message='')=>{
    if(settled)return;
    settled=true;clearTimeout(timer);
    media.hidden=!ok;
    if(!ok){media.removeAttribute('src');if(media.tagName==='VIDEO')media.load();}
    status.textContent=message;status.hidden=!message;
    button.disabled=false;
    feature.dataset.featureState='ready';feature.removeAttribute('aria-busy');
    refreshScrollMotion();
  };
  button.onclick=()=>openGallery(title,featured.items);
  if(!selected){finish(false);return;}
  if(selected.video){
    const preview=document.createElement('video');
    preview.className=media.className;preview.preload='metadata';preview.muted=true;preview.playsInline=true;
    preview.setAttribute('aria-label',title);
    media.replaceWith(preview);media=preview;
    media.addEventListener('loadedmetadata',()=>finish(true),{once:true});
    media.addEventListener('error',()=>finish(false,copyText('featureUnavailable','Imagem de destaque indisponível.')),{once:true});
    timer=setTimeout(()=>finish(false,copyText('featureUnavailable','Mídia de destaque indisponível.')),20000);
    media.src=selected.video;
  }else if(selected.src){
    media.alt=title;
    media.addEventListener('load',async()=>{
      try{if(media.decode)await media.decode();}catch{}
      finish(media.naturalWidth>0,media.naturalWidth>0?'':copyText('featureUnavailable','Imagem de destaque indisponível.'));
    },{once:true});
    media.addEventListener('error',()=>finish(false,copyText('featureUnavailable','Imagem de destaque indisponível.')),{once:true});
    timer=setTimeout(()=>finish(false,copyText('featureUnavailable','Imagem de destaque indisponível.')),20000);
    media.src=selected.src;
  }else finish(false,copyText('featureUnavailable','Imagem de destaque indisponível.'));
}
// Show only the published portrait, after loading and decoding it.
function prepareStudioPhoto(src){
  const portrait=document.querySelector('#estudio > img');
  if(!portrait)return;
  let settled=false;
  const finish=(ok)=>{
    if(settled)return;
    settled=true;
    portrait.dataset.studioState=ok?'ready':'error';
    portrait.removeAttribute('aria-busy');
    if(!ok)portrait.removeAttribute('src');
    refreshScrollMotion();
  };
  if(typeof src!=='string'||!src.trim()){finish(false);return;}
  portrait.addEventListener('load',async()=>{
    try{if(portrait.decode)await portrait.decode();}catch{}
    finish(portrait.naturalWidth>0);
  },{once:true});
  portrait.addEventListener('error',()=>finish(false),{once:true});
  portrait.src=src;
}
async function loadPortfolio(){
const response = await fetch('/api/portfolio',{cache:'no-store'});
if (!response.ok) throw new Error('Falha ao carregar o acervo.');
const data = await response.json();
applyInstagramVisibility(data);
prepareStudioPhoto(data.studioPhoto);
document.documentElement.dataset.theme = data.theme;
const contact=document.querySelector('#contato a[href^="mailto:"]');
contact.href='mailto:'+encodeURIComponent(data.contactEmail).replace('%40','@');
contact.textContent=data.contactEmail;
publicCopy=data.copy||{};
for(const node of document.querySelectorAll('[data-copy]')){
 const value=publicCopy[node.dataset.copy];
 if(typeof value==='string')renderPublicCopy(node,value);
}
for(const node of document.querySelectorAll('[data-copy-meta]')){
 const value=publicCopy[node.dataset.copyMeta];if(typeof value==='string')node.setAttribute('content',value);
}
const featured=data.galleries.find(g=>g.id==='featured');
prepareFeatured(featured,data.copy);
const collections=data.galleries.filter(g=>g.id!=='featured' && g.items.length);
document.querySelector('.archive-count').textContent=collections.length+' '+(collections.length===1?copyText('archiveCountOne','coleção'):copyText('archiveCountMany','coleções'));
for (const gallery of collections) {
  const row = document.createElement('button');
  row.className = 'collection';
  row.type = 'button';
  const thumb = new Image();
  const selectedCover=gallery.items.find(i=>i.id===gallery.coverId);
  const coverSource=selectedCover?.url && gallery.id==='collection-2' && selectedCover.id==='2-0' ? '/img/videos.webp' : selectedCover?.src;
  if(coverSource) {thumb.src=coverSource;thumb.onerror=()=>{thumb.hidden=true;};}
  else thumb.hidden=true;
  thumb.alt = '';
  thumb.loading = 'lazy';
  const name = document.createElement('strong');
  name.textContent = gallery.title;
  const count = document.createElement('small');
  count.textContent = gallery.items.length+' '+(gallery.items.every(i=>i.url||i.video)?(gallery.items.length===1?copyText('galleryVideoOne','vídeo'):copyText('galleryVideoMany','vídeos')):(gallery.items.length===1?copyText('galleryPieceOne','peça'):copyText('galleryPieceMany','peças')));
  const plus = document.createElement('b');
  plus.textContent = '↗';
  plus.setAttribute('aria-hidden','true');
  const group=document.createElement('span');
  group.className='gallery-text';
  const desc=document.createElement('em');
  desc.textContent=gallery.desc;
  group.append(name,desc);
  if(selectedCover?.video){
   const movie=document.createElement('video');movie.src=selectedCover.video;movie.preload='metadata';movie.muted=true;movie.playsInline=true;row.append(movie);
  }else row.append(thumb);
  const meta=document.createElement('span');meta.className='collection-meta';
  meta.append(count,plus);
  row.append(group,meta);
  row.onclick = () => openGallery(gallery.title,gallery.items,true);
  document.querySelector('#collections').append(row);
}

}
// Motion editorial v2: entradas expressivas, encadeadas e rearmadas fora da tela.
// Observa a geometria de cada seção; sem listeners de scroll, dependências ou ocultação permanente.
function setupScrollMotion(){
  if(!('IntersectionObserver' in window) || !window.matchMedia || !Element.prototype.animate) return ()=>{};
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const mobile=matchMedia('(max-width: 650px)');
  const groups=new Map();
  const active=new Map();
  const easing='cubic-bezier(.16,1,.3,1)';
  let enter,leave;
  function stop(anchor){
    const running=active.get(anchor);
    if(!running) return;
    active.delete(anchor);
    for(const animation of running) animation.cancel();
  }
  function play(anchor,stagger){
    const group=groups.get(anchor);
    if(!group?.armed || reduced.matches || anchor.matches(':focus-within')) return;
    group.armed=false;
    stop(anchor);
    const compact=mobile.matches;
    const animations=[];
    active.set(anchor,animations);
    for(const item of group.items){
      const el=item.el;
      if(!el.getClientRects().length || el.hidden) continue;
      const x=compact?item.mx:item.x;
      const y=compact?item.my:item.y;
      const transform=`translate3d(${x}px,${y}px,0) scale(${item.scale})`;
      const animation=el.animate([
        {opacity:item.opacity,transform},
        {opacity:1,transform:'none'}
      ],{duration:compact?item.mobileDuration:item.duration,delay:item.delay+stagger,easing,fill:'backwards'});
      animations.push(animation);
    }
    Promise.allSettled(animations.map(a=>a.finished)).then(()=>{
      if(active.get(anchor)===animations) active.delete(anchor);
    });
  }
  function connect(){
    if(reduced.matches || enter) return;
    enter=new IntersectionObserver(entries=>{
      const visible=entries.filter(e=>e.isIntersecting && groups.get(e.target)?.armed)
        .sort((a,b)=>a.boundingClientRect.top-b.boundingClientRect.top);
      visible.forEach((entry,i)=>play(entry.target,Math.min(i*65,195)));
    },{threshold:.08,rootMargin:'0px 0px -4% 0px'});
    // Hysteresis: replay only after fully leaving the viewport and its buffer.
    leave=new IntersectionObserver(entries=>{
      for(const entry of entries){
        const group=groups.get(entry.target);
        if(!entry.isIntersecting && group && !group.armed){
          stop(entry.target);group.armed=true;
        }
      }
    },{threshold:0,rootMargin:'64px 0px 64px 0px'});
    for(const anchor of groups.keys()){enter.observe(anchor);leave.observe(anchor);}
  }
  // The element being animated can be smaller than its stable observation anchor.
  function item(el,kind,delay=0){
    if(!el)return null;
    const presets={
      title:{x:0,y:76,mx:0,my:48,scale:.965,opacity:.12,duration:1050,mobileDuration:850},
      left:{x:-38,y:18,mx:-14,my:18,scale:1,opacity:.15,duration:900,mobileDuration:720},
      right:{x:38,y:16,mx:14,my:16,scale:1,opacity:.15,duration:900,mobileDuration:720},
      copy:{x:0,y:36,mx:0,my:28,scale:1,opacity:.12,duration:820,mobileDuration:680},
      media:{x:0,y:46,mx:0,my:30,scale:.92,opacity:.22,duration:1100,mobileDuration:850},
      featureMedia:{x:0,y:0,mx:0,my:0,scale:1.09,opacity:.25,duration:1200,mobileDuration:920},
      rowTitle:{x:0,y:34,mx:0,my:24,scale:.97,opacity:.12,duration:850,mobileDuration:680}
    };
    return {el,delay,...presets[kind]};
  }
  function register(anchor,items){
    if(!anchor||groups.has(anchor)) return;
    const clean=items.filter(Boolean);
    if(!clean.length)return;
    groups.set(anchor,{items:clean,armed:true});
    if(enter){enter.observe(anchor);leave.observe(anchor);}
  }
  const q=(selector,root=document)=>root.querySelector(selector);
  const intro=q('.intro');
  register(intro,[item(q('.intro .kicker'),'copy'),item(q('.intro h1'),'title',75),item(q('.statement'),'right',240)]);
  const feature=q('.feature');

  register(q('.section-title'),[item(q('.section-title h2'),'left'),item(q('.section-title > span'),'right',100)]);
  register(q('.archive-heading'),[item(q('.archive-heading h2'),'title'),item(q('.archive-heading p'),'right',100)]);
  register(q('.social-copy'),[item(q('.social-symbol'),'copy'),item(q('.social-copy h2'),'title',50),item(q('.social-copy p'),'copy',110),item(q('.social-actions'),'copy',160)]);
  const process=q('.process');
  register(process,[item(q('.process-mark',process||document),'copy'),item(q('.process h2',process||document),'title',80),item(q('.process-intro p',process||document),'copy',210)]);
  document.querySelectorAll('.process-step').forEach((step,index)=>register(step,[item(q('.process-line',step),'copy'),item(q('.process-icon',step),'media',40),item(q('h3',step),'left',100+index*15),item(q('p',step),'copy',180+index*15)]));
  const valueHead=q('.business-value-head');
  if(valueHead) register(valueHead,[item(q('.business-value-kicker',valueHead),'copy'),item(q('h2',valueHead),'title',80)]);
  document.querySelectorAll('.business-value-body > p').forEach((paragraph)=>register(paragraph,[item(paragraph,'copy')]));
  const studio=q('#estudio > div');
  register(studio,[item(q('.kicker',studio||document),'copy'),item(q('h2',studio||document),'title',100),item(q('p:not(.kicker)',studio||document),'copy',220),item(q('a',studio||document),'copy',300)]);
  const faq=q('.faq > h2');
  register(faq,[item(faq,'title')]);
  for(const detail of document.querySelectorAll('.faq details')) register(detail,[item(q('summary',detail),'left')]);
  const footer=q('footer');
  register(footer,[item(q('footer > .kicker'),'copy'),item(q('footer > h2'),'title',85),item(q('footer > .channels'),'copy',220)]);
  const base=q('footer > .base');
  register(base,[item(base,'copy')]);
  function refreshCollections(){
    const portrait=q('#estudio > img[data-studio-state="ready"]');
    register(portrait,[item(portrait,'media')]);
    if(feature?.dataset.featureState==='ready' && !feature.hidden){
    register(feature,[item(q('.feature-img'),'featureMedia'),item(q('.feature-copy > span'),'copy',80),item(q('.feature h2'),'title',145),item(q('.feature p'),'copy',245),item(q('.feature button'),'copy',320)]);
    }
    for(const row of document.querySelectorAll('.collection')) register(row,[
      item(q('.gallery-text',row),'rowTitle',75),item(q('.collection-meta',row),'copy',120)
    ]);
    // loadPortfolio can replace the featured image with a video.
    const group=groups.get(feature),media=q('.feature-img');
    if(group && media && group.items[0]?.el!==media){
      group.items[0]=item(media,'featureMedia');
    }
  }
  refreshCollections();
  connect();
  document.addEventListener('focusin',event=>{
    for(const anchor of active.keys())if(anchor.contains(event.target))stop(anchor);
  });
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)for(const anchor of active.keys())stop(anchor);
  });
  const preferenceChanged=()=>{
    if(reduced.matches){
      enter?.disconnect();leave?.disconnect();enter=leave=undefined;
      for(const anchor of active.keys())stop(anchor);
      for(const group of groups.values())group.armed=true;
    }else connect();
  };
  if(reduced.addEventListener)reduced.addEventListener('change',preferenceChanged);
  else if(reduced.addListener)reduced.addListener(preferenceChanged);
  return refreshCollections;
}
const refreshScrollMotion=setupScrollMotion();
loadPortfolio().catch(()=>{
  const portrait=document.querySelector('#estudio > img');
  if(portrait?.dataset.studioState==='loading' && !portrait.hasAttribute('src')){
    portrait.dataset.studioState='error';portrait.removeAttribute('aria-busy');
  }
  document.querySelector('#collections').textContent=copyText('archiveError','Não foi possível carregar o acervo. Atualize a página para tentar novamente.');
  const feature=document.querySelector('.feature');
  if(feature.dataset.featureState==='loading'){
    feature.dataset.featureState='error';feature.removeAttribute('aria-busy');
    feature.querySelector('.feature-status').textContent=copyText('featureError','Não foi possível carregar o projeto. Atualize a página.');
  }
}).then(refreshScrollMotion);
document.querySelector('#close').onclick = () => dialog.close();
previous.onclick = () => { position = position === 0 ? slides.length - 1 : position - 1; showSlide(); };
next.onclick = () => { position = (position + 1) % slides.length; showSlide(); };
dialog.addEventListener('keydown', event => {
  if (event.key === 'ArrowRight' && !next.disabled) next.click();
  if (event.key === 'ArrowLeft' && !previous.disabled) previous.click();
});

dialog.addEventListener('close',()=>viewer.replaceChildren());

// Instagram is independent of portfolio loading. Only real API media is shown.
const socialSection=document.querySelector('#instagram');
const socialGrid=document.querySelector('#social-posts');
let socialVisible=false,socialPending=false,socialTimer=0,socialSignature='',socialEnabled=false,socialObserver;
function applyInstagramVisibility(data){
 const icon=document.querySelector('#contato .instagram-link');
 if(icon)icon.hidden=data.showInstagramIcon!==true;
 if(!socialSection||!socialGrid)return;
 socialEnabled=data.showInstagramFeed===true;
 socialSection.hidden=!socialEnabled;
 if(!socialEnabled){socialObserver?.disconnect();socialVisible=false;clearTimeout(socialTimer);clearInstagram();return;}
 if('IntersectionObserver' in window){
  socialObserver=new IntersectionObserver(entries=>{
   socialVisible=entries.some(entry=>entry.isIntersecting);
   if(socialVisible)loadInstagram();else clearTimeout(socialTimer);
  },{rootMargin:'350px'});socialObserver.observe(socialSection);
 }else{socialVisible=true;loadInstagram();}
}
function clearInstagram(){socialSignature='';socialGrid.replaceChildren();socialGrid.hidden=true;}
async function loadInstagram(){
 if(!socialEnabled||!socialGrid||socialPending||document.hidden||!socialVisible)return;
 socialPending=true;
 try{
  const response=await fetch('/api/instagram-feed',{signal:AbortSignal.timeout(12000),cache:'no-store'});
  if(!response.ok){clearInstagram();return;}
  const {posts}=await response.json();
  if(!Array.isArray(posts)||!posts.length){clearInstagram();return;}
  const recent=posts.slice(0,3);
  const signature=JSON.stringify(recent.map(p=>[p.id,p.image,p.permalink]));
  if(signature===socialSignature)return;
  const fragment=document.createDocumentFragment();
  const cards=await Promise.all(recent.map(post=>new Promise(resolve=>{
   let permalink,imageUrl;
   try{permalink=new URL(post.permalink);imageUrl=new URL(post.image);if(permalink.protocol!=='https:'||!['www.instagram.com','instagram.com'].includes(permalink.hostname)||imageUrl.protocol!=='https:')throw Error();}catch{resolve(null);return;}
   const link=document.createElement('a');link.className='social-post';link.href=permalink.href;
   link.target='_blank';link.rel='noopener noreferrer';
   const caption=typeof post.caption==='string'?post.caption:'';
   link.setAttribute('aria-label','Ver publicação no Instagram: '+(caption||'@prado_dsgn').slice(0,180));
   const img=new Image();img.alt=(caption||'Publicação de @prado_dsgn').slice(0,180);img.decoding='async';img.referrerPolicy='no-referrer';
   const timer=setTimeout(()=>resolve(null),8000);
   img.addEventListener('load',()=>{clearTimeout(timer);resolve(link);},{once:true});
   img.addEventListener('error',()=>{clearTimeout(timer);resolve(null);},{once:true});
   link.append(img);img.src=imageUrl.href;
  })));
  for(const card of cards)if(card)fragment.append(card);
  socialGrid.replaceChildren(fragment);socialGrid.hidden=!socialGrid.childElementCount;
  socialSignature=cards.every(Boolean)?signature:'';
 }catch{clearInstagram();}
 finally{socialPending=false;scheduleInstagram();}
}
function scheduleInstagram(){
 clearTimeout(socialTimer);
 if(socialEnabled&&socialVisible&&!document.hidden)socialTimer=setTimeout(loadInstagram,60000);
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(socialTimer);else if(socialEnabled&&socialVisible)loadInstagram();});
