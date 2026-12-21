import * as audio from "./clicker-audio.js";

const SAVE_KEY = "mcisti-clicker-save-v1";
const SIZE = 400;

const LINES = [
  "Ez nagyon menő!",
  "Dobd fel a kezeket!",
  "Nyomjuk a ritmust!",
  "Ennyi rajongó még nem volt!",
  "Tapsot kérek!"
];

const GENS = [
  { id: "szomszed", name: "Szomszéd gyerek", desc: "Lelkesen tapsol a kerítésnél.", base: 15, cps: 0.2 },
  { id: "hangfal", name: "Hangfal", desc: "Dübörög a pince.", base: 100, cps: 1 },
  { id: "garazs", name: "Garázsstúdió", desc: "Itt születnek a slágerek.", base: 1100, cps: 8 },
  { id: "klip", name: "Klippforgatás", desc: "Füst, lézer, drón.", base: 12000, cps: 47 },
  { id: "busz", name: "Turnébusz", desc: "Egész országot behálózza.", base: 130000, cps: 260 },
  { id: "stadion", name: "Stadionkoncert", desc: "Tízezrek éneklik a refrént.", base: 1400000, cps: 1400 },
  { id: "birodalom", name: "Isti Birodalom", desc: "Minden reklámon ott van az arca.", base: 20000000, cps: 7800 }
];

const UPS = [
  { id: "mikrofon", name: "Jobb mikrofon", desc: "Kattintásonként ×2", cost: 100, type: "click", mult: 2 },
  { id: "autotune", name: "Autotune", desc: "Kattintásonként ×2", cost: 500, type: "click", mult: 2 },
  { id: "napszemuveg", name: "Menő napszemüveg", desc: "Kattintásonként ×2", cost: 5000, type: "click", mult: 2 },
  { id: "hype", name: "Hype-gép", desc: "Minden termelés ×2", cost: 25000, type: "cps", mult: 2 },
  { id: "aranylanc", name: "Aranylánc", desc: "Kattintásonként ×2", cost: 50000, type: "click", mult: 2 },
  { id: "virus", name: "Vírusvideó", desc: "Minden termelés ×2", cost: 250000, type: "cps", mult: 2 },
  { id: "platina", name: "Platinalemez", desc: "Kattintásonként ×2", cost: 500000, type: "click", mult: 2 },
  { id: "sajto", name: "Sajtótájékoztató", desc: "Minden termelés ×1,5", cost: 2500000, type: "cps", mult: 1.5 }
];

const ACHS = [
  { id: "a1", name: "Első taps", ok: (s) => s.clicks >= 1 },
  { id: "a2", name: "100 rajongó", ok: (s) => s.total >= 100 },
  { id: "a3", name: "1 000 rajongó", ok: (s) => s.total >= 1e3 },
  { id: "a4", name: "1 000 kattintás", ok: (s) => s.clicks >= 1000 },
  { id: "a5", name: "Turnébusz-tulajdonos", ok: (s) => (s.owned.busz || 0) >= 1 },
  { id: "a6", name: "100 000 rajongó", ok: (s) => s.total >= 1e5 },
  { id: "a7", name: "Aranylemez-vadász", ok: (s) => s.golden >= 1 },
  { id: "a8", name: "Egymillió rajongó", ok: (s) => s.total >= 1e6 },
  { id: "a9", name: "Egymilliárd rajongó", ok: (s) => s.total >= 1e9 }
];

const NAMES = [
  [1e18, "trill."],
  [1e15, "brd"],
  [1e12, "bill."],
  [1e9, "mrd"],
  [1e6, "mill."]
];

const $ = (id) => document.getElementById(id);

const canvas = $("stage");
const g2 = canvas.getContext("2d");

let state = load();
let squish = 0;
let particles = [];
let golden = null;
let goldenIn = rnd(45, 90);
const shopRefs = { gens: {}, ups: {} };

function rnd(a, b) {
  return a + Math.random() * (b - a);
}

