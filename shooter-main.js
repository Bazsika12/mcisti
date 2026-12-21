import * as audio from "./shooter-audio.js";

const BASE_W = 480;
const WIDE_MIN = 853;
const WIDE_MAX = 1493;
let W = BASE_W;
const H = 640;
const PLAYER_Y = 580;
const BEST_KEY = "mcisti-shooter-best-v1";
const MAX_LIVES = 5;

const $ = (id) => document.getElementById(id);
const canvas = $("stage");
const g2 = canvas.getContext("2d");

const keys = new Set();
const stars = [];
for (let i = 0; i < 70; i++) {
  stars.push({ x: Math.random() * W, y: Math.random() * H, s: 0.4 + Math.random() * 1.6 });
}
const wideQuery = typeof window.matchMedia === "function" ? window.matchMedia("(min-width: 1024px)") : null;

let mode = "menu";
let game = null;
let best = loadBest();
let pointerActive = false;
let starScroll = 0;
let hudAcc = 0;

function rnd(a, b) {
  return a + Math.random() * (b - a);
}

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function loadBest() {
  try {
    const v = Number(localStorage.getItem(BEST_KEY));
    return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
  } catch (e) {
    return 0;
  }
}

function saveBest() {
  try {
    localStorage.setItem(BEST_KEY, String(best));
  } catch (e) {
  }
}

function newGame() {
  return {
    x: W / 2,
    targetX: W / 2,
    t: 0,
    score: 0,
    lives: 3,
    invuln: 0,
    cooldown: 0.3,
    shots: 0,
    bullets: [],
    ebullets: [],
    enemies: [],
    powerups: [],
    parts: [],
    wave: 0,
    spawnLeft: 0,
    spawnTimer: 0,
    waveDelay: 1,
    combo: 0,
    kills: 0,
    triple: 0,
    rapid: 0,
    shield: 0,
    banner: null,
    shake: 0
  };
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

function setOverlay(title, text, mainLabel, altLabel) {
  $("ov-title").textContent = title;
  $("ov-text").textContent = text;
  $("btn-main").textContent = mainLabel;
  const alt = $("btn-alt");
  if (altLabel) {
    alt.textContent = altLabel;
    alt.hidden = false;
  } else {
    alt.hidden = true;
  }
  $("overlay").hidden = false;
  try {
    $("btn-main").focus({ preventScroll: true });
  } catch (e) {
  }
}

function hideOverlay() {
  $("overlay").hidden = true;
}

function showMenu() {
  mode = "menu";
  game = null;
  setOverlay(
    "Isti Lövölde",
    "Verd vissza a hamis hangok hullámait!\nMozgasd az egeret vagy húzd az ujjad, a mikrofonágyú magától lő.",
    "Indítás"
  );
  updateHud();
}

function startGame() {
  audio.unlock();
  game = newGame();
  mode = "play";
  hideOverlay();
  updateHud();
}

function pauseGame() {
  if (mode !== "play") return;
  mode = "pause";
  setOverlay("Szünet", "A hamis hangok megvárnak.", "Folytatás", "Újrakezdés");
}

function resumeGame() {
  if (mode !== "pause") return;
  mode = "play";
  hideOverlay();
  audio.unlock();
}

function togglePause() {
  if (mode === "play") pauseGame();
  else if (mode === "pause") resumeGame();
}

function gameOver() {
  mode = "over";
  audio.sfx("over");
  let extra = "";
  if (game.score > best) {
    best = game.score;
    saveBest();
    extra = "\nÚj rekord!";
  }
  setOverlay(
    "Elnémult a mikrofon!",
    "Pont: " + game.score + "\nHullám: " + game.wave + "\nLeszedett hamis hangok: " + game.kills + "\nRekord: " + best + extra,
    "Újra"
  );
  audio.speak("Ez most nem jött össze!");
  updateHud();
}

function burst(x, y, color, n, speed) {
  const g = game;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = rnd(30, speed || 200);
    g.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rnd(0.3, 0.8), color, size: rnd(2, 4) });
  }
  if (g.parts.length > 200) g.parts.splice(0, g.parts.length - 200);
}

