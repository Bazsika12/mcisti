const LANE_X = [-3.4, 0, 3.4];
const TILE = 30;
const TILES = 8;
const LENGTH = TILE * TILES;
const BEHIND = 70;
const CAM_Z = 8.5;
const SPAWN_Z = -150;
const RECYCLE_Z = 45;
const ROAD_HALF = 5.7;
const FOG_COLOR = 0x0a0a22;
const CAR_COLORS = [0xe8493f, 0x3fa7ff, 0xf2c230, 0x7bd96b, 0xb46cff, 0xe8e8f0, 0xff8a3d];

const REAR_CAM_Z = 2.4;
const TAILGATER_FRONT = 2.3;
const TAILGATER_CLEARANCE = 0.6;
const TAILGATER_MIN_Z = REAR_CAM_Z + TAILGATER_FRONT + TAILGATER_CLEARANCE;

export const TAILGATER_BOUNDS = Object.freeze({
  minZOffset: TAILGATER_MIN_Z,
  defaultZOffset: TAILGATER_MIN_Z + 1.9,
  maxZOffset: 40,
  passingMinZOffset: -60,
  frontHalfLength: TAILGATER_FRONT,
  rearCamZ: REAR_CAM_Z
});

const SIZES = {
  car: { w: 1.8, l: 4.2 },
  pothole: { w: 2.0, l: 1.8 },
  barrier: { w: 3.0, l: 0.7 },
  cone: { w: 0.8, l: 0.8 },
  buoy: { w: 1.1, l: 1.1 },
  coin: { w: 1.0, l: 1.0 },
  turbo: { w: 1.0, l: 1.0 },
  energy: { w: 0.7, l: 0.7 }
};

export const SCENE3D = Object.freeze({
  LANE_X: Object.freeze(LANE_X.slice()),
  LANES: 3,
  ROAD_HALF,
  SPAWN_Z,
  RECYCLE_Z,
  CAM_Z,
  TAILGATER: TAILGATER_BOUNDS,
  SIZES: Object.freeze(SIZES),
  KINDS: Object.freeze(["car", "pothole", "barrier", "cone", "buoy", "coin", "turbo", "energy"])
});

const MESSAGES = {
  webgl: "A böngésződ nem támogatja a WebGL-t, vagy ki van kapcsolva a grafikus gyorsítás, ezért a 3D nézet nem indítható. Kapcsold be a hardveres gyorsítást, vagy próbálj másik böngészőt.",
  three: "A 3D motor (Three.js) nem töltődött be. Valószínűleg nincs internetkapcsolat, vagy a cdn.jsdelivr.net el van zárva. Ellenőrizd a kapcsolatot, majd frissítsd az oldalt.",
  init: "A 3D világ felépítése közben hiba történt, ezért a 3D nézet nem indítható. Frissítsd az oldalt, vagy próbálj másik böngészőt.",
  lost: "A grafikus környezet elveszett (a böngésző vagy a videókártya leállította). Várj egy pillanatot, vagy frissítsd az oldalt."
};

export function isWebGLAvailable() {
  try {
    if (typeof window === "undefined" || !window.WebGLRenderingContext) return false;
    const probe = document.createElement("canvas");
    const gl = probe.getContext("webgl2") || probe.getContext("webgl") || probe.getContext("experimental-webgl");
    if (!gl) return false;
    const lose = gl.getExtension("WEBGL_lose_context");
    if (lose) lose.loseContext();
    return true;
  } catch (err) {
    return false;
  }
}

export function clearSceneError(container) {
  const host = container || document.body;
  host.querySelectorAll(":scope > .scene3d-error").forEach((el) => el.remove());
}

export function showSceneError(container, message, detail) {
  const host = container || document.body;
  clearSceneError(host);
  const box = document.createElement("div");
  box.className = "scene3d-error";
  box.setAttribute("role", "alert");
  const title = document.createElement("strong");
  title.textContent = "A 3D nézet nem indítható";
  const text = document.createElement("p");
  text.textContent = message;
  box.append(title, text);
  if (detail) {
    const small = document.createElement("small");
    small.textContent = "Technikai részlet: " + detail;
    box.append(small);
  }
  host.append(box);
  return box;
}

function failure(reason, container, err) {
  const message = MESSAGES[reason] || MESSAGES.init;
  const detail = err && err.message ? String(err.message).slice(0, 160) : "";
  showSceneError(container, message, detail);
  return {
    ok: false,
    reason,
    message,
    error: err || null,
    dispose() {
      clearSceneError(container);
    }
  };
}

export async function createScene3D(options = {}) {
  const canvas = options.canvas || document.getElementById("stage");
  const container = options.container || (canvas && canvas.parentElement) || document.body;
  clearSceneError(container);
  if (!canvas) return failure("init", container, new Error("Hiányzik a vászon (canvas)."));
  if (!isWebGLAvailable()) return failure("webgl", container, null);
  let THREE;
  try {
    THREE = await import("three");
  } catch (err) {
    return failure("three", container, err);
  }
  try {
    return buildWorld(THREE, canvas, container, options);
  } catch (err) {
    return failure("init", container, err);
  }
}

