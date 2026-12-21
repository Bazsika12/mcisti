import * as audio from "./drive-audio.js";
import { MEDIA_FILES } from "./drive-audio-manifest.js";
import { fetchBundled } from "./drive-media-db.js";


const PREF_KEY = "mcisti-drive-radio-v1";
const MAX_MUSIC_BYTES = 25 * 1024 * 1024;
const MODES = ["mix", "live", "synth"];
const MODE_LABEL = { mix: "MC ISTI MIX", live: "LIVE RÁDIÓ", synth: "SZINTI FM" };
const NERVOUS = ["swerve_panic", "horn_spam", "overspeed", "crawl_slow"];

const $ = (id) => document.getElementById(id);

let db = null;
let tracks = [];
let order = [];
let pos = 0;
let on = false;
let started = false;
let paused = false;
let mode = "mix";
let shuffle = false;
let volume = 0.7;
let eq = false;
let trackName = "Rádió kikapcsolva";
let failStreak = 0;
let liveTimer = 28;
let liveTimeouts = [];
let vuLast = [];
let notice = "";
let onChange = null;

function rnd(a, b) {
  return a + Math.random() * (b - a);
}

function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREF_KEY);
    if (!raw) return;
    const p = JSON.parse(raw);
    if (p && MODES.indexOf(p.mode) >= 0) mode = p.mode;
    if (p && typeof p.shuffle === "boolean") shuffle = p.shuffle;
    if (p && typeof p.volume === "number" && p.volume >= 0 && p.volume <= 1) volume = p.volume;
    if (p && typeof p.eq === "boolean") eq = p.eq;
  } catch (e) {
  }
}

function savePrefs() {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify({ mode, shuffle, volume, eq }));
  } catch (e) {
  }
}

function usingFiles() {
  return mode !== "synth" && tracks.length > 0;
}

function currentTrack() {
  if (tracks.length === 0) return null;
  return tracks[order[pos]] || null;
}

function rebuildOrder(keepId) {
  order = tracks.map((_, i) => i);
  if (shuffle) {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = order[i];
      order[i] = order[j];
      order[j] = tmp;
    }
  }
  pos = 0;
  if (keepId !== undefined && keepId !== null) {
    const idx = tracks.findIndex((t) => t.id === keepId);
    if (idx >= 0) pos = order.indexOf(idx);
  }
}

function clearLive() {
  for (const id of liveTimeouts) clearTimeout(id);
  liveTimeouts = [];
}

function stopPlayback() {
  audio.stopMusic();
  audio.stopSynthLoop();
  started = false;
}

function startPlayback() {
  stopPlayback();
  if (!on || paused) return;
  started = true;
  audio.unlock();
  if (usingFiles()) {
    const t = currentTrack();
    if (t) {
      audio.playMusicBlob(t.blob);
      trackName = t.name;
    }
  } else {
    audio.startSynthLoop();
    trackName = mode === "synth" ? "SZINTI FM · basszus loop" : "Nincs feltöltött zene · szinti loop";
  }
  render();
}

function advance(dir, auto) {
  if (!usingFiles()) return;
  if (tracks.length === 1) {
    startPlayback();
    return;
  }
  const wrapped = dir > 0 ? pos + 1 >= order.length : pos - 1 < 0;
  pos = (pos + dir + order.length) % order.length;
  if (shuffle && wrapped && dir > 0) {
    const last = order[order.length - 1];
    rebuildOrder(null);
    if (order[0] === last && order.length > 1) {
      const tmp = order[0];
      order[0] = order[1];
      order[1] = tmp;
    }
  }
  if (on) startPlayback();
  else render();
  if (!auto) failStreak = 0;
}

export function next() {
  advance(1, false);
}

export function prev() {
  advance(-1, false);
}

export function toggle() {
  on = !on;
  clearLive();
  if (on) {
    failStreak = 0;
    liveTimer = rnd(28, 50);
    startPlayback();
  } else {
    stopPlayback();
    trackName = "Rádió kikapcsolva";
  }
  render();
  if (onChange) onChange({ on });
  return on;
}

