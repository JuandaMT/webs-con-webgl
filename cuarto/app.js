import * as THREE from './vendor/three/build/three.module.js';
import { RoomEnvironment } from './vendor/three/addons/environments/RoomEnvironment.js';

/* ============================================================
   Mi cuarto — plano 2D editable + 3D + vista desde la cama.
   Unidades internas: metros. Plano: x → derecha (desde la pared
   del baño), y → hacia abajo (desde la pared de arriba).
   Three: x = x, y = altura, z = y del plano.
   ============================================================ */

const $ = (s) => document.querySelector(s);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const cm = (m) => Math.round(m * 100);
const STORE = 'cuarto-v3';

/* ---------- catálogo de muebles (medidas sin girar) ---------- */
const TYPES = {
  bed:        { name: 'Cama',        w: 2.0,  d: 1.55, h: 0.55, col: '#7d93ab' },
  wardrobe:   { name: 'Armario',     w: 1.2,  d: 0.6,  h: 2.3,  col: '#cfc8bb' },
  nightstand: { name: 'Mesilla',     w: 0.4,  d: 0.4,  h: 0.45, col: '#b08a5e' },
  dresser:    { name: 'Cómoda',      w: 1.0,  d: 0.45, h: 0.8,  col: '#b9a58a' },
  desk:       { name: 'Escritorio',  w: 1.2,  d: 0.6,  h: 0.75, col: '#a99274' },
  shelf:      { name: 'Estantería',  w: 0.8,  d: 0.3,  h: 1.8,  col: '#9c8363' },
  rack:       { name: 'Barra + cómoda', w: 2.14, d: 0.5, h: 2.0, col: '#cfc8bb' },
  wallrack:   { name: 'Perchero de pared + cómoda', w: 1.6, d: 0.4, h: 2.1, col: '#cfc8bb' },
  shelfcol:   { name: 'Columna de baldas', w: 0.42, d: 0.45, h: 1.9, col: '#c9a46a' },
  wallshelf:  { name: 'Balda alta',  w: 1.4,  d: 0.3,  h: 0.04, z: 2.05, col: '#c9a46a' },
  floatnight: { name: 'Mesita flotante', w: 0.4, d: 0.3, h: 0.2, z: 0.45, col: '#c99a63' },
  bin:        { name: 'Papelera',    w: 0.27, d: 0.27, h: 0.3, col: '#2f343b' },
  drawers:    { name: 'Cómoda 4 cajones', w: 1.22, d: 0.45, h: 0.8, col: '#7d818a' },
  longhang:   { name: 'Barra larga + zapatero', w: 0.92, d: 0.5, h: 2.1, col: '#cfc8bb' },
  roundmirror:{ name: 'Espejo redondo', w: 1.0, d: 0.03, h: 1.0, z: 0.87, col: '#9fc3e6' },
  rail:       { name: 'Barra de pared', w: 1.0, d: 0.5, h: 1.0, z: 0.85, col: '#cfc8bb' },
  entry:      { name: 'Banco y ganchos', w: 0.62, d: 0.35, h: 1.9, col: '#a98a62' },
  shoerack:   { name: 'Zapatero', w: 0.8, d: 0.33, h: 0.5, col: '#8a6a47' },
  xbox:       { name: 'Xbox Series S', w: 0.275, d: 0.151, h: 0.065, z: 2.035, col: '#f1efe9' },
  mirror:     { name: 'Espejo',      w: 0.5,  d: 0.04, h: 1.7, col: '#9fc3e6' },
  rug:        { name: 'Alfombra',    w: 1.5,  d: 0.72, h: 0.02, col: '#b9b3a6' },
  pouf:       { name: 'Pouf',        w: 0.6,  d: 0.6,  h: 0.4,  col: '#8f6f9e' },
};

/* ---------- estado ---------- */
/* Propuestas (mismas que el artefacto). [tipo, x0, y0, x1, y1, giro, nombre, alto]
   Giro: cama 0 = cabecero a la derecha, 270 = arriba, 90 = abajo.
   Barras: 0 = frente hacia arriba, 180 = hacia abajo, 270 = hacia la izquierda. */
const PRESETS = {
  A: { name: 'A · Pared de ropa abajo', list: [
    ['rug', 1.05, 1.66, 2.55, 2.38], ['bed', 0.92, 0, 2.92, 1.55, 0], ['rack', 0.78, 2.5, 2.92, 3.0, 0],
    ['mirror', 2.88, 1.75, 2.92, 2.35, 90]] },
  B: { name: 'B · Ropa a los lados de la ventana', list: [
    ['rug', 1.05, 0.65, 2.55, 1.37], ['rack', 0.78, 0, 1.33, 0.45, 180, 'Barra', 2.1],
    ['dresser', 1.33, 0, 2.37, 0.45, 180, 'Cómoda bajo ventana'], ['rack', 2.37, 0, 2.92, 0.45, 180, 'Barra', 2.1],
    ['bed', 0.92, 1.45, 2.92, 3.0, 0]] },
  C: { name: 'C · Ropa en L junto a la entrada', list: [
    ['rug', 1.0, 1.68, 2.3, 2.38], ['bed', 0.92, 0, 2.92, 1.55, 0], ['rack', 1.42, 2.5, 2.92, 3.0, 0],
    ['rack', 2.42, 1.9, 2.92, 2.5, 270, 'Barra'], ['mirror', 0.84, 2.8, 1.34, 2.84, 0]] },
  D: { name: 'D · Cama girada, perchero de pared', list: [
    ['rug', 0.9, 2.0, 2.5, 2.55], ['bed', 1.37, 0, 2.92, 2.0, 270], ['nightstand', 0.97, 0.05, 1.37, 0.45],
    ['wallrack', 1.32, 2.6, 2.92, 3.0, 0, 'Perchero + cómoda'], ['mirror', 0.8, 2.96, 1.3, 3.0, 0]] },
  E: { name: 'E · Cama girada, cabecero abajo', list: [
    ['rug', 0.9, 0.55, 2.5, 1.0], ['rack', 0.78, 0, 1.33, 0.45, 180, 'Barra', 2.1],
    ['dresser', 1.33, 0, 2.37, 0.45, 180, 'Cómoda bajo ventana'], ['rack', 2.37, 0, 2.92, 0.45, 180, 'Barra', 2.1],
    ['bed', 1.37, 1.0, 2.92, 3.0, 90]] },
  F: { name: 'F · Cama girada y centrada', list: [
    ['rug', 0.9, 2.0, 2.5, 2.45], ['bed', 1.075, 0, 2.625, 2.0, 270], ['nightstand', 0.78, 0.05, 1.075, 0.4],
    ['nightstand', 2.625, 0.05, 2.92, 0.4], ['rack', 1.42, 2.5, 2.92, 3.0, 0], ['mirror', 0.84, 2.8, 1.34, 2.84, 0]] },
  G: { name: 'G · Cama girada, perchero de tubo y espejo enfrente', list: [
    ['rug', 0.9, 2.0, 2.5, 2.55], ['bed', 1.37, 0, 2.92, 2.0, 270], ['nightstand', 0.97, 0.05, 1.37, 0.45],
    ['wallshelf', 0.78, 2.7, 2.3, 3.0, 0, 'Balda larga', 0.04, { z: 2.1 }],
    ['rack', 0.78, 2.55, 1.35, 3.0, 0, 'Barra', 2.1, { style: 'white', noTop: true }],
    ['shelfcol', 1.35, 2.55, 1.77, 3.0, 0, 'Baldas', 1.9, { style: 'white' }],
    ['rack', 1.77, 2.55, 2.3, 3.0, 0, 'Barra', 2.1, { style: 'white', noTop: true }],
    ['mirror', 2.35, 2.96, 2.9, 3.0, 0]] },
  H: { name: 'H · A con tu armario dibujado', proj: { z: 2.05, shelf: true }, list: [
    ['rug', 1.05, 1.66, 2.55, 2.38], ['bed', 0.92, 0, 2.92, 1.55, 0], ['longhang', 0.78, 2.5, 1.7, 3.0, 0],
    ['drawers', 1.7, 2.55, 2.92, 3.0, 0], ['wallshelf', 0.78, 2.75, 2.92, 3.0, 0, 'Balda alta', 0.04, { z: 2.05 }],
    ['wallshelf', 2.67, 0.1, 2.92, 2.9, 270, 'Balda del cabecero', 0.04, { z: 1.95 }],
    ['floatnight', 2.62, 1.6, 2.92, 2.0, 270, 'Mesita flotante', 0.2, { z: 0.45 }], ['bin', 2.64, 1.67, 2.9, 1.93, 0],
    ['roundmirror', 1.81, 2.97, 2.81, 3.0, 0, 'Espejo Ø 100', 1.0, { z: 0.87 }]] },
  I: { name: 'I · A con tu armario, cómoda a la izquierda', proj: { z: 2.05, shelf: true }, list: [
    ['rug', 1.05, 1.66, 2.55, 2.38], ['bed', 0.92, 0, 2.92, 1.55, 0], ['drawers', 0.78, 2.55, 2.0, 3.0, 0],
    ['longhang', 2.0, 2.5, 2.92, 3.0, 0], ['wallshelf', 0.78, 2.75, 2.92, 3.0, 0, 'Balda alta', 0.04, { z: 2.05 }],
    ['wallshelf', 2.67, 0.1, 2.92, 2.9, 270, 'Balda del cabecero', 0.04, { z: 1.95 }],
    ['floatnight', 2.62, 1.6, 2.92, 2.0, 270, 'Mesita flotante', 0.2, { z: 0.45 }], ['bin', 2.64, 1.67, 2.9, 1.93, 0],
    ['roundmirror', 0.89, 2.97, 1.89, 3.0, 0, 'Espejo Ø 100', 1.0, { z: 0.87 }]] },
  J: { name: 'J · Ropa en L con tus piezas', proj: { z: 2.05, shelf: true }, list: [
    ['rug', 1.05, 1.66, 2.3, 2.38], ['bed', 0.92, 0, 2.92, 1.55, 0], ['drawers', 0.78, 2.55, 2.0, 3.0, 0],
    ['longhang', 2.0, 2.5, 2.92, 3.0, 0], ['rack', 2.42, 2.02, 2.92, 2.5, 270, 'Barra rincón', 2.0],
    ['wallshelf', 0.78, 2.75, 2.92, 3.0, 0, 'Balda alta', 0.04, { z: 2.05 }],
    ['wallshelf', 2.67, 0.1, 2.92, 2.0, 270, 'Balda del cabecero', 0.04, { z: 1.95 }],
    ['floatnight', 2.62, 1.6, 2.92, 2.0, 270, 'Mesita flotante', 0.2, { z: 0.45 }], ['bin', 2.64, 1.67, 2.9, 1.93, 0],
    ['roundmirror', 0.89, 2.97, 1.89, 3.0, 0, 'Espejo Ø 100', 1.0, { z: 0.87 }]] },
  K: { name: 'K · Cómoda junto a la cama, espejo encima', proj: { z: 2.09, shelf: true }, list: [
    ['rug', 1.05, 1.66, 2.3, 2.38], ['bed', 0.92, 0, 2.92, 1.55, 0],
    ['longhang', 0.78, 2.5, 1.98, 3.0, 0],
    ['drawers', 2.47, 1.55, 2.92, 3.0, 270, 'Cómoda 4 cajones (mesilla)', 0.8, { asNight: true }],
    ['wallshelf', 0.78, 2.75, 2.92, 3.0, 0, 'Balda alta', 0.04, { z: 2.0 }],
    ['wallshelf', 2.67, 0.1, 2.92, 2.75, 270, 'Balda del cabecero', 0.04, { z: 2.0 }],
    ['bin', 2.03, 2.68, 2.3, 2.95, 0],
    ['roundmirror', 2.89, 1.775, 2.92, 2.775, 270, 'Espejo Ø 100', 1.0, { z: 0.87 }]] },
  L: { name: 'L · Perchero sobre la cómoda y espejo con balda', proj: { z: 2.2, shelf: true }, list: [
    ['rug', 1.05, 1.66, 2.3, 2.38], ['bed', 0.92, 0, 2.92, 1.55, 0],
    ['wallrack', 2.47, 1.55, 2.92, 3.0, 270, 'Perchero + cómoda', 1.95, { asNight: true, noTop: true }],
    ['wallshelf', 0.78, 2.75, 2.92, 3.0, 0, 'Balda continua (entrada)', 0.04, { z: 2.1 }],
    ['wallshelf', 2.67, 0.1, 2.92, 2.75, 270, 'Balda continua (cabecero)', 0.04, { z: 2.1 }],
    ['wallshelf', 0.85, 2.7, 2.4, 3.0, 0, 'Balda de madera', 0.04, { z: 0.8 }],
    ['bin', 0.9, 2.68, 1.17, 2.95, 0],
    ['roundmirror', 1.12, 2.97, 2.12, 3.0, 0, 'Espejo Ø 100', 1.0, { z: 0.87 }]] },
  M: { name: 'M · Por zonas: noche, vestir, salida y ocio', proj: { z: 2.09, shelf: true }, list: [
    ['rug', 1.05, 1.66, 2.3, 2.4], ['bed', 0.92, 0, 2.92, 1.55, 0],
    // noche + vestir: cómoda de 6 cajones junto a la cama (lámpara y cargador) con la barra encima
    ['drawers', 2.52, 1.55, 2.92, 2.95, 270, 'Cómoda 6 cajones', 0.72, { cols: 3, rows: 2, nightKit: true }],
    ['rail', 2.42, 1.95, 2.92, 2.95, 270, 'Barra de ropa', 1.0, { z: 0.85 }],
    // ocio: balda alta del cabecero con el proyector y la Xbox
    ['wallshelf', 2.67, 0.1, 2.92, 2.75, 270, 'Balda alta (proyector y Xbox)', 0.035, { z: 2.0 }],
    ['xbox', 2.75, 1.06, 2.9, 1.335, 270, 'Xbox Series S', 0.065, { z: 2.035 }],
    // salida: ganchos (moto y gym) sobre una balda larga con casco, llaves y perfumes; papelera debajo; espejo encima
    ['entry', 0.78, 2.85, 1.4, 3.0, 0, 'Ganchos moto y gym', 1.9, { hooksOnly: true }],
    ['bin', 0.95, 2.7, 1.22, 2.97, 0],
    ['wallshelf', 0.78, 2.72, 2.4, 3.0, 0, 'Balda: casco, llaves y perfumes', 0.035, { z: 0.85, keys: true, moto: true }],
    ['roundmirror', 1.45, 2.97, 2.45, 3.0, 0, 'Espejo Ø 100', 1.0, { z: 0.9 }],
    // de vez en cuando: juegos de mesa en la balda alta de la entrada
    ['wallshelf', 0.78, 2.75, 2.92, 3.0, 0, 'Balda alta (juegos de mesa)', 0.035, { z: 2.0, games: true, gamesAt: 0.15 }]] },
  N: { name: 'N · M con zapatero', proj: { z: 2.09, shelf: true }, list: [
    ['rug', 1.05, 1.66, 2.3, 2.4], ['bed', 0.92, 0, 2.92, 1.55, 0],
    // noche + vestir: cómoda de 6 cajones junto a la cama (lámpara y cargador) con la barra encima
    ['drawers', 2.52, 1.55, 2.92, 2.95, 270, 'Cómoda 6 cajones', 0.72, { cols: 3, rows: 2, nightKit: true }],
    ['rail', 2.42, 1.95, 2.92, 2.95, 270, 'Barra de ropa', 1.0, { z: 0.85 }],
    // ocio: balda alta del cabecero con el proyector y la Xbox
    ['wallshelf', 2.67, 0.1, 2.92, 2.75, 270, 'Balda alta (proyector y Xbox)', 0.035, { z: 2.0 }],
    ['xbox', 2.75, 1.06, 2.9, 1.335, 270, 'Xbox Series S', 0.065, { z: 2.035 }],
    // salida: ganchos (moto y gym) sobre una balda larga con casco, llaves y perfumes; papelera debajo; espejo encima
    ['entry', 0.78, 2.85, 1.4, 3.0, 0, 'Ganchos moto y gym', 1.9, { hooksOnly: true }],
    ['shoerack', 0.78, 2.67, 1.58, 3.0, 0, 'Zapatero'],
    ['bin', 2.06, 2.7, 2.33, 2.97, 0],
    ['wallshelf', 0.78, 2.72, 2.4, 3.0, 0, 'Balda: casco, llaves y perfumes', 0.035, { z: 0.85, keys: true, moto: true }],
    ['roundmirror', 1.45, 2.97, 2.45, 3.0, 0, 'Espejo Ø 100', 1.0, { z: 0.9 }],
    // de vez en cuando: juegos de mesa en la balda alta de la entrada
    ['wallshelf', 0.78, 2.75, 2.92, 3.0, 0, 'Balda alta (juegos de mesa)', 0.035, { z: 2.0, games: true, gamesAt: 0.15 }]] },
  O: { name: 'O · N con el espejo junto a la puerta', proj: { z: 2.09, shelf: true }, list: [
    ['rug', 1.05, 1.66, 2.3, 2.4], ['bed', 0.92, 0, 2.92, 1.55, 0],
    // noche + vestir: cómoda de 6 cajones junto a la cama (lámpara y cargador) con la barra encima
    ['drawers', 2.52, 1.55, 2.92, 2.95, 270, 'Cómoda 6 cajones', 0.72, { cols: 3, rows: 2, nightKit: true }],
    ['rail', 2.42, 1.95, 2.92, 2.95, 270, 'Barra de ropa', 1.0, { z: 0.85 }],
    // ocio: balda alta del cabecero con el proyector y la Xbox
    ['wallshelf', 2.67, 0.1, 2.92, 2.75, 270, 'Balda alta (proyector y Xbox)', 0.035, { z: 2.0 }],
    ['xbox', 2.75, 1.06, 2.9, 1.335, 270, 'Xbox Series S', 0.065, { z: 2.035 }],
    // salida: ganchos (moto y gym) sobre una balda larga con casco, llaves y perfumes; papelera debajo; espejo encima
    ['entry', 1.82, 2.85, 2.44, 3.0, 0, 'Ganchos moto y gym', 1.9, { hooksOnly: true, flip: true }],
    ['shoerack', 0.78, 2.67, 1.58, 3.0, 0, 'Zapatero'],
    ['bin', 2.06, 2.7, 2.33, 2.97, 0],
    ['wallshelf', 0.78, 2.72, 2.4, 3.0, 0, 'Balda: casco, llaves y perfumes', 0.035, { z: 0.85, keys: true, moto: true, flip: true }],
    ['roundmirror', 0.83, 2.97, 1.83, 3.0, 0, 'Espejo Ø 100', 1.0, { z: 0.9 }],
    // de vez en cuando: juegos de mesa en la balda alta de la entrada
    ['wallshelf', 0.78, 2.75, 2.92, 3.0, 0, 'Balda alta (juegos de mesa)', 0.035, { z: 2.0, games: true, gamesAt: 0.15 }]] },
};
function makePreset(key) {
  let id = 1;
  const items = PRESETS[key].list.map(([type, x0, y0, x1, y1, rot = 0, name, h, opts = {}]) => {
    const sw = rot % 180 !== 0, bw = x1 - x0, bh = y1 - y0, T = TYPES[type];
    return { id: id++, type, name: name || T.name, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: sw ? bh : bw, d: sw ? bw : bh, h: h || T.h, z: 0, rot, ...opts };
  });
  return {
    v: 3,
    preset: key,
    room: { W: 2.92, D: 3.0, H: 2.5, doorW: 0.68, win: { wall: 'top', w: 1.0, sill: 0.9, head: 2.0 } },
    items,
    screen: { yc: 1.51, width: 2.16, top: 2.1 },   // la cortina es fija
    proj: { x: 2.8, y: 1.51, z: 2.15, ratio: 1.3, on: true, ...(PRESETS[key].proj || {}) },
    nextId: id,
  };
}
const presetA = () => makePreset('A');

