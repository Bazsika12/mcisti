import { MEDIA_FILES } from "./drive-audio-manifest.js";
import { fetchBundled } from "./drive-media-db.js";


const MUTE_KEY = "mcisti-drive-muted-v1";
const OPT_KEY = "mcisti-drive-clipopts-v1";
export const MAX_CLIP_BYTES = 15 * 1024 * 1024;

export const CLIP_META = {
  crash_hard: { label: "Kemény ütközés", caption: "Neee! Az új lökhárító!" },
  scrape_wall: { label: "Korlát súrolása", caption: "Csikorog a korlát, csikorog!" },
  pothole_hit: { label: "Kátyú", caption: "Ez kráter volt, nem is út!" },
  swerve_panic: { label: "Pánikos kormányzás", caption: "Kormány, kormány, ne ide-oda!" },
  near_miss: { label: "Hajszál híján", caption: "Hajszál híján! Jaj, a szívem!" },
  crawl_slow: { label: "Csigatempó", caption: "Egy csiga is gyorsabb lenne!" },
  overspeed: { label: "Gyorshajtás", caption: "Lassabban, ez nem versenypálya!" },
  horn_spam: { label: "Dudálás", caption: "Elég a dudából, süket leszek!" },
  serious: { label: "Komoly mód", caption: "Most komoly vagyok. Napszemüveg fel." },
  radio_intro: { label: "Rádió bemondó", caption: "Itt az MC Isti Rádió, jön a sláger!" },
  clean_streak: { label: "Tiszta vezetés", caption: "Tiszta vezetés! Ez a stílus." },
  gameover: { label: "Játék vége", caption: "Vége, kiszállok. Hívjatok taxit!" },
  tailgater_rage: {
    label: "Ráhajtó autó (villog, dudál)",
    caption: "Ülj már ki a csomagtartómból!",
    captions: [
      "Ülj már ki a csomagtartómból!",
      "Mögöttem vagy, vagy bennem laksz?!",
      "Villogsz, mint egy diszkógömb, de itt nincs buli!",
      "Dudálj csak, attól még nem nő szárnyam!",
      "Tarts távolságot, nem vagyunk karácsonyi égősor!"
    ],
    hint: "Akkor szól, ha egy autó mögötted villog és dudál."
  },
  tailgater_relief: {
    label: "Megkönnyebbülés (opcionális)",
    caption: "Na végre, elment. Szabad a levegő!",
    captions: [
      "Na végre, elment. Szabad a levegő!",
      "Fú, de jó! Megpihenhet az idegrendszerem.",
      "Ez az, szabad az út! Mehet a zene."
    ],
    hint: "Rövid sóhaj a ráhajtó autó után, ha sávot váltasz."
  }
};
export const CLIP_KEYS = Object.keys(CLIP_META);

let ctx = null;
let master = null;
let limiter = null;
let musicIn = null;
let eqLow = null;
let eqMid = null;
let eqHigh = null;
let musicGain = null;
let musicAnalyser = null;
let voiceGain = null;
let voiceAnalyser = null;
let sfxGain = null;
let noiseBuf = null;

let muted = false;
let musicVol = 0.7;
let fmEq = false;
let duckCount = 0;
let honkDucked = false;
let honkHold = false;
let honkTimer = null;

let musicEl = null;
let musicSrc = null;
let musicUrl = null;
const musicHandlers = { onEnded: null, onError: null, onPlaying: null };

let synthTimer = null;
let synthStep = 0;
let synthNext = 0;

const buffers = {};
const bags = {};
const lastPick = {};
const lastCaption = {};
for (const k of CLIP_KEYS) buffers[k] = [];

let voice = null;
let voiceToken = 0;
let voiceListener = null;
let optStore = {};

let engOsc = null;
let engGain = null;

try {
  muted = localStorage.getItem(MUTE_KEY) === "1";
} catch (e) {
  muted = false;
}

