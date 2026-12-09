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
  document.querySelector('#count').textContent = (position + 1) + ' de ' + slides.length;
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
async function loadPortfolio(){
const response = await fetch('/api/portfolio',{cache:'no-store'});
if (!response.ok) throw new Error('Falha ao carregar o acervo.');
const data = await response.json();
if (data.studioPhoto) {
  const portrait = document.querySelector('#estudio > img');
  const original = portrait.src;
  portrait.onerror = () => { portrait.onerror = null; portrait.src = original; };
  portrait.src = data.studioPhoto;
}
document.documentElement.dataset.theme = data.theme;
const contact=document.querySelector('#contato a[href^="mailto:"]');
contact.href='mailto:'+encodeURIComponent(data.contactEmail).replace('%40','@');
contact.textContent=data.contactEmail;
for(const node of document.querySelectorAll('[data-copy]')){
 const value=data.copy[node.dataset.copy];
 if(value!==undefined && node.innerText.trim()!==value.trim()) node.textContent=value;
}
const featured=data.galleries.find(g=>g.id==='featured');
const collections=data.galleries.filter(g=>g.id!=='featured' && g.items.length);
document.querySelector('.section-title > span').textContent=collections.length+(collections.length===1?' coleção':' coleções');
for (const gallery of collections) {
  const row = document.createElement('button');
  row.className = 'collection';
  const thumb = new Image();
  const selectedCover=gallery.items.find(i=>i.id===gallery.coverId);
  if(selectedCover) thumb.src=selectedCover.url && gallery.id==='collection-2' && selectedCover.id==='2-0' ? '/img/videos.webp' : selectedCover.src;
  else thumb.hidden=true;
  thumb.alt = '';
  thumb.loading = 'lazy';
  const name = document.createElement('strong');
  name.textContent = gallery.title;
  const count = document.createElement('small');
  count.textContent = gallery.items.length + (gallery.items.every(i=>i.url||i.video) ? ' vídeo' : ' peça') + (gallery.items.length===1?'':'s');
  const plus = document.createElement('b');
  plus.textContent = '+';
  plus.setAttribute('aria-hidden','true');
  const group=document.createElement('span');
  group.className='gallery-text';
  const desc=document.createElement('em');
  desc.textContent=gallery.desc;
  group.append(name,desc);
  if(selectedCover?.video){
   const movie=document.createElement('video');movie.src=selectedCover.video;movie.preload='metadata';movie.muted=true;movie.playsInline=true;row.append(movie);
  }else row.append(thumb);
  row.append(group,count,plus);
  row.onclick = () => openGallery(gallery.title,gallery.items,true);
  document.querySelector('#collections').append(row);
}
if(featured?.items.length){
 const cover=document.querySelector('.feature-img');
 const featuredCover=featured.items.find(i=>i.id===featured.coverId);
 if(featuredCover?.video){
  const preview=document.createElement('video');
  preview.className=cover.className;preview.src=featuredCover.video;preview.preload='metadata';preview.muted=true;preview.playsInline=true;
  cover.replaceWith(preview);
 }else if(featuredCover) cover.src=featuredCover.src;
 else cover.hidden=true;
 cover.alt=data.copy.featuredTitle;
 document.querySelector('[data-feature]').onclick=()=>openGallery(data.copy.featuredTitle,featured.items);
} else document.querySelector('.feature').hidden=true;
}
// Motion editorial: somente a primeira entrada de cada elemento na viewport.
// Sem dependências, scroll handlers, conteúdo oculto por CSS ou camadas permanentes.
function setupScrollMotion(){
  if(!('IntersectionObserver' in window) || !('matchMedia' in window) || !Element.prototype.animate) return;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  if(reduced.matches) return;
  const compact=window.matchMedia('(max-width: 900px)');
  const active=new Map();
  const observer=new IntersectionObserver(entries=>{
    for(const entry of entries){
      if(!entry.isIntersecting) continue;
      const el=entry.target;
      observer.unobserve(el);
      if(reduced.matches || el.matches(':focus-within')) continue;
      const horizontal=!compact.matches && (el.matches('#estudio > img') || el.matches('.faq > h2'));
      const direction=el.matches('.faq > h2')?-1:1;
      const from=horizontal?`translate3d(${direction*16}px,0,0)`:`translate3d(0,${compact.matches?12:20}px,0)`;
      const animation=el.animate([
        {opacity:0.35,transform:from},
        {opacity:1,transform:'none'}
      ],{duration:compact.matches?420:560,easing:'cubic-bezier(.22,1,.36,1)'});
      active.set(el,animation);
      const cleanup=()=>active.delete(el);
      animation.finished.then(cleanup,cleanup);
    }
  },{threshold:0.05,rootMargin:'0px 0px -16px 0px'});
  const targets=document.querySelectorAll('.feature-copy, .section-title, .collection, #estudio > div, #estudio > img, .faq > h2, .faq details, footer > .kicker, footer > h2, footer > .channels');
  // Preserve o conteúdo já visível na primeira pintura e os saltos de navegação.
  for(const el of targets){
    if(el.getBoundingClientRect().top>=window.innerHeight && el.getClientRects().length) observer.observe(el);
  }
  document.addEventListener('focusin',event=>{
    for(const [el,animation] of active){if(el.contains(event.target)) animation.cancel();}
  });
  const stopMotion=event=>{
    if(!event.matches) return;
    observer.disconnect();
    for(const animation of active.values()) animation.cancel();
  };
  if(reduced.addEventListener) reduced.addEventListener('change',stopMotion);
  else if(reduced.addListener) reduced.addListener(stopMotion);
}
loadPortfolio().catch(()=>{document.querySelector('#collections').textContent='Não foi possível carregar o acervo. Atualize a página para tentar novamente.';}).then(setupScrollMotion);
document.querySelector('#close').onclick = () => dialog.close();
previous.onclick = () => { position = position === 0 ? slides.length - 1 : position - 1; showSlide(); };
next.onclick = () => { position = (position + 1) % slides.length; showSlide(); };
dialog.addEventListener('keydown', event => {
  if (event.key === 'ArrowRight' && !next.disabled) next.click();
  if (event.key === 'ArrowLeft' && !previous.disabled) previous.click();
});

dialog.addEventListener('close',()=>viewer.replaceChildren());