function startWave(n) {
  const g = game;
  g.wave = n;
  g.waveDelay = 1.8;
  if (n % 5 === 0) {
    g.spawnLeft = 0;
    const hp = 50 + n * 10;
    g.enemies.push({
      type: 3,
      boss: true,
      x: W / 2,
      y: -60,
      baseX: W / 2,
      t: 0,
      phase: 0,
      hp,
      maxHp: hp,
      r: 46,
      shootT: 1.5,
      volley: 0,
      flash: 0,
      dir: 1
    });
    g.banner = { text: "FŐELLENSÉG: NAGY TORZÍTÁS", t: 2.4 };
    audio.sfx("boss");
  } else {
    g.spawnLeft = 5 + n * 2;
    g.spawnTimer = 0.5;
    g.banner = { text: "HULLÁM " + n, t: 1.6 };
    audio.sfx("wave");
  }
}

function spawnEnemy() {
  const g = game;
  const r = Math.random();
  let type = 0;
  if (g.wave >= 3 && r < 0.25) type = 2;
  else if (g.wave >= 2 && r < 0.5) type = 1;
  const hp = type === 0 ? 1 + Math.floor(g.wave / 6) : type === 1 ? 3 + Math.floor(g.wave / 4) : 2 + Math.floor(g.wave / 5);
  const x = rnd(80, W - 80);
  g.enemies.push({
    type,
    boss: false,
    x,
    y: -30,
    baseX: x,
    t: 0,
    phase: rnd(0, 6.28),
    hp,
    maxHp: hp,
    r: type === 1 ? 18 : 14,
    shootT: rnd(1, 2.2),
    volley: 0,
    flash: 0,
    dir: Math.random() < 0.5 ? -1 : 1
  });
}

function enemyShoot(e, angle, speed) {
  game.ebullets.push({ x: e.x, y: e.y + e.r * 0.6, vx: Math.sin(angle) * speed, vy: Math.cos(angle) * speed, r: 5 });
}

function aimedAngle(e) {
  return Math.atan2(game.x - e.x, PLAYER_Y - e.y);
}

function firePlayer() {
  const g = game;
  const angles = g.triple > 0 ? [-0.16, 0, 0.16] : [0];
  for (const a of angles) {
    g.bullets.push({ x: g.x + a * 40, y: PLAYER_Y - 30, vx: Math.sin(a) * 560, vy: -Math.cos(a) * 560 });
  }
  g.shots += 1;
  if (g.shots % 2 === 0) audio.sfx("shoot");
}

function hurtPlayer() {
  const g = game;
  if (g.invuln > 0) return false;
  if (g.shield > 0) {
    g.shield = 0;
    g.invuln = 0.8;
    burst(g.x, PLAYER_Y, "#7dff6b", 18, 220);
    audio.sfx("hit");
    return true;
  }
  g.lives -= 1;
  g.invuln = 1.8;
  g.shake = 0.4;
  g.combo = 0;
  burst(g.x, PLAYER_Y, "#ff5a5a", 26, 260);
  audio.sfx("hurt");
  if (g.lives <= 0) gameOver();
  return true;
}

function killEnemy(e) {
  const g = game;
  e.dead = true;
  g.kills += 1;
  g.combo += 1;
  const mult = Math.min(5, 1 + Math.floor(g.combo / 5));
  const base = e.boss ? 500 * Math.max(1, Math.floor(g.wave / 5)) : e.type === 1 ? 30 : e.type === 2 ? 20 : 10;
  g.score += base * mult;
  const colors = ["#ff5a5a", "#ffd24a", "#ff2fd6", "#35f0ff"];
  burst(e.x, e.y, colors[Math.floor(Math.random() * colors.length)], e.boss ? 80 : 16, e.boss ? 380 : 220);
  if (e.boss) {
    burst(e.x, e.y, "#fff", 60, 420);
    g.shake = 0.7;
    g.ebullets = [];
  }
  audio.sfx("boom");
  if (e.boss) {
    g.powerups.push({ kind: "L", x: e.x, y: e.y });
    audio.speak("Nagy Torzítás legyőzve!");
  } else if (Math.random() < 0.12) {
    const r = Math.random();
    let kind = "T";
    if (r < 0.3) kind = "T";
    else if (r < 0.6) kind = "R";
    else if (r < 0.85) kind = "S";
    else kind = g.lives < MAX_LIVES ? "L" : "S";
    g.powerups.push({ kind, x: e.x, y: e.y });
  }
}