let S = load() || presetA();
let sel = null;            // id de mueble | 'proj' | 'screen' | null
let mode = 'split';
const history = [];

function load() {
  try {
    const j = JSON.parse(localStorage.getItem(STORE));
    if (j && j.v === 3 && j.items && j.room && j.room.win) return j;
  } catch (e) { /* sin almacenamiento */ }
  return null;
}
function persist() { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) { /* ok */ } }
function snapshot() {
  history.push(JSON.stringify(S));
  if (history.length > 60) history.shift();
  $('#undoBtn').disabled = history.length < 2;
}
function undo() {
  if (history.length < 2) return;
  history.pop();
  S = JSON.parse(history[history.length - 1]);
  if (!getSel()) sel = null;
  persist(); refresh(true);
  $('#undoBtn').disabled = history.length < 2;
}
const getItem = (id) => S.items.find((i) => i.id === id);
const getSel = () => (typeof sel === 'number' ? getItem(sel) : null);

/* ---------- geometría ---------- */
function rect(it) {
  const sw = it.rot % 180 !== 0;
  const hw = (sw ? it.d : it.w) / 2, hd = (sw ? it.w : it.d) / 2;
  return { x0: it.cx - hw, x1: it.cx + hw, y0: it.cy - hd, y1: it.cy + hd };
}
function toWorld(it, lx, ly) {
  const a = (it.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return { x: it.cx + lx * c - ly * s, y: it.cy + lx * s + ly * c };
}
const stubRect = () => ({ x0: S.room.doorW, x1: S.room.doorW + 0.1, y0: S.room.D - 0.7, y1: S.room.D });
// pilar que sobresale 10 cm en la pared de arriba (croquis), alineado con el muro de la puerta
const pilarRect = () => ({ x0: S.room.doorW + 0.1 - 0.33, x1: S.room.doorW + 0.1, y0: 0, y1: 0.1 });
function winSpan() {
  const w = S.room.win;
  if (!w || w.wall === 'none') return null;
  const c = w.wall === 'top' ? (S.room.doorW + 0.1 + S.room.W) / 2 : S.room.D / 2;
  return { c, a0: c - w.w / 2, a1: c + w.w / 2 };
}
const BATH_DOOR = { y0: 1.57, y1: 2.27 };   // puerta del baño en la pared de la pantalla
const HALL = 0.8;                            // pasillo que sigue hacia arriba
function wallRects() {
  const { W, D } = S.room, B = 1.5;
  return [
    { x0: -B, x1: W + B, y0: -B, y1: 0, wall: 'arriba' },
    { x0: -B, x1: W + B, y0: D, y1: D + B, wall: 'abajo' },
    { x0: -B, x1: 0, y0: -B, y1: D + B, wall: 'baño' },
    { x0: W, x1: W + B, y0: -B, y1: D + B, wall: 'derecha' },
    { ...stubRect(), wall: 'puerta' },
    { ...pilarRect(), wall: 'pilar' },
  ];
}
const overlap1 = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);

function eyePoint() {
  const bed = S.items.find((i) => i.type === 'bed');
  if (!bed) return null;
  const p = toWorld(bed, bed.w / 2 - 0.6, 0);
  return { x: p.x, y: p.y, z: 0.95, bed };
}
function imageGeom() {
  const { proj: P, screen: sc } = S;
  const iw = Math.max(0.05, P.x / P.ratio), ih = (iw * 9) / 16;
  const sh = (sc.width * 9) / 16;
  return { iw, ih, sh, top: sc.top, zc: sc.top - ih / 2 };
}

/* ---------- análisis: choques, huecos, avisos ---------- */
function analyze() {
  const { W, D, doorW } = S.room;
  const out = { overlaps: new Set(), gaps: [], list: [] };
  const rects = S.items.filter((i) => i.type !== 'rug' && i.type !== 'bin' && !(i.z > 0.4) && !(i.type === 'entry' && i.hooksOnly)).map((it) => ({ it, r: rect(it) }));
  const walls = wallRects();

  // choques entre muebles / con la pared / puerta
  rects.forEach(({ it, r }, i) => {
    for (let j = i + 1; j < rects.length; j++) {
      const q = rects[j].r;
      if (overlap1(r.x0, r.x1, q.x0, q.x1) > 0.005 && overlap1(r.y0, r.y1, q.y0, q.y1) > 0.005) {
        out.overlaps.add(it.id); out.overlaps.add(rects[j].it.id);
        out.list.push(['bad', `${it.name} y ${rects[j].it.name} se pisan.`]);
      }
    }
    const s = stubRect(), pl = pilarRect();
    const outside = r.x0 < -0.005 || r.y0 < -0.005 || r.x1 > W + 0.005 || r.y1 > D + 0.005;
    if (outside) { out.overlaps.add(it.id); out.list.push(['bad', `${it.name} se sale de la habitación.`]); }
    else if (overlap1(r.x0, r.x1, s.x0, s.x1) > 0.005 && overlap1(r.y0, r.y1, s.y0, s.y1) > 0.005) {
      out.overlaps.add(it.id); out.list.push(['bad', `${it.name} choca con el muro de la puerta.`]);
    } else if (overlap1(r.x0, r.x1, pl.x0, pl.x1) > 0.005 && overlap1(r.y0, r.y1, pl.y0, pl.y1) > 0.005) {
      out.overlaps.add(it.id); out.list.push(['bad', `${it.name} choca con el pilar.`]);
    }
    if (overlap1(r.x0, r.x1, 0, doorW) > 0.005 && overlap1(r.y0, r.y1, D - 0.8, D) > 0.005) {
      out.overlaps.add(it.id); out.list.push(['bad', `${it.name} tapa la entrada.`]);
    }
  });

  // huecos libres (cotas) entre pares de muebles y con paredes
  const boxes = rects.map((o) => ({ ...o.r, name: o.it.name, item: true }));
  const all = boxes.concat(walls.map((w) => ({ ...w, name: 'pared ' + w.wall, item: false })));
  const blockers = boxes.concat([{ ...stubRect(), name: 'puerta' }, { ...pilarRect(), name: 'pilar' }], S.items.filter((i) => i.type === 'bin').map((i) => ({ ...rect(i), name: i.name })));
  const seen = new Set();
  boxes.forEach((a, i) => {
    all.forEach((b, j) => {
      if (a === b || (b.item && j < i)) return;
      // vertical
      const ox0 = Math.max(a.x0, b.x0), ox1 = Math.min(a.x1, b.x1);
      if (ox1 - ox0 > 0.08) {
        let y0, y1;
        if (b.y0 >= a.y1 - 1e-6) { y0 = a.y1; y1 = b.y0; } else if (a.y0 >= b.y1 - 1e-6) { y0 = b.y1; y1 = a.y0; }
        if (y0 !== undefined) addGap({ v: true, x0: ox0, x1: ox1, y0, y1 }, a, b);
      }
      const oy0 = Math.max(a.y0, b.y0), oy1 = Math.min(a.y1, b.y1);
      if (oy1 - oy0 > 0.08) {
        let x0, x1;
        if (b.x0 >= a.x1 - 1e-6) { x0 = a.x1; x1 = b.x0; } else if (a.x0 >= b.x1 - 1e-6) { x0 = b.x1; x1 = a.x0; }
        if (x0 !== undefined) addGap({ v: false, x0, x1, y0: oy0, y1: oy1 }, a, b);
      }
    });
  });
  out.gaps.push({ v: false, x0: 0, x1: doorW, y0: D - 0.35, y1: D - 0.35, len: doorW, toWall: true, a: 'puerta', b: 'puerta' });
  function addGap(g, a, b) {
    const len = g.v ? g.y1 - g.y0 : g.x1 - g.x0;
    if (len < 0.03 || len > 1.8) return;
    // ¿hay otro mueble en medio?
    for (const k of blockers) {
      if (k === a || k === b) continue;
      if (overlap1(g.x0, g.x1, k.x0, k.x1) > 0.01 && overlap1(g.y0, g.y1, k.y0, k.y1) > 0.01) return;
    }
    const key = [a.name, b.name].sort().join('|') + (g.v ? 'v' : 'h');
    if (seen.has(key)) return;
    seen.add(key);
    g.len = len; g.a = a.name; g.b = b.name; g.toWall = !b.item;
    out.gaps.push(g);
    if (len < 0.6 && !g.toWall) out.list.push(['warn', `Paso de ${cm(len)} cm entre ${a.name} y ${b.name} (mínimo cómodo ≈ 60 cm).`]);
  }

  // armario: espacio delante para abrir puertas
  for (const it of S.items.filter((i) => i.type === 'wardrobe')) {
    const r = rect(it);
    const front = out.gaps.find((g) => g.v && g.y1 <= r.y0 + 0.001 && Math.abs(g.y1 - r.y0) < 0.001 && overlap1(g.x0, g.x1, r.x0, r.x1) > 0.1 && it.rot === 0);
    if (front && front.len < 0.6) out.list.push(['warn', `Delante del ${it.name} quedan ${cm(front.len)} cm: puertas correderas o abatibles pequeñas.`]);
  }

  // pantalla / proyector
  const { iw, ih, top } = imageGeom();
  const { proj: P, screen: sc } = S;
  const eye = eyePoint();
  const imgL = P.y - iw / 2, imgR = P.y + iw / 2, scL = sc.yc - sc.width / 2, scR = sc.yc + sc.width / 2;
  if (overlap1(scL, scR, BATH_DOOR.y0, BATH_DOOR.y1) > 0.01) out.list.push(['warn', 'La pantalla tapa la puerta del baño: tendrá que ser enrollable (cortina) para poder entrar.']);
  if (scL < -0.001 || scR > D + 0.001) out.list.push(['bad', 'La pantalla se sale de la pared.']);
  if (P.on) {
    const spill = Math.max(scL - imgL, imgR - scR, 0);
    if (spill > 0.02) out.list.push(['warn', `La imagen (${cm(iw)} cm) se sale ${cm(spill)} cm de la pantalla. Aparta/acerca el proyector, céntralo o usa más zoom (relación mayor).`]);
    else out.list.push(['ok', `La imagen de ${cm(iw)} × ${cm(ih)} cm cabe en la pantalla.`]);
    if (imgL < -0.001 || imgR > D + 0.001) out.list.push(['warn', 'Parte de la imagen cae fuera de la pared de la pantalla.']);
    if (top - ih < 0.5) out.list.push(['warn', 'La imagen queda muy baja (por debajo de 50 cm del suelo).']);
    const hit = beamBlocked({ x: P.x, y: P.y, z: P.z }, [
      { x: 0, y: P.y, z: top - ih / 2 }, { x: 0, y: imgL, z: top }, { x: 0, y: imgR, z: top },
      { x: 0, y: imgL, z: top - ih }, { x: 0, y: imgR, z: top - ih }], null);
    if (hit) out.list.push(['bad', `${hit} interrumpe el haz del proyector.`]);
    if (eye) {
      const v1 = { x: -eye.x, y: imgL - eye.y }, v2 = { x: -eye.x, y: imgR - eye.y };
      const ang = (Math.acos((v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y))) * 180) / Math.PI;
      const off = (Math.atan2(Math.abs(P.y - eye.y), eye.x) * 180) / Math.PI;
      out.angle = ang; out.off = off; out.dist = eye.x;
      const q = ang < 25 ? ['warn', 'pequeña'] : ang <= 50 ? ['ok', 'buena'] : ['warn', 'demasiado grande, cansa la vista'];
      out.list.push([q[0], `Desde la cama (a ${eye.x.toFixed(1)} m) la imagen ocupa ${Math.round(ang)}° de visión: ${q[1]}.`]);
      if (off > 25) out.list.push(['warn', `La pantalla queda a ${Math.round(off)}° de tu eje de visión: muy de lado.`]);
      const sh = beamBlocked({ x: eye.x, y: eye.y, z: eye.z }, [{ x: 0, y: P.y, z: top - ih / 2 }, { x: 0, y: imgL, z: top - ih / 2 }, { x: 0, y: imgR, z: top - ih / 2 }], eye.bed);
      if (sh) out.list.push(['bad', `${sh} te tapa la vista de la pantalla desde la cama.`]);
    }
  } else if (eye) out.list.push(['ok', 'Proyector apagado: no se comprueba el haz.']);
  // armario abierto, ventana y giro de cabeza
  const hang = S.items.filter((i) => i.type === 'rack' || i.type === 'wallrack' || i.type === 'longhang' || i.type === 'rail').reduce((t, i) => t + Math.max(0, i.w - 0.1), 0);
  if (hang > 0) out.list.push([hang >= 1.8 ? 'ok' : hang >= 1.2 ? 'warn' : 'bad', `Barra para colgar: ${hang.toFixed(1)} m.`]);
  const span = winSpan();
  if (span) {
    const wl = S.room.win.wall;
    const blk = S.items.filter((i) => i.h > 0.9 && i.type !== 'bed' && i.type !== 'rug' && i.type !== 'mirror' && (() => { const r = rect(i);
      return wl === 'top' ? r.y0 < 0.05 && overlap1(r.x0, r.x1, span.a0, span.a1) > 0.02 : r.x1 > S.room.W - 0.05 && overlap1(r.y0, r.y1, span.a0, span.a1) > 0.02; })());
    const mir = S.items.filter((i) => i.type === 'mirror' && (() => { const r = rect(i); return wl === 'right' && r.x1 > S.room.W - 0.05 && overlap1(r.y0, r.y1, span.a0, span.a1) > 0.02; })());
    [...blk, ...mir].forEach((i) => out.list.push(['bad', `${i.name} tapa la ventana.`]));
  }
  if (eye) {
    const a = (eye.bed.rot * Math.PI) / 180, face = { x: -Math.cos(a), y: -Math.sin(a) };
    const vx = -eye.x, vy = S.screen.yc - eye.y, turn = (Math.acos((vx * face.x + vy * face.y) / Math.hypot(vx, vy)) * 180) / Math.PI;
    out.turn = turn;
    if (turn > 25) out.list.push(['warn', `Para ver la pantalla desde la almohada giras la cabeza ${Math.round(turn)}°.`]);
  }
  if (S.proj.shelf) out.list.push(['ok', `Proyector apoyado en la balda del cabecero, a ${Math.round(S.proj.z * 100)} cm del suelo.`]);
  if (!S.items.some((i) => i.type === 'bed')) out.list.push(['warn', 'No hay cama en el plano.']);
  if (out.list.every((l) => l[0] === 'ok') || !out.list.length) out.list.push(['ok', 'Sin choques ni pasos estrechos.']);
  return out;
}
function beamBlocked(from, targets, ignore) {
  for (const t of targets) {
    for (let k = 0.04; k < 0.97; k += 0.02) {
      const p = { x: from.x + (t.x - from.x) * k, y: from.y + (t.y - from.y) * k, z: from.z + (t.z - from.z) * k };
      for (const it of S.items) {
        if (it === ignore) continue;
        const r = rect(it);
        if (p.x > r.x0 && p.x < r.x1 && p.y > r.y0 && p.y < r.y1 && p.z > (it.z || 0) && p.z < (it.z || 0) + it.h) return it.name;
      }
    }
  }
  return null;
}