function num(v, fallback) {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function defaultState() {
  return { v: 1, fans: 0, total: 0, clicks: 0, golden: 0, owned: {}, ups: {}, ach: {}, last: Date.now() };
}

function load() {
  const d = defaultState();
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return d;
    const o = JSON.parse(raw);
    if (!o || typeof o !== "object") return d;
    d.fans = num(o.fans, 0);
    d.total = num(o.total, 0);
    d.clicks = num(o.clicks, 0);
    d.golden = num(o.golden, 0);
    d.last = num(o.last, Date.now());
    for (const g of GENS) d.owned[g.id] = Math.max(0, Math.floor(num(o.owned && o.owned[g.id], 0)));
    for (const u of UPS) d.ups[u.id] = !!(o.ups && o.ups[u.id]);
    for (const a of ACHS) d.ach[a.id] = !!(o.ach && o.ach[a.id]);
    return d;
  } catch (e) {
    return d;
  }
}

function save() {
  state.last = Date.now();
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch (e) {
  }
}

function fmt(n, dec) {
  if (!Number.isFinite(n)) return "∞";
  const abs = Math.abs(n);
  for (const pair of NAMES) {
    if (abs >= pair[0]) return (n / pair[0]).toFixed(2).replace(".", ",") + " " + pair[1];
  }
  try {
    return n.toLocaleString("hu-HU", { maximumFractionDigits: dec || 0, minimumFractionDigits: 0 });
  } catch (e) {
    return String(Math.round(n));
  }
}

function cpsMult() {
  let m = 1;
  for (const u of UPS) if (u.type === "cps" && state.ups[u.id]) m *= u.mult;
  return m;
}

function clickMult() {
  let m = 1;
  for (const u of UPS) if (u.type === "click" && state.ups[u.id]) m *= u.mult;
  return m;
}

function cps() {
  let s = 0;
  for (const g of GENS) s += (state.owned[g.id] || 0) * g.cps;
  return s * cpsMult();
}

function perClick() {
  return clickMult() + cps() * 0.01;
}

function genCost(g) {
  return Math.ceil(g.base * Math.pow(1.15, state.owned[g.id] || 0));
}

function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove("show"), 3200);
}

function buildShop() {
  const gensEl = $("gens");
  const upsEl = $("ups");
  gensEl.textContent = "";
  upsEl.textContent = "";
  shopRefs.gens = {};
  shopRefs.ups = {};

  for (const g of GENS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "item";
    b.innerHTML =
      '<span class="item-main"><b></b><small></small></span>' +
      '<span class="item-side"><span class="cost"></span><span class="own"></span></span>';
    b.querySelector("b").textContent = g.name;
    b.querySelector("small").textContent = g.desc;
    b.addEventListener("click", () => buyGen(g));
    gensEl.appendChild(b);
    shopRefs.gens[g.id] = { b, cost: b.querySelector(".cost"), own: b.querySelector(".own"), small: b.querySelector("small") };
  }

  for (const u of UPS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "item";
    b.innerHTML =
      '<span class="item-main"><b></b><small></small></span>' +
      '<span class="item-side"><span class="cost"></span></span>';
    b.querySelector("b").textContent = u.name;
    b.querySelector("small").textContent = u.desc;
    b.addEventListener("click", () => buyUp(u));
    upsEl.appendChild(b);
    shopRefs.ups[u.id] = { b, cost: b.querySelector(".cost") };
  }
}

function updateShop() {
  for (const g of GENS) {
    const r = shopRefs.gens[g.id];
    const cost = genCost(g);
    const ok = state.fans >= cost;
    r.cost.textContent = fmt(cost) + " rajongó";
    r.own.textContent = "Darab: " + (state.owned[g.id] || 0);
    r.small.textContent = g.desc + " (" + fmt(g.cps * cpsMult(), 1) + "/mp)";
    r.b.classList.toggle("locked", !ok);
    r.b.setAttribute("aria-disabled", ok ? "false" : "true");
  }
  for (const u of UPS) {
    const r = shopRefs.ups[u.id];
    const bought = !!state.ups[u.id];
    const ok = !bought && state.fans >= u.cost;
    r.cost.textContent = bought ? "Megvéve ✔" : fmt(u.cost) + " rajongó";
    r.b.classList.toggle("bought", bought);
    r.b.classList.toggle("locked", !bought && !ok);
    r.b.setAttribute("aria-disabled", ok ? "false" : "true");
  }
}

