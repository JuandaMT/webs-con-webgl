import { VERT, FRAG } from './shader.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const root = document.documentElement;

const state = {
  entered: false,
  reduce: matchMedia('(prefers-reduced-motion: reduce)').matches,
  gyro: false,
};

// ---------------------------------------------------------------- WebGL
const canvas = $('#gl');
const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });

function compile(type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(sh));
  }
  return sh;
}

let prog = null;
let imgTex = null;
const U = {};
if (gl) {
  try {
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    gl.bindVertexArray(gl.createVertexArray());
    ['uRes', 'uTime', 'uSpin', 'uChapter', 'uWork', 'uIntro', 'uGlitch', 'uPtr', 'uTilt', 'uAccent', 'uTrail', 'uImg']
      .forEach((n) => (U[n] = gl.getUniformLocation(prog, n)));
    gl.uniform3f(U.uAccent, 0.702, 0.071, 0.106); // #B3121B
    gl.uniform1i(U.uImg, 0);
    // Atlas de imágenes de obras: empieza vacío (alfa 0) y se rellena según carguen los archivos
    imgTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, imgTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  } catch (err) {
    console.error('Shader:', err);
    prog = null;
  }
}
if (!gl || !prog) root.classList.add('no-gl');

// ---------------------------------------------------------------- imágenes de las obras
// Archivos img/work-0..5 (.jpg, .png o .webp), cuadrados o recortados a cuadrado. Si falta alguno,
// esa obra sigue con su escena procedural.
const TILE = 512;
const atlas = document.createElement('canvas');
atlas.width = TILE * 3; atlas.height = TILE * 2;
const actx = atlas.getContext('2d');
function loadWorkImage(i, exts = ['png', 'jpg', 'webp']) {
  if (!exts.length) return;
  const img = new Image();
  img.onload = () => {
    const s = Math.min(img.width, img.height);
    const sx = (img.width - s) / 2, sy = (img.height - s) / 2;
    actx.drawImage(img, sx, sy, s, s, (i % 3) * TILE, Math.floor(i / 3) * TILE, TILE, TILE);
    if (gl && imgTex) {
      gl.bindTexture(gl.TEXTURE_2D, imgTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
    }
  };
  img.onerror = () => loadWorkImage(i, exts.slice(1));
  img.src = `img/work-${i}.${exts[0]}`;
}
if (gl) for (let i = 0; i < 6; i++) loadWorkImage(i);

// ---------------------------------------------------------------- capítulos y scroll
const sections = $$('[data-chapter]');
const N = sections.length;
let centers = [];
function measure() {
  centers = sections.map((s) => {
    const r = s.getBoundingClientRect();
    return r.top + scrollY + r.height / 2;
  });
}
function chapterTarget() {
  const mid = scrollY + innerHeight / 2;
  if (mid <= centers[0]) return 0;
  if (mid >= centers[N - 1]) return N - 1;
  let i = 0;
  while (i < N - 2 && mid > centers[i + 1]) i++;
  return i + (mid - centers[i]) / (centers[i + 1] - centers[i]);
}

// ---------------------------------------------------------------- entrada de usuario
const ptr = { x: 0, y: 0, tx: 0, ty: 0, last: -10 };
const tilt = { x: 0, y: 0, tx: 0, ty: 0 };
let kick = 0;
let glitch = 0;
// Ajustes del glitch: intensidad (0..1), duración en segundos y pausa mínima entre disparos
const GLITCH = { chapter: 1, work: 0.6, seconds: 0.55, cooldown: 2 };
let glitchReadyAt = 0;
function fireGlitch(power) {
  const now = performance.now() / 1000;
  if (state.reduce || now < glitchReadyAt) return;
  glitch = Math.max(glitch, power);
  glitchReadyAt = now + GLITCH.cooldown;
}

function toScene(clientX, clientY) {
  const h = innerHeight;
  return [(clientX - innerWidth / 2) / (h / 2), -(clientY - h / 2) / (h / 2)];
}
addEventListener('pointermove', (e) => {
  [ptr.tx, ptr.ty] = toScene(e.clientX, e.clientY);
  ptr.last = performance.now() / 1000;
}, { passive: true });
addEventListener('pointerdown', (e) => {
  [ptr.tx, ptr.ty] = toScene(e.clientX, e.clientY);
  ptr.last = performance.now() / 1000;
  kick = 1;
}, { passive: true });

// Giroscopio (opcional; en iOS requiere gesto del usuario)
const tiltBtn = $('#tilt');
const enterTilt = $('#enter-tilt');
const hasOrientation = 'DeviceOrientationEvent' in window && matchMedia('(pointer: coarse)').matches;
if (hasOrientation) { tiltBtn.hidden = false; enterTilt.hidden = false; }

async function enableGyro() {
  try {
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      const res = await DeviceOrientationEvent.requestPermission();
      if (res !== 'granted') return false;
    }
    addEventListener('deviceorientation', (e) => {
      if (e.gamma == null) return;
      tilt.tx = clamp(e.gamma / 35, -1, 1);
      tilt.ty = clamp(-((e.beta || 0) - 50) / 35, -1, 1);
    });
    state.gyro = true;
    tiltBtn.setAttribute('aria-pressed', 'true');
    return true;
  } catch { return false; }
}
tiltBtn.addEventListener('click', () => { if (!state.gyro) enableGyro(); });

