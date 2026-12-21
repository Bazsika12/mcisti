import * as audio from "./drive-audio.js";
import * as radio from "./drive-radio.js";
import { openMediaDb } from "./drive-media-db.js";
import { createCharacter } from "./drive-character.js";
import { createMonitor } from "./drive-driving-monitor.js";
import { initMediaUi } from "./drive-media-ui.js";
import { createScene3D, showSceneError } from "./drive-scene3d.js";

const ROAD_X = 30;
const ROAD_W = 300;
const LANES = 3;
const LANE_W = ROAD_W / LANES;
const CENTER_X = ROAD_X + ROAD_W / 2;
const PLAYER_Y = 530;
const ROW_GAP = 300;
const INVULN = 1.2;
const MAX_DT = 0.05;
const TG_FIRST_AT = 10;
const TG_MIN_GAP = 18;
const TG_MAX_GAP = 35;
const TG_FAR_Z = 34;
const TG_APPROACH = 3.5;
const TG_BLOCK_MIN = 6;
const TG_BLOCK_MAX = 8;
const TG_RAGE_AT = 2;
const TG_STRESS_RISE = 0.22;
const TG_STRESS_CAP = 0.85;
const TG_BONUS = 50;
const TG_PASS_Z = -26;
const TG_ESCAPE = 2.4;
const TG_RETREAT = 3;
const TG_FLASH_ON = 0.12;
const TG_FLASH_GAP = 0.12;
const TG_DARK_MIN = 1.2;
const TG_DARK_MAX = 1.6;
const BEST_KEY = "mcisti-drive-best-v1";
const CAR_COLORS = [0xffd27a, 0x7dff6b, 0xff8a3a, 0xb58cff, 0xe8e8f0, 0x4aa8ff];
const X_SCALE = 3.4 / LANE_W;
const Z_SCALE = 0.3 / 3.6;
const LOOKAHEAD_M = 90;
const BEHIND_M = 40;
const SPAWN_Y = PLAYER_Y - LOOKAHEAD_M / Z_SCALE;
const DESPAWN_Y = PLAYER_Y + BEHIND_M / Z_SCALE;
const CLEAR_START_PX = 500;
const FORGIVE = 0.85;
const PLAYER_HIT = { w: 1.9, l: 4.4 };
const HIT = {
  car: { w: 1.8, l: 4.2 },
  cone: { w: 0.8, l: 0.8 },
  buoy: { w: 1.1, l: 1.1 },
  barrier: { w: 3.0, l: 0.7 },
  pothole: { w: 2.0, l: 1.8 },
  coin: { w: 1.2, l: 1.2 }
};
const FATAL_MESSAGE = "A 3D nézet futás közben hibára futott, ezért leállt. Frissítsd az oldalt, és próbáld újra.";

const $ = (id) => document.getElementById(id);
const canvas = $("stage");
const wrap = $("wrap");
const faceCanvas = $("facecam");
const faceCtx = faceCanvas.getContext("2d");
const menuCanvas = $("char-menu");
const menuCtx = menuCanvas.getContext("2d");

const character = createCharacter();

let db = null;
let mediaUi = null;
let scene = null;
let sceneFailed = false;
let sceneLost = false;
let fatal = false;
let rafId = 0;
let resizeObs = null;
let mode = "menu";
let game = null;
let turboHeld = false;
let brakeHeld = false;
let brakeTime = 0;
let best = loadBest();
let hudAcc = 0;
let modalOpen = false;
let wasPlayingBeforeModal = false;
let mouthSmooth = 0;
let captionTimer = null;
let lastError = null;
let lastTime = performance.now();

const banner = document.createElement("div");
banner.setAttribute("aria-hidden", "true");
banner.style.cssText =
  "position:absolute;left:0;right:0;top:20%;text-align:center;pointer-events:none;opacity:0;z-index:4;" +
  "font:bold 2.4rem Impact,'Arial Black',sans-serif;color:#ffd27a;" +
  "text-shadow:2px 2px 0 #000,-2px -2px 0 #000,2px -2px 0 #000,-2px 2px 0 #000;";
wrap.append(banner);

$("btn-main").disabled = true;
$("btn-camera").hidden = true;

function laneX(i) {
  return ROAD_X + LANE_W * (i + 0.5);
}

function zOf(y) {
  return (y - PLAYER_Y) * Z_SCALE;
}

function rnd(a, b) {
  return a + Math.random() * (b - a);
}

function clamp(v, a, b) {
  return Math.min(b, Math.max(a, v));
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
    lastError = e;
  }
}

const monitor = createMonitor((key, o) => {
  const r = audio.playVoice(key, { force: !!o.interrupt });
  return !!r;
});