/* ============================================================
   PLANO 2D
   ============================================================ */
const planC = $('#plan');
const g = planC.getContext('2d');
let sc2 = 100, ox = 0, oy = 0, A = null;
const X = (x) => ox + x * sc2, Y = (y) => oy + y * sc2;

function resizePlan() {
  const r = planC.getBoundingClientRect();
  if (!r.width) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  planC.width = Math.round(r.width * dpr); planC.height = Math.round(r.height * dpr);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  planC._w = r.width; planC._h = r.height;
  const { W, D } = S.room;
  const tw = W + 0.9 + 0.5, th = D + 0.55 + HALL + 0.75;
  sc2 = Math.min((r.width - 16) / tw, (r.height - 30) / th);
  ox = (r.width - tw * sc2) / 2 + 0.9 * sc2;
  oy = (r.height - th * sc2) / 2 + (0.55 + HALL) * sc2 - 10;
  drawPlan();
}
function rr(x, y, w, h, r) { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); }
function tag(text, x, y, color = '#ebe7df', bg = 'rgba(16,18,22,.85)') {
  g.font = '600 11px system-ui,sans-serif';
  const w = g.measureText(text).width + 10;
  g.fillStyle = bg; rr(x - w / 2, y - 9, w, 18, 9); g.fill();
  g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x, y + 0.5);
}
function drawPlan() {
  if (!planC._w) return;
  const { W, D, doorW } = S.room;
  const w = planC._w, h = planC._h;
  g.clearRect(0, 0, w, h);

  // baño (zona izquierda)
  g.fillStyle = '#1b1e24'; g.fillRect(X(-0.8), Y(0.39), 0.8 * sc2, (D + 0.1 - 0.39) * sc2);
  g.save(); g.translate(X(-0.4), Y((D + 0.39) / 2)); g.rotate(-Math.PI / 2);
  g.fillStyle = '#4a5160'; g.font = `700 ${Math.max(12, sc2 * 0.16)}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('BAÑO', 0, 0); g.restore();

  // pasillo que sigue hacia arriba (croquis)
  const pl = pilarRect();
  const hg = g.createLinearGradient(0, Y(-HALL), 0, Y(0));
  hg.addColorStop(0, 'rgba(215,200,170,0)'); hg.addColorStop(1, 'rgba(215,200,170,.9)');
  g.fillStyle = hg; g.fillRect(X(0), Y(-HALL), (pl.x0) * sc2, HALL * sc2);
  g.fillStyle = '#9aa1ad'; g.font = '600 11px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('pasillo ↑', X(pl.x0 / 2), Y(-HALL * 0.45));

  // suelo + cuadrícula 50 cm
  g.fillStyle = '#d7c8aa'; g.fillRect(X(0), Y(0), W * sc2, D * sc2);
  g.strokeStyle = 'rgba(80,60,30,.13)'; g.lineWidth = 1; g.beginPath();
  for (let x = 0.5; x < W; x += 0.5) { g.moveTo(X(x), Y(0)); g.lineTo(X(x), Y(D)); }
  for (let y = 0.5; y < D; y += 0.5) { g.moveTo(X(0), Y(y)); g.lineTo(X(W), Y(y)); }
  g.stroke();

  // puerta: giro
  if ($('#showDoor').checked) {
    g.fillStyle = 'rgba(90,169,255,.10)'; g.strokeStyle = 'rgba(90,169,255,.55)'; g.setLineDash([4, 4]); g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(X(0), Y(D)); g.arc(X(0), Y(D), doorW * sc2, 0, -Math.PI / 2, true); g.closePath(); g.fill(); g.stroke();
    g.setLineDash([]);
  }

  // paredes
  g.fillStyle = '#3d434e';
  const t = 0.1;
  g.fillRect(X(pl.x0), Y(-t), (W + t - pl.x0) * sc2, t * sc2);        // arriba (desde el pilar)
  g.fillRect(X(pl.x0), Y(-HALL), t * sc2, (HALL) * sc2);              // pared del pasillo
  g.fillRect(X(pl.x0), Y(0), (pl.x1 - pl.x0) * sc2, pl.y1 * sc2);     // pilar
  g.fillRect(X(W), Y(-t), t * sc2, (D + 2 * t) * sc2);               // derecha
  g.fillRect(X(-t), Y(-HALL), t * sc2, (D + t + HALL) * sc2);            // pared del baño / pasillo
  g.fillRect(X(doorW + 0.1), Y(D), (W - doorW - 0.1 + t) * sc2, t * sc2); // abajo
  const s = stubRect(); g.fillRect(X(s.x0), Y(s.y0), 0.1 * sc2, (s.y1 - s.y0 + t) * sc2);
  g.fillStyle = '#9aa1ad'; g.font = '600 11px system-ui'; g.textAlign = 'center'; g.textBaseline = 'top';
  g.fillText('▲ entrada', X(doorW / 2), Y(D) + 0.12 * sc2);

  // puerta del baño (en la pared de la pantalla)
  g.fillStyle = '#b79b72'; g.fillRect(X(-t), Y(BATH_DOOR.y0), t * sc2, (BATH_DOOR.y1 - BATH_DOOR.y0) * sc2);
  g.strokeStyle = 'rgba(183,155,114,.6)'; g.lineWidth = 1; g.setLineDash([3, 3]);
  g.beginPath(); g.moveTo(X(-t), Y(BATH_DOOR.y0)); g.arc(X(-t), Y(BATH_DOOR.y0), (BATH_DOOR.y1 - BATH_DOOR.y0) * sc2, Math.PI / 2, 0, true); g.stroke(); g.setLineDash([]);
  g.save(); g.translate(X(-0.28), Y((BATH_DOOR.y0 + BATH_DOOR.y1) / 2)); g.rotate(-Math.PI / 2); tag('puerta baño', 0, 0, '#d9c29a'); g.restore();

  // muebles
  S.items.filter((i) => i.type === 'rug').forEach(drawItem);
  S.items.filter((i) => i.type !== 'rug').forEach(drawItem);
  const sp = winSpan();
  if (sp) {
    g.fillStyle = '#4fa3ff';
    if (S.room.win.wall === 'top') g.fillRect(X(sp.a0), Y(-t), S.room.win.w * sc2, t * sc2);
    else g.fillRect(X(W), Y(sp.a0), t * sc2, S.room.win.w * sc2);
    g.save(); g.fillStyle = '#7fbaff'; g.font = '600 10px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (S.room.win.wall === 'top') g.fillText('ventana', X(sp.c), Y(-t) - 8);
    else { g.translate(X(W) + t * sc2 + 9, Y(sp.c)); g.rotate(Math.PI / 2); g.fillText('ventana', 0, 0); }
    g.restore();
  }

  // pantalla, haz, ojos
  const { iw } = imageGeom();
  const P = S.proj, sc = S.screen;
  const eye = eyePoint();
  if (P.on && $('#showEye').checked && eye) {
    g.fillStyle = 'rgba(108,192,139,.10)'; g.strokeStyle = 'rgba(108,192,139,.55)'; g.setLineDash([5, 4]); g.lineWidth = 1;
    g.beginPath(); g.moveTo(X(eye.x), Y(eye.y)); g.lineTo(X(0), Y(P.y - iw / 2)); g.lineTo(X(0), Y(P.y + iw / 2)); g.closePath(); g.fill(); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#6cc08b'; g.beginPath(); g.arc(X(eye.x), Y(eye.y), 4, 0, 7); g.fill();
    if (A && A.angle) tag(`${Math.round(A.angle)}°`, X(eye.x * 0.6), Y(eye.y + (P.y - eye.y) * 0.4), '#6cc08b');
  }
  if (P.on) {
    g.fillStyle = 'rgba(255,214,102,.20)'; g.strokeStyle = 'rgba(255,214,102,.8)'; g.lineWidth = 1; g.setLineDash([3, 3]);
    g.beginPath(); g.moveTo(X(P.x), Y(P.y)); g.lineTo(X(0.02), Y(P.y - iw / 2)); g.lineTo(X(0.02), Y(P.y + iw / 2)); g.closePath(); g.fill(); g.stroke(); g.setLineDash([]);
    g.strokeStyle = '#ffd666'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(X(0.05), Y(P.y - iw / 2)); g.lineTo(X(0.05), Y(P.y + iw / 2)); g.stroke();
  }
  g.strokeStyle = sel === 'screen' ? '#f0b35b' : '#5aa9ff'; g.lineWidth = 6; g.lineCap = 'round';
  g.beginPath(); g.moveTo(X(0.0), Y(sc.yc - sc.width / 2)); g.lineTo(X(0.0), Y(sc.yc + sc.width / 2)); g.stroke(); g.lineCap = 'butt';
  g.fillStyle = '#5aa9ff';
  [sc.yc - sc.width / 2, sc.yc + sc.width / 2].forEach((yy) => { g.beginPath(); g.arc(X(0), Y(yy), 5, 0, 7); g.fill(); });
  g.save(); g.translate(X(0) + 12, Y(sc.yc)); g.rotate(-Math.PI / 2); tag(`Pantalla ${cm(sc.width)} cm`, 0, 0, '#9fcbff'); g.restore();

  // proyector
  g.fillStyle = sel === 'proj' ? '#f0b35b' : '#f4f1ea'; g.strokeStyle = '#111'; g.lineWidth = 1.5;
  rr(X(P.x) - 12, Y(P.y) - 8, 24, 16, 3); g.fill(); g.stroke();
  g.fillStyle = '#222'; g.beginPath(); g.arc(X(P.x) - 12, Y(P.y), 4, 0, 7); g.fill();
  tag('Proyector', X(P.x), Y(P.y) - 20, '#ffe39a');

  // cotas
  for (const gp of A ? A.gaps : []) {
    const bad = gp.len < 0.6 && !gp.toWall;
    g.strokeStyle = bad ? '#ef6a6a' : 'rgba(40,36,28,.75)'; g.lineWidth = 1.2; g.setLineDash([]);
    let mx, my;
    g.beginPath();
    if (gp.v) { mx = (gp.x0 + gp.x1) / 2; g.moveTo(X(mx), Y(gp.y0)); g.lineTo(X(mx), Y(gp.y1)); my = (gp.y0 + gp.y1) / 2; g.moveTo(X(mx) - 4, Y(gp.y0)); g.lineTo(X(mx) + 4, Y(gp.y0)); g.moveTo(X(mx) - 4, Y(gp.y1)); g.lineTo(X(mx) + 4, Y(gp.y1)); }
    else { my = (gp.y0 + gp.y1) / 2; mx = (gp.x0 + gp.x1) / 2; g.moveTo(X(gp.x0), Y(my)); g.lineTo(X(gp.x1), Y(my)); g.moveTo(X(gp.x0), Y(my) - 4); g.lineTo(X(gp.x0), Y(my) + 4); g.moveTo(X(gp.x1), Y(my) - 4); g.lineTo(X(gp.x1), Y(my) + 4); }
    g.stroke();
    tag(`${cm(gp.len)}`, X(mx), Y(my), bad ? '#fff' : '#ebe7df', bad ? 'rgba(200,60,60,.95)' : 'rgba(30,32,38,.85)');
  }

  // cotas generales
  g.strokeStyle = '#9aa1ad'; g.lineWidth = 1;
  const x0 = pl.x1; g.beginPath(); g.moveTo(X(x0), Y(-0.3)); g.lineTo(X(W), Y(-0.3)); g.moveTo(X(x0), Y(-0.34)); g.lineTo(X(x0), Y(-0.26)); g.moveTo(X(W), Y(-0.34)); g.lineTo(X(W), Y(-0.26)); g.stroke();
  tag(`${cm(W - x0)} cm`, X((x0 + W) / 2), Y(-0.3), '#c9ced6');
  g.beginPath(); g.moveTo(X(W + 0.3), Y(0)); g.lineTo(X(W + 0.3), Y(D)); g.moveTo(X(W + 0.26), Y(0)); g.lineTo(X(W + 0.34), Y(0)); g.moveTo(X(W + 0.26), Y(D)); g.lineTo(X(W + 0.34), Y(D)); g.stroke();
  tag(`${cm(D)}`, X(W + 0.3), Y(D / 2), '#c9ced6');
}
function drawItem(it) {
  const { w, d } = it, T = TYPES[it.type] || TYPES.shelf;
  const bad = A && A.overlaps.has(it.id);
  g.save(); g.translate(X(it.cx), Y(it.cy)); g.rotate((it.rot * Math.PI) / 180); g.scale(sc2, sc2);
  const lw = 1 / sc2;
  g.fillStyle = T.col; g.strokeStyle = bad ? '#ef4a4a' : 'rgba(20,18,14,.7)'; g.lineWidth = (bad ? 3 : 1.6) * lw;
  if (it.type === 'rug') { g.globalAlpha = 0.6; g.strokeStyle = 'rgba(20,18,14,.18)'; }
  if (it.type === 'wallshelf') { g.globalAlpha = 0.3; g.setLineDash([0.06, 0.04]); }
  if (it.type === 'rail') { g.globalAlpha = 0.45; g.setLineDash([0.05, 0.03]); }
  rr(-w / 2, -d / 2, w, d, it.type === 'bin' ? w / 2 : 0.03); g.fill(); g.stroke(); g.globalAlpha = 1; g.setLineDash([]);
  g.lineWidth = lw;
  if (it.type === 'bed') {
    g.fillStyle = '#e9e5dc'; g.strokeStyle = 'rgba(0,0,0,.35)';
    const py = d / 2 - 0.08;
    [[-py + 0.05, 0], [0.05, py - 0.05]].forEach(([a]) => { rr(w / 2 - 0.42, a + 0.04, 0.34, d / 2 - 0.2, 0.05); g.fill(); g.stroke(); });
    g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(-w / 2 + 0.03, -d / 2 + 0.03, w - 0.55, d - 0.06);
  } else if (it.type === 'wardrobe') {
    g.strokeStyle = 'rgba(0,0,0,.4)'; g.beginPath();
    const n = Math.max(1, Math.round(w / 0.55));
    for (let k = 1; k < n; k++) { g.moveTo(-w / 2 + (w * k) / n, -d / 2); g.lineTo(-w / 2 + (w * k) / n, -d / 2 + 0.07); }
    g.stroke(); g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(-w / 2, -d / 2, w, 0.025);
  } else if (it.type === 'shelfcol') {
    g.strokeStyle = 'rgba(0,0,0,.45)'; g.beginPath(); [0.25, 0.5, 0.75].forEach((f) => { g.moveTo(-w / 2 + 0.03, -d / 2 + d * f); g.lineTo(w / 2 - 0.03, -d / 2 + d * f); }); g.stroke();
    g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(-w / 2, -d / 2, w, 0.025);
  } else if (it.type === 'drawers') {
    const cols = it.cols || 2;
    g.strokeStyle = 'rgba(0,0,0,.5)'; g.beginPath(); for (let k = 1; k < cols; k++) { const x = -w / 2 + (w * k) / cols; g.moveTo(x, -d / 2); g.lineTo(x, d / 2); } g.stroke();
    g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(-w / 2, -d / 2, w, 0.025);
  } else if (it.type === 'shoerack') {
    g.strokeStyle = 'rgba(0,0,0,.45)'; g.beginPath();
    for (let x = -w / 2 + 0.1; x < w / 2 - 0.05; x += 0.095) { g.moveTo(x, -d / 2 + 0.04); g.lineTo(x, d / 2 - 0.04); }
    g.stroke();
  } else if (it.type === 'entry') {
    g.strokeStyle = '#15171a'; g.lineWidth = 2 * lw; g.beginPath(); g.moveTo(-w / 2 + 0.03, d / 2 - 0.03); g.lineTo(w / 2 - 0.03, d / 2 - 0.03); g.stroke();
    g.fillStyle = '#15171a'; [-0.22, -0.07, 0.08, 0.23].forEach((f) => { g.beginPath(); g.arc((f * w) / 0.62, d / 2 - 0.07, 0.018, 0, 7); g.fill(); });
  } else if (it.type === 'rack' || it.type === 'wallrack' || it.type === 'longhang' || it.type === 'rail') {
    const ry = it.type === 'wallrack' || it.type === 'longhang' ? d / 2 - 0.09 : it.type === 'rail' ? d / 2 - 0.25 : 0;
    if (it.type === 'rail') { g.globalAlpha = 0.55; }
    g.strokeStyle = '#15171a'; g.lineWidth = 2.6 * lw; g.beginPath(); g.moveTo(-w / 2 + 0.04, ry); g.lineTo(w / 2 - 0.04, ry); g.stroke();
    g.lineWidth = lw; g.strokeStyle = 'rgba(0,0,0,.5)'; g.beginPath();
    for (let x = -w / 2 + 0.08; x < w / 2 - 0.06; x += 0.07) { g.moveTo(x, ry - 0.13); g.lineTo(x + 0.03, ry + 0.13); }
    g.stroke(); g.fillStyle = 'rgba(0,0,0,.55)'; if (it.type !== 'rail') g.fillRect(-w / 2, -d / 2, w, 0.025); g.globalAlpha = 1;
  } else if (it.type === 'nightstand' || it.type === 'dresser') {
    g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(-w / 2, -d / 2, w, 0.025);
  }
  g.restore();
  const r = rect(it);
  if (sel === it.id) {
    g.strokeStyle = '#f0b35b'; g.lineWidth = 2.5; g.setLineDash([6, 4]);
    g.strokeRect(X(r.x0) - 3, Y(r.y0) - 3, (r.x1 - r.x0) * sc2 + 6, (r.y1 - r.y0) * sc2 + 6); g.setLineDash([]);
  }
  const pw = (r.x1 - r.x0) * sc2, ph = (r.y1 - r.y0) * sc2;
  const fs = clamp(sc2 * 0.075, 10, 14);
  g.font = `600 ${fs}px system-ui`; g.fillStyle = '#151311'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const cx = X(it.cx), cy = Y(it.cy);
  if (g.measureText(it.name).width < pw - 6 && ph > fs * 2.4) {
    g.fillText(it.name, cx, cy - fs * 0.6);
    g.font = `400 ${fs - 1}px system-ui`; g.fillStyle = 'rgba(20,19,17,.75)';
    g.fillText(`${cm(it.w)}×${cm(it.d)}`, cx, cy + fs * 0.7);
  }
}

/* ---- interacción en el plano ---- */
const world = (e) => {
  const r = planC.getBoundingClientRect();
  return { x: (e.clientX - r.left - ox) / sc2, y: (e.clientY - r.top - oy) / sc2 };
};
let drag = null;
function hit(p) {
  const P = S.proj, sc = S.screen;
  if (Math.abs(p.x - P.x) < 0.17 && Math.abs(p.y - P.y) < 0.13) return { k: 'proj' };
  if (p.x > -0.25 && p.x < 0.15 && Math.abs(p.y - sc.yc) < sc.width / 2 + 0.05) return { k: 'screen' };
  for (const rugPass of [false, true]) for (let i = S.items.length - 1; i >= 0; i--) {
    if ((S.items[i].type === 'rug' || S.items[i].type === 'wallshelf') !== rugPass) continue;
    const r = rect(S.items[i]);
    if (p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1) return { k: 'item', it: S.items[i] };
  }
  return null;
}
planC.addEventListener('pointerdown', (e) => {
  const p = world(e), h = hit(p);
  if (!h) { sel = null; refresh(); return; }
  planC.setPointerCapture(e.pointerId);
  if (h.k === 'item') { sel = h.it.id; drag = { k: 'item', it: h.it, dx: p.x - h.it.cx, dy: p.y - h.it.cy }; }
  else if (h.k === 'proj') { sel = 'proj'; drag = { k: 'proj', dx: p.x - S.proj.x, dy: p.y - S.proj.y }; }
  else { sel = 'screen'; drag = { k: 'screen', dy: p.y - S.screen.yc }; }
  drag.moved = false;
  refresh();
});
planC.addEventListener('pointermove', (e) => {
  const p = world(e);
  if (!drag) { planC.style.cursor = hit(p) ? 'grab' : 'default'; return; }
  planC.style.cursor = 'grabbing'; drag.moved = true;
  const { W, D } = S.room;
  if (drag.k === 'item') {
    const it = drag.it;
    let nx = p.x - drag.dx, ny = p.y - drag.dy;
    const hw = (it.rot % 180 ? it.d : it.w) / 2, hd = (it.rot % 180 ? it.w : it.d) / 2;
    const others = S.items.filter((o) => o !== it).map(rect);
    const xs = [0, W, ...others.flatMap((r) => [r.x0, r.x1])], ys = [0, D, ...others.flatMap((r) => [r.y0, r.y1])];
    nx = snap1(nx, hw, xs); ny = snap1(ny, hd, ys);
    it.cx = nx; it.cy = ny;
  } else if (drag.k === 'proj') {
    S.proj.x = clamp(Math.round((p.x - drag.dx) * 20) / 20, 0.5, W); S.proj.y = clamp(Math.round((p.y - drag.dy) * 20) / 20, 0, D);
  } else {
    S.screen.yc = clamp(Math.round((p.y - drag.dy) * 100) / 100, S.screen.width / 2, D - S.screen.width / 2 < S.screen.width / 2 ? D / 2 : D - S.screen.width / 2);
  }
  refresh();
});
function snap1(c, half, targets) {
  let best = null;
  for (const t of targets) for (const e of [c - half, c + half]) {
    const d = t - e;
    if (Math.abs(d) < 0.07 && (best === null || Math.abs(d) < Math.abs(best))) best = d;
  }
  if (best !== null) return c + best;
  return Math.round((c - half) * 20) / 20 + half;
}
const endDrag = () => { if (drag && drag.moved) { snapshot(); persist(); } drag = null; planC.style.cursor = 'default'; };
planC.addEventListener('pointerup', endDrag);
planC.addEventListener('pointercancel', endDrag);

window.addEventListener('keydown', (e) => {
  if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) && document.activeElement.type !== 'checkbox') return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
  const it = getSel();
  if (!it && sel !== 'proj') return;
  if (e.key === 'r' || e.key === 'R') { rotateSel(); e.preventDefault(); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && it) { delSel(); e.preventDefault(); }
  else if (e.key.startsWith('Arrow')) {
    const st = e.shiftKey ? 0.1 : 0.01, o = it || S.proj, kx = it ? 'cx' : 'x', ky = it ? 'cy' : 'y';
    if (e.key === 'ArrowLeft') o[kx] -= st; if (e.key === 'ArrowRight') o[kx] += st;
    if (e.key === 'ArrowUp') o[ky] -= st; if (e.key === 'ArrowDown') o[ky] += st;
    e.preventDefault(); snapshot(); persist(); refresh();
  }
});

/* ---------- acciones ---------- */
function addItem(type) {
  const T = TYPES[type];
  const it = { id: S.nextId++, type, name: T.name, cx: S.room.W / 2, cy: S.room.D / 2, w: T.w, d: T.d, h: T.h, z: T.z || 0, rot: 0 };
  S.items.push(it); sel = it.id; snapshot(); persist(); refresh(true);
}
function rotateSel() {
  const it = getSel(); if (!it) return;
  it.rot = (it.rot + 90) % 360; snapshot(); persist(); refresh(true);
}
function delSel() {
  const it = getSel(); if (!it) return;
  S.items = S.items.filter((i) => i !== it); sel = null; snapshot(); persist(); refresh(true);
}
function dupSel() {
  const it = getSel(); if (!it) return;
  const c = { ...it, id: S.nextId++, cx: it.cx + 0.2, cy: it.cy + 0.2 };
  S.items.push(c); sel = c.id; snapshot(); persist(); refresh(true);
}

/* ============================================================
   PANEL
   ============================================================ */
const chips = $('#addChips');
Object.entries(TYPES).forEach(([k, T]) => {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = '+ ' + T.name; b.addEventListener('click', () => addItem(k)); chips.appendChild(b);
});
const bindNum = (id, fn, scale = 100) => {
  const el = $(id);
  el.addEventListener('input', () => {
    const v = parseFloat(el.value);
    if (!Number.isFinite(v)) return;
    fn(v / scale); persist(); refresh(false, true);
  });
  el.addEventListener('change', () => snapshot());
};
bindNum('#selW', (v) => { const it = getSel(); if (it) it.w = Math.max(0.1, v); });
bindNum('#selD', (v) => { const it = getSel(); if (it) it.d = Math.max(0.1, v); });
bindNum('#selH', (v) => { const it = getSel(); if (it) it.h = Math.max(0.05, v); });
bindNum('#selZ', (v) => { const it = getSel(); if (it) it.z = Math.max(0, v); });
bindNum('#selX', (v) => { const it = getSel(); if (it) { const r = rect(it); it.cx += v - r.x0; } });
bindNum('#selY', (v) => { const it = getSel(); if (it) { const r = rect(it); it.cy += v - r.y0; } });
$('#selName').addEventListener('input', (e) => { const it = getSel(); if (it) { it.name = e.target.value || 'Mueble'; persist(); refresh(false, true); } });
$('#selName').addEventListener('change', () => snapshot());
$('#selRot').addEventListener('click', rotateSel);
$('#selDel').addEventListener('click', delSel);
$('#selDup').addEventListener('click', dupSel);

bindNum('#sYc', (v) => { S.screen.yc = v; });
bindNum('#sW', (v) => { S.screen.width = Math.max(0.4, v); });
bindNum('#sTop', (v) => { S.screen.top = v; });
bindNum('#pX', (v) => { S.proj.x = Math.max(0.3, v); });
bindNum('#pY', (v) => { S.proj.y = v; });
bindNum('#pZ', (v) => { S.proj.z = v; });
bindNum('#pRatio', (v) => { S.proj.ratio = Math.max(0.5, v); }, 1);
bindNum('#rW', (v) => { S.room.W = Math.max(2, v); }); bindNum('#rD', (v) => { S.room.D = Math.max(2, v); });
bindNum('#rH', (v) => { S.room.H = Math.max(2, v); }); bindNum('#rDoor', (v) => { S.room.doorW = Math.max(0.6, v); });
bindNum('#winW', (v) => { S.room.win.w = clamp(v, 0.3, 2); });
$('#winWall').addEventListener('change', (e) => { S.room.win.wall = e.target.value; snapshot(); persist(); refresh(true); });
$('#projOn').addEventListener('change', (e) => { S.proj.on = e.target.checked; snapshot(); persist(); refresh(true); });
['#showEye', '#showDoor'].forEach((id) => $(id).addEventListener('change', () => refresh()));
$('#undoBtn').addEventListener('click', undo);
$('#presetSel').addEventListener('change', (e) => {
  const v = e.target.value; if (!v) return;
  S = makePreset(v); sel = null; snapshot(); persist(); refresh(true); resizePlan();
});
$('#resetBtn').addEventListener('click', () => {
  if (!S.preset) return;
  S = makePreset(S.preset); sel = null; snapshot(); persist(); refresh(true); resizePlan();
});
$('#pngBtn').addEventListener('click', () => {
  planC.toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'plano-cuarto.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); });
});

function setVal(id, v) { const el = $(id); if (document.activeElement !== el) el.value = String(v); }
/* ---------- lista de la compra (por propuesta) ---------- */
const SHOP = {
  O: {
    note: 'Medidas de la propuesta O. Precios vistos en diciembre de 2026: compruébalos antes de comprar.',
    have: 'Ya lo tienes: cama, cortina de proyección, proyector, Xbox Series S, lámpara Govee y cargador por inducción.',
    items: [
      { id: 'comoda', name: 'Cómoda de 6 cajones', dim: '140 × 40 × 72 cm · junto a la cama, hace de mesilla', buy: [['IKEA KULLEN', 'https://www.ikea.com/es/en/p/kullen-chest-of-6-drawers-white-90309245/']], price: '89 € (negro-marrón) · 99,99 € (blanco)' },
      { id: 'espejo', name: 'Espejo redondo sin marco', dim: 'Ø 100 cm · borde inferior a 90 cm, junto a la puerta', buy: [['Leroy Merlin COLORBAN', 'https://www.leroymerlin.es/productos/espejo-sin-moldura-redondo100x100-cm-82225935.html']], price: '69,99 €' },
      { id: 'barra', name: 'Barra de ropa de pared', dim: '≈ 100 cm · a 175 cm del suelo, sobre la cómoda · que sobresalga 28–30 cm de la pared', buy: [['Perchero de tubo negro (ManoMano)', 'https://www.manomano.es/p/schwarze-wandmontierte-garderobe-aus-metallrohr-fur-kleiderbugel-hute-und-kleidung-45-kg-einfache-montage-und-multifunktionales-design-209496681'], ['Barra negra 2 m para cortar (Leroy)', 'https://www.leroymerlin.es/productos/barra-armario-ovalada-de-2-m-de-largo-y-30-x-15-mm-81968129.html']], price: 'barra Leroy 12,78 € + soportes' },
      { id: 'ganchos', name: 'Ganchos de pared (moto y gym)', dim: '≈ 60 cm, 4–5 ganchos · a 165 cm, sobre la balda larga', buy: [['Leroy SPACEO Livia negro', 'https://www.leroymerlin.es/productos/perchero-de-pared-spaceo-livia-negro-con-5-ganchos-dobles-87687952.html']], price: '17,49 € (comprueba el ancho)' },
      { id: 'baldaalta', name: 'Balda alta en L (proyector, Xbox y juegos)', dim: '2 tableros de 25 × 240 × 2,8 cm · uno cortado a 214 cm · a 200 cm del suelo', buy: [['Tablero pino macizo 25×240 (Leroy)', 'https://www.leroymerlin.es/productos/tablero-macizo-de-pino-de-25x240x2-8-cm-12050731.html']], price: 'corte a medida en tienda' },
      { id: 'baldaespejo', name: 'Balda larga bajo el espejo', dim: '162 × 28 × 1,8 cm · a 85 cm del suelo · casco, llaves y perfumes', buy: [['Tablero pino 50×200×1,8 para cortar (Leroy)', 'https://www.leroymerlin.es/productos/tablero-madera-pino-de-50x200cm-y-18mm-de-espesor-14946974.html']], price: '21,49 €' },
      { id: 'soportes', name: 'Soportes de balda', dim: 'uno cada 60–80 cm · más juntos bajo el proyector y la Xbox', buy: [['Ocultos 150 mm (Obramat)', 'https://www.obramat.es/productos/soporte-oculto-para-balda-l-150mm-bicromatado-amig-10981222.html'], ['Escuadra negra 14,5 × 18 cm (Leroy)', 'https://www.leroymerlin.es/productos/soporte-para-estante-de-acero-negro-14-5x18-cm-carga-max-15-kg-82625927.html']], price: '' },
      { id: 'led', name: 'Luz LED bajo las baldas', dim: 'tira 3000 K de enchufe · ≈ 5 m (balda alta) + perfil de aluminio', buy: [['Kit Cutflexi 3000K 5 m (Leroy)', 'https://www.leroymerlin.es/productos/kit-tira-led-220-240v-smd-2835-cutflexi-inspire-ip20-apto-para-zonas-secas-5000-lm-luz-blanco-calido-3000k-5-metros-corte-c-3-12cm-87978084.html'], ['Perfil aluminio 2 m (Leroy)', 'https://www.leroymerlin.es/productos/perfil-para-tira-led-de-aluminio-de-2000-mm-de-longitud-89129203.html']], price: '52,99 € + perfil' },
      { id: 'zapatero', name: 'Zapatero bajo abierto', dim: '≈ 80 × 33 × 50 cm, 2 baldas · bajo la balda larga, junto a la puerta', buy: [['Zapatero Baxter (Sklum, comprueba medidas)', 'https://www.sklum.com/es/comprar-zapateros/103470-zapatero-en-madera-y-acero-baxter.html']], price: 'o busca «zapatero metálico 2 baldas»' },
      { id: 'papelera', name: 'Papelera', dim: 'Ø 25–27 cm, hasta 30 cm de alto · bajo la balda larga', buy: [], price: 'cualquiera' },
      { id: 'cables', name: 'Regleta y canaleta', dim: 'regleta en la balda alta para proyector y Xbox · canaleta hasta el enchufe', buy: [], price: 'ferretería' },
      { id: 'alfombra', name: 'Alfombra (opcional)', dim: '≈ 125 × 75 cm · en el paso junto a la cama', buy: [], price: '' },
    ],
  },
};
let shopDone = {};
try { shopDone = JSON.parse(localStorage.getItem('cuarto-compra-v1')) || {}; } catch (e) { shopDone = {}; }
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let shopFor = null;
function renderShop() {
  const key = S.preset && SHOP[S.preset] ? S.preset : null;
  $('#shopCard').hidden = !key;
  if (!key || key === shopFor) return;
  shopFor = key;
  const L = SHOP[key];
  $('#shopTitle').textContent = '· propuesta ' + key;
  $('#shopNote').textContent = L.note;
  $('#shopHave').textContent = L.have;
  $('#shopList').innerHTML = L.items.map((it) => {
    const id = key + ':' + it.id, done = !!shopDone[id];
    const links = it.buy.map(([t, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`).join('');
    return `<li class="${done ? 'done' : ''}"><input type="checkbox" data-id="${esc(id)}" ${done ? 'checked' : ''} aria-label="Comprado: ${esc(it.name)}">` +
      `<div><b>${esc(it.name)}</b><div class="dim">${esc(it.dim)}</div></div>` +
      `<div class="buy">${links}${it.price ? `<span class="price">${esc(it.price)}</span>` : ''}</div></li>`;
  }).join('');
}
$('#shopList').addEventListener('change', (e) => {
  const cb = e.target.closest('input[type=checkbox]'); if (!cb) return;
  shopDone[cb.dataset.id] = cb.checked;
  cb.closest('li').classList.toggle('done', cb.checked);
  try { localStorage.setItem('cuarto-compra-v1', JSON.stringify(shopDone)); } catch (err) { /* sin almacenamiento */ }
});