try {
  const raw = localStorage.getItem(OPT_KEY);
  const parsed = raw ? JSON.parse(raw) : {};
  if (parsed && typeof parsed === "object") optStore = parsed;
} catch (e) {
  optStore = {};
}

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function ensureCtx() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    ctx = new AC();

    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.12;

    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    limiter.connect(master);
    master.connect(ctx.destination);

    musicIn = ctx.createGain();
    eqLow = ctx.createBiquadFilter();
    eqLow.type = "lowshelf";
    eqLow.frequency.value = 140;
    eqMid = ctx.createBiquadFilter();
    eqMid.type = "peaking";
    eqMid.frequency.value = 2000;
    eqMid.Q.value = 0.9;
    eqHigh = ctx.createBiquadFilter();
    eqHigh.type = "lowpass";
    eqHigh.frequency.value = 20000;
    musicGain = ctx.createGain();
    musicGain.gain.value = musicVol;
    musicAnalyser = ctx.createAnalyser();
    musicAnalyser.fftSize = 256;
    musicAnalyser.smoothingTimeConstant = 0.75;
    musicIn.connect(eqLow);
    eqLow.connect(eqMid);
    eqMid.connect(eqHigh);
    eqHigh.connect(musicGain);
    musicGain.connect(musicAnalyser);
    musicAnalyser.connect(limiter);

    voiceGain = ctx.createGain();
    voiceGain.gain.value = 1;
    voiceAnalyser = ctx.createAnalyser();
    voiceAnalyser.fftSize = 512;
    voiceGain.connect(voiceAnalyser);
    voiceAnalyser.connect(limiter);

    sfxGain = ctx.createGain();
    sfxGain.gain.value = 0.8;
    sfxGain.connect(limiter);

    applyEq();
  } catch (e) {
    ctx = null;
    master = null;
  }
  return ctx;
}

export function unlock() {
  const c = ensureCtx();
  if (c && c.state === "suspended") {
    c.resume().catch(() => {});
  }
}

export function isMuted() {
  return muted;
}

export function setMuted(value) {
  muted = !!value;
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch (e) {
  }
  if (master) master.gain.value = muted ? 0 : 0.9;
  if (musicEl) musicEl.muted = muted;
  if (muted) {
    if (voice) stopVoice();
    cancelSpeech();
  }
}

function applyEq() {
  if (!eqLow) return;
  if (fmEq) {
    eqLow.gain.value = 5;
    eqMid.gain.value = 3.5;
    eqHigh.frequency.value = 11000;
  } else {
    eqLow.gain.value = 0;
    eqMid.gain.value = 0;
    eqHigh.frequency.value = 20000;
  }
}

export function setFmEq(on) {
  fmEq = !!on;
  applyEq();
}

export function isFmEq() {
  return fmEq;
}

function musicTarget() {
  return musicVol * (duckCount > 0 || honkDucked ? 0.2 : 1);
}

function applyMusicLevel(rampSec) {
  const target = musicTarget();
  if (musicGain && ctx) {
    const now = ctx.currentTime;
    const g = musicGain.gain;
    try {
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      if (rampSec > 0) g.linearRampToValueAtTime(target, now + rampSec);
      else g.setValueAtTime(target, now);
    } catch (e) {
      g.value = target;
    }
  }
  if (musicEl && !musicSrc) musicEl.volume = clamp(target, 0, 1);
}

export function setMusicVolume(v) {
  musicVol = clamp(Number(v) || 0, 0, 1);
  applyMusicLevel(0.05);
}

export function getMusicVolume() {
  return musicVol;
}

function duck(on) {
  if (on) {
    duckCount += 1;
    applyMusicLevel(0.08);
  } else {
    duckCount = Math.max(0, duckCount - 1);
    applyMusicLevel(0.35);
  }
}


function ensureMusicEl() {
  if (musicEl) return musicEl;
  const c = ensureCtx();
  musicEl = new Audio();
  musicEl.preload = "auto";
  musicEl.muted = muted;
  if (c && musicIn) {
    try {
      musicSrc = c.createMediaElementSource(musicEl);
      musicSrc.connect(musicIn);
    } catch (e) {
      musicSrc = null;
    }
  }
  musicEl.addEventListener("ended", () => {
    if (musicHandlers.onEnded) musicHandlers.onEnded();
  });
  musicEl.addEventListener("error", () => {
    if (musicEl && musicEl.getAttribute("src") && musicHandlers.onError) musicHandlers.onError();
  });
  musicEl.addEventListener("playing", () => {
    if (musicHandlers.onPlaying) musicHandlers.onPlaying();
  });
  return musicEl;
}

export function setMusicHandlers(h) {
  musicHandlers.onEnded = (h && h.onEnded) || null;
  musicHandlers.onError = (h && h.onError) || null;
  musicHandlers.onPlaying = (h && h.onPlaying) || null;
}