function buyGen(g) {
  const cost = genCost(g);
  if (state.fans < cost) {
    audio.sfx("denied");
    return;
  }
  state.fans -= cost;
  state.owned[g.id] = (state.owned[g.id] || 0) + 1;
  audio.sfx("buy");
  updateShop();
  updateHud();
}

function buyUp(u) {
  if (state.ups[u.id] || state.fans < u.cost) {
    audio.sfx("denied");
    return;
  }
  state.fans -= u.cost;
  state.ups[u.id] = true;
  audio.sfx("buy");
  toast(u.name + " megvéve!");
  updateShop();
  updateHud();
}

function updateHud() {
  const fans = fmt(Math.floor(state.fans));
  $("fans").textContent = fans;
  $("cps").textContent = fmt(cps(), 1);
  $("cpc").textContent = fmt(perClick(), 1);
  $("clicks").textContent = fmt(state.clicks);
  let done = 0;
  for (const a of ACHS) if (state.ach[a.id]) done += 1;
  $("ach").textContent = done + " / " + ACHS.length;
  document.title = fans + " rajongó – Isti Klikker";
}

function checkAch() {
  for (const a of ACHS) {
    if (!state.ach[a.id] && a.ok(state)) {
      state.ach[a.id] = true;
      toast("🏆 Trófea: " + a.name);
      audio.sfx("achieve");
      audio.speak(LINES[Math.floor(Math.random() * LINES.length)]);
    }
  }
}

function applyOffline() {
  const secs = (Date.now() - state.last) / 1000;
  if (secs < 30) return;
  const capped = Math.min(secs, 8 * 3600);
  const gain = cps() * capped * 0.5;
  if (gain >= 1) {
    state.fans += gain;
    state.total += gain;
    toast("Amíg távol voltál: +" + fmt(Math.floor(gain)) + " rajongó");
  }
  state.last = Date.now();
}

function spawnParticle(x, y, text) {
  if (particles.length > 40) particles.shift();
  particles.push({ x, y, vy: -60 - Math.random() * 30, life: 1, text });
}

function collectGolden() {
  const reward = Math.max(cps() * 90, perClick() * 30);
  state.fans += reward;
  state.total += reward;
  state.golden += 1;
  spawnParticle(golden.x, golden.y, "+" + fmt(Math.floor(reward)));
  toast("Arany lemez! +" + fmt(Math.floor(reward)) + " rajongó");
  audio.sfx("golden");
  golden = null;
  goldenIn = rnd(50, 100);
}

function doClick(lx, ly) {
  audio.unlock();
  if (golden && Math.hypot(lx - golden.x, ly - golden.y) < 40) {
    collectGolden();
    updateHud();
    return;
  }
  const v = perClick();
  state.fans += v;
  state.total += v;
  state.clicks += 1;
  squish = 1;
  spawnParticle(lx + rnd(-20, 20), ly - 10, "+" + fmt(v, v < 10 ? 1 : 0));
  audio.sfx("click");
  if (state.clicks % 40 === 0) audio.speak(LINES[Math.floor(Math.random() * LINES.length)]);
  updateHud();
}

function rr(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const css = canvas.clientWidth || SIZE;
  const px = Math.round(css * dpr);
  if (canvas.width !== px) {
    canvas.width = px;
    canvas.height = px;
  }
}