function syncPanel() {
  renderShop();
  $('#presetSel').value = S.preset && PRESETS[S.preset] ? S.preset : '';
  $('#resetBtn').disabled = !(S.preset && PRESETS[S.preset]);
  const it = getSel();
  $('#inspector').hidden = !it;
  if (it) {
    const r = rect(it);
    $('#selTitle').textContent = it.name;
    setVal('#selName', it.name); setVal('#selW', cm(it.w)); setVal('#selD', cm(it.d)); setVal('#selH', cm(it.h)); setVal('#selZ', cm(it.z || 0));
    setVal('#selX', cm(r.x0)); setVal('#selY', cm(r.y0));
  }
  const { proj: P, screen: sc, room } = S;
  setVal('#sYc', cm(sc.yc)); setVal('#sW', cm(sc.width)); setVal('#sTop', cm(sc.top));
  setVal('#pX', cm(P.x)); setVal('#pY', cm(P.y)); setVal('#pZ', cm(P.z)); setVal('#pRatio', Math.round(P.ratio * 100) / 100);
  setVal('#rW', cm(room.W)); setVal('#rD', cm(room.D)); setVal('#rH', cm(room.H)); setVal('#rDoor', cm(room.doorW)); setVal('#winW', cm(room.win.w)); $('#winWall').value = room.win.wall;
  $('#projOn').checked = P.on;
  const { iw, ih } = imageGeom();
  const diag = Math.hypot(iw, ih) / 0.0254;
  const need = P.x / sc.width;
  $('#projInfo').innerHTML =
    `Imagen: <b>${cm(iw)} × ${cm(ih)} cm</b> (≈ ${Math.round(diag)}″, 16:9)<br>` +
    `Para llenar justo la pantalla de ${cm(sc.width)} cm a ${cm(P.x)} cm necesitas relación <b>${need.toFixed(2)}:1</b>` +
    (A && A.angle ? `<br>Visión desde la cama: <b>${Math.round(A.angle)}°</b> a ${A.dist.toFixed(1)} m (ideal 30–45°)` : '');
  $('#checks').innerHTML = (A ? A.list : []).map(([k, t]) => `<li class="${k === 'ok' ? '' : k}">${t}</li>`).join('');
}