function collectPower(p) {
  const g = game;
  audio.sfx("power");
  if (p.kind === "T") g.triple = 10;
  else if (p.kind === "R") g.rapid = 10;
  else if (p.kind === "S") g.shield = 8;
  else if (p.kind === "L") g.lives = Math.min(MAX_LIVES, g.lives + 1);
}

function updateEnemy(e, dt) {
  const g = game;
  e.t += dt;
  if (e.flash > 0) e.flash -= dt;

  if (e.type === 0) {
    e.y += (70 + g.wave * 4) * dt;
    e.x = e.baseX + Math.sin(e.t * 2 + e.phase) * 40;
  } else if (e.type === 1) {
    e.y += 45 * dt;
    e.x = e.baseX + Math.sin(e.t * 1.2 + e.phase) * 60;
    e.shootT -= dt;
    if (e.shootT <= 0 && e.y > 20 && e.y < PLAYER_Y - 120) {
      enemyShoot(e, aimedAngle(e), Math.min(300, 190 + g.wave * 6));
      e.shootT = rnd(1.6, 2.6);
    }
  } else if (e.type === 2) {
    e.y += 80 * dt;
    e.x += e.dir * 160 * dt;
    if (e.x < 30) {
      e.x = 30;
      e.dir = 1;
    } else if (e.x > W - 30) {
      e.x = W - 30;
      e.dir = -1;
    }
  } else {
    if (e.y < 110) e.y += 80 * dt;
    e.x = W / 2 + Math.sin(e.t * 0.9) * 170;
    if (e.y >= 110) {
      e.shootT -= dt;
      if (e.shootT <= 0) {
        e.volley += 1;
        const speed = Math.min(280, 170 + g.wave * 4);
        if (e.volley % 3 === 0) {
          for (let i = 0; i < 10; i++) enemyShoot(e, (i / 10) * Math.PI * 2 + e.t, speed * 0.8);
        } else {
          for (let i = -2; i <= 2; i++) enemyShoot(e, i * 0.28, speed);
        }
        e.shootT = 1.2;
      }
    }
  }
}

