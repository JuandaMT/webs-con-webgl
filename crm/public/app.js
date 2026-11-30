'use strict';
/* CRM de clientes — vanilla JS, sin build. Datos vía /api/data (archivo JSON local). */
const CFG = Object.assign({
  googleMapsKey: '', region: '', language: 'es', currency: 'EUR',
  defaultCenter: { lat: 4.711, lng: -74.0721 }, defaultZoom: 12, mapId: 'DEMO_MAP_ID',
}, window.CRM_CONFIG || {});

const STATUSES = [
  ['prospecto', 'Prospecto'], ['contactado', 'Contactado'], ['reunion', 'Reunión'],
  ['propuesta', 'Propuesta'], ['ganado', 'Ganado'], ['perdido', 'Perdido'],
];
const SLABEL = Object.fromEntries(STATUSES);
const CONTACT_TYPES = ['Llamada', 'WhatsApp', 'Email', 'Visita', 'Reunión', 'Otro'];

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const today = () => new Date().toISOString().slice(0, 10);
const money = (n) => n ? new Intl.NumberFormat('es', { style: 'currency', currency: CFG.currency, maximumFractionDigits: 0 }).format(n) : '—';
const fdate = (d) => d ? new Date(d + 'T12:00:00').toLocaleDateString('es', { day: 'numeric', month: 'short' }) : '';
const badge = (s) => `<span class="badge" style="background:var(--s-${s})">${SLABEL[s]}</span>`;
const safeUrl = (u) => /^https?:\/\//i.test(u || '') ? u : '';

let data = { clients: [] };
let view = 'panel';
let openId = null;
let draft = null; // cliente nuevo aún sin datos: no se guarda hasta que se edita algo
const filt = { q: '', status: '', mode: 'lista', x: '', sort: null };

/* ---------- persistencia ---------- */
// En local (node server.js) no hay contraseña ni versiones. En Netlify la API pide sesión (token) y X-Rev.
const TOKEN_KEY = 'crm_token';
const getToken = () => { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; } };
const setToken = (t) => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch {} };
const api = (path, opts = {}) => {
  const t = getToken();
  return fetch(path, { ...opts, headers: { ...(opts.headers || {}), ...(t ? { Authorization: 'Bearer ' + t } : {}) } });
};
let saveTimer = null, saveFail = false, saving = false, dirty = false;
let loaded = false, rev = null, conflict = false;
function save() { clearTimeout(saveTimer); saveTimer = setTimeout(flush, 250); }
async function flush() {
  if (!loaded || conflict) return;              // nunca escribir si la carga inicial falló
  if (saving) { dirty = true; return; }
  saving = true;
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (rev !== null) headers['X-Rev'] = rev;
    const r = await api('/api/data', { method: 'PUT', headers, body: JSON.stringify(data) });
    if (r.status === 401) { showLogin(); return; }   // al volver a entrar se reintenta
    if (r.status === 409) { onConflict(); return; }
    if (!r.ok) throw new Error(r.status);
    rev = r.headers.get('X-Rev') ?? rev; saveFail = false;
  } catch (e) { saveFail = true; toast('⚠ No se pudo guardar. Revisa la conexión o el servidor.'); }
  finally { saving = false; if (dirty) { dirty = false; save(); } }
}
function onConflict() {
  conflict = true;
  if (confirm('Los datos se modificaron desde otro dispositivo.\n\nAceptar: recargar y ver la última versión (se pierden tus últimos cambios).\nCancelar: seguir sin guardar.')) location.reload();
  else toast('⚠ Sin guardar. Recarga la página para ver la última versión.');
}
async function loadData() {
  const r = await api('/api/data');
  if (r.status === 401) { showLogin(); return false; }
  if (!r.ok) throw new Error(r.status);
  data = await r.json(); data.clients = (data.clients || []).map((c) => newClient(c));
  rev = r.headers.get('X-Rev'); loaded = true; return true;
}

/* ---------- contraseña (solo cuando la API la pide) ---------- */
function showLogin() { $('#login').hidden = false; $('#login-pw').focus(); }
$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('#login-go'), err = $('#login-err'); btn.disabled = true; err.textContent = '';
  try {
    const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: $('#login-pw').value }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { err.textContent = j.error || 'No se pudo entrar'; return; }
    setToken(j.token); $('#login-pw').value = ''; $('#login').hidden = true;
    if (loaded) flush(); else { if (await loadData()) go(view); }
  } catch { err.textContent = 'Sin conexión con el servidor'; }
  finally { btn.disabled = false; }
});
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600);
}
const byId = (id) => (draft && draft.id === id ? draft : data.clients.find((c) => c.id === id));
function touch(c) {
  if (c === draft) { // primera edición: el borrador pasa a ser un cliente real
    if (!c.name.trim()) c.name = 'Sin nombre';
    data.clients.unshift(c); draft = null;
  }
  c.updatedAt = new Date().toISOString(); save();
}