/* ============================================================
   3D
   ============================================================ */
let renderer = null, scene, camera, wallsG, dynG, ceilingMesh, needs3D = true, hemi, sun, envTex = null, realView = 0, realFov = 62;
const isInside = () => mode === 'bed' || mode === 'real';
const orbit = { yaw: 0.55, pitch: 1.0, dist: 7.2 };
const look = { yaw: 0, pitch: 0 };
const glC = $('#gl');

function init3D() {
  try {
    renderer = new THREE.WebGLRenderer({ canvas: glC, antialias: true });
  } catch (err) {
    renderer = null; $('#glNote').hidden = false; $('#glNote').textContent = 'Tu navegador no ha podido iniciar WebGL; el plano 2D sigue funcionando.'; return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene(); scene.background = new THREE.Color('#101216');
  camera = new THREE.PerspectiveCamera(45, 1, 0.05, 60);
  hemi = new THREE.HemisphereLight('#fff6e8', '#6d6a64', 1.05); scene.add(hemi);
  sun = new THREE.DirectionalLight('#fff2dd', 1.7);
  sun.position.set(5, 7, 5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 20 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
  wallsG = new THREE.Group(); dynG = new THREE.Group(); scene.add(wallsG, dynG);
  build3D();
}
const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, metalness: 0, ...o });
function box(w, h, d, mat, x, y, z, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; return m;
}
function clearG(grp) {
  for (const c of [...grp.children]) {
    grp.remove(c);
    c.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map && !o.material.map.userData.shared) o.material.map.dispose(); o.material.dispose(); } });
  }
}
let floorTex = null;
function makeFloorTex() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const x = c.getContext('2d');
  for (let i = 0; i < 6; i++) {
    const l = 60 + Math.random() * 10;
    x.fillStyle = `hsl(32 38% ${l}%)`; x.fillRect(i * 85.4, 0, 85.4, 512);
    x.fillStyle = 'rgba(60,40,20,.35)'; x.fillRect(i * 85.4, 0, 2, 512);
    x.fillRect(i * 85.4, (i * 173) % 512, 85.4, 2);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.userData.shared = true; return t;
}
/* veta de madera en gris claro: se tiñe con el color de cada pieza */
let woodTex = null;
function getWoodTex() {
  if (woodTex) return woodTex;
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#f2f2f2'; x.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 90; i++) {
    const y = Math.random() * 128, a = 0.04 + Math.random() * 0.1;
    x.strokeStyle = `rgba(90,70,50,${a})`; x.lineWidth = 0.6 + Math.random() * 1.6;
    x.beginPath(); x.moveTo(0, y);
    for (let px = 0; px <= 512; px += 32) x.lineTo(px, y + Math.sin(px / 60 + i) * 2.5 + (Math.random() - 0.5) * 1.5);
    x.stroke();
  }
  woodTex = new THREE.CanvasTexture(c); woodTex.colorSpace = THREE.SRGBColorSpace; woodTex.userData.shared = true;
  return woodTex;
}
const W8 = (c, o = {}) => M(c, { map: getWoodTex(), roughness: 0.7, ...o });
let movieTex = null;
function makeMovieTex() {
  const c = document.createElement('canvas'); c.width = 640; c.height = 360;
  const x = c.getContext('2d');
  const gr = x.createLinearGradient(0, 0, 0, 360); gr.addColorStop(0, '#1b2a55'); gr.addColorStop(0.55, '#e0794a'); gr.addColorStop(1, '#ffd08a');
  x.fillStyle = gr; x.fillRect(0, 0, 640, 360);
  x.fillStyle = '#fff4d0'; x.beginPath(); x.arc(440, 190, 46, 0, 7); x.fill();
  x.fillStyle = '#2a2236'; x.beginPath(); x.moveTo(0, 360); x.lineTo(0, 250); x.lineTo(120, 200); x.lineTo(230, 262); x.lineTo(360, 180); x.lineTo(520, 270); x.lineTo(640, 220); x.lineTo(640, 360); x.fill();
  x.fillStyle = '#fff'; x.font = '700 30px system-ui'; x.textAlign = 'center'; x.fillText('TU PELI', 320, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.userData.shared = true; return t;
}

const wallParts = {};
function build3D() {
  if (!renderer) return;
  clearG(wallsG);
  const { W, D, H, doorW } = S.room, t = 0.1;
  const wm = M('#efe9df', { roughness: 0.95 }), bm = M('#e3ddd1', { roughness: 0.95 });
  // suelo
  if (!floorTex) floorTex = makeFloorTex();
  floorTex.repeat.set(W / 1.0, D / 1.2);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.7 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(W / 2, 0, D / 2); floor.receiveShadow = true; wallsG.add(floor);
  // suelo del baño (indicativo)
  const bath = new THREE.Mesh(new THREE.PlaneGeometry(2.4, D + 0.2), new THREE.MeshStandardMaterial({ color: '#3a4350', roughness: 0.8 }));
  bath.rotation.x = -Math.PI / 2; bath.position.set(-t - 1.2, -0.002, D / 2); wallsG.add(bath);
  const mk = (name, ...meshes) => { const gp = new THREE.Group(); meshes.forEach((m) => gp.add(m)); gp.userData.wall = name; wallsG.add(gp); wallParts[name] = gp; return gp; };
  const pl = pilarRect(), tw = W + t - pl.x0;
  // pasillo que sigue hacia arriba
  const hall = new THREE.Mesh(new THREE.PlaneGeometry(pl.x0, HALL), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.7 }));
  hall.rotation.x = -Math.PI / 2; hall.position.set(pl.x0 / 2, 0, -HALL / 2); hall.receiveShadow = true; wallsG.add(hall);
  const win = S.room.win, span = winSpan(), sill = win.sill, head = win.head;
  const frameM = M('#f4f1ea'), glassM = new THREE.MeshBasicMaterial({ color: '#bfe0ff', transparent: true, opacity: 0.6, side: THREE.DoubleSide });
  // pared con hueco: tramos a los lados, bajo el alféizar y sobre el dintel (a lo largo de la pared de u0 a u1)
  const wallWith = (u0, u1, on, make) => {
    if (!span || !on) return [make(u0, u1, 0, H)];
    const a0 = span.a0, a1 = span.a1, out = [make(u0, a0, 0, H), make(a1, u1, 0, H), make(a0, a1, 0, sill), make(a0, a1, head, H)];
    const fr = 0.05, g1 = make(a0, a1, sill, head);   // medidas del hueco para el cristal y el marco
    out.push(...frame3D(a0, a1, sill, head, fr, frameM, glassM));
    return out;
  };
  const frame3D = (a0, a1, y0, y1, fr, fm, gm) => {
    const horiz = win.wall === 'top';
    const mkB = (u0, u1, v0, v1, th) => horiz ? box(u1 - u0, v1 - v0, th, fm, (u0 + u1) / 2, (v0 + v1) / 2, -t / 2, false) : box(th, v1 - v0, u1 - u0, fm, W + t / 2, (v0 + v1) / 2, (u0 + u1) / 2, false);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(a1 - a0, y1 - y0), gm);
    if (horiz) glass.position.set((a0 + a1) / 2, (y0 + y1) / 2, -t / 2); else { glass.rotation.y = Math.PI / 2; glass.position.set(W + t / 2, (y0 + y1) / 2, (a0 + a1) / 2); }
    return [mkB(a0, a1, y0, y0 + fr, t + 0.02), mkB(a0, a1, y1 - fr, y1, t + 0.02), mkB(a0, a0 + fr, y0, y1, t + 0.02), mkB(a1 - fr, a1, y0, y1, t + 0.02), glass];
  };
  const topW = (u0, u1, v0, v1) => box(u1 - u0, v1 - v0, t, wm, (u0 + u1) / 2, (v0 + v1) / 2, -t / 2, false);
  const rightW = (u0, u1, v0, v1) => box(t, v1 - v0, u1 - u0, wm, W + t / 2, (v0 + v1) / 2, (u0 + u1) / 2, false);
  const isTop = win.wall === 'top';
  mk('top',
    ...wallWith(pl.x0, W + t, isTop, topW),
    box(t, H, HALL, wm, pl.x0 + t / 2, H / 2, -HALL / 2, false),
    box(pl.x1 - pl.x0, H, pl.y1, wm, (pl.x0 + pl.x1) / 2, H / 2, pl.y1 / 2, false));
  mk('right', ...wallWith(-t, D + t, !isTop && win.wall === 'right', rightW));
  const bd = new THREE.Mesh(new THREE.BoxGeometry(0.03, 2.03, BATH_DOOR.y1 - BATH_DOOR.y0), M('#b79b72'));
  bd.position.set(0.015, 1.015, (BATH_DOOR.y0 + BATH_DOOR.y1) / 2); bd.receiveShadow = true;
  const bh = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 0.12), M('#555')); bh.position.set(0.04, 1.0, BATH_DOOR.y1 - 0.1);
  mk('left', box(t, H, D + t + HALL, bm, -t / 2, H / 2, (D - HALL) / 2 - t / 2 + t / 2, false), bd, bh);
  const bw = W - doorW - t;
  mk('bottom',
    box(bw + t, H, t, wm, doorW + t + (bw - t) / 2 + t / 2, H / 2, D + t / 2, false),
    box(t, H, 0.7 + t, wm, doorW + t / 2, H / 2, D - 0.35 + t / 2, false),
    box(doorW, H - 2.05, t, wm, doorW / 2, 2.05 + (H - 2.05) / 2, D + t / 2, false));
  // techo (solo vista desde la cama)
  ceilingMesh = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ color: '#f6f2ea', roughness: 1 }));
  ceilingMesh.rotation.x = Math.PI / 2; ceilingMesh.position.set(W / 2, H, D / 2); wallsG.add(ceilingMesh);
  if (mode === 'real') applyRealism(true);
  build3Ddyn();
}

