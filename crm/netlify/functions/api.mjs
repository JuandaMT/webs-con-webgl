// API del CRM para Netlify: usuarios con roles (RBAC) + datos en Netlify Blobs.
// Variables de entorno: CRM_PASSWORD (obligatoria: contraseña de la cuenta de emergencia «admin»),
// CRM_SECRET (obligatoria, 32+ caracteres aleatorios: firma de las sesiones), GOOGLE_MAPS_KEY, CRM_REGION, CRM_LANGUAGE, CRM_CURRENCY,
// CRM_CENTER ("lat,lng"), CRM_ZOOM, CRM_MAP_ID, CRM_PHONE_PREFIX.
import { HttpError, json, sleep } from '../lib/util.mjs';
import { ROLES, PERMISSIONS, hasPerm, canSee } from '../lib/rbac.mjs';
import {
  authenticate, readUsers, updateUsers, rootUser, publicUser, makeToken, hashPassword, checkPassword, validPassword,
  tempPassword, newId, sameStr, failKeys, isBlocked, recordFail, clearFail, ROOT_ID, MAX_FAILS,
} from '../lib/auth.mjs';
import { readDoc, applySync, unassignOwner } from '../lib/data.mjs';
import { actorOf, ev, logEvents, readEvents } from '../lib/audit.mjs';

export const config = { path: ['/api/*', '/config.js'] };

const MAX_BODY = 5_000_000; // Netlify limita las peticiones a ~6 MB

// Configuración del navegador (la clave de Maps es de navegador: restríngela por dominio en Google Cloud).
function configJs() {
  const e = process.env;
  const cfg = {
    googleMapsKey: e.GOOGLE_MAPS_KEY || '', region: e.CRM_REGION || '', language: e.CRM_LANGUAGE || 'es',
    currency: e.CRM_CURRENCY || 'EUR', mapId: e.CRM_MAP_ID || 'DEMO_MAP_ID',
  };
  if (e.CRM_CENTER) { const [la, ln] = e.CRM_CENTER.split(',').map(Number); if (Number.isFinite(la) && Number.isFinite(ln)) cfg.defaultCenter = { lat: la, lng: ln }; }
  if (Number(e.CRM_ZOOM)) cfg.defaultZoom = Number(e.CRM_ZOOM);
  if (e.CRM_PHONE_PREFIX) cfg.phonePrefix = e.CRM_PHONE_PREFIX.replace(/\D/g, '');
  return new Response('window.CRM_CONFIG = ' + JSON.stringify(cfg).replace(/</g, '\\u003c') + ';', {
    headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' },
  });
}

async function body(req) {
  if (Number(req.headers.get('content-length') || 0) > MAX_BODY) throw new HttpError(413, 'Demasiado grande');
  try { const b = await req.json(); return b && typeof b === 'object' ? b : {}; } catch { throw new HttpError(400, 'JSON no válido'); }
}
const meOf = (u) => ({ ...publicUser(u), roleLabel: ROLES[u.role].label });
const clean = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

/* ---------- login ---------- */
async function login(req, ip) {
  const b = await body(req);
  const username = clean(b.username, 64).toLowerCase(), password = typeof b.password === 'string' ? b.password.slice(0, 200) : '';
  const keys = failKeys(ip, username || '-');
  if (await isBlocked(keys)) throw new HttpError(429, 'Demasiados intentos. Espera unos minutos.');

  let user = null;
  if (username === 'admin') {
    if (password && sameStr(password, process.env.CRM_PASSWORD)) user = rootUser();
  } else {
    const found = (await readUsers()).list.find((u) => u.username === username);
    if ((await checkPassword(password, found && found.pw)) && found) user = found;
  }
  if (!user) {
    const n = await recordFail(keys); await sleep(600);
    await logEvents([ev({ username }, 'auth.login_failed', null, { ip }), n === MAX_FAILS ? ev({ username }, 'auth.locked', null, { ip }) : null]);
    throw new HttpError(401, 'Usuario o contraseña incorrectos');
  }
  if (user.active === false) {
    await logEvents([ev(actorOf(user), 'auth.login_failed', null, { ip, reason: 'cuenta desactivada' })]);
    throw new HttpError(403, 'Cuenta desactivada. Habla con un administrador.');
  }
  await clearFail(keys[1]);
  if (user.id !== ROOT_ID) {
    await updateUsers((list) => { const u = list.find((x) => x.id === user.id); if (u) u.lastLogin = new Date().toISOString(); }).catch(() => {});
  }
  await logEvents([ev(actorOf(user), 'auth.login', null, { ip })]);
  return json({ token: makeToken(user), me: meOf(user) });
}