function newClient(p = {}) {
  return Object.assign({
    id: uid(), name: '', type: '', address: '', phone: '', website: '', rating: null, ratingCount: null,
    placeId: '', lat: null, lng: null, status: 'prospecto', notes: '', contacts: [],
    nextDate: '', nextText: '', soldSite: '', price: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  }, p);
}

/* ---------- navegación ---------- */
function go(v) {
  view = v;
  document.querySelectorAll('.view').forEach((s) => (s.hidden = s.id !== 'v-' + v));
  document.querySelectorAll('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
  render();
  if (v === 'buscar') initMaps();
}
$('#nav').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) go(b.dataset.view); });

function render() {
  if (view === 'panel') renderPanel();
  else if (view === 'clientes') renderClientes();
  else if (view === 'ajustes') renderAjustes();
  else if (view === 'buscar') refreshSearchSaved();
}

/* ---------- panel ---------- */
function renderPanel() {
  const cs = data.clients;
  const n = (s) => cs.filter((c) => c.status === s).length;
  const active = cs.filter((c) => !['ganado', 'perdido'].includes(c.status)).length;
  const won = cs.filter((c) => c.status === 'ganado');
  const revenue = won.reduce((a, c) => a + (+c.price || 0), 0);
  const pipeline = cs.filter((c) => c.status === 'propuesta').reduce((a, c) => a + (+c.price || 0), 0);
  const closed = n('ganado') + n('perdido');
  const conv = closed ? Math.round((n('ganado') / closed) * 100) + '%' : '—';
  const max = Math.max(1, ...STATUSES.map(([s]) => n(s)));
  const t = today(), in7 = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  const rems = cs.filter((c) => c.nextDate && !['ganado', 'perdido'].includes(c.status) && c.nextDate <= in7)
    .sort((a, b) => a.nextDate.localeCompare(b.nextDate));
  const activity = cs.flatMap((c) => c.contacts.map((h) => ({ c, h }))).sort((a, b) => b.h.date.localeCompare(a.h.date)).slice(0, 6);

  $('#v-panel').innerHTML = `
  <header class="head"><div><h1>Panel</h1><p class="sub">Resumen de tu embudo de ventas.</p></div>
    <button class="btn primary" data-act="new">+ Nuevo cliente</button></header>
  <div class="kpis">
    <div class="card kpi"><small>Clientes totales</small><b>${cs.length}</b></div>
    <div class="card kpi"><small>En el embudo</small><b>${active}</b></div>
    <div class="card kpi"><small>Ganados · conv. ${conv}</small><b>${won.length}</b></div>
    <div class="card kpi"><small>Ingresos</small><b>${money(revenue)}</b></div>
    <div class="card kpi"><small>En propuesta (potencial)</small><b>${money(pipeline)}</b></div>
  </div>
  <div class="grid2">
    <div class="card"><h2>Embudo</h2>${STATUSES.map(([s, l]) => `
      <div class="bar"><span>${l}</span><div><i style="width:${(n(s) / max) * 100}%;background:var(--s-${s})"></i></div><b>${n(s)}</b></div>`).join('')}</div>
    <div class="card"><h2>Próximas acciones</h2>${rems.length ? rems.map((c) => `
      <div class="rem" data-open="${c.id}"><span class="d ${c.nextDate < t ? 'late' : ''}">${c.nextDate < t ? 'Vencida · ' : c.nextDate === t ? 'Hoy' : ''}${c.nextDate === t ? '' : fdate(c.nextDate)}</span>
      <div class="t"><b>${esc(c.name)}</b><span>${esc(c.nextText || 'Sin descripción')}</span></div>${badge(c.status)}</div>`).join('')
      : '<p class="empty">Nada pendiente en los próximos 7 días 🎉</p>'}</div>
  </div>
  <div class="card" style="margin-top:16px"><h2>Actividad reciente</h2>${activity.length ? activity.map(({ c, h }) => `
    <div class="rem" data-open="${c.id}"><span class="d">${fdate(h.date)}</span><div class="t"><b>${esc(c.name)} · ${esc(h.type)}</b><span>${esc(h.text)}</span></div></div>`).join('')
    : '<p class="empty">Aún no has registrado contactos.</p>'}</div>`;
}