audio.setVoiceListener((info) => {
  const el = $("caption");
  clearTimeout(captionTimer);
  if (info && info.caption) {
    el.textContent = info.caption;
    el.hidden = false;
    captionTimer = setTimeout(() => {
      el.hidden = true;
    }, Math.max(1200, info.duration * 1000 + 400));
  } else {
    el.hidden = true;
  }
});

function gameEvent(name) {
  if (!game) return;
  switch (name) {
    case "crash":
      game.stress = Math.min(1, game.stress + 0.55);
      break;
    case "wall":
      game.stress = Math.min(1, game.stress + 0.12);
      break;
    case "pothole":
      game.stress = Math.min(1, game.stress + 0.2);
      break;
    case "nearmiss":
      game.stress = Math.min(1, game.stress + 0.15);
      break;
    case "lane":
      game.stress = Math.min(1, game.stress + 0.03);
      break;
    default:
      break;
  }
  monitor.event(name);
}

function newGame() {
  return {
    lane: 1,
    x: laneX(1),
    t: 0,
    dist: 0,
    scoreF: 0,
    coins: 0,
    lives: 3,
    invuln: 0,
    flash: 0,
    energy: 0,
    items: [],
    spawnDist: 0,
    freeLane: 1,
    speed: 220,
    speedMult: 1,
    level: 1,
    banner: null,
    slowT: 0,
    wallT: 0,
    wallCool: 0,
    stress: 0,
    tg: newTailgaterState()
  };
}

function smoothStep(x) {
  const k = clamp(x, 0, 1);
  return k * k * (3 - 2 * k);
}

function newTailgaterState() {
  return {
    on: false,
    phase: "idle",
    t: 0,
    fT: 0,
    lane: 1,
    z: 0,
    zFrom: 0,
    flash: 0,
    cyc: 0,
    dark: 1.4,
    rage: 0,
    rageOn: false,
    honkT: 0,
    eventT: 0,
    blockAt: 7,
    hornFlag: false,
    next: TG_MIN_GAP + Math.random() * (TG_MAX_GAP - TG_MIN_GAP)
  };
}

function setFaceRage(level) {
  const el = $("facecam-wrap");
  if (level < 0.01) {
    el.style.transform = "";
    el.style.boxShadow = "";
    el.style.filter = "";
    return;
  }
  const dx = (Math.random() - 0.5) * 5 * level;
  const dy = (Math.random() - 0.5) * 5 * level;
  el.style.transform = "translate(" + dx.toFixed(2) + "px," + dy.toFixed(2) + "px)";
  el.style.boxShadow = "0 0 " + (6 + 16 * level).toFixed(1) + "px rgba(255,40,40," + (0.75 * level).toFixed(2) + ")";
  el.style.filter = "saturate(" + (1 + 0.9 * level).toFixed(2) + ") hue-rotate(" + (-12 * level).toFixed(1) + "deg)";
}

function tgLaneWorld(lane) {
  return (laneX(lane) - CENTER_X) * X_SCALE;
}

function resetTailgater() {
  if (game && game.tg) {
    const next = game.tg.next;
    game.tg = newTailgaterState();
    game.tg.next = next;
  }
  setFaceRage(0);
  if (scene) {
    try {
      scene.setTailgaterState({ active: false, flashLevel: 0, passing: false });
    } catch (e) {
      lastError = e;
    }
  }
}

function endTailgater(g) {
  const tg = g.tg;
  tg.on = false;
  tg.phase = "idle";
  tg.t = 0;
  tg.flash = 0;
  tg.cyc = 0;
  tg.rage = 0;
  tg.rageOn = false;
  tg.hornFlag = false;
  tg.next = g.t + TG_MIN_GAP + Math.random() * (TG_MAX_GAP - TG_MIN_GAP);
  setFaceRage(0);
  scene.setTailgaterState({ active: false, flashLevel: 0, passing: false });
}

function tgStartRetreat(g) {
  const tg = g.tg;
  tg.phase = "retreat";
  tg.t = 0;
  tg.zFrom = tg.z;
  tg.rageOn = false;
  tg.rage = 0;
  tg.flash = 0;
  tg.hornFlag = false;
  setFaceRage(0);
}

function tgStartEscape(g, lane) {
  const tg = g.tg;
  tg.phase = "escape";
  tg.t = 0;
  tg.zFrom = tg.z;
  tg.lane = lane;
  tg.rageOn = false;
  tg.rage = 0;
  tg.hornFlag = false;
  setFaceRage(0);
}

