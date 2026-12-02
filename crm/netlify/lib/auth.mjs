// Usuarios, contraseñas (scrypt), sesiones firmadas y límite de intentos.
import { getStore } from '@netlify/blobs';
import { createHash, createHmac, randomBytes, randomInt, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { HttpError, sleep } from './util.mjs';

const scrypt = promisify(scryptCb);
export const SESSION_MS = 14 * 24 * 3600 * 1000;      // la sesión dura 14 días
export const MAX_FAILS = 10, FAIL_WINDOW_MS = 15 * 60 * 1000;
export const ROOT_ID = 'root';

const sha = (s) => createHash('sha256').update(String(s)).digest();
export const sameStr = (a, b) => timingSafeEqual(sha(a), sha(b));
const secret = () => process.env.CRM_SECRET || ''; // obligatoria (la API lo exige): no se reutiliza la contraseña de admin

/* ---------- contraseñas ---------- */
export async function hashPassword(pw) {
  const salt = randomBytes(16);
  return `s1$${salt.toString('base64')}$${(await scrypt(pw, salt, 64)).toString('base64')}`;
}
export async function checkPassword(pw, stored) {
  const [v, s, k] = String(stored || '').split('$');
  if (v !== 's1' || !s || !k) { await scrypt(String(pw), Buffer.alloc(16), 64); return false; } // mismo coste si el usuario no existe
  const key = await scrypt(String(pw), Buffer.from(s, 'base64'), 64), exp = Buffer.from(k, 'base64');
  return exp.length === key.length && timingSafeEqual(exp, key);
}
export function validPassword(pw, username = '') {
  if (typeof pw !== 'string' || pw.length < 10) throw new HttpError(400, 'La contraseña debe tener al menos 10 caracteres.');
  if (pw.length > 200) throw new HttpError(400, 'La contraseña es demasiado larga.');
  if (pw.toLowerCase() === String(username).toLowerCase()) throw new HttpError(400, 'La contraseña no puede ser igual al usuario.');
}
export const tempPassword = () => { // sin caracteres ambiguos (0/O, 1/l/I)
  const abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 12 }, () => abc[randomInt(abc.length)]).join('');
};
export const newId = () => randomBytes(9).toString('base64url');

/* ---------- usuarios (Blobs, con escritura condicional) ---------- */
const usersStore = () => getStore('crm-users');
export async function readUsers() {
  const r = await usersStore().getWithMetadata('users', { type: 'json' });
  return { list: Array.isArray(r?.data) ? r.data : [], etag: r?.etag };
}
// fn recibe una copia de la lista, la modifica y devuelve el resultado; si alguien escribió a la vez se repite.
export async function updateUsers(fn) {
  const store = usersStore();
  for (let i = 0; i < 14; i++) {
    if (i) await sleep(Math.random() * 30 * i);
    const r = await store.getWithMetadata('users', { type: 'json' });
    const list = Array.isArray(r?.data) ? structuredClone(r.data) : [];
    const out = await fn(list);
    const w = r?.etag ? await store.setJSON('users', list, { onlyIfMatch: r.etag }) : await store.setJSON('users', list, { onlyIfNew: true });
    if (w.modified) return out;
  }
  throw new HttpError(503, 'El servidor está ocupado, inténtalo de nuevo.');
}
// Cuenta de emergencia: usuario «admin», contraseña = variable CRM_PASSWORD (no se guarda).
export const rootUser = () => ({ id: ROOT_ID, username: 'admin', name: 'Administrador', role: 'admin', active: true, mustChange: false,
  tv: sha(process.env.CRM_PASSWORD || '').toString('hex').slice(0, 8), builtin: true });
export const publicUser = (u) => ({ id: u.id, username: u.username, name: u.name, role: u.role, active: u.active !== false,
  mustChange: !!u.mustChange, lastLogin: u.lastLogin || null, createdAt: u.createdAt || null, builtin: !!u.builtin });

/* ---------- sesiones ---------- */
const sign = (body) => createHmac('sha256', secret()).update('crm-session:' + body).digest('hex');
export function makeToken(u) {
  const body = `${u.id}.${Date.now() + SESSION_MS}.${u.tv}`;
  return `v2.${body}.${sign(body)}`;
}
// Devuelve el usuario de la sesión o null. Cambiar rol, contraseña o desactivar invalida las sesiones (tv).
export async function authenticate(req) {
  const m = /^Bearer v2\.([A-Za-z0-9_-]+)\.(\d+)\.([A-Za-z0-9]+)\.([0-9a-f]{64})$/.exec(req.headers.get('authorization') || '');
  if (!m || Number(m[2]) < Date.now()) return null;
  const [, id, exp, tv, sig] = m;
  const want = sign(`${id}.${exp}.${tv}`);
  if (!timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  const u = id === ROOT_ID ? rootUser() : (await readUsers()).list.find((x) => x.id === id);
  if (!u || u.active === false || String(u.tv) !== tv) return null;
  return u;
}

/* ---------- límite de intentos (por IP y por usuario) ---------- */
const authStore = () => getStore('crm-auth');
const fkey = (kind, v) => `f-${kind}-${createHash('sha256').update(String(v)).digest('hex').slice(0, 24)}`;
export const failKeys = (ip, username) => [fkey('ip', ip), fkey('u', username)];
export async function isBlocked(keys) {
  const now = Date.now();
  for (const k of keys) {
    const f = await authStore().get(k, { type: 'json' }).catch(() => null);
    if (f && now - f.since <= FAIL_WINDOW_MS && f.n >= MAX_FAILS) return true;
  }
  return false;
}
export async function recordFail(keys) { // devuelve el mayor número de fallos seguidos (para anotar el bloqueo una sola vez)
  const now = Date.now(); let max = 0;
  for (const k of keys) {
    const f = await authStore().get(k, { type: 'json' }).catch(() => null), live = f && now - f.since <= FAIL_WINDOW_MS;
    const n = live ? f.n + 1 : 1;
    await authStore().setJSON(k, { n, since: live ? f.since : now });
    max = Math.max(max, n);
  }
  return max;
}
export const clearFail = (key) => authStore().delete(key).catch(() => {});
