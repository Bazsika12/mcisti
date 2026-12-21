import { CLIPS } from "./shooter-audio-manifest.js";

const MUTE_KEY = "mcisti-shooter-muted-v1";

let ctx = null;
let master = null;
let muted = false;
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

export function setMuted(value) {
  muted = !!value;
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch (e) {
  }
  if (master) master.gain.value = muted ? 0 : 0.5;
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
    const el = new Audio("./shooter-custom-" + encodeURIComponent(name));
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
    case "shoot":
      tone(760, 0.06, "square", 0.05, 320);
      break;
    case "hit":
      tone(220, 0.05, "square", 0.08, 160);
      break;
    case "boom":
      tone(180, 0.25, "sawtooth", 0.2, 40);
      break;
    case "power":
      [523, 784, 1047].forEach((f, i) => tone(f, 0.1, "triangle", 0.18, null, i * 0.06));
      break;
    case "hurt":
      tone(240, 0.3, "sawtooth", 0.28, 50);
      break;
    case "wave":
      [392, 494, 587, 784].forEach((f, i) => tone(f, 0.12, "triangle", 0.16, null, i * 0.07));
      playClip(CLIPS.sfx);
      break;
    case "boss":
      tone(90, 0.7, "sawtooth", 0.25, 55);
      tone(135, 0.7, "square", 0.12, 80);
      break;
    case "over":
      [392, 330, 262, 196].forEach((f, i) => tone(f, 0.22, "sawtooth", 0.18, null, i * 0.16));
      break;
    default:
      break;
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