// Efectos on/off
const motionBtn = $('#motion');
function setReduce(v) {
  state.reduce = v;
  root.classList.toggle('reduce', v);
  motionBtn.setAttribute('aria-pressed', String(v));
}
motionBtn.addEventListener('click', () => setReduce(!state.reduce));
setReduce(state.reduce);

// Puerta de entrada
const gate = $('#gate');
let enterTime = null;
function enter({ calm = false, gyro = false } = {}) {
  if (state.entered) return;
  state.entered = true;
  if (calm) setReduce(true);
  if (gyro) enableGyro();
  document.body.classList.remove('locked');
  gate.classList.add('out');
  enterTime = performance.now() / 1000;
  measure();
}
$('#enter').addEventListener('click', () => enter());
enterTilt.addEventListener('click', () => enter({ gyro: true }));
$('#enter-calm').addEventListener('click', () => enter({ calm: true }));
$('#enter').focus({ preventScroll: true });

// ---------------------------------------------------------------- carrusel de obras
const works = $('#works');
const workCards = $$('.work', works);
const dots = $('#dots');
workCards.forEach(() => dots.appendChild(document.createElement('i')));
let workIdx = 0;
function updateWork() {
  const center = works.scrollLeft + works.clientWidth / 2;
  let best = 0, bd = Infinity;
  workCards.forEach((c, i) => {
    const d = Math.abs(c.offsetLeft + c.offsetWidth / 2 - center);
    if (d < bd) { bd = d; best = i; }
  });
  if (best !== workIdx) { workIdx = best; fireGlitch(GLITCH.work); }
  $$('i', dots).forEach((d, i) => d.classList.toggle('on', i === workIdx));
}
works.addEventListener('scroll', updateWork, { passive: true });
updateWork();

// ---------------------------------------------------------------- lienzo de dibujo (capítulo 5)
const draw = $('#draw');
const MAXPTS = 40;
let trail = []; // {x, y, t} o {up:true}
let drawing = false;
function pushPoint(e) {
  const [x, y] = toScene(e.clientX, e.clientY);
  const last = trail[trail.length - 1];
  if (last && !last.up && Math.hypot(last.x - x, last.y - y) < 0.02) return;
  trail.push({ x, y, t: performance.now() / 1000 });
  if (trail.length > MAXPTS) trail.shift();
  draw.classList.add('used');
}
draw.addEventListener('pointerdown', (e) => {
  drawing = true;
  draw.setPointerCapture(e.pointerId);
  if (trail.length && !trail[trail.length - 1].up) trail.push({ up: true });
  pushPoint(e);
});
draw.addEventListener('pointermove', (e) => { if (drawing) pushPoint(e); });
const endDraw = () => { if (drawing) { drawing = false; trail.push({ up: true }); } };
draw.addEventListener('pointerup', endDraw);
draw.addEventListener('pointercancel', endDraw);
$('#clear').addEventListener('click', () => { trail = []; draw.classList.remove('used'); });

// Demostración: al llegar al capítulo 5 por primera vez, el trazo se dibuja solo
let demoDone = false;
function demo() {
  demoDone = true;
  const r = draw.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const R = Math.min(r.width, r.height) * 0.42;
  let k = 0;
  const id = setInterval(() => {
    const a = k * 0.35;
    const rad = R * (k / 40);
    trail.push({ x: toScene(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad)[0],
                 y: toScene(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad)[1],
                 t: performance.now() / 1000 });
    if (trail.length > MAXPTS) trail.shift();
    if (++k > 40) { clearInterval(id); trail.push({ up: true }); }
  }, 45);
}

const trailData = new Float32Array(MAXPTS * 3);
function packTrail(now) {
  trailData.fill(0);
  for (let i = 0; i < MAXPTS; i++) trailData[i * 3 + 2] = -1;
  const pts = trail.slice(-MAXPTS);
  const off = MAXPTS - pts.length;
  pts.forEach((p, i) => {
    const o = (off + i) * 3;
    if (p.up) { trailData[o + 2] = -1; return; }
    trailData[o] = p.x; trailData[o + 1] = p.y; trailData[o + 2] = now - p.t;
  });
}

// ---------------------------------------------------------------- revelado y pasos
const io = new IntersectionObserver((entries) => {
  entries.forEach((en) => { if (en.isIntersecting) en.target.classList.add('in'); });
}, { threshold: 0.15 });
$$('.reveal').forEach((el) => io.observe(el));

