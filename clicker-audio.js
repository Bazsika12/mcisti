import { CLIPS } from "./clicker-audio-manifest.js";

const MUTE_KEY = "mcisti-clicker-muted-v1";

let ctx = null;
let master = null;
let muted = false;
let musicOn = false;
let beatTimer = null;
let beatStep = 0;
let musicEl = null;
let musicIdx = 0;
let lastSpeak = 0;

try {
  muted = localStorage.getItem(MUTE_KEY) === "1";
} catch (e) {
  muted = false;
}

function ensureCtx() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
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

export function isMusicOn() {
  return musicOn;
}

export function setMuted(value) {
  muted = !!value;
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch (e) {
  }
  if (master) master.gain.value = muted ? 0 : 0.5;
  if (musicEl) musicEl.muted = muted;
  if (muted && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch (e) {
    }
  }
}

function tone(freq, dur, type, vol, slideTo, delay) {
  const c = ensureCtx();
  if (!c || muted || !master) return;
  const t0 = c.currentTime + (delay || 0);
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type || "square";
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  gain.gain.setValueAtTime(vol || 0.2, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain);
  gain.connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.03);
}

function playClip(list) {
  if (muted || !list || list.length === 0) return;
  const name = list[Math.floor(Math.random() * list.length)];
  try {
    const el = new Audio("./clicker-custom-" + encodeURIComponent(name));
    el.volume = 0.8;
    el.addEventListener("error", () => {});
    const p = el.play();
    if (p && p.catch) p.catch(() => {});
  } catch (e) {
  }
}

export function sfx(name) {
  if (muted) return;
  switch (name) {
    case "click": {
      const f = 380 + Math.random() * 120;
      tone(f, 0.08, "square", 0.16, f * 1.6);
      tone(f / 2, 0.1, "triangle", 0.2, f / 3);
      break;
    }
    case "buy":
      tone(520, 0.08, "square", 0.15);
      tone(780, 0.12, "square", 0.15, null, 0.08);
      break;
    case "denied":
      tone(160, 0.16, "sawtooth", 0.13, 110);
      break;
    case "achieve":
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, "triangle", 0.2, null, i * 0.09));
      playClip(CLIPS.sfx);
      break;
    case "golden":
      [880, 1175, 1568].forEach((f, i) => tone(f, 0.14, "sine", 0.22, null, i * 0.07));
      playClip(CLIPS.sfx);
      break;
    default:
      break;
  }
}

const BASS = [55, 0, 55, 0, 65.4, 0, 49, 0, 55, 0, 55, 0, 73.4, 0, 65.4, 0];
const LEAD = [0, 0, 440, 0, 0, 523.3, 0, 0, 0, 392, 0, 0, 494, 0, 440, 0];

function beatTick() {
  const i = beatStep % 16;
  if (i % 4 === 0) tone(130, 0.14, "sine", 0.35, 45);
  if (BASS[i]) tone(BASS[i] * 2, 0.15, "sawtooth", 0.1);
  if (LEAD[i]) tone(LEAD[i], 0.12, "square", 0.06);
  beatStep += 1;
}

function nextMusicClip() {
  if (!musicOn || CLIPS.music.length === 0) return;
  const name = CLIPS.music[musicIdx % CLIPS.music.length];
  musicIdx += 1;
  try {
    musicEl = new Audio("./clicker-custom-" + encodeURIComponent(name));
    musicEl.volume = 0.6;
    musicEl.muted = muted;
    musicEl.addEventListener("ended", nextMusicClip);
    musicEl.addEventListener("error", () => {});
    const p = musicEl.play();
    if (p && p.catch) p.catch(() => {});
  } catch (e) {
    musicEl = null;
  }
}

export function setMusic(on) {
  musicOn = !!on;
  if (beatTimer) {
    clearInterval(beatTimer);
    beatTimer = null;
  }
  if (musicEl) {
    try {
      musicEl.pause();
    } catch (e) {
    }
    musicEl = null;
  }
  if (!musicOn) return;
  unlock();
  if (CLIPS.music.length > 0) {
    nextMusicClip();
  } else {
    beatStep = 0;
    beatTimer = setInterval(beatTick, 170);
  }
}

export function speak(text) {
  if (muted || !("speechSynthesis" in window)) return;
  const now = Date.now();
  if (now - lastSpeak < 4000) return;
  lastSpeak = now;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "hu-HU";
    u.rate = 1.05;
    u.pitch = 0.9;
    const voices = window.speechSynthesis.getVoices();
    const hu = voices.find((v) => v.lang && v.lang.toLowerCase().indexOf("hu") === 0);
    if (hu) u.voice = hu;
    window.speechSynthesis.speak(u);
  } catch (e) {
  }
}
