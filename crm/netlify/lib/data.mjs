// Datos del CRM: validación, permisos por cliente y sincronización cliente a cliente.
// Todo lo que llega del navegador se trata como no fiable: lista blanca de campos, tipos y longitudes.
import { getStore } from '@netlify/blobs';
import { HttpError, sleep } from './util.mjs';
import { newId } from './auth.mjs';
import { ev, actorOf } from './audit.mjs';
import { STATUSES, CONTACT_TYPES, hasPerm, canSee, canEdit, canDelete } from './rbac.mjs';

const MAX_CLIENTS = 20000;
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const date = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
const iso = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(v) ? v : '');
export const validId = (v) => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v) ? v : '');

const STAGES = ['briefing', 'diseno', 'revision', 'publicada'];
const money = (v) => { const x = num(v); return x !== null && x >= 0 ? x : null; };
// Proyecto de entrega: etapa, lo que falta del cliente y cobros. Todo acotado en número y longitud.
export function cleanProject(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  return {
    stage: STAGES.includes(p.stage) ? p.stage : 'briefing', startedAt: date(p.startedAt), dueDate: date(p.dueDate), liveAt: date(p.liveAt),
    pending: (Array.isArray(p.pending) ? p.pending : []).slice(0, 40).map((x) => ({ id: validId(x && x.id) || newId(), text: str(x && x.text, 120).trim(), done: !!x && x.done === true })).filter((x) => x.text),
    payments: (Array.isArray(p.payments) ? p.payments : []).slice(0, 40).map((x) => ({
      id: validId(x && x.id) || newId(), concept: str(x && x.concept, 80), amount: money(x && x.amount), dueDate: date(x && x.dueDate), paidAt: date(x && x.paidAt),
    })),
  };
}
// Plan de mantenimiento: cuota mensual y renovaciones de dominio y hosting.
export function cleanCare(c) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) return null;
  return { active: c.active === true, declined: c.declined === true, monthly: money(c.monthly), domainName: str(c.domainName, 100), domainRenews: date(c.domainRenews),
    domainCost: money(c.domainCost), hostingRenews: date(c.hostingRenews), hostingCost: money(c.hostingCost) };
}
export function cleanClient(raw, prev, now) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const contacts = (Array.isArray(r.contacts) ? r.contacts : []).slice(0, 500).map((h) => ({
    id: validId(h && h.id) || newId(), date: date(h && h.date) || now.slice(0, 10),
    type: CONTACT_TYPES.includes(h && h.type) ? h.type : 'Otro', text: str(h && h.text, 2000),
  }));
  const price = num(r.price);
  return {
    id: prev ? prev.id : validId(r.id),
    name: str(r.name, 200).trim() || 'Sin nombre', type: str(r.type, 80), address: str(r.address, 300),
    phone: str(r.phone, 40), email: str(r.email, 200), website: str(r.website, 500),
    rating: num(r.rating), ratingCount: num(r.ratingCount), placeId: str(r.placeId, 200), lat: num(r.lat), lng: num(r.lng),
    status: STATUSES.includes(r.status) ? r.status : (prev ? prev.status : 'prospecto'),
    source: str(r.source, 200), noContact: r.noContact === true, project: cleanProject(r.project), care: cleanCare(r.care), closedAt: date(r.closedAt), notes: str(r.notes, 10000), contacts,
    nextDate: date(r.nextDate), nextText: str(r.nextText, 300), soldSite: str(r.soldSite, 300),
    price: price !== null && price >= 0 ? price : null,
    owner: prev ? prev.owner || '' : '',
    createdAt: (prev && prev.createdAt) || iso(r.createdAt) || now, updatedAt: now,
  };
}
export const cleanTemplates = (arr) => arr.slice(0, 50).map((t) => ({
  id: validId(t && t.id) || newId(), name: str(t && t.name, 80), subject: str(t && t.subject, 200), text: str(t && t.text, 5000),
}));
const ownerOr = (v, valid, fallback) => (v === '' ? '' : typeof v === 'string' && valid.has(v) ? v : fallback);