/* ---------- clientes: lista / tablero ---------- */
const isOpen = (c) => !['ganado', 'perdido'].includes(c.status);
const QUICK = {
  vencida: (c) => isOpen(c) && c.nextDate && c.nextDate < today(),
  sinaccion: (c) => isOpen(c) && !c.nextDate,
  sinweb: (c) => webKind(c) !== 'own',
};
const SORTS = { // cada función devuelve un valor comparable; null/'' van siempre al final
  name: (c) => c.name.toLowerCase(), status: (c) => STATUSES.findIndex(([s]) => s === c.status),
  next: (c) => c.nextDate || null, price: (c) => (c.price == null ? null : +c.price),
};
function filtered() {
  const q = filt.q.trim().toLowerCase();
  const list = data.clients.filter((c) => (!filt.status || c.status === filt.status) && (!filt.x || QUICK[filt.x](c)) &&
    (!q || [c.name, c.address, c.type, c.phone, c.soldSite].join(' ').toLowerCase().includes(q)));
  if (!filt.sort) return list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const { k, dir } = filt.sort, f = SORTS[k], m = dir === 'asc' ? 1 : -1;
  return list.sort((a, b) => {
    const x = f(a), y = f(b);
    if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
    return (typeof x === 'string' ? x.localeCompare(y, 'es') : x - y) * m;
  });
}