export function playMusicBlob(blob) {
  const el = ensureMusicEl();
  const old = musicUrl;
  musicUrl = URL.createObjectURL(blob);
  el.src = musicUrl;
  el.loop = false;
  if (old) URL.revokeObjectURL(old);
  unlock();
  applyMusicLevel(0);
  const p = el.play();
  if (p && p.catch) p.catch(() => {});
  return true;
}

export function pauseMusic() {
  if (musicEl) {
    try {
      musicEl.pause();
    } catch (e) {
    }
  }
}

export function resumeMusic() {
  if (musicEl && musicEl.getAttribute("src")) {
    unlock();
    const p = musicEl.play();
    if (p && p.catch) p.catch(() => {});
  }
}

export function stopMusic() {
  if (musicEl) {
    try {
      musicEl.pause();
      musicEl.removeAttribute("src");
      musicEl.load();
    } catch (e) {
    }
  }
  if (musicUrl) {
    URL.revokeObjectURL(musicUrl);
    musicUrl = null;
  }
}

export function isMusicPlaying() {
  return !!(musicEl && musicEl.getAttribute("src") && !musicEl.paused);
}


const SYNTH_BASS = [55, 0, 55, 55, 0, 65.4, 0, 49, 55, 0, 55, 0, 73.4, 0, 65.4, 49];
const SYNTH_LEAD = [0, 0, 440, 0, 0, 523.3, 0, 0, 0, 392, 0, 0, 494, 0, 440, 0];

function toneAt(t0, freq, dur, type, vol, slideTo, dest) {
  if (!ctx || !dest) return;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type || "square";
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(vol || 0.2, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g);
  g.connect(dest);
  osc.start(t0);
  osc.stop(t0 + dur + 0.03);
}

function getNoise() {
  if (noiseBuf || !ctx) return noiseBuf;
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

function noiseAt(t0, dur, vol, ftype, freq, dest) {
  if (!ctx || !dest) return;
  const buf = getNoise();
  if (!buf) return;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = ftype;
  f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f);
  f.connect(g);
  g.connect(dest);
  src.start(t0);
  src.stop(t0 + dur + 0.05);
}

function synthSchedule() {
  if (!ctx || !synthTimer) return;
  const now = ctx.currentTime;
  if (synthNext < now) synthNext = now + 0.05;
  while (synthNext < now + 0.3) {
    const i = synthStep % 16;
    const t = synthNext;
    if (i % 4 === 0) toneAt(t, 130, 0.16, "sine", 0.5, 40, musicIn);
    if (SYNTH_BASS[i]) toneAt(t, SYNTH_BASS[i] * 2, 0.14, "sawtooth", 0.16, null, musicIn);
    if (i % 2 === 1) noiseAt(t, 0.04, 0.08, "highpass", 7000, musicIn);
    if (SYNTH_LEAD[i]) toneAt(t, SYNTH_LEAD[i], 0.12, "square", 0.05, null, musicIn);
    synthStep += 1;
    synthNext += 0.15;
  }
}

export function startSynthLoop() {
  stopSynthLoop();
  const c = ensureCtx();
  if (!c) return false;
  unlock();
  applyMusicLevel(0);
  synthStep = 0;
  synthNext = c.currentTime + 0.05;
  synthTimer = setInterval(synthSchedule, 60);
  synthSchedule();
  return true;
}

export function stopSynthLoop() {
  if (synthTimer) {
    clearInterval(synthTimer);
    synthTimer = null;
  }
}

export function isSynthLoop() {
  return !!synthTimer;
}

export function playStatic(ms) {
  const c = ensureCtx();
  if (!c || muted) return;
  unlock();
  const t0 = c.currentTime;
  const dur = Math.max(0.1, ms / 1000);
  noiseAt(t0, dur, 0.35, "bandpass", 1800, musicIn);
  toneAt(t0 + dur * 0.4, 1500, dur * 0.3, "sine", 0.04, 700, musicIn);
}


const BAND_EDGES = [0, 1, 2, 4, 7, 12, 20, 36, 64];
let freqData = null;
let timeData = null;