/* ---------- cuenta propia ---------- */
async function account(req, user) {
  const b = await body(req);
  if (user.id === ROOT_ID) throw new HttpError(400, 'La cuenta «admin» se gestiona con la variable CRM_PASSWORD en Netlify.');
  const name = b.name === undefined ? null : clean(b.name, 60), np = b.newPassword;
  if (name !== null && !name) throw new HttpError(400, 'El nombre no puede estar vacío.');
  if (np !== undefined) {
    validPassword(np, user.username);
    if (!(await checkPassword(typeof b.currentPassword === 'string' ? b.currentPassword : '', user.pw))) throw new HttpError(403, 'La contraseña actual no es correcta.');
  }
  const pw = np !== undefined ? await hashPassword(np) : null;
  const updated = await updateUsers((list) => {
    const u = list.find((x) => x.id === user.id); if (!u) throw new HttpError(404, 'Usuario no encontrado');
    if (name !== null) u.name = name;
    if (pw) { u.pw = pw; u.mustChange = false; u.tv = (u.tv || 1) + 1; } // cierra las demás sesiones
    return { ...u };
  });
  await logEvents([name !== null && name !== user.name ? ev(actorOf(user), 'account.rename', null, { to: name }) : null, pw ? ev(actorOf(user), 'account.password') : null]);
  return json({ me: meOf(updated), ...(pw ? { token: makeToken(updated) } : {}) });
}

/* ---------- gestión de usuarios (users.manage) ---------- */
async function users(req, user, id) {
  if (!hasPerm(user, 'users.manage')) {
    await logEvents([ev(actorOf(user), 'denied.users', null, { method: req.method })]);
    throw new HttpError(403, 'No tienes permiso para gestionar usuarios.');
  }
  if (!id && req.method === 'GET') return json({ users: [publicUser(rootUser()), ...(await readUsers()).list.map(publicUser)] });

  if (!id && req.method === 'POST') {
    const b = await body(req);
    const username = clean(b.username, 32).toLowerCase(), name = clean(b.name, 60), role = b.role;
    if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)) throw new HttpError(400, 'Usuario no válido: 3-32 caracteres (letras, números, punto, guion).');
    if (username === 'admin') throw new HttpError(400, 'El usuario «admin» está reservado.');
    if (!name) throw new HttpError(400, 'Falta el nombre.');
    if (!ROLES[role]) throw new HttpError(400, 'Rol no válido.');
    const temp = tempPassword(), pw = await hashPassword(temp);
    const created = await updateUsers((list) => {
      if (list.some((u) => u.username === username)) throw new HttpError(409, 'Ese usuario ya existe.');
      const u = { id: newId(), username, name, role, active: true, mustChange: true, pw, tv: 1, createdAt: new Date().toISOString(), lastLogin: null };
      list.push(u); return u;
    });
    await logEvents([ev(actorOf(user), 'user.create', { id: created.id, name: created.name, username: created.username }, { role })]);
    return json({ user: publicUser(created), tempPassword: temp }, 201);
  }

  if (id === ROOT_ID) throw new HttpError(400, 'La cuenta «admin» no se puede modificar desde aquí.');
  if (req.method === 'PATCH') {
    const b = await body(req);
    if (id === user.id && (b.role !== undefined || b.active !== undefined || b.resetPassword)) throw new HttpError(400, 'No puedes cambiar tu propio rol, estado o contraseña temporal.');
    if (b.role !== undefined && !ROLES[b.role]) throw new HttpError(400, 'Rol no válido.');
    const temp = b.resetPassword ? tempPassword() : null, pw = temp ? await hashPassword(temp) : null;
    const { u: updated, before } = await updateUsers((list) => {
      const u = list.find((x) => x.id === id); if (!u) throw new HttpError(404, 'Usuario no encontrado');
      const before = { name: u.name, role: u.role, active: u.active !== false };
      if (b.name !== undefined) { const n = clean(b.name, 60); if (!n) throw new HttpError(400, 'El nombre no puede estar vacío.'); u.name = n; }
      let bump = false;
      if (b.role !== undefined && b.role !== u.role) { u.role = b.role; bump = true; }
      if (b.active !== undefined && !!b.active !== (u.active !== false)) { u.active = !!b.active; bump = true; }
      if (pw) { u.pw = pw; u.mustChange = true; bump = true; }
      if (bump) u.tv = (u.tv || 1) + 1; // las sesiones abiertas dejan de valer
      return { u: { ...u }, before };
    });
    const a = actorOf(user), tgt = { id: updated.id, name: updated.name, username: updated.username };
    await logEvents([
      updated.name !== before.name ? ev(a, 'user.rename', tgt, { from: before.name, to: updated.name }) : null,
      updated.role !== before.role ? ev(a, 'user.role', tgt, { from: before.role, to: updated.role }) : null,
      (updated.active !== false) !== before.active ? ev(a, 'user.active', tgt, { active: updated.active !== false }) : null,
      temp ? ev(a, 'user.reset', tgt) : null,
    ]);
    return json({ user: publicUser(updated), ...(temp ? { tempPassword: temp } : {}) });
  }
  if (req.method === 'DELETE') {
    if (id === user.id) throw new HttpError(400, 'No puedes eliminarte a ti mismo.');
    let gone = null;
    await updateUsers((list) => { const i = list.findIndex((x) => x.id === id); if (i < 0) throw new HttpError(404, 'Usuario no encontrado'); gone = list[i]; list.splice(i, 1); });
    const unassigned = await unassignOwner(id);
    await logEvents([ev(actorOf(user), 'user.delete', { id, name: gone.name, username: gone.username }, { unassigned })]);
    return json({ ok: true, unassigned });
  }
  throw new HttpError(405, 'Método no permitido');
}

