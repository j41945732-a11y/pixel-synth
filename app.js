'use strict';
/* =========================================================
   PIXEL SYNTH — 8bit / lofi beat machine
   순수 Web Audio API · 외부 의존성 없음
   ========================================================= */

/* ---------------- 1. 상수 & 상태 ---------------- */
const NOTE_NAMES = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const SCALES = {
  minor:   { label:'단조',     steps:[0,2,3,5,7,8,10] },
  major:   { label:'장조',     steps:[0,2,4,5,7,9,11] },
  dorian:  { label:'도리안',   steps:[0,2,3,5,7,9,10] },
  phrygian:{ label:'프리지안', steps:[0,1,3,5,7,8,10] },
  penta:   { label:'펜타토닉', steps:[0,3,5,7,10] },
  blues:   { label:'블루스',   steps:[0,3,5,6,7,10] },
  hira:    { label:'히라조시', steps:[0,2,3,7,8] }
};
const TIMBRES = {
  square8:{ label:'8비트 사각' },
  saw:    { label:'레트로 톱니' },
  tri:    { label:'로파이 삼각' },
  bell:   { label:'FM 벨' }
};
const DRUMS = [
  { id:'kick',  label:'킥' },
  { id:'snare', label:'스네어' },
  { id:'hat',   label:'햇' },
  { id:'clap',  label:'클랩' }
];
const TONES = [
  { id:'bass', label:'베이스' },
  { id:'lead', label:'리드' }
];
const LANE_IDS = ['kick','snare','hat','clap','bass','lead'];
const LS_AUTO = 'pixel-synth:auto';
const LS_SLOTS = 'pixel-synth:slots';
const LS_SEEN = 'pixel-synth:seen';
const STEPS = 16;

const z16 = () => new Array(STEPS).fill(0);
const n16 = () => new Array(STEPS).fill(null);

function defaultState(){
  return {
    bpm: 96, swing: 12, master: 0.78,
    root: 9, scale: 'minor', timbre: 'square8',
    filter: 3200, delay: 0.25, reverb: 0.22,
    oct: { bass: 2, lead: 4 },
    paint: { bass: 45, lead: 69 },
    mute: { kick:false, snare:false, hat:false, clap:false, bass:false, lead:false },
    tracks: { kick:z16(), snare:z16(), hat:z16(), clap:z16(), bass:n16(), lead:n16() },
    preset: ''
  };
}

/* 프리셋 비트 */
const PRESETS = {
  lofi: {
    label:'로파이 칠', bpm:78, swing:32, root:9, scale:'minor', timbre:'tri',
    oct:{ bass:2, lead:4 }, paint:{ bass:45, lead:69 },
    kick:  [1,0,1,0, 0,0,1,0, 1,0,0,0, 0,1,0,0],
    snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
    hat:   [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,1],
    clap:  [0,0,0,0, 0,0,0,0, 0,0,0,0, 1,0,1,0],
    bass:  [45,null,null,null, null,null,48,null, 43,null,null,null, 45,null,43,null],
    lead:  [69,null,null,72, null,null,69,null, 67,null,72,null, null,74,71,null]
  },
  chip: {
    label:'8비트 칩튠', bpm:138, swing:0, root:0, scale:'major', timbre:'square8',
    oct:{ bass:2, lead:5 }, paint:{ bass:48, lead:72 },
    kick:  [1,0,0,0, 1,0,0,1, 0,0,1,0, 1,0,0,0],
    snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,1],
    hat:   [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,0],
    clap:  [0,0,0,0, 0,0,0,0, 0,0,0,0, 1,0,0,0],
    bass:  [48,null,48,null, 43,null,43,null, 45,null,45,null, 41,null,43,null],
    lead:  [72,76,79,76, 77,79,84,79, 76,72,79,76, 74,76,79,84]
  },
  trap: {
    label:'트랩', bpm:142, swing:0, root:9, scale:'minor', timbre:'bell',
    oct:{ bass:1, lead:5 }, paint:{ bass:33, lead:81 },
    kick:  [1,0,0,0, 0,0,0,1, 0,1,0,0, 0,0,1,0],
    snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
    hat:   [1,1,1,1, 1,1,1,1, 1,1,1,1, 1,1,1,1],
    clap:  [0,0,0,0, 0,0,0,0, 0,0,0,0, 1,0,0,1],
    bass:  [33,null,null,null, null,null,null,null, 31,null,null,null, 33,null,36,null],
    lead:  [81,null,null,null, null,null,79,null, null,null,null,null, 76,null,null,null]
  },
  house: {
    label:'하우스', bpm:124, swing:6, root:0, scale:'dorian', timbre:'saw',
    oct:{ bass:2, lead:4 }, paint:{ bass:48, lead:72 },
    kick:  [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0],
    snare: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0],
    hat:   [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,1],
    clap:  [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
    bass:  [null,null,48,null, null,null,48,null, null,null,43,null, null,null,45,null],
    lead:  [72,null,null,74, null,null,72,null, 67,null,null,70, null,null,71,null]
  }
};

/* ---------------- 2. 상태 & 저장 ---------------- */
let state = defaultState();
let sel = { lane:null, step:null };     // 편집 중인 스텝
let currentPreset = 'lofi';

const clamp = (v,a,b) => Math.max(a, Math.min(b, v));
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));

function isFiniteNum(v){ return typeof v === 'number' && isFinite(v); }

function normalizeState(raw){
  const out = defaultState();
  if(!raw || typeof raw !== 'object') return out;
  const n = raw.state && typeof raw.state === 'object' ? raw.state : raw;
  if(isFiniteNum(n.bpm)) out.bpm = clamp(Math.round(n.bpm), 60, 180);
  if(isFiniteNum(n.swing)) out.swing = clamp(Math.round(n.swing), 0, 60);
  if(isFiniteNum(n.master)) out.master = clamp(n.master, 0, 1);
  if(isFiniteNum(n.root)) out.root = clamp(Math.round(n.root), 0, 11);
  if(typeof n.scale === 'string' && SCALES[n.scale]) out.scale = n.scale;
  if(typeof n.timbre === 'string' && TIMBRES[n.timbre]) out.timbre = n.timbre;
  if(isFiniteNum(n.filter)) out.filter = clamp(Math.round(n.filter), 200, 12000);
  if(isFiniteNum(n.delay)) out.delay = clamp(n.delay, 0, 1);
  if(isFiniteNum(n.reverb)) out.reverb = clamp(n.reverb, 0, 1);
  if(n.oct && isFiniteNum(n.oct.bass)) out.oct.bass = clamp(Math.round(n.oct.bass), 0, 7);
  if(n.oct && isFiniteNum(n.oct.lead)) out.oct.lead = clamp(Math.round(n.oct.lead), 0, 7);
  if(n.paint){
    if(isFiniteNum(n.paint.bass)) out.paint.bass = clamp(Math.round(n.paint.bass), 12, 119);
    if(isFiniteNum(n.paint.lead)) out.paint.lead = clamp(Math.round(n.paint.lead), 12, 119);
  }
  if(n.mute) for(const id of LANE_IDS) out.mute[id] = !!n.mute[id];
  if(n.tracks){
    for(const id of ['kick','snare','hat','clap']){
      if(Array.isArray(n.tracks[id])) out.tracks[id] = Array.from({length:STEPS}, (_,i)=> n.tracks[id][i] ? 1 : 0);
    }
    for(const id of ['bass','lead']){
      if(Array.isArray(n.tracks[id])) out.tracks[id] = Array.from({length:STEPS}, (_,i)=>{
        const v = n.tracks[id][i];
        return (isFiniteNum(v) && v > 0 && v < 128) ? Math.round(v) : null;
      });
    }
  }
  if(typeof n.preset === 'string') out.preset = n.preset;
  return out;
}