export function musicLevels(n) {
  const count = n || 8;
  const out = new Array(count).fill(0);
  if (!musicAnalyser) return out;
  if (!freqData || freqData.length !== musicAnalyser.frequencyBinCount) {
    freqData = new Uint8Array(musicAnalyser.frequencyBinCount);
  }
  musicAnalyser.getByteFrequencyData(freqData);
  for (let b = 0; b < count && b < BAND_EDGES.length - 1; b++) {
    let sum = 0;
    let cnt = 0;
    for (let i = BAND_EDGES[b]; i < BAND_EDGES[b + 1]; i++) {
      sum += freqData[i] || 0;
      cnt += 1;
    }
    out[b] = cnt ? sum / cnt / 255 : 0;
  }
  return out;
}

export function voiceLevel() {
  let level = 0;
  if (voiceAnalyser) {
    if (!timeData || timeData.length !== voiceAnalyser.fftSize) {
      timeData = new Float32Array(voiceAnalyser.fftSize);
    }
    voiceAnalyser.getFloatTimeDomainData(timeData);
    let sum = 0;
    for (let i = 0; i < timeData.length; i++) sum += timeData[i] * timeData[i];
    level = clamp(Math.sqrt(sum / timeData.length) * 5, 0, 1);
  }
  if (voice && voice.tts) {
    const t = performance.now() / 1000;
    level = Math.max(level, 0.35 + 0.35 * Math.abs(Math.sin(t * 17)) * Math.abs(Math.sin(t * 5.3)));
  }
  return level;
}

export function isVoiceBusy() {
  return !!voice;
}


function pickCaption(key) {
  const meta = CLIP_META[key];
  const list = meta.captions;
  if (!list || list.length === 0) return meta.caption;
  let i = Math.floor(Math.random() * list.length);
  if (list.length > 1 && i === lastCaption[key]) {
    i = (i + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;
  }
  lastCaption[key] = i;
  return list[i];
}

export function getClipOpts(key) {
  const saved = optStore[key] || {};
  return {
    caption: saved.caption !== undefined ? !!saved.caption : true,
    duck: saved.duck !== undefined ? !!saved.duck : true,
    echo: saved.echo !== undefined ? !!saved.echo : key === "serious",
    tts: saved.tts !== undefined ? !!saved.tts : true
  };
}

export function setClipOpt(key, field, value) {
  if (!CLIP_META[key]) return;
  const cur = getClipOpts(key);
  cur[field] = !!value;
  optStore[key] = cur;
  try {
    localStorage.setItem(OPT_KEY, JSON.stringify(optStore));
  } catch (e) {
  }
}

function decodeBlob(blob) {
  const c = ensureCtx();
  if (!c) return Promise.reject(new Error("A Web Audio nem elérhető."));
  return blob.arrayBuffer().then(
    (ab) =>
      new Promise((resolve, reject) => {
        const p = c.decodeAudioData(ab, resolve, reject);
        if (p && p.then) p.then(resolve, reject);
      })
  );
}

export function clipInfo(key) {
  return (buffers[key] || []).map((b) => ({ id: b.id, name: b.name, bundled: b.bundled, seconds: b.buffer ? b.buffer.duration : 0 }));
}

export async function loadClips(db) {
  for (const k of CLIP_KEYS) {
    buffers[k] = [];
    delete bags[k];
  }
  let recs = [];
  try {
    recs = await db.getAll("clips");
  } catch (e) {
    recs = [];
  }
  for (const r of recs) {
    if (!buffers[r.key]) continue;
    try {
      const buffer = await decodeBlob(r.blob);
      buffers[r.key].push({ id: r.id, name: r.name, buffer, bundled: false });
    } catch (e) {
    }
  }
  const mf = (MEDIA_FILES && MEDIA_FILES.clips) || {};
  for (const k of Object.keys(mf)) {
    if (!buffers[k]) continue;
    for (const name of mf[k]) {
      const blob = await fetchBundled("./drive-custom-" + name);
      if (!blob) continue;
      try {
        const buffer = await decodeBlob(blob);
        buffers[k].push({ id: "b:" + name, name, buffer, bundled: true });
      } catch (e) {
      }
    }
  }
}

export async function addClip(db, key, file) {
  if (!CLIP_META[key]) return { ok: false, error: "Ismeretlen klipkulcs." };
  if (!file) return { ok: false, error: "Nincs kiválasztott fájl." };
  if (file.size > MAX_CLIP_BYTES) {
    return { ok: false, error: file.name + ": túl nagy (max 15 MB)." };
  }
  let buffer;
  try {
    buffer = await decodeBlob(file);
  } catch (e) {
    return { ok: false, error: file.name + ": nem dekódolható hangfájl." };
  }
  let id;
  try {
    id = await db.put("clips", { key, name: file.name, size: file.size, blob: file, added: Date.now() });
  } catch (e) {
    return { ok: false, error: file.name + ": a mentés nem sikerült." };
  }
  buffers[key].push({ id, name: file.name, buffer, bundled: false });
  delete bags[key];
  return { ok: true };
}

export async function removeClips(db, key) {
  if (!CLIP_META[key]) return;
  let recs = [];
  try {
    recs = await db.getAll("clips");
  } catch (e) {
    recs = [];
  }
  for (const r of recs) {
    if (r.key === key) {
      try {
        await db.remove("clips", r.id);
      } catch (e) {
      }
    }
  }
  buffers[key] = buffers[key].filter((b) => b.bundled);
  delete bags[key];
}

function pickClip(key) {
  const list = buffers[key];
  if (list.length === 1) return list[0];
  let bag = bags[key];
  if (!bag || bag.length === 0) {
    bag = list.map((_, i) => i);
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = bag[i];
      bag[i] = bag[j];
      bag[j] = tmp;
    }
    if (lastPick[key] !== undefined && bag[bag.length - 1] === lastPick[key] && bag.length > 1) {
      const tmp = bag[bag.length - 1];
      bag[bag.length - 1] = bag[0];
      bag[0] = tmp;
    }
    bags[key] = bag;
  }
  const idx = bag.pop();
  lastPick[key] = idx;
  return list[idx] || list[0];
}