export function isOn() {
  return on;
}

export function ensurePlaying() {
  if (on && !started && !paused) startPlayback();
}

export function setPaused(p) {
  paused = !!p;
  if (!on) return;
  if (paused) {
    if (usingFiles()) audio.pauseMusic();
    else audio.stopSynthLoop();
    clearLive();
  } else if (usingFiles() && started) {
    audio.resumeMusic();
  } else {
    startPlayback();
  }
}

export function setMode(m) {
  if (MODES.indexOf(m) < 0) return;
  mode = m;
  clearLive();
  liveTimer = rnd(28, 50);
  savePrefs();
  if (on) startPlayback();
  render();
}

export function cycleMode() {
  setMode(MODES[(MODES.indexOf(mode) + 1) % MODES.length]);
}

export function setShuffle(v) {
  const cur = currentTrack();
  shuffle = !!v;
  rebuildOrder(cur ? cur.id : null);
  savePrefs();
  render();
}

export function setVolume(v) {
  volume = Math.max(0, Math.min(1, v));
  audio.setMusicVolume(volume);
  savePrefs();
  render();
}

export function setEq(v) {
  eq = !!v;
  audio.setFmEq(eq);
  savePrefs();
  render();
}

export function tick(dt, active) {
  if (!on || mode !== "live" || !active || paused) return;
  liveTimer -= dt;
  if (liveTimer > 0) return;
  liveTimer = rnd(28, 50);
  audio.playStatic(650);
  const id = setTimeout(() => {
    if (!on || paused || mode !== "live") return;
    const key = Math.random() < 0.55 ? "radio_intro" : NERVOUS[Math.floor(Math.random() * NERVOUS.length)];
    audio.playVoice(key, {});
  }, 520);
  liveTimeouts.push(id);
}


export function getTracks() {
  return tracks.map((t) => ({ id: t.id, name: t.name, size: t.size, bundled: t.bundled }));
}

export async function reloadTracks() {
  const cur = currentTrack();
  const curId = cur ? cur.id : null;
  let recs = [];
  if (db) {
    try {
      recs = await db.getAll("music");
    } catch (e) {
      recs = [];
    }
  }
  recs.sort((a, b) => (a.order || 0) - (b.order || 0) || a.id - b.id);
  const list = recs.map((r) => ({
    id: r.id,
    name: r.name,
    size: r.size || (r.blob ? r.blob.size : 0),
    blob: r.blob,
    order: r.order || 0,
    added: r.added || 0,
    bundled: false
  }));
  const bundled = (MEDIA_FILES && MEDIA_FILES.music) || [];
  for (const name of bundled) {
    const blob = await fetchBundled("./drive-custom-" + name);
    if (blob) list.push({ id: "b:" + name, name, size: blob.size, blob, order: 0, added: 0, bundled: true });
  }
  tracks = list;
  rebuildOrder(curId);
  const stillThere = curId !== null && tracks.some((t) => t.id === curId);
  if (on && started && usingFiles() && !stillThere) startPlayback();
  else if (on && !started && !paused) startPlayback();
  else if (on && started && !usingFiles() && tracks.length > 0 && mode !== "synth") startPlayback();
  render();
}

export async function addTrack(file) {
  if (!db) return { ok: false, error: "A médiatár még nem áll készen." };
  const looksAudio = (file.type && file.type.indexOf("audio/") === 0) || /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus|weba|webm)$/i.test(file.name || "");
  if (!looksAudio) return { ok: false, error: file.name + ": nem hangfájl." };
  if (file.size > MAX_MUSIC_BYTES) return { ok: false, error: file.name + ": túl nagy (max 25 MB)." };
  let maxOrder = 0;
  try {
    const existing = await db.getAll("music");
    for (const r of existing) if ((r.order || 0) > maxOrder) maxOrder = r.order || 0;
  } catch (e) {
    maxOrder = 0;
  }
  try {
    await db.put("music", { name: file.name, size: file.size, type: file.type, blob: file, order: maxOrder + 1, added: Date.now() });
  } catch (e) {
    return { ok: false, error: file.name + ": a mentés nem sikerült." };
  }
  return { ok: true };
}