/* ---------- datos ---------- */
async function getData(user) {
  const [doc, { list }] = await Promise.all([readDoc(), readUsers()]);
  const team = [{ id: ROOT_ID, name: rootUser().name }, ...list.filter((u) => u.active !== false).map((u) => ({ id: u.id, name: u.name }))];
  return json({
    me: meOf(user), perms: ROLES[user.role].perms, team,
    clients: doc.clients.filter((c) => canSee(user, c)), templates: Array.isArray(doc.templates) ? doc.templates : null,
  });
}
async function sync(req, user) {
  const b = await body(req);
  const { list } = await readUsers();
  const names = new Map([[ROOT_ID, rootUser().name], ...list.filter((u) => u.active !== false).map((u) => [u.id, u.name])]);
  let out;
  try { out = await applySync(user, b, names); } catch (e) {
    if (e instanceof HttpError && e.status === 403) await logEvents([ev(actorOf(user), 'denied.import')]);
    throw e;
  }
  await logEvents(out.events); delete out.events;
  return json(out);
}

async function auditList(req, user) {
  if (!hasPerm(user, 'audit.view')) throw new HttpError(403, 'No tienes permiso para ver el registro de actividad.');
  const q = new URL(req.url).searchParams;
  const days = Math.min(90, Math.max(1, parseInt(q.get('days'), 10) || 7)), limit = Math.min(500, Math.max(1, parseInt(q.get('limit'), 10) || 200));
  const category = ['auth', 'account', 'user', 'client', 'data', 'denied'].includes(q.get('category')) ? q.get('category') : '';
  return json(await readEvents({ days, limit, category, actor: clean(q.get('actor') || '', 64) }));
}

export default async (req, context) => {
  try {
    const path = new URL(req.url).pathname;
    if (path === '/config.js') return configJs();
    if (!process.env.CRM_PASSWORD) throw new HttpError(503, 'Falta la variable CRM_PASSWORD en Netlify.');
    if ((process.env.CRM_SECRET || '').length < 32) throw new HttpError(503, 'Falta la variable CRM_SECRET en Netlify (mínimo 32 caracteres aleatorios).');
    const ip = (context && context.ip) || req.headers.get('x-nf-client-connection-ip') || 'desconocida';

    if (path === '/api/login' && req.method === 'POST') return await login(req, ip);

    const user = await authenticate(req);
    if (!user) throw new HttpError(401, 'No autorizado');
    const [, , route, id] = path.split('/'); // '', 'api', route, id
    // Con contraseña temporal solo se puede ver la cuenta y cambiar la contraseña.
    if (user.mustChange && !(route === 'me' || route === 'account')) throw new HttpError(403, 'Debes cambiar tu contraseña temporal.', { code: 'must_change' });

    if (route === 'me' && req.method === 'GET') return json({ me: meOf(user), perms: ROLES[user.role].perms });
    if (route === 'account' && req.method === 'POST') return await account(req, user);
    if (route === 'roles' && req.method === 'GET') return json({ roles: ROLES, permissions: PERMISSIONS });
    if (route === 'users') return await users(req, user, id);
    if (route === 'audit' && req.method === 'GET') return await auditList(req, user);
    if (route === 'data' && req.method === 'GET') return await getData(user);
    if (route === 'sync' && req.method === 'POST') return await sync(req, user);
    throw new HttpError(400, 'Ruta desconocida');
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message, ...e.extra }, e.status);
    console.error(e);
    return json({ error: 'Error interno del servidor' }, 500);
  }
};