function buildWorld(THREE, canvas, container, options) {
  const disposables = [];
  const track = (obj) => {
    disposables.push(obj);
    return obj;
  };
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const mod = (v, m) => ((v % m) + m) % m;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: options.antialias !== false,
    powerPreference: "high-performance"
  });
  const pixelCap = options.pixelRatioCap || 2;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelCap));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(FOG_COLOR, 1);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(FOG_COLOR, 0.018);

  const camera = new THREE.PerspectiveCamera(62, 9 / 16, 0.3, 420);
  const rig = { fov: 62, y: 4.4, z: CAM_Z, lookY: 1.2, lookZ: -12, narrow: 0 };
  camera.position.set(0, rig.y, rig.z);
  camera.lookAt(0, rig.lookY, rig.lookZ);

  const canvasTex = (w, h, draw, srgb = true) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    draw(c.getContext("2d"), w, h);
    const tex = track(new THREE.CanvasTexture(c));
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  const radialTex = (inner, outer) =>
    canvasTex(64, 64, (g, w, h) => {
      const grad = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      grad.addColorStop(0, inner);
      grad.addColorStop(1, outer);
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
    });

  const beamTex = canvasTex(64, 128, (g, w, h) => {
    const grad = g.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, "rgba(255,244,200,0.55)");
    grad.addColorStop(1, "rgba(255,244,200,0)");
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(w * 0.36, h);
    g.lineTo(w * 0.64, h);
    g.lineTo(w, 0);
    g.lineTo(0, 0);
    g.closePath();
    g.fill();
  });

  const skyTex = canvasTex(8, 256, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "#02030c");
    grad.addColorStop(0.55, "#0b0c2a");
    grad.addColorStop(0.82, "#1c1249");
    grad.addColorStop(1, "#0c0c26");
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  });
  scene.background = skyTex;

  const asphaltTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = "#23242f";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const v = 28 + Math.floor(Math.random() * 30);
      g.fillStyle = "rgba(" + v + "," + v + "," + (v + 8) + ",0.55)";
      g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
    g.strokeStyle = "rgba(10,10,16,0.35)";
    g.lineWidth = 1;
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      const y = Math.random() * h;
      g.moveTo(0, y);
      g.lineTo(w, y + rand(-10, 10));
      g.stroke();
    }
  });
  asphaltTex.wrapS = THREE.RepeatWrapping;
  asphaltTex.wrapT = THREE.RepeatWrapping;
  const ASPHALT_TILE = 8;
  asphaltTex.repeat.set(2, LENGTH / ASPHALT_TILE);

  const stripeTex = (a, b) => {
    const tex = canvasTex(128, 32, (g, w, h) => {
      g.fillStyle = a;
      g.fillRect(0, 0, w, h);
      g.fillStyle = b;
      for (let x = -h; x < w + h; x += 32) {
        g.beginPath();
        g.moveTo(x, h);
        g.lineTo(x + 16, h);
        g.lineTo(x + 16 + h, 0);
        g.lineTo(x + h, 0);
        g.closePath();
        g.fill();
      }
    });
    tex.wrapS = THREE.RepeatWrapping;
    return tex;
  };

  const bandTex = canvasTex(8, 64, (g, w, h) => {
    for (let i = 0; i < 4; i++) {
      g.fillStyle = i % 2 ? "#f4f4f4" : "#e03030";
      g.fillRect(0, (h / 4) * i, w, h / 4);
    }
  });

  const signTex = canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = "#ffd21f";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#101010";
    g.lineWidth = 8;
    g.strokeRect(4, 4, w - 8, h - 8);
    g.fillStyle = "#101010";
    g.textAlign = "center";
    g.font = "bold 62px sans-serif";
    g.fillText("ÚTZÁR", w / 2, 70);
    g.font = "bold 24px sans-serif";
    g.fillText("(nem vicc)", w / 2, 108);
  });

  const canTex = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = "#7dff2a";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#101010";
    g.fillRect(0, 0, w, 14);
    g.fillRect(0, h - 14, w, 14);
    g.fillStyle = "#101010";
    g.textAlign = "center";
    g.font = "bold 40px sans-serif";
    g.fillText("ISTI", w * 0.25, 70);
    g.fillText("ISTI", w * 0.75, 70);
    g.fillStyle = "#ff2bd6";
    g.fillRect(w * 0.45, 28, 6, 72);
  });

  const geoCache = {};
  const G = (key, make) => {
    if (!geoCache[key]) geoCache[key] = track(make());
    return geoCache[key];
  };
  const matCache = {};
  const M = (key, make) => {
    if (!matCache[key]) matCache[key] = track(make());
    return matCache[key];
  };
  const basic = (key, color, extra) => M("b:" + key, () => new THREE.MeshBasicMaterial(Object.assign({ color }, extra || {})));
  const lambert = (key, color, extra) => M("l:" + key, () => new THREE.MeshLambertMaterial(Object.assign({ color }, extra || {})));
  const glow = (key, color, map, opacity) =>
    M("g:" + key, () =>
      new THREE.MeshBasicMaterial({
        color,
        map,
        transparent: true,
        opacity: opacity === undefined ? 1 : opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );

  const haloTex = radialTex("rgba(255,255,255,1)", "rgba(255,255,255,0)");
  const haloGeo = (w, h) => G("halo:" + w + "x" + h, () => new THREE.PlaneGeometry(w, h));

  scene.add(new THREE.HemisphereLight(0x7a86ff, 0x150c24, 0.95));
  const moonLight = new THREE.DirectionalLight(0x9aa8ff, 0.55);
  moonLight.position.set(-20, 30, 10);
  scene.add(moonLight);

  const root = new THREE.Group();
  scene.add(root);

  const MIRROR_W = 320;
  const MIRROR_H = 128;
  const mirrorRT = track(
    new THREE.WebGLRenderTarget(MIRROR_W, MIRROR_H, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false
    })
  );
  const rearCam = new THREE.PerspectiveCamera(48, MIRROR_W / MIRROR_H, 0.3, 220);
  const mirrorGain = 1.25;
  const mirrorMaterial = () => {
    const m = track(new THREE.MeshBasicMaterial({ map: mirrorRT.texture, toneMapped: false, fog: false }));
    m.color.setRGB(mirrorGain, mirrorGain, mirrorGain);
    return m;
  };
  const remapUv = (geometry, u0, u1, v0, v1) => {
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i));
    }
    uv.needsUpdate = true;
    return geometry;
  };

  const road = new THREE.Mesh(
    G("road", () => new THREE.PlaneGeometry(ROAD_HALF * 2, LENGTH).rotateX(-Math.PI / 2)),
    M("road", () => new THREE.MeshLambertMaterial({ map: asphaltTex }))
  );
  road.position.set(0, 0, BEHIND - LENGTH / 2);
  root.add(road);

  const ground = new THREE.Mesh(
    G("ground", () => new THREE.PlaneGeometry(400, LENGTH + 40).rotateX(-Math.PI / 2)),
    lambert("ground", 0x0b0e1f)
  );
  ground.position.set(0, -0.03, BEHIND - LENGTH / 2);
  root.add(ground);

  const edgeGeo = G("edge", () => new THREE.PlaneGeometry(0.2, LENGTH).rotateX(-Math.PI / 2));
  const edgeMat = basic("edge", 0xe9eefc);
  [-1, 1].forEach((side) => {
    const edge = new THREE.Mesh(edgeGeo, edgeMat);
    edge.position.set(side * (ROAD_HALF - 0.45), 0.025, BEHIND - LENGTH / 2);
    root.add(edge);
  });

  const scrollers = [];
  const dummy = new THREE.Object3D();

  const makeScroller = (geometry, material, items) => {
    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    root.add(mesh);
    scrollers.push({ mesh, items });
    return mesh;
  };

  const dashItems = [];
  for (let k = 0; k < TILES; k++) {
    for (let j = 0; j < 3; j++) {
      const base = k * TILE + j * 10 + 5;
      dashItems.push({ base, x: -1.7, y: 0.026, z: 0 });
      dashItems.push({ base, x: 1.7, y: 0.026, z: 0 });
    }
  }
  makeScroller(
    G("dash", () => new THREE.PlaneGeometry(0.2, 4).rotateX(-Math.PI / 2)),
    basic("dash", 0xdfe6f5),
    dashItems
  );

  const railItems = [];
  const postItems = [];
  for (let k = 0; k < TILES; k++) {
    [-1, 1].forEach((side) => {
      railItems.push({ base: k * TILE + TILE / 2, x: side * 6.4, y: 0.72, z: 0 });
      for (let j = 0; j < 6; j++) {
        postItems.push({ base: k * TILE + j * 5 + 2.5, x: side * 6.4, y: 0.45, z: 0 });
      }
    });
  }
  makeScroller(
    G("rail", () => new THREE.BoxGeometry(0.1, 0.3, TILE - 0.15)),
    lambert("rail", 0x8a93a6, { emissive: 0x1a2038 }),
    railItems
  );
  makeScroller(
    G("post", () => new THREE.BoxGeometry(0.14, 0.9, 0.14)),
    lambert("post", 0x59607a, { emissive: 0x0e1224 }),
    postItems
  );

  const poleItems = [];
  const armItems = [];
  const headItems = [];
  const haloItems = [];
  const poolItems = [];
  for (let k = 0; k < TILES; k++) {
    [-1, 1].forEach((side, idx) => {
      const base = k * TILE + idx * (TILE / 2) + 3;
      poleItems.push({ base, x: side * 7.4, y: 4, z: 0 });
      armItems.push({ base, x: side * 6.1, y: 8, z: 0 });
      headItems.push({ base, x: side * 4.9, y: 7.9, z: 0 });
      haloItems.push({ base, x: side * 4.9, y: 7.6, z: 0.4 });
      poolItems.push({ base, x: side * 3.5, y: 0.05, z: 0 });
    });
  }
  makeScroller(
    G("pole", () => new THREE.CylinderGeometry(0.1, 0.16, 8, 8)),
    lambert("pole", 0x3a4058, { emissive: 0x0a0d1a }),
    poleItems
  );
  makeScroller(G("arm", () => new THREE.BoxGeometry(2.7, 0.12, 0.12)), lambert("pole", 0x3a4058, { emissive: 0x0a0d1a }), armItems);
  makeScroller(G("head", () => new THREE.BoxGeometry(0.95, 0.14, 0.46)), basic("lamp", 0xffe7a8), headItems);
  makeScroller(haloGeo(3.4, 3.4), glow("lamphalo", 0xffd58a, haloTex, 0.85), haloItems);
  makeScroller(
    G("pool", () => new THREE.PlaneGeometry(8, 12).rotateX(-Math.PI / 2)),
    glow("lamppool", 0xffc873, haloTex, 0.38),
    poolItems
  );

  const skyline = new THREE.Group();
  root.add(skyline);
  const hillMat = basic("hill", 0x080a1c, { fog: false });
  [
    [-150, -12, -320, 190, 60, 50],
    [20, -14, -330, 230, 48, 50],
    [170, -10, -318, 170, 64, 50]
  ].forEach((h) => {
    const hill = new THREE.Mesh(G("hill", () => new THREE.SphereGeometry(1, 20, 12)), hillMat);
    hill.position.set(h[0], h[1], h[2]);
    hill.scale.set(h[3], h[4], h[5]);
    skyline.add(hill);
  });

  const BUILDINGS = 64;
  const buildings = new THREE.InstancedMesh(
    G("bld", () => new THREE.BoxGeometry(1, 1, 1)),
    basic("bld", 0x0b0e26, { fog: false }),
    BUILDINGS
  );
  buildings.frustumCulled = false;
  const windowSpots = [];
  for (let i = 0; i < BUILDINGS; i++) {
    const w = rand(7, 17);
    const h = rand(12, 54);
    const d = rand(8, 14);
    const x = rand(-190, 190);
    const z = rand(-300, -262);
    dummy.position.set(x, h / 2 - 2, z);
    dummy.scale.set(w, h, d);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    buildings.setMatrixAt(i, dummy.matrix);
    const count = Math.min(10, Math.floor((w * h) / 90));
    for (let n = 0; n < count; n++) {
      windowSpots.push({ x: x + rand(-w / 2 + 1, w / 2 - 1), y: rand(1, h - 3) - 2, z: z + d / 2 + 0.05 });
    }
  }
  skyline.add(buildings);

  const windows = new THREE.InstancedMesh(
    G("win", () => new THREE.PlaneGeometry(0.9, 1.3)),
    basic("win", 0xffffff, { fog: false }),
    Math.max(1, windowSpots.length)
  );
  windows.frustumCulled = false;
  const winColors = [0xffd98a, 0xffc15a, 0x6ee7ff, 0xff7ad9];
  const tmpColor = new THREE.Color();
  windowSpots.forEach((s, i) => {
    dummy.position.set(s.x, s.y, s.z);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    windows.setMatrixAt(i, dummy.matrix);
    windows.setColorAt(i, tmpColor.setHex(pick(winColors)));
  });
  skyline.add(windows);

  const STARS = 220;
  const starPos = new Float32Array(STARS * 3);
  for (let i = 0; i < STARS; i++) {
    const a = rand(0, Math.PI * 2);
    const e = rand(0.18, 1.2);
    const r = 380;
    starPos[i * 3] = Math.cos(a) * Math.cos(e) * r;
    starPos[i * 3 + 1] = Math.sin(e) * r * 0.6 + 20;
    starPos[i * 3 + 2] = -Math.abs(Math.sin(a)) * Math.cos(e) * r - 40;
  }
  const starGeo = track(new THREE.BufferGeometry());
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  const stars = new THREE.Points(
    starGeo,
    track(new THREE.PointsMaterial({ color: 0xffffff, size: 1.8, sizeAttenuation: false, transparent: true, opacity: 0.8, fog: false }))
  );
  stars.frustumCulled = false;
  skyline.add(stars);

  const moon = new THREE.Mesh(
    haloGeo(46, 46),
    track(
      new THREE.MeshBasicMaterial({
        color: 0xdfe6ff,
        map: radialTex("rgba(255,255,255,1)", "rgba(255,255,255,0)"),
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        fog: false
      })
    )
  );
  moon.position.set(-95, 120, -350);
  skyline.add(moon);

  const mesh = (geometry, material, x, y, z) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x || 0, y || 0, z || 0);
    return m;
  };

  const bodyMat = (color) => lambert("body:" + color, color, { emissive: 0x0c0c14 });
  const glass = lambert("glass", 0x0e1430, { emissive: 0x070a18 });
  const tire = lambert("tire", 0x0a0a0e);

  function buildCar(o = {}) {
    const group = new THREE.Group();
    const color = o.color === undefined ? pick(CAR_COLORS) : o.color;
    const body = mesh(G("carBody", () => new THREE.BoxGeometry(1.8, 0.55, 4.2)), bodyMat(color), 0, 0.55, 0);
    const cabin = mesh(G("carCabin", () => new THREE.BoxGeometry(1.5, 0.5, 2.0)), glass, 0, 1.08, 0.25);
    group.add(body, cabin);
    const wheelGeo = G("wheel", () => new THREE.CylinderGeometry(0.36, 0.36, 0.26, 14).rotateZ(Math.PI / 2));
    [
      [-0.92, 1.35],
      [0.92, 1.35],
      [-0.92, -1.35],
      [0.92, -1.35]
    ].forEach((p) => group.add(mesh(wheelGeo, tire, p[0], 0.36, p[1])));
    const headGeo = G("head", () => new THREE.BoxGeometry(0.38, 0.18, 0.08));
    const tailGeo = G("tail", () => new THREE.BoxGeometry(0.5, 0.16, 0.08));
    const headMat = basic("headlamp", 0xfff3c4);
    const tailMat = basic("taillamp", 0xff2030);
    [-1, 1].forEach((s) => {
      group.add(mesh(headGeo, headMat, s * 0.62, 0.66, -2.12));
      group.add(mesh(tailGeo, tailMat, s * 0.6, 0.7, 2.12));
      group.add(mesh(haloGeo(0.9, 0.55), glow("tailhalo", 0xff2030, haloTex, 0.9), s * 0.6, 0.7, 2.22));
    });
    if (o.beam !== false) {
      const beam = mesh(
        G("beam", () => new THREE.PlaneGeometry(3.2, 10).rotateX(-Math.PI / 2)),
        glow("beam", 0xfff0c0, beamTex, 0.7),
        0,
        0.045,
        -7.3
      );
      group.add(beam);
    }
    group.userData.body = body;
    group.userData.baseColor = color;
    return group;
  }

  function buildPothole() {
    const group = new THREE.Group();
    const hole = mesh(G("holeDisc", () => new THREE.CircleGeometry(0.9, 22).rotateX(-Math.PI / 2)), basic("hole", 0x040408), 0, 0.036, 0);
    hole.scale.set(1.15, 1, 0.9);
    const rim = mesh(G("holeRim", () => new THREE.RingGeometry(0.88, 1.15, 22).rotateX(-Math.PI / 2)), basic("holeRim", 0x35364a), 0, 0.03, 0);
    rim.scale.set(1.15, 1, 0.9);
    const lip = mesh(
      G("holeLip", () => new THREE.RingGeometry(0.72, 0.9, 22, 1, Math.PI * 0.15, Math.PI * 0.7).rotateX(-Math.PI / 2)),
      basic("holeLip", 0x5a5c78),
      0,
      0.038,
      0
    );
    lip.scale.set(1.15, 1, 0.9);
    group.add(rim, hole, lip);
    const crackGeo = G("crack", () => new THREE.BoxGeometry(0.05, 0.01, 0.7));
    const crackMat = basic("crack", 0x14141c);
    [-0.5, 0.4, 0.9].forEach((a) => {
      const c = mesh(crackGeo, crackMat, Math.sin(a * 2) * 1.0, 0.032, Math.cos(a * 2) * 0.8);
      c.rotation.y = a * 2.2;
      group.add(c);
    });
    return group;
  }

  function buildBarrier() {
    const group = new THREE.Group();
    const legGeo = G("bLeg", () => new THREE.BoxGeometry(0.12, 0.9, 0.12));
    const legMat = lambert("bLeg", 0xdddddd, { emissive: 0x222222 });
    [-1.2, 1.2].forEach((x) => group.add(mesh(legGeo, legMat, x, 0.45, 0)));
    const stripes = stripeTex("#f4f4f4", "#e8302a");
    stripes.repeat.set(2, 1);
    const boardMat = track(new THREE.MeshLambertMaterial({ map: stripes, emissive: 0x2a1010 }));
    const boardGeo = G("bBoard", () => new THREE.BoxGeometry(3.0, 0.34, 0.1));
    group.add(mesh(boardGeo, boardMat, 0, 0.78, 0), mesh(boardGeo, boardMat, 0, 0.36, 0));
    group.add(mesh(G("bPole", () => new THREE.BoxGeometry(0.08, 0.7, 0.08)), legMat, 0, 1.25, 0));
    const signMat = track(new THREE.MeshBasicMaterial({ map: signTex }));
    group.add(mesh(G("bSign", () => new THREE.BoxGeometry(1.7, 0.85, 0.06)), signMat, 0, 1.85, 0));
    const lampGeo = G("bLamp", () => new THREE.SphereGeometry(0.14, 10, 8));
    const lampMat = basic("amber", 0xffa21a);
    const lampA = mesh(lampGeo, lampMat, -1.2, 1.08, 0);
    const lampB = mesh(lampGeo, lampMat, 1.2, 1.08, 0);
    const haloMat = glow("amberhalo", 0xffa21a, haloTex, 0.9);
    const haloA = mesh(haloGeo(1.1, 1.1), haloMat, -1.2, 1.08, 0.2);
    const haloB = mesh(haloGeo(1.1, 1.1), haloMat, 1.2, 1.08, 0.2);
    group.add(lampA, lampB, haloA, haloB);
    const phase = Math.random() * 4;
    group.userData.animate = (t) => {
      const on = Math.floor((t + phase) * 3) % 2 === 0;
      lampA.visible = on;
      haloA.visible = on;
      lampB.visible = !on;
      haloB.visible = !on;
    };
    return group;
  }

  function buildCone() {
    const group = new THREE.Group();
    group.add(mesh(G("cBase", () => new THREE.BoxGeometry(0.75, 0.07, 0.75)), lambert("cBase", 0x1a1a22), 0, 0.035, 0));
    group.add(mesh(G("cCone", () => new THREE.CylinderGeometry(0.06, 0.3, 0.9, 14)), lambert("cCone", 0xff7a1a, { emissive: 0x3a1600 }), 0, 0.52, 0));
    group.add(mesh(G("cBand", () => new THREE.CylinderGeometry(0.155, 0.2, 0.2, 14)), lambert("cBand", 0xf2f2f2, { emissive: 0x555555 }), 0, 0.62, 0));
    return group;
  }

  function buildBuoy() {
    const group = new THREE.Group();
    const pivot = new THREE.Group();
    const ballMat = track(new THREE.MeshLambertMaterial({ map: bandTex, emissive: 0x2a0c0c }));
    pivot.add(mesh(G("buoyBall", () => new THREE.SphereGeometry(0.55, 16, 12)), ballMat, 0, 0.55, 0));
    pivot.add(mesh(G("buoyRing", () => new THREE.TorusGeometry(0.56, 0.07, 8, 20).rotateX(Math.PI / 2)), lambert("buoyRing", 0x9aa0b4, { emissive: 0x20243a }), 0, 0.55, 0));
    pivot.add(mesh(G("buoyMast", () => new THREE.CylinderGeometry(0.04, 0.04, 0.55, 8)), lambert("buoyMast", 0x9aa0b4), 0, 1.3, 0));
    const lamp = mesh(G("buoyLamp", () => new THREE.SphereGeometry(0.11, 10, 8)), basic("redlamp", 0xff3040), 0, 1.63, 0);
    const halo = mesh(haloGeo(1.1, 1.1), glow("redhalo", 0xff3040, haloTex, 0.9), 0, 1.63, 0.2);
    pivot.add(lamp, halo);
    group.add(pivot);
    const phase = Math.random() * 6;
    group.userData.animate = (t) => {
      pivot.rotation.z = Math.sin(t * 1.6 + phase) * 0.08;
      pivot.rotation.x = Math.sin(t * 1.3 + phase) * 0.05;
      const on = Math.floor((t + phase) * 2.5) % 2 === 0;
      lamp.visible = on;
      halo.visible = on;
    };
    return group;
  }

  function buildCoin() {
    const group = new THREE.Group();
    const pivot = new THREE.Group();
    pivot.add(mesh(G("coinA", () => new THREE.CylinderGeometry(0.5, 0.5, 0.12, 24).rotateX(Math.PI / 2)), lambert("coinA", 0xffc400, { emissive: 0x7a5200 })));
    pivot.add(mesh(G("coinB", () => new THREE.CylinderGeometry(0.34, 0.34, 0.15, 24).rotateX(Math.PI / 2)), lambert("coinB", 0xe0a000, { emissive: 0x5a3c00 })));
    group.add(pivot);
    group.add(mesh(haloGeo(2, 2), glow("coinhalo", 0xffc400, haloTex, 0.5), 0, 1.05, 0.2));
    const phase = Math.random() * 6;
    group.userData.animate = (t, dt) => {
      pivot.rotation.y += 3 * dt;
      pivot.position.y = 1.05 + Math.sin(t * 3 + phase) * 0.12;
    };
    return group;
  }

  function buildTurbo() {
    const group = new THREE.Group();
    const pivot = new THREE.Group();
    const shape = new THREE.Shape();
    shape.moveTo(0.1, 0.55);
    shape.lineTo(-0.28, -0.05);
    shape.lineTo(-0.02, -0.05);
    shape.lineTo(-0.14, -0.55);
    shape.lineTo(0.3, 0.1);
    shape.lineTo(0.04, 0.1);
    shape.lineTo(0.1, 0.55);
    const boltGeo = G("bolt", () => new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: false }).translate(0, 0, -0.1));
    pivot.add(mesh(boltGeo, lambert("bolt", 0x37e8ff, { emissive: 0x0a6a88 }), 0, 0, 0));
    pivot.add(mesh(G("boltRing", () => new THREE.TorusGeometry(0.66, 0.05, 8, 28)), basic("boltRing", 0x37e8ff), 0, 0, 0));
    group.add(pivot);
    group.add(mesh(haloGeo(2.2, 2.2), glow("turbohalo", 0x37e8ff, haloTex, 0.5), 0, 1.1, 0.25));
    const phase = Math.random() * 6;
    group.userData.animate = (t) => {
      pivot.position.y = 1.1 + Math.sin(t * 3 + phase) * 0.12;
      pivot.rotation.y = Math.sin(t * 2 + phase) * 0.7;
    };
    return group;
  }

  function buildEnergy() {
    const group = new THREE.Group();
    const pivot = new THREE.Group();
    const canMat = track(new THREE.MeshLambertMaterial({ map: canTex, emissive: 0x1a4a08 }));
    pivot.add(mesh(G("canBody", () => new THREE.CylinderGeometry(0.28, 0.28, 0.9, 20)), canMat, 0, 0, 0));
    pivot.add(mesh(G("canLid", () => new THREE.CylinderGeometry(0.26, 0.26, 0.06, 20)), lambert("canLid", 0xdfe4ee, { emissive: 0x30343c }), 0, 0.48, 0));
    pivot.rotation.z = 0.25;
    group.add(pivot);
    group.add(mesh(haloGeo(1.9, 1.9), glow("energyhalo", 0x7dff2a, haloTex, 0.5), 0, 1.05, 0.25));
    const phase = Math.random() * 6;
    group.userData.animate = (t, dt) => {
      pivot.rotation.y += 2.4 * dt;
      pivot.position.y = 1.05 + Math.sin(t * 3 + phase) * 0.1;
    };
    return group;
  }


  const tmpV = new THREE.Vector3();
  const tmpQ = new THREE.Quaternion();

  function buildPlayerRig() {
    const carRoot = new THREE.Group();
    const shell = new THREE.Group();
    const exterior = new THREE.Group();
    const wheelsGroup = new THREE.Group();
    shell.add(exterior);
    carRoot.add(shell, wheelsGroup);

    const bodyM = track(new THREE.MeshLambertMaterial({ color: 0xff2bd6, emissive: 0x1a0418 }));
    const trimM = lambert("ptrim", 0x15161f, { emissive: 0x05060a });
    const glassM = track(new THREE.MeshLambertMaterial({ color: 0x0c1230, emissive: 0x070a1c, transparent: true, opacity: 0.78 }));
    const stripeM = basic("pstripe", 0x25f4ff);
    const headM = track(new THREE.MeshBasicMaterial({ color: 0xfff3c4 }));
    const tailM = track(new THREE.MeshBasicMaterial({ color: 0x59080f }));
    const tailHaloM = track(
      new THREE.MeshBasicMaterial({
        color: 0xff2030,
        map: haloTex,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    const beamMats = [0, 1].map(() =>
      track(
        new THREE.MeshBasicMaterial({
          color: 0xfff0c0,
          map: beamTex,
          transparent: true,
          opacity: 0.75,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      )
    );
    const box = (key, w, h, d) => G(key, () => new THREE.BoxGeometry(w, h, d));

    shell.add(mesh(box("pHood", 1.84, 0.12, 1.6), bodyM, 0, 0.84, -1.4));
    shell.add(mesh(box("pHoodStripe", 0.3, 0.012, 1.5), stripeM, 0, 0.907, -1.4));
    exterior.add(mesh(box("pLower", 1.9, 0.5, 4.4), bodyM, 0, 0.5, 0));
    exterior.add(mesh(box("pDeck", 1.84, 0.1, 1.8), bodyM, 0, 0.8, 0.3));
    exterior.add(mesh(box("pTrunk", 1.84, 0.14, 1.05), bodyM, 0, 0.84, 1.65));
    exterior.add(mesh(box("pTrunkStripe", 0.3, 0.012, 0.95), stripeM, 0, 0.917, 1.65));
    exterior.add(mesh(box("pRoof", 1.5, 0.06, 1.1), bodyM, 0, 1.45, 0.3));
    exterior.add(mesh(box("pRoofStripe", 0.3, 0.012, 1.0), stripeM, 0, 1.485, 0.3));
    exterior.add(mesh(box("pSkirt", 0.05, 0.12, 3.2), trimM, -0.96, 0.3, 0));
    exterior.add(mesh(box("pSkirt", 0.05, 0.12, 3.2), trimM, 0.96, 0.3, 0));
    exterior.add(mesh(box("pBumpF", 1.9, 0.18, 0.12), trimM, 0, 0.42, -2.2));
    exterior.add(mesh(box("pBumpR", 1.9, 0.18, 0.12), trimM, 0, 0.45, 2.2));

    const windshield = mesh(box("pWind", 1.42, 0.03, 0.8), glassM, 0, 1.15, -0.5);
    windshield.rotation.x = -0.9;
    const rearGlass = mesh(box("pWind", 1.42, 0.03, 0.8), glassM, 0, 1.15, 1.1);
    rearGlass.rotation.x = 0.9;
    exterior.add(windshield, rearGlass);
    [-1, 1].forEach((s) => {
      exterior.add(mesh(box("pSideGlass", 0.03, 0.38, 1.1), glassM, s * 0.76, 1.12, 0.3));
      const a = mesh(box("pAPillar", 0.05, 0.05, 0.84), bodyM, s * 0.73, 1.15, -0.5);
      a.rotation.x = -0.9;
      const c = mesh(box("pAPillar", 0.07, 0.05, 0.84), bodyM, s * 0.73, 1.15, 1.1);
      c.rotation.x = 0.9;
      exterior.add(a, c);
      exterior.add(mesh(box("pBPillar", 0.07, 0.62, 0.07), bodyM, s * 0.76, 1.15, 0.3));
      exterior.add(mesh(box("pMirrorHousing", 0.14, 0.1, 0.2), bodyM, s * 1.02, 1.0, -0.5));
      exterior.add(mesh(box("pHead", 0.4, 0.16, 0.08), headM, s * 0.62, 0.68, -2.2));
      exterior.add(mesh(box("pTail", 0.55, 0.14, 0.08), tailM, s * 0.62, 0.7, 2.2));
    });
    const tailHalos = [-1, 1].map((s) => {
      const h = mesh(haloGeo(1.2, 0.7), tailHaloM, s * 0.62, 0.7, 2.3);
      exterior.add(h);
      return h;
    });

    [0, 1].forEach((i) => {
      const s = i ? 1 : -1;
      const beam = mesh(G("pBeam", () => new THREE.PlaneGeometry(2.4, 14).rotateX(-Math.PI / 2)), beamMats[i], s * 0.62, 0.045, -9.3);
      beam.rotation.y = -s * 0.035;
      carRoot.add(beam);
    });

    const tireGeo = G("pTire", () => new THREE.CylinderGeometry(0.36, 0.36, 0.26, 16).rotateZ(Math.PI / 2));
    const rimGeo = G("pRim", () => new THREE.CylinderGeometry(0.22, 0.22, 0.27, 12).rotateZ(Math.PI / 2));
    const barA = box("pBarA", 0.285, 0.4, 0.05);
    const barB = box("pBarB", 0.285, 0.05, 0.4);
    const rimM = lambert("prim", 0xb9bfd2, { emissive: 0x20243a });
    const barM = lambert("pbar", 0x2a2c3a);
    const wheels = [];
    [
      [-0.92, -1.4, true],
      [0.92, -1.4, true],
      [-0.92, 1.4, false],
      [0.92, 1.4, false]
    ].forEach((w) => {
      const pivot = new THREE.Group();
      pivot.position.set(w[0], 0.36, w[1]);
      const spin = new THREE.Group();
      spin.add(mesh(tireGeo, tire), mesh(rimGeo, rimM), mesh(barA, barM), mesh(barB, barM));
      pivot.add(spin);
      wheelsGroup.add(pivot);
      wheels.push({ pivot, spin, front: w[2] });
    });

    const cockpit = new THREE.Group();
    cockpit.name = "cockpit";
    cockpit.visible = false;
    shell.add(cockpit);
    const inM = track(new THREE.MeshLambertMaterial({ color: 0x14151f, emissive: 0x08090f, fog: false }));
    const dashM = track(new THREE.MeshLambertMaterial({ color: 0x1c1d2b, emissive: 0x0a0b14, fog: false }));
    const cb = (key, w, h, d, m, x, y, z, rx) => {
      const part = mesh(box(key, w, h, d), m, x, y, z);
      if (rx) part.rotation.x = rx;
      cockpit.add(part);
      return part;
    };
    cb("kDash", 1.78, 0.16, 0.6, dashM, 0, 0.86, -0.55);
    cb("kVisor", 0.64, 0.04, 0.16, inM, -0.4, 1.17, -0.46);
    cb("kConsole", 0.3, 0.3, 0.9, inM, 0, 0.7, -0.1);
    cb("kFloor", 1.7, 0.03, 2.2, inM, 0, 0.38, 0.1);
    cb("kHeadliner", 1.5, 0.03, 1.15, inM, 0, 1.425, 0.33);
    cb("kHeader", 1.5, 0.04, 0.06, inM, 0, 1.455, -0.25);
    cb("kShelf", 1.7, 0.04, 0.5, inM, 0, 0.88, 1.05);
    cb("kGlowStrip", 1.7, 0.012, 0.02, basic("kglow", 0x35f0ff, { fog: false }), 0, 0.945, -0.27);
    [-1, 1].forEach((s) => {
      cb("kDoor", 0.08, 0.4, 1.7, inM, s * 0.9, 0.78, 0.25);
      cb("kSill", 0.14, 0.05, 1.7, dashM, s * 0.86, 0.99, 0.25);
      cb("kAPillar", 0.045, 0.05, 0.84, inM, s * 0.73, 1.15, -0.5, -0.9);
    });

    const displayCanvas = document.createElement("canvas");
    displayCanvas.width = 512;
    displayCanvas.height = 192;
    const displayCtx = displayCanvas.getContext("2d");
    const displayTex = track(new THREE.CanvasTexture(displayCanvas));
    displayTex.colorSpace = THREE.SRGBColorSpace;
    const display = mesh(
      G("kDisplay", () => new THREE.PlaneGeometry(0.56, 0.21)),
      track(new THREE.MeshBasicMaterial({ map: displayTex, fog: false })),
      -0.4,
      1.04,
      -0.42
    );
    display.rotation.x = -0.5;
    display.name = "cockpitDisplay";
    cockpit.add(display);

    const wheelTilt = new THREE.Group();
    wheelTilt.position.set(-0.4, 0.93, -0.1);
    wheelTilt.rotation.x = -0.45;
    const wheelSpin = new THREE.Group();
    wheelSpin.name = "steeringWheel";
    wheelSpin.add(mesh(G("kRim", () => new THREE.TorusGeometry(0.17, 0.017, 8, 28)), inM, 0, 0, 0));
    wheelSpin.add(mesh(G("kHub", () => new THREE.CylinderGeometry(0.04, 0.04, 0.03, 12).rotateX(Math.PI / 2)), dashM, 0, 0, 0));
    wheelSpin.add(mesh(G("kSpokeH", () => new THREE.BoxGeometry(0.3, 0.025, 0.02)), inM, 0, 0, 0));
    wheelSpin.add(mesh(G("kSpokeV", () => new THREE.BoxGeometry(0.025, 0.17, 0.02)), inM, 0, -0.085, 0));
    wheelSpin.add(mesh(G("kMark", () => new THREE.BoxGeometry(0.035, 0.03, 0.025)), basic("kmark", 0xffd21f, { fog: false }), 0, 0.17, 0));
    wheelTilt.add(wheelSpin);
    cockpit.add(wheelTilt);
    const column = mesh(G("kColumn", () => new THREE.CylinderGeometry(0.025, 0.025, 0.4, 8)), inM, -0.4, 0.82, -0.3);
    column.rotation.x = 1.15;
    cockpit.add(column);

    const makeMirror = (name, w, h, x, y, z, ry, rx, crop) => {
      const frame = mesh(G("kmf:" + name, () => new THREE.BoxGeometry(w + 0.04, h + 0.04, 0.035)), inM, x, y, z);
      frame.rotation.set(rx || 0, ry || 0, 0);
      frame.name = name + "Frame";
      const glassMesh = mesh(
        G("kmg:" + name, () => remapUv(new THREE.PlaneGeometry(w, h), crop[0], crop[1], crop[2], crop[3])),
        mirrorMaterial(),
        0,
        0,
        0.02
      );
      glassMesh.name = name;
      frame.add(glassMesh);
      cockpit.add(frame);
      return glassMesh;
    };
    const mirrors = {
      center: makeMirror("mirrorCenter", 0.42, 0.1, -0.02, 1.37, -0.22, 0, 0.12, [1, 0, 0.2, 0.8]),
      left: makeMirror("mirrorLeft", 0.2, 0.13, -1.03, 0.98, -0.52, 0.55, 0, [1, 0.38, 0, 1]),
      right: makeMirror("mirrorRight", 0.2, 0.13, 1.03, 0.98, -0.52, -0.9, 0, [0.62, 0, 0, 1])
    };

    const eye = new THREE.Object3D();
    eye.position.set(-0.4, 1.22, 0.15);
    eye.rotation.x = -0.04;
    cockpit.add(eye);

    return {
      root: carRoot,
      shell,
      exterior,
      wheelsGroup,
      wheels,
      cockpit,
      eye,
      wheelSpin,
      mirrors,
      display,
      displayCanvas,
      displayCtx,
      displayTex,
      bodyM,
      headM,
      tailM,
      tailHaloM,
      tailHalos,
      beamMats
    };
  }

  const BUILDERS = {
    car: buildCar,
    pothole: buildPothole,
    barrier: buildBarrier,
    cone: buildCone,
    buoy: buildBuoy,
    coin: buildCoin,
    turbo: buildTurbo,
    energy: buildEnergy
  };

  const factories = {
    createTrafficCar: (color, opts) => buildCar(Object.assign({ color }, opts || {})),
    createPlayerCar: buildPlayerRig,
    createPothole: buildPothole,
    createBarrier: buildBarrier,
    createCone: buildCone,
    createBuoy: buildBuoy,
    createCoin: buildCoin,
    createTurbo: buildTurbo,
    createEnergyDrink: buildEnergy
  };

  const pools = {};
  SCENE3D.KINDS.forEach((k) => {
    pools[k] = [];
  });
  const entities = [];
  let nextId = 1;
  let time = 0;
  let dist = 0;
  let lost = false;
  let running = false;
  let rafId = 0;
  let lastTs = 0;
  let camX = 0;
  let targetX = 0;
  let shakeAmp = 0;
  let disposed = false;
  let needsScroll = true;

  const rig3 = buildPlayerRig();
  root.add(rig3.root);
  rig3.root.position.set(0, 0, 0);

  const ps = { x: 0, speed: null, steer: 0, braking: 0, roll: null, pitch: null, hitFlash: 0, serious: false };
  const pm = { prevX: 0, vx: 0, steer: 0, brake: 0, by: 0, bv: 0, sp: 0, sv: 0, rk: 0, rv: 0, flash: 0, seriousApplied: null };
  let view = "chase";

  function setPlayerState(next) {
    if (!next || typeof next !== "object") return;
    if (Number.isFinite(next.x)) {
      ps.x = next.x;
      targetX = clamp(next.x, -6, 6);
    }
    if (next.speed !== undefined) ps.speed = Number.isFinite(next.speed) ? next.speed : null;
    if (Number.isFinite(next.steer)) ps.steer = clamp(next.steer, -1, 1);
    if (next.braking !== undefined) ps.braking = typeof next.braking === "number" ? clamp(next.braking, 0, 1) : next.braking ? 1 : 0;
    if (next.roll !== undefined) ps.roll = Number.isFinite(next.roll) ? next.roll : null;
    if (next.pitch !== undefined) ps.pitch = Number.isFinite(next.pitch) ? next.pitch : null;
    if (Number.isFinite(next.hitFlash)) {
      const f = clamp(next.hitFlash, 0, 1);
      if (f > ps.hitFlash + 0.3) bump(0.8);
      ps.hitFlash = f;
    }
    if (next.serious !== undefined) ps.serious = !!next.serious;
  }

  function bump(strength) {
    const s = clamp(Number(strength) || 0, 0, 2);
    shakeAmp = Math.max(shakeAmp, s * 0.25);
    pm.bv -= s * 1.6;
    pm.sv += s * 0.9;
    pm.rv += (Math.random() < 0.5 ? -1 : 1) * s * 0.7;
  }

  function springStep(pos, vel, k, c, dt) {
    const nv = vel + (-k * pos - c * vel) * dt;
    return [pos + nv * dt, nv];
  }

  function playerUpdate(step, worldSpeed) {
    const spd = ps.speed === null ? worldSpeed : ps.speed;
    const vx = step > 0 ? (ps.x - pm.prevX) / step : 0;
    pm.prevX = ps.x;
    pm.vx += (vx - pm.vx) * (1 - Math.exp(-12 * step));
    pm.steer += (ps.steer - pm.steer) * (1 - Math.exp(-14 * step));
    pm.brake += (ps.braking - pm.brake) * (1 - Math.exp(-16 * step));
    [pm.by, pm.bv] = springStep(pm.by, pm.bv, 120, 11, step);
    [pm.sp, pm.sv] = springStep(pm.sp, pm.sv, 80, 8, step);
    [pm.rk, pm.rv] = springStep(pm.rk, pm.rv, 70, 7, step);
    const roll = ps.roll !== null ? ps.roll : clamp(pm.vx * 0.022, -0.12, 0.12);
    const pitch = ps.pitch !== null ? ps.pitch : pm.brake * 0.04;
    const vib = clamp(spd / 40, 0, 1) * 0.004 * Math.sin(time * 55);
    rig3.shell.position.y = pm.by + vib;
    rig3.shell.rotation.x = pitch + pm.sp;
    rig3.shell.rotation.z = roll + pm.rk;
    rig3.root.position.x = ps.x;
    rig3.root.rotation.y = -pm.steer * 0.14;
    const spin = (spd * step) / 0.36;
    rig3.wheels.forEach((w) => {
      w.spin.rotation.x -= spin;
      if (w.front) w.pivot.rotation.y = -pm.steer * 0.5;
    });
    rig3.wheelSpin.rotation.z = -pm.steer * 1.6;
    const fl = ps.hitFlash;
    if (fl > 0 || pm.flash > 0) rig3.bodyM.emissive.setRGB(0.1 + fl * 0.9, 0.02 + fl * 0.15, 0.1 + fl * 0.2);
    pm.flash = fl;
    const b = pm.brake;
    rig3.tailM.color.setRGB(0.35 + 0.65 * b, 0.03 + 0.1 * b, 0.05 + 0.1 * b);
    rig3.tailHaloM.opacity = 0.35 + 0.65 * b;
    const hs = 1 + 0.6 * b;
    rig3.tailHalos.forEach((h) => h.scale.set(hs, hs, 1));
    if (pm.seriousApplied !== ps.serious) {
      pm.seriousApplied = ps.serious;
      rig3.headM.color.setHex(ps.serious ? 0xdfeaff : 0xfff3c4);
      rig3.beamMats.forEach((m) => m.color.setHex(ps.serious ? 0xcfe4ff : 0xfff0c0));
    }
  }

  const tele = { speedKmh: 0, radioText: "", serious: false, rage: 0 };
  let teleKey = "";
  let teleDraws = 0;

  function drawTelemetry() {
    const g = rig3.displayCtx;
    const w = rig3.displayCanvas.width;
    const h = rig3.displayCanvas.height;
    const cyan = "#35f0ff";
    const ice = "#7fe9ff";
    const frame = tele.serious ? ice : tele.rage > 0.66 ? "#ff3040" : cyan;
    const digits = tele.serious ? "#e8fbff" : cyan;
    g.fillStyle = "#04070d";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = frame;
    g.lineWidth = 4;
    g.strokeRect(3, 3, w - 6, h - 6);
    g.textBaseline = "alphabetic";
    g.fillStyle = digits;
    g.textAlign = "right";
    g.font = "bold 104px monospace";
    g.fillText(String(tele.speedKmh), 300, 112);
    g.textAlign = "left";
    g.font = "bold 30px monospace";
    g.fillText("km/h", 312, 112);
    g.font = "bold 22px monospace";
    g.fillStyle = tele.serious ? ice : "#ffd27a";
    g.fillText(tele.serious ? "KOMOLY MÓD" : "MC ISTI", 312, 52);
    g.fillStyle = "#1c2236";
    g.fillRect(24, 132, 120, 14);
    g.fillStyle = tele.rage > 0.66 ? "#ff3040" : tele.rage > 0.33 ? "#ffb020" : "#39ff14";
    g.fillRect(24, 132, 120 * tele.rage, 14);
    g.fillStyle = "#a9a0cc";
    g.font = "16px monospace";
    g.fillText("IDEG", 152, 145);
    g.fillStyle = "#39ff14";
    g.font = "bold 24px monospace";
    let text = "♪ " + (tele.radioText || "rádió kikapcsolva");
    const max = w - 48;
    if (g.measureText(text).width > max) {
      while (text.length > 4 && g.measureText(text + "…").width > max) text = text.slice(0, -1);
      text += "…";
    }
    g.fillText(text, 24, 178);
    rig3.displayTex.needsUpdate = true;
    teleDraws++;
  }

  function setCockpitTelemetry(next) {
    if (next && typeof next === "object") {
      if (Number.isFinite(next.speedKmh)) tele.speedKmh = clamp(Math.round(next.speedKmh), 0, 999);
      if (typeof next.radioText === "string") tele.radioText = next.radioText;
      if (next.serious !== undefined) tele.serious = !!next.serious;
      if (Number.isFinite(next.rage)) tele.rage = clamp(Math.round(next.rage * 20) / 20, 0, 1);
    }
    const key = tele.speedKmh + "|" + tele.radioText + "|" + (tele.serious ? 1 : 0) + "|" + tele.rage;
    if (key === teleKey) return false;
    teleKey = key;
    drawTelemetry();
    return true;
  }

  function baseFov() {
    return (view === "cockpit" ? 68 : 62) + rig.narrow * 55;
  }

  function setView(mode) {
    const next = mode === "cockpit" ? "cockpit" : "chase";
    view = next;
    const inside = next === "cockpit";
    rig3.cockpit.visible = inside;
    rig3.exterior.visible = !inside;
    rig3.wheelsGroup.visible = !inside;
    camera.near = inside ? 0.12 : 0.3;
    rig.fov = baseFov();
    camera.fov = rig.fov;
    camera.updateProjectionMatrix();
    return view;
  }

  setCockpitTelemetry({});

  const hudScene = new THREE.Scene();
  const hudCam = new THREE.OrthographicCamera(0, 100, 100, 0, -10, 10);
  const hudMirrorMesh = mesh(
    track(remapUv(new THREE.PlaneGeometry(1, 1), 1, 0, 0, 1)),
    (() => {
      const m = track(new THREE.MeshBasicMaterial({ map: mirrorRT.texture, toneMapped: false, depthTest: false, depthWrite: false, fog: false }));
      m.color.setRGB(mirrorGain, mirrorGain, mirrorGain);
      return m;
    })()
  );
  hudMirrorMesh.name = "hudMirror";
  hudMirrorMesh.renderOrder = 2;
  const hudFrameMesh = mesh(
    track(new THREE.PlaneGeometry(1, 1)),
    track(new THREE.MeshBasicMaterial({ color: 0x35f0ff, toneMapped: false, depthTest: false, depthWrite: false, fog: false }))
  );
  hudFrameMesh.name = "hudMirrorFrame";
  hudFrameMesh.renderOrder = 1;
  hudScene.add(hudFrameMesh, hudMirrorMesh);
  let hudMirrorOn = options.hudMirror !== false;
  let cssW = 2;
  let cssH = 2;
  let rearPasses = 0;
  const hudTop = options.hudMirrorTop === undefined ? 8 : options.hudMirrorTop;

  function layoutHud(w, h) {
    const mw = Math.round(clamp(w * 0.4, 110, 240));
    const mh = Math.round(mw * (MIRROR_H / MIRROR_W));
    hudCam.left = 0;
    hudCam.right = w;
    hudCam.top = h;
    hudCam.bottom = 0;
    hudCam.updateProjectionMatrix();
    const cy = h - hudTop - mh / 2;
    hudMirrorMesh.scale.set(mw, mh, 1);
    hudMirrorMesh.position.set(w / 2, cy, 0);
    hudFrameMesh.scale.set(mw + 6, mh + 6, 1);
    hudFrameMesh.position.set(w / 2, cy, -1);
  }

  function renderMirrors() {
    rearPasses++;
    rig3.root.visible = false;
    tgRig.group.visible = tailgaterVisibleRear();
    try {
      rearCam.position.set(ps.x, 1.3, REAR_CAM_Z);
      rearCam.lookAt(ps.x, 1.0, 60);
      renderer.setRenderTarget(mirrorRT);
      renderer.render(scene, rearCam);
    } finally {
      renderer.setRenderTarget(null);
      rig3.root.visible = true;
      tgRig.group.visible = false;
    }
  }

  const tgRig = buildTailgater();
  const tg = {
    active: false,
    laneX: 0,
    zOffset: TAILGATER_BOUNDS.defaultZOffset,
    flash: 0,
    speed: 0,
    curX: 0,
    curZ: TAILGATER_BOUNDS.defaultZOffset,
    passing: false,
    spin: 0
  };
  scene.add(tgRig.group);

  function buildTailgater() {
    const group = new THREE.Group();
    group.name = "tailgater";
    group.visible = false;
    const bodyM = track(new THREE.MeshLambertMaterial({ color: 0x0b0c14, emissive: 0x05060c }));
    const trimM = track(new THREE.MeshLambertMaterial({ color: 0x1a1c2a, emissive: 0x08090f }));
    const glassM = track(new THREE.MeshLambertMaterial({ color: 0x05060d, emissive: 0x020308 }));
    const highM = track(new THREE.MeshLambertMaterial({ color: 0x3a3c48, emissive: 0x1e2028, emissiveIntensity: 0.6 }));
    const lowM = track(new THREE.MeshLambertMaterial({ color: 0x4a4c58, emissive: 0x24262e, emissiveIntensity: 0.6 }));
    const glareTex = canvasTex(128, 128, (g, w, h) => {
      const rg = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      rg.addColorStop(0, "rgba(255,255,255,1)");
      rg.addColorStop(0.18, "rgba(214,234,255,0.75)");
      rg.addColorStop(0.5, "rgba(150,190,255,0.18)");
      rg.addColorStop(1, "rgba(150,190,255,0)");
      g.fillStyle = rg;
      g.fillRect(0, 0, w, h);
      const sg = g.createLinearGradient(0, 0, w, 0);
      sg.addColorStop(0, "rgba(190,220,255,0)");
      sg.addColorStop(0.5, "rgba(235,246,255,0.9)");
      sg.addColorStop(1, "rgba(190,220,255,0)");
      g.fillStyle = sg;
      g.fillRect(0, h / 2 - 3, w, 6);
    });
    const glareM = track(new THREE.SpriteMaterial({
      color: 0xd8ecff,
      map: glareTex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false
    }));
    const haloM = track(new THREE.MeshBasicMaterial({
      color: 0xfff2c8,
      map: haloTex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false
    }));
    const beamM = track(new THREE.MeshBasicMaterial({
      color: 0xfff2c8,
      map: beamTex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false
    }));
    const add = (w, h, d, mat, x, y, z, name) => {
      const m = mesh(G("tg:" + w + "x" + h + "x" + d, () => new THREE.BoxGeometry(w, h, d)), mat, x, y, z);
      if (name) m.name = name;
      group.add(m);
      return m;
    };
    add(2.0, 0.62, 4.6, bodyM, 0, 0.61, 0, "tgLower");
    add(1.9, 0.1, 1.5, bodyM, 0, 0.97, -1.5, "tgHood");
    add(1.9, 0.1, 2.4, bodyM, 0, 0.97, 0.4, "tgDeck");
    const wind = add(1.55, 0.03, 0.85, glassM, 0, 1.3, -0.55, "tgWindshield");
    wind.rotation.x = -0.95;
    add(1.7, 0.08, 1.7, bodyM, 0, 1.65, 0.55, "tgRoof");
    add(0.07, 0.62, 0.07, bodyM, -0.8, 1.3, -0.95);
    add(0.07, 0.62, 0.07, bodyM, 0.8, 1.3, -0.95);
    add(0.04, 0.4, 1.5, glassM, -0.97, 1.3, 0.4);
    add(0.04, 0.4, 1.5, glassM, 0.97, 1.3, 0.4);
    add(1.9, 0.2, 0.18, trimM, 0, 0.36, -2.3, "tgBumper");
    add(1.1, 0.26, 0.06, glassM, 0, 0.66, -2.31, "tgGrille");
    for (let i = -1; i <= 1; i++) add(0.3, 0.035, 0.07, trimM, i * 0.34, 0.66, -2.34);
    add(0.5, 0.14, 0.04, trimM, 0, 0.42, -2.42, "tgPlate");
    const lamps = [];
    [-1, 1].forEach((side) => {
      const high = add(0.36, 0.16, 0.06, highM, side * 0.74, 0.82, -2.31, "tgHigh");
      const low = add(0.26, 0.12, 0.06, lowM, side * 0.74, 0.62, -2.31, "tgLow");
      const halo = mesh(haloGeo(2.4, 1.6), haloM, side * 0.74, 0.74, -2.5);
      halo.rotation.y = Math.PI;
      halo.name = "tgHalo";
      group.add(halo);
      const glare = new THREE.Sprite(glareM);
      glare.name = "tgGlare";
      glare.position.set(side * 0.74, 0.76, -2.45);
      glare.visible = false;
      group.add(glare);
      lamps.push({ high, low, halo, glare });
    });
    const beams = [-1, 1].map((side) => {
      const b = mesh(G("tg:beam", () => new THREE.PlaneGeometry(3.0, 9).rotateX(-Math.PI / 2)), beamM, side * 0.74, 0.045, -6.9);
      b.name = "tgBeam";
      group.add(b);
      return b;
    });
    const tireGeo = G("tg:tire", () => new THREE.CylinderGeometry(0.4, 0.4, 0.3, 18).rotateZ(Math.PI / 2));
    const rimGeo = G("tg:rim", () => new THREE.CylinderGeometry(0.24, 0.24, 0.32, 10).rotateZ(Math.PI / 2));
    const barGeo = G("tg:bar", () => new THREE.BoxGeometry(0.34, 0.07, 0.42));
    const spinners = [];
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
      const pivot = new THREE.Group();
      pivot.position.set(sx * 1.02, 0.4, sz * 1.5);
      const spin = new THREE.Group();
      spin.add(mesh(tireGeo, tire));
      spin.add(mesh(rimGeo, trimM));
      spin.add(mesh(barGeo, bodyM));
      const cross = mesh(barGeo, bodyM);
      cross.rotation.x = Math.PI / 2;
      spin.add(cross);
      pivot.add(spin);
      group.add(pivot);
      spinners.push(spin);
    });
    return { group, lamps, beams, spinners, highM, lowM, haloM, beamM, glareM, glareTex };
  }

  const cockpitGlow = buildCockpitGlow();
  applyTailgaterLight();

  function buildCockpitGlow() {
    const glowM = track(new THREE.MeshBasicMaterial({
      color: 0xbfdcff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      toneMapped: false
    }));
    const roof = mesh(G("tg:roofGlow", () => new THREE.PlaneGeometry(1.4, 1.05).rotateX(Math.PI / 2)), glowM, 0, 1.405, 0.33);
    roof.name = "tgRoofGlow";
    roof.visible = false;
    rig3.cockpit.add(roof);
    const frame = rig3.mirrors.center.parent;
    const bars = [];
    [[0.46, 0.02, 0, 0.06], [0.46, 0.02, 0, -0.06], [0.02, 0.1, -0.22, 0], [0.02, 0.1, 0.22, 0]].forEach((b) => {
      const bar = mesh(G("tg:bar" + b[0] + "x" + b[1], () => new THREE.PlaneGeometry(b[0], b[1])), glowM, b[2], b[3], 0.019);
      bar.name = "tgMirrorGlow";
      bar.visible = false;
      frame.add(bar);
      bars.push(bar);
    });
    return { glowM, roof, bars };
  }

  function tailgaterLevel() {
    return tg.active ? tg.flash : 0;
  }

  function applyTailgaterLight() {
    const level = tailgaterLevel();
    const lit = level > 0.003;
    const e = 0.12 + level * 0.68;
    tgRig.highM.emissive.setRGB(e * 0.9, e * 0.97, e * 1.1);
    tgRig.lowM.emissive.setRGB(e * 0.85, e * 0.93, e * 1.08);
    tgRig.highM.emissiveIntensity = 0.6 + level * 2.4;
    tgRig.lowM.emissiveIntensity = 0.6 + level * 2.0;
    tgRig.haloM.opacity = level * 0.55;
    tgRig.beamM.opacity = level * 0.5;
    tgRig.glareM.opacity = level * 0.95;
    const gs = 0.7 + level * 2.3;
    for (let i = 0; i < tgRig.lamps.length; i++) {
      const lamp = tgRig.lamps[i];
      lamp.glare.visible = lit;
      lamp.glare.scale.set(gs, gs, 1);
      lamp.halo.visible = lit;
    }
    for (let i = 0; i < tgRig.beams.length; i++) tgRig.beams[i].visible = lit;
    const cg = level * 0.4;
    cockpitGlow.glowM.opacity = cg;
    cockpitGlow.roof.visible = cg > 0.003;
    for (let i = 0; i < cockpitGlow.bars.length; i++) cockpitGlow.bars[i].visible = cg > 0.003;
  }

  function tailgaterMinZ() {
    return tg.passing ? TAILGATER_BOUNDS.passingMinZOffset : TAILGATER_BOUNDS.minZOffset;
  }

  function tailgaterVisibleRear() {
    return tg.active && tg.curZ - TAILGATER_FRONT > REAR_CAM_Z + 0.05;
  }

  function tailgaterVisibleMain() {
    return tg.active && tg.passing && tg.curZ + TAILGATER_FRONT + 0.4 < camera.position.z;
  }

  function applyTailgaterPose() {
    tgRig.group.position.set(tg.curX, 0, tg.curZ);
  }

  function setTailgaterState(next) {
    const n = next || {};
    const was = tg.active;
    if (n.active !== undefined) tg.active = !!n.active;
    if (n.passing !== undefined) tg.passing = !!n.passing;
    if (n.laneX !== undefined) tg.laneX = clamp(Number(n.laneX) || 0, -6, 6);
    if (n.zOffset !== undefined) {
      tg.zOffset = Number.isFinite(Number(n.zOffset)) ? Number(n.zOffset) : TAILGATER_BOUNDS.defaultZOffset;
    }
    tg.zOffset = clamp(tg.zOffset, tailgaterMinZ(), TAILGATER_BOUNDS.maxZOffset);
    if (!tg.passing) tg.curZ = Math.max(tg.curZ, TAILGATER_BOUNDS.minZOffset);
    if (n.flashLevel !== undefined) tg.flash = clamp(Number(n.flashLevel) || 0, 0, 1);
    if (n.speed !== undefined) tg.speed = Math.max(0, Number(n.speed) || 0);
    if (tg.active && !was) {
      tg.curX = tg.laneX;
      tg.curZ = tg.zOffset;
    }
    if (!tg.active) {
      tg.flash = 0;
      tgRig.group.visible = false;
    }
    applyTailgaterPose();
    applyTailgaterLight();
    return tailgaterSnapshot();
  }

  function tailgaterSnapshot() {
    return {
      active: tg.active,
      laneX: tg.laneX,
      zOffset: tg.zOffset,
      flashLevel: tg.flash,
      speed: tg.speed,
      passing: tg.passing,
      x: tg.curX,
      z: tg.curZ,
      frontZ: tg.curZ - TAILGATER_FRONT
    };
  }

  function tailgaterUpdate(step, v) {
    if (!tg.active) return;
    const k = 1 - Math.exp(-5 * step);
    tg.curX += (tg.laneX - tg.curX) * k;
    tg.curZ += (tg.zOffset - tg.curZ) * k;
    tg.curZ = Math.max(tg.curZ, tailgaterMinZ());
    applyTailgaterPose();
    const w = (tg.speed > 0 ? tg.speed : v) / 0.4;
    tg.spin = mod(tg.spin + w * step, Math.PI * 2);
    for (let i = 0; i < tgRig.spinners.length; i++) tgRig.spinners[i].rotation.x = tg.spin;
    applyTailgaterLight();
  }

  function spawn(kind, lane, z, o = {}) {
    const build = BUILDERS[kind];
    if (!build || disposed) return null;
    let model = pools[kind].pop();
    if (!model) {
      model = build(o);
      model.userData.kind = kind;
      root.add(model);
    }
    if (kind === "car" && model.userData.body) {
      const color = o.color === undefined ? pick(CAR_COLORS) : o.color;
      model.userData.body.material = bodyMat(color);
    }
    const x = typeof lane === "number" && lane >= 0 && lane < LANE_X.length && Number.isInteger(lane) ? LANE_X[lane] : Number(o.x) || 0;
    const entity = {
      id: nextId++,
      kind,
      lane: Number.isInteger(lane) ? lane : -1,
      x,
      z: z === undefined ? SPAWN_Z : z,
      ownSpeed: o.ownSpeed || 0,
      size: SIZES[kind],
      active: true,
      mesh: model,
      data: o.data || null
    };
    model.visible = true;
    model.rotation.set(0, kind === "pothole" ? rand(0, Math.PI) : o.oncoming ? Math.PI : 0, 0);
    model.position.set(x, 0, entity.z);
    entities.push(entity);
    return entity;
  }

  function despawn(entity) {
    if (!entity || !entity.active) return;
    entity.active = false;
    entity.mesh.visible = false;
    pools[entity.kind].push(entity.mesh);
    const idx = entities.indexOf(entity);
    if (idx >= 0) entities.splice(idx, 1);
  }

  function clearEntities() {
    for (let i = entities.length - 1; i >= 0; i--) despawn(entities[i]);
  }

  function applyScroll() {
    for (let s = 0; s < scrollers.length; s++) {
      const sc = scrollers[s];
      for (let i = 0; i < sc.items.length; i++) {
        const it = sc.items[i];
        dummy.position.set(it.x, it.y, BEHIND - LENGTH + mod(it.base + dist, LENGTH) + it.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        sc.mesh.setMatrixAt(i, dummy.matrix);
      }
      sc.mesh.instanceMatrix.needsUpdate = true;
    }
    asphaltTex.offset.y = mod(dist / ASPHALT_TILE, 1);
  }

  function update(dt, speed) {
    if (disposed) return;
    const step = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05);
    const v = Number.isFinite(speed) ? speed : 0;
    time += step;
    if (v !== 0 || needsScroll) {
      dist += v * step;
      applyScroll();
      needsScroll = false;
    }
    for (let i = entities.length - 1; i >= 0; i--) {
      const e = entities[i];
      e.z += (v - e.ownSpeed) * step;
      e.mesh.position.z = e.z;
      const anim = e.mesh.userData.animate;
      if (anim) anim(time, step);
      if (e.z > RECYCLE_Z + e.size.l / 2) {
        despawn(e);
        if (typeof options.onRecycle === "function") options.onRecycle(e);
      }
    }
    playerUpdate(step, v);
    tailgaterUpdate(step, v);
    const k = 1 - Math.exp(-6 * step);
    camX += (targetX * 0.45 - camX) * k;
    shakeAmp *= Math.exp(-7 * step);
    const sx = shakeAmp > 0.002 ? (Math.random() - 0.5) * shakeAmp : 0;
    const sy = shakeAmp > 0.002 ? (Math.random() - 0.5) * shakeAmp : 0;
    if (view === "cockpit") {
      rig3.root.updateMatrixWorld(true);
      rig3.eye.getWorldPosition(tmpV);
      camera.position.set(tmpV.x + sx * 0.4, tmpV.y + sy * 0.4, tmpV.z);
      rig3.eye.getWorldQuaternion(tmpQ);
      camera.quaternion.copy(tmpQ);
      camera.rotateZ(-pm.steer * 0.03 + (shakeAmp > 0.002 ? (Math.random() - 0.5) * shakeAmp * 0.15 : 0));
    } else {
      camera.position.set(camX + sx, rig.y + sy, rig.z);
      camera.lookAt(targetX * 0.7, rig.lookY, rig.lookZ);
    }
    const wantFov = rig.fov + clamp(v / 45, 0, 1) * 8;
    if (Math.abs(camera.fov - wantFov) > 0.05) {
      camera.fov += (wantFov - camera.fov) * k;
      camera.updateProjectionMatrix();
    }
  }

  function render() {
    if (disposed || lost) return;
    const showHud = view === "chase" && hudMirrorOn;
    if (view === "cockpit" || showHud) renderMirrors();
    tgRig.group.visible = tailgaterVisibleMain();
    try {
      renderer.render(scene, camera);
      if (showHud) {
        renderer.autoClear = false;
        renderer.clearDepth();
        renderer.render(hudScene, hudCam);
      }
    } finally {
      tgRig.group.visible = false;
      renderer.autoClear = true;
      renderer.setRenderTarget(null);
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, cssW, cssH);
    }
  }

  function resize(w, h) {
    if (disposed) return;
    const width = Math.max(2, Math.floor(w || canvas.clientWidth || canvas.width || 2));
    const height = Math.max(2, Math.floor(h || canvas.clientHeight || canvas.height || 2));
    const aspect = width / height;
    const narrow = clamp(1 - aspect, 0, 0.6);
    rig.narrow = narrow;
    rig.fov = baseFov();
    rig.y = 4.4 + narrow * 1.6;
    rig.z = CAM_Z + narrow * 4;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelCap));
    renderer.setSize(width, height, false);
    cssW = width;
    cssH = height;
    layoutHud(width, height);
    camera.aspect = aspect;
    camera.fov = rig.fov;
    camera.updateProjectionMatrix();
  }

  function frame(ts) {
    if (!running) return;
    rafId = requestAnimationFrame(frame);
    const dt = lastTs ? (ts - lastTs) / 1000 : 0;
    lastTs = ts;
    update(dt, api.speed);
    render();
  }

  function start() {
    if (running || disposed) return;
    running = true;
    lastTs = 0;
    rafId = requestAnimationFrame(frame);
  }

  function stop() {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
  }

  const onLost = (ev) => {
    ev.preventDefault();
    lost = true;
    showSceneError(container, MESSAGES.lost, "");
    if (typeof options.onContextLost === "function") options.onContextLost();
  };
  const onRestored = () => {
    lost = false;
    clearSceneError(container);
    if (typeof options.onContextRestored === "function") options.onContextRestored();
  };
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);

  let observer = null;
  if (options.autoResize !== false && typeof ResizeObserver === "function") {
    observer = new ResizeObserver(() => resize());
    observer.observe(canvas);
  }
  const onWinResize = () => resize();
  if (!observer) window.addEventListener("resize", onWinResize);

  function dispose(opts) {
    if (disposed) return;
    stop();
    clearEntities();
    disposed = true;
    canvas.removeEventListener("webglcontextlost", onLost);
    canvas.removeEventListener("webglcontextrestored", onRestored);
    if (observer) observer.disconnect();
    window.removeEventListener("resize", onWinResize);
    scrollers.forEach((sc) => sc.mesh.dispose());
    buildings.dispose();
    windows.dispose();
    for (let i = 0; i < disposables.length; i++) {
      const d = disposables[i];
      if (d && typeof d.dispose === "function") d.dispose();
    }
    disposables.length = 0;
    scene.clear();
    hudScene.clear();
    renderer.setRenderTarget(null);
    renderer.dispose();
    if (opts?.loseContext !== false && typeof renderer.forceContextLoss === "function") renderer.forceContextLoss();
    clearSceneError(container);
  }

  resize();
  applyScroll();
  update(0, 0);

  const api = {
    ok: true,
    THREE,
    renderer,
    scene,
    camera,
    constants: SCENE3D,
    factories,
    entities,
    speed: 22,
    spawn,
    despawn,
    clearEntities,
    update,
    render,
    resize,
    start,
    stop,
    dispose,
    playerCar: {
      group: rig3.root,
      shell: rig3.shell,
      exterior: rig3.exterior,
      wheels: rig3.wheels,
      setState: setPlayerState,
      bump
    },
    cockpit: {
      group: rig3.cockpit,
      eye: rig3.eye,
      steeringWheel: rig3.wheelSpin,
      display: rig3.display,
      mirrors: {
        mirrorCenter: rig3.mirrors.center,
        mirrorLeft: rig3.mirrors.left,
        mirrorRight: rig3.mirrors.right
      },
      setTelemetry: setCockpitTelemetry,
      get redraws() {
        return teleDraws;
      }
    },
    tailgater: {
      group: tgRig.group,
      setState: setTailgaterState,
      bounds: TAILGATER_BOUNDS,
      get light() {
        return {
          level: tailgaterLevel(),
          glareOpacity: tgRig.glareM.opacity,
          glareVisible: tgRig.lamps.every((l) => l.glare.visible),
          glareAnyVisible: tgRig.lamps.some((l) => l.glare.visible),
          emissiveIntensity: [tgRig.highM.emissiveIntensity, tgRig.lowM.emissiveIntensity],
          haloOpacity: tgRig.haloM.opacity,
          beamOpacity: tgRig.beamM.opacity,
          cockpitGlowOpacity: cockpitGlow.glowM.opacity,
          cockpitGlowVisible: cockpitGlow.roof.visible
        };
      },
      resources: {
        materials: [tgRig.highM, tgRig.lowM, tgRig.haloM, tgRig.beamM, tgRig.glareM, cockpitGlow.glowM],
        textures: [tgRig.glareTex]
      },
      get state() {
        return tailgaterSnapshot();
      }
    },
    setTailgaterState,
    tailgaterBounds: TAILGATER_BOUNDS,
    setPlayerState,
    setCockpitTelemetry,
    setView,
    toggleView() {
      return setView(view === "cockpit" ? "chase" : "cockpit");
    },
    setHudMirror(on) {
      hudMirrorOn = !!on;
      return hudMirrorOn;
    },
    get hudMirror() {
      return hudMirrorOn;
    },
    rearCam,
    mirrorTarget: mirrorRT,
    get rearPasses() {
      return rearPasses;
    },
    get view() {
      return view;
    },
    setCameraX(x) {
      targetX = clamp(Number(x) || 0, -6, 6);
    },
    shake(amount) {
      shakeAmp = Math.max(shakeAmp, clamp(Number(amount) || 0, 0, 2));
    },
    get distance() {
      return dist;
    },
    get running() {
      return running;
    },
    get contextLost() {
      return lost;
    },
    get disposed() {
      return disposed;
    }
  };
  return api;
}
