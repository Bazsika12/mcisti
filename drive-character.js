
const W = 200;
const H = 300;
const TAU = Math.PI * 2;

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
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

function drop(c, x, y, alpha) {
  c.fillStyle = "rgba(120,200,255," + alpha + ")";
  c.beginPath();
  c.moveTo(x, y - 5);
  c.quadraticCurveTo(x + 4, y + 1, x, y + 4);
  c.quadraticCurveTo(x - 4, y + 1, x, y - 5);
  c.closePath();
  c.fill();
}

function paintHead(c, s) {
  const t = s.t || 0;
  const mouth = clamp(s.mouth || 0, 0, 1);
  const anger = clamp(s.anger || 0, 0, 1);
  const sweat = clamp(s.sweat || 0, 0, 1);

  c.fillStyle = "#dba67c";
  c.beginPath();
  c.arc(70, 58, 6, 0, TAU);
  c.arc(130, 58, 6, 0, TAU);
  c.fill();

  c.fillStyle = "#e8b48a";
  c.beginPath();
  c.ellipse(100, 56, 30, 36, 0, 0, TAU);
  c.fill();

  c.save();
  c.beginPath();
  c.ellipse(100, 56, 30, 36, 0, 0, TAU);
  c.clip();
  c.fillStyle = "rgba(60,38,22,0.85)";
  c.fillRect(66, 18, 10, 46);
  c.fillRect(124, 18, 10, 46);
  c.fillRect(70, 18, 60, 9);
  c.restore();

  c.fillStyle = "#7a4a24";
  c.beginPath();
  c.moveTo(92, 24);
  c.quadraticCurveTo(95, 6, 107, 10);
  c.quadraticCurveTo(104, 18, 111, 25);
  c.closePath();
  c.fill();

  if (anger > 0.05) {
    const a = clamp(0.1 + anger * 0.3 + Math.sin(t * 22) * anger * 0.1, 0, 0.6);
    c.fillStyle = "rgba(255,40,40," + a + ")";
    c.beginPath();
    c.ellipse(100, 56, 30, 36, 0, 0, TAU);
    c.fill();
  }

  c.strokeStyle = "#2a1810";
  c.lineWidth = 4;
  c.lineCap = "round";
  const tilt = 5 + anger * 5;
  c.beginPath();
  c.moveTo(79, 40);
  c.lineTo(96, 40 + tilt);
  c.moveTo(121, 40);
  c.lineTo(104, 40 + tilt);
  c.stroke();

  if (s.serious) {
    c.fillStyle = "#0b0b10";
    rr(c, 75, 46, 24, 14, 5);
    c.fill();
    rr(c, 101, 46, 24, 14, 5);
    c.fill();
    c.fillRect(98, 49, 4, 3);
    c.strokeStyle = "rgba(255,255,255,0.7)";
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(79, 50);
    c.lineTo(85, 50);
    c.moveTo(105, 50);
    c.lineTo(111, 50);
    c.stroke();
  } else {
    c.fillStyle = "#fff";
    c.beginPath();
    c.ellipse(88, 52, 6, 3.8, 0, 0, TAU);
    c.ellipse(112, 52, 6, 3.8, 0, 0, TAU);
    c.fill();
    c.fillStyle = "#1a1210";
    c.beginPath();
    c.arc(89, 52.5, 2.3, 0, TAU);
    c.arc(111, 52.5, 2.3, 0, TAU);
    c.fill();
    c.strokeStyle = "#2a1810";
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(81, 49);
    c.lineTo(95, 49.5);
    c.moveTo(119, 49);
    c.lineTo(105, 49.5);
    c.stroke();
  }

  c.strokeStyle = "#b97e58";
  c.lineWidth = 2.5;
  c.beginPath();
  c.moveTo(100, 54);
  c.lineTo(97, 66);
  c.lineTo(102, 67);
  c.stroke();

  if (mouth > 0.08) {
    c.fillStyle = "#3a0d12";
    c.beginPath();
    c.ellipse(100, 77, 9 + mouth * 3, 2 + mouth * 8, 0, 0, TAU);
    c.fill();
    c.fillStyle = "#c24b5a";
    c.beginPath();
    c.ellipse(100, 77 + mouth * 4, 5, Math.max(0.5, mouth * 3), 0, 0, TAU);
    c.fill();
  } else {
    c.strokeStyle = "#5a2a20";
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(90, 79);
    c.quadraticCurveTo(100, 72, 110, 79);
    c.stroke();
  }

  const xs = [74, 126, 84, 116];
  const n = Math.round(sweat * 4);
  for (let i = 0; i < n; i++) {
    const y = 30 + ((t * 30 + i * 17) % 44);
    drop(c, xs[i], y, 0.85);
  }
}

