// A small, circular window of native videos keeps the landing page lightweight.
const $ = id => document.getElementById(id);
const pick = o => ['stabilized','relit','raw'].find(v => o.outputs?.[v]);
const modulo = (n,m) => (n%m+m)%m;

export class VideoCarousel {
  constructor(scenes) {
    const groups = scenes.map(s => (s.teaser || [s.options[0]?.id]).map(id => {
      const o=s.options.find(v=>v.id===id), variant=o&&pick(o);
      return s.source&&variant?{s,o,source:s.source,result:o.outputs[variant],sourcePoster:s.poster,resultPoster:o.posters?.[variant]}:null;
    }).filter(Boolean));
    this.items=Array.from({length:Math.max(0,...groups.map(g=>g.length))},(_,i)=>groups.flatMap(g=>g[i]?[g[i]]:[])).flat();
    if(!this.items.length)return;
    this.frame=$('gallery-frame'); this.rail=$('gallery'); this.viewport=this.frame.querySelector('.carousel-viewport');
    this.cards=new Map(); this.relit=new Set(this.items.flatMap((item,i)=>item.s.teaserInitial==='relit'?[i]:[])); this.index=0; this.visible=false; this.hover=false; this.busy=false;
    this.motion=matchMedia('(prefers-reduced-motion: reduce)'); this.paused=this.motion.matches;
    $('prev-gallery').onclick=()=>this.move(-1); $('next-gallery').onclick=()=>this.move(1);
    $('gallery-autoplay').onclick=()=>{this.paused=!this.paused;this.setPauseButton();this.schedule()};
    this.setPauseButton();
    this.frame.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'){this.hover=true;this.schedule()}});
    this.frame.addEventListener('pointerleave',()=>{this.hover=false;this.schedule()});
    this.frame.addEventListener('focusin',()=>this.schedule());
    this.frame.addEventListener('focusout',()=>queueMicrotask(()=>this.schedule()));
    document.addEventListener('visibilitychange',()=>{this.updatePlayback();this.schedule()});
    const dots=$('gallery-pages');
    dots.replaceChildren(...this.items.map((item,i)=>{
      const b=document.createElement('button');b.type='button';b.setAttribute('aria-label',`Show ${item.s.name}, ${item.o.label}`);
      b.addEventListener('click',()=>this.jump(i));return b;
    }));
    this.resize=new ResizeObserver(()=>{const n=this.columns();if(n!==this.count){this.finishMove();this.render()}else if(!this.busy)this.place()});
    this.resize.observe(this.viewport);
    this.observer=new IntersectionObserver(([entry])=>{this.visible=entry.isIntersecting&&entry.intersectionRatio>0.12;this.updatePlayback();this.schedule()},{threshold:[0,.12]});
    this.observer.observe(this.frame);
    this.render();
  }

  columns(){return Math.min(this.items.length,Number(getComputedStyle(this.frame).getPropertyValue('--visible'))||3)}
  key(n){return modulo(n,this.items.length)}
  setPauseButton(){const b=$('gallery-autoplay');b.textContent=this.paused?'▶':'Ⅱ';b.setAttribute('aria-label',this.paused?'Resume automatic carousel':'Pause automatic carousel');b.title=b.getAttribute('aria-label')}
  schedule(){clearTimeout(this.timer);if(this.visible&&!this.paused&&!this.hover&&!this.busy&&!document.hidden&&!this.frame.querySelector(':focus-visible')&&this.items.length>this.count)this.timer=setTimeout(()=>this.move(1),1000)}

  create(i){
    const item=this.items[i]; const card=document.createElement('button');card.type='button';card.className='gallery-tile';card.dataset.index=i;
    const video=document.createElement('video');video.muted=true;video.defaultMuted=true;video.playsInline=true;video.loop=true;video.autoplay=false;video.preload='metadata';video.setAttribute('aria-hidden','true');
    const label=document.createElement('div');label.className='tile-label';const name=document.createElement('span');name.textContent=`${item.s.name} · ${item.o.label}`;const badge=document.createElement('b');label.append(name,badge);
    card.append(video,label);card.onclick=()=>{const position=video.currentTime;if(this.relit.has(i))this.relit.delete(i);else this.relit.add(i);this.load(card,i,position);this.schedule()};
    video.addEventListener('error',()=>{card.classList.add('media-error');badge.textContent='Video unavailable'});
    this.load(card,i,0);return card;
  }