function tgPickFreeLane(g) {
  const options = [];
  for (const d of [-1, 1]) {
    const lane = g.lane + d;
    if (lane < 0 || lane >= LANES) continue;
    let busy = 0;
    for (const it of g.items) {
      if (it.dead || it.lane !== lane) continue;
      if (it.y > PLAYER_Y - 360 && it.y < PLAYER_Y + 100) busy += 1;
    }
    options.push({ lane, busy, r: Math.random() });
  }
  options.sort((a, b) => a.busy - b.busy || a.r - b.r);
  return options.length ? options[0].lane : g.lane;
}

function tgOtherLane(g, from) {
  let best = -1;
  let bestD = 99;
  for (let l = 0; l < LANES; l++) {
    if (l === g.lane) continue;
    const d = Math.abs(l - from);
    if (d < bestD) {
      bestD = d;
      best = l;
    }
  }
  return best < 0 ? from : best;
}

function tailgaterHornReply() {
  if (game && game.tg && game.tg.on && (game.tg.phase === "approach" || game.tg.phase === "follow")) game.tg.hornFlag = true;
}

function tickTailgater(dt) {
  if (mode !== "play" || !game) return;
  const g = game;
  const tg = g.tg;
  const b = scene.tailgaterBounds;
  const speedBase = g.speed * Z_SCALE;
  const far = Math.min(b.maxZOffset, TG_FAR_Z);
  const near = b.defaultZOffset;
  if (!tg.on) {
    if (g.t < TG_FIRST_AT || g.t < tg.next || g.invuln > 0) return;
    tg.on = true;
    tg.phase = "approach";
    tg.t = 0;
    tg.fT = 0;
    tg.lane = g.lane;
    tg.z = far;
    tg.zFrom = far;
    tg.flash = 0;
    tg.cyc = 0;
    tg.dark = TG_DARK_MIN + Math.random() * (TG_DARK_MAX - TG_DARK_MIN);
    tg.rage = 0;
    tg.rageOn = false;
    tg.honkT = 0;
    tg.eventT = 0;
    tg.hornFlag = false;
    tg.blockAt = TG_BLOCK_MIN + Math.random() * (TG_BLOCK_MAX - TG_BLOCK_MIN);
    scene.setTailgaterState({ active: true, passing: false, laneX: tgLaneWorld(g.lane), zOffset: far, flashLevel: 0, speed: speedBase });
    return;
  }
  tg.t += dt;
  const hit = g.invuln > 0;
  if (hit && (tg.phase === "approach" || tg.phase === "follow")) tgStartRetreat(g);
  if (tg.phase === "follow") {
    tg.fT += dt;
    if (g.lane !== tg.lane) {
      tgStartEscape(g, tg.lane);
    } else if (tg.hornFlag || isSerious()) {
      g.scoreF += TG_BONUS;
      g.stress = Math.max(0, g.stress - 0.25);
      g.banner = { text: "+" + TG_BONUS + " BÓNUSZ", t: 1.4 };
      audio.sfx("coin");
      tgStartRetreat(g);
    } else if (tg.fT >= tg.blockAt) {
      g.stress = Math.min(1, g.stress + 0.3);
      tgStartEscape(g, tgPickFreeLane(g));
    }
  } else if (tg.phase === "approach" && (tg.hornFlag || isSerious())) {
    tgStartRetreat(g);
  }
  tg.hornFlag = false;

  let z = tg.z;
  let laneIdx = g.lane;
  let passing = false;
  let speed = speedBase;
  let flashing = false;
  if (tg.phase === "approach") {
    tg.lane = g.lane;
    z = far + (near - far) * smoothStep(tg.t / TG_APPROACH);
    if (tg.t >= TG_APPROACH) {
      tg.phase = "follow";
      tg.t = 0;
      tg.fT = 0;
      tg.cyc = 0;
      tg.honkT = 0.8;
    }
  } else if (tg.phase === "follow") {
    tg.lane = g.lane;
    z = near + 0.5 * Math.sin(tg.fT * 1.3);
    flashing = !hit;
    if (!hit) {
      tg.honkT -= dt;
      if (tg.honkT <= 0) {
        audio.tailgaterHonk();
        tg.honkT = 1.8 + Math.random() * 0.8;
      }
      if (tg.fT >= TG_RAGE_AT) {
        tg.rageOn = true;
        g.stress = Math.min(TG_STRESS_CAP, g.stress + dt * TG_STRESS_RISE);
        tg.eventT -= dt;
        if (tg.eventT <= 0) {
          monitor.event("tailgater");
          tg.eventT = 7;
        }
      }
    }
  } else if (tg.phase === "retreat") {
    z = tg.zFrom + (far - tg.zFrom) * smoothStep(tg.t / TG_RETREAT);
    if (tg.t >= TG_RETREAT) {
      endTailgater(g);
      return;
    }
  } else if (tg.phase === "escape") {
    passing = true;
    speed = speedBase * 1.7;
    z = tg.zFrom + (TG_PASS_Z - tg.zFrom) * smoothStep(tg.t / TG_ESCAPE);
    if (tg.lane === g.lane && z > -7) tg.lane = tgOtherLane(g, tg.lane);
    laneIdx = tg.lane;
    if (tg.t >= TG_ESCAPE + 0.8) {
      endTailgater(g);
      return;
    }
  }
  tg.z = z;
  z = clamp(z, passing ? b.passingMinZOffset : b.minZOffset, b.maxZOffset);

  let target = 0;
  if (flashing && tg.fT < tg.blockAt - 1) {
    tg.cyc += dt;
    const len = TG_FLASH_ON * 2 + TG_FLASH_GAP + tg.dark;
    if (tg.cyc >= len) {
      tg.cyc -= len;
      tg.dark = TG_DARK_MIN + Math.random() * (TG_DARK_MAX - TG_DARK_MIN);
    }
    const c = tg.cyc;
    if (c < TG_FLASH_ON || (c >= TG_FLASH_ON + TG_FLASH_GAP && c < TG_FLASH_ON * 2 + TG_FLASH_GAP)) target = 1;
  } else {
    tg.cyc = 0;
  }
  tg.flash += (target - tg.flash) * (1 - Math.exp(-30 * dt));
  if (tg.flash < 0.004) tg.flash = 0;
  const rageTarget = tg.rageOn && !hit ? 1 : 0;
  tg.rage += (rageTarget - tg.rage) * (1 - Math.exp(-4 * dt));
  if (tg.rage < 0.01) tg.rage = 0;
  setFaceRage(tg.rage);
  scene.setTailgaterState({ active: true, passing, laneX: tgLaneWorld(laneIdx), zOffset: z, flashLevel: tg.flash, speed });
}