/* ---------- exportar a CSV (separador «;» y BOM: se abre bien en Excel en español) ---------- */
function toCSV(rows) {
  const cell = (v) => {
    let t = String(v ?? '');
    if (/^[=@\t\r]/.test(t) || /^[+-][^\d\s()]/.test(t)) t = "'" + t; // evita fórmulas en Excel
    return /[";\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  };
  return '\ufeff' + rows.map((r) => r.map(cell).join(';')).join('\r\n');
}
function exportCSV() {
  const list = filtered();
  const head = ['Nombre', 'Tipo', 'Estado', 'Teléfono', 'Web', 'Dirección', 'Valoración', 'Reseñas', 'Próxima acción (fecha)', 'Qué hacer', 'Web vendida / propuesta', 'Precio', 'Notas', 'Último contacto', 'Creado'];
  const rows = list.map((c) => [c.name, c.type, SLABEL[c.status], c.phone, c.website, c.address, c.rating, c.ratingCount, c.nextDate, c.nextText, c.soldSite, c.price,
    c.notes, c.contacts.map((h) => h.date).sort().pop() || '', (c.createdAt || '').slice(0, 10)]);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([toCSV([head, ...rows])], { type: 'text/csv;charset=utf-8' }));
  a.download = `clientes-${today()}.csv`; a.click(); URL.revokeObjectURL(a.href);
  toast(`${list.length} cliente${list.length === 1 ? '' : 's'} exportado${list.length === 1 ? '' : 's'}`);
}
function renderClientes() {
  const el = $('#v-clientes');
  if (!el.dataset.ready) {
    el.dataset.ready = 1;
    el.innerHTML = `<header class="head"><div><h1>Clientes</h1><p class="sub" id="c-count"></p></div>
      <button class="btn primary" data-act="new">+ Nuevo cliente</button></header>
      <div class="tools"><input id="f-q" type="search" placeholder="Buscar por nombre, zona, teléfono…" aria-label="Buscar clientes">
      <select id="f-s" aria-label="Filtrar por estado"><option value="">Todos los estados</option>${STATUSES.map(([s, l]) => `<option value="${s}">${l}</option>`).join('')}</select>
      <select id="f-x" aria-label="Filtro rápido"><option value="">Cualquier situación</option><option value="vencida">Acción vencida</option><option value="sinaccion">Sin próxima acción</option><option value="sinweb">Sin web propia</option></select>
      <div class="seg"><button data-mode="lista">Lista</button><button data-mode="tablero">Tablero</button></div>
      <button class="btn" id="csv" title="Descarga en CSV los clientes que estás viendo">Exportar CSV</button></div>
      <div id="c-body"></div>`;
    $('#f-q').oninput = (e) => { filt.q = e.target.value; renderClientesBody(); };
    $('#f-s').onchange = (e) => { filt.status = e.target.value; renderClientesBody(); };
    $('#f-x').onchange = (e) => { filt.x = e.target.value; renderClientesBody(); };
    $('#csv').onclick = exportCSV;
    $('#c-body').addEventListener('click', (e) => {
      const th = e.target.closest('[data-sort]'); if (!th) return;
      const k = th.dataset.sort, cur = filt.sort;
      filt.sort = cur && cur.k === k ? (cur.dir === 'asc' ? { k, dir: 'desc' } : null) : { k, dir: k === 'price' ? 'desc' : 'asc' };
      renderClientesBody();
    });
    el.querySelector('.seg').onclick = (e) => { const b = e.target.closest('button'); if (b) { filt.mode = b.dataset.mode; renderClientesBody(); } };
  }
  renderClientesBody();
}
function renderClientesBody() {
  const list = filtered(), t = today();
  $('#c-count').textContent = `${list.length} de ${data.clients.length} clientes`;
  document.querySelectorAll('#v-clientes .seg button').forEach((b) => b.classList.toggle('on', b.dataset.mode === filt.mode));
  const body = $('#c-body');
  if (!data.clients.length) { body.innerHTML = '<div class="card empty">Aún no tienes clientes. Usa <b>Buscar</b> para encontrar negocios o añade uno manualmente.</div>'; return; }
  const th = (k, label, cls = '') => {
    const on = filt.sort && filt.sort.k === k;
    return `<th class="${cls}" aria-sort="${on ? (filt.sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}"><button class="thb" data-sort="${k}">${label}${on ? (filt.sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</button></th>`;
  };
  if (filt.mode === 'lista') {
    body.innerHTML = `<div class="card tbl"><table><thead><tr>${th('name', 'Negocio')}${th('status', 'Estado')}<th class="hide-m">Teléfono</th>${th('next', 'Próxima acción', 'hide-m')}${th('price', 'Precio', 'hide-m')}</tr></thead><tbody>
      ${list.map((c) => `<tr class="row" data-open="${c.id}"><td class="nm"><b>${esc(c.name)}</b><span>${esc(c.type || c.address)}</span></td><td>${badge(c.status)}</td>
      <td class="hide-m">${esc(c.phone) || '—'}</td><td class="hide-m" ${c.nextDate && c.nextDate < t ? 'style="color:#dc2626"' : ''}>${c.nextDate ? fdate(c.nextDate) + ' · ' + esc(c.nextText) : '—'}</td><td class="hide-m">${money(c.price)}</td></tr>`).join('')}
      </tbody></table>${list.length ? '' : '<p class="empty">Sin resultados.</p>'}</div>`;
  } else {
    body.innerHTML = `<div class="board">${STATUSES.map(([s, l]) => {
      const col = list.filter((c) => c.status === s);
      return `<div class="col" data-col="${s}"><h3><span style="color:var(--s-${s})">● ${l}</span><span>${col.length}</span></h3>${col.map((c) => `
        <div class="tile" draggable="true" data-open="${c.id}" data-id="${c.id}"><b>${esc(c.name)}</b><span>${esc(c.type || c.address)}</span>
        ${c.price ? `<span>${money(c.price)}</span>` : ''}${c.nextDate ? `<div class="nx ${c.nextDate < t ? 'late' : ''}">⏰ ${fdate(c.nextDate)} ${esc(c.nextText)}</div>` : ''}</div>`).join('')}</div>`;
    }).join('')}</div>`;
    body.querySelectorAll('.tile').forEach((el) => el.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', el.dataset.id); }));
    body.querySelectorAll('.col').forEach((col) => {
      col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('over'); });
      col.addEventListener('dragleave', () => col.classList.remove('over'));
      col.addEventListener('drop', (e) => {
        e.preventDefault(); col.classList.remove('over');
        const c = byId(e.dataTransfer.getData('text/plain'));
        if (c && c.status !== col.dataset.col) { setStatus(c, col.dataset.col); renderClientesBody(); }
      });
    });
  }
}
function setStatus(c, s) {
  c.status = s;
  c.contacts.unshift({ id: uid(), date: today(), type: 'Estado', text: `Cambió a «${SLABEL[s]}»` });
  touch(c);
}