export function setVoiceListener(fn) {
  voiceListener = fn || null;
}

function beginVoice(info) {
  voiceToken += 1;
  const token = voiceToken;
  voice = { token, key: info.key, tts: !!info.tts, ducked: false, stop: info.stop || null, cleanup: info.cleanup || null, timer: null };
  if (info.duck) {
    duck(true);
    voice.ducked = true;
  }
  voice.timer = setTimeout(() => endVoice(token), Math.max(300, info.duration * 1000 + 400));
  if (voiceListener) voiceListener({ key: info.key, caption: info.caption, duration: info.duration });
  return token;
}

function endVoice(token) {
  if (!voice || voice.token !== token) return;
  const v = voice;
  voice = null;
  clearTimeout(v.timer);
  if (honkHold && !honkTimer) {
    honkHold = false;
    honkDucked = false;
  }
  if (v.ducked) duck(false);
  else if (!honkDucked) applyMusicLevel(0.35);
  if (v.cleanup) {
    try {
      v.cleanup();
    } catch (e) {
    }
  }
  if (voiceListener) voiceListener(null);
}

export function stopVoice() {
  if (!voice) return;
  const v = voice;
  if (v.stop) {
    try {
      v.stop();
    } catch (e) {
    }
  }
  endVoice(v.token);
}

function cancelSpeech() {
  if ("speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch (e) {
    }
  }
}

function ttsUsable() {
  if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") return false;
  try {
    const voices = window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) return true;
    return voices.some((v) => v.lang && v.lang.toLowerCase().indexOf("hu") === 0);
  } catch (e) {
    return false;
  }
}

function playBuffer(key, item, opts, caption) {
  const c = ctx;
  const src = c.createBufferSource();
  src.buffer = item.buffer;
  const extra = [];
  let tail = 0;
  if (opts.echo) {
    const delay = c.createDelay(1);
    delay.delayTime.value = 0.19;
    const fb = c.createGain();
    fb.gain.value = 0.4;
    const wet = c.createGain();
    wet.gain.value = 0.5;
    src.connect(voiceGain);
    src.connect(delay);
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(wet);
    wet.connect(voiceGain);
    extra.push(delay, fb, wet);
    tail = 1400;
  } else {
    src.connect(voiceGain);
  }
  const dur = item.buffer.duration;
  const cleanup = () => {
    setTimeout(() => {
      for (const n of extra) {
        try {
          n.disconnect();
        } catch (e) {
        }
      }
    }, tail);
  };
  const token = beginVoice({
    key,
    caption,
    duration: dur,
    duck: opts.duck,
    stop: () => src.stop(),
    cleanup
  });
  src.onended = () => endVoice(token);
  src.start();
  return { key, caption, duration: dur, kind: "clip", clip: item.name };
}

