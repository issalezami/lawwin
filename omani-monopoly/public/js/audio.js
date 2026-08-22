// موسيقى ومؤثرات مُولَّدة بالكامل داخل المتصفح (Web Audio) — لا ملفات صوتية ولا حقوق.
// العود بتوليف Karplus–Strong، والناي بمذبذب جيبي مع نَفَس، والإيقاع نمط رزحة ٦/٨.

import { storage } from './util.js';

let ctx = null;
let master, musicGain, sfxGain;
let musicOn = storage.get('mo.music', false);
let sfxOn = storage.get('mo.sfx', true);
let scheduler = null;
let nextNoteTime = 0;
let step = 0;
let mood = 'menu';
let notesPlayed = 0;       // عدّاد للتشخيص فقط

/* ═══ السلّم: مقام رست (بأرباع الصوت) ومقام حجاز ═══ */
const cents = c => Math.pow(2, c / 1200);
// درجات المقام بالسنت من الأساس
const RAST = [0, 200, 350, 500, 700, 900, 1050, 1200];      // الثالثة والسابعة نصف خفض
const HIJAZ = [0, 100, 400, 500, 700, 800, 1100, 1200];
const BASE = 146.83;                                          // ré (D3)

const degree = (scale, i) => {
  const oct = Math.floor(i / 7);
  const n = ((i % 7) + 7) % 7;
  return BASE * cents(scale[n]) * Math.pow(2, oct);
};

/* ═══ التهيئة ═══ */

export function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.85;
  master.connect(ctx.destination);

  musicGain = ctx.createGain();
  musicGain.gain.value = musicOn ? 0.34 : 0;
  const reverb = ctx.createConvolver();
  reverb.buffer = makeImpulse(1.6, 2.4);
  const wet = ctx.createGain(); wet.gain.value = 0.28;
  musicGain.connect(master);
  musicGain.connect(reverb); reverb.connect(wet); wet.connect(master);

  sfxGain = ctx.createGain();
  sfxGain.gain.value = sfxOn ? 0.55 : 0;
  sfxGain.connect(master);
  return ctx;
}

function makeImpulse(seconds, decay) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}

/* ═══ الآلات ═══ */

const ksCache = new Map();
/** عود: موجة Karplus–Strong محسوبة مسبقًا لكل تردد */
function ksBuffer(freq) {
  const key = Math.round(freq);
  if (ksCache.has(key)) return ksCache.get(key);
  const sr = ctx.sampleRate;
  const n = Math.max(2, Math.round(sr / freq));
  const len = Math.floor(sr * 1.5);
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);
  const ring = new Float32Array(n);
  for (let i = 0; i < n; i++) ring[i] = Math.random() * 2 - 1;
  let idx = 0, prev = 0;
  for (let i = 0; i < len; i++) {
    const cur = ring[idx];
    const filtered = (cur + prev) * 0.5 * 0.9965;   // ترشيح وتخميد
    ring[idx] = filtered;
    prev = cur;
    out[i] = cur * Math.exp(-i / (sr * 0.9));
    idx = (idx + 1) % n;
  }
  ksCache.set(key, buf);
  return buf;
}

function oud(freq, at, gain = 0.5, dur = 1.1) {
  notesPlayed++;
  const src = ctx.createBufferSource();
  src.buffer = ksBuffer(freq);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 2600;
  src.connect(tone); tone.connect(g); g.connect(musicGain);
  src.start(at); src.stop(at + dur + 0.05);
}

function ney(freq, at, gain = 0.22, dur = 0.9) {
  notesPlayed++;
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq * 0.995, at);
  osc.frequency.linearRampToValueAtTime(freq, at + 0.09);

  const vib = ctx.createOscillator();
  vib.frequency.value = 5.2;
  const vibG = ctx.createGain();
  vibG.gain.value = freq * 0.012;
  vib.connect(vibG); vibG.connect(osc.frequency);

  // نَفَس: ضوضاء مرشّحة تتبع النغمة
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer(dur + 0.2);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass'; bp.frequency.value = freq * 2; bp.Q.value = 1.6;
  const nG = ctx.createGain(); nG.gain.value = gain * 0.14;

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.11);
  g.gain.setValueAtTime(gain, at + dur * 0.7);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);

  osc.connect(g); noise.connect(bp); bp.connect(nG); nG.connect(g); g.connect(musicGain);
  osc.start(at); osc.stop(at + dur + 0.05);
  vib.start(at); vib.stop(at + dur + 0.05);
  noise.start(at); noise.stop(at + dur + 0.05);
}