function setOverlay(title, text, mainLabel, altLabel, showChar) {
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
  menuCanvas.hidden = !showChar;
  $("overlay").hidden = false;
  try {
    $("btn-main").focus({ preventScroll: true });
  } catch (e) {
    lastError = e;
  }
}

function hideOverlay() {
  $("overlay").hidden = true;
}

function syncCam() {
  $("facecam-wrap").hidden = mode === "menu";
}

function clearWorld() {
  if (game) {
    for (const it of game.items) it.ent = null;
  }
  if (scene) scene.clearEntities();
}

function showMenu() {
  mode = "menu";
  resetTailgater();
  clearWorld();
  game = null;
  turboHeld = false;
  brakeHeld = false;
  audio.engineStop();
  setOverlay(
    "MC ISTI: RÁDIÓ & IDEGBETEG SOFŐR",
    "Kerüld ki a forgalmat, szedd az aranyláncokat, és ne idegesítsd fel a sofőrt!\nE = rádió, Q = komoly mód, H = duda, C = kamera.",
    "Indítás",
    null,
    true
  );
  syncCam();
  updateHud();
}

function startGame() {
  if (!scene || fatal || sceneLost) return;
  audio.unlock();
  radio.ensurePlaying();
  audio.stopVoice();
  clearWorld();
  game = newGame();
  resetTailgater();
  prefillRows();
  monitor.reset();
  mode = "play";
  turboHeld = false;
  brakeHeld = false;
  brakeTime = 0;
  hideOverlay();
  syncCam();
  audio.sfx("start");
  audio.engineStart();
  updateHud();
}

function pauseGame() {
  if (mode !== "play") return;
  mode = "pause";
  if (game && game.tg) {
    game.tg.flash = 0;
    game.tg.cyc = 0;
    if (scene && game.tg.on) scene.setTailgaterState({ flashLevel: 0 });
    game.tg.rage = 0;
    setFaceRage(0);
  }
  turboHeld = false;
  brakeHeld = false;
  audio.engineStop();
  radio.setPaused(true);
  setOverlay("Szünet", "Pihenj egy kicsit, a forgalom megvár.", "Folytatás", "Újrakezdés", false);
}

function resumeGame() {
  if (mode !== "pause" || sceneLost || fatal) return;
  mode = "play";
  hideOverlay();
  audio.unlock();
  audio.engineStart();
  radio.setPaused(false);
}

function togglePause() {
  if (modalOpen) return;
  if (mode === "play") pauseGame();
  else if (mode === "pause") resumeGame();
}

function gameOver() {
  mode = "over";
  resetTailgater();
  turboHeld = false;
  brakeHeld = false;
  audio.engineStop();
  const score = Math.floor(game.scoreF);
  let extra = "";
  if (score > best) {
    best = score;
    saveBest();
    extra = "\nÚj rekord!";
  }
  monitor.event("gameover");
  setOverlay(
    "Vége a menekülésnek!",
    "Pont: " + score + "\nTáv: " + Math.floor(game.dist) + " m\nLáncok: " + game.coins + "\nRekord: " + best + extra + "\n\nR = újra",
    "Újra",
    null,
    false
  );
  updateHud();
}

