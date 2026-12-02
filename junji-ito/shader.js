// Shaders de la web. Todo es procedural: nada reproduce páginas de Junji Ito.
// Un único fragment shader a pantalla completa con una "escena" por capítulo.

export const VERT = `#version 300 es
void main(){
  // Triángulo a pantalla completa sin buffers
  vec2 v = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(v * 2.0 - 1.0, 0.0, 1.0);
}`;

export const FRAG = `#version 300 es
precision highp float;
out vec4 outColor;

uniform vec2  uRes;
uniform float uTime;     // reloj general
uniform float uSpin;     // fase de giro acumulada (se acelera con el toque)
uniform float uChapter;  // capítulo continuo 0..6 (scroll)
uniform float uWork;     // obra activa del carrusel (0..5)
uniform float uIntro;    // 0..1 apertura de la espiral de portada
uniform float uGlitch;   // 0..1 intensidad del "giro de página"
uniform vec2  uPtr;      // puntero en espacio de escena (y en -1..1)
uniform vec2  uTilt;     // inclinación (-1..1)
uniform vec3  uAccent;   // color de acento (rojo sangre por defecto)
uniform vec3  uTrail[40];
uniform sampler2D uImg;  // atlas 3x2 con las imágenes de las obras (alfa 0 si falta)// trazo del usuario: xy = posición, z = edad (s) o -1 si no vale

const vec3 PAPER = vec3(0.937, 0.902, 0.824);
const vec3 INK   = vec3(0.043, 0.043, 0.047);
const float TAU  = 6.28318530718;

// ---------- utilidades ----------
float hash(vec2 p){
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p){
  float a = 0.5, s = 0.0;
  for(int i = 0; i < 4; i++){ s += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return s;
}
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

// Sombreado de rayas con temblor de mano. dark: 0 (nada) .. 1 (casi sólido)
float hatch(vec2 p, float ang, float freq, float dark){
  vec2 d = vec2(cos(ang), sin(ang));
  float t = dot(p, d) * freq + (noise(p * 5.0) - 0.5) * 0.6;
  float l = abs(fract(t) - 0.5) * 2.0;
  float aa = max(fwidth(t) * 2.0, 0.03);
  float w = clamp(dark, 0.0, 1.0) * 0.92;
  return (1.0 - smoothstep(w - aa, w + aa, l)) * step(0.001, dark);
}

// Espiral de tinta (Uzumaki)
float spiral(vec2 q, float turns, float phase, float thick){
  float r = length(q);
  float a = atan(q.y, q.x);
  r += (fbm(q * 3.0 + phase * 0.1) - 0.5) * 0.06;
  float v = r * turns - a / TAU - phase;
  float l = abs(fract(v) - 0.5) * 2.0;
  float px = 2.0 / uRes.y;
  float aa = max(px * (turns + 0.16 / max(r, 0.03)), 0.01) * 2.0;
  return 1.0 - smoothstep(thick - aa, thick + aa, l);
}

float smin(float a, float b, float k){
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}
float sdBox(vec2 p, vec2 b, float r){
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
float sdCap(vec2 p, vec2 a, vec2 b, float r){
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - r;
}

// ---------- ojo (Tomie) : devuelve (tinta, rojo) ----------
vec2 eye(vec2 f, vec2 gz, float blink){
  float ax = abs(f.x) / 0.46;
  float lid = 0.25 * blink * max(1.0 - ax * ax, 0.0);
  float d = abs(f.y) - lid;
  float inx = 1.0 - step(1.0, ax);
  float th = 0.018 + 0.02 * step(0.0, f.y);
  float outline = (1.0 - smoothstep(th - 0.006, th + 0.006, abs(d))) * inx;
  float inside = (1.0 - smoothstep(-0.004, 0.004, d)) * inx;
  vec2 q = f - gz * 0.1;
  float ir = length(q);
  float iris  = (1.0 - smoothstep(0.115, 0.125, ir)) * inside;
  float pupil = (1.0 - smoothstep(0.045, 0.055, ir)) * inside;
  float ang = atan(q.y, q.x);
  float rad = step(0.2, sin(ang * 10.0)) * smoothstep(0.05, 0.1, ir);
  float irisInk = iris * (0.35 + 0.65 * rad) * (1.0 - pupil) * 0.9;
  float lash = step(fract(f.x * 10.0 + 0.5), 0.14)
             * step(lid + 0.015, f.y)
             * step(f.y, lid + 0.05 + 0.05 * hash(vec2(floor(f.x * 10.0), 1.0)))
             * inx * step(0.12, ax);
  float ink = max(max(outline, pupil), max(irisInk, lash));
  float red = iris * (1.0 - pupil) * (1.0 - 0.5 * rad);
  return vec2(ink, red);
}

vec2 eyeGrid(vec2 p, float scale, float reveal){
  vec2 g = p * scale;
  float off = 0.5 * mod(floor(g.y), 2.0);
  g.x += off;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float h = hash(id);
  f *= rot((h - 0.5) * 0.5);
  vec2 cellC = (id + 0.5 - vec2(off, 0.0)) / scale;
  vec2 gz = uPtr - cellC;
  gz = gz / (length(gz) + 0.3) + uTilt * 0.5;
  float b = pow(sin(uTime * 0.7 * (0.5 + h) + h * 30.0) * 0.5 + 0.5, 24.0);
  vec2 e = eye(f, gz, 1.0 - 0.92 * b);
  float show = step(h * 0.9, reveal);
  float flag = step(0.55, hash(id + 7.0));
  return vec2(e.x, e.y * flag) * show;
}

// ---------- escenas : devuelven (tinta, rojo) ----------

// 0 · Umbral: un punto que se abre en espiral
vec2 s0(vec2 p, float cc){
  vec2 q = p - uTilt * 0.3;
  float r = length(q);
  float R = mix(0.06, 1.7, smoothstep(0.0, 1.0, uIntro));
  float sp = spiral(q, 2.2, uSpin * 0.12, 0.28 + r * 0.12);
  float mask = 1.0 - smoothstep(R - 0.2, R, r);
  float dotc = 1.0 - smoothstep(0.035, 0.05, r);
  return vec2(max(sp * mask, dotc), 0.0);
}

// 1 · Gifu: tinta que se extiende como acuarela
vec2 s1(vec2 p, float cc){
  float n = fbm(p * 2.2 + vec2(0.0, uTime * 0.03));
  float edge = length(p - vec2(0.0, -1.3)) - (cc + 0.8) * 2.4 + (n - 0.5) * 1.2;
  float region = 1.0 - smoothstep(-0.03, 0.03, edge);
  float depth = clamp(-edge, 0.0, 1.0);
  float wash = step(0.5 - depth * 0.35, fbm(p * 4.5 - uTime * 0.02));
  float ink = region * wash;
  float db = length(p - uPtr) + (fbm(p * 6.0) - 0.5) * 0.35;
  ink = max(ink, 1.0 - smoothstep(0.12, 0.16, db));
  return vec2(ink, 0.0);
}

float tooth(vec2 p){
  float c  = sdBox(p - vec2(0.0, 0.22), vec2(0.42, 0.34), 0.22);
  float r1 = sdCap(p, vec2(-0.2, -0.05), vec2(-0.15, -0.75), 0.11);
  float r2 = sdCap(p, vec2( 0.2, -0.05), vec2( 0.15, -0.75), 0.11);
  return smin(c, smin(r1, r2, 0.15), 0.18);
}

// 2 · Técnico dental: un molar construido a rayas
vec2 s2(vec2 p, float cc){
  p *= rot(sin(uTime * 0.2) * 0.12 + uTilt.x * 0.3);
  vec2 q = p * 0.85 + vec2(0.0, 0.1);
  float sd = tooth(q);
  vec2 e = vec2(0.01, 0.0);
  vec2 n = normalize(vec2(tooth(q + e.xy) - tooth(q - e.xy),
                          tooth(q + e.yx) - tooth(q - e.yx)) + 1e-5);
  vec2 L = normalize(vec2(-0.6, 0.7) + uPtr * 0.5);
  float lit = dot(n, L) * 0.5 + 0.5;
  float inside = 1.0 - smoothstep(-0.005, 0.005, sd);
  float amount = clamp(cc + 0.8, 0.0, 1.0);
  float dark = clamp((1.0 - lit) * smoothstep(-0.4, 0.0, sd) * 1.6, 0.0, 1.0) * amount;
  float h1 = hatch(q, 0.9 + uTilt.x * 0.4, 38.0, dark);
  float h2 = hatch(q, -0.5, 38.0, clamp(dark - 0.45, 0.0, 1.0) * 2.0);
  float outline = 1.0 - smoothstep(0.006, 0.016, abs(sd));
  float dark2 = (1.0 - smoothstep(0.0, 0.5, sd)) * (1.0 - inside) * 0.8 * amount;
  float h3 = hatch(q, 0.3, 26.0, dark2);
  float ink = max(outline, max(max(h1, h2) * inside, h3 * (1.0 - inside)));
  float red = (1.0 - smoothstep(0.05, 0.06, length(q - vec2(0.12, 0.38)))) * inside * amount;
  return vec2(ink, red);
}

// 3 · Tomie: ojos que se multiplican y te siguen
vec2 s3(vec2 p, float cc){
  float scale = mix(2.2, 3.6, smoothstep(-0.3, 0.6, cc));
  float reveal = clamp(cc + 0.9, 0.0, 1.0);
  vec2 e = eyeGrid(p, scale, reveal);
  float bg = hatch(p, 0.7, 22.0, 0.10 + 0.1 * length(p));
  return vec2(max(e.x, bg * (1.0 - e.y)), e.y);
}

// 4 · Grandes obras (sub-escenas)
float fishSd(vec2 p){
  float e = (length(vec2(p.x / 0.3, p.y / 0.11)) - 1.0) * 0.1;
  float u = -0.22 - p.x;
  float tail = max(abs(p.y) - u * 0.8, max(-u, u - 0.2));
  float legs = min(sdCap(p, vec2(0.06, -0.08), vec2(0.10, -0.24), 0.012),
                   sdCap(p, vec2(-0.05, -0.08), vec2(-0.02, -0.24), 0.012));
  return min(min(e, tail), legs);
}

vec2 works(vec2 p, int w){
  if (w == 0){ // Tomie
    return eyeGrid(p, 1.5, 1.0);
  }
  if (w == 1){ // Uzumaki: la espiral se retuerce hacia el dedo
    float d = length(p - uPtr);
    vec2 q = rot(1.6 * exp(-d * 2.0)) * (p - uTilt * 0.2);
    float s = spiral(q, 3.4, uSpin * 0.35, 0.45);
    return vec2(s, 0.0);
  }
  if (w == 2){ // Gyo: peces con patas
    float ry = floor(p.y * 3.27 + 0.5);
    float fy = (p.y * 3.27 - ry) * 0.55;
    float dir = mod(ry, 2.0) * 2.0 - 1.0;
    float sp = 0.15 + 0.1 * hash(vec2(ry, 1.0));
    float x = (p.x * dir + uTime * sp) * 1.8 + hash(vec2(ry, 4.0)) * 2.0;
    x = mod(x + 0.8, 1.6) - 0.8;
    vec2 q = vec2(x, fy + sin(uTime * 1.2 + ry) * 0.03);
    float fish = 1.0 - smoothstep(0.0, 0.012, fishSd(q));
    float eyeDot = 1.0 - smoothstep(0.012, 0.02, length(q - vec2(0.17, 0.02)));
    float wave = hatch(p + vec2(0.0, sin(p.x * 4.0 + uTime) * 0.05), 0.0, 18.0, 0.07);
    return vec2(max(fish * (1.0 - eyeDot), wave), 0.0);
  }
  if (w == 3){ // Soichi: tinta que gotea
    float x = p.x * 5.0;
    float d = pow(noise(vec2(x, 3.0)), 2.0) * 1.4 + pow(noise(vec2(x * 2.0, 9.0)), 3.0) * 0.8;
    float y = 0.95 - d * (0.55 + 0.45 * sin(uTime * 0.25)) - 0.3;
    float ink = 1.0 - smoothstep(-0.01, 0.01, y - p.y); // tinta donde p.y > y
    float db = length(p - uPtr) + (fbm(p * 6.0) - 0.5) * 0.35;
    ink = max(ink, 1.0 - smoothstep(0.12, 0.17, db));
    return vec2(ink, 0.0);
  }
  if (w == 4){ // Remina: un ojo-planeta que respira
    float R = 0.35 + 0.45 * (0.5 + 0.5 * sin(uTime * 0.2));
    vec2 q = p - uTilt * 0.1;
    float r = length(q);
    float disk = 1.0 - smoothstep(R - 0.01, R + 0.01, r);
    float rimDark = smoothstep(R * 0.55, R, r);
    float h = hatch(q * rot(0.4), 0.0, 40.0, rimDark);
    vec2 gz = normalize(uPtr + 1e-4) * min(length(uPtr), 1.0);
    float ir = length(q - gz * R * 0.12);
    float iris  = 1.0 - smoothstep(R * 0.5, R * 0.5 + 0.01, ir);
    float pupil = 1.0 - smoothstep(R * 0.2, R * 0.2 + 0.01, ir);
    float veins = smoothstep(0.85, 1.0, sin(atan(q.y, q.x) * 14.0 + fbm(q * 4.0) * 6.0))
                * smoothstep(R * 0.5, R * 0.9, r);
    float stars = step(0.985, hash(floor(p * 60.0))) * (1.0 - disk);
    float ring = 1.0 - smoothstep(0.008, 0.016, abs(r - R));
    float ink = max(max(ring, stars), disk * max(max(h, pupil), iris * 0.6));
    float red = disk * (iris * (1.0 - pupil) * 0.8 + veins * (1.0 - iris));
    return vec2(ink, red);
  }
  // 5 · Fragmentos de horror: viñetas que tiemblan
  vec2 g = p * 1.7;
  vec2 id = floor(g);
  vec2 f = fract(g);
  float h = hash(id);
  vec2 jit = (vec2(hash(id + 3.1), hash(id + 5.7)) - 0.5) * 0.04 * step(0.5, fract(uTime * 3.0));
  f += jit;
  float m = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
  float frame = 1.0 - smoothstep(0.04, 0.06, m);
  vec2 q = (f - 0.5) * 2.0;
  float inner = 1.0 - frame;
  float m0 = spiral(q, 2.5, uSpin * 0.2, 0.4);
  float eyeD = 1.0 - smoothstep(0.2, 0.22, length(q));
  float m1 = 1.0 - eyeD * (1.0 - (1.0 - smoothstep(0.07, 0.09, length(q - uPtr * 0.1))));
  float m2 = hatch(q, 0.8, 8.0, 0.5 + 0.5 * q.y);
  float dots = 1.0 - smoothstep(0.08, 0.1, min(length(q - vec2(-0.4, 0.2)), min(length(q - vec2(0.4, 0.2)), length(q - vec2(0.0, -0.4)))));
  float motif = h < 0.25 ? m0 : (h < 0.5 ? m1 : (h < 0.75 ? m2 : dots));
  return vec2(max(frame, inner * motif), 0.0);
}

// Imagen de la obra dentro de un marco: rayas lejos del dedo, tonos reales cerca,
// y la imagen se retuerce en espiral alrededor del toque.
vec2 s4(vec2 p, float cc){
  int w = int(floor(uWork + 0.5));
  vec2 base = works(p, w);
  vec2 tile = vec2(mod(float(w), 3.0), floor(float(w) / 3.0));
  float present = textureLod(uImg, (tile + 0.5) / vec2(3.0, 2.0), 0.0).a;
  if (present < 0.5) return base;

  vec2 c = vec2(0.0, 0.02);
  float half_ = 0.42;
  vec2 q = (p - c) / half_;
  vec2 pq = (uPtr - c) / half_;
  float d = length(p - uPtr);
  vec2 qs = rot(1.3 * exp(-d * 3.5)) * (q - pq) + pq;      // torsión hacia el dedo
  vec2 uvt = clamp(vec2(qs.x * 0.5 + 0.5, 0.5 - qs.y * 0.5), 0.004, 0.996);
  vec4 t = textureLod(uImg, (tile + uvt) / vec2(3.0, 2.0), 0.0);
  float gray = dot(t.rgb, vec3(0.299, 0.587, 0.114));
  float dark = 1.0 - gray;
  float reveal = smoothstep(0.55, 0.05, d);
  float hat = max(step(0.82, dark), max(hatch(p, 0.7, 70.0, (dark - 0.15) * 1.3),
                                         hatch(p, -0.7, 70.0, (dark - 0.5) * 2.0)));
  float tone = mix(hat, dark, reveal);
  float red = clamp((t.r - max(t.g, t.b)) * 3.0, 0.0, 1.0) * mix(0.6, 1.0, reveal);

  float inside = step(abs(q.x), 1.0) * step(abs(q.y), 1.0);
  float frame = 1.0 - smoothstep(0.0, 0.025, abs(max(abs(q.x), abs(q.y)) - 1.03));
  float ink = mix(base.x, tone, inside);
  float redOut = mix(base.y, red, inside);
  return vec2(max(ink, frame), redOut * (1.0 - frame));
}

// 5 · Método: dibuja con el dedo y el trazo se rellena solo de rayas
vec2 s5(vec2 p, float cc){
  float ink = hatch(p + vec2(0.0, noise(p * 3.0) * 0.02), 0.0, 13.0, 0.07) * 0.5;
  float stroke = 0.0, band = 0.0;
  for (int i = 0; i < 39; i++){
    vec3 a = uTrail[i];
    vec3 b = uTrail[i + 1];
    if (a.z < 0.0 || b.z < 0.0) continue;
    vec2 pa = p - a.xy;
    vec2 ba = b.xy - a.xy;
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
    float d = length(pa - ba * h);
    float age = (a.z + b.z) * 0.5;
    float fade = exp(-age * 0.05);
    stroke = max(stroke, (1.0 - smoothstep(0.008, 0.016, d)) * fade);
    float rad = min(0.2, 0.025 + age * 0.04);
    band = max(band, (1.0 - smoothstep(0.0, rad, d)) * fade);
  }
  float h1 = hatch(p * rot(0.6), 0.0, 34.0, band * 0.9);
  float h2 = hatch(p, 1.3, 34.0, (band - 0.55) * 2.0);
  ink = max(ink, max(stroke, max(h1, h2) * step(0.02, band)));
  return vec2(ink, 0.0);
}

// 6 · Legado: todo se pliega en una espiral hasta un punto
vec2 s6(vec2 p, float cc){
  float lp = clamp(cc + 0.6, 0.0, 1.2);
  vec2 q = p - uTilt * 0.3;
  float r = length(q);
  float R = mix(1.8, 0.0, smoothstep(0.0, 1.0, lp));
  float turns = 2.5 + lp * 3.0;
  float sp = spiral(q, turns, uSpin * 0.3, 0.4 + r * 0.1);
  float mask = 1.0 - smoothstep(R - 0.15, R, r);
  float dotc = 1.0 - smoothstep(0.035, 0.05, r);
  return vec2(max(sp * mask, dotc), 0.0);
}

vec2 scene(int id, vec2 p){
  float cc = uChapter - float(id);
  switch (id){
    case 0: return s0(p, cc);
    case 1: return s1(p, cc);
    case 2: return s2(p, cc);
    case 3: return s3(p, cc);
    case 4: return s4(p, cc);
    case 5: return s5(p, cc);
    default: return s6(p, cc);
  }
}

void main(){
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / (0.5 * uRes.y);

  // Glitch: el susto al pasar la página (pocas filas, pocos cambios por segundo)
  if (uGlitch > 0.001){
    float row = floor(gl_FragCoord.y / (uRes.y / 28.0));
    float t = floor(uTime * 16.0);
    if (hash(vec2(row, t)) > 0.62) p.x += (hash(vec2(row, t + 9.0)) - 0.5) * uGlitch * 0.65;
  }

  int i = int(floor(uChapter));
  float f = uChapter - floor(uChapter);
  vec2 s = scene(i, p);
  float t = smoothstep(0.62, 1.0, f);
  if (t > 0.001 && i < 6){
    vec2 s2v = scene(i + 1, p);
    float n = fbm(p * 2.5 + 3.0) * 0.8 + 0.1;
    float m = step(n, t * 1.15);
    s = mix(s, s2v, m);
    s.x = max(s.x, 1.0 - smoothstep(0.0, 0.025, abs(n - t * 1.15)));
  }

  // Infección: el acento se extiende a medida que avanzas
  float infect = smoothstep(2.5, 6.0, uChapter) * 0.9;
  float mr = infect * smoothstep(1.6, 0.2, length(p) + (fbm(p * 2.0 + uTime * 0.05) - 0.5) * 0.9);

  float grain = 0.94 + 0.10 * noise(gl_FragCoord.xy * 0.7);
  vec3 paper = mix(PAPER, vec3(0.80, 0.62, 0.56), mr * 0.5) * grain;
  vec3 col = mix(paper, INK, clamp(s.x, 0.0, 1.0));
  col = mix(col, uAccent * 0.9, clamp(s.x * mr, 0.0, 1.0));
  col = mix(col, uAccent, clamp(s.y, 0.0, 1.0));

  vec2 uv = gl_FragCoord.xy / uRes - 0.5;
  col *= 1.0 - 0.28 * dot(uv, uv) * 2.0;
  outColor = vec4(col, 1.0);
}`;
