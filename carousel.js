// Showcase is a curated, two-page gallery. The interactive demo still owns the full scene list.
const $ = id => document.getElementById(id);
const pick = o => ['stabilized','relit','raw'].find(v => o.outputs?.[v]);

export class VideoCarousel {
  constructor(scenes, selection) {
    const byId = new Map(scenes.map(s => [s.id,s]));
    this.groups = (selection || []).map(group => ({...group, items:group.items.map(ref => {
      const s=byId.get(ref.scene), o=s?.options.find(v=>v.id===ref.option), variant=o&&pick(o);
      return s?.source&&variant ? {s,o,source:s.source,result:o.outputs[variant],sourcePoster:s.poster,resultPoster:o.posters?.[variant],key:`${s.id}/${o.id}`} : null;
    }).filter(Boolean)})).filter(group=>group.items.length);
    if (!this.groups.length) return;
    this.frame=$('gallery-frame'); this.root=this.frame.closest('.teaser'); this.rail=$('gallery');
    this.viewport=this.frame.querySelector('.carousel-viewport');
    this.active=0; this.visible=false;this.hover=false;this.cards=[];
    this.relit=new Set(this.groups.flatMap(g=>g.items.filter(item=>item.s.teaserInitial==='relit').map(item=>item.key)));
    this.motion=matchMedia('(prefers-reduced-motion: reduce)');this.paused=this.motion.matches;
    this.tabs=$('gallery-pages');
    this.tabs.replaceChildren(...this.groups.map((group,index)=>{
      const button=document.createElement('button');button.type='button';button.textContent=group.label;
      button.addEventListener('click',()=>this.select(index));return button;
    }));
    this.pauseButton=$('gallery-autoplay');this.pauseButton.onclick=()=>{this.paused=!this.paused;this.setPauseButton();this.schedule()};
    this.setPauseButton();
    this.root.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'){this.hover=true;this.schedule()}});
    this.root.addEventListener('pointerleave',()=>{this.hover=false;this.schedule()});
    this.root.addEventListener('focusin',()=>this.schedule());
    this.root.addEventListener('focusout',()=>queueMicrotask(()=>this.schedule()));
    document.addEventListener('visibilitychange',()=>{this.updatePlayback();this.schedule()});
    this.observer=new IntersectionObserver(([entry])=>{this.visible=entry.isIntersecting&&entry.intersectionRatio>0.15;this.updatePlayback();this.schedule()},{threshold:[0,.15]});
    this.observer.observe(this.frame);
    this.render();
  }

  setPauseButton(){
    this.pauseButton.textContent=this.paused?'▶':'Ⅱ';
    this.pauseButton.setAttribute('aria-label',this.paused?'Resume automatic showcase':'Pause automatic showcase');
    this.pauseButton.title=this.pauseButton.getAttribute('aria-label');
  }

  schedule(){
    clearTimeout(this.timer);
    if(this.groups.length>1&&this.visible&&!this.paused&&!this.hover&&!document.hidden&&!this.root.querySelector(':focus-visible')){
      this.timer=setTimeout(()=>this.select((this.active+1)%this.groups.length),4000);
    }
  }

  select(index){
    if(index===this.active){this.schedule();return}
    this.active=index;this.render();
  }

  create(item){
    const card=document.createElement('button');card.type='button';card.className='gallery-tile';
    card.style.setProperty('--tile-ratio',String(item.s.width/item.s.height));
    const media=document.createElement('div');media.className='tile-media';
    const video=document.createElement('video');video.muted=true;video.defaultMuted=true;video.playsInline=true;video.loop=true;video.preload='metadata';video.setAttribute('aria-hidden','true');
    const badge=document.createElement('b');badge.className='tile-badge';media.append(video,badge);
    const label=document.createElement('div');label.className='tile-label';
    const name=document.createElement('strong');name.textContent=item.s.name;
    const tone=document.createElement('span');tone.textContent=item.s.atmospheres?.find(a=>a.id===item.o.atmosphere)?.label||item.o.label;
    label.append(name,tone);card.append(media,label);
    video.addEventListener('error',()=>{card.classList.add('media-error');badge.textContent='Unavailable'});
    card.onclick=()=>{
      const position=video.currentTime;
      if(this.relit.has(item.key))this.relit.delete(item.key);else this.relit.add(item.key);
      this.load(card,item,position);this.schedule();
    };
    this.load(card,item,0);return card;
  }

  load(card,item,position){
    const active=this.relit.has(item.key),video=card.querySelector('video');
    card.setAttribute('aria-pressed',String(active));
    card.setAttribute('aria-label',`${item.s.name} · ${item.o.label}: show ${active?'source':'relit'} video`);
    card.querySelector('.tile-badge').textContent=active?'Relit':'Source';card.classList.remove('media-error');
    const poster=active?item.resultPoster:item.sourcePoster;if(poster)video.poster=poster;else video.removeAttribute('poster');
    video.onloadedmetadata=()=>{
      if(Number.isFinite(video.duration)&&video.duration>0)video.currentTime=Math.min(position,Math.max(0,video.duration-.04));
      if(this.visible&&!document.hidden&&card.isConnected)void video.play().catch(()=>{});
    };
    video.src=active?item.result:item.source;
  }

  updatePlayback(){
    for(const card of this.cards){const video=card.querySelector('video');if(this.visible&&!document.hidden){if(video.paused)void video.play().catch(()=>{})}else video.pause()}
  }

  render(){
    clearTimeout(this.timer);
    for(const card of this.cards){const video=card.querySelector('video');video.pause();video.removeAttribute('src');video.load()}
    const group=this.groups[this.active];
    this.frame.dataset.group=group.id;
    this.cards=group.items.map(item=>this.create(item));
    this.rail.replaceChildren(...this.cards);this.viewport.scrollLeft=0;
    [...this.tabs.children].forEach((button,i)=>button.setAttribute('aria-pressed',String(i===this.active)));
    this.updatePlayback();this.schedule();
  }
}
