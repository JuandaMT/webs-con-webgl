import * as THREE from "three";
import { NOMBRE, FIRMA, BIENVENIDA, DIAS } from "./content.js";

// ───────── Estado y fechas ─────────
const params = new URLSearchParams(location.search);
let prueba = params.has("prueba");
const KEY = () => (prueba ? "adviento:prueba" : "adviento:real");
const load = () => { try { return JSON.parse(localStorage.getItem(KEY())) || {}; } catch { return {}; } };
const save = (s) => { if (prueba) return; try { localStorage.setItem(KEY(), JSON.stringify(s)); } catch {} };
let estado = load(); // { abiertas:[dias], vales:{dia:fecha} }
estado.abiertas ||= []; estado.vales ||= {};
// ?dia=N simula "hoy" (útil para probar sin abrir todo)
function diaActual() {
  if (prueba && !params.has("dia")) return 24;
  if (params.has("dia")) return +params.get("dia");
  const d = new Date();
  if (d.getMonth() < 11) return 0;
  if (d.getMonth() > 11) return 24;
  return Math.min(d.getDate(), 24);
}
const el = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ───────── Textos fijos ─────────
el("nombre").textContent = el("nombre2").textContent = NOMBRE;
el("bienvenida").textContent = BIENVENIDA;
el("aviso").hidden = !prueba;
function progreso() {
  const hoy = diaActual();
  el("progreso").textContent = hoy === 0
    ? "Aún no empieza… el 1 de diciembre se abre la primera"
    : `${estado.abiertas.length} de 24 abiertas`;
}
progreso();
el("entrar").addEventListener("click", () => { el("intro").classList.add("off"); sonidoOn = true; });
let sonidoOn = false;

// Interruptor secreto: pulsa 5 veces el título → alterna modo prueba
let taps = 0, tapT = 0;
el("titulo").addEventListener("click", () => {
  const now = Date.now(); taps = now - tapT < 900 ? taps + 1 : 1; tapT = now;
  if (taps >= 5) { taps = 0; prueba = !prueba; estado = load(); estado.abiertas ||= []; estado.vales ||= {};
    el("aviso").hidden = !prueba; progreso(); rebuild(); aviso(prueba ? "Modo prueba" : "Modo real"); }
});

// ───────── Three.js ─────────
const canvas = el("gl");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
scene.add(new THREE.HemisphereLight(0xffe6c0, 0x2a0f22, 0.9));
const key = new THREE.DirectionalLight(0xffd9a0, 1.4); key.position.set(-3, 5, 7); scene.add(key);
const warm = new THREE.PointLight(0xffb060, 18, 14); warm.position.set(0, 0, 3); scene.add(warm);

