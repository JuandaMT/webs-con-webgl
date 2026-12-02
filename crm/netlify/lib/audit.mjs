// Registro de actividad: quién hizo qué y cuándo. Un documento por día en Netlify Blobs (solo se añade).
// No guarda contraseñas ni el contenido de las notas: de una edición solo se anotan los campos que cambiaron.
// Es de mejor esfuerzo: si no se puede escribir, se anota el error en el log de la función y la operación sigue.
import { getStore } from '@netlify/blobs';
import { sleep } from './util.mjs';

const store = () => getStore('crm-audit');
const MAX_PER_DAY = 5000, KEEP_DAYS = 90;

export const actorOf = (u) => (u ? { id: u.id, name: u.name, username: u.username } : null);
export const ev = (actor, action, target = null, detail = null) => ({
  t: new Date().toISOString(), actor, action, ...(target ? { target } : {}), ...(detail ? { detail } : {}),
});

export async function logEvents(events) {
  const list = (events || []).filter(Boolean);
  if (!list.length) return;
  try {
    const byDay = new Map();
    for (const e of list) { const d = e.t.slice(0, 10); if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(e); }
    for (const [day, evs] of byDay) await appendDay(day, evs);
  } catch (e) { console.error('No se pudo escribir el registro de actividad:', e); }
}

async function appendDay(day, evs) {
  const s = store(), key = 'day-' + day;
  for (let i = 0; i < 14; i++) {
    if (i) await sleep(Math.random() * 30 * i);
    const r = await s.getWithMetadata(key, { type: 'json' });
    const cur = Array.isArray(r?.data) ? r.data : [];
    if (cur.length >= MAX_PER_DAY) return;                       // tope diario: protege el almacenamiento
    let next = cur.concat(evs);
    if (next.length > MAX_PER_DAY) next = next.slice(0, MAX_PER_DAY).concat([{ t: new Date().toISOString(), actor: null, action: 'audit.truncated' }]);
    const w = r?.etag ? await s.setJSON(key, next, { onlyIfMatch: r.etag }) : await s.setJSON(key, next, { onlyIfNew: true });
    if (w.modified) { if (!r) await prune(); return; }
  }
  throw new Error('registro ocupado');
}
async function prune() { // al abrir un día nuevo se borran los anteriores a los últimos 90
  try {
    const s = store(), { blobs } = await s.list({ prefix: 'day-' });
    const keys = blobs.map((b) => b.key).sort();
    for (const k of keys.slice(0, Math.max(0, keys.length - KEEP_DAYS))) await s.delete(k);
  } catch { /* se reintentará el próximo día */ }
}

// category: auth | account | user | client | data | denied (prefijo de la acción). actor: id de la persona.
export async function readEvents({ days = 7, limit = 200, category = '', actor = '' } = {}) {
  const s = store(), { blobs } = await s.list({ prefix: 'day-' });
  const since = new Date(Date.now() - (days - 1) * 864e5).toISOString().slice(0, 10);
  const keys = blobs.map((b) => b.key).sort().filter((k) => k.slice(4) >= since);
  const docs = await Promise.all(keys.map((k) => s.get(k, { type: 'json' }).catch(() => null)));
  let events = docs.flatMap((d) => (Array.isArray(d) ? d : []));
  if (category) events = events.filter((e) => String(e.action).split('.')[0] === category);
  if (actor) events = events.filter((e) => e.actor && e.actor.id === actor);
  events.sort((a, b) => (a.t < b.t ? 1 : a.t > b.t ? -1 : 0));
  return { events: events.slice(0, limit), truncated: events.length > limit };
}