function furniture3D(it) {
  const gp = new THREE.Group();
  const { w, d, h } = it, T = TYPES[it.type] || TYPES.shelf;
  const wood = W8('#8b6b4a'), main = M(T.col);
  if (it.type === 'bed') {
    const bh = 0.28, mh = Math.max(0.1, h - bh);
    gp.add(box(w, bh, d, wood, 0, bh / 2, 0));
    gp.add(box(w - 0.06, mh, d - 0.06, M('#e9e5dc'), 0, bh + mh / 2, 0));
    gp.add(box(w - 0.55, 0.05, d - 0.02, M('#6f8aa6'), -0.25, bh + mh + 0.02, 0));
    gp.add(box(0.06, 0.95, d, wood, w / 2 - 0.03, 0.475, 0));
    [-1, 1].forEach((s) => gp.add(box(0.36, 0.13, d / 2 - 0.16, M('#f6f3ec'), w / 2 - 0.3, bh + mh + 0.065, s * d * 0.25)));
  } else if (it.type === 'wardrobe') {
    gp.add(box(w, h, d, main, 0, h / 2 + (it.z || 0), 0));
    const n = Math.max(1, Math.round(w / 0.55)), dark = M('#5b574f');
    for (let k = 0; k <= n; k++) gp.add(box(0.008, h - 0.04, 0.004, dark, -w / 2 + (w * k) / n, h / 2, -d / 2 - 0.001, false));
    for (let k = 0; k < n; k++) gp.add(box(0.015, 0.28, 0.02, M('#444'), -w / 2 + (w * (k + 0.5)) / n + (k % 2 ? -0.06 : 0.06), h * 0.5, -d / 2 - 0.012, false));
  } else if (it.type === 'rack') {
    const bh = 0.8, dark = M('#34373d'), blk = M('#15171a', { roughness: 0.5, metalness: 0.3 }), wd = W8('#c9a46a');
    gp.add(box(w, bh, d, it.style === 'white' ? M('#f1efe9') : dark, 0, bh / 2, 0));
    const nd = Math.max(1, Math.round(w / 0.5));
    for (let k = 0; k <= nd; k++) gp.add(box(0.008, bh - 0.06, 0.004, blk, -w / 2 + (w * k) / nd, bh / 2, -d / 2 - 0.001, false));
    for (let k = 0; k < nd; k++) gp.add(box(0.14, 0.014, 0.02, M('#9b9ea5', { metalness: 0.5 }), -w / 2 + (w * (k + 0.5)) / nd, bh * 0.82, -d / 2 - 0.011, false));
    [-1, 1].forEach((sg) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, h - bh, 12), blk); p.position.set(sg * (w / 2 - 0.03), (bh + h) / 2, 0); p.castShadow = true; gp.add(p); });
    if (!it.noTop) gp.add(box(w, 0.03, d, wd, 0, h, 0));
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, w - 0.06, 12), blk); rail.rotation.z = Math.PI / 2; rail.position.set(0, 1.68, 0); rail.castShadow = true; gp.add(rail);
    gp.add(box(w - 0.04, 0.012, 0.02, new THREE.MeshBasicMaterial({ color: '#ffd9a0' }), 0, h - 0.03, -d / 2 + 0.06, false));
    const pal = ['#2b2e35', '#e8e6e0', '#4a5a72', '#bfc3c8', '#1e1f24', '#7a6a58', '#d9d3c7', '#35433a'].map((c) => M(c));
    const cnt = Math.floor((w - 0.12) / 0.065);
    for (let k = 0; k < cnt; k++) gp.add(box(0.035, 0.76, d * 0.8, pal[(k * 5 + it.id) % pal.length], -w / 2 + 0.07 + k * 0.065, 1.68 - 0.4, 0));
  } else if (it.type === 'wallrack') {
    const bh = 0.8, wood = M('#8a6a47'), blk = M('#15171a', { roughness: 0.5, metalness: 0.3 }), wd = W8('#c9a46a');
    const led = new THREE.MeshBasicMaterial({ color: '#ffd9a0' });
    gp.add(box(w, bh, d, wood, 0, bh / 2, 0));
    gp.add(box(w + 0.02, 0.025, d + 0.02, M('#a17d56'), 0, bh + 0.0125, 0));
    const nd = Math.max(1, Math.round(w / 0.8));
    for (let k = 0; k <= nd; k++) gp.add(box(0.008, bh - 0.08, 0.004, blk, -w / 2 + (w * k) / nd, bh / 2, -d / 2 - 0.001, false));
    for (let k = 0; k < nd; k++) gp.add(box(0.16, 0.014, 0.02, M('#222'), -w / 2 + (w * (k + 0.5)) / nd, bh * 0.86, -d / 2 - 0.011, false));
    gp.add(box(w - 0.04, 0.01, 0.015, led, 0, 0.03, -d / 2 + 0.02, false));          // luz bajo la cómoda
    // balda alta con luz
    const sd = Math.min(d - 0.05, 0.26), sz = d / 2 - sd / 2;
    if (!it.noTop) { gp.add(box(w, 0.035, sd, wd, 0, h, sz)); gp.add(box(w - 0.06, 0.01, 0.015, led, 0, h - 0.03, sz - sd / 2 + 0.03, false)); }
    // barras sujetas a la pared
    const rz = d / 2 - 0.13, half = (w - 0.1) / 2;
    [-1, 1].forEach((sg) => {
      const rl = (half - 0.03);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, rl, 12), blk); rod.rotation.z = Math.PI / 2; rod.position.set(sg * (0.03 + rl / 2 + 0.01), 1.7, rz); rod.castShadow = true; gp.add(rod);
      [sg * 0.04, sg * (0.04 + rl)].forEach((bx) => { const a = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.13, 10), blk); a.rotation.x = Math.PI / 2; a.position.set(bx, 1.7, d / 2 - 0.065); gp.add(a); });
      const pal = ['#d9a441', '#c9c5b8', '#4c5a48', '#e8e4da', '#8a8f7a', '#2f343b', '#b9b4a3'];
      const n = Math.floor(rl / 0.1);
      for (let k = 0; k < n; k++) gp.add(box(0.36, 0.7 + (k % 3) * 0.05, 0.03, M(pal[(k + (sg > 0 ? 3 : 0)) % pal.length]), sg * (0.1 + 0.05 + k * 0.1) - sg * 0.03, 1.66 - 0.36 - (k % 3) * 0.02, rz - 0.01 - (k % 2) * 0.012));
    });
    if (!it.noTop) {
  // detalles en la balda
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, 0.08, 14), M('#a9a9a4')); pot.position.set(-w / 2 + 0.2, h + 0.06, sz); gp.add(pot);
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), M('#3f7d4a')); leaf.position.set(-w / 2 + 0.2, h + 0.16, sz); leaf.scale.y = 0.8; gp.add(leaf);
      [0, 1, 2].forEach((k) => gp.add(box(0.045, 0.1 + k * 0.02, 0.045, M(['#1b1d22', '#6b5a3d', '#2b3340'][k]), w / 2 - 0.5 + k * 0.07, h + 0.07 + k * 0.01, sz)));
      gp.add(box(0.2, 0.12, 0.16, M('#b3a58e'), w / 2 - 0.15, h + 0.08, sz));
    }
    if (it.asNight) {   // hace de mesilla junto a la cama
      gp.add(box(0.15, 0.01, 0.07, M('#15171a'), w / 2 - 0.22, bh + 0.03, -d / 2 + 0.12));
      const cd = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.07, 18), M('#f1efe9')); cd.position.set(w / 2 - 0.42, bh + 0.035, -d / 2 + 0.12); gp.add(cd);
    }
  } else if (it.type === 'drawers') {
    const dk = M('#5e6269'), blk = M('#15171a');
    gp.add(box(w, h, d, dk, 0, h / 2, 0));
    gp.add(box(w + 0.02, 0.025, d + 0.02, M('#7a7e87'), 0, h + 0.0125, 0));
    const cols = it.cols || 2, rows = it.rows || 2, hm = M('#c8c9cc', { metalness: 0.5 });
    for (let k = 1; k < cols; k++) gp.add(box(0.008, h - 0.06, 0.004, blk, -w / 2 + (w * k) / cols, h / 2, -d / 2 - 0.001, false));
    for (let j = 1; j < rows; j++) gp.add(box(w - 0.04, 0.008, 0.004, blk, 0, (h * j) / rows, -d / 2 - 0.001, false));
    for (let k = 0; k < cols; k++) for (let j = 0; j < rows; j++) gp.add(box(Math.min(0.14, (w / cols) * 0.45), 0.014, 0.02, hm, -w / 2 + (w * (k + 0.5)) / cols, (h * (j + 0.6)) / rows, -d / 2 - 0.011, false));
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.04, 0.07, 16), M('#d8d2c4')); bowl.position.set(-w / 2 + 0.22, h + 0.06, 0); gp.add(bowl);
    gp.add(box(0.26, 0.02, 0.18, M('#8a8f96', { metalness: 0.4 }), 0, h + 0.035, 0.03));
    const jar = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 12), M('#2f3d34')); jar.position.set(w / 2 - 0.15, h + 0.07, 0); gp.add(jar);
    if (it.nightKit) {   // mesilla: lámpara Govee y cargador por inducción junto a la almohada
      bowl.visible = false; jar.visible = false;
      const lb = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.07, 0.03, 24), M('#e9e6df')); lb.position.set(w / 2 - 0.14, h + 0.015, 0); gp.add(lb);
      const lt = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.3, 24), new THREE.MeshBasicMaterial({ color: '#ffc89a' })); lt.position.set(w / 2 - 0.14, h + 0.18, 0); gp.add(lt);
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.012, 24), M('#2a2d33')); pad.position.set(w / 2 - 0.36, h + 0.006, 0.02); gp.add(pad);
      gp.add(box(0.075, 0.009, 0.155, M('#15171a'), w / 2 - 0.36, h + 0.017, 0.02));
    }
    if (it.asNight) {   // hace de mesilla: móvil cargando y vela junto a la cama
      jar.visible = false;
      gp.add(box(0.15, 0.01, 0.07, M('#15171a'), w / 2 - 0.22, h + 0.03, 0.04));
      const cd = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.07, 18), M('#f1efe9')); cd.position.set(w / 2 - 0.4, h + 0.035, 0.04); gp.add(cd);
    }
  } else if (it.type === 'longhang') {
    const blk = M('#15171a', { roughness: 0.5, metalness: 0.3 }), wdm = M('#c9a46a');
    const rz = d / 2 - 0.2;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, w - 0.04, 12), blk); rod.rotation.z = Math.PI / 2; rod.position.set(0, 1.7, rz); rod.castShadow = true; gp.add(rod);
    [-1, 1].forEach((sg) => { const a = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.2, 10), blk); a.rotation.x = Math.PI / 2; a.position.set(sg * (w / 2 - 0.04), 1.7, d / 2 - 0.1); gp.add(a); });
    gp.add(box(0.02, 1.9, 0.02, blk, -w / 2 + 0.01, 0.95, d / 2 - 0.02, false));
    const pal = ['#2b2e35', '#e8e6e0', '#4a5a72', '#bfc3c8', '#1e1f24', '#7a6a58', '#d9d3c7', '#35433a'].map((c) => M(c));
    const n = Math.floor((w - 0.14) / 0.065);
    for (let k = 0; k < n; k++) gp.add(box(0.035, 1.1 - (k % 3) * 0.12, d * 0.62, pal[(k * 3 + it.id) % pal.length], -w / 2 + 0.09 + k * 0.065, 1.68 - (1.1 - (k % 3) * 0.12) / 2, rz));
    gp.add(box(w, 0.025, d - 0.08, wdm, 0, 0.22, 0.04));
    [['#f1efe9', 0.18], ['#d7a640', 0.17], ['#7e8aa0', 0.16]].forEach(([c, hh], k) => gp.add(box(0.26, hh * 0.35, 0.2, M(c), -0.22 + k * 0.01, 0.2325 + 0.0175 + k * 0.058, 0.08)));
    gp.add(box(0.2, 0.16, 0.14, M('#2f343b'), 0.2, 0.2325 + 0.08, 0.06));
    [['#e8e6e0', -0.3], ['#2b2e35', -0.15], ['#b05a4a', 0.02], ['#d7a640', 0.17]].forEach(([c, x]) => [0, 1].forEach((j) => gp.add(box(0.1, 0.06, 0.26, M(c), x + j * 0.11 - 0.05 + (x > 0 ? 0.1 : 0), 0.04, 0.04))));
  } else if (it.type === 'floatnight') {
    const wd = W8('#c99a63');
    gp.add(box(w, h, d, wd, 0, h / 2, 0));
    gp.add(box(w - 0.05, h - 0.06, 0.016, M('#d6aa72'), 0, h / 2 - 0.005, -d / 2 - 0.004));
    gp.add(box(w - 0.05, 0.012, 0.012, M('#5a4026'), 0, h - 0.04, -d / 2 - 0.012, false));
    gp.add(box(0.07, 0.01, 0.15, M('#15171a'), -0.06, h + 0.005, 0.0));                     // móvil cargando
    const cd = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.07, 18), M('#f1efe9')); cd.position.set(0.1, h + 0.035, 0.02); gp.add(cd);
  } else if (it.type === 'bin') {
    const r = w / 2, body = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.88, h, 28, 1, true), new THREE.MeshStandardMaterial({ color: '#2f343b', roughness: 0.6, side: THREE.DoubleSide }));
    body.position.y = h / 2; body.castShadow = true; gp.add(body);
    const base = new THREE.Mesh(new THREE.CircleGeometry(r * 0.88, 28), M('#1b1e23')); base.rotation.x = -Math.PI / 2; base.position.y = 0.005; gp.add(base);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.006, 8, 32), M('#4a505a')); rim.rotation.x = Math.PI / 2; rim.position.y = h; gp.add(rim);
  } else if (it.type === 'roundmirror') {
    const r = w / 2;
    const frame = new THREE.Mesh(new THREE.TorusGeometry(r, 0.012, 8, 56), M('#15171a')); frame.position.set(0, h / 2, 0); gp.add(frame);
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.012, 56), new THREE.MeshStandardMaterial({ color: '#cfe0ee', roughness: 0.1, metalness: 0.5, emissive: '#6f8aa3', emissiveIntensity: 0.35 }));
    glass.rotation.x = Math.PI / 2; glass.position.set(0, h / 2, -0.004); gp.add(glass);
  } else if (it.type === 'shelfcol') {
    const white = it.style === 'white', bh = 0.8, blk = M('#15171a', { roughness: 0.5, metalness: 0.3 }), wd = W8('#c9a46a');
    gp.add(box(w, bh, d, M(white ? '#f1efe9' : '#34373d'), 0, bh / 2, 0));
    [-1, 1].forEach((sg) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, h - bh, 12), blk); p.position.set(sg * (w / 2 - 0.025), (bh + h) / 2, 0); p.castShadow = true; gp.add(p); });
    const ys = [0.95, 1.25, 1.55, 1.85].filter((y) => y <= h + 0.001);
    const pal = ['#e8e4da', '#2b2e35', '#d7a640', '#7e8aa0', '#b05a4a'];
    ys.forEach((y, ix) => {
      gp.add(box(w, 0.025, d, wd, 0, y, 0));
      for (let k = 0; k < 2; k++) for (let j = 0; j < 3; j++) gp.add(box(0.15, 0.05, 0.22, M(pal[(ix + k + j) % pal.length]), -0.1 + k * 0.17, y + 0.0125 + 0.025 + j * 0.052, 0));
    });
  } else if (it.type === 'wallshelf') {
    const sd = d, led = new THREE.MeshBasicMaterial({ color: '#ffd9a0' });
    gp.add(box(w, 0.035, sd, W8('#c9a46a'), 0, 0.0175, 0));
    gp.add(box(w - 0.06, 0.01, 0.015, led, 0, -0.01, -sd / 2 + 0.03, false));
    const L = (c) => (it.flip ? w / 2 - c : -w / 2 + c);   // distancia c desde el extremo de los ganchos
    const px = it.moto ? L(1.07) : -w / 2 + 0.15;
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, 0.08, 14), M('#a9a9a4')); pot.position.set(px, 0.075, 0); gp.add(pot);
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), M('#3f7d4a')); leaf.position.set(px, 0.175, 0); leaf.scale.y = 0.8; gp.add(leaf);
    if (!it.moto) gp.add(box(0.2, 0.12, 0.16, M('#b3a58e'), -w / 2 + 0.42, 0.095, 0));
    const bx0 = it.moto ? L(1.27) : -w / 2 + 0.66, bdir = it.moto && it.flip ? -1 : 1;
    [0, 1, 2].forEach((k) => gp.add(box(0.045, 0.1 + k * 0.02, 0.045, M(['#1b1d22', '#6b5a3d', '#2b3340'][k]), bx0 + bdir * k * 0.07, 0.085 + k * 0.01, 0)));
    if (it.moto) {    // casco y guantes en la balda, bajo los ganchos
      const hc = it.flip ? 0.5 : 0.55, gc = it.flip ? 0.25 : 0.28;
      const hel = new THREE.Mesh(new THREE.SphereGeometry(0.125, 20, 16), M('#16181b', { roughness: 0.3, metalness: 0.2 })); hel.scale.set(1, 0.95, 1.05); hel.position.set(L(hc), 0.035 + 0.12, 0.01); hel.castShadow = true; gp.add(hel);
      gp.add(box(0.13, 0.05, 0.02, M('#3d4a5a', { roughness: 0.15 }), L(hc), 0.035 + 0.13, -0.12, false));
      gp.add(box(0.1, 0.03, 0.16, M('#2b2e35'), L(gc), 0.05, 0)); gp.add(box(0.1, 0.03, 0.16, M('#2b2e35'), L(gc + 0.02), 0.08, 0.01));
    }
    if (it.games) {   // juegos de mesa: dos cajas apiladas y dos libros de pie
      const gx = it.gamesAt ?? 0.1;
      [['#b0452f', 0.075], ['#2f5d8a', 0.07]].forEach(([c, hh], k) => gp.add(box(0.3, hh, Math.min(0.24, sd - 0.02), M(c), gx, 0.035 + hh / 2 + k * 0.075, 0)));
      [['#d7a640', 0], ['#4f6b45', 0.045]].forEach(([c, dx]) => gp.add(box(0.035, 0.24, Math.min(0.17, sd - 0.03), M(c), gx + 0.24 + dx, 0.035 + 0.12, 0)));
    }
    if (it.keys) {    // bandeja de llaves
      const kx = it.moto ? (it.flip ? w / 2 - 0.8 : -w / 2 + 0.82) : w / 2 - 0.2;
      gp.add(box(0.16, 0.015, 0.1, M('#7a5a3a'), kx, 0.043, 0));
      gp.add(box(0.05, 0.006, 0.025, M('#b9bcc2', { metalness: 0.7 }), kx, 0.054, 0));
    }
  } else if (it.type === 'rail') {   // barra de pared sin mueble debajo (el objeto empieza en z)
    const blk = M('#15171a', { roughness: 0.5, metalness: 0.3 }), rz = d / 2 - 0.25, ry = 0.9;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, w - 0.04, 12), blk); rod.rotation.z = Math.PI / 2; rod.position.set(0, ry, rz); rod.castShadow = true; gp.add(rod);
    [-1, 1].forEach((sg) => { const a = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.25, 10), blk); a.rotation.x = Math.PI / 2; a.position.set(sg * (w / 2 - 0.04), ry, d / 2 - 0.125); gp.add(a); });
    const pal = ['#2b2e35', '#e8e6e0', '#4a5a72', '#bfc3c8', '#1e1f24', '#7a6a58', '#d9d3c7', '#35433a'].map((c) => M(c));
    const n = Math.floor((w - 0.12) / 0.065);
    for (let k = 0; k < n; k++) { const gh = 0.72 + (k % 3) * 0.06; gp.add(box(0.035, gh, d * 0.85, pal[(k * 3 + it.id) % pal.length], -w / 2 + 0.08 + k * 0.065, ry - 0.02 - gh / 2, rz)); }
  } else if (it.type === 'entry') {  // banco y ganchos: moto y gym
    const wd = W8('#a98a62'), blk = M('#15171a', { roughness: 0.5, metalness: 0.3 });
    if (!it.hooksOnly) {
      gp.add(box(w, 0.035, d, wd, 0, 0.45, 0));
      [-1, 1].forEach((sg) => gp.add(box(0.025, 0.43, d - 0.02, blk, sg * (w / 2 - 0.02), 0.215, 0)));
    }
    gp.add(box(w - 0.02, 0.03, 0.02, blk, 0, 1.65, d / 2 - 0.01, false));
    const hx = [-0.22, -0.07, 0.08, 0.23].map((f) => (it.flip ? -f : f) * w / 0.62);
    hx.forEach((x) => { const pg = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.07, 8), blk); pg.rotation.x = Math.PI / 2; pg.position.set(x, 1.65, d / 2 - 0.05); gp.add(pg); });
    gp.add(box(0.16, 0.62, 0.12, M('#22252b'), hx[0], 1.32, d / 2 - 0.09));           // chaqueta de moto
    gp.add(box(0.13, 0.42, 0.14, M('#4a5a72'), hx[1], 1.4, d / 2 - 0.1));             // mochila del gym
    gp.add(box(0.11, 0.5, 0.02, M('#e8e6e0'), hx[2], 1.38, d / 2 - 0.04));            // toalla
    gp.add(box(0.12, 0.08, 0.06, M('#2f343b'), hx[3], 1.5, d / 2 - 0.06));            // riñonera
    if (!it.hooksOnly) {
    const hel = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 16), M('#16181b', { roughness: 0.3, metalness: 0.2 })); hel.scale.set(1, 0.95, 1.1); hel.position.set(-0.1, 0.467 + 0.12, 0); hel.castShadow = true; gp.add(hel);
    gp.add(box(0.14, 0.05, 0.02, M('#3d4a5a', { roughness: 0.15 }), -0.1, 0.467 + 0.13, -0.135, false));   // visera
    gp.add(box(0.1, 0.03, 0.16, M('#2b2e35'), 0.16, 0.482, -0.02)); gp.add(box(0.1, 0.03, 0.16, M('#2b2e35'), 0.18, 0.512, 0.02));   // guantes
    }
  } else if (it.type === 'shoerack') {   // zapatero bajo abierto de 2 baldas
    const wd = W8('#8a6a47'), blk = M('#15171a', { roughness: 0.5, metalness: 0.3 });
    [-1, 1].forEach((sg) => gp.add(box(0.02, h, d, blk, sg * (w / 2 - 0.01), h / 2, 0)));
    const lv = [0.04, 0.26, h - 0.015];
    lv.forEach((y) => gp.add(box(w - 0.04, 0.02, d - 0.02, wd, 0, y, 0)));
    const pal = ['#f1efe9', '#2b2e35', '#7a6a58', '#d9d3c7', '#1e1f24', '#b05a4a', '#4a5a72', '#c9c5b8'];
    const pairs = Math.floor((w - 0.06) / 0.19);
    [0, 1].forEach((lvl) => { for (let k = 0; k < pairs; k++) [0, 1].forEach((j) => gp.add(box(0.085, 0.08, 0.27, M(pal[(k * 2 + lvl * 3 + it.id) % pal.length]), -w / 2 + 0.07 + k * 0.19 + j * 0.09, lv[lvl] + 0.05, -0.01))); });
  } else if (it.type === 'xbox') {
    gp.add(box(w, h, d, M('#f1efe9', { roughness: 0.5 }), 0, h / 2, 0));
    const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.004, 24), M('#15171a')); vent.position.set(w / 2 - 0.07, h + 0.002, 0); gp.add(vent);
  } else if (it.type === 'mirror') {
    gp.add(box(w, h - 0.05, 0.03, M('#16181b'), 0, 0.05 + (h - 0.05) / 2, 0));
    gp.add(box(w - 0.06, h - 0.11, 0.012, new THREE.MeshStandardMaterial({ color: '#cfe0ee', roughness: 0.1, metalness: 0.5, emissive: '#6f8aa3', emissiveIntensity: 0.35 }), 0, 0.05 + (h - 0.05) / 2, -0.012, false));
  } else if (it.type === 'rug') {
    const m = box(w, 0.02, d, M('#8d8a86', { roughness: 1 }), 0, 0.01, 0, false); gp.add(m);
  } else if (it.type === 'desk') {
    gp.add(box(w, 0.04, d, main, 0, h - 0.02, 0));
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => gp.add(box(0.04, h - 0.04, 0.04, M('#444'), a * (w / 2 - 0.04), (h - 0.04) / 2, b * (d / 2 - 0.04))));
  } else if (it.type === 'pouf') {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, h, 28), main); m.position.y = h / 2; m.castShadow = m.receiveShadow = true; gp.add(m);
  } else {
    gp.add(box(w, h, d, main, 0, h / 2, 0));
    if (it.type === 'nightstand' || it.type === 'dresser') {
      gp.add(box(w - 0.06, 0.008, 0.004, M('#5b4a36'), 0, h * 0.62, -d / 2 - 0.001, false));
      gp.add(box(0.1, 0.02, 0.025, M('#333'), 0, h * 0.8, -d / 2 - 0.012, false));
    }
  }
  gp.position.set(it.cx, it.z || 0, it.cy); gp.rotation.y = (-it.rot * Math.PI) / 180;
  return gp;
}