function updateHud() {
  const g = game;
  $("score").textContent = g ? Math.floor(g.scoreF) : 0;
  $("dist").textContent = g ? Math.floor(g.dist) : 0;
  $("kmh").textContent = g ? Math.round(g.speed * 0.3) : 0;
  $("coins").textContent = g ? g.coins : 0;
  $("level").textContent = g ? g.level : 1;
  $("best").textContent = best;
  const lives = g ? Math.max(0, g.lives) : 3;
  $("hearts").textContent = "❤".repeat(lives) + "🖤".repeat(3 - lives);
  $("turbo-fill").style.width = (g ? g.energy : 0) + "%";
}

function isSerious() {
  return brakeTime > 0.3;
}

function addItem(item) {
  item.ent = scene.spawn(item.kind, item.lane, zOf(item.y), { color: item.color });
  game.items.push(item);
}

function changeLane(dir) {
  if (mode !== "play" || !game) return;
  const next = game.lane + dir;
  if (next < 0 || next >= LANES) {
    if (game.wallCool <= 0) {
      game.wallCool = 0.35;
      game.wallT = 0.5;
      scene.shake(0.15);
      scene.playerCar.bump(0.3);
      audio.sfx("wall");
      gameEvent("wall");
    }
    return;
  }
  game.lane = next;
  audio.sfx("lane");
  gameEvent("lane");
}

function spawnRow(yBase) {
  const g = game;
  const step = Math.floor(Math.random() * 3) - 1;
  g.freeLane = Math.max(0, Math.min(LANES - 1, g.freeLane + step));
  const chance = Math.min(0.9, 0.55 + g.level * 0.04);
  for (let lane = 0; lane < LANES; lane++) {
    if (lane === g.freeLane) continue;
    if (Math.random() > chance) continue;
    if (Math.random() < 0.7) {
      addItem({ type: "car", kind: "car", lane, x: laneX(lane), y: yBase - 60, color: CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)] });
    } else {
      const roll = Math.random();
      const kind = roll < 0.5 ? "cone" : roll < 0.78 ? "buoy" : "barrier";
      addItem({ type: "cone", kind, lane, x: laneX(lane), y: yBase - 40 });
    }
  }
  if (Math.random() < 0.5) {
    const n = 3 + Math.floor(Math.random() * 3);
    for (let k = 0; k < n; k++) addItem({ type: "coin", kind: "coin", lane: g.freeLane, x: laneX(g.freeLane), y: yBase - 40 - k * 46 });
  } else if (Math.random() < 0.22) {
    addItem({ type: "pothole", kind: "pothole", lane: g.freeLane, x: laneX(g.freeLane), y: yBase - 30 });
  }
}

function prefillRows() {
  const last = Math.floor((PLAYER_Y - CLEAR_START_PX - SPAWN_Y) / ROW_GAP);
  for (let k = last; k >= 0; k--) spawnRow(SPAWN_Y + k * ROW_GAP);
}

function hitBox(item) {
  return HIT[item.kind] || HIT.coin;
}

function overlaps(item) {
  const hb = hitBox(item);
  const dx = Math.abs(item.x - game.x) * X_SCALE;
  const dz = Math.abs(item.y - PLAYER_Y) * Z_SCALE;
  return dx < ((hb.w + PLAYER_HIT.w) / 2) * FORGIVE && dz < ((hb.l + PLAYER_HIT.l) / 2) * FORGIVE;
}

function release(item) {
  if (item.ent) scene.despawn(item.ent);
  item.ent = null;
}