function update(dt) {
  const g = game;
  g.t += dt;

  if (keys.has("ArrowLeft") || keys.has("KeyA")) g.targetX -= 480 * dt;
  if (keys.has("ArrowRight") || keys.has("KeyD")) g.targetX += 480 * dt;
  g.targetX = clamp(g.targetX, 24, W - 24);
  const step = 720 * dt;
  g.x += clamp(g.targetX - g.x, -step, step);

  if (g.invuln > 0) g.invuln -= dt;
  if (g.shake > 0) g.shake -= dt;
  if (g.triple > 0) g.triple = Math.max(0, g.triple - dt);
  if (g.rapid > 0) g.rapid = Math.max(0, g.rapid - dt);
  if (g.shield > 0) g.shield = Math.max(0, g.shield - dt);
  if (g.banner) {
    g.banner.t -= dt;
    if (g.banner.t <= 0) g.banner = null;
  }

  g.cooldown -= dt;
  if (g.cooldown <= 0) {
    g.cooldown = g.rapid > 0 ? 0.11 : 0.22;
    firePlayer();
  }

  if (g.spawnLeft > 0) {
    g.spawnTimer -= dt;
    if (g.spawnTimer <= 0) {
      spawnEnemy();
      g.spawnLeft -= 1;
      g.spawnTimer = Math.max(0.35, 0.9 - g.wave * 0.04);
    }
  } else if (g.enemies.length === 0) {
    g.waveDelay -= dt;
    if (g.waveDelay <= 0) startWave(g.wave + 1);
  }

  for (const b of g.bullets) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
  }
  g.bullets = g.bullets.filter((b) => b.y > -20 && b.x > -20 && b.x < W + 20);

  for (const b of g.ebullets) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
  }
  g.ebullets = g.ebullets.filter((b) => b.y < H + 20 && b.y > -40 && b.x > -40 && b.x < W + 40);

  for (const e of g.enemies) updateEnemy(e, dt);

  for (const b of g.bullets) {
    if (b.dead) continue;
    for (const e of g.enemies) {
      if (e.dead) continue;
      if (Math.hypot(b.x - e.x, b.y - e.y) < e.r + 4) {
        b.dead = true;
        e.hp -= 1;
        e.flash = 0.08;
        audio.sfx("hit");
        if (e.hp <= 0) killEnemy(e);
        break;
      }
    }
  }
  g.bullets = g.bullets.filter((b) => !b.dead);

  for (const e of g.enemies) {
    if (e.dead) continue;
    if (Math.hypot(e.x - g.x, e.y - PLAYER_Y) < e.r + 12) {
      const hit = hurtPlayer();
      if (mode !== "play") return;
      if (hit && !e.boss) {
        e.dead = true;
        burst(e.x, e.y, "#ff5a5a", 12, 200);
      }
    }
    if (!e.dead && e.y > H + 30) {
      e.dead = true;
      g.combo = 0;
    }
  }
  g.enemies = g.enemies.filter((e) => !e.dead);

  for (const b of g.ebullets) {
    if (b.dead) continue;
    if (Math.hypot(b.x - g.x, b.y - PLAYER_Y) < b.r + 10) {
      b.dead = true;
      hurtPlayer();
      if (mode !== "play") return;
    }
  }
  g.ebullets = g.ebullets.filter((b) => !b.dead);

  for (const p of g.powerups) {
    p.y += 90 * dt;
    if (Math.hypot(p.x - g.x, p.y - PLAYER_Y) < 26) {
      p.dead = true;
      collectPower(p);
    }
  }
  g.powerups = g.powerups.filter((p) => !p.dead && p.y < H + 30);

  for (const p of g.parts) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
  }
  g.parts = g.parts.filter((p) => p.life > 0);
}

function drawShip(x, y, t) {
  g2.save();
  g2.translate(x, y);
  const flame = 10 + Math.sin(t * 40) * 4;
  g2.fillStyle = "#ff9d3a";
  g2.beginPath();
  g2.moveTo(-7, 14);
  g2.lineTo(7, 14);
  g2.lineTo(0, 14 + flame + 8);
  g2.closePath();
  g2.fill();
  g2.fillStyle = "#35f0ff";
  g2.strokeStyle = "#0b0b22";
  g2.lineWidth = 3;
  g2.beginPath();
  g2.moveTo(0, -26);
  g2.lineTo(18, 18);
  g2.lineTo(0, 10);
  g2.lineTo(-18, 18);
  g2.closePath();
  g2.fill();
  g2.stroke();
  g2.fillStyle = "#ff2fd6";
  g2.beginPath();
  g2.arc(0, 2, 5, 0, Math.PI * 2);
  g2.fill();
  g2.fillStyle = "#c9c9d6";
  rr(g2, -3, -36, 6, 14, 3);
  g2.fill();
  g2.fillStyle = "#6a6a7a";
  g2.beginPath();
  g2.arc(0, -38, 6, 0, Math.PI * 2);
  g2.fill();
  g2.restore();
}

function eyes(x, y, spread, size, angry) {
  g2.fillStyle = "#fff";
  g2.beginPath();
  g2.arc(x - spread, y, size, 0, Math.PI * 2);
  g2.arc(x + spread, y, size, 0, Math.PI * 2);
  g2.fill();
  g2.fillStyle = "#111";
  g2.beginPath();
  g2.arc(x - spread, y + size * 0.2, size * 0.5, 0, Math.PI * 2);
  g2.arc(x + spread, y + size * 0.2, size * 0.5, 0, Math.PI * 2);
  g2.fill();
  if (angry) {
    g2.strokeStyle = "#111";
    g2.lineWidth = Math.max(2, size * 0.35);
    g2.beginPath();
    g2.moveTo(x - spread - size, y - size * 1.1);
    g2.lineTo(x - spread + size, y - size * 0.4);
    g2.moveTo(x + spread + size, y - size * 1.1);
    g2.lineTo(x + spread - size, y - size * 0.4);
    g2.stroke();
  }
}