function build3Ddyn() {
  if (!renderer) return;
  clearG(dynG);
  const { H } = S.room, P = S.proj, sc = S.screen;
  S.items.forEach((it) => dynG.add(furniture3D(it)));
  const { iw, ih, sh, top } = imageGeom();
  // pantalla (cortina enrollable)
  dynG.add(box(0.06, sh, sc.width, M('#f4f4f0', { roughness: 0.9 }), 0.035, top - sh / 2, sc.yc, false));
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, sc.width + 0.12, 20), M('#cfd2d6', { metalness: 0.4, roughness: 0.5 }));
  tube.rotation.x = Math.PI / 2; tube.position.set(0.07, top + 0.05, sc.yc); tube.castShadow = true; dynG.add(tube);
  [-1, 1].forEach((s) => dynG.add(box(0.1, 0.05, 0.03, M('#555'), 0.05, top + 0.05, sc.yc + s * (sc.width / 2 + 0.07), false)));
  dynG.add(box(0.02, 0.02, sc.width, M('#222'), 0.07, top - sh - 0.01, sc.yc, false));
  // proyector
  const pj = new THREE.Group();
  pj.add(box(0.3, 0.1, 0.22, M('#f2f2ee', { roughness: 0.5 }), 0, 0, 0));
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.05, 20), M('#111', { roughness: 0.2 }));
  lens.rotation.z = Math.PI / 2; lens.position.set(-0.17, 0, 0); pj.add(lens);
  pj.position.set(P.x, P.z, P.y); dynG.add(pj);
  const rodH = Math.max(0, H - P.z - 0.05);
  if (rodH > 0.01 && !P.shelf) dynG.add(box(0.02, rodH, 0.02, M('#888'), P.x, P.z + 0.05 + rodH / 2, P.y, false));
  // haz + imagen
  if (P.on) {
    if (!movieTex) movieTex = makeMovieTex();
    const yl = P.y - iw / 2, yr = P.y + iw / 2, zt = top, zb = top - ih, xi = 0.07;
    const a = [P.x - 0.17, P.z, P.y], c = [[xi, zt, yl], [xi, zt, yr], [xi, zb, yr], [xi, zb, yl]];
    const v = [];
    for (let i = 0; i < 4; i++) { v.push(...a, ...c[i], ...c[(i + 1) % 4]); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    if (mode !== 'real') dynG.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#fff0c0', transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })));
    const img = new THREE.Mesh(new THREE.PlaneGeometry(iw, ih), new THREE.MeshBasicMaterial({ map: movieTex }));
    img.rotation.y = Math.PI / 2; img.position.set(xi + 0.002, top - ih / 2, P.y); dynG.add(img);
  }
  if (mode === 'real') addRealLights();
  ceilingMesh.visible = isInside();
  needs3D = true;
}