  load(card,i,position){
    const item=this.items[i], active=this.relit.has(i),video=card.querySelector('video');
    card.setAttribute('aria-pressed',String(active));card.setAttribute('aria-label',`${item.s.name} · ${item.o.label}: show ${active?'source':'relit'} video`);
    card.querySelector('.tile-label b').textContent=active?'Relit':'Source';card.classList.remove('media-error');
    const poster=active?item.resultPoster:item.sourcePoster;if(poster)video.poster=poster;else video.removeAttribute('poster');
    video.onloadedmetadata=()=>{if(Number.isFinite(video.duration)&&video.duration>0)video.currentTime=Math.min(position,Math.max(0,video.duration-.04));if(this.shouldPlay(i))void video.play().catch(()=>{})};
    video.src=active?item.result:item.source;
    if(this.shouldPlay(i))void video.play().catch(()=>{});
  }

  shouldPlay(i){return this.visible&&!document.hidden&&this.playingIndices?.has(i)}
  updatePlayback(){for(const [i,c] of this.cards){const v=c.querySelector('video');if(this.shouldPlay(i)){if(v.paused)void v.play().catch(()=>{})}else v.pause()}}

  render(){
    this.count=this.columns();this.frame.style.setProperty('--count',this.count);
    const wanted=Array.from({length:Math.min(this.items.length,this.count+2)},(_,i)=>this.key(this.index+i-1));
    for(const [i,card] of this.cards){if(!wanted.includes(i)){const v=card.querySelector('video');v.pause();v.removeAttribute('src');v.load();this.cards.delete(i)}}
    for(const i of wanted)if(!this.cards.has(i))this.cards.set(i,this.create(i));
    this.rail.style.transition='none';this.rail.replaceChildren(...wanted.map(i=>this.cards.get(i)));
    this.place();this.setDots();this.setVisibleCards();this.schedule();
  }
  step(){const first=this.rail.firstElementChild;return first?first.getBoundingClientRect().width+parseFloat(getComputedStyle(this.rail).columnGap||0):0}
  place(){this.rail.style.transform=`translate3d(${-this.step()}px,0,0)`}
  setVisibleCards(incoming){
    this.playingIndices=new Set(Array.from({length:this.count},(_,j)=>this.key(this.index+j)));
    if(incoming!==undefined)this.playingIndices.add(incoming);
    for(const [i,card] of this.cards){const visible=this.playingIndices.has(i);card.tabIndex=visible?0:-1;card.setAttribute('aria-hidden',String(!visible))}
    this.updatePlayback();
  }
  setDots(){[...$('gallery-pages').children].forEach((b,i)=>{b.setAttribute('aria-current',i===this.index?'true':'false');b.setAttribute('aria-pressed',String(i===this.index))})}

  finishMove(){if(!this.busy)return;clearTimeout(this.finishTimer);this.rail.ontransitionend=null;this.busy=false;this.index=this.target}
  move(delta){
    if(this.busy||this.items.length<=this.count)return;
    clearTimeout(this.timer);this.target=this.key(this.index+delta);this.busy=true;
    const incoming=delta>0?this.key(this.index+this.count):this.key(this.index-1);this.setVisibleCards(incoming);
    const finish=()=>{this.finishMove();this.render()};
    if(this.motion.matches){finish();return}
    this.rail.getBoundingClientRect();this.rail.style.transition='transform 580ms cubic-bezier(.22,.75,.25,1)';
    this.rail.style.transform=`translate3d(${-(1+delta)*this.step()}px,0,0)`;
    this.rail.ontransitionend=e=>{if(e.target===this.rail&&e.propertyName==='transform')finish()};this.finishTimer=setTimeout(finish,680);
  }
  jump(i){if(this.busy){this.finishMove();this.render()}if(i===this.index){this.render();return}if(i===this.key(this.index+1)){this.move(1);return}if(i===this.key(this.index-1)){this.move(-1);return}this.index=i;this.render()}
}
