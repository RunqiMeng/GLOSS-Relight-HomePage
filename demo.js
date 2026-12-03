import { SyncedPlayer } from './player.js';

const el = id => document.getElementById(id);
const DIRECTIONS = {
  upper_left: [23, 23, 'upper-left'], overhead: [50, 10, 'top'], upper_right: [77, 23, 'upper-right'],
  left: [11, 52, 'left'], front: [50, 49, 'front'], right: [89, 52, 'right'], bottom: [50, 83, 'bottom'],
};
// These stops index recorded recipes, not a continuous color-temperature model.
const COLOR_ORDER = ['night', 'night_deep', 'blue_hour_deep', 'blue-hour', 'blue_hour_light', 'overcast', 'warm_window', 'golden-hour', 'golden_hour_warm', 'golden_hour_superwarm', 'deep_blue', 'cool_blue', 'cool_white', 'neutral_white', 'warm_white', 'warm_gold', 'warm_amber', 'deep_amber'];
const TONES = {
  night: 'Night lighting', night_deep: 'Deep night lighting', blue_hour_deep: 'Deep blue-hour light',
  'blue-hour': 'Cool blue-hour light', blue_hour_light: 'Light blue-hour lighting', overcast: 'Soft overcast light',
  warm_window: 'Warm white light', 'golden-hour': 'Warm golden-hour light', golden_hour_warm: 'Warm golden-hour light', golden_hour_superwarm: 'Deep amber light',
  deep_blue: 'Deep blue light', cool_blue: 'Cool blue light', cool_white: 'Cool white light', neutral_white: 'Neutral white light', warm_white: 'Warm white light', warm_gold: 'Warm golden light', warm_amber: 'Warm amber light', deep_amber: 'Deep amber light',
};
const COLLECTIONS = [['matrix','Direction × atmosphere'],['atmosphere','Atmosphere only'],['additional','Additional real-world videos'],['davis','DAVIS pilot']];
const groupOf = s => s.collection || 'davis';
const defaultVariant = o => ['stabilized','relit','raw'].find(v => o.outputs?.[v]);
const guideMarkup = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
  <g class="dome-lines" fill="none" stroke="currentColor" vector-effect="non-scaling-stroke">
    <path d="M 11,52 C 11,29 29,10 50,10 C 71,10 89,29 89,52" class="dome-outline"/>
    <ellipse cx="50" cy="52" rx="39" ry="14" class="dome-outline"/>
    <path d="M 50,10 Q 19,22 30,61 M 50,10 Q 81,22 70,61 M 50,10 L 50,65"/>
    <path d="M 20,31 Q 50,16 80,31 M 12,52 Q 50,38 88,52" class="dome-dashed"/>
    <path d="M 11,52 Q 20,75 50,83 Q 80,75 89,52" class="dome-dashed lower-guide"/>
  </g><line class="light-ray" x1="50" y1="10" x2="50" y2="49" />