/* ---------- almacén con escritura condicional ---------- */
const store = () => getStore('crm');
export async function readDoc() {
  const r = await store().getWithMetadata('data', { type: 'json' });
  const doc = r?.data && typeof r.data === 'object' ? r.data : { clients: [] };
  if (!Array.isArray(doc.clients)) doc.clients = [];
  return doc;
}
// Copia del día: se guarda el estado anterior a la primera escritura de cada día y se conservan 30 días.
async function dailyBackup(prev) {
  if (!prev) return;
  try {
    const s = store(), day = new Date().toISOString().slice(0, 10);
    const w = await s.setJSON(`backup-${day}`, prev, { onlyIfNew: true });
    if (!w.modified) return;
    const { blobs } = await s.list({ prefix: 'backup-' });
    const keep = blobs.map((b) => b.key).sort().slice(-30);
    for (const b of blobs) if (!keep.includes(b.key)) await s.delete(b.key);
  } catch { /* la copia nunca debe romper una operación */ }
}
// fn recibe una copia del documento y devuelve { result, changed }. Si alguien escribe a la vez, se repite sobre lo nuevo.
export async function mutateDoc(fn) {
  const s = store();
  for (let i = 0; i < 14; i++) {
    if (i) await sleep(Math.random() * 30 * i); // espera aleatoria creciente: reparte a quienes compiten
    const r = await s.getWithMetadata('data', { type: 'json' });
    const doc = r?.data ? structuredClone(r.data) : { clients: [] };
    if (!Array.isArray(doc.clients)) doc.clients = [];
    const out = await fn(doc);
    if (!out.changed) return out.result;
    const w = r?.etag ? await s.setJSON('data', doc, { onlyIfMatch: r.etag }) : await s.setJSON('data', doc, { onlyIfNew: true });
    if (w.modified) { await dailyBackup(r?.data); return out.result; }
  }
  throw new HttpError(503, 'El servidor está ocupado, inténtalo de nuevo.');
}