function paintBody(c, s) {
  c.lineCap = "round";
  c.lineJoin = "round";

  c.fillStyle = "#2f5fa8";
  rr(c, 60, 188, 38, 96, 6);
  c.fill();
  rr(c, 102, 188, 38, 96, 6);
  c.fill();
  c.strokeStyle = "#244a86";
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(79, 200);
  c.lineTo(79, 280);
  c.moveTo(121, 200);
  c.lineTo(121, 280);
  c.stroke();
  c.fillStyle = "#1d1d26";
  rr(c, 56, 280, 46, 14, 6);
  c.fill();
  rr(c, 98, 280, 46, 14, 6);
  c.fill();

  c.fillStyle = "#d79e76";
  c.fillRect(88, 84, 24, 22);

  c.fillStyle = "#3a1a5e";
  c.beginPath();
  c.moveTo(46, 108);
  c.quadraticCurveTo(100, 86, 154, 108);
  c.lineTo(138, 198);
  c.lineTo(62, 198);
  c.closePath();
  c.fill();
  c.fillStyle = "#1a1a22";
  c.fillRect(62, 192, 76, 8);

  c.strokeStyle = "#3a1a5e";
  c.lineWidth = 28;
  c.beginPath();
  c.moveTo(52, 114);
  c.lineTo(30, 154);
  c.moveTo(148, 114);
  c.lineTo(170, 154);
  c.stroke();
  c.strokeStyle = "#e8b48a";
  c.lineWidth = 15;
  c.beginPath();
  c.moveTo(30, 154);
  c.lineTo(62, 194);
  c.moveTo(170, 154);
  c.lineTo(138, 194);
  c.stroke();
  c.fillStyle = "#e8b48a";
  c.beginPath();
  c.arc(63, 195, 9, 0, TAU);
  c.arc(137, 195, 9, 0, TAU);
  c.fill();

  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillStyle = "#39ff14";
  c.shadowColor = "#39ff14";
  c.shadowBlur = 6;
  c.font = "bold 24px Impact, 'Arial Black', sans-serif";
  c.fillText("BAB", 100, 134, 60);
  c.font = "bold 11px 'Arial Black', Impact, sans-serif";
  c.fillText("BIODRAMA", 100, 156, 64);
  c.shadowBlur = 0;

  paintHead(c, s);
}

function paintPhoto(c, photo, x, y, w, h, s) {
  const t = s.t || 0;
  const mouth = clamp(s.mouth || 0, 0, 1);
  const anger = clamp(s.anger || 0, 0, 1);
  const sweat = clamp(s.sweat || 0, 0, 1);

  c.save();
  rr(c, x, y, w, h, Math.min(w, h) * 0.06);
  c.clip();
  const scale = Math.max(w / photo.w, h / photo.h);
  const sw = w / scale;
  const sh = h / scale;
  const sx = (photo.w - sw) / 2;
  const sy = (photo.h - sh) * 0.3;
  c.drawImage(photo.img, sx, sy, sw, sh, x, y, w, h);

  if (anger > 0.05) {
    const a = clamp(0.08 + anger * 0.32 + Math.sin(t * 22) * anger * 0.1, 0, 0.6);
    c.fillStyle = "rgba(255,30,30," + a + ")";
    c.fillRect(x, y, w, h);
  }

  const n = Math.round(sweat * 4);
  const fx = [0.3, 0.7, 0.4, 0.6];
  for (let i = 0; i < n; i++) {
    const py = y + h * (0.12 + ((t * 0.18 + i * 0.11) % 0.4));
    c.save();
    c.translate(x + w * fx[i], py);
    const k = w / 120;
    c.scale(k, k);
    drop(c, 0, 0, 0.85);
    c.restore();
  }

  if (s.serious) {
    const gy = y + h * 0.36;
    const gw = w * 0.3;
    const gh = h * 0.07;
    c.fillStyle = "#0b0b10";
    rr(c, x + w * 0.17, gy, gw, gh, gh * 0.35);
    c.fill();
    rr(c, x + w * 0.53, gy, gw, gh, gh * 0.35);
    c.fill();
    c.fillRect(x + w * 0.47, gy + gh * 0.25, w * 0.06, gh * 0.18);
    c.strokeStyle = "rgba(255,255,255,0.6)";
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x + w * 0.2, gy + gh * 0.3);
    c.lineTo(x + w * 0.28, gy + gh * 0.3);
    c.stroke();
  }

  if (mouth > 0.08) {
    c.fillStyle = "rgba(30,5,10,0.78)";
    c.beginPath();
    c.ellipse(x + w * 0.5, y + h * 0.73, w * 0.09, h * (0.012 + 0.05 * mouth), 0, 0, TAU);
    c.fill();
  }
  c.restore();
}

export function createCharacter() {
  let photo = null;

  async function setPhoto(blob) {
    photo = null;
    if (!blob) return true;
    if (typeof createImageBitmap === "function") {
      try {
        const bmp = await createImageBitmap(blob);
        photo = { img: bmp, w: bmp.width, h: bmp.height };
        return true;
      } catch (e) {
      }
    }
    return new Promise((resolve) => {
      const url = URL.createObjectURL(blob);
      const im = new Image();
      im.onload = () => {
        photo = { img: im, w: im.naturalWidth || 1, h: im.naturalHeight || 1 };
        URL.revokeObjectURL(url);
        resolve(true);
      };
      im.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(false);
      };
      im.src = url;
    });
  }

  function hasPhoto() {
    return !!photo;
  }

  function drawFull(c, w, h, s) {
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, w, h);
    const k = Math.min(w / W, h / H);
    c.translate((w - W * k) / 2, (h - H * k) / 2);
    c.scale(k, k);
    if (photo) paintPhoto(c, photo, 0, 0, W, H, s);
    else paintBody(c, s);
    c.restore();
  }

  function drawFace(c, w, h, s) {
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, w, h);
    c.beginPath();
    rr(c, 0, 0, w, h, w * 0.08);
    c.clip();
    if (photo) {
      paintPhoto(c, photo, 0, 0, w, h, s);
      c.restore();
      return;
    }
    const bg = c.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#26264a");
    bg.addColorStop(1, "#0d0d1e");
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = "#15151f";
    c.lineWidth = w * 0.06;
    c.beginPath();
    c.ellipse(w / 2, h * 1.12, w * 0.5, h * 0.3, 0, Math.PI, TAU);
    c.stroke();
    const k = w / 124;
    c.translate(w / 2, h * 0.46);
    c.scale(k, k);
    c.translate(-100, -60);
    paintBody(c, s);
    c.restore();
  }

  return { setPhoto, hasPhoto, drawFull, drawFace };
}