/* ---------- ficha (drawer) ---------- */
function openClient(id) {
  const c = byId(id); if (!c) return;
  openId = id;
  const d = $('#drawer');
  const field = (k, label, type = 'text', cls = '') => `<div class="${cls}"><label for="d-${k}">${label}</label><input id="d-${k}" data-k="${k}" type="${type}" value="${esc(c[k] ?? '')}"></div>`;
  d.innerHTML = `
  <div class="top"><div style="flex:1"><input data-k="name" value="${esc(c.name)}" aria-label="Nombre del negocio" placeholder="Nombre del negocio">
    <div class="sub" style="margin-left:0">${c.rating ? `★ ${c.rating} (${c.ratingCount || 0} reseñas) · ` : ''}${esc(c.type)}</div></div>
    <button class="btn sm" data-act="close" aria-label="Cerrar">✕</button></div>
  <div class="pipe" id="d-pipe">${STATUSES.map(([s, l]) => `<button data-s="${s}" class="${c.status === s ? 'on' : ''}" style="${c.status === s ? `background:var(--s-${s})` : ''}">${l}</button>`).join('')}</div>
  <div class="card sec"><h2>Contacto</h2><div class="f">
    ${field('phone', 'Teléfono', 'tel')}${field('website', 'Web actual', 'url')}${field('address', 'Dirección', 'text', 'full')}${field('type', 'Tipo de negocio')}
    <div style="align-self:end">${c.lat != null ? `<a href="https://www.google.com/maps/search/?api=1&query=${c.lat},${c.lng}${c.placeId ? '&query_place_id=' + encodeURIComponent(c.placeId) : ''}" target="_blank" rel="noopener">Ver en Google Maps ↗</a>` : ''} ${safeUrl(c.website) ? `<a href="${esc(c.website)}" target="_blank" rel="noopener" style="margin-left:10px">Abrir web ↗</a>` : ''}</div></div></div>
  <div class="card sec"><h2>Próxima acción</h2><div class="f">${field('nextDate', 'Fecha', 'date')}${field('nextText', 'Qué hacer (ej. llamar para agendar demo)')}</div></div>
  <div class="card sec"><h2>Venta</h2><div class="f">${field('soldSite', 'Web vendida / propuesta')}${field('price', 'Precio', 'number')}</div></div>
  <div class="card sec"><h2>Notas</h2><textarea data-k="notes" aria-label="Notas">${esc(c.notes)}</textarea></div>
  <div class="card sec"><h2>Historial de contactos</h2>
    <div class="addc"><select id="h-type">${CONTACT_TYPES.map((t) => `<option>${t}</option>`).join('')}</select><input type="date" id="h-date" value="${today()}"><input id="h-text" placeholder="Qué se habló…"><button class="btn primary sm" data-act="addc">Añadir</button></div>
    <div class="hist">${c.contacts.length ? c.contacts.map((h) => `<div class="hi"><small>${fdate(h.date)} · ${esc(h.type)}</small><span style="flex:1">${esc(h.text)}</span><button class="btn sm" data-del-h="${h.id}" aria-label="Borrar entrada">✕</button></div>`).join('') : '<p class="empty">Sin contactos registrados.</p>'}</div></div>
  <p style="margin-top:18px"><button class="btn danger" data-act="del">Eliminar cliente</button></p>`;
  d.hidden = false; d.setAttribute('aria-hidden', 'false'); $('#scrim').hidden = false;
  d.scrollTop = 0;
}
function closeDrawer() {
  $('#drawer').hidden = true; $('#scrim').hidden = true; openId = null; draft = null; render();
}
$('#scrim').onclick = closeDrawer;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openId) closeDrawer(); });

$('#drawer').addEventListener('change', (e) => {
  const c = byId(openId), k = e.target.dataset.k; if (!c || !k) return;
  let v = e.target.value;
  if (k === 'price') v = v === '' ? null : Math.max(0, +v);
  c[k] = v; touch(c);
});
$('#drawer').addEventListener('click', (e) => {
  const c = byId(openId); if (!c) return;
  const s = e.target.closest('[data-s]');
  if (s && s.dataset.s !== c.status) { setStatus(c, s.dataset.s); openClient(c.id); return; }
  const dh = e.target.closest('[data-del-h]');
  if (dh) { c.contacts = c.contacts.filter((h) => h.id !== dh.dataset.delH); touch(c); openClient(c.id); return; }
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'close') closeDrawer();
  if (act === 'addc') {
    const text = $('#h-text').value.trim(); if (!text) { $('#h-text').focus(); return; }
    c.contacts.unshift({ id: uid(), date: $('#h-date').value || today(), type: $('#h-type').value, text });
    c.contacts.sort((a, b) => b.date.localeCompare(a.date)); touch(c);
    if (c.status === 'prospecto') { c.status = 'contactado'; toast('Estado cambiado a «Contactado»'); touch(c); }
    openClient(c.id);
  }
  if (act === 'del' && confirm(`¿Eliminar a «${c.name}» y todo su historial? No se puede deshacer.`)) {
    data.clients = data.clients.filter((x) => x.id !== c.id); save(); closeDrawer();
  }
});