/* ---------- sincronización ---------- */
// body: { upserts: [cliente con _v], deletes: [{id,_v}], templates?: [...], replaceAll?: [clientes] }
// Cada operación se comprueba por separado: permiso, visibilidad y versión (_v) del registro.
const FIELDS = ['name', 'type', 'address', 'phone', 'email', 'website', 'status', 'source', 'notes', 'nextDate', 'nextText', 'soldSite', 'price', 'closedAt'];
const changedFields = (a, b) => { // qué campos cambiaron (solo los nombres: el contenido, p. ej. las notas, no se registra)
  const out = FIELDS.filter((k) => (a[k] ?? '') !== (b[k] ?? ''));
  if ((a.contacts || []).length !== (b.contacts || []).length) out.push('contacts');
  for (const k of ['project', 'care']) if (JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null)) out.push(k);
  if (!!a.noContact !== !!b.noContact) out.push('noContact');
  return out;
};
// names: Map id -> nombre de las personas que pueden ser responsables (sirve también para validar el responsable).
export function applySync(user, body, names) {
  const upserts = Array.isArray(body.upserts) ? body.upserts.slice(0, 300) : [];
  const deletes = Array.isArray(body.deletes) ? body.deletes.slice(0, 300) : [];
  const templates = Array.isArray(body.templates) ? body.templates : null;
  const replaceAll = Array.isArray(body.replaceAll) ? body.replaceAll : null;
  const who = actorOf(user);
  return mutateDoc((doc) => {
    const now = new Date().toISOString();
    const res = { upserts: [], deletes: [], templates: null, replaced: null, events: [] };
    let changed = false;

    if (replaceAll) {
      if (!hasPerm(user, 'data.import')) throw new HttpError(403, 'No tienes permiso para importar datos.');
      const seen = new Set();
      doc.clients = replaceAll.slice(0, MAX_CLIENTS).map((raw) => {
        let id = validId(raw && raw.id); if (!id || seen.has(id)) id = newId(); seen.add(id);
        const c = cleanClient({ ...raw, id }, null, now);
        c.id = id; c.owner = ownerOr(raw && raw.owner, names, ''); c._v = 1; return c;
      });
      res.replaced = doc.clients.length;
      res.events.push(ev(who, 'data.import', null, { count: res.replaced }));
      return { result: res, changed: true };
    }

    const byId = new Map(doc.clients.map((c) => [c.id, c]));
    for (const raw of upserts) {
      const id = validId(raw && raw.id);
      if (!id) { res.upserts.push({ id: null, error: 'invalid' }); continue; }
      const prev = byId.get(id);
      if (!prev) {
        if (!hasPerm(user, 'clients.create')) { res.upserts.push({ id, error: 'forbidden' }); res.events.push(ev(who, 'denied.create', { id })); continue; }
        if (doc.clients.length >= MAX_CLIENTS) { res.upserts.push({ id, error: 'invalid' }); continue; }
        const c = cleanClient({ ...raw, id }, null, now);
        c.id = id; c.owner = hasPerm(user, 'clients.assign') ? ownerOr(raw.owner, names, user.id) : user.id; c._v = 1;
        doc.clients.push(c); byId.set(id, c); changed = true; res.upserts.push({ id, ok: true, v: 1 });
        res.events.push(ev(who, 'client.create', { id, name: c.name }));
        continue;
      }
      if (!canSee(user, prev)) { res.upserts.push({ id, error: 'forbidden' }); res.events.push(ev(who, 'denied.update', { id, name: prev.name })); continue; }
      if (!canEdit(user, prev)) { res.upserts.push({ id, error: 'forbidden', current: prev }); res.events.push(ev(who, 'denied.update', { id, name: prev.name })); continue; }
      if ((Number(raw._v) || 0) !== (prev._v || 0)) { res.upserts.push({ id, error: 'conflict', current: prev }); continue; }
      const c = cleanClient(raw, prev, now);
      c.owner = hasPerm(user, 'clients.assign') && 'owner' in raw ? ownerOr(raw.owner, names, prev.owner || '') : prev.owner || '';
      c._v = (prev._v || 0) + 1;
      doc.clients[doc.clients.indexOf(prev)] = c; byId.set(id, c); changed = true; res.upserts.push({ id, ok: true, v: c._v });
      const fields = changedFields(prev, c), target = { id, name: c.name };
      if (fields.length) res.events.push(ev(who, 'client.update', target, { fields, ...(fields.includes('status') ? { status: [prev.status, c.status] } : {}) }));
      if ((prev.owner || '') !== c.owner) res.events.push(ev(who, 'client.assign', target, { from: prev.owner || '', to: c.owner, fromName: names.get(prev.owner) || '', toName: names.get(c.owner) || '' }));
    }

    const gone = new Set();
    for (const d of deletes) {
      const id = validId(d && d.id), prev = byId.get(id);
      if (!id) { res.deletes.push({ id: null, error: 'invalid' }); continue; }
      if (!prev) { res.deletes.push({ id, ok: true }); continue; }
      if (!canSee(user, prev)) { res.deletes.push({ id, error: 'forbidden' }); res.events.push(ev(who, 'denied.delete', { id, name: prev.name })); continue; }
      if (!canDelete(user, prev)) { res.deletes.push({ id, error: 'forbidden', current: prev }); res.events.push(ev(who, 'denied.delete', { id, name: prev.name })); continue; }
      if ((Number(d._v) || 0) !== (prev._v || 0)) { res.deletes.push({ id, error: 'conflict', current: prev }); continue; }
      gone.add(id); res.deletes.push({ id, ok: true }); res.events.push(ev(who, 'client.delete', { id, name: prev.name }));
    }
    if (gone.size) { doc.clients = doc.clients.filter((c) => !gone.has(c.id)); changed = true; }

    if (templates) {
      if (!hasPerm(user, 'templates.edit')) { res.templates = 'forbidden'; res.events.push(ev(who, 'denied.templates')); }
      else { doc.templates = cleanTemplates(templates); res.templates = 'ok'; changed = true; res.events.push(ev(who, 'data.templates')); }
    }
    return { result: res, changed };
  });
}

// Al borrar un usuario, sus clientes quedan sin responsable.
export function unassignOwner(userId) {
  return mutateDoc((doc) => {
    let n = 0;
    doc.clients.forEach((c) => { if (c.owner === userId) { c.owner = ''; c._v = (c._v || 0) + 1; c.updatedAt = new Date().toISOString(); n++; } });
    return { result: n, changed: n > 0 };
  });
}