let noiseBuf = null;
function noiseBuffer(seconds = 1) {
  const len = Math.floor(ctx.sampleRate * seconds);
  if (noiseBuf && noiseBuf.length >= len) {
    return noiseBuf;
  }
  const buf = ctx.createBuffer(1, Math.max(len, ctx.sampleRate), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  noiseBuf = buf;
  return buf;
}

/** طبل الرزحة: ضربة عميقة (دُم) */
function dum(at, gain = 0.5, out) {
  notesPlayed++;
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(165, at);
  osc.frequency.exponentialRampToValueAtTime(48, at + 0.16);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + 0.26);
  osc.connect(g); g.connect(out || musicGain);
  osc.start(at); osc.stop(at + 0.3);
}

/** كفّ خفيف (تَك) */
function tak(at, gain = 0.3, out) {
  notesPlayed++;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(0.2);
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass'; hp.frequency.value = 1800;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + 0.09);
  src.connect(hp); hp.connect(g); g.connect(out || musicGain);
  src.start(at); src.stop(at + 0.12);
}

/** تصفيق جماعي */
function clap(at, gain = 0.26) {
  for (let k = 0; k < 3; k++) {
    const t = at + k * 0.012;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(0.2);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 1500 + k * 260; bp.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain / (k + 1), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    src.connect(bp); bp.connect(g); g.connect(musicGain);
    src.start(t); src.stop(t + 0.16);
  }
}

/* ═══ الموسيقى: حلقة رزحة ٦/٨ ═══ */

// نمط الإيقاع على ١٢ خطوة (٦/٨ مضاعفة): د = دُم، ت = تَك، ص = تصفيق
const PATTERN = ['d', '.', 't', 'd', '.', 't', 'd', 't', '.', 'd', 't', 'c'];
const STEP_SEC = 0.1666;      // ≈ ١٢٠ نبضة

const MELODY_MENU = [0, 2, 3, 4, 3, 2, 0, -1, 0, 2, 4, 5, 4, 2, 1, 0];
const MELODY_PLAY = [0, 3, 2, 4, 3, 5, 4, 2];

let melodyPos = 0;

function scheduleStep(time) {
  const scale = mood === 'menu' ? RAST : HIJAZ;
  const beat = step % 12;
  const bar = Math.floor(step / 12);

  const hit = PATTERN[beat];
  const busy = mood === 'menu' ? 1 : 0.62;
  if (hit === 'd') dum(time, 0.42 * busy);
  else if (hit === 't') tak(time, 0.2 * busy);
  else if (hit === 'c' && mood === 'menu') clap(time, 0.18);

  // العود يعزف على الأوقات القوية
  if (beat % 3 === 0) {
    const seq = mood === 'menu' ? MELODY_MENU : MELODY_PLAY;
    const note = seq[melodyPos % seq.length];
    melodyPos++;
    oud(degree(scale, note), time, mood === 'menu' ? 0.4 : 0.24, 1.2);
    if (beat === 0 && bar % 2 === 0) oud(degree(scale, note - 7) / 2, time, 0.22, 1.6);
  }
  // الناي يجيب في نهاية كل دورتين
  if (beat === 9 && bar % 4 === 3) {
    const seq = mood === 'menu' ? MELODY_MENU : MELODY_PLAY;
    ney(degree(scale, seq[(melodyPos + 2) % seq.length] + 7), time, mood === 'menu' ? 0.2 : 0.12, 1.2);
  }
  step++;
}

function tick() {
  if (!ctx) return;
  while (nextNoteTime < ctx.currentTime + 0.35) {
    scheduleStep(nextNoteTime);
    nextNoteTime += STEP_SEC;
  }
}

export function startMusic(which = 'menu') {
  if (!ensureAudio()) return;
  mood = which;
  if (scheduler) return;
  nextNoteTime = ctx.currentTime + 0.08;
  step = 0;
  scheduler = setInterval(tick, 90);
}

export function setMood(which) {
  mood = which;
}

export function stopMusic() {
  if (scheduler) { clearInterval(scheduler); scheduler = null; }
}