/* acciones globales (nuevo cliente, abrir ficha) */
document.addEventListener('click', (e) => {
  if (e.target.closest('#drawer')) return;
  const o = e.target.closest('[data-open]'); if (o) { openClient(o.dataset.open); return; }
  if (e.target.closest('[data-act="new"]')) {
    draft = newClient(); openClient(draft.id);
    $('#drawer [data-k="name"]').focus();
  }
});

/* ---------- ajustes ---------- */
function renderAjustes() {
  $('#v-ajustes').innerHTML = `<header class="head"><div><h1>Ajustes</h1><p class="sub">Copia de seguridad y estado de la configuración.</p></div></header>
  <div class="card"><h2>Datos</h2><p class="sub">${rev !== null ? 'Se guardan en Netlify Blobs.' : 'Se guardan en <code>crm/data/crm.json</code> (ignorado por git).'} ${data.clients.length} clientes.</p>
    <p><button class="btn" id="exp">Exportar JSON</button> <label class="btn" style="display:inline-block;margin:0;cursor:pointer">Importar JSON<input id="imp" type="file" accept="application/json" hidden></label></p></div>
  <div class="card" style="margin-top:16px"><h2>Google Maps</h2><p class="sub">${CFG.googleMapsKey ? 'Clave de Google Maps cargada.' : 'Sin clave. En local: <code>config.local.js</code>. En Netlify: variable <code>GOOGLE_MAPS_KEY</code>.'}</p></div>
  ${getToken() ? '<div class="card" style="margin-top:16px"><h2>Sesión</h2><p><button class="btn" id="logout">Cerrar sesión</button></p></div>' : ''}`;
  if ($('#logout')) $('#logout').onclick = () => { setToken(''); location.reload(); };
  $('#exp').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = `crm-${today()}.json`; a.click(); URL.revokeObjectURL(a.href);
  };
  $('#imp').onchange = async (e) => {
    try {
      const j = JSON.parse(await e.target.files[0].text());
      if (!Array.isArray(j.clients)) throw 0;
      if (!confirm(`Esto reemplazará tus ${data.clients.length} clientes por ${j.clients.length} del archivo. ¿Continuar?`)) return;
      data = { clients: j.clients.map((c) => newClient(c)) }; save(); renderAjustes(); toast('Datos importados');
    } catch { toast('Archivo no válido'); }
  };
}

/* ---------- buscador Google Maps (Places API nueva) ---------- */
// found = todo lo encontrado (se acumula al buscar «en esta zona»); results = lo que se ve tras filtrar y ordenar.
let map = null, mapsReady = null, found = [], results = [], markers = [], hlIdx = -1, searches = 0;
const sel = new Set(); // placeId elegidos para guardar en bloque
const SOCIAL = /(^|\.)(facebook\.com|fb\.com|fb\.me|instagram\.com|linktr\.ee|linktree\.com|tiktok\.com|twitter\.com|x\.com|wa\.me|whatsapp\.com|youtube\.com|youtu\.be|linkedin\.com|business\.site|g\.page|goo\.gl|google\.com)$/i;
// 'none' = sin web, 'social' = solo redes/ficha de Google, 'own' = web propia
const webKind = (r) => { const u = safeUrl(r.website); if (!u) return 'none'; try { return SOCIAL.test(new URL(u).hostname) ? 'social' : 'own'; } catch { return 'own'; } };
const SEARCH_FIELDS = ['id', 'displayName', 'formattedAddress', 'location', 'nationalPhoneNumber', 'websiteURI', 'rating', 'userRatingCount', 'primaryTypeDisplayName'];