export async function removeTrack(id) {
  if (!db) return;
  try {
    await db.remove("music", id);
  } catch (e) {
  }
  await reloadTracks();
}

export async function moveTrack(id, dir) {
  const own = tracks.filter((t) => !t.bundled);
  const i = own.findIndex((t) => t.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= own.length || !db) return;
  const a = own[i];
  const b = own[j];
  const ao = a.order || i + 1;
  const bo = b.order || j + 1;
  try {
    await db.put("music", { id: a.id, name: a.name, size: a.size, blob: a.blob, order: bo, added: a.added });
    await db.put("music", { id: b.id, name: b.name, size: b.size, blob: b.blob, order: ao === bo ? ao + dir : ao, added: b.added });
  } catch (e) {
    return;
  }
  await reloadTracks();
}


function render() {
  const modeBtn = $("radio-mode");
  const modeLabel = $("radio-mode-label");
  const status = $("radio-status");
  const text = $("radio-track-text");
  const power = $("radio-power");
  const sh = $("radio-shuffle");
  const eqBtn = $("radio-eq");
  const vol = $("radio-vol");
  if (!modeBtn) return;
  modeBtn.textContent = "Mód: " + MODE_LABEL[mode];
  modeLabel.textContent = MODE_LABEL[mode];
  status.textContent = on ? (paused ? "SZÜNET" : "BE") : "KI";
  let label = trackName;
  if (on && usingFiles() && tracks.length > 0) label = pos + 1 + "/" + tracks.length + " · " + trackName;
  if (notice) label = notice;
  text.textContent = label;
  const long = label.length > 26;
  $("radio-track").className = long ? "ticker scroll" : "ticker";
  power.setAttribute("aria-pressed", on ? "true" : "false");
  sh.setAttribute("aria-pressed", shuffle ? "true" : "false");
  eqBtn.setAttribute("aria-pressed", eq ? "true" : "false");
  vol.value = String(Math.round(volume * 100));
  $("radio").className = on ? "radio is-on" : "radio";
}

export function renderVu() {
  const vu = $("radio-vu");
  if (!vu) return;
  const bars = vu.querySelectorAll("i");
  if (!bars || bars.length === 0) return;
  const levels = on && !paused ? audio.musicLevels(bars.length) : new Array(bars.length).fill(0);
  for (let i = 0; i < bars.length; i++) {
    const v = Math.max(0.04, Math.min(1, levels[i] * 1.25));
    if (vuLast[i] === undefined || Math.abs(vuLast[i] - v) > 0.02) {
      vuLast[i] = v;
      bars[i].style.height = Math.round(v * 100) + "%";
    }
  }
}

export async function init(database, opts) {
  db = database;
  onChange = (opts && opts.onChange) || null;
  loadPrefs();
  audio.setMusicVolume(volume);
  audio.setFmEq(eq);
  audio.setMusicHandlers({
    onEnded: () => advance(1, true),
    onError: () => {
      failStreak += 1;
      if (failStreak >= Math.max(1, tracks.length)) {
        stopPlayback();
        trackName = "A fájl(ok) nem játszható(k) le";
        render();
      } else {
        advance(1, true);
      }
    },
    onPlaying: () => {
      failStreak = 0;
    }
  });

  $("radio-power").addEventListener("click", () => {
    toggle();
  });
  $("radio-prev").addEventListener("click", () => {
    prev();
  });
  $("radio-next").addEventListener("click", () => {
    next();
  });
  $("radio-mode").addEventListener("click", cycleMode);
  $("radio-shuffle").addEventListener("click", () => setShuffle(!shuffle));
  $("radio-eq").addEventListener("click", () => setEq(!eq));
  $("radio-vol").addEventListener("input", (e) => {
    setVolume((Number(e.target.value) || 0) / 100);
  });

  render();
  await reloadTracks();
}