function update(dt) {
  const g = game;
  g.t += dt;

  const level = 1 + Math.floor(g.t / 15);
  if (level !== g.level) {
    g.level = level;
    g.banner = { text: "SZINT " + level, t: 1.4 };
    audio.sfx("level");
  }

  const base = Math.min(220 + g.t * 7, 520);
  const turbo = turboHeld && !brakeHeld && g.energy > 0;
  let mult = 1;
  if (turbo) {
    mult = 1.45;
    g.energy = Math.max(0, g.energy - 35 * dt);
  }
  if (brakeHeld) mult = 0.45;
  if (g.slowT > 0) {
    mult *= 0.6;
    g.slowT -= dt;
  }
  if (g.wallT > 0) {
    mult *= 0.85;
    g.wallT -= dt;
  }
  g.speedMult = mult;
  g.speed = base * mult;
  audio.engineSet(g.speed / 760);

  brakeTime = brakeHeld ? brakeTime + dt : 0;

  const meters = (g.speed * dt) / 40;
  g.dist += meters;
  g.scoreF += meters * (turbo ? 2 : brakeHeld ? 0.5 : 1);

  g.x += (laneX(g.lane) - g.x) * Math.min(1, dt * 14);
  if (g.invuln > 0) g.invuln -= dt;
  if (g.flash > 0) g.flash = Math.max(0, g.flash - dt * 2.2);
  if (g.wallCool > 0) g.wallCool -= dt;
  g.stress = Math.max(0, g.stress - dt * 0.1);
  if (g.banner) {
    g.banner.t -= dt;
    if (g.banner.t <= 0) g.banner = null;
  }

  g.spawnDist += g.speed * dt;
  if (g.spawnDist >= ROW_GAP) {
    g.spawnDist -= ROW_GAP;
    spawnRow(SPAWN_Y);
  }

  for (const it of g.items) {
    it.y += g.speed * dt;
    if (it.dead) continue;

    if (it.type === "coin") {
      if (overlaps(it)) {
        it.dead = true;
        g.coins += 1;
        g.scoreF += 25;
        g.energy = Math.min(100, g.energy + 12);
        audio.sfx("coin");
      }
      continue;
    }

    if (it.type === "pothole") {
      if (overlaps(it)) {
        it.dead = true;
        g.slowT = 0.9;
        g.energy = Math.max(0, g.energy - 15);
        scene.shake(0.3);
        scene.playerCar.bump(0.9);
        audio.sfx("pothole");
        gameEvent("pothole");
      }
      continue;
    }

    if (g.invuln <= 0 && overlaps(it)) {
      it.dead = true;
      g.lives -= 1;
      g.invuln = INVULN;
      g.flash = 1;
      scene.shake(0.5);
      scene.playerCar.bump(1.4);
      audio.sfx("crash");
      gameEvent("crash");
      if (g.lives <= 0) {
        gameOver();
        return;
      }
      continue;
    }

    if (!it.passed && it.y > PLAYER_Y + 50) {
      it.passed = true;
      const dx = Math.abs(it.x - g.x);
      if (dx > 20 && dx < LANE_W * 1.15) {
        g.scoreF += 10;
        audio.sfx("near");
        gameEvent("nearmiss");
      }
    }
  }
  g.items = g.items.filter((it) => {
    if (it.dead || it.y > DESPAWN_Y) {
      release(it);
      return false;
    }
    return true;
  });

  monitor.update(dt, { speedMult: g.speedMult, braking: brakeHeld, turbo });
  tickTailgater(dt);
}

function setBlink(show) {
  const car = scene.playerCar;
  const inside = scene.view === "cockpit";
  car.exterior.visible = show && !inside;
  for (const w of car.wheels) w.pivot.visible = show;
}

function syncScene(dt) {
  const g = game;
  let v = 0;
  if (mode === "play" && g) v = g.speed * Z_SCALE;
  else if (mode === "menu") v = 90 * Z_SCALE;
  scene.update(dt, v);

  if (g) {
    for (const it of g.items) {
      if (!it.ent || !it.ent.active) continue;
      it.ent.z = zOf(it.y);
      it.ent.mesh.position.z = it.ent.z;
    }
    const steer = clamp((laneX(g.lane) - g.x) / 60, -1, 1);
    scene.setPlayerState({
      x: (g.x - CENTER_X) * X_SCALE,
      speed: mode === "play" ? g.speed * Z_SCALE : 0,
      steer,
      braking: brakeHeld ? 1 : 0,
      hitFlash: g.flash,
      serious: isSerious()
    });
    const blink = g.invuln > 0 && Math.floor(g.invuln * 12) % 2 === 0;
    setBlink(!blink);
  } else {
    scene.setPlayerState({ x: 0, speed: v, steer: 0, braking: 0, hitFlash: 0, serious: false });
    setBlink(true);
  }
  scene.render();
}

function updateBanner() {
  if (game && game.banner) {
    banner.textContent = game.banner.text;
    banner.style.opacity = String(Math.min(1, game.banner.t));
  } else {
    banner.style.opacity = "0";
  }
}

function characterState(t) {
  const stress = game ? game.stress : 0;
  return {
    t,
    mouth: mouthSmooth,
    sweat: Math.min(1, stress * 1.3),
    anger: stress,
    serious: isSerious()
  };
}

function drawCharacters(t) {
  if (mode === "menu") {
    character.drawFull(menuCtx, menuCanvas.width, menuCanvas.height, { t, mouth: mouthSmooth, sweat: 0.2, anger: 0.35 + Math.sin(t * 2) * 0.1, serious: false });
  }
  if (mode !== "menu") {
    character.drawFace(faceCtx, faceCanvas.width, faceCanvas.height, characterState(t));
  }
}