function drawEnemy(e) {
  g2.save();
  g2.translate(e.x, e.y);
  const flash = e.flash > 0;
  if (e.type === 0) {
    g2.fillStyle = flash ? "#fff" : "#ff5a5a";
    g2.beginPath();
    g2.arc(0, 0, 14, 0, Math.PI * 2);
    g2.fill();
    g2.strokeStyle = "rgba(255,90,90,0.55)";
    g2.lineWidth = 2;
    g2.beginPath();
    g2.arc(0, 0, 20, 0.2, Math.PI - 0.2);
    g2.stroke();
    eyes(0, -2, 5, 4, true);
  } else if (e.type === 1) {
    g2.fillStyle = flash ? "#fff" : "#b58cff";
    rr(g2, -18, -15, 36, 30, 9);
    g2.fill();
    g2.strokeStyle = "#b58cff";
    g2.lineWidth = 3;
    g2.beginPath();
    g2.moveTo(0, -15);
    g2.lineTo(0, -24);
    g2.stroke();
    g2.fillStyle = "#ffd24a";
    g2.beginPath();
    g2.arc(0, -26, 3, 0, Math.PI * 2);
    g2.fill();
    eyes(0, -2, 7, 5, true);
  } else if (e.type === 2) {
    g2.fillStyle = flash ? "#fff" : "#ff9d3a";
    g2.beginPath();
    g2.moveTo(0, -16);
    g2.lineTo(15, 0);
    g2.lineTo(0, 16);
    g2.lineTo(-15, 0);
    g2.closePath();
    g2.fill();
    eyes(0, -1, 4, 3.5, true);
  } else {
    g2.fillStyle = flash ? "#fff" : "#ff2fd6";
    g2.beginPath();
    g2.arc(0, 0, 46, 0, Math.PI * 2);
    g2.fill();
    g2.fillStyle = flash ? "#fff" : "#7a0a6a";
    g2.beginPath();
    g2.arc(0, 0, 34, 0, Math.PI * 2);
    g2.fill();
    eyes(0, -8, 14, 9, true);
    g2.strokeStyle = "#fff";
    g2.lineWidth = 4;
    g2.beginPath();
    g2.moveTo(-22, 16);
    for (let i = 0; i < 6; i++) g2.lineTo(-22 + (i + 1) * 7.3, i % 2 === 0 ? 26 : 14);
    g2.stroke();
  }
  g2.restore();
}

function drawPower(p, t) {
  const colors = { T: "#35f0ff", R: "#ffd24a", S: "#7dff6b", L: "#ff5a7a" };
  const labels = { T: "3×", R: "⚡", S: "◎", L: "♥" };
  g2.save();
  g2.translate(p.x, p.y + Math.sin(t * 5) * 2);
  g2.fillStyle = colors[p.kind];
  g2.beginPath();
  g2.arc(0, 0, 14, 0, Math.PI * 2);
  g2.fill();
  g2.strokeStyle = "#fff";
  g2.lineWidth = 2;
  g2.stroke();
  g2.fillStyle = "#0b0b22";
  g2.font = "bold 14px system-ui, sans-serif";
  g2.textAlign = "center";
  g2.textBaseline = "middle";
  g2.fillText(labels[p.kind], 0, 1);
  g2.restore();
}