function initMaps() {
  const setup = $('#map-setup');
  const lock = (off) => { $('#q-go').disabled = off; $('#q-area').disabled = off; };
  if (!CFG.googleMapsKey || CFG.googleMapsKey.startsWith('PEGA_')) {
    setup.hidden = false;
    setup.innerHTML = '<b>Falta la clave de Google Maps.</b> Pon tu clave (APIs: Maps JavaScript y Places API (New)) en <code>crm/config.local.js</code> (local) o en la variable <code>GOOGLE_MAPS_KEY</code> (Netlify). Mientras tanto puedes añadir clientes manualmente.';
    lock(true); return;
  }
  setup.hidden = true; lock(false);
  if (!mapsReady) {
    mapsReady = new Promise((res, rej) => {
      window.__gmReady = res;
      window.gm_authFailure = () => { setup.hidden = false; setup.innerHTML = '<b>Google rechazó la clave.</b> Revisa que esté activa, que tenga habilitadas las APIs y que permita este dominio (<code>localhost</code> o el de tu sitio en Netlify).'; };
      const s = document.createElement('script');
      s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(CFG.googleMapsKey)}&v=weekly&loading=async&language=${CFG.language}${CFG.region ? '&region=' + CFG.region : ''}&callback=__gmReady`;
      s.async = true; s.onerror = () => rej(new Error('No se pudo cargar Google Maps'));
      document.head.appendChild(s);
    }).then(async () => {
      const { Map } = await google.maps.importLibrary('maps');
      await google.maps.importLibrary('places'); await google.maps.importLibrary('marker');
      map = new Map($('#map'), { center: CFG.defaultCenter, zoom: CFG.defaultZoom, mapId: CFG.mapId, mapTypeControl: false, streetViewControl: false });
    }).catch((e) => { mapsReady = null; toast(e.message); });
  }
}

const toResult = (p, type) => ({
  placeId: p.id, name: p.displayName || '', address: p.formattedAddress || '', phone: p.nationalPhoneNumber || '',
  website: p.websiteURI || '', rating: p.rating ?? null, ratingCount: p.userRatingCount ?? null,
  type: p.primaryTypeDisplayName || type, lat: p.location?.lat(), lng: p.location?.lng(),
});

// kind 'zona': «tipo en zona» (reemplaza resultados). kind 'area': solo el tipo, dentro del mapa visible (suma a lo ya encontrado).
async function runSearch(kind) {
  await mapsReady; if (!map) return;
  const type = $('#q-type').value.trim(), zone = $('#q-zone').value.trim();
  if (!type) { $('#q-type').focus(); return; }
  const area = kind === 'area';
  const btn = area ? $('#q-area') : $('#q-go'), label = btn.textContent;
  $('#q-go').disabled = $('#q-area').disabled = true; btn.textContent = 'Buscando…';
  try {
    const { Place } = google.maps.places;
    const req = { textQuery: area ? type : `${type} en ${zone}`, language: CFG.language, region: CFG.region || undefined, maxResultCount: 20, fields: SEARCH_FIELDS };
    if (area) { const bounds = map.getBounds(); if (bounds) req.locationRestriction = bounds; }
    const { places } = await Place.searchByText(req);
    searches++;
    const fresh = places.map((p) => toResult(p, type));
    if (area) {
      const have = new Set(found.map((r) => r.placeId));
      const added = fresh.filter((r) => !have.has(r.placeId));
      found = found.concat(added);
      toast(`${added.length} nuevos${fresh.length - added.length ? ` (${fresh.length - added.length} ya estaban)` : ''}`);
    } else { found = fresh; sel.clear(); }
    applyView(!area);
  } catch (err) {
    $('#results').innerHTML = `<p class="empty">Error de búsqueda: ${esc(err.message || err)}.<br>Comprueba que «Places API (New)» está habilitada para tu clave.</p>`;
  } finally { $('#q-go').disabled = $('#q-area').disabled = false; btn.textContent = label; }
}
$('#search-form').addEventListener('submit', (e) => { e.preventDefault(); runSearch('zona'); });
$('#q-area').addEventListener('click', () => runSearch('area'));

// Filtra por web y ordena lo encontrado; luego repinta lista y mapa.
function applyView(fit) {
  const w = $('#f-web').value, so = $('#f-sort').value;
  let v = found.filter((r) => (w === 'sin' ? webKind(r) !== 'own' : w === 'con' ? webKind(r) === 'own' : true));
  if (so === 'rating') v = [...v].sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || (b.ratingCount ?? 0) - (a.ratingCount ?? 0));
  if (so === 'reviews') v = [...v].sort((a, b) => (b.ratingCount ?? 0) - (a.ratingCount ?? 0));
  results = v; hlIdx = -1;
  drawResults(fit);
}
$('#f-web').onchange = $('#f-sort').onchange = () => applyView(true);

const isSaved = (r) => data.clients.some((c) => c.placeId && c.placeId === r.placeId);
const pickable = () => results.filter((r) => !isSaved(r));
function updateBar() {
  $('#res-bar').hidden = !found.length;
  const picked = pickable().filter((r) => sel.has(r.placeId)).length;
  $('#res-count').textContent = `${results.length} de ${found.length} · ${searches} búsqueda${searches === 1 ? '' : 's'} esta sesión`;
  $('#save-sel').textContent = `Guardar elegidos (${picked})`; $('#save-sel').disabled = !picked;
  $('#sel-all').textContent = picked && picked === pickable().length ? 'Quitar selección' : 'Elegir todos';
  $('#sel-all').disabled = !pickable().length;
}
function drawResults(fit) {
  markers.forEach((m) => m && (m.map = null)); markers = [];
  const box = $('#results');
  if (!results.length) {
    box.innerHTML = `<p class="empty">${found.length ? 'Ningún resultado con estos filtros.' : 'Sin resultados. Prueba con otro tipo o zona.'}</p>`;
    updateBar(); return;
  }
  const bounds = new google.maps.LatLngBounds();
  box.innerHTML = results.map((r, i) => {
    const wk = webKind(r);
    return `
    <div class="res" data-i="${i}"><b>${esc(r.name)}</b><p>${esc(r.address)}</p>
      <p>${r.rating ? `★ ${r.rating} (${r.ratingCount || 0})` : 'Sin valoración'}${r.phone ? ' · ' + esc(r.phone) : ''}</p>
      <div class="acts">${isSaved(r) ? '<span class="badge" style="background:var(--s-ganado)">Guardado</span>'
        : `<label class="chk"><input type="checkbox" data-sel="${i}" ${sel.has(r.placeId) ? 'checked' : ''}> Elegir</label><button class="btn primary sm" data-save="${i}">Guardar como prospecto</button>`}
      ${wk === 'none' ? '<span class="badge" style="background:var(--s-perdido)">Sin web</span>'
        : `${wk === 'social' ? '<span class="badge" style="background:var(--s-propuesta)" title="Su «web» es una red social o una ficha de Google">Solo redes</span>' : ''}<a href="${esc(r.website)}" target="_blank" rel="noopener">Web ↗</a>`}</div></div>`;
  }).join('');
  results.forEach((r, i) => {
    if (r.lat == null) return;
    const pin = document.createElement('div'); pin.className = 'pin' + (isSaved(r) ? ' saved' : '');
    const m = new google.maps.marker.AdvancedMarkerElement({ map, position: { lat: r.lat, lng: r.lng }, content: pin, title: r.name });
    m.addListener('click', () => highlight(i, true)); markers[i] = m; bounds.extend({ lat: r.lat, lng: r.lng });
  });
  if (fit) map.fitBounds(bounds, 60);
  updateBar();
}
function highlight(i, scroll) {
  document.querySelectorAll('.res').forEach((el) => el.classList.toggle('hl', +el.dataset.i === i));
  markers.forEach((m, j) => m && m.content.classList.toggle('hl', j === i));
  if (scroll) document.querySelector(`.res[data-i="${i}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  hlIdx = i;
}
function refreshSearchSaved() { if (map && found.length) drawResults(false); }
function saveResults(list) {
  list.forEach((r) => { if (!isSaved(r)) data.clients.unshift(newClient({ ...r })); sel.delete(r.placeId); });
  save(); drawResults(false);
  toast(list.length === 1 ? `«${list[0].name}» guardado como prospecto` : `${list.length} negocios guardados como prospectos`);
}
$('#results').addEventListener('change', (e) => {
  const c = e.target.closest('[data-sel]'); if (!c) return;
  const r = results[+c.dataset.sel]; if (!r) return;
  c.checked ? sel.add(r.placeId) : sel.delete(r.placeId); updateBar();
});
$('#results').addEventListener('click', (e) => {
  const sv = e.target.closest('[data-save]');
  if (sv) { const r = results[+sv.dataset.save]; if (!isSaved(r)) saveResults([r]); return; }
  if (e.target.closest('.chk')) return;
  const el = e.target.closest('.res');
  if (el && !e.target.closest('a')) { const i = +el.dataset.i; highlight(i); const r = results[i]; if (r.lat != null) { map.panTo({ lat: r.lat, lng: r.lng }); } }
});
$('#sel-all').onclick = () => {
  const list = pickable(), all = list.length && list.every((r) => sel.has(r.placeId));
  list.forEach((r) => (all ? sel.delete(r.placeId) : sel.add(r.placeId)));
  drawResults(false);
};
$('#save-sel').onclick = () => saveResults(pickable().filter((r) => sel.has(r.placeId)));

/* ---------- arranque ---------- */
(async function init() {
  try { await loadData(); } catch { toast('No se pudo leer los datos. Revisa la conexión o el servidor.'); }
  go('panel');
})();