function draw(t) {
  const scale = canvas.width / SIZE;
  g2.setTransform(scale, 0, 0, scale, 0, 0);
  g2.clearRect(0, 0, SIZE, SIZE);

  const bg = g2.createRadialGradient(200, 200, 20, 200, 200, 280);
  bg.addColorStop(0, "#4a1a9a");
  bg.addColorStop(1, "#12002a");
  g2.fillStyle = bg;
  g2.fillRect(0, 0, SIZE, SIZE);

  for (let i = 0; i < 3; i++) {
    const f = (t * 0.35 + i / 3) % 1;
    g2.globalAlpha = (1 - f) * 0.5;
    g2.strokeStyle = "#ff2fd6";
    g2.lineWidth = 3;
    g2.beginPath();
    g2.arc(200, 210, 60 + f * 160, 0, Math.PI * 2);
    g2.stroke();
  }
  g2.globalAlpha = 1;

  g2.save();
  g2.translate(200, 400);
  g2.scale(1 + squish * 0.06, 1 - squish * 0.06);
  g2.translate(-200, -400);

  g2.fillStyle = "#7a1fd1";
  rr(g2, 105, 292, 190, 140, 44);
  g2.fill();
  g2.strokeStyle = "#e9d6ff";
  g2.lineWidth = 4;
  g2.beginPath();
  g2.moveTo(178, 300);
  g2.lineTo(176, 340);
  g2.moveTo(222, 300);
  g2.lineTo(224, 340);
  g2.stroke();

  g2.strokeStyle = "#ffd24a";
  g2.lineWidth = 7;
  g2.beginPath();
  g2.arc(200, 280, 56, Math.PI * 0.18, Math.PI * 0.82);
  g2.stroke();
  g2.fillStyle = "#ffd24a";
  g2.beginPath();
  g2.arc(200, 338, 15, 0, Math.PI * 2);
  g2.fill();
  g2.fillStyle = "#6a3a00";
  g2.font = "bold 14px system-ui, sans-serif";
  g2.textAlign = "center";
  g2.textBaseline = "middle";
  g2.fillText("MI", 200, 339);

  g2.fillStyle = "#ffd0a0";
  g2.beginPath();
  g2.arc(128, 208, 14, 0, Math.PI * 2);
  g2.arc(272, 208, 14, 0, Math.PI * 2);
  g2.fill();
  g2.beginPath();
  g2.ellipse(200, 205, 72, 84, 0, 0, Math.PI * 2);
  g2.fill();

  g2.fillStyle = "#15151f";
  g2.beginPath();
  g2.ellipse(200, 156, 76, 52, 0, Math.PI, Math.PI * 2);
  g2.fill();
  g2.fillStyle = "#e0306a";
  rr(g2, 150, 150, 160, 15, 7);
  g2.fill();
  g2.fillStyle = "#ffd27a";
  g2.font = "bold 20px system-ui, sans-serif";
  g2.fillText("★", 200, 128);

  g2.fillStyle = "#0b0b12";
  rr(g2, 138, 190, 58, 34, 10);
  g2.fill();
  rr(g2, 204, 190, 58, 34, 10);
  g2.fill();
  g2.strokeStyle = "#0b0b12";
  g2.lineWidth = 5;
  g2.beginPath();
  g2.moveTo(196, 202);
  g2.lineTo(204, 202);
  g2.stroke();
  g2.strokeStyle = "#35f0ff";
  g2.lineWidth = 3;
  g2.beginPath();
  g2.moveTo(146, 200);
  g2.lineTo(160, 194);
  g2.moveTo(212, 200);
  g2.lineTo(226, 194);
  g2.stroke();

  if (squish > 0.25) {
    g2.fillStyle = "#5a0a1a";
    g2.beginPath();
    g2.ellipse(200, 256, 22, 7 + squish * 12, 0, 0, Math.PI * 2);
    g2.fill();
  } else {
    g2.strokeStyle = "#5a2a10";
    g2.lineWidth = 5;
    g2.lineCap = "round";
    g2.beginPath();
    g2.arc(200, 240, 26, Math.PI * 0.2, Math.PI * 0.8);
    g2.stroke();
  }

  g2.save();
  g2.translate(268, 318);
  g2.rotate(0.5);
  g2.fillStyle = "#c9c9d6";
  rr(g2, -8, -40, 16, 64, 8);
  g2.fill();
  g2.fillStyle = "#6a6a7a";
  g2.beginPath();
  g2.arc(0, -52, 19, 0, Math.PI * 2);
  g2.fill();
  g2.strokeStyle = "#2a2a36";
  g2.lineWidth = 2;
  g2.beginPath();
  g2.moveTo(-14, -52);
  g2.lineTo(14, -52);
  g2.moveTo(0, -66);
  g2.lineTo(0, -38);
  g2.stroke();
  g2.restore();

  g2.restore();

  if (golden) {
    const pulse = 1 + Math.sin(t * 6) * 0.08;
    g2.save();
    g2.translate(golden.x, golden.y);
    g2.scale(pulse, pulse);
    g2.fillStyle = "#ffd24a";
    g2.strokeStyle = "#fff6c0";
    g2.lineWidth = 4;
    g2.beginPath();
    g2.arc(0, 0, 30, 0, Math.PI * 2);
    g2.fill();
    g2.stroke();
    g2.fillStyle = "#8a5a00";
    g2.beginPath();
    g2.arc(0, 0, 8, 0, Math.PI * 2);
    g2.fill();
    g2.restore();
  }

  g2.textAlign = "center";
  g2.textBaseline = "middle";
  g2.font = "bold 22px system-ui, sans-serif";
  for (const p of particles) {
    g2.globalAlpha = Math.max(0, p.life);
    g2.fillStyle = "#fff";
    g2.strokeStyle = "#000";
    g2.lineWidth = 4;
    g2.strokeText(p.text, p.x, p.y);
    g2.fillText(p.text, p.x, p.y);
  }
  g2.globalAlpha = 1;
}