/* ═══ المؤثرات ═══ */

const sfx = {
  dice() {
    const at = ctx.currentTime;
    for (let k = 0; k < 7; k++) tak(at + k * 0.045 + Math.random() * 0.012, 0.16, sfxGain);
    dum(at + 0.34, 0.3, sfxGain);
  },
  step() { tak(ctx.currentTime, 0.1, sfxGain); },
  buy() {
    const at = ctx.currentTime;
    [0, 2, 4].forEach((d, k) => pling(degree(RAST, d) * 2, at + k * 0.08, 0.24));
  },
  coin() {
    const at = ctx.currentTime;
    pling(1180, at, 0.18, 0.22);
    pling(1560, at + 0.06, 0.14, 0.2);
  },
  rent() {
    const at = ctx.currentTime;
    pling(520, at, 0.2, 0.3);
    pling(392, at + 0.1, 0.18, 0.34);
  },
  build() {
    const at = ctx.currentTime;
    dum(at, 0.34, sfxGain);
    tak(at + 0.1, 0.22, sfxGain);
  },
  jail() {
    const at = ctx.currentTime;
    dum(at, 0.5, sfxGain);
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(320, at);
    osc.frequency.exponentialRampToValueAtTime(70, at + 0.7);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.14, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.75);
    osc.connect(g); g.connect(sfxGain);
    osc.start(at); osc.stop(at + 0.8);
  },
  card() {
    const at = ctx.currentTime;
    tak(at, 0.24, sfxGain);
    pling(880, at + 0.05, 0.16, 0.18);
  },
  bankrupt() {
    const at = ctx.currentTime;
    [4, 2, 0, -2].forEach((d, k) => {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = degree(HIJAZ, d);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at + k * 0.18);
      g.gain.exponentialRampToValueAtTime(0.2, at + k * 0.18 + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, at + k * 0.18 + 0.5);
      o.connect(g); g.connect(sfxGain);
      o.start(at + k * 0.18); o.stop(at + k * 0.18 + 0.55);
    });
  },
  win() {
    const at = ctx.currentTime;
    [0, 2, 4, 5, 7].forEach((d, k) => {
      oudTo(degree(RAST, d), at + k * 0.14, sfxGain);
    });
    for (let k = 0; k < 6; k++) dum(at + 0.1 + k * 0.16, 0.34, sfxGain);
    clap(at + 0.5, 0.3); clap(at + 0.9, 0.3);
  },
  error() { pling(220, ctx.currentTime, 0.16, 0.3); },
  click() { tak(ctx.currentTime, 0.13, sfxGain); },
};

function pling(freq, at, dur = 0.2, gain = 0.25) {
  notesPlayed++;
  const o = ctx.createOscillator();
  o.type = 'triangle';
  o.frequency.setValueAtTime(freq, at);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g); g.connect(sfxGain);
  o.start(at); o.stop(at + dur + 0.02);
}

function oudTo(freq, at, out) {
  const src = ctx.createBufferSource();
  src.buffer = ksBuffer(freq);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.5, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + 1);
  src.connect(g); g.connect(out);
  src.start(at); src.stop(at + 1.05);
}

export function play(name) {
  if (!sfxOn) return;
  if (!ensureAudio()) return;
  try { sfx[name]?.(); } catch { /* تجاهل أخطاء الصوت */ }
}

/* ═══ التحكم ═══ */

export function toggleMusic(on) {
  musicOn = on ?? !musicOn;
  storage.set('mo.music', musicOn);
  if (musicOn) {
    ensureAudio();
    startMusic(mood);
    musicGain?.gain.setTargetAtTime(0.34, ctx.currentTime, 0.3);
  } else if (musicGain) {
    musicGain.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
  }
  return musicOn;
}

export function toggleSfx(on) {
  sfxOn = on ?? !sfxOn;
  storage.set('mo.sfx', sfxOn);
  if (sfxGain) sfxGain.gain.value = sfxOn ? 0.55 : 0;
  return sfxOn;
}

/** حالة محرّك الصوت — للتشخيص والاختبار الآلي */
export const stats = () => ({
  ready: !!ctx, state: ctx?.state || 'none', steps: step, notes: notesPlayed,
  music: musicOn, sfx: sfxOn, mood,
});

export const isMusicOn = () => musicOn;
export const isSfxOn = () => sfxOn;
