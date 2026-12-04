// Servidor para Railway (o cualquier hosting con Node): sirve crm/public y ejecuta la misma API que en Netlify.
// Variables: CRM_PASSWORD, CRM_SECRET (obligatorias), CRM_DATA_DIR (carpeta del volumen, p. ej. /data), PORT (lo pone Railway)
// y las opcionales de siempre (GOOGLE_MAPS_KEY, CRM_REGION, CRM_CURRENCY...).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import api from './netlify/functions/api.mjs';

const PUB = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const PORT = Number(process.env.PORT) || 3000;
const MAX_BODY = 5_000_000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };
const SECURITY = { 'X-Robots-Tag': 'noindex, nofollow', 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' };

// Detrás del proxy de Railway la IP real viene en cabeceras; la última de X-Forwarded-For la añade el propio proxy
// (las anteriores las puede inventar el cliente), así que es la única en la que se puede confiar para limitar intentos de acceso.
function clientIp(req) {
  const real = req.headers['x-real-ip'];
  if (typeof real === 'string' && real) return real.trim();
  const xff = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
  return xff.length ? xff[xff.length - 1] : req.socket.remoteAddress || 'desconocida';
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const parts = []; let size = 0;
    let over = false; // al pasarse del límite se deja de guardar, se sigue leyendo (sin acumular) y se responde 413 sin cortar la conexión
    req.on('data', (c) => { size += c.length; if (over) return; if (size > MAX_BODY) { over = true; parts.length = 0; reject(Object.assign(new Error('Demasiado grande'), { status: 413 })); } else parts.push(c); });
    req.on('end', () => resolve(Buffer.concat(parts)));
    req.on('error', reject);
  });
}

async function runApi(req, res, url) {
  try {
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
    const body = hasBody ? await readBody(req) : undefined;
    const headers = new Headers(); for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
    const r = await api(new Request(url, { method: req.method, headers, body: body && body.length ? body : undefined }), { ip: clientIp(req) });
    const out = { ...SECURITY }; r.headers.forEach((v, k) => { out[k] = v; });
    res.writeHead(r.status, out); res.end(Buffer.from(await r.arrayBuffer()));
  } catch (e) {
    res.writeHead(e.status || 500, { 'content-type': 'application/json', ...SECURITY });
    res.end(JSON.stringify({ error: e.status === 413 ? 'Demasiado grande' : 'Error interno del servidor' }));
    if (!e.status) console.error(e);
  }
}

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname); if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(PUB, rel));
  if (file !== PUB && !file.startsWith(PUB + path.sep)) { res.writeHead(403, SECURITY); return res.end('Prohibido'); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', ...SECURITY }); return res.end('No encontrado'); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', ...SECURITY });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

http.createServer((req, res) => {
  let url; try { url = new URL(req.url, 'http://' + (req.headers.host || 'localhost')); } catch { res.writeHead(400); return res.end(); }
  if (url.pathname === '/healthz') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('ok'); }
  if (url.pathname.startsWith('/api/') || url.pathname === '/config.js') return runApi(req, res, url.href);
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, SECURITY); return res.end(); }
  try { serveStatic(req, res, url.pathname); } catch { res.writeHead(400, SECURITY); res.end(); }
}).listen(PORT, '0.0.0.0', () => {
  console.log(`CRM escuchando en el puerto ${PORT}` + (process.env.CRM_DATA_DIR ? ` · datos en ${process.env.CRM_DATA_DIR}` : ' · ATENCIÓN: sin CRM_DATA_DIR se usaría Netlify Blobs'));
  for (const v of ['CRM_PASSWORD', 'CRM_SECRET']) if (!process.env[v]) console.warn(`Falta la variable ${v}: la API responderá 503 hasta que la definas.`);
  if (!process.env.CRM_DATA_DIR) console.warn('Falta CRM_DATA_DIR: en Railway apunta a un volumen (p. ej. /data) o perderás los datos en cada despliegue.');
});