function playTts(key, opts, caption, text) {
  cancelSpeech();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "hu-HU";
  u.rate = 1.05;
  u.pitch = 0.85;
  try {
    const voices = window.speechSynthesis.getVoices();
    const hu = voices.find((v) => v.lang && v.lang.toLowerCase().indexOf("hu") === 0);
    if (hu) u.voice = hu;
  } catch (e) {
  }
  const dur = text.length * 0.075 + 0.6;
  const token = beginVoice({
    key,
    caption,
    duration: dur,
    duck: opts.duck,
    tts: true,
    stop: cancelSpeech
  });
  u.onend = () => endVoice(token);
  u.onerror = () => endVoice(token);
  try {
    window.speechSynthesis.speak(u);
  } catch (e) {
    endVoice(token);
    return null;
  }
  return { key, caption, duration: dur, kind: "tts" };
}

const SYNTH_FX = {
  crash_hard: { n: [0.4, 0.4, "lowpass", 900], t: [[200, 0.4, "sawtooth", 0.35, 40, 0], [90, 0.35, "square", 0.3, 30, 0]] },
  scrape_wall: { n: [0.5, 0.25, "highpass", 3000], t: [[2400, 0.4, "sawtooth", 0.1, 1800, 0]] },
  pothole_hit: { t: [[120, 0.15, "square", 0.35, 60, 0], [90, 0.2, "square", 0.3, 50, 0.12]] },
  swerve_panic: { t: [[600, 0.12, "square", 0.2, 900, 0], [900, 0.12, "square", 0.2, 500, 0.12], [600, 0.12, "square", 0.2, 900, 0.24]] },
  near_miss: { t: [[1200, 0.45, "sawtooth", 0.15, 300, 0]] },
  crawl_slow: { t: [[300, 0.25, "triangle", 0.25, 200, 0], [250, 0.25, "triangle", 0.25, 150, 0.3], [200, 0.4, "triangle", 0.25, 100, 0.6]] },
  overspeed: { t: [[300, 0.5, "sawtooth", 0.2, 1200, 0]] },
  horn_spam: { t: [[420, 0.15, "square", 0.25, null, 0], [420, 0.15, "square", 0.25, null, 0.2], [420, 0.3, "square", 0.25, null, 0.4]] },
  serious: { t: [[110, 0.5, "sawtooth", 0.25, 90, 0], [165, 0.5, "square", 0.12, 135, 0]] },
  radio_intro: { t: [[523, 0.12, "square", 0.18, null, 0], [659, 0.12, "square", 0.18, null, 0.12], [784, 0.25, "square", 0.18, null, 0.24]] },
  clean_streak: { t: [[523, 0.1, "triangle", 0.25, null, 0], [659, 0.1, "triangle", 0.25, null, 0.1], [784, 0.1, "triangle", 0.25, null, 0.2], [1047, 0.25, "triangle", 0.25, null, 0.3]] },
  gameover: { t: [[392, 0.22, "sawtooth", 0.2, null, 0], [330, 0.22, "sawtooth", 0.2, null, 0.18], [262, 0.22, "sawtooth", 0.2, null, 0.36], [196, 0.5, "sawtooth", 0.2, null, 0.54]] },
  tailgater_rage: { t: [[620, 0.09, "square", 0.2, null, 0], [620, 0.09, "square", 0.2, null, 0.13], [620, 0.09, "square", 0.2, null, 0.26], [780, 0.2, "sawtooth", 0.12, 540, 0.4]] },
  tailgater_relief: { t: [[392, 0.14, "triangle", 0.22, null, 0], [523, 0.28, "triangle", 0.22, 440, 0.14]] }
};

function playSynth(key, opts, caption) {
  const c = ensureCtx();
  if (!c || !voiceGain) return null;
  const fx = SYNTH_FX[key];
  if (!fx) return null;
  const t0 = c.currentTime;
  let dur = 0;
  for (const s of fx.t) {
    toneAt(t0 + s[5], s[0], s[1], s[2], s[3], s[4], voiceGain);
    dur = Math.max(dur, s[5] + s[1]);
  }
  if (fx.n) {
    noiseAt(t0 + fx.n[1] * 0, fx.n[0], 0.3, fx.n[2], fx.n[3], voiceGain);
    dur = Math.max(dur, fx.n[0]);
  }
  beginVoice({ key, caption, duration: dur, duck: opts.duck });
  return { key, caption, duration: dur, kind: "synth" };
}