const stepIO = new IntersectionObserver((entries) => {
  entries.forEach((en) => {
    if (!en.isIntersecting) return;
    const i = $$('.step').indexOf(en.target);
    setTimeout(() => en.target.classList.add('on'), state.reduce ? 0 : i * 250);
  });
}, { threshold: 0.4 });
$$('.step').forEach((el) => stepIO.observe(el));

// ---------------------------------------------------------------- barra / progreso
const barLabel = $('#bar-label');
const progressBar = $('#progress i');
let lastLabel = -1;
function updateUI(c) {
  const idx = Math.round(c);
  if (idx !== lastLabel) {
    lastLabel = idx;
    barLabel.textContent = sections[idx].dataset.title;
    if (idx === 5 && !demoDone && state.entered) demo();
  }
  const max = document.documentElement.scrollHeight - innerHeight;
  progressBar.style.transform = `scaleY(${max > 0 ? clamp(scrollY / max, 0, 1) : 0})`;
}

// ---------------------------------------------------------------- bucle de render
let scale = Math.min(devicePixelRatio || 1, 1.5);
let quality = 1;
let cw = 0, ch = 0;
function resize() {
  const s = scale * quality;
  const w = Math.max(2, Math.round(innerWidth * s));
  const h = Math.max(2, Math.round(innerHeight * s));
  if (w !== cw || h !== ch) {
    cw = w; ch = h;
    canvas.width = w; canvas.height = h;
    if (gl && prog) gl.viewport(0, 0, w, h);
  }
}
addEventListener('resize', () => { resize(); measure(); });
addEventListener('load', measure);
document.fonts?.ready.then(measure);
new ResizeObserver(measure).observe(document.body);

let chapter = 0;
let spin = 0;
let tAbs = 0;
let prev = performance.now() / 1000;
let slow = 0, frames = 0;
let lastRound = 0;

function frame() {
  requestAnimationFrame(frame);
  if (document.hidden) { prev = performance.now() / 1000; return; }
  const now = performance.now() / 1000;
  const dt = Math.min(now - prev, 0.1);
  prev = now;

  // calidad adaptativa
  frames++; if (dt > 0.034) slow++;
  if (frames >= 45) {
    if (slow > 25 && quality > 0.5) { quality = Math.max(0.5, quality * 0.8); resize(); }
    frames = 0; slow = 0;
  }

  const motion = state.reduce ? 0.3 : 1;
  tAbs += dt * motion;
  kick = Math.max(0, kick - dt * 1.5);
  spin += dt * motion * (1 + kick * 4);

  // capítulo continuo suavizado
  const target = chapterTarget();
  chapter += (target - chapter) * Math.min(1, dt * 7);
  const r = Math.round(chapter);
  if (r !== lastRound) { if (state.entered) fireGlitch(GLITCH.chapter); lastRound = r; }
  glitch = state.reduce ? 0 : Math.max(0, glitch - dt * (1 / GLITCH.seconds));

  // puntero: si está inactivo, el ojo deambula solo
  const idle = now - ptr.last > 3;
  if (idle) {
    ptr.tx = Math.sin(tAbs * 0.4) * 0.6;
    ptr.ty = Math.cos(tAbs * 0.31) * 0.5;
  }
  ptr.x += (ptr.tx - ptr.x) * Math.min(1, dt * 6);
  ptr.y += (ptr.ty - ptr.y) * Math.min(1, dt * 6);
  if (!state.gyro) { tilt.tx = ptr.tx * 0.5; tilt.ty = ptr.ty * 0.5; }
  tilt.x += (tilt.tx - tilt.x) * Math.min(1, dt * 4);
  tilt.y += (tilt.ty - tilt.y) * Math.min(1, dt * 4);

  const intro = enterTime == null ? 0.02 : clamp((now - enterTime) / (state.reduce ? 0.8 : 4), 0, 1);
  updateUI(chapter);

  if (!gl || !prog) return;
  resize();
  packTrail(now);
  gl.uniform2f(U.uRes, cw, ch);
  gl.uniform1f(U.uTime, tAbs);
  gl.uniform1f(U.uSpin, spin);
  gl.uniform1f(U.uChapter, chapter);
  gl.uniform1f(U.uWork, workIdx);
  gl.uniform1f(U.uIntro, intro);
  gl.uniform1f(U.uGlitch, glitch);
  gl.uniform2f(U.uPtr, ptr.x, ptr.y);
  gl.uniform2f(U.uTilt, tilt.x, tilt.y);
  gl.uniform3fv(U.uTrail, trailData);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

resize();
measure();
requestAnimationFrame(frame);

// Ayuda para pruebas automáticas
window.__ito = { get chapter() { return chapter; }, state };