function draw(t) {
  const scale = canvas.width / W;
  g2.setTransform(scale, 0, 0, scale, 0, 0);
  g2.clearRect(0, 0, W, H);

  const bg = g2.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#050514");
  bg.addColorStop(1, "#1a0a3a");
  g2.fillStyle = bg;
  g2.fillRect(0, 0, W, H);

  g2.fillStyle = "#fff";
  for (const s of stars) {
    const y = (s.y + starScroll * s.s * 20) % H;
    g2.globalAlpha = 0.3 + s.s * 0.3;
    g2.fillRect(s.x, y, s.s, s.s);
  }
  g2.globalAlpha = 1;

  g2.save();
  const g = game;
  if (g && g.shake > 0) g2.translate(rnd(-4, 4), rnd(-4, 4));

  if (g) {
    for (const p of g.powerups) drawPower(p, t);
    for (const e of g.enemies) drawEnemy(e);

    g2.fillStyle = "#ffd27a";
    for (const b of g.bullets) {
      g2.fillRect(b.x - 2, b.y - 8, 4, 14);
    }
    g2.fillStyle = "#ff5a5a";
    for (const b of g.ebullets) {
      g2.beginPath();
      g2.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      g2.fill();
    }

    const blink = g.invuln > 0 && Math.floor(g.invuln * 12) % 2 === 0;
    if (!blink) drawShip(g.x, PLAYER_Y, t);
    if (g.shield > 0) {
      g2.strokeStyle = "rgba(125,255,107," + (0.5 + Math.sin(t * 8) * 0.3) + ")";
      g2.lineWidth = 3;
      g2.beginPath();
      g2.arc(g.x, PLAYER_Y, 30, 0, Math.PI * 2);
      g2.stroke();
    }

    for (const p of g.parts) {
      g2.globalAlpha = Math.max(0, p.life * 1.8);
      g2.fillStyle = p.color;
      g2.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    g2.globalAlpha = 1;

    for (const e of g.enemies) {
      if (e.boss) {
        g2.fillStyle = "rgba(0,0,0,0.5)";
        g2.fillRect(40, 12, W - 80, 10);
        g2.fillStyle = "#ff2fd6";
        g2.fillRect(40, 12, (W - 80) * Math.max(0, e.hp / e.maxHp), 10);
      }
    }

    if (g.banner) {
      g2.globalAlpha = Math.min(1, g.banner.t);
      g2.font = "bold 34px Impact, 'Arial Black', sans-serif";
      g2.textAlign = "center";
      g2.textBaseline = "middle";
      g2.lineWidth = 6;
      g2.strokeStyle = "#000";
      g2.strokeText(g.banner.text, W / 2, 260);
      g2.fillStyle = "#ffd27a";
      g2.fillText(g.banner.text, W / 2, 260);
      g2.globalAlpha = 1;
    }
  }
  g2.restore();
}

function updateHud() {
  const g = game;
  $("score").textContent = g ? g.score : 0;
  $("wave").textContent = g ? g.wave : 0;
  const mult = g ? Math.min(5, 1 + Math.floor(g.combo / 5)) : 1;
  $("combo").textContent = "×" + mult;
  $("best").textContent = best;
  const lives = g ? Math.max(0, g.lives) : 3;
  $("hearts").textContent = "❤".repeat(lives) + "🖤".repeat(Math.max(0, 3 - lives));
  const parts = [];
  if (g) {
    if (g.triple > 0) parts.push("Hármas lövés " + Math.ceil(g.triple) + " mp");
    if (g.rapid > 0) parts.push("Gyorstűz " + Math.ceil(g.rapid) + " mp");
    if (g.shield > 0) parts.push("Pajzs " + Math.ceil(g.shield) + " mp");
  }
  $("power").textContent = parts.length ? parts.join(" · ") : "\u00a0";
}

function setWorldWidth(nw) {
  if (nw === W) return;
  const k = nw / W;
  const g = game;
  if (g) {
    g.x *= k;
    g.targetX *= k;
    for (const b of g.bullets) b.x *= k;
    for (const b of g.ebullets) b.x *= k;
    for (const e of g.enemies) {
      e.x *= k;
      e.baseX *= k;
    }
    for (const p of g.powerups) p.x *= k;
    for (const p of g.parts) p.x *= k;
  }
  for (const st of stars) st.x *= k;
  W = nw;
  const want = Math.round((70 * W) / BASE_W);
  while (stars.length < want) stars.push({ x: Math.random() * W, y: Math.random() * H, s: 0.4 + Math.random() * 1.6 });
  if (stars.length > want) stars.length = want;
}

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  let cssW;
  if (wideQuery && wideQuery.matches) {
    const box = $("wrap");
    const bw = box.clientWidth || BASE_W;
    const bh = box.clientHeight || H;
    setWorldWidth(Math.max(WIDE_MIN, Math.min(WIDE_MAX, Math.round((H * bw) / bh))));
    const fitW = Math.min(bw, (bh * W) / H);
    let cssH = Math.round((fitW * H) / W);
    cssW = Math.round(fitW);
    if (bw - cssW <= 2) cssW = bw;
    if (bh - cssH <= 2) cssH = bh;
    canvas.style.width = cssW + "px";
    canvas.style.height = cssH + "px";
  } else {
    setWorldWidth(BASE_W);
    canvas.style.width = "";
    canvas.style.height = "";
    cssW = canvas.clientWidth || W;
  }
  const px = Math.round(cssW * dpr);
  const py = Math.round((px * H) / W);
  if (canvas.width !== px || canvas.height !== py) {
    canvas.width = px;
    canvas.height = py;
  }
}