const cab = new THREE.Group(); scene.add(cab);
const palette = [0xa3162b, 0x1f5a45, 0xc9962c, 0x7a1f3d, 0x2a5f7a, 0xb5442a];
const woodTex = (() => {
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d");
  g.fillStyle = "#6b3f24"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(${30 + Math.random() * 40},${15 + Math.random() * 20},8,${0.12 + Math.random() * 0.18})`;
    g.lineWidth = 1 + Math.random() * 2; g.beginPath(); const y = Math.random() * 256; g.moveTo(0, y);
    g.bezierCurveTo(80, y + (Math.random() - .5) * 14, 170, y + (Math.random() - .5) * 14, 256, y + (Math.random() - .5) * 8); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(2, 3); return t;
})();

function texNumero(n, color) {
  const s = 256, c = document.createElement("canvas"); c.width = c.height = s; const g = c.getContext("2d");
  const base = "#" + color.toString(16).padStart(6, "0");
  const gr = g.createLinearGradient(0, 0, s, s); gr.addColorStop(0, base); gr.addColorStop(1, "#00000055");
  g.fillStyle = base; g.fillRect(0, 0, s, s); g.fillStyle = gr; g.fillRect(0, 0, s, s);
  g.strokeStyle = "#f4c95d"; g.lineWidth = 8; g.strokeRect(14, 14, s - 28, s - 28);
  g.strokeStyle = "#f4c95d66"; g.lineWidth = 2; g.strokeRect(26, 26, s - 52, s - 52);
  g.fillStyle = "#fbf1dc"; g.font = "italic 118px Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.shadowColor = "#0008"; g.shadowBlur = 8; g.fillText(String(n), s / 2, s / 2 + 6);
  g.shadowBlur = 0; g.fillStyle = "#f4c95d"; g.font = "28px serif"; g.fillText("✦", s / 2, 44);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const ICONOS = { mensaje: "💌", foto: "📷", vale: "🎟️", cancion: "🎵", pista: "🔍", quiz: "❓", final: "🎁" };
function texInterior(tipo) {
  const s = 128, c = document.createElement("canvas"); c.width = c.height = s; const g = c.getContext("2d");
  const gr = g.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s * .75); gr.addColorStop(0, "#ffe9a8"); gr.addColorStop(1, "#c9772a");
  g.fillStyle = gr; g.fillRect(0, 0, s, s); g.font = "64px serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(ICONOS[tipo] || "✦", s / 2, s / 2 + 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// orden barajado (fijo) de los días, como en un calendario de verdad
function orden() { let seed = 24; const a = [...Array(24).keys()].map((i) => i + 1);
  for (let i = a.length - 1; i > 0; i--) { seed = (seed * 9301 + 49297) % 233280; const j = Math.floor(seed / 233280 * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const ORDEN = orden();

let doors = [], bulbs = [], cols = 4, rows = 6, W = 4, H = 6;
const frontMeshes = [];
function rebuild() {
  cab.clear(); doors = []; bulbs = []; frontMeshes.length = 0;
  const portrait = innerWidth / innerHeight < 1.0; cols = portrait ? 4 : 6; rows = 24 / cols;
  const cell = 1, gap = 0.12, pad = 0.35;
  W = cols * cell + (cols - 1) * gap + pad * 2; H = rows * cell + (rows - 1) * gap + pad * 2 + 0.5;
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.5), new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.7 }));
  body.position.z = -0.25; cab.add(body);
  const frame = new THREE.MeshStandardMaterial({ color: 0x4a2814, roughness: 0.55 });
  for (const [w, h, x, y] of [[W + .3, .22, 0, H / 2 + .05], [W + .3, .22, 0, -H / 2 - .05], [.22, H + .3, -W / 2 - .05, 0], [.22, H + .3, W / 2 + .05, 0]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, .6), frame); m.position.set(x, y, -.2); cab.add(m);
  }
  const left0 = -W / 2 + pad, top0 = H / 2 - pad - 0.5;
  const hoy = diaActual();
  for (let i = 0; i < 24; i++) {
    const dia = ORDEN[i], col = i % cols, row = Math.floor(i / cols);
    const cx = left0 + col * (cell + gap) + cell / 2, cy = top0 - row * (cell + gap) - cell / 2;
    const hueco = new THREE.Mesh(new THREE.PlaneGeometry(cell, cell), new THREE.MeshBasicMaterial({ map: texInterior(DIAS[dia - 1].tipo) }));
    hueco.position.set(cx, cy, 0.01); cab.add(hueco);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(cell + .22, cell + .22), new THREE.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.position.set(cx, cy, 0.005); cab.add(glow);
    const pivot = new THREE.Group(); pivot.position.set(cx - cell / 2, cy, 0.04); cab.add(pivot);
    const front = new THREE.Mesh(new THREE.BoxGeometry(cell, cell, 0.06),
      [0x3a1d10, 0x3a1d10, 0x3a1d10, 0x3a1d10, new THREE.MeshStandardMaterial({ map: texNumero(dia, palette[i % palette.length]), roughness: 0.5 }), new THREE.MeshStandardMaterial({ color: 0xe9d6b0 })]);
    front.position.x = cell / 2; pivot.add(front);
    const pomo = new THREE.Mesh(new THREE.SphereGeometry(.045, 12, 8), new THREE.MeshStandardMaterial({ color: 0xf4c95d, metalness: .8, roughness: .3 }));
    pomo.position.set(cell - .14, 0, .06); pivot.add(pomo);
    const d = { dia, pivot, front, glow, ang: 0, target: 0, shake: 0, abierta: estado.abiertas.includes(dia) };
    if (d.abierta) { d.ang = d.target = -Math.PI * 0.62; }
    front.userData.door = d; frontMeshes.push(front); doors.push(d);
  }
  // guirnalda de luces
  for (let i = 0; i < 28; i++) {
    const t = i / 27, x = -W / 2 + t * W, y = H / 2 - 0.22 - Math.sin(t * Math.PI * 6) * 0.07 - Math.sin(t * Math.PI) * 0.05;
    const col = [0xff5a5a, 0xffd36a, 0x7be08f, 0x7fb8ff][i % 4];
    const b = new THREE.Mesh(new THREE.SphereGeometry(.07, 12, 10), new THREE.MeshBasicMaterial({ color: col }));
    b.position.set(x, y, .12); b.userData = { base: new THREE.Color(col), ph: i * 0.9 }; cab.add(b); bulbs.push(b);
  }
  encuadrar();
}
function encuadrar() {
  const a = innerWidth / innerHeight, t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const hdr = Math.min(110, innerHeight * .16) / innerHeight; // hueco para el título
  const dist = Math.max((H / 2 + .45) / (t * (1 - hdr)), (W / 2 + .3) / (t * a)) * 1.04;
  camera.userData.dist = dist; camera.userData.off = hdr * dist * t; // baja el armario bajo el título
  camera.position.set(0, camera.userData.off, dist); camera.lookAt(0, camera.userData.off, 0);
  warm.position.set(0, 0, dist * .6);
}
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); rebuild(); }
let lastPortrait = null;
addEventListener("resize", () => { const p = innerWidth / innerHeight < 1; renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); if (p !== lastPortrait) { lastPortrait = p; rebuild(); } else encuadrar(); });
lastPortrait = innerWidth / innerHeight < 1;

// ───────── Nieve ─────────
const N = 1100, pos = new Float32Array(N * 3), vel = new Float32Array(N);
for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - .5) * 16; pos[i * 3 + 1] = (Math.random() - .5) * 14; pos[i * 3 + 2] = Math.random() * 6 - 1; vel[i] = .25 + Math.random() * .5; }
const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
const flake = (() => { const c = document.createElement("canvas"); c.width = c.height = 32; const g = c.getContext("2d"); const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  r.addColorStop(0, "#fff"); r.addColorStop(.4, "#ffffffaa"); r.addColorStop(1, "#fff0"); g.fillStyle = r; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
const snow = new THREE.Points(sg, new THREE.PointsMaterial({ size: .09, map: flake, transparent: true, depthWrite: false, opacity: .9 }));
scene.add(snow);

// ───────── Interacción ─────────
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(); let down = null, parX = 0, parY = 0;
canvas.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener("pointermove", (e) => { parX = (e.clientX / innerWidth - .5) * 2; parY = (e.clientY / innerHeight - .5) * 2; });
canvas.addEventListener("pointerup", (e) => {
  if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) { down = null; return; } down = null;
  ptr.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ptr, camera);
  const hit = ray.intersectObjects(frontMeshes, false)[0]; if (hit) tocar(hit.object.userData.door);
});
function tocar(d) {
  const hoy = diaActual();
  if (d.dia > hoy) { d.shake = 1; const f = d.dia - hoy; aviso(hoy === 0 ? "Todavía no es diciembre…" : f === 1 ? "Esta es para mañana" : `Paciencia: faltan ${f} días`); return; }
  if (!d.abierta) { d.abierta = true; d.target = -Math.PI * 0.62; if (!estado.abiertas.includes(d.dia)) estado.abiertas.push(d.dia); save(estado); progreso(); setTimeout(() => modal(d.dia), 650); }
  else modal(d.dia);
}
let toastT; function aviso(t) { const n = el("toast"); n.textContent = t; n.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => n.classList.remove("on"), 2200); }

// ───────── Ventana con el contenido ─────────
function modal(dia) {
  const c = DIAS[dia - 1]; const cuerpo = el("mCuerpo"); let h = "";
  el("mDia").textContent = `Día ${dia}`; el("mTitulo").textContent = c.titulo;
  if (c.tipo === "foto") h += `<img class="foto" src="${esc(c.foto)}" alt="" onerror="this.outerHTML='<div class=&quot;foto-vacia&quot;>📷</div>'">`;
  if (c.texto) h += `<p>${esc(c.texto)}</p>`;
  if (c.tipo === "vale") { const f = estado.vales[dia]; h += `<div class="vale"><b>🎟️ ${esc(c.titulo)}</b>${esc(c.vale || "")}</div><button class="btn" id="canjear" ${f ? "disabled" : ""}>${f ? "Canjeado el " + esc(f) : "Canjear vale"}</button>`; }
  if (c.tipo === "cancion") h += `<a class="btn" href="${esc(c.enlace)}" target="_blank" rel="noopener">▶ Escuchar</a>`;
  if (c.tipo === "pista") h += `<p class="pista">${esc(c.pista)}</p>`;
  if (c.tipo === "quiz") h += `<p><b>${esc(c.pregunta)}</b></p><div class="opc">${c.opciones.map((o, i) => `<button data-i="${i}">${esc(o)}</button>`).join("")}</div><p id="quizRes"></p>`;
  if (c.tipo === "final") h += `<p class="final">${esc(c.final)}</p>`;
  cuerpo.innerHTML = h; el("mFirma").textContent = c.tipo === "final" || c.tipo === "mensaje" ? "— " + FIRMA : "";
  el("modal").hidden = false; el("cerrar").focus();
  const cj = el("canjear"); if (cj) cj.onclick = () => { const f = new Date().toLocaleDateString("es-ES"); estado.vales[dia] = f; save(estado); cj.disabled = true; cj.textContent = "Canjeado el " + f; };
  cuerpo.querySelectorAll(".opc button").forEach((b) => b.onclick = () => {
    const ok = +b.dataset.i === c.correcta; cuerpo.querySelectorAll(".opc button").forEach((x) => { x.disabled = true; if (+x.dataset.i === c.correcta) x.classList.add("ok"); });
    if (!ok) b.classList.add("mal"); el("quizRes").textContent = ok ? c.acierto : c.fallo; });
}
const cerrar = () => { el("modal").hidden = true; };
el("cerrar").addEventListener("click", cerrar);
el("modal").addEventListener("pointerdown", (e) => { if (e.target === el("modal")) cerrar(); });
addEventListener("keydown", (e) => { if (e.key === "Escape") cerrar(); });

// ───────── Bucle ─────────
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), .05), t = clock.elapsedTime, hoy = diaActual();
  for (const d of doors) {
    d.ang += (d.target - d.ang) * Math.min(1, dt * 6);
    d.pivot.rotation.y = d.ang;
    d.pivot.rotation.z = d.shake > 0 ? Math.sin(t * 40) * .05 * d.shake : 0; d.shake = Math.max(0, d.shake - dt * 3);
    d.glow.material.opacity = !d.abierta && d.dia <= hoy ? .18 + Math.sin(t * 3 + d.dia) * .12 : 0;
  }
  for (const b of bulbs) b.material.color.copy(b.userData.base).multiplyScalar(.55 + .45 * Math.sin(t * 2.2 + b.userData.ph));
  const p = sg.attributes.position;
  for (let i = 0; i < N; i++) {
    let y = p.getY(i) - vel[i] * dt, x = p.getX(i) + Math.sin(t * .6 + i) * dt * .15;
    if (y < -7) { y = 7; x = (Math.random() - .5) * 16; } p.setXYZ(i, x, y, p.getZ(i));
  }
  p.needsUpdate = true;
  const dist = camera.userData.dist || 10; camera.position.x += (parX * .6 - camera.position.x) * .05; const off = camera.userData.off || 0; camera.position.y += (off - parY * .4 - camera.position.y) * .05; camera.position.z = dist; camera.lookAt(0, off, 0);
  renderer.render(scene, camera);
});
resize();