</svg><button class="light-handle" type="button" role="slider" aria-label="Light direction" aria-valuemin="0" tabindex="0"></button>`;

export class RelightingDemo {
  constructor(scenes) {
    this.scenes = scenes;
    this.player = new SyncedPlayer(el('video-grid'), state => this.onState(state));
    this.scenePicker = el('demo-scene');
    for (const [id,label] of COLLECTIONS) {
      const group = document.createElement('optgroup'); group.label = label;
      this.scenes.filter(s => groupOf(s) === id).forEach(s => group.append(new Option(s.name, s.id)));
      if (group.children.length) this.scenePicker.append(group);
    }
    this.scenePicker.onchange = () => this.selectScene(this.scenePicker.value);
    this.slider = el('color-slider');
    this.slider.oninput = () => this.choose(this.direction(), this.colors[Number(this.slider.value)].id);
    el('copy').onclick = async () => {
      if (!this.option.prompt) return;
      try { await navigator.clipboard.writeText(this.option.prompt); el('copy').textContent = 'Copied'; setTimeout(() => el('copy').textContent = 'Copy prompt', 1200); }
      catch { const range = document.createRange(); range.selectNodeContents(el('prompt-text')); window.getSelection().removeAllRanges(); window.getSelection().addRange(range); }
    };
  }

  get option() { return this.scene.options[this.index]; }
  direction(o = this.option) { return this.scene.directions ? o.direction : this.legacyDirection ? o.id : this.scene.id === 'bear' ? 'overhead' : null; }
  atmosphere(o = this.option) { return this.scene.atmospheres ? o.atmosphere : this.legacyDirection ? 'golden-hour' : o.id; }

  selectScene(id, index) {
    const scene = this.scenes.find(s => s.id === id); if (!scene) return;
    this.scene = scene;
    this.index = Math.min(index ?? Math.max(0, scene.options.findIndex(o => o.id === scene.defaultOption)), scene.options.length - 1);
    this.variant = defaultVariant(this.option);
    this.legacyDirection = !scene.atmospheres && /direction/i.test(scene.task);
    this.directionIds = scene.directions ? scene.directions.map(d => d.id) : this.legacyDirection ? scene.options.map(o => o.id) : [];
    this.colors = (scene.atmospheres || (this.legacyDirection ? [{id:'golden-hour',label:'Golden hour',color:'#edb16f'}] : scene.options.map(o=>({id:o.id,label:o.label,color:o.id==='blue-hour'?'#5899df':'#edb16f'}))))
      .slice().sort((a,b) => COLOR_ORDER.indexOf(a.id) - COLOR_ORDER.indexOf(b.id));
    this.scenePicker.value = id;
    const atmosphereOnly = groupOf(scene) === 'atmosphere';
    el('demo-instructions').textContent = atmosphereOnly ? 'Choose a lighting atmosphere using the color slider.' : 'Drag to control lighting color and direction.';
    el('color-panel').querySelector('label').textContent = atmosphereOnly ? 'Atmosphere' : 'Light Color';
    const wrap = el('demo-wrap');
    wrap.classList.toggle('portrait', scene.height > scene.width);
    wrap.classList.toggle('atmosphere-only', atmosphereOnly);
    wrap.style.setProperty('--video-aspect', scene.width && scene.height ? `${scene.width}/${scene.height}` : '16/9');
    this.slider.max = Math.max(0,this.colors.length-1); this.slider.disabled = this.colors.length < 2;
    this.slider.style.setProperty('--color-gradient',`linear-gradient(to top, ${this.colors.length>1?this.colors.map(c=>c.color||'#ddd').join(','):this.colors[0].color+', '+this.colors[0].color})`);
    this.updateUI(); void this.load(true);
  }

  choose(direction, atmosphere) {
    const index = this.scene.options.findIndex(o => this.direction(o) === direction && this.atmosphere(o) === atmosphere);
    if (index < 0 || index === this.index) { this.updateUI(); return; }
    this.index = index;
    if (!this.option.outputs?.[this.variant]) this.variant = defaultVariant(this.option);
    this.updateUI(); void this.load(false);
  }

  updateUI() {
    const o = this.option, dir=this.direction(), atm=this.atmosphere();
    const color=this.colors.find(c=>c.id===atm)||this.colors[0];
    this.slider.value=Math.max(0,this.colors.indexOf(color));
    this.slider.setAttribute('aria-valuetext',color.label); this.slider.title=color.label;
    el('color-current').textContent=color.label;
    el('color-panel').style.setProperty('--light-color',color.color||'#e4d7bc');
    el('lighting-description').style.setProperty('--light-color',color.color||'#e4d7bc');
    const description = groupOf(this.scene) === 'atmosphere' ? color.label : TONES[atm] || color.label;
    el('condition-summary').textContent=dir ? `${description} from ${dir==='overhead'?'above':dir==='front'?'the front':dir==='bottom'?'below':`the ${DIRECTIONS[dir]?.[2]||dir}`}` : description;
    el('prompt-text').textContent=o.prompt||'Exact generation prompt not recorded.';
    el('copy').disabled=!o.prompt;
    // Preserve the earlier pilot's alternatives without expanding the main demo.
    const variants=['raw','stabilized','relit'].filter(v=>o.outputs?.[v]);
    el('variants').hidden=variants.length<2;
    el('variants').replaceChildren(...variants.map(v=>{
      const button=document.createElement('button'); button.type='button'; button.textContent=v==='raw'?'Raw':v==='stabilized'?'Stabilized':'Relit';
      button.setAttribute('aria-pressed',String(v===this.variant)); button.onclick=()=>{this.variant=v;this.updateUI();void this.load(false)}; return button;
    }));
    this.drawHandle(dir,color.color);
  }

  async load(reset) {
    const s=this.scene, o=this.option;
    const promise=this.player.setMedia([
      {key:'source',title:'Source Video',caption:'',src:s.source,poster:s.poster},
      {key:'relit',title:'Relit Video',caption:'',src:o.outputs?.[this.variant],poster:o.posters?.[this.variant]},
    ],{reset,fps:s.fps||27});
    // setMedia builds cards synchronously, then loads the clips asynchronously.
    for(const track of this.player.tracks) this.addPlayback(track);
    this.mountGuide(); this.onState({time:this.player.time,duration:this.player.duration,playing:this.player.playing,loading:true,available:0});
    await promise;
  }

  addPlayback(track) {
    if(track.card.querySelector('.mini-playback')) return;
    const stage=track.card.querySelector('.video-stage');
    const bar=document.createElement('div'); bar.className='mini-playback';
    bar.innerHTML=`<button class="mini-play" type="button" aria-label="Play synchronized videos">▶</button><span class="mini-time">0.00 / 0.00 s</span><input class="mini-timeline" type="range" min="0" max="1" step="0.001" aria-label="Shared video timeline"><button class="mini-fullscreen" type="button" aria-label="Fullscreen ${track.title}">⛶</button>`;
    bar.querySelector('.mini-play').onclick=()=>this.player.toggle();
    bar.querySelector('.mini-timeline').oninput=e=>this.player.seek(Number(e.target.value));
    bar.querySelector('.mini-fullscreen').onclick=()=>{ if(document.fullscreenElement) void document.exitFullscreen(); else if(stage.requestFullscreen) void stage.requestFullscreen().catch(()=>{}); };
    stage.append(bar);
  }

  onState(state) {
    const ready=!state.loading&&state.available>=2;
    el('demo-badge').textContent=state.loading?'Loading…':'Precomputed results';
    const message=state.message||(state.loading?'Loading selected lighting…':ready?'Precomputed recipes · synchronized playback':'Some video assets are unavailable.');
    if(el('media-status').textContent!==message) el('media-status').textContent=message;
    for(const bar of el('video-grid').querySelectorAll('.mini-playback')) {
      const b=bar.querySelector('.mini-play'); b.textContent=state.playing?'❚❚':'▶'; b.setAttribute('aria-label',state.playing?'Pause synchronized videos':'Play synchronized videos'); b.disabled=!ready;
      const input=bar.querySelector('.mini-timeline'); input.max=state.duration||1; input.value=state.time; input.disabled=!ready;
      bar.querySelector('.mini-time').textContent=`${state.time.toFixed(2)} / ${state.duration.toFixed(2)} s`;
    }
  }

  mountGuide() {
    const stage=this.player.tracks[0].card.querySelector('.video-stage');
    let guide=stage.querySelector('.direction-guide');
    if (!this.direction()) {
      guide?.remove();
      this.guide = null;
      return;
    }
    if(!guide){ guide=document.createElement('div'); guide.className='direction-guide'; guide.innerHTML=guideMarkup; stage.append(guide); }
    this.guide=guide;
    const fixed=this.directionIds.length===0;
    guide.hidden=!this.direction(); guide.classList.toggle('fixed',fixed);
    const handle=guide.querySelector('.light-handle'); handle.disabled=fixed;
    handle.setAttribute('aria-valuemax',Math.max(0,this.directionIds.length-1));
    // Drag previews are purely a handle movement; the recorded result switches at release.
    let dragging=false, candidate=null;
    const nearest=e=>{
      const r=guide.getBoundingClientRect(),x=(e.clientX-r.left)*100/r.width,y=(e.clientY-r.top)*100/r.height;
      return this.directionIds.reduce((best,id)=>{const p=DIRECTIONS[id];if(!p)return best;const d=(p[0]-x)**2+(p[1]-y)**2;return !best||d<best.d?{id,d}:best},null)?.id;
    };
    guide.onpointerdown=e=>{if(fixed||e.button!==0)return;e.preventDefault();dragging=true;guide.setPointerCapture(e.pointerId);candidate=nearest(e);if(candidate)this.drawHandle(candidate);};
    guide.onpointermove=e=>{if(!dragging)return;candidate=nearest(e);if(candidate)this.drawHandle(candidate);};
    guide.onpointerup=e=>{if(!dragging)return;dragging=false;candidate=nearest(e)||candidate;if(guide.hasPointerCapture(e.pointerId))guide.releasePointerCapture(e.pointerId);if(candidate)this.choose(candidate,this.atmosphere());};
    guide.onpointercancel=()=>{dragging=false;this.drawHandle(this.direction());};
    handle.onkeydown=e=>{
      const dir=e.key==='ArrowLeft'||e.key==='ArrowDown'?-1:e.key==='ArrowRight'||e.key==='ArrowUp'?1:0;
      if(!dir||fixed)return;e.preventDefault();const i=(this.directionIds.indexOf(this.direction())+dir+this.directionIds.length)%this.directionIds.length;this.choose(this.directionIds[i],this.atmosphere());
    };
    this.drawHandle(this.direction(),this.colors.find(c=>c.id===this.atmosphere())?.color);
  }

  drawHandle(direction,color) {
    if(!this.guide||!direction||!DIRECTIONS[direction]) return;
    const [x,y,label]=DIRECTIONS[direction], handle=this.guide.querySelector('.light-handle'), ray=this.guide.querySelector('.light-ray');
    if(color)this.guide.style.setProperty('--light-color',color);
    handle.style.left=`${x}%`;handle.style.top=`${y}%`;handle.title=`${label} light direction`;handle.setAttribute('aria-valuetext',label);handle.setAttribute('aria-valuenow',Math.max(0,this.directionIds.indexOf(direction)));
    ray.setAttribute('x1',x);ray.setAttribute('y1',y);
  }
}