let lastTime = performance.now();

function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (mode === "play") {
    update(dt);
    starScroll += dt * 3;
  } else if (mode === "menu" || mode === "over") {
    starScroll += dt * 1;
  }

  resizeCanvas();
  draw(now / 1000);

  hudAcc += dt;
  if (hudAcc >= 0.1) {
    hudAcc = 0;
    updateHud();
  }
  requestAnimationFrame(frame);
}

function isButton(el) {
  return !!el && (el.tagName === "BUTTON" || el.tagName === "A");
}

function setTarget(e) {
  if (!game) return;
  const r = canvas.getBoundingClientRect();
  game.targetX = clamp(((e.clientX - r.left) / r.width) * W, 24, W - 24);
}

window.addEventListener("keydown", (e) => {
  const code = e.code;
  if (code === "ArrowLeft" || code === "ArrowRight" || code === "KeyA" || code === "KeyD") {
    keys.add(code);
    if (mode === "play") e.preventDefault();
  } else if (code === "Enter") {
    if (isButton(e.target)) return;
    if (mode === "menu" || mode === "over") {
      e.preventDefault();
      startGame();
    } else if (mode === "pause") {
      e.preventDefault();
      resumeGame();
    }
  } else if (code === "KeyP" || code === "Escape") {
    togglePause();
  }
});

window.addEventListener("keyup", (e) => {
  keys.delete(e.code);
});

canvas.addEventListener("pointerdown", (e) => {
  audio.unlock();
  pointerActive = true;
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch (err) {
  }
  setTarget(e);
});

canvas.addEventListener("pointermove", (e) => {
  if (e.pointerType === "mouse" || pointerActive) setTarget(e);
});

["pointerup", "pointercancel"].forEach((name) => {
  canvas.addEventListener(name, () => {
    pointerActive = false;
  });
});

canvas.addEventListener("contextmenu", (e) => e.preventDefault());

$("btn-main").addEventListener("click", () => {
  if (mode === "pause") resumeGame();
  else startGame();
});

$("btn-alt").addEventListener("click", () => {
  startGame();
});

$("btn-pause").addEventListener("click", togglePause);

function refreshSoundButton() {
  const b = $("btn-sound");
  b.textContent = audio.isMuted() ? "🔇 Hang: ki" : "🔊 Hang: be";
  b.setAttribute("aria-pressed", audio.isMuted() ? "false" : "true");
}

$("btn-sound").addEventListener("click", () => {
  audio.unlock();
  audio.setMuted(!audio.isMuted());
  refreshSoundButton();
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden) pauseGame();
});

window.addEventListener("blur", () => {
  keys.clear();
  pauseGame();
});

refreshSoundButton();
showMenu();
requestAnimationFrame(frame);