function pushTelemetry() {
  if (!scene) return;
  const g = game;
  scene.setCockpitTelemetry({
    speedKmh: g ? Math.round(g.speed * 0.3) : 0,
    radioText: $("radio-track-text").textContent,
    serious: isSerious(),
    rage: g ? g.stress : 0
  });
}

function step(now) {
  const dt = Math.max(0, Math.min(MAX_DT, (now - lastTime) / 1000));
  lastTime = now;

  if (scene && !sceneLost) {
    if (mode === "play") update(dt);
    syncScene(dt);
    updateBanner();
  }

  if (mode === "play" || mode === "menu" || mode === "over") {
    mouthSmooth += (audio.voiceLevel() - mouthSmooth) * Math.min(1, dt * 20);
    radio.tick(dt, mode === "play");
  }

  drawCharacters(now / 1000);
  radio.renderVu();
  if (mediaUi) mediaUi.tickPreview(dt);

  hudAcc += dt;
  if (hudAcc >= 0.1) {
    hudAcc = 0;
    updateHud();
    pushTelemetry();
  }
}

function failFatal(err) {
  if (fatal) return;
  fatal = true;
  cancelAnimationFrame(rafId);
  rafId = 0;
  console.error(err);
  turboHeld = false;
  brakeHeld = false;
  try {
    audio.engineStop();
  } catch (e) {
    lastError = e;
  }
  if (scene) {
    try {
      scene.dispose({ loseContext: false });
    } catch (e) {
      lastError = e;
    }
  }
  scene = null;
  mode = "over";
  const detail = err && err.message ? String(err.message).slice(0, 160) : "";
  showSceneError(wrap, FATAL_MESSAGE, detail);
}

function frame(now) {
  if (fatal) return;
  rafId = requestAnimationFrame(frame);
  try {
    step(now);
  } catch (err) {
    failFatal(err);
  }
}

function isButton(el) {
  return !!el && (el.tagName === "BUTTON" || el.tagName === "A" || el.tagName === "INPUT");
}

function doHorn() {
  if (mode !== "play") return;
  audio.sfx("horn");
  gameEvent("horn");
  tailgaterHornReply();
}

function refreshCameraButton() {
  const b = $("btn-camera");
  const inside = !!scene && scene.view === "cockpit";
  b.textContent = inside ? "📷 Belső" : "📷 Külső";
  b.setAttribute("aria-pressed", inside ? "true" : "false");
}

function toggleCamera() {
  if (!scene || fatal) return;
  const next = scene.toggleView();
  scene.setHudMirror(next === "chase");
  refreshCameraButton();
}

window.addEventListener("keydown", (e) => {
  if (modalOpen) return;
  const code = e.code;
  if (code === "ArrowLeft" || code === "KeyA") {
    if (mode === "play") e.preventDefault();
    if (!e.repeat) changeLane(-1);
  } else if (code === "ArrowRight" || code === "KeyD") {
    if (mode === "play") e.preventDefault();
    if (!e.repeat) changeLane(1);
  } else if (code === "Space" || code === "ArrowUp") {
    if (mode === "play") {
      turboHeld = true;
      e.preventDefault();
    }
  } else if (code === "ShiftLeft" || code === "ShiftRight" || code === "KeyQ") {
    if (mode === "play") brakeHeld = true;
  } else if (code === "KeyH") {
    if (!e.repeat) doHorn();
  } else if (code === "KeyC" || code === "KeyV") {
    if (!e.repeat && !e.ctrlKey && !e.metaKey) toggleCamera();
  } else if (code === "KeyE") {
    if (!e.repeat && !e.ctrlKey && !e.metaKey) {
      audio.unlock();
      const nowOn = radio.toggle();
      if (nowOn && mode === "play") monitor.event("radio_on");
    }
  } else if (code === "BracketLeft") {
    if (!e.repeat) radio.prev();
  } else if (code === "BracketRight") {
    if (!e.repeat) radio.next();
  } else if (code === "KeyR") {
    if (mode === "over" && !e.repeat) startGame();
  } else if (code === "Enter") {
    if (isButton(e.target)) return;
    if (mode === "menu") {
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
  const code = e.code;
  if (code === "Space" || code === "ArrowUp") turboHeld = false;
  if (code === "ShiftLeft" || code === "ShiftRight" || code === "KeyQ") brakeHeld = false;
});

let ptr = null;

canvas.addEventListener("pointerdown", (e) => {
  audio.unlock();
  ptr = { id: e.pointerId, x: e.clientX };
});

canvas.addEventListener("pointerup", (e) => {
  if (!ptr || ptr.id !== e.pointerId) return;
  const dx = e.clientX - ptr.x;
  ptr = null;
  if (mode !== "play") return;
  if (Math.abs(dx) > 30) {
    changeLane(dx > 0 ? 1 : -1);
  } else {
    const r = canvas.getBoundingClientRect();
    changeLane(e.clientX < r.left + r.width / 2 ? -1 : 1);
  }
});

canvas.addEventListener("pointercancel", () => {
  ptr = null;
});

canvas.addEventListener("contextmenu", (e) => e.preventDefault());

$("btn-left").addEventListener("pointerdown", (e) => {
  e.preventDefault();
  audio.unlock();
  changeLane(-1);
});

$("btn-right").addEventListener("pointerdown", (e) => {
  e.preventDefault();
  audio.unlock();
  changeLane(1);
});

$("btn-horn").addEventListener("pointerdown", (e) => {
  e.preventDefault();
  audio.unlock();
  doHorn();
});

function holdButton(id, setter) {
  const btn = $(id);
  btn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    audio.unlock();
    if (mode === "play") setter(true);
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach((name) => {
    btn.addEventListener(name, () => setter(false));
  });
}

holdButton("btn-turbo", (v) => {
  turboHeld = v;
});
holdButton("btn-brake", (v) => {
  brakeHeld = v;
});

$("btn-main").addEventListener("click", () => {
  if (mode === "pause") resumeGame();
  else startGame();
});

$("btn-alt").addEventListener("click", () => {
  startGame();
});

$("btn-pause").addEventListener("click", togglePause);
$("btn-camera").addEventListener("click", toggleCamera);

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
  if (document.hidden) {
    pauseGame();
  } else {
    lastTime = performance.now();
  }
});