export function playVoice(key, o) {
  const options = o || {};
  if (!CLIP_META[key] || muted) return null;
  if (voice && !options.force) return null;
  if (voice) stopVoice();
  const opts = getClipOpts(key);
  const text = pickCaption(key);
  const caption = opts.caption ? text : null;
  const c = ensureCtx();
  unlock();
  if (c && buffers[key].length > 0) {
    return playBuffer(key, pickClip(key), opts, caption);
  }
  if (opts.tts && ttsUsable()) {
    const r = playTts(key, opts, caption, text);
    if (r) return r;
  }
  return playSynth(key, opts, caption);
}


const HONK_COOLDOWN_MS = 1800;
const HONK_DUCK_MS = 650;
let lastHonkAt = -Infinity;

function releaseHonkDuck() {
  honkTimer = null;
  if (voice) {
    honkHold = true;
    return;
  }
  honkHold = false;
  honkDucked = false;
  applyMusicLevel(0.35);
}

export function tailgaterHonk() {
  const c = ensureCtx();
  if (!c || muted || !sfxGain) return false;
  const now = performance.now();
  if (now - lastHonkAt < HONK_COOLDOWN_MS) return false;
  lastHonkAt = now;
  const t0 = c.currentTime;
  [0, 0.26].forEach((off) => {
    toneAt(t0 + off, 430, 0.16, "square", 0.2, null, sfxGain);
    toneAt(t0 + off, 540, 0.16, "square", 0.16, null, sfxGain);
  });
  if (getClipOpts("tailgater_rage").duck) {
    honkDucked = true;
    honkHold = false;
    applyMusicLevel(0.08);
    if (honkTimer) clearTimeout(honkTimer);
    honkTimer = setTimeout(releaseHonkDuck, HONK_DUCK_MS);
  }
  return true;
}

export function sfx(name) {
  const c = ensureCtx();
  if (!c || muted || !sfxGain) return;
  const t0 = c.currentTime;
  switch (name) {
    case "coin":
      toneAt(t0, 988, 0.07, "square", 0.14, null, sfxGain);
      toneAt(t0 + 0.06, 1319, 0.12, "square", 0.14, null, sfxGain);
      break;
    case "lane":
      toneAt(t0, 300, 0.06, "triangle", 0.1, 420, sfxGain);
      break;
    case "start":
      [392, 523, 659].forEach((f, i) => toneAt(t0 + i * 0.1, f, 0.14, "square", 0.16, null, sfxGain));
      break;
    case "level":
      [523, 659, 784, 1047].forEach((f, i) => toneAt(t0 + i * 0.07, f, 0.12, "triangle", 0.18, null, sfxGain));
      break;
    case "crash":
      toneAt(t0, 220, 0.35, "sawtooth", 0.3, 40, sfxGain);
      noiseAt(t0, 0.3, 0.3, "lowpass", 1200, sfxGain);
      break;
    case "wall":
      noiseAt(t0, 0.25, 0.15, "highpass", 3500, sfxGain);
      break;
    case "pothole":
      toneAt(t0, 110, 0.16, "square", 0.3, 55, sfxGain);
      break;
    case "horn":
      toneAt(t0, 392, 0.28, "square", 0.18, null, sfxGain);
      toneAt(t0, 494, 0.28, "square", 0.16, null, sfxGain);
      break;
    case "near":
      toneAt(t0, 900, 0.2, "sawtooth", 0.08, 250, sfxGain);
      break;
    default:
      break;
  }
}

export function engineStart() {
  const c = ensureCtx();
  if (!c || engOsc || !sfxGain) return;
  engOsc = c.createOscillator();
  engGain = c.createGain();
  engOsc.type = "sawtooth";
  engOsc.frequency.value = 60;
  engGain.gain.value = 0.03;
  engOsc.connect(engGain);
  engGain.connect(sfxGain);
  engOsc.start();
}

export function engineSet(level) {
  if (!engOsc || !ctx) return;
  const v = clamp(level, 0, 1);
  engOsc.frequency.setTargetAtTime(55 + v * 120, ctx.currentTime, 0.08);
}

export function engineStop() {
  if (!engOsc) return;
  try {
    engOsc.stop();
    engOsc.disconnect();
    engGain.disconnect();
  } catch (e) {
  }
  engOsc = null;
  engGain = null;
}


export function cleanup() {
  stopVoice();
  cancelSpeech();
  stopSynthLoop();
  engineStop();
  stopMusic();
}

window.addEventListener("pagehide", cleanup);