/* ---------- vista realista ---------- */
const REAL_VIEWS = [
  { name: 'Desde la puerta', pos: [1.05, 1.62, 2.45], at: [2.6, 0.95, 0.55] },
  { name: 'Hacia el armario', pos: [0.55, 1.6, 0.95], at: [2.5, 1.05, 2.85] },
  { name: 'Hacia la pantalla', pos: [2.3, 1.6, 2.35], at: [0, 1.35, 1.45] },
];
function setRealView(i) {
  realView = i; const v = REAL_VIEWS[i];
  const dx = v.at[0] - v.pos[0], dy = v.at[1] - v.pos[1], dz = v.at[2] - v.pos[2];
  look.yaw = Math.atan2(-dx, -dz); look.pitch = Math.atan2(dy, Math.hypot(dx, dz)); realFov = 62;
  document.querySelectorAll('#realViews button').forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
  needs3D = true;
}
function applyRealism(on) {
  if (!renderer) return;
  renderer.toneMapping = on ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
  renderer.toneMappingExposure = on ? 1.0 : 1;
  if (on && !envTex) { const pm = new THREE.PMREMGenerator(renderer); envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); }
  scene.environment = on ? envTex : null;
  scene.background = new THREE.Color(on ? '#d6e6f3' : '#101216');
  hemi.intensity = on ? 0.45 : 1.05; hemi.groundColor.set(on ? '#c9bfb1' : '#6d6a64');
  const { W } = S.room, sp = winSpan();
  if (on) {   // el sol entra por la ventana: las paredes y el techo hacen sombra
    const wc = sp ? sp.c : W / 2;
    if (S.room.win.wall === 'right') { sun.position.set(W + 2.6, 3.4, wc + 0.6); sun.target.position.set(W - 1.2, 0, wc); }
    else { sun.position.set(wc + 0.7, 3.4, -2.6); sun.target.position.set(wc - 0.2, 0, 1.3); }
    sun.intensity = 3.2;
  } else { sun.position.set(5, 7, 5); sun.target.position.set(0, 0, 0); sun.intensity = 1.7; }
  sun.target.updateMatrixWorld();
  wallsG.traverse((o) => { if (o.isMesh && o !== ceilingMesh) o.castShadow = on && o.geometry.type === 'BoxGeometry'; });
  ceilingMesh.castShadow = on; ceilingMesh.receiveShadow = true;
  needs3D = true;
}
function addRealLights() {
  const pl = (color, int, dist, x, y, z) => { const l = new THREE.PointLight(color, int, dist, 2); l.position.set(x, y, z); dynG.add(l); };
  S.items.forEach((it) => {
    if (it.type === 'drawers' && it.nightKit) {   // lámpara de noche
      const p = toWorld(it, it.w / 2 - 0.14, 0); pl('#ffc78f', 1.6, 2.5, p.x, (it.z || 0) + it.h + 0.25, p.y);
    }
    if (it.type === 'wallshelf') {   // tira LED bajo la balda
      const n = Math.max(1, Math.round(it.w / 0.9));
      for (let k = 0; k < n; k++) { const p = toWorld(it, -it.w / 2 + (it.w * (k + 0.5)) / n, -it.d / 2 + 0.05); pl('#ffd2a0', 0.35, 1.2, p.x, (it.z || 0) - 0.08, p.y); }
    }
  });
  if (S.proj.on) { const { top, ih } = imageGeom(); pl('#ffb08a', 0.9, 3, 0.45, top - ih / 2, S.proj.y); }   // reflejo de la imagen
}

function updateCamera() {
  if (!renderer) return;
  const { W, D } = S.room;
  if (mode === 'real') {
    const v = REAL_VIEWS[realView];
    camera.position.set(...v.pos); camera.fov = realFov;
    camera.rotation.order = 'YXZ'; camera.rotation.set(look.pitch, look.yaw, 0);
  } else if (mode === 'bed') {
    const e = eyePoint();
    if (e) camera.position.set(e.x, e.z, e.y);
    else camera.position.set(W - 0.5, 0.95, D / 2);
    camera.fov = 70;
    camera.rotation.order = 'YXZ'; camera.rotation.set(look.pitch, look.yaw, 0);
  } else {
    camera.fov = 45;
    const tx = W / 2, ty = 0.6, tz = D / 2;
    camera.position.set(tx + orbit.dist * Math.sin(orbit.yaw) * Math.cos(orbit.pitch), ty + orbit.dist * Math.sin(orbit.pitch), tz + orbit.dist * Math.cos(orbit.yaw) * Math.cos(orbit.pitch));
    camera.rotation.order = 'XYZ'; camera.lookAt(tx, ty, tz);
  }
  camera.updateProjectionMatrix();
  // «casa de muñecas»: se ocultan las paredes que quedan entre la cámara y el cuarto
  const c = camera.position, inside = isInside();
  wallParts.top.visible = inside || c.z >= 0;
  wallParts.bottom.visible = inside || c.z <= D;
  wallParts.left.visible = inside || c.x >= 0;
  wallParts.right.visible = inside || c.x <= W;
}
function aimAtScreen() {
  const e = eyePoint(); if (!e) return;
  const { top, ih } = imageGeom();
  const dx = 0 - e.x, dz = S.proj.y - e.y, dy = top - ih / 2 - e.z;
  look.yaw = Math.atan2(-dx, -dz); look.pitch = Math.atan2(dy, Math.hypot(dx, dz));
}
function resize3D() {
  if (!renderer) return;
  const r = glC.getBoundingClientRect();
  if (!r.width || !r.height) return;
  renderer.setSize(r.width, r.height, false);
  camera.aspect = r.width / r.height; camera.updateProjectionMatrix(); needs3D = true;
}
function loop() {
  requestAnimationFrame(loop);
  if (!renderer || !needs3D || mode === 'plan') return;
  needs3D = false; updateCamera(); renderer.render(scene, camera);
}

/* cámara con el ratón / dedos */
const ptrs = new Map(); let pinch0 = 0;
glC.addEventListener('pointerdown', (e) => { glC.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); pinch0 = pinchDist(); });
glC.addEventListener('pointermove', (e) => {
  const p = ptrs.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (ptrs.size === 2) {
    const d = pinchDist(); if (pinch0) { zoom(pinch0 / d); } pinch0 = d; return;
  }
  if (isInside()) { look.yaw += dx * 0.004; look.pitch = clamp(look.pitch + dy * 0.004, -1.2, 1.2); }
  else { orbit.yaw -= dx * 0.006; orbit.pitch = clamp(orbit.pitch + dy * 0.006, 0.08, 1.45); }
  needs3D = true;
});
const upPtr = (e) => { ptrs.delete(e.pointerId); pinch0 = 0; };
glC.addEventListener('pointerup', upPtr); glC.addEventListener('pointercancel', upPtr);
glC.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.001)); }, { passive: false });
function pinchDist() { if (ptrs.size < 2) return 0; const [a, b] = [...ptrs.values()]; return Math.hypot(a.x - b.x, a.y - b.y); }
function zoom(f) { if (mode === 'real') realFov = clamp(realFov * f, 35, 85); else if (mode === 'bed') { /* campo de visión fijo */ } else orbit.dist = clamp(orbit.dist * f, 2.5, 14); needs3D = true; }

/* ============================================================
   modos y refresco
   ============================================================ */
function setMode(m) {
  if (m === 'split' && window.innerWidth < 1000) m = 'plan';
  mode = m;
  $('#views').dataset.mode = m;
  document.querySelectorAll('.modebar button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.mode === m)));
  $('#glHint').textContent = m === 'bed' ? 'Arrastra para mirar alrededor · así ves la pantalla desde la almohada' : m === 'real' ? 'Arrastra para mirar alrededor · rueda / pellizco para abrir o cerrar el plano' : 'Arrastra para orbitar · rueda / pellizco para acercar';
  $('#realViews').hidden = m !== 'real';
  if (m === 'bed') aimAtScreen();
  if (m === 'real') setRealView(realView);
  if (renderer) { applyRealism(m === 'real'); build3Ddyn(); }
  if (ceilingMesh) ceilingMesh.visible = isInside();
  requestAnimationFrame(() => { resizePlan(); resize3D(); needs3D = true; });
}
document.querySelectorAll('.modebar button').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
document.querySelectorAll('#realViews button').forEach((b) => b.addEventListener('click', () => setRealView(+b.dataset.v)));

function refresh(full = false, fromInput = false) {
  A = analyze();
  const roomChanged = full || fromInput;
  if (roomChanged) resizePlan(); else drawPlan();
  if (renderer) { if (roomChanged) { build3D(); } else build3Ddyn(); }
  if (mode === 'bed') aimAtScreen();
  syncPanel();
  needs3D = true;
}

new ResizeObserver(() => { resizePlan(); resize3D(); }).observe($('#views'));
window.addEventListener('resize', () => { if (mode === 'split' && innerWidth < 1000) setMode('plan'); });

init3D();
snapshot();
setMode(window.innerWidth >= 1000 ? 'split' : 'plan');
refresh(true);
loop();
window.__cuarto = { orbit, redraw: () => { needs3D = true; }, get S() { return S; }, setMode, refresh, get A() { return A; } };