window.addEventListener("blur", () => {
  turboHeld = false;
  brakeHeld = false;
  pauseGame();
});

function resizeScene() {
  if (!scene || fatal) return;
  try {
    scene.resize();
  } catch (err) {
    failFatal(err);
  }
}

function onContextLost() {
  sceneLost = true;
  turboHeld = false;
  brakeHeld = false;
  pauseGame();
}

function onContextRestored() {
  sceneLost = false;
  lastTime = performance.now();
}

function teardown() {
  cancelAnimationFrame(rafId);
  rafId = 0;
  fatal = true;
  resetTailgater();
  if (resizeObs) resizeObs.disconnect();
  window.removeEventListener("resize", resizeScene);
  if (scene) {
    try {
      scene.dispose({ loseContext: true });
    } catch (e) {
      lastError = e;
    }
    scene = null;
  }
}

window.addEventListener("pagehide", (e) => {
  if (e.persisted) {
    pauseGame();
    return;
  }
  teardown();
});

async function initScene() {
  let res = null;
  try {
    res = await createScene3D({
      canvas,
      container: wrap,
      autoResize: false,
      pixelRatioCap: 2,
      onContextLost,
      onContextRestored
    });
  } catch (err) {
    res = null;
    showSceneError(wrap, "A 3D világ felépítése közben hiba történt, ezért a 3D nézet nem indítható.", err && err.message ? String(err.message).slice(0, 160) : "");
  }
  if (!res || !res.ok) {
    sceneFailed = true;
    return;
  }
  scene = res;
  scene.setView("chase");
  scene.setHudMirror(true);
  $("btn-camera").hidden = false;
  refreshCameraButton();
  $("btn-main").disabled = false;
  if (typeof ResizeObserver === "function") {
    resizeObs = new ResizeObserver(resizeScene);
    resizeObs.observe(canvas);
  }
  window.addEventListener("resize", resizeScene);
  resizeScene();
}

async function boot() {
  db = await openMediaDb();

  try {
    const rec = await db.get("avatar", 1);
    if (rec && rec.blob) await character.setPhoto(rec.blob);
  } catch (e) {
    lastError = e;
  }

  try {
    await audio.loadClips(db);
  } catch (e) {
    lastError = e;
  }

  try {
    await radio.init(db, {});
  } catch (e) {
    lastError = e;
  }

  mediaUi = initMediaUi({
    db,
    character,
    onOpen: () => {
      modalOpen = true;
      wasPlayingBeforeModal = mode === "play";
      if (wasPlayingBeforeModal) pauseGame();
      turboHeld = false;
      brakeHeld = false;
    },
    onClose: () => {
      modalOpen = false;
      wasPlayingBeforeModal = false;
    },
    onAvatarChange: () => undefined
  });
}

refreshSoundButton();
showMenu();
rafId = requestAnimationFrame(frame);
initScene().catch((err) => {
  sceneFailed = true;
  lastError = err;
});
boot().catch((err) => {
  lastError = err;
});