let autoTimer = null;
function autosave(){
  clearTimeout(autoTimer);
  autoTimer = setTimeout(()=>{
    try{
      localStorage.setItem(LS_AUTO, JSON.stringify({ app:'pixel-synth', v:1, at:Date.now(), state }));
      const h = $('#saveHint');
      if(h) h.textContent = '자동 저장됨 ' + timeStr(Date.now());
    }catch(e){ /* 저장 공간 부족 등은 조용히 */ }
  }, 350);
}
function loadAuto(){
  try{
    const raw = localStorage.getItem(LS_AUTO);
    if(!raw) return null;
    return normalizeState(JSON.parse(raw));
  }catch(e){ return null; }
}
function timeStr(ts){
  const d = new Date(ts);
  const p = n => String(n).padStart(2,'0');
  return `${p(d.getMonth()+1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/* ---------------- 3. 오디오 엔진 ---------------- */
let ac = null, G = null, analyser = null, timeData = null, freqData = null;

function midiToFreq(m){ return 440 * Math.pow(2, (m - 69) / 12); }
function noteName(midi){ return NOTE_NAMES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1); }

function makeNoiseBuffer(ctx){
  const len = Math.floor(ctx.sampleRate * 2);
  const b = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = b.getChannelData(0);
  let lp = 0;
  for(let i = 0; i < len; i++){
    const w = Math.random() * 2 - 1;
    lp = 0.72 * lp + 0.28 * w;
    d[i] = w * 0.72 + lp * 0.5;
  }
  return b;
}
function makeImpulse(ctx, dur, decay){
  const sr = ctx.sampleRate, len = Math.floor(sr * dur);
  const b = ctx.createBuffer(2, len, sr);
  for(let ch = 0; ch < 2; ch++){
    const d = b.getChannelData(ch);
    let lp = 0;
    for(let i = 0; i < len; i++){
      const t = i / len;
      const env = Math.pow(1 - t, decay);
      const n = (Math.random() * 2 - 1) * env;
      lp = lp * 0.55 + n * 0.45;
      d[i] = lp * 0.95;
    }
  }
  return b;
}

function buildGraph(ctx, s){
  const master = ctx.createGain();
  master.gain.value = s.master;

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.knee.value = 12;
  comp.ratio.value = 4;
  comp.attack.value = 0.003;
  comp.release.value = 0.2;
  const out = ctx.createGain();
  out.gain.value = 0.92;
  master.connect(comp);
  comp.connect(out);
  out.connect(ctx.destination);

  const dry = ctx.createGain(); dry.gain.value = 1; dry.connect(master);

  /* 딜레이 (도트 8분) */
  const dIn = ctx.createGain(); dIn.gain.value = 1;
  const delay = ctx.createDelay(2);
  delay.delayTime.value = clamp((60 / s.bpm) * 0.75, 0.08, 1.4);
  const fb = ctx.createGain(); fb.gain.value = 0.33;
  const dLp = ctx.createBiquadFilter(); dLp.type = 'lowpass'; dLp.frequency.value = 2400;
  dIn.connect(delay); delay.connect(dLp); dLp.connect(fb); fb.connect(delay);
  const dOut = ctx.createGain(); dOut.gain.value = 1;
  dLp.connect(dOut); dOut.connect(master);

  /* 리버브 */
  const conv = ctx.createConvolver();
  conv.buffer = makeImpulse(ctx, 2.2, 2.6);
  const rIn = ctx.createGain(); rIn.gain.value = 1;
  const rTone = ctx.createBiquadFilter(); rTone.type = 'lowpass'; rTone.frequency.value = 3400;
  const rOut = ctx.createGain(); rOut.gain.value = 0.9;
  rIn.connect(conv); conv.connect(rTone); rTone.connect(rOut); rOut.connect(master);

  const drumBus = ctx.createGain(); drumBus.gain.value = 0.92;
  const synthBus = ctx.createGain(); synthBus.gain.value = 0.9;
  const synthFilter = ctx.createBiquadFilter();
  synthFilter.type = 'lowpass';
  synthFilter.frequency.value = clamp(s.filter, 200, 12000);
  synthFilter.Q.value = 1.1;
  synthBus.connect(synthFilter);

  const drumDelaySend = ctx.createGain(); drumDelaySend.gain.value = s.delay * 0.10;
  const drumRevSend   = ctx.createGain(); drumRevSend.gain.value   = s.reverb * 0.22;
  const synDelaySend  = ctx.createGain(); synDelaySend.gain.value  = s.delay * 0.95;
  const synRevSend    = ctx.createGain(); synRevSend.gain.value    = s.reverb * 0.95;

  drumBus.connect(dry);
  drumBus.connect(drumDelaySend); drumDelaySend.connect(dIn);
  drumBus.connect(drumRevSend);   drumRevSend.connect(rIn);

  synthFilter.connect(dry);
  synthFilter.connect(synDelaySend); synDelaySend.connect(dIn);
  synthFilter.connect(synRevSend);   synRevSend.connect(rIn);

  return {
    ctx, master, out, drumBus, synthBus, synthFilter, delay, dIn, rIn,
    drumDelaySend, drumRevSend, synDelaySend, synRevSend,
    noise: makeNoiseBuffer(ctx)
  };
}

function ensureAudio(){
  if(!ac){
    const AC = window.AudioContext || window.webkitAudioContext;
    ac = new AC({ latencyHint:'interactive' });
    G = buildGraph(ac, state);
    analyser = ac.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.55;
    G.master.connect(analyser);
    timeData = new Uint8Array(analyser.fftSize);
    freqData = new Uint8Array(analyser.frequencyBinCount);
  }
  if(ac.state === 'suspended') ac.resume().then(updateLed).catch(()=>{});
  updateLed();
  return ac;
}
function updateLed(){
  const led = $('#audioLed');
  if(!led) return;
  const live = !!ac && ac.state === 'running';
  led.classList.toggle('on', live);
  led.setAttribute('aria-label', live ? '오디오 켜짐' : '오디오 대기');
}
function applyMaster(){
  if(G) G.master.gain.setTargetAtTime(state.master, ac.currentTime, 0.02);
}

/* ------- 드럼 ------- */
function dKick(g, t, v = 1){
  const c = g.ctx;
  const o = c.createOscillator(), gn = c.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(155, t);
  o.frequency.exponentialRampToValueAtTime(46, t + 0.12);
  gn.gain.setValueAtTime(0.0001, t);
  gn.gain.linearRampToValueAtTime(0.88 * v, t + 0.004);
  gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
  o.connect(gn); gn.connect(g.drumBus);
  o.start(t); o.stop(t + 0.42);

  const n = c.createBufferSource(); n.buffer = g.noise;
  const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1700;
  const ng = c.createGain();
  ng.gain.setValueAtTime(0.3 * v, t);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
  n.connect(hp); hp.connect(ng); ng.connect(g.drumBus);
  n.start(t, Math.random() * 1.5, 0.05);
}
function dSnare(g, t, v = 1){
  const c = g.ctx;
  const n = c.createBufferSource(); n.buffer = g.noise;
  const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1900; bp.Q.value = 0.8;
  const hg = c.createGain();
  hg.gain.setValueAtTime(0.0001, t);
  hg.gain.linearRampToValueAtTime(0.65 * v, t + 0.004);
  hg.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
  n.connect(bp); bp.connect(hg); hg.connect(g.drumBus);
  n.start(t, Math.random() * 1.2, 0.25);

  const o = c.createOscillator(), og = c.createGain();
  o.type = 'triangle';
  o.frequency.setValueAtTime(192, t);
  o.frequency.exponentialRampToValueAtTime(150, t + 0.08);
  og.gain.setValueAtTime(0.42 * v, t);
  og.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  o.connect(og); og.connect(g.drumBus);
  o.start(t); o.stop(t + 0.14);
}
function dHat(g, t, v = 1, open = false){
  const c = g.ctx;
  const n = c.createBufferSource(); n.buffer = g.noise;
  const hp = c.createBiquadFilter(); hp.type = 'highpass';
  hp.frequency.value = open ? 5800 : 7000; hp.Q.value = 0.7;
  const gg = c.createGain();
  const dur = open ? 0.26 : 0.055;
  gg.gain.setValueAtTime(0.0001, t);
  gg.gain.linearRampToValueAtTime(0.5 * v, t + 0.002);
  gg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(hp); hp.connect(gg); gg.connect(g.drumBus);
  n.start(t, Math.random() * 1.0, dur + 0.03);
}
function dClap(g, t, v = 1){
  const c = g.ctx;
  for(let i = 0; i < 4; i++){
    const st = t + i * 0.011;
    const n = c.createBufferSource(); n.buffer = g.noise;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1350; bp.Q.value = 0.55;
    const gg = c.createGain();
    const dec = i === 3 ? 0.17 : 0.028;
    gg.gain.setValueAtTime(0.0001, st);
    gg.gain.linearRampToValueAtTime(1.15 * v, st + 0.002);
    gg.gain.exponentialRampToValueAtTime(0.0001, st + dec);
    n.connect(bp); bp.connect(gg); gg.connect(g.drumBus);
    n.start(st, Math.random() * 1.3, Math.min(0.2, dec + 0.03));
  }
}
function hitDrumById(id, when){
  ensureAudio();
  const t = when != null ? when : ac.currentTime + 0.01;
  if(id === 'kick') dKick(G, t);
  else if(id === 'snare') dSnare(G, t);
  else if(id === 'hat') dHat(G, t);
  else if(id === 'clap') dClap(G, t);
}

/* ------- 베이스 ------- */
function bassVoice(g, t, midi, dur, v = 1){
  const c = g.ctx, f = midiToFreq(midi);
  const o = c.createOscillator(); o.type = 'square'; o.frequency.value = f;
  const o2 = c.createOscillator(); o2.type = 'sine'; o2.frequency.value = f / 2;
  const sub = c.createGain(); sub.gain.value = 0.6;

  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 5.5;
  lp.frequency.setValueAtTime(clamp(f * 9, 220, 1800), t);
  lp.frequency.exponentialRampToValueAtTime(clamp(f * 2.4, 160, 900), t + Math.min(0.22, dur * 0.8));

  const env = c.createGain();
  const peak = 0.42 * v;
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(peak, t + 0.01);
  env.gain.setTargetAtTime(peak * 0.55, t + 0.04, 0.14);
  env.gain.setTargetAtTime(0.0001, t + dur * 0.95, 0.055);

  o.connect(lp); o2.connect(sub); sub.connect(lp); lp.connect(env); env.connect(g.synthBus);
  const end = t + dur + 0.4;
  o.start(t); o2.start(t); o.stop(end); o2.stop(end);
}

/* ------- 리드/피아노 (음색별) ------- */
function synthVoice(g, t, midi, timbre, vel = 1, dur = null){
  const c = g.ctx, f = midiToFreq(midi);
  const amp = c.createGain();
  amp.connect(g.synthBus);

  if(timbre === 'bell'){
    const car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain();
    car.type = 'sine'; mod.type = 'sine';
    car.frequency.value = f;
    mod.frequency.value = f * 3.51;
    mg.gain.setValueAtTime(f * 2.6, t);
    mg.gain.exponentialRampToValueAtTime(Math.max(0.001, f * 0.06), t + 0.7);
    mod.connect(mg); mg.connect(car.frequency);
    car.connect(amp);
    const peak = vel * 0.30;
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(peak, t + 0.006);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + (dur ? Math.max(0.6, dur + 0.7) : 1.5));
    car.start(t); mod.start(t);
    const end = t + (dur ? Math.max(0.9, dur + 0.9) : 1.7);
    car.stop(end); mod.stop(end);
    return { amp, oscs:[car, mod], rel:0.2 };
  }

  const defs = {
    square8:{ type:'square',   det:6,  cut:4200, q:1.0, atk:0.006, rel:0.07, sus:0.62, gain:0.30 },
    saw:    { type:'sawtooth', det:14, cut:2900, q:1.3, atk:0.008, rel:0.11, sus:0.55, gain:0.26 },
    tri:    { type:'triangle', det:4,  cut:1700, q:0.7, atk:0.012, rel:0.18, sus:0.72, gain:0.52 }
  };
  const def = defs[timbre] || defs.square8;
  const mk = (detune)=>{ const o = c.createOscillator(); o.type = def.type; o.frequency.value = f; o.detune.value = detune; return o; };
  const o1 = mk(-def.det / 2), o2 = mk(def.det / 2);
  const og = c.createGain(); og.gain.value = 0.5;
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = def.cut; lp.Q.value = def.q;
  o1.connect(og); o2.connect(og); og.connect(lp); lp.connect(amp);

  const peak = vel * def.gain;
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.linearRampToValueAtTime(peak, t + def.atk);
  if(dur == null){
    amp.gain.setTargetAtTime(peak * def.sus, t + def.atk + 0.02, 0.12);
  }else{
    amp.gain.setTargetAtTime(peak * def.sus, t + def.atk + 0.01, Math.max(0.02, dur * 0.4));
    amp.gain.setTargetAtTime(0.0001, t + dur, def.rel * 0.55);
  }
  o1.start(t); o2.start(t);
  if(dur != null){
    const end = t + dur + def.rel * 4;
    o1.stop(end); o2.stop(end);
  }
  return { amp, oscs:[o1, o2], rel:def.rel };
}

function hitToneById(lane, midi, when){
  ensureAudio();
  const t = when != null ? when : ac.currentTime + 0.01;
  if(lane === 'bass') bassVoice(G, t, midi, 0.22);
  else synthVoice(G, t, midi, state.timbre, 1, 0.28);
}

/* ---------------- 4. 시퀀서 ---------------- */
const live = { playing:false, timer:null, next:0, step:0, queue:[], uiStep:-1 };

function stepSeconds(){ return (60 / state.bpm) / 4; }
function swingAmount(){ return (state.swing / 100) * 0.34; }

function triggerStep(g, t, s, base){
  const accent = (s % 4 === 0) ? 1 : 0.82;
  const tr = state.tracks;
  if(!state.mute.kick && tr.kick[s]) dKick(g, t, accent);
  if(!state.mute.snare && tr.snare[s]) dSnare(g, t, accent);
  if(!state.mute.hat && tr.hat[s]) dHat(g, t, s % 4 === 0 ? 1 : 0.7, s === 14);
  if(!state.mute.clap && tr.clap[s]) dClap(g, t, 0.9);
  if(!state.mute.bass && tr.bass[s] != null) bassVoice(g, t, tr.bass[s], base * 1.15, 1);
  if(!state.mute.lead && tr.lead[s] != null) synthVoice(g, t, tr.lead[s], state.timbre, 0.95, base * 1.35);
}

function pump(){
  if(!live.playing || !ac) return;
  const base = stepSeconds();
  const sa = swingAmount();
  const horizon = ac.currentTime + 0.16;
  let guard = 0;
  while(live.next < horizon && guard++ < 64){
    const s = live.step % STEPS;
    triggerStep(G, live.next, s, base);
    live.queue.push({ s, t: live.next });
    if(live.queue.length > 96) live.queue.shift();
    live.next += base * (live.step % 2 ? (1 - sa) : (1 + sa));
    live.step++;
  }
}

function startSeq(){
  ensureAudio();
  live.playing = true;
  live.step = 0;
  live.uiStep = -1;
  live.queue.length = 0;
  live.next = ac.currentTime + 0.09;
  clearInterval(live.timer);
  live.timer = setInterval(pump, 25);
  pump();
  updateTransport();
}
function stopSeq(){
  live.playing = false;
  clearInterval(live.timer);
  live.timer = null;
  live.queue.length = 0;
  setActiveStep(-1);
  updateTransport();
}
async function unlockAudio(){
  ensureAudio();
  if(ac.state === 'running') return true;
  for(let i = 0; i < 6; i++){
    try{ await ac.resume(); }catch(e){}
    if(ac.state === 'running'){ updateLed(); return true; }
    await new Promise(r => setTimeout(r, 60));
  }
  updateLed();
  return ac.state === 'running';
}
async function togglePlay(){
  if(live.playing){ stopSeq(); return; }
  const ok = await unlockAudio();
  if(!ok){
    toast('오디오를 켜지 못했어요 · 다시 한 번 눌러 주세요');
    return;
  }
  startSeq();
}
function updateTransport(){
  const btn = $('#playBtn'), icon = $('#playIcon');
  btn.classList.toggle('playing', live.playing);
  btn.setAttribute('aria-pressed', live.playing ? 'true' : 'false');
  btn.setAttribute('aria-label', live.playing ? '정지' : '재생');
  icon.textContent = live.playing ? '■' : '▶';
  const mini = $('#playMini');
  if(mini){
    mini.classList.toggle('playing', live.playing);
    mini.setAttribute('aria-pressed', live.playing ? 'true' : 'false');
    mini.setAttribute('aria-label', live.playing ? '정지' : '재생');
    mini.textContent = live.playing ? '■' : '▶';
  }
}
function setActiveStep(s){
  if(live.uiStep === s) return;
  live.uiStep = s;
  const prev = document.querySelectorAll('.cell.now');
  prev.forEach(c => c.classList.remove('now'));
  if(s >= 0){
    document.querySelectorAll(`.cell[data-step="${s}"]`).forEach(c => c.classList.add('now'));
  }
}

/* ---------------- 5. 음계 도우미 ---------------- */
function scaleMidi(deg, oct){
  const st = SCALES[state.scale].steps, n = st.length;
  const o = Math.floor(deg / n);
  const i = ((deg % n) + n) % n;
  return 12 * (oct + 1) + state.root + st[i] + 12 * o;
}
function isInScale(midi){
  const pc = ((midi - state.root) % 12 + 12) % 12;
  return SCALES[state.scale].steps.includes(pc);
}
function scaleDegreeOf(midi){
  const st = SCALES[state.scale].steps;
  const pc = ((midi - state.root) % 12 + 12) % 12;
  const i = st.indexOf(pc);
  return i < 0 ? null : i;
}

/* ---------------- 6. UI — 시퀀서 ---------------- */
const lanesEl = $('#lanes');

function buildLanes(){
  lanesEl.innerHTML = '';
  const all = [...DRUMS, ...TONES];
  all.forEach(def => {
    const lane = document.createElement('div');
    lane.className = 'lane ' + def.id;
    lane.dataset.lane = def.id;

    const lab = document.createElement('div');
    lab.className = 'lane-label';
    const mute = document.createElement('button');
    mute.className = 'mute';
    mute.dataset.mute = def.id;
    mute.textContent = 'M';
    mute.setAttribute('aria-label', def.label + ' 음소거');
    mute.addEventListener('click', ev => {
      ev.stopPropagation();
      state.mute[def.id] = !state.mute[def.id];
      paintMutes(); autosave();
      toast(state.mute[def.id] ? def.label + ' 음소거' : def.label + ' 소리 켜짐');
    });
    const nm = document.createElement('span');
    nm.className = 'nm';
    nm.textContent = def.label;
    lab.append(mute, nm);
    lane.appendChild(lab);

    for(let i = 0; i < STEPS; i++){
      const c = document.createElement('button');
      c.className = 'cell' + (i % 4 === 0 ? ' beat' : '');
      c.dataset.lane = def.id;
      c.dataset.step = String(i);
      c.setAttribute('aria-label', `${def.label} ${i + 1}번 스텝`);
      c.addEventListener('click', () => tapCell(def.id, i));
      lane.appendChild(c);
    }
    lanesEl.appendChild(lane);

    if(def.id === 'bass' || def.id === 'lead') lanesEl.appendChild(buildNoteStrip(def.id));
  });
}

function buildNoteStrip(laneId){
  const strip = document.createElement('div');
  strip.className = 'notestrip';
  strip.dataset.strip = laneId;
  strip.addEventListener('click', ev => {
    const t = ev.target.closest('button');
    if(!t) return;
    if(t.dataset.oct){
      state.oct[laneId] = clamp(state.oct[laneId] + Number(t.dataset.oct), 0, 7);
      renderNoteStrips(); paintLanes(); autosave();
      return;
    }
    if(t.dataset.note != null){
      const midi = Number(t.dataset.note);
      state.paint[laneId] = midi;
      if(sel.lane === laneId && sel.step != null){
        state.tracks[laneId][sel.step] = midi;
      }
      ensureAudio();
      hitToneById(laneId, midi);
      paintLanes(); renderNoteStrips(); autosave();
    }
  });
  return strip;
}

function renderNoteStrips(){
  $$('.notestrip').forEach(strip => {
    const lane = strip.dataset.strip;
    strip.innerHTML = '';
    const down = document.createElement('button');
    down.className = 'mini octbtn'; down.textContent = '−'; down.dataset.oct = '-1';
    down.setAttribute('aria-label', '옥타브 내리기');
    const up = document.createElement('button');
    up.className = 'mini octbtn'; up.textContent = '+'; up.dataset.oct = '1';
    up.setAttribute('aria-label', '옥타브 올리기');
    strip.append(down);

    for(let d = 0; d < 8; d++){
      const midi = scaleMidi(d, state.oct[lane]);
      const b = document.createElement('button');
      b.className = 'note';
      b.dataset.note = String(midi);
      b.textContent = noteName(midi);
      if(midi === state.paint[lane]) b.classList.add('cur');
      const selNote = sel.lane === lane && sel.step != null ? state.tracks[lane][sel.step] : null;
      if(selNote != null && selNote === midi) b.classList.add('active');
      strip.appendChild(b);
    }
    strip.append(up);
  });
}

function tapCell(lane, i){
  ensureAudio();
  const arr = state.tracks[lane];
  if(lane === 'bass' || lane === 'lead'){
    if(arr[i] == null){
      arr[i] = state.paint[lane];
      sel = { lane, step:i };
      hitToneById(lane, arr[i]);
    }else if(sel.lane === lane && sel.step === i){
      arr[i] = null;
      sel = { lane:null, step:null };
    }else{
      sel = { lane, step:i };
      state.paint[lane] = arr[i];
      hitToneById(lane, arr[i]);
    }
    if(navigator.vibrate) navigator.vibrate(6);
  }else{
    arr[i] = arr[i] ? 0 : 1;
    if(arr[i]) hitDrumById(lane);
    if(navigator.vibrate) navigator.vibrate(5);
    currentPreset = ''; state.preset = '';
    paintPresets();
  }
  paintLanes(); renderNoteStrips(); autosave();
}

function degreeTag(midi){
  const d = scaleDegreeOf(midi);
  return d == null ? '' : String(d + 1);
}

function paintLanes(){
  $$('.cell').forEach(c => {
    const lane = c.dataset.lane, i = Number(c.dataset.step);
    const v = state.tracks[lane][i];
    const on = (lane === 'bass' || lane === 'lead') ? v != null : !!v;
    c.classList.toggle('on', on);
    c.classList.toggle('sel', !!(sel.lane === lane && sel.step === i));
    if(lane === 'bass' || lane === 'lead'){
      c.textContent = on ? noteName(v) : '';
    }
  });
  paintMutes();
}
function paintMutes(){
  $$('.mute').forEach(m => {
    const id = m.dataset.mute;
    m.classList.toggle('m', !!state.mute[id]);
    m.closest('.lane').classList.toggle('is-muted', !!state.mute[id]);
  });
}
function paintPresets(){
  $$('[data-preset]').forEach(b => b.classList.toggle('active', b.dataset.preset === currentPreset));
  const p = PRESETS[currentPreset];
  $('#presetName').textContent = p ? p.label : '내 패턴';
}

function applyPreset(name, silent){
  const p = PRESETS[name];
  if(!p) return;
  ensureAudio();
  state.bpm = p.bpm;
  state.swing = p.swing;
  state.root = p.root;
  state.scale = p.scale;
  state.timbre = p.timbre;
  state.oct = { ...p.oct };
  state.paint = { ...p.paint };
  for(const id of ['kick','snare','hat','clap'])
    state.tracks[id] = p[id].slice();
  for(const id of ['bass','lead'])
    state.tracks[id] = p[id].slice();
  state.preset = name;
  currentPreset = name;
  sel = { lane:null, step:null };
  syncControls();
  paintAll();
  autosave();
  if(!silent) toast('프리셋 · ' + p.label);
}

function clearPattern(){
  stopSeq();
  for(const id of ['kick','snare','hat','clap']) state.tracks[id] = z16();
  for(const id of ['bass','lead']) state.tracks[id] = n16();
  sel = { lane:null, step:null };
  currentPreset = ''; state.preset = '';
  paintLanes(); renderNoteStrips(); paintPresets(); autosave();
  toast('패턴을 비웠어요');
}

function randomPattern(){
  const R = (p) => Math.random() < p ? 1 : 0;
  const kick = z16(), snare = z16(), hat = z16(), clap = z16();
  kick[0] = 1;
  if(Math.random() < 0.85) kick[8] = 1;
  [3,6,10,11,14].forEach(i => { if(R(0.34)) kick[i] = 1; });
  snare[4] = 1;
  if(Math.random() < 0.9) snare[12] = 1;
  if(R(0.25)) snare[15] = 1;
  for(let i = 0; i < STEPS; i++){
    if(i % 2 === 0) hat[i] = R(0.88) ? 1 : 0;
    else hat[i] = R(0.3) ? 1 : 0;
  }
  if(R(0.6)) clap[12] = 1;
  if(R(0.2)) clap[4] = 1;

  const bass = n16(), lead = n16();
  const bassSteps = [0,3,5,7,8,10,11,14].filter(() => R(0.45));
  if(!bassSteps.includes(0)) bassSteps.unshift(0);
  bassSteps.slice(0, 6).forEach((s, k) => {
    const deg = [0,0,4,2,6,3][k % 6];
    bass[s] = scaleMidi(deg, state.oct.bass);
  });
  const leadSteps = [0,2,4,6,8,10,12,14,15].filter(() => R(0.3)).slice(0, 6);
  leadSteps.forEach(s => {
    const deg = Math.floor(Math.random() * 8);
    lead[s] = scaleMidi(deg, state.oct.lead + (deg >= 7 ? 1 : 0));
  });

  stopSeq();
  state.tracks = { kick, snare, hat, clap, bass, lead };
  sel = { lane:null, step:null };
  currentPreset = ''; state.preset = '';
  paintAll(); autosave();
  toast('🎲 새 비트가 나왔어요!');
}

/* ---------------- 7. UI — 컨트롤 ---------------- */
let tapTimes = [];

function syncControls(){
  $('#bpmSlider').value = state.bpm;
  $('#bpmValue').textContent = state.bpm;
  $('#swingSlider').value = state.swing;
  $('#swingValue').textContent = state.swing + '%';
  $('#volSlider').value = Math.round(state.master * 100);
  $('#volValue').textContent = Math.round(state.master * 100) + '%';
  $('#rootSel').value = String(state.root);
  $('#scaleSel').value = state.scale;
  $('#timbreName').textContent = TIMBRES[state.timbre].label;
  $$('[data-timbre]').forEach(b => b.classList.toggle('active', b.dataset.timbre === state.timbre));
  paintKnobs();
  updateVizInfo();
  paintPresets();
  buildKeys();
}

function setBpm(v){
  state.bpm = clamp(Math.round(v), 60, 180);
  $('#bpmSlider').value = state.bpm;
  $('#bpmValue').textContent = state.bpm;
  if(G) G.delay.delayTime.setTargetAtTime(clamp((60 / state.bpm) * 0.75, 0.08, 1.4), ac.currentTime, 0.06);
  updateVizInfo();
  autosave();
}
function setSwing(v){
  state.swing = clamp(Math.round(v), 0, 60);
  $('#swingSlider').value = state.swing;
  $('#swingValue').textContent = state.swing + '%';
  autosave();
}
function setMaster(v){
  state.master = clamp(v, 0, 1);
  $('#volSlider').value = Math.round(v * 100);
  $('#volValue').textContent = Math.round(v * 100) + '%';
  applyMaster();
  autosave();
}

/* 노브 */
const KNOB_DEFS = {
  filter: { min:200, max:12000, log:true,  def:3200,
    fmt:v => v >= 1000 ? (v / 1000).toFixed(1) + 'k' : Math.round(v) + '' },
  delay:  { min:0, max:1, log:false, def:0.25, fmt:v => Math.round(v * 100) + '%' },
  reverb: { min:0, max:1, log:false, def:0.22, fmt:v => Math.round(v * 100) + '%' }
};
function knobPos(name){
  const d = KNOB_DEFS[name], v = state[name];
  if(d.log) return Math.log(v / d.min) / Math.log(d.max / d.min);
  return (v - d.min) / (d.max - d.min);
}
function knobValue(name, p){
  const d = KNOB_DEFS[name];
  p = clamp(p, 0, 1);
  if(d.log) return Math.round(d.min * Math.pow(d.max / d.min, p));
  return d.min + (d.max - d.min) * p;
}
function paintKnobs(){
  $$('.knob').forEach(k => {
    const name = k.dataset.knob;
    const p = knobPos(name);
    k.style.setProperty('--p', p.toFixed(3));
    k.querySelector('.kval').textContent = KNOB_DEFS[name].fmt(state[name]);
  });
}
function setKnob(name, value){
  const d = KNOB_DEFS[name];
  state[name] = clamp(value, d.min, d.max);
  paintKnobs();
  applyKnob(name);
  autosave();
}
function applyKnob(name){
  if(!G) return;
  const now = ac.currentTime;
  if(name === 'filter'){
    G.synthFilter.frequency.setTargetAtTime(state.filter, now, 0.02);
  }else if(name === 'delay'){
    G.synDelaySend.gain.setTargetAtTime(state.delay * 0.95, now, 0.03);
    G.drumDelaySend.gain.setTargetAtTime(state.delay * 0.10, now, 0.03);
  }else if(name === 'reverb'){
    G.synRevSend.gain.setTargetAtTime(state.reverb * 0.95, now, 0.03);
    G.drumRevSend.gain.setTargetAtTime(state.reverb * 0.22, now, 0.03);
  }
}
function bindKnobs(){
  $$('.knob').forEach(k => {
    const name = k.dataset.knob;
    let drag = null;
    k.addEventListener('pointerdown', ev => {
      ev.preventDefault();
      ensureAudio();
      k.setPointerCapture(ev.pointerId);
      drag = { y: ev.clientY, p: knobPos(name) };
    });
    k.addEventListener('pointermove', ev => {
      if(!drag) return;
      const dy = drag.y - ev.clientY;
      setKnob(name, knobValue(name, drag.p + dy / 150));
    });
    k.addEventListener('pointerup', () => { drag = null; });
    k.addEventListener('pointercancel', () => { drag = null; });
    k.addEventListener('dblclick', () => {
      setKnob(name, KNOB_DEFS[name].def);
      toast('기본값으로');
    });
  });
}

/* ---------------- 8. UI — 피아노 & 패드 ---------------- */
let octave = 4;
const WHITE_SEMIS = [0,2,4,5,7,9,11];
const BLACK_KEYS = [{s:1,pos:0},{s:3,pos:1},{s:6,pos:3},{s:8,pos:4},{s:10,pos:5}];
const pressed = new Map();
let heldVoices = [];

function buildKeys(){
  const keysEl = $('#keys');
  if(!keysEl) return;
  keysEl.innerHTML = '';
  const base = 12 * (octave + 1);
  const w = 100 / 8;
  for(let i = 0; i < 8; i++){
    const midi = base + (i < 7 ? WHITE_SEMIS[i] : 12);
    const k = document.createElement('button');
    k.className = 'key white' + (isInScale(midi) ? ' inscale' : '');
    k.dataset.midi = String(midi);
    k.style.left = (i * w) + '%';
    k.style.width = w + '%';
    k.setAttribute('aria-label', noteName(midi));
    const lab = document.createElement('span');
    lab.className = 'kl';
    lab.textContent = noteName(midi);
    k.appendChild(lab);
    keysEl.appendChild(k);
  }
  BLACK_KEYS.forEach(b => {
    const midi = base + b.s;
    const k = document.createElement('button');
    k.className = 'key black' + (isInScale(midi) ? ' inscale' : '');
    k.dataset.midi = String(midi);
    k.style.left = ((b.pos + 1) * w - w * 0.3) + '%';
    k.style.width = (w * 0.6) + '%';
    k.setAttribute('aria-label', noteName(midi));
    const lab = document.createElement('span');
    lab.className = 'kl';
    lab.textContent = NOTE_NAMES[b.s];
    k.appendChild(lab);
    keysEl.appendChild(k);
  });
  $('#octLabel').textContent = `C${octave}–C${octave + 1}`;
  $('#scaleHint').textContent = `${NOTE_NAMES[state.root]} ${SCALES[state.scale].label} · 스케일 음은 민트색으로 표시돼요`;
}

function startKey(pointerId, el){
  stopKey(pointerId);
  const midi = Number(el.dataset.midi);
  ensureAudio();
  const v = synthVoice(G, ac.currentTime + 0.005, midi, state.timbre, 1, null);
  el.classList.add('on');
  pressed.set(pointerId, { el, midi, voice:v });
  if(navigator.vibrate) navigator.vibrate(4);
}
function stopKey(pointerId){
  const cur = pressed.get(pointerId);
  if(!cur) return;
  cur.el.classList.remove('on');
  releaseVoice(cur.voice);
  pressed.delete(pointerId);
}
function releaseVoice(v){
  if(!v || !ac) return;
  const now = ac.currentTime;
  try{
    v.amp.gain.cancelScheduledValues(now);
    v.amp.gain.setTargetAtTime(0.0001, now, Math.max(0.02, v.rel * 0.5));
    v.oscs.forEach(o => { try{ o.stop(now + v.rel * 4 + 0.06); }catch(e){} });
  }catch(e){}
}
function bindKeys(){
  const keysEl = $('#keys');
  keysEl.addEventListener('pointerdown', ev => {
    const el = ev.target.closest('.key');
    if(!el) return;
    ev.preventDefault();
    try{ keysEl.setPointerCapture(ev.pointerId); }catch(e){}
    startKey(ev.pointerId, el);
  });
  keysEl.addEventListener('pointermove', ev => {
    if(!pressed.has(ev.pointerId)) return;
    const el = document.elementFromPoint(ev.clientX, ev.clientY);
    const key = el && el.closest ? el.closest('.key') : null;
    const cur = pressed.get(ev.pointerId);
    if(key && key !== cur.el) startKey(ev.pointerId, key);
    else if(!key) stopKey(ev.pointerId);
  });
  ['pointerup','pointercancel'].forEach(t => {
    keysEl.addEventListener(t, ev => stopKey(ev.pointerId));
  });
  window.addEventListener('pointerup', ev => stopKey(ev.pointerId));
  window.addEventListener('blur', () => releaseAllKeys());
  const sync = () => { if(keysEl.querySelectorAll('.key').length) buildKeys(); };
  sync();
}

const PAD_DEFS = [
  { id:'kick',  label:'킥',    ico:'🥁', tint:'pink' },
  { id:'snare', label:'스네어', ico:'💥', tint:'orange' },
  { id:'hat',   label:'햇',    ico:'✨', tint:'cyan' },
  { id:'clap',  label:'클랩',   ico:'👏', tint:'violet' },
  { id:'I',     label:'코드 1', ico:'🎹', tint:'mint' },
  { id:'IV',    label:'코드 4', ico:'🎼', tint:'mint' },
  { id:'V',     label:'코드 5', ico:'🎶', tint:'yellow' },
  { id:'bell',  label:'벨',    ico:'🔔', tint:'yellow' }
];
function buildPads(){
  const pads = $('#pads');
  pads.innerHTML = '';
  PAD_DEFS.forEach(p => {
    const b = document.createElement('button');
    b.className = 'pad';
    b.dataset.pad = p.id;
    b.dataset.tint = p.tint;
    b.innerHTML = `<span class="ico">${p.ico}</span><span>${p.label}</span>`;
    b.addEventListener('pointerdown', ev => {
      ev.preventDefault();
      triggerPad(p.id);
      b.classList.add('hit');
      setTimeout(() => b.classList.remove('hit'), 130);
      if(navigator.vibrate) navigator.vibrate(8);
    });
    pads.appendChild(b);
  });
}
function triggerPad(id){
  ensureAudio();
  const t = ac.currentTime + 0.01;
  if(id === 'kick' || id === 'snare' || id === 'hat' || id === 'clap'){
    if(id === 'kick') dKick(G, t);
    if(id === 'snare') dSnare(G, t);
    if(id === 'hat') dHat(G, t);
    if(id === 'clap') dClap(G, t);
    return;
  }
  if(id === 'bell'){
    synthVoice(G, t, scaleMidi(4, octave + 1), 'bell', 0.95, 0.5);
    return;
  }
  const degree = id === 'I' ? 0 : id === 'IV' ? 3 : 4;
  [0, 2, 4].forEach(k => {
    synthVoice(G, t, scaleMidi(degree + k, 3), 'tri', 0.85, 0.55);
  });
}

/* ---------------- 9. UI — 탭, 토스트, 도움말 ---------------- */
let toastTimer = null;
function toast(msg){
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 1700);
}
function switchTab(name){
  $$('.tabbar button').forEach(b => {
    const on = b.dataset.tab === name;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  $$('.panel').forEach(p => p.classList.toggle('active', p.id === 'panel-' + name));
  if(name !== 'seq') setActiveStep(-1);
  window.scrollTo({ top:0, behavior:'smooth' });
}

/* ---------------- 10. 비주얼라이저 ---------------- */
const vizCv = $('#viz');
const vctx = vizCv.getContext('2d');
let vizMode = 'wave';
let vizW = 300, vizH = 96, vizDpr = 1;
let idlePhase = 0;

function resizeViz(){
  const r = vizCv.getBoundingClientRect();
  vizDpr = Math.min(2, window.devicePixelRatio || 1);
  vizW = Math.max(120, Math.round(r.width));
  vizH = Math.max(60, Math.round(r.height));
  vizCv.width = Math.round(vizW * vizDpr);
  vizCv.height = Math.round(vizH * vizDpr);
  vctx.setTransform(vizDpr, 0, 0, vizDpr, 0, 0);
  vctx.imageSmoothingEnabled = false;
}
function drawViz(){
  idlePhase += 0.02;
  const w = vizW, h = vizH;
  vctx.clearRect(0, 0, w, h);

  /* 배경 그리드 */
  vctx.strokeStyle = 'rgba(60,70,120,.22)';
  vctx.lineWidth = 1;
  for(let x = 0; x < w; x += 24){
    vctx.beginPath(); vctx.moveTo(x + .5, 0); vctx.lineTo(x + .5, h); vctx.stroke();
  }
  vctx.beginPath(); vctx.moveTo(0, h / 2 + .5); vctx.lineTo(w, h / 2 + .5); vctx.stroke();

  const active = analyser && ac && ac.state === 'running';
  let data = null;
  if(active){
    if(vizMode === 'wave'){
      analyser.getByteTimeDomainData(timeData);
      data = timeData;
    }else{
      analyser.getByteFrequencyData(freqData);
      data = freqData;
    }
  }

  if(vizMode === 'wave'){
    const step = 3;
    const mid = h / 2;
    for(let x = 0; x < w; x += step){
      let amp;
      if(data){
        const idx = Math.floor((x / w) * data.length * 0.7);
        amp = Math.abs(data[idx] - 128) / 128;
      }else{
        amp = 0.055 + 0.045 * Math.sin(idlePhase * 1.4 + x * 0.075);
      }
      const bh = Math.max(1, amp * (h * 0.86));
      const g = vctx.createLinearGradient(0, mid - bh, 0, mid + bh);
      g.addColorStop(0, '#7cffb2');
      g.addColorStop(0.5, '#6ee7ff');
      g.addColorStop(1, '#ff5ea8');
      vctx.fillStyle = g;
      vctx.fillRect(x, mid - bh / 2, step - 1, bh);
    }
  }else{
    const bars = 40;
    const bw = w / bars;
    for(let i = 0; i < bars; i++){
      let v;
      if(data){
        const idx = Math.floor(Math.pow(i / bars, 1.5) * (data.length * 0.72));
        v = data[idx] / 255;
      }else{
        v = 0.04 + 0.03 * Math.abs(Math.sin(idlePhase * 1.6 + i * 0.4));
      }
      const bh = Math.max(2, v * (h * 0.82));
      const hue = 150 - Math.min(1, v) * 110;
      vctx.fillStyle = `hsl(${hue} 95% ${38 + v * 22}%)`;
      vctx.fillRect(i * bw + 1, h - bh - 4, Math.max(1, bw - 2), bh);
    }
  }

  /* 재생 중 픽셀 점멸 */
  if(live.playing){
    vctx.fillStyle = '#ff5ea8';
    const dot = Math.floor((performance.now() / 250) % 2);
    if(dot) vctx.fillRect(w - 10, 6, 4, 4);
  }
}

function loop(){
  try{
    if(live.playing && ac){
      while(live.queue.length && live.queue[0].t <= ac.currentTime + 0.015){
        setActiveStep(live.queue.shift().s);
      }
    }
    drawViz();
  }catch(e){ /* 렌더 루프는 죽지 않게 */ }
  requestAnimationFrame(loop);
}

function updateVizInfo(){
  $('#vizInfo').textContent = `${state.bpm} BPM · ${NOTE_NAMES[state.root]} ${SCALES[state.scale].label}`;
}

/* ---------------- 11. 저장 / JSON / WAV ---------------- */
function readSlots(){
  try{
    const raw = localStorage.getItem(LS_SLOTS);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.slice(0, 4) : [];
  }catch(e){ return []; }
}
function writeSlots(arr){
  try{ localStorage.setItem(LS_SLOTS, JSON.stringify(arr)); }
  catch(e){ toast('저장 공간이 부족해요'); }
}
function renderSlots(){
  const wrap = $('#slots');
  const slots = readSlots();
  wrap.innerHTML = '';
  for(let i = 0; i < 4; i++){
    const s = slots[i];
    const row = document.createElement('div');
    row.className = 'slot';
    row.dataset.slot = String(i);
    const info = document.createElement('div');
    info.className = 'sinfo';
    const name = document.createElement('span');
    name.className = 'sname';
    name.textContent = '슬롯 ' + (i + 1);
    const meta = document.createElement('span');
    meta.className = 'smeta';
    if(s && s.state){
      const onCount = ['kick','snare','hat','clap'].reduce((a,id)=> a + (s.state.tracks?.[id]?.filter(Boolean).length || 0), 0);
      meta.textContent = `${s.state.bpm} BPM · ${onCount}비트 · ${timeStr(s.at)}`;
    }else{
      meta.textContent = '비어 있음';
    }
    info.append(name, meta);

    const save = document.createElement('button');
    save.className = 'sbtn';
    save.dataset.act = 'save';
    save.textContent = '저장';
    save.addEventListener('click', () => saveSlot(i));

    const load = document.createElement('button');
    load.className = 'sbtn load';
    load.dataset.act = 'load';
    load.textContent = '불러오기';
    load.disabled = !(s && s.state);
    load.addEventListener('click', () => loadSlot(i));

    const del = document.createElement('button');
    del.className = 'sbtn del';
    del.dataset.act = 'del';
    del.textContent = '✕';
    del.setAttribute('aria-label', '슬롯 ' + (i + 1) + ' 삭제');
    del.addEventListener('click', () => deleteSlot(i));

    row.append(info, save, load, del);
    wrap.appendChild(row);
  }
  refreshJson();
}
function saveSlot(i){
  const slots = readSlots();
  slots[i] = { at: Date.now(), state: JSON.parse(JSON.stringify(state)) };
  writeSlots(slots);
  renderSlots();
  toast('슬롯 ' + (i + 1) + '에 저장했어요');
}
function loadSlot(i){
  const slots = readSlots();
  const s = slots[i];
  if(!s || !s.state) return;
  stopSeq();
  state = normalizeState(s.state);
  sel = { lane:null, step:null };
  currentPreset = state.preset || '';
  syncControls();
  paintAll();
  applyAllAudio();
  autosave();
  toast('슬롯 ' + (i + 1) + ' 불러옴');
}
function deleteSlot(i){
  const slots = readSlots();
  slots[i] = null;
  writeSlots(slots);
  renderSlots();
  toast('슬롯 ' + (i + 1) + ' 비움');
}

function patternJson(){
  return JSON.stringify({ app:'pixel-synth', v:1, at:Date.now(), state }, null, 2);
}
function refreshJson(){
  const box = $('#jsonBox');
  if(box && document.activeElement !== box) box.value = patternJson();
}
async function copyJson(){
  const text = patternJson();
  $('#jsonBox').value = text;
  try{
    await navigator.clipboard.writeText(text);
    toast('JSON을 클립보드에 복사했어요');
  }catch(e){
    const box = $('#jsonBox');
    box.focus(); box.select();
    try{ document.execCommand('copy'); toast('JSON을 복사했어요'); }
    catch(err){ toast('복사가 안 되면 직접 선택해 주세요'); }
  }
}
function applyJsonText(text){
  try{
    const data = JSON.parse(text);
    if(!data || typeof data !== 'object') throw new Error('bad');
    stopSeq();
    state = normalizeState(data);
    currentPreset = state.preset || '';
    sel = { lane:null, step:null };
    syncControls(); paintAll(); applyAllAudio(); autosave();
    toast('패턴을 불러왔어요');
    return true;
  }catch(e){
    toast('JSON을 읽을 수 없어요');
    return false;
  }
}

function encodeWav(buffer){
  const ch = buffer.numberOfChannels, len = buffer.length, sr = buffer.sampleRate;
  const bytes = 44 + len * ch * 2;
  const ab = new ArrayBuffer(bytes);
  const dv = new DataView(ab);
  const ws = (o, s) => { for(let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); dv.setUint32(4, bytes - 8, true); ws(8, 'WAVE');
  ws(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, ch, true);
  dv.setUint32(24, sr, true); dv.setUint32(28, sr * ch * 2, true); dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true);
  ws(36, 'data'); dv.setUint32(40, len * ch * 2, true);
  const chans = [];
  for(let c = 0; c < ch; c++) chans.push(buffer.getChannelData(c));
  let off = 44;
  for(let i = 0; i < len; i++){
    for(let c = 0; c < ch; c++){
      let s = Math.max(-1, Math.min(1, chans[c][i]));
      dv.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
      off += 2;
    }
  }
  return new Blob([ab], { type:'audio/wav' });
}

async function renderWavBlob(bars = 4){
  const sr = 44100;
  const base = (60 / state.bpm) / 4;
  const sa = swingAmount();
  const totalSteps = STEPS * bars;
  let dur = 0.08;
  for(let i = 0; i < totalSteps; i++) dur += base * (i % 2 ? (1 - sa) : (1 + sa));
  dur += 2.6;
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const off = new OAC(2, Math.ceil(sr * dur), sr);
  const g = buildGraph(off, state);
  let t = 0.06;
  for(let i = 0; i < totalSteps; i++){
    triggerStep(g, t, i % STEPS, base);
    t += base * (i % 2 ? (1 - sa) : (1 + sa));
  }
  const buf = await off.startRendering();
  return { blob: encodeWav(buf), duration: buf.duration, bars };
}

function downloadBlob(blob, name){
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 5000);
}
let wavBusy = false;
async function exportWav(){
  if(wavBusy) return;
  wavBusy = true;
  const btn = $('#wavBtn'), info = $('#wavInfo');
  const old = btn.textContent;
  btn.disabled = true;
  btn.textContent = '⏳ 렌더링 중…';
  info.textContent = '오프라인 오디오로 4마디를 렌더링하고 있어요…';
  await new Promise(r => setTimeout(r, 40));
  try{
    const { blob, duration, bars } = await renderWavBlob(4);
    const name = `pixel-synth-${state.bpm}bpm-${bars}bar.wav`;
    downloadBlob(blob, name);
    const kb = Math.max(1, Math.round(blob.size / 1024));
    window.PS.lastWav = { name, size: blob.size, duration };
    info.textContent = `✅ ${name} (${kb} KB · ${duration.toFixed(1)}초) — 다운로드 폴더를 확인하세요`;
    toast('WAV 파일을 만들었어요 · ' + kb + 'KB');
  }catch(e){
    info.textContent = '렌더링에 실패했어요. 잠시 뒤 다시 시도해 주세요.';
    toast('WAV 렌더 실패');
  }finally{
    btn.disabled = false;
    btn.textContent = old;
    wavBusy = false;
  }
}

/* ---------------- 12. 전체 페인트 / 오디오 반영 ---------------- */
function paintAll(){
  paintLanes();
  renderNoteStrips();
  paintPresets();
  paintKnobs();
  paintMutes();
  updateVizInfo();
  renderSlots();
}
function applyAllAudio(){
  if(!G) return;
  applyMaster();
  G.delay.delayTime.setTargetAtTime(clamp((60 / state.bpm) * 0.75, 0.08, 1.4), ac.currentTime, 0.05);
  applyKnob('filter'); applyKnob('delay'); applyKnob('reverb');
}

/* ---------------- 13. 이벤트 바인딩 ---------------- */
function bind(){
  $('#playBtn').addEventListener('click', togglePlay);
  $('#playMini').addEventListener('click', togglePlay);

  $('#bpmSlider').addEventListener('input', e => setBpm(e.target.value));
  $('#bpmMinus').addEventListener('click', () => setBpm(state.bpm - 2));
  $('#bpmPlus').addEventListener('click', () => setBpm(state.bpm + 2));
  $('#swingSlider').addEventListener('input', e => setSwing(e.target.value));
  $('#volSlider').addEventListener('input', e => setMaster(e.target.value / 100));

  $('#tapBtn').addEventListener('click', () => {
    const now = performance.now();
    tapTimes = tapTimes.filter(t => now - t < 2600);
    tapTimes.push(now);
    if(tapTimes.length >= 2){
      const gaps = [];
      for(let i = 1; i < tapTimes.length; i++) gaps.push(tapTimes[i] - tapTimes[i - 1]);
      const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      const bpm = clamp(Math.round(60000 / avg), 60, 180);
      setBpm(bpm);
      toast('TAP · ' + bpm + ' BPM');
    }else{
      toast('한 번 더 두드려 주세요');
    }
  });

  $$('[data-preset]').forEach(b => b.addEventListener('click', () => applyPreset(b.dataset.preset)));
  $('#randomBtn').addEventListener('click', randomPattern);
  $('#clearBtn').addEventListener('click', clearPattern);

  $('#rootSel').addEventListener('change', e => {
    state.root = Number(e.target.value);
    syncControls(); paintLanes(); renderNoteStrips(); autosave();
  });
  $('#scaleSel').addEventListener('change', e => {
    state.scale = e.target.value;
    syncControls(); paintLanes(); renderNoteStrips(); autosave();
  });

  $('#octDown').addEventListener('click', () => { octave = clamp(octave - 1, 1, 6); buildKeys(); releaseAllKeys(); });
  $('#octUp').addEventListener('click', () => { octave = clamp(octave + 1, 1, 6); buildKeys(); releaseAllKeys(); });

  $$('[data-timbre]').forEach(b => b.addEventListener('click', () => {
    state.timbre = b.dataset.timbre;
    $$('[data-timbre]').forEach(x => x.classList.toggle('active', x.dataset.timbre === state.timbre));
    $('#timbreName').textContent = TIMBRES[state.timbre].label;
    ensureAudio();
    synthVoice(G, ac.currentTime + 0.01, 72, state.timbre, 0.9, 0.22);
    autosave();
  }));

  $$('[data-viz]').forEach(b => b.addEventListener('click', () => {
    vizMode = b.dataset.viz;
    $$('[data-viz]').forEach(x => x.classList.toggle('active', x.dataset.viz === vizMode));
    $('#vizTag').textContent = vizMode === 'wave' ? '◉ OSCILLOSCOPE' : '▤ SPECTRUM';
  }));

  $$('.tabbar button').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));
  $('#helpBtn').addEventListener('click', () => $('#helpModal').classList.add('open'));
  $('#helpClose').addEventListener('click', () => $('#helpModal').classList.remove('open'));
  $('#helpModal').addEventListener('click', e => { if(e.target.id === 'helpModal') e.currentTarget.classList.remove('open'); });

  $('#wavBtn').addEventListener('click', exportWav);
  $('#jsonCopy').addEventListener('click', copyJson);
  $('#jsonDownload').addEventListener('click', () => {
    const blob = new Blob([patternJson()], { type:'application/json' });
    downloadBlob(blob, 'pixel-synth-pattern.json');
    toast('JSON 파일 저장');
  });
  $('#jsonLoad').addEventListener('click', () => applyJsonText($('#jsonBox').value));
  $('#jsonFile').addEventListener('change', e => {
    const f = e.target.files && e.target.files[0];
    if(!f) return;
    const reader = new FileReader();
    reader.onload = () => { $('#jsonBox').value = String(reader.result || ''); applyJsonText(String(reader.result || '')); };
    reader.readAsText(f);
    e.target.value = '';
  });

  document.addEventListener('keydown', e => {
    const tag = (e.target.tagName || '').toLowerCase();
    if(tag === 'textarea' || tag === 'input' || tag === 'select') return;
    if(e.code === 'Space'){ e.preventDefault(); togglePlay(); return; }
    if(e.key === '1'){ applyPreset('lofi'); return; }
    if(e.key === '2'){ applyPreset('chip'); return; }
    if(e.key === '3'){ applyPreset('trap'); return; }
    if(e.key === '4'){ applyPreset('house'); return; }
    if(e.key === 'r' || e.key === 'R'){ randomPattern(); return; }
    const map = { a:0, w:1, s:2, e:3, d:4, f:5, t:6, g:7, y:8, h:9, u:10, j:11, k:12 };
    const k = e.key.toLowerCase();
    if(k in map && !e.repeat){
      ensureAudio();
      const midi = 12 * (octave + 1) + map[k];
      const v = synthVoice(G, ac.currentTime + 0.005, midi, state.timbre, 0.9, null);
      heldVoices.push(v);
    }
  });
  document.addEventListener('keyup', e => {
    const map = { a:0, w:1, s:2, e:3, d:4, f:5, t:6, g:7, y:8, h:9, u:10, j:11, k:12 };
    const k = e.key.toLowerCase();
    if(k in map){ const v = heldVoices.shift(); if(v) releaseVoice(v); }
  });

  window.addEventListener('resize', resizeViz);
  window.addEventListener('orientationchange', () => setTimeout(resizeViz, 250));
  document.addEventListener('visibilitychange', () => {
    if(document.visibilityState === 'visible'){
      updateLed();
      resizeViz();
    }
  });
  window.addEventListener('pagehide', () => { try{ localStorage.setItem(LS_AUTO, JSON.stringify({ app:'pixel-synth', v:1, at:Date.now(), state })); }catch(e){} });
}
function releaseAllKeys(){
  pressed.forEach((cur, id) => stopKey(id));
  heldVoices.forEach(v => releaseVoice(v));
  heldVoices = [];
}

/* ---------------- 14. 로고 (도트 스프라이트) ---------------- */
function drawLogo(){
  const cv = $('#logo');
  const ctx = cv.getContext('2d');
  const px = cv.width / 16;
  ctx.clearRect(0, 0, cv.width, cv.height);
  const R = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x * px, y * px, w * px, h * px); };
  const mint = '#7cffb2', pink = '#ff5ea8', yellow = '#ffd166';
  R(4, 2, 6, 1, mint);              /* beam */
  R(3, 3, 1, 6, mint);              /* stem 1 */
  R(9, 5, 1, 6, mint);              /* stem 2 */
  R(2, 8, 3, 2, mint); R(2, 10, 1, 1, mint);   /* head 1 */
  R(8, 10, 3, 2, mint); R(8, 12, 1, 1, mint);  /* head 2 */
  R(4, 2, 2, 1, mint); R(5, 3, 1, 1, mint);    /* flag */
  R(10, 4, 2, 1, mint);
  R(0, 13, 2, 1, pink); R(0, 14, 1, 1, pink); R(1, 14, 1, 1, pink);
  R(13, 1, 2, 2, yellow);
}

/* ---------------- 15. 초기화 ---------------- */
function init(){
  /* 선택지 채우기 */
  $('#rootSel').innerHTML = NOTE_NAMES.map((n, i) => `<option value="${i}">${n}</option>`).join('');
  $('#scaleSel').innerHTML = Object.entries(SCALES).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');

  /* 상태 복원 */
  const saved = loadAuto();
  if(saved){
    state = saved;
    currentPreset = state.preset || '';
  }else{
    const p = PRESETS.lofi;
    state.bpm = p.bpm; state.swing = p.swing; state.root = p.root; state.scale = p.scale;
    state.timbre = p.timbre; state.oct = { ...p.oct }; state.paint = { ...p.paint };
    for(const id of ['kick','snare','hat','clap']) state.tracks[id] = p[id].slice();
    for(const id of ['bass','lead']) state.tracks[id] = p[id].slice();
    state.preset = 'lofi';
    currentPreset = 'lofi';
  }

  buildLanes();
  buildPads();
  buildKeys();
  drawLogo();
  bind();
  bindKnobs();
  bindKeys();
  syncControls();
  paintAll();
  resizeViz();
  requestAnimationFrame(loop);

  /* 디버그/검증용 공개 API */
  window.PS = {
    version: '1.0',
    get state(){ return state; },
    get playing(){ return live.playing; },
    get step(){ return live.uiStep; },
    get audio(){ return ac ? { state: ac.state, sampleRate: ac.sampleRate, currentTime: ac.currentTime } : null; },
    get preset(){ return currentPreset; },
    peak(){
      if(!analyser || !timeData) return 0;
      analyser.getByteTimeDomainData(timeData);
      let m = 0;
      for(let i = 0; i < timeData.length; i++) m = Math.max(m, Math.abs(timeData[i] - 128));
      return m / 128;
    },
    rms(){
      if(!analyser || !timeData) return 0;
      analyser.getByteTimeDomainData(timeData);
      let s = 0;
      for(let i = 0; i < timeData.length; i++){ const v = (timeData[i] - 128) / 128; s += v * v; }
      return Math.sqrt(s / timeData.length);
    },
    renderWav: (bars = 4) => renderWavBlob(bars).then(r => ({ size: r.blob.size, duration: r.duration, bars: r.bars })),
    loadPreset: (n) => applyPreset(n),
    lastWav: null
  };

  /* 첫 방문 안내 */
  try{
    if(!localStorage.getItem(LS_SEEN)){
      localStorage.setItem(LS_SEEN, '1');
      setTimeout(() => toast('▶ 를 눌러 로파이 비트를 들어 보세요!'), 900);
    }
  }catch(e){}
  updateVizInfo();
  renderSlots();
}

if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
