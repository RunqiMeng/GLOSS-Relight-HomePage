// Compact, aspect-grouped showcase: each page plays a matched 3s relit/source pair.
const $ = id => document.getElementById(id);
const pick = o => ['stabilized','relit','raw'].find(v => o.outputs?.[v]);
const PHASE_MS = 3000;
const modulo = (n,m) => (n%m+m)%m;

export class VideoCarousel {
  constructor(scenes, selection) {
    const byId = new Map(scenes.map(s => [s.id,s]));
    const resolve = ref => {
      const s=byId.get(ref.scene), o=s?.options.find(v=>v.id===ref.option), variant=o&&pick(o);
      return s?.source&&variant ? {s,o,source:s.source,result:o.outputs[variant],sourcePoster:s.poster,resultPoster:o.posters?.[variant]} : null;
    };
    this.groups = (selection || []).map(group=>({...group,pages:(group.pages||[group.items||[]]).map(p=>p.map(resolve).filter(Boolean)).filter(p=>p.length)})).filter(g=>g.pages.length);
    if(!this.groups.length)return;
    this.sequence=[];
    for(let page=0;page<Math.max(...this.groups.map(g=>g.pages.length));page++){
      this.groups.forEach((g,group)=>{if(g.pages[page])this.sequence.push({group,page})});
    }
    this.frame=$('gallery-frame');this.root=this.frame.closest('.teaser');this.rail=$('gallery');
    this.viewport=this.frame.querySelector('.carousel-viewport');
    this.group=0;this.page=0;this.lastPage=this.groups.map(()=>0);this.visible=false;this.cards=[];this.phase='relit';
    this.paused=matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.tabs=$('gallery-pages');
    this.tabs.replaceChildren(...this.groups.map((group,index)=>{
      const b=document.createElement('button');b.type='button';b.textContent=group.label;
      b.addEventListener('click',()=>this.select(index,this.lastPage[index]));return b;
    }));
    this.pauseButton=$('gallery-autoplay');this.pauseButton.onclick=()=>{this.paused=!this.paused;this.setPauseButton();this.schedule()};
    $('gallery-prev').onclick=()=>this.movePage(-1);$('gallery-next').onclick=()=>this.movePage(1);
    this.setPauseButton();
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
    if(this.visible&&!this.paused&&!document.hidden)this.timer=setTimeout(()=>this.tick(),PHASE_MS);
  }

  tick(){
    if(this.phase==='relit'){
      this.setPhase('source');this.schedule();return;
    }
    // Do not remove a card while it has keyboard focus. Automatic A/B still works.
    if(this.root.querySelector('.gallery-tile:focus-visible')){
      this.setPhase('relit');this.schedule();return;
    }
    const index=this.sequence.findIndex(p=>p.group===this.group&&p.page===this.page);
    const next=this.sequence[modulo(index+1,this.sequence.length)];
    this.select(next.group,next.page,true);
  }

  movePage(delta){this.select(this.group,modulo(this.page+delta,this.groups[this.group].pages.length),true)}

  select(group,page,force=false){
    if(!force&&group===this.group&&page===this.page){this.schedule();return}
    this.group=group;this.page=page;this.lastPage[group]=page;this.phase='relit';this.render();
  }

  create(item){
    const card=document.createElement('button');card.type='button';card.className='gallery-tile';
    card.style.setProperty('--tile-ratio',String(item.s.width/item.s.height));
    const media=document.createElement('div');media.className='tile-media';
    const videos={};
    for(const [mode,src,poster] of [['source',item.source,item.sourcePoster],['relit',item.result,item.resultPoster]]){
      const video=document.createElement('video');video.muted=true;video.defaultMuted=true;video.playsInline=true;video.loop=true;
      video.preload='auto';video.setAttribute('aria-hidden','true');video.dataset.mode=mode;video.hidden=true;
      if(poster)video.poster=poster;video.src=src;videos[mode]=video;media.append(video);
      video.addEventListener('error',()=>{if(card.dataset.mode===mode){card.classList.add('media-error');card.querySelector('.tile-badge').textContent='Unavailable'}});
    }
    const badge=document.createElement('b');badge.className='tile-badge';media.append(badge);
    const label=document.createElement('div');label.className='tile-label';
    const name=document.createElement('strong');name.textContent=item.s.name;
    const tone=document.createElement('span');tone.textContent=item.s.atmospheres?.find(a=>a.id===item.o.atmosphere)?.label||item.o.label;
    label.append(name,tone);card.append(media,label);
    const entry={card,item,videos};
    card.onclick=()=>{
      const current=card.dataset.mode,position=videos[current].currentTime;
      this.show(entry,current==='relit'?'source':'relit',position);
    };
    this.show(entry,this.phase,0);return entry;
  }

  show(entry,mode,position){
    const {card,item,videos}=entry,video=videos[mode];
    card.dataset.mode=mode;
    for(const [key,clip] of Object.entries(videos)){
      clip.pause();clip.hidden=key!==mode;
    }
    card.setAttribute('aria-pressed',String(mode==='relit'));
    card.setAttribute('aria-label',`${item.s.name} · ${item.o.label}: show ${mode==='relit'?'source':'relit'} video`);
    card.querySelector('.tile-badge').textContent=mode==='relit'?'Relit':'Source';card.classList.remove('media-error');
    const start=()=>{
      if(card.dataset.mode!==mode||!card.isConnected)return;
      if(Number.isFinite(video.duration)&&video.duration>0)video.currentTime=Math.min(position,Math.max(0,video.duration-.04));
      if(this.visible&&!document.hidden)void video.play().catch(()=>{});
    };
    if(video.readyState>=1)start();else video.addEventListener('loadedmetadata',start,{once:true});
  }

  setPhase(mode){this.phase=mode;this.frame.dataset.phase=mode;for(const entry of this.cards)this.show(entry,mode,0)}

  updatePlayback(){
    for(const {card,videos} of this.cards){for(const [mode,video] of Object.entries(videos)){
      if(mode===card.dataset.mode&&this.visible&&!document.hidden){if(video.paused)void video.play().catch(()=>{})}else video.pause();
    }}
  }

  render(){
    clearTimeout(this.timer);
    for(const {videos} of this.cards)for(const video of Object.values(videos)){video.pause();video.removeAttribute('src');video.load()}
    const group=this.groups[this.group];
    this.frame.dataset.group=group.id;this.frame.dataset.phase=this.phase;
    this.cards=group.pages[this.page].map(item=>this.create(item));
    this.rail.replaceChildren(...this.cards.map(entry=>entry.card));this.viewport.scrollLeft=0;
    [...this.tabs.children].forEach((button,i)=>button.setAttribute('aria-pressed',String(i===this.group)));
    $('gallery-count').textContent=`${this.page+1} / ${group.pages.length}`;
    $('gallery-prev').disabled=$('gallery-next').disabled=group.pages.length<2;
    this.updatePlayback();this.schedule();
  }
}