let lastTime = performance.now();
let hudAcc = 0;
let saveAcc = 0;

function frame(now) {
  const dt = Math.min(0.25, (now - lastTime) / 1000);
  lastTime = now;

  const c = cps();
  if (c > 0) {
    const gain = c * dt;
    state.fans += gain;
    state.total += gain;
  }

  squish = Math.max(0, squish - dt * 5);

  for (const p of particles) {
    p.y += p.vy * dt;
    p.life -= dt * 1.1;
  }
  particles = particles.filter((p) => p.life > 0);

  if (golden) {
    golden.life -= dt;
    if (golden.life <= 0) {
      golden = null;
      goldenIn = rnd(50, 100);
    }
  } else {
    goldenIn -= dt;
    if (goldenIn <= 0) golden = { x: rnd(60, 340), y: rnd(70, 330), life: 12 };
  }

  resizeCanvas();
  draw(now / 1000);

  hudAcc += dt;
  if (hudAcc >= 0.1) {
    hudAcc = 0;
    updateHud();
    updateShop();
    checkAch();
  }
  saveAcc += dt;
  if (saveAcc >= 5) {
    saveAcc = 0;
    save();
  }

  requestAnimationFrame(frame);
}

function pointerToLogical(e) {
  const r = canvas.getBoundingClientRect();
  return [((e.clientX - r.left) / r.width) * SIZE, ((e.clientY - r.top) / r.height) * SIZE];
}

canvas.addEventListener("pointerdown", (e) => {
  if (e.pointerType === "mouse" && e.button !== 0) return;
  e.preventDefault();
  const p = pointerToLogical(e);
  doClick(p[0], p[1]);
});

canvas.addEventListener("keydown", (e) => {
  if ((e.code === "Space" || e.code === "Enter") && !e.repeat) {
    e.preventDefault();
    doClick(200 + rnd(-30, 30), 220);
  }
});

canvas.addEventListener("contextmenu", (e) => e.preventDefault());

function refreshToggles() {
  const s = $("btn-sound");
  const m = $("btn-music");
  s.textContent = audio.isMuted() ? "🔇 Hang: ki" : "🔊 Hang: be";
  s.setAttribute("aria-pressed", audio.isMuted() ? "false" : "true");
  m.textContent = audio.isMusicOn() ? "🎵 Zene: be" : "🎵 Zene: ki";
  m.setAttribute("aria-pressed", audio.isMusicOn() ? "true" : "false");
}

$("btn-sound").addEventListener("click", () => {
  audio.unlock();
  audio.setMuted(!audio.isMuted());
  refreshToggles();
});

$("btn-music").addEventListener("click", () => {
  audio.unlock();
  audio.setMusic(!audio.isMusicOn());
  refreshToggles();
});

$("btn-reset").addEventListener("click", () => {
  if (!window.confirm("Biztosan törlöd az egész mentést? Ez nem vonható vissza.")) return;
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch (e) {
  }
  state = defaultState();
  golden = null;
  particles = [];
  goldenIn = rnd(45, 90);
  updateShop();
  updateHud();
  toast("Új játék kezdődött.");
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    save();
  } else {
    applyOffline();
    lastTime = performance.now();
  }
});

window.addEventListener("pagehide", save);

buildShop();
applyOffline();
updateShop();
updateHud();
refreshToggles();
requestAnimationFrame(frame);
