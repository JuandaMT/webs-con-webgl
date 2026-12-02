'use strict';
/* CRM de clientes — vanilla JS, sin build. Datos vía /api/data (archivo JSON local). */
const CFG = Object.assign({
  googleMapsKey: '', region: '', language: 'es', currency: 'EUR', phonePrefix: '34',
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
const money = (n, zero) => (n || zero) ? new Intl.NumberFormat('es', { style: 'currency', currency: CFG.currency, maximumFractionDigits: 0 }).format(n || 0) : '—';
const fdate = (d) => d ? new Date(d + 'T12:00:00').toLocaleDateString('es', { day: 'numeric', month: 'short' }) : '';
const badge = (s) => `<span class="badge" style="background:var(--s-${s})">${SLABEL[s]}</span>`;
const safeUrl = (u) => /^https?:\/\//i.test(u || '') ? u : '';

let data = { clients: [] };
let view = 'panel';
let openId = null;
let draft = null; // cliente nuevo aún sin datos: no se guarda hasta que se edita algo
const filt = { q: '', status: '', mode: 'lista', x: '', sort: null, owner: '' };

/* ---------- sesión y persistencia ---------- */
// Dos modos, detectados por la respuesta de /api/data:
//  · LOCAL (node server.js): sin usuarios; se guarda el documento entero.
//  · NUBE (Netlify): usuarios con roles (RBAC). Se sincroniza cliente a cliente y es el SERVIDOR quien comprueba
//    los permisos y las versiones; lo que aquí se oculta o desactiva es solo comodidad, no seguridad.
const TOKEN_KEY = 'crm_token';
const getToken = () => { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; } };
const setToken = (t) => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch {} };
const api = (path, opts = {}) => {
  const t = getToken();
  return fetch(path, { ...opts, headers: { ...(opts.headers || {}), ...(t ? { Authorization: 'Bearer ' + t } : {}) } });
};
const post = (path, body, method = 'POST') => api(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

let cloud = false, ME = null, PERMS = new Set(), TEAM = [];
const can = (p) => !cloud || PERMS.has(p);                                   // en local eres el único usuario: todo permitido
const canEditC = (c) => !cloud || can('clients.edit_all') || (can('clients.edit_own') && c.owner === ME.id);
const canDeleteC = (c) => !cloud || can('clients.delete_all') || (can('clients.delete_own') && c.owner === ME.id);
const ownerName = (id) => (id ? (TEAM.find((t) => t.id === id) || {}).name || 'Persona eliminada' : 'Sin asignar');
const defaultOwner = () => (cloud ? ME.id : '');

let saveTimer = null, saveFail = false, saving = false, dirty = false, loaded = false;
let base = new Map(), baseTpl = '[]'; // nube: lo último confirmado por el servidor (un JSON por cliente)
const snap = (c) => JSON.stringify(c);
function setBase() { base = new Map(data.clients.map((c) => [c.id, snap(c)])); baseTpl = JSON.stringify(tpls()); }
function save() { clearTimeout(saveTimer); saveTimer = setTimeout(() => { saveTimer = null; flush(); }, 250); }
async function flush() {
  if (!loaded) return;                          // nunca escribir si la carga inicial falló
  if (saving) { dirty = true; return; }
  saving = true;
  try {
    if (cloud) await flushCloud();
    else {
      const r = await post('/api/data', data, 'PUT');
      if (r.status === 401) { showLogin(); return; }
      if (!r.ok) throw new Error(r.status);
    }
    saveFail = false;
  } catch (e) { saveFail = true; toast('⚠ No se pudo guardar. Revisa la conexión o el servidor.'); if (cloud) setTimeout(save, 8000); }
  finally { saving = false; if (dirty) { dirty = false; save(); } }
}
// Qué ha cambiado desde lo confirmado por el servidor: altas/ediciones, bajas y plantillas.
function diffOps() {
  const upserts = [], deletes = [], snaps = {}, seen = new Set();
  for (const c of data.clients) { seen.add(c.id); const s = snap(c); if (base.get(c.id) !== s) { upserts.push(c); snaps[c.id] = s; } }
  for (const [id, s] of base) if (!seen.has(id)) deletes.push({ id, _v: JSON.parse(s)._v || 0 });
  const tplNow = JSON.stringify(tpls()), tpl = tplNow !== baseTpl;
  if (!upserts.length && !deletes.length && !tpl) return null;
  return { body: { upserts, deletes, ...(tpl ? { templates: tpls() } : {}) }, snaps, tplNow };
}
async function flushCloud() {
  const ops = diffOps(); if (!ops) return;
  const r = await post('/api/sync', ops.body);
  if (r.status === 401) { showLogin(); return; }       // al volver a entrar se reintenta
  if (r.status === 403) { const j = await r.json().catch(() => ({})); if (j.code === 'must_change') showPwChange(); else toast(j.error || 'No tienes permiso.'); return; }
  if (!r.ok) throw new Error(r.status);
  applyResults(await r.json(), ops);
}
// Respuesta del servidor, operación a operación: lo aceptado se da por guardado; lo rechazado se restaura.
function applyResults(res, ops) {
  const msgs = [], replaced = new Set();
  const put = (cur) => { // el servidor manda su versión: sustituye la local
    const nc = newClient(cur), i = data.clients.findIndex((x) => x.id === cur.id);
    if (i >= 0) data.clients[i] = nc; else data.clients.push(nc);
    base.set(nc.id, snap(nc)); replaced.add(nc.id);
  };
  for (const u of res.upserts || []) {
    const live = data.clients.find((c) => c.id === u.id);
    if (u.ok) {
      const sent = JSON.parse(ops.snaps[u.id]); sent._v = u.v; base.set(u.id, JSON.stringify(sent)); if (live) live._v = u.v;
    } else if (u.current) {
      put(u.current); msgs.push(u.error === 'conflict' ? `«${u.current.name}» lo modificó otra persona: se cargó su versión.` : `No tienes permiso para modificar «${u.current.name}».`);
    } else if (u.error === 'forbidden') {
      data.clients = data.clients.filter((c) => c.id !== u.id); base.delete(u.id); replaced.add(u.id); msgs.push('No tienes permiso para esa operación: se deshizo.');
    } else if (live) { base.set(u.id, snap(live)); msgs.push(`No se pudo guardar «${live.name}».`); }
  }
  for (const d of res.deletes || []) {
    if (d.ok) base.delete(d.id);
    else if (d.current) { put(d.current); msgs.push(d.error === 'conflict' ? `«${d.current.name}» cambió mientras lo eliminabas: se restauró.` : `No tienes permiso para eliminar «${d.current.name}»: se restauró.`); }
    else base.delete(d.id);
  }
  if (res.templates === 'ok') baseTpl = ops.tplNow;
  else if (res.templates === 'forbidden') { data.templates = JSON.parse(baseTpl); msgs.push('No tienes permiso para editar las plantillas.'); }
  if (msgs.length) { toast('⚠ ' + msgs[0] + (msgs.length > 1 ? ` (+${msgs.length - 1} más)` : '')); render(); if (openId && replaced.has(openId)) openClient(openId); }
}
function applyServerData(j) {
  ME = j.me; PERMS = new Set(j.perms || []); TEAM = j.team || [];
  data = { clients: (j.clients || []).map((c) => newClient(c)), templates: Array.isArray(j.templates) ? j.templates : null };
  tpls(); setBase();
}
async function loadData() {
  const r = await api('/api/data');
  if (r.status === 401) { showLogin(); return false; }
  if (r.status === 403) { const j = await r.json().catch(() => ({})); if (j.code === 'must_change') { showPwChange(); return false; } throw new Error(j.error || r.status); }
  if (!r.ok) throw new Error(r.status);
  const j = await r.json();
  if (j.me) { cloud = true; applyServerData(j); } else { data = j; data.clients = (j.clients || []).map((c) => newClient(c)); }
  loaded = true; applyPerms(); return true;
}
// Otras personas también trabajan: cada 45 s (y al volver a la pestaña) se trae lo nuevo, si no hay nada pendiente ni abierto.
async function refreshCloud() {
  if (!cloud || !loaded || saving || saveTimer || openId || draft || document.hidden || diffOps()) return;
  try {
    const r = await api('/api/data'); if (r.status === 401) { showLogin(); return; } if (!r.ok) return;
    if (openId || draft || diffOps()) return; // por si el usuario empezó a editar mientras tanto
    applyServerData(await r.json()); applyPerms(); render();
  } catch { /* sin conexión: se reintenta en la próxima vuelta */ }
}
setInterval(refreshCloud, 45000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshCloud(); });

/* ---------- acceso con usuario y contraseña (solo cuando la API lo pide) ---------- */
const lastUser = () => { try { return localStorage.getItem('crm_user') || ''; } catch { return ''; } };
function showLogin() {
  $('#pwchange').hidden = true; $('#login').hidden = false;
  if (!$('#login-user').value) $('#login-user').value = lastUser();
  ($('#login-user').value ? $('#login-pw') : $('#login-user')).focus();
}
function showPwChange() { $('#login').hidden = true; $('#pwchange').hidden = false; $('#pc-cur').focus(); }
// Tras entrar (o tras cambiar la contraseña): cargar los datos, o reanudar el guardado si era una sesión caducada.
async function afterAuth(me) {
  if (loaded && ME && ME.id === me.id) { flush(); return; }
  if (loaded) { location.reload(); return; }       // otra persona entró en este navegador: empezar limpio
  if (await loadData()) { go(view); maybeAlert(); }
}
$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('#login-go'), err = $('#login-err'); btn.disabled = true; err.textContent = '';
  try {
    const username = $('#login-user').value.trim();
    const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: $('#login-pw').value }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { err.textContent = j.error || 'No se pudo entrar'; return; }
    try { localStorage.setItem('crm_user', username); } catch {}
    setToken(j.token); $('#login-pw').value = ''; $('#login').hidden = true;
    if (j.me && j.me.mustChange) { showPwChange(); return; }
    await afterAuth(j.me);
  } catch { err.textContent = 'Sin conexión con el servidor'; }
  finally { btn.disabled = false; }
});
$('#pc-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('#pc-err'), btn = $('#pc-go'); err.textContent = '';
  if ($('#pc-new').value !== $('#pc-rep').value) { err.textContent = 'Las contraseñas nuevas no coinciden.'; return; }
  btn.disabled = true;
  try {
    const r = await post('/api/account', { currentPassword: $('#pc-cur').value, newPassword: $('#pc-new').value });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { err.textContent = j.error || 'No se pudo cambiar la contraseña'; return; }
    setToken(j.token); ['#pc-cur', '#pc-new', '#pc-rep'].forEach((s) => ($(s).value = '')); $('#pwchange').hidden = true;
    toast('Contraseña cambiada'); await afterAuth(j.me);
  } catch { err.textContent = 'Sin conexión con el servidor'; }
  finally { btn.disabled = false; }
});
// Muestra u oculta lo que tu rol no puede usar (la seguridad real la aplica el servidor).
function applyPerms() {
  document.body.classList.toggle('no-create', !can('clients.create'));
  const bs = document.querySelector('#nav [data-view="buscar"]'); if (bs) bs.hidden = !can('search.use');
  const who = $('#who'); if (who) { who.hidden = !cloud; if (cloud) who.innerHTML = `<b>${esc(ME.name)}</b><span>${esc(ME.roleLabel || ME.role)}</span>`; }
  if (view === 'buscar' && !can('search.use')) go('panel');
}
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

/* ---------- plantillas de mensaje y contacto rápido ---------- */
const ask = (msg) => (window.__ask ? window.__ask(msg) : Promise.resolve(confirm(msg))); // ¿seguro?
function openLink(url) { location.href = url; } // tel: / mailto:
const DEFAULT_TEMPLATES = [
  { id: 't-sinweb', name: 'Primer contacto · sin web', subject: 'Una página web para {nombre}',
    text: '{saludo}, soy {tu_nombre}. He visto {nombre} en Google Maps y he notado que no tenéis una página web propia. Hoy muchos clientes buscan en internet antes de decidir a dónde ir, y una web sencilla ayuda a que os encuentren y os llamen.\n\nMe dedico a crear webs para negocios locales. ¿Os enseño un ejemplo hecho para vosotros, sin compromiso?' },
  { id: 't-mejorable', name: 'Primer contacto · web mejorable', subject: 'Una mejora para la web de {nombre}',
    text: '{saludo}, soy {tu_nombre}. He visto la web de {nombre} ({web_actual}) y creo que se puede mejorar para que se vea mejor en el móvil y atraiga a más clientes.\n\nMe dedico a crear webs para negocios locales. ¿Os preparo una propuesta, sin compromiso?' },
  { id: 't-seguimiento', name: 'Seguimiento', subject: 'Sobre la web de {nombre}',
    text: '{saludo}, soy {tu_nombre}. Te escribo para retomar lo que hablamos sobre la web de {nombre}. ¿Has podido pensarlo? Si quieres, lo vemos en una llamada de 10 minutos.' },
  { id: 't-propuesta', name: 'Propuesta', subject: 'Propuesta de web para {nombre}',
    text: '{saludo}, te paso la propuesta para {nombre}: {web_propuesta} por {precio}. Incluye el diseño, que se vea bien en el móvil y la puesta en marcha. Si te encaja, empezamos esta semana. ¿Lo hablamos?' },
];
const tpls = () => data.templates || (data.templates = DEFAULT_TEMPLATES.map((t) => ({ ...t })));
const me = () => (cloud ? { name: ME.name } : data.profile || (data.profile = { name: '' }));
// {variable} -> valor de la ficha; si falta, queda como [variable] para completarlo a mano antes de enviar.
function fillTemplate(text, c) {
  const h = new Date().getHours();
  const vars = { saludo: h < 13 ? 'Buenos días' : h < 21 ? 'Buenas tardes' : 'Buenas noches', nombre: c.name, tipo: (c.type || '').toLowerCase(),
    tu_nombre: me().name, web_actual: c.website, precio: c.price ? money(c.price) : '', web_propuesta: c.soldSite };
  return String(text || '').replace(/\{(\w+)\}/g, (m, k) => (k in vars ? (vars[k] || `[${k.replace(/_/g, ' ')}]`) : m));
}
// Número para wa.me: solo dígitos, con prefijo de país (+34…/0034… se respetan; si no, se añade CFG.phonePrefix).
function waNumber(phone) {
  const raw = String(phone || '').trim(), intl = /^(\+|00)/.test(raw);
  let d = raw.replace(/\D/g, '');
  d = intl ? d.replace(/^00/, '') : (CFG.phonePrefix || '') + d.replace(/^0+/, '');
  return d.length >= 8 && d.length <= 15 ? d : '';
}

/* ---------- avisos de acciones vencidas ---------- */
const dueCount = () => (typeof taskCounts === 'function' ? taskCounts() : { late: 0, now: 0, payLate: 0, renew: 0 });
const dueText = (k) => [
  k.late && (k.late === 1 ? '1 acción vencida' : `${k.late} acciones vencidas`), k.now && `${k.now} para hoy`,
  k.payLate && (k.payLate === 1 ? '1 cobro vencido' : `${k.payLate} cobros vencidos`), k.renew && (k.renew === 1 ? '1 renovación' : `${k.renew} renovaciones`),
].filter(Boolean).join(' · ');
function updateBadge() {
  const k = dueCount(), n = k.late + k.now + k.payLate + k.renew;
  document.querySelectorAll('.nb').forEach((b) => { b.hidden = !n; b.textContent = n; b.title = dueText(k); });
}
let alerted = false;
function maybeAlert() { // una vez al abrir; «Ver» o ✕ lo silencian el resto del día
  if (alerted) return; alerted = true;
  const k = dueCount(); if (!(k.late + k.now + k.payLate + k.renew)) return;
  let seen = ''; try { seen = localStorage.getItem('crm_alert_day') || ''; } catch {}
  if (seen === today()) return;
  $('#alert-text').textContent = '⏰ ' + dueText(k);
  $('#alert').hidden = false;
}
const closeAlert = () => { $('#alert').hidden = true; try { localStorage.setItem('crm_alert_day', today()); } catch {} };
$('#alert-go').onclick = () => { closeAlert(); go('hoy'); };
$('#alert-x').onclick = closeAlert;

function newClient(p = {}) {
  return Object.assign({
    id: uid(), name: '', type: '', address: '', phone: '', email: '', website: '', rating: null, ratingCount: null,
    placeId: '', lat: null, lng: null, status: 'prospecto', source: '', owner: '', noContact: false, project: null, care: null, closedAt: '', notes: '', contacts: [],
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
  else if (view === 'hoy') renderHoy();
  else if (view === 'clientes') renderClientes();
  else if (view === 'ajustes') renderAjustes();
  else if (view === 'buscar') refreshSearchSaved();
  updateBadge();
}

/* ---------- panel ---------- */
/* ---------- estadísticas de conversión: por tipo de negocio / por origen ---------- */
// Agrupa sin distinguir mayúsculas ni acentos («Joyería» = «joyeria»). Conversión = ganados ÷ (ganados + perdidos).
const FEW_CLOSED = 5; // con menos cierres que esto, la tasa es poco fiable
const GROUPS = {
  owner: { title: 'Conversión por responsable', col: 'Responsable', key: (c) => c.owner || '', name: (c) => (c.owner ? ownerName(c.owner) : ''), empty: 'Sin asignar', hint: 'Ver los clientes de esta persona' },
  type: { title: 'Conversión por tipo de negocio', col: 'Tipo', key: (c) => norm(c.type), name: (c) => (c.type || '').trim(), empty: 'Sin tipo', hint: 'Ver los clientes de este tipo' },
  source: { title: 'Conversión por origen', col: 'Origen', key: (c) => norm(c.source), name: (c) => (c.source || '').trim(), empty: 'Sin origen', hint: 'Ver los clientes de este origen' },
};
let statsBy = 'type';
let tsort = { k: 'n', dir: 'desc' };
const TSORT = { label: (e) => norm(e.label), n: (e) => e.n, reached: (e) => e.reached, won: (e) => e.won, lost: (e) => e.lost, rate: (e) => e.rate, revenue: (e) => e.revenue };
function groupStats(g) {
  const map = new Map();
  data.clients.forEach((c) => {
    const key = g.key(c), e = map.get(key) || { key, names: new Map(), n: 0, reached: 0, won: 0, lost: 0, revenue: 0 };
    const nm = g.name(c); if (nm) e.names.set(nm, (e.names.get(nm) || 0) + 1);
    e.n++; if (c.status !== 'prospecto') e.reached++;
    if (c.status === 'ganado') { e.won++; e.revenue += +c.price || 0; } else if (c.status === 'perdido') e.lost++;
    map.set(key, e);
  });
  return [...map.values()].map((e) => ({ ...e, label: e.key ? [...e.names.entries()].sort((a, b) => b[1] - a[1])[0][0] : g.empty,
    closed: e.won + e.lost, rate: e.won + e.lost ? e.won / (e.won + e.lost) : null }));
}
function statsCard() {
  if (!data.clients.length) return '';
  if (statsBy === 'owner' && !(cloud && can('clients.view_all'))) statsBy = 'type';
  const g = GROUPS[statsBy], rows = groupStats(g), f = TSORT[tsort.k], m = tsort.dir === 'asc' ? 1 : -1;
  rows.sort((a, b) => {
    const x = f(a), y = f(b);
    if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
    return (typeof x === 'string' ? x.localeCompare(y, 'es') : x - y) * m || b.n - a.n;
  });
  const tot = rows.reduce((a, e) => ({ n: a.n + e.n, reached: a.reached + e.reached, won: a.won + e.won, lost: a.lost + e.lost, revenue: a.revenue + e.revenue }), { n: 0, reached: 0, won: 0, lost: 0, revenue: 0 });
  const rate = (e) => { // «67% (2/3)» + barra; * si hay pocos cierres
    const closed = e.won + e.lost; if (!closed) return '<span class="sub">—</span>';
    const r = e.won / closed, few = closed < FEW_CLOSED;
    return `<span class="rate ${few ? 'few' : ''}" title="${e.won} ganados de ${closed} cerrados${few ? ' · pocos cierres, dato poco fiable' : ''}"><b>${Math.round(r * 100)}%</b> <small>(${e.won}/${closed})${few ? '*' : ''}</small><i style="width:${r * 100}%"></i></span>`;
  };
  const th = (k, label, cls = '') => {
    const on = tsort.k === k;
    return `<th class="${cls}" aria-sort="${on ? (tsort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}"><button class="thb" data-tsort="${k}">${label}${on ? (tsort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</button></th>`;
  };
  const note = statsBy === 'source'
    ? 'Origen = la búsqueda de la que salió el cliente (o «Manual»). Compara qué búsquedas rinden más.'
    : statsBy === 'owner' ? 'Responsable = la persona a cargo de cada cliente.' : 'Contactados = cualquiera que ya no sea prospecto.';
  return `<div class="card tbl" id="stats" style="margin-top:16px"><div class="cardhead"><h2>${g.title}</h2>
    <div class="seg"><button data-statsby="type" class="${statsBy === 'type' ? 'on' : ''}">Por tipo</button><button data-statsby="source" class="${statsBy === 'source' ? 'on' : ''}">Por origen</button>${cloud && can('clients.view_all') ? `<button data-statsby="owner" class="${statsBy === 'owner' ? 'on' : ''}">Por responsable</button>` : ''}</div></div>
    <table><thead><tr>${th('label', g.col)}${th('n', 'Clientes')}${th('reached', 'Contactados', 'hide-m')}${th('won', 'Ganados')}${th('lost', 'Perdidos', 'hide-m')}${th('rate', 'Conversión')}${th('revenue', 'Ingresos', 'hide-m')}</tr></thead><tbody>
    ${rows.map((e) => `<tr class="${e.key ? 'row' : ''}" ${e.key ? `data-q="${esc(e.label)}" title="${g.hint}"` : ''}><td><b>${esc(e.label)}</b></td><td>${e.n}</td><td class="hide-m">${e.reached}</td><td>${e.won}</td><td class="hide-m">${e.lost}</td><td>${rate(e)}</td><td class="hide-m">${money(e.revenue)}</td></tr>`).join('')}
    <tr class="tot"><td><b>Total</b></td><td>${tot.n}</td><td class="hide-m">${tot.reached}</td><td>${tot.won}</td><td class="hide-m">${tot.lost}</td><td>${rate(tot)}</td><td class="hide-m">${money(tot.revenue)}</td></tr></tbody></table>
    <p class="sub" style="padding:8px 12px 12px;font-size:13px">Conversión = ganados ÷ (ganados + perdidos). ${note} <b>*</b> Menos de ${FEW_CLOSED} cierres: tómalo con cautela. Pulsa una fila para ver sus clientes.</p></div>`;
}

/* ---------- evolución mensual de la conversión ---------- */
// Cada cierre (ganado/perdido) cuenta en el mes en que se cerró. Los cierres anteriores a guardar la fecha usan la del
// historial («Cambió a «Ganado»») o, en último caso, la última modificación (se avisa).
const MIN_CLOSED = 3; // por debajo, el dato del mes se pinta hueco: es poco fiable
let trendMode = 'grafico', trendRows = [];
function closeInfo(c) {
  if (c.closedAt) return { d: c.closedAt, exact: true };
  const h = c.contacts.filter((x) => x.type === 'Estado' && x.text.includes(`«${SLABEL[c.status]}»`)).map((x) => x.date).sort().pop();
  return h ? { d: h, exact: true } : { d: (c.updatedAt || c.createdAt || today()).slice(0, 10), exact: false };
}
const monthName = (k, long) => { const [y, m] = k.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('es', long ? { month: 'long', year: 'numeric' } : { month: 'short', year: '2-digit' }); };
function monthlyStats() {
  const ev = []; let approx = 0;
  data.clients.forEach((c) => {
    if (c.status !== 'ganado' && c.status !== 'perdido') return;
    const { d, exact } = closeInfo(c); if (!exact) approx++;
    ev.push({ k: d.slice(0, 7), won: c.status === 'ganado', price: +c.price || 0 });
  });
  if (!ev.length) return null;
  const ks = ev.map((e) => e.k).sort(), nowK = today().slice(0, 7), last = ks[ks.length - 1] > nowK ? ks[ks.length - 1] : nowK;
  let [y, m] = ks[0].split('-').map(Number); const [ly, lm] = last.split('-').map(Number), all = [];
  while (y < ly || (y === ly && m <= lm)) { all.push(`${y}-${String(m).padStart(2, '0')}`); if (++m > 12) { m = 1; y++; } }
  const months = all.slice(-12); // como máximo el último año
  let cw = ev.filter((e) => e.k < months[0] && e.won).length, cl = ev.filter((e) => e.k < months[0] && !e.won).length;
  const rows = months.map((k) => {
    const e = ev.filter((x) => x.k === k), won = e.filter((x) => x.won).length, lost = e.length - won;
    cw += won; cl += lost;
    return { k, label: monthName(k), long: monthName(k, true), won, lost, closed: won + lost, rate: won + lost ? won / (won + lost) : null,
      cw, cl, cum: cw + cl ? cw / (cw + cl) : null, revenue: e.filter((x) => x.won).reduce((a, x) => a + x.price, 0) };
  });
  return { rows, approx };
}
const pct = (v) => Math.round(v * 100) + '%';
function trendGeom(n) {
  const P = 6, R = 46, YW = 36, avail = Math.max(260, ($('#v-panel').clientWidth || 800) - 36 - YW - 4);
  const W = Math.max(avail, n * 48 + P + R), pw = W - P - R, slot = pw / n;
  return { P, R, YW, W, pw, slot, X: (i) => P + slot * (i + 0.5) };
}
// El eje vertical es una columna fija aparte: no se pierde al desplazar los meses.
const yAxisSvg = (g, H, ticks) => `<svg class="yax" width="${g.YW}" height="${H}" viewBox="0 0 ${g.YW} ${H}" aria-hidden="true">${ticks.map(([y, t]) => `<text class="ax" x="${g.YW - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end">${t}</text>`).join('')}</svg>`;
const chartRow = (axis, main) => `<div class="trendrow">${axis}<div class="trendscroll">${main}</div></div>`;
function hitRects(rows, g, T, h) {
  return rows.map((r, i) => `<rect class="hit" tabindex="0" data-i="${i}" x="${(g.P + g.slot * i).toFixed(1)}" y="${T}" width="${g.slot.toFixed(1)}" height="${h}" aria-label="${esc(tipText(r))}"/>`).join('');
}
function tipText(r) {
  const pl = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  return `${r.long}: ${pl(r.won, 'ganado', 'ganados')}, ${pl(r.lost, 'perdido', 'perdidos')}` + (r.rate == null ? ', sin cierres' : `, conversión ${pct(r.rate)}`) + (r.cum == null ? '' : `, acumulada ${pct(r.cum)}`);
}
function convChart(rows, g) {
  const H = 200, T = 14, B = 30, ph = H - T - B, Y = (v) => T + ph * (1 - v), ticks = [];
  const path = (get) => { let d = '', pen = false; rows.forEach((r, i) => { const v = get(r); if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${g.X(i).toFixed(1)} ${Y(v).toFixed(1)}`; pen = true; }); return d; };
  let s = `<svg class="tsvg" width="${g.W}" height="${H}" viewBox="0 0 ${g.W} ${H}" role="img" aria-label="Gráfico de líneas: conversión de cada mes y conversión acumulada. Los datos están en la vista Tabla.">`;
  [0, 0.5, 1].forEach((v) => { ticks.push([Y(v), pct(v)]); s += `<line class="${v === 0 ? 'axis' : 'grid'}" x1="0" x2="${g.P + g.pw}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/>`; });
  rows.forEach((r, i) => { s += `<text class="ax" x="${g.X(i).toFixed(1)}" y="${H - 10}" text-anchor="middle">${esc(r.label)}</text>`; });
  s += `<path class="ln c2" d="${path((r) => r.cum)}"/><path class="ln c1" d="${path((r) => r.rate)}"/>`;
  rows.forEach((r, i) => { if (r.rate != null) s += `<circle class="mk c1${r.closed < MIN_CLOSED ? ' few' : ''}" cx="${g.X(i).toFixed(1)}" cy="${Y(r.rate).toFixed(1)}" r="4.5"/>`; });
  const li = rows.map((r) => r.cum != null).lastIndexOf(true);
  if (li >= 0) s += `<circle class="mk c2" cx="${g.X(li).toFixed(1)}" cy="${Y(rows[li].cum).toFixed(1)}" r="4.5"/><text class="end" x="${(g.X(li) + 10).toFixed(1)}" y="${(Y(rows[li].cum) + 4).toFixed(1)}">${pct(rows[li].cum)}</text>`;
  return chartRow(yAxisSvg(g, H, ticks), s + hitRects(rows, g, T, ph + 14) + '</svg>');
}
function barsChart(rows, g) {
  const H = 160, T = 10, B = 30, ph = H - T - B, mx = Math.max(1, ...rows.map((r) => Math.max(r.won, r.lost))), ticks = [];
  const step = mx <= 4 ? 1 : Math.ceil(mx / 4), top = Math.ceil(mx / step) * step, Y = (v) => T + ph * (1 - v / top);
  const bw = Math.min(18, g.slot * 0.3), gap = 2;
  const bar = (x, v, cls) => { // 4 px redondeado en la punta, base recta
    if (!v) return ''; const y = Y(v), h = T + ph - y, r = Math.min(4, h, bw / 2);
    return `<path class="${cls}" d="M${x.toFixed(1)} ${(y + h).toFixed(1)}V${(y + r).toFixed(1)}Q${x.toFixed(1)} ${y.toFixed(1)} ${(x + r).toFixed(1)} ${y.toFixed(1)}H${(x + bw - r).toFixed(1)}Q${(x + bw).toFixed(1)} ${y.toFixed(1)} ${(x + bw).toFixed(1)} ${(y + r).toFixed(1)}V${(y + h).toFixed(1)}Z"/>`;
  };
  let s = `<svg class="tsvg" width="${g.W}" height="${H}" viewBox="0 0 ${g.W} ${H}" role="img" aria-label="Gráfico de barras: clientes ganados y perdidos cada mes. Los datos están en la vista Tabla.">`;
  for (let v = 0; v <= top; v += step) { ticks.push([Y(v), String(v)]); s += `<line class="${v === 0 ? 'axis' : 'grid'}" x1="0" x2="${g.P + g.pw}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/>`; }
  rows.forEach((r, i) => { const cx = g.X(i); s += bar(cx - gap / 2 - bw, r.won, 'bar won') + bar(cx + gap / 2, r.lost, 'bar lost') + `<text class="ax" x="${cx.toFixed(1)}" y="${H - 10}" text-anchor="middle">${esc(r.label)}</text>`; });
  return chartRow(yAxisSvg(g, H, ticks), s + hitRects(rows, g, T, ph + 14) + '</svg>');
}
function trendCard() {
  if (!data.clients.length) return '';
  const st = monthlyStats();
  const head = `<div class="cardhead"><h2>Evolución mensual</h2>${st ? `<div class="seg"><button data-trend="grafico" class="${trendMode === 'grafico' ? 'on' : ''}">Gráfico</button><button data-trend="tabla" class="${trendMode === 'tabla' ? 'on' : ''}">Tabla</button></div>` : ''}</div>`;
  if (!st) { trendRows = []; return `<div class="card trend" id="trend" style="margin-top:16px">${head}<p class="empty">Aún no has cerrado ningún cliente. Cuando marques uno como <b>Ganado</b> o <b>Perdido</b>, aquí verás cómo evoluciona tu conversión mes a mes.</p></div>`; }
  trendRows = st.rows;
  const note = `<p class="sub tnote">Cada cierre cuenta en el mes en que lo cerraste. Conversión = ganados ÷ (ganados + perdidos). <b>Punto hueco</b>: menos de ${MIN_CLOSED} cierres ese mes, dato poco fiable. «Acumulada» suma todos los cierres hasta ese mes.${st.approx ? ` ${st.approx} cierre${st.approx > 1 ? 's' : ''} antiguo${st.approx > 1 ? 's' : ''} no tiene${st.approx > 1 ? 'n' : ''} fecha exacta y usa${st.approx > 1 ? 'n' : ''} la de su última modificación.` : ''}</p>`;
  if (trendMode === 'tabla') {
    return `<div class="card trend tbl" id="trend" style="margin-top:16px">${head}<table><thead><tr><th>Mes</th><th>Ganados</th><th>Perdidos</th><th>Conversión</th><th class="hide-m">Acumulada</th><th class="hide-m">Ingresos</th></tr></thead><tbody>
      ${[...st.rows].reverse().map((r) => `<tr><td><b>${esc(r.long)}</b></td><td>${r.won}</td><td>${r.lost}</td><td>${r.rate == null ? '—' : `${pct(r.rate)} <small class="sub">(${r.won}/${r.closed})${r.closed < MIN_CLOSED ? '*' : ''}</small>`}</td><td class="hide-m">${r.cum == null ? '—' : `${pct(r.cum)} <small class="sub">(${r.cw}/${r.cw + r.cl})</small>`}</td><td class="hide-m">${money(r.revenue)}</td></tr>`).join('')}</tbody></table>${note}</div>`;
  }
  const g = trendGeom(st.rows.length);
  requestAnimationFrame(() => document.querySelectorAll('.trendscroll').forEach((e) => (e.scrollLeft = e.scrollWidth))); // lo más reciente a la vista
  return `<div class="card trend" id="trend" style="margin-top:16px">${head}
    <h3 class="ct">Conversión</h3>
    <div class="legend"><span><i class="key c1"></i>Del mes</span><span><i class="key c2"></i>Acumulada</span><span><i class="ring"></i>Menos de ${MIN_CLOSED} cierres</span></div>
    ${convChart(st.rows, g)}
    <h3 class="ct" style="margin-top:14px">Cierres por mes</h3>
    <div class="legend"><span><i class="key sq won"></i>Ganados</span><span><i class="key sq lost"></i>Perdidos</span></div>
    ${barsChart(st.rows, g)}${note}</div>`;
}
/* tooltip compartido (también con teclado: cada mes es enfocable) */
const tip = Object.assign(document.createElement('div'), { id: 'tip', className: 'tip', hidden: true });
document.body.appendChild(tip);
function showTip(hit, x, y) {
  const r = trendRows[+hit.dataset.i]; if (!r) return;
  tip.innerHTML = `<b>${esc(r.long)}</b><div><i class="key sq won"></i>Ganados <b>${r.won}</b> · <i class="key sq lost"></i>Perdidos <b>${r.lost}</b></div>
    <div>Conversión del mes: <b>${r.rate == null ? '—' : pct(r.rate)}</b>${r.rate != null && r.closed < MIN_CLOSED ? ' <small>(pocos cierres)</small>' : ''}</div>
    <div>Acumulada: <b>${r.cum == null ? '—' : pct(r.cum)}</b>${r.cum == null ? '' : ` <small>(${r.cw}/${r.cw + r.cl})</small>`}</div>
    <div>Ingresos: <b>${money(r.revenue)}</b></div>`;
  tip.hidden = false;
  const w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = Math.max(8, Math.min(x + 14, innerWidth - w - 8)) + 'px';
  tip.style.top = Math.max(8, Math.min(y + 14, innerHeight - h - 8)) + 'px';
}
const hideTip = () => { tip.hidden = true; };
$('#v-panel').addEventListener('pointerover', (e) => { const h = e.target.closest('.hit'); if (h) showTip(h, e.clientX, e.clientY); });
$('#v-panel').addEventListener('pointermove', (e) => { const h = e.target.closest('.hit'); if (h) showTip(h, e.clientX, e.clientY); });
$('#v-panel').addEventListener('pointerout', (e) => { if (e.target.closest('.hit')) hideTip(); });
$('#v-panel').addEventListener('focusin', (e) => { const h = e.target.closest('.hit'); if (h) { const r = h.getBoundingClientRect(); showTip(h, r.left + r.width / 2, r.top); } });
$('#v-panel').addEventListener('focusout', hideTip);
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.hit')) hideTip(); });
let syncing = false;
$('#v-panel').addEventListener('scroll', (e) => { // los dos gráficos se desplazan a la vez, para que los meses queden alineados
  if (syncing || !e.target.classList || !e.target.classList.contains('trendscroll')) return;
  syncing = true; document.querySelectorAll('.trendscroll').forEach((o) => { if (o !== e.target) o.scrollLeft = e.target.scrollLeft; });
  requestAnimationFrame(() => (syncing = false));
}, true);
let rsz = null;
window.addEventListener('resize', () => { clearTimeout(rsz); rsz = setTimeout(() => { if (view === 'panel') renderPanel(); }, 150); });

$('#v-panel').addEventListener('click', (e) => {
  const sb = e.target.closest('[data-statsby]');
  if (sb) { statsBy = sb.dataset.statsby; renderPanel(); return; }
  const tr = e.target.closest('[data-trend]');
  if (tr) { trendMode = tr.dataset.trend; renderPanel(); return; }
  const t = e.target.closest('[data-tsort]');
  if (t) { const k = t.dataset.tsort; tsort = tsort.k === k ? { k, dir: tsort.dir === 'asc' ? 'desc' : 'asc' } : { k, dir: k === 'label' ? 'asc' : 'desc' }; renderPanel(); return; }
  const row = e.target.closest('tr[data-q]');
  if (row) { // salta a Clientes filtrado por ese tipo u origen
    Object.assign(filt, { q: row.dataset.q, status: '', x: '' });
    go('clientes'); $('#f-q').value = filt.q; $('#f-s').value = ''; $('#f-x').value = '';
    renderClientesBody();
  }
});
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
  ${projectsCard()}
  ${recurringCard()}
  ${statsCard()}
  ${trendCard()}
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
  hot: (c) => isOpen(c) && leadScore(c).score >= 70,
  nocontact: (c) => !!c.noContact,
};
const SORTS = { // cada función devuelve un valor comparable; null/'' van siempre al final
  name: (c) => c.name.toLowerCase(), status: (c) => STATUSES.findIndex(([s]) => s === c.status),
  next: (c) => c.nextDate || null, price: (c) => (c.price == null ? null : +c.price),
  score: (c) => (isOpen(c) ? leadScore(c).score : null),
};
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const ownerOk = (c) => !filt.owner || (filt.owner === 'mine' ? c.owner === (ME && ME.id) : filt.owner === 'none' ? !c.owner : c.owner === filt.owner);
function filtered() {
  const q = norm(filt.q);
  const list = data.clients.filter((c) => (!filt.status || c.status === filt.status) && (!filt.x || QUICK[filt.x](c)) && ownerOk(c) &&
    (!q || norm([c.name, c.address, c.type, c.source, c.phone, c.soldSite, cloud ? ownerName(c.owner) : ''].join(' ')).includes(q)));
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
  const head = ['Nombre', 'Tipo', 'Origen', 'Responsable', 'Estado', 'Teléfono', 'Email', 'Web', 'Dirección', 'Valoración', 'Reseñas', 'Próxima acción (fecha)', 'Qué hacer', 'Web vendida / propuesta', 'Precio', 'Notas', 'Último contacto', 'Creado', 'Potencial', 'Tipo de teléfono', 'No contactar', 'Etapa del proyecto', 'Cobrado', 'Por cobrar', 'Cuota mensual'];
  const rows = list.map((c) => [c.name, c.type, c.source, cloud ? ownerName(c.owner) : '', SLABEL[c.status], c.phone, c.email, c.website, c.address, c.rating, c.ratingCount, c.nextDate, c.nextText, c.soldSite, c.price,
    c.notes, c.contacts.map((h) => h.date).sort().pop() || '', (c.createdAt || '').slice(0, 10),
    isOpen(c) ? leadScore(c).score : '', (PHONE_LABEL[phoneKind(c.phone)] || '').replace(/^\S+\s/, ''), c.noContact ? 'Sí' : '',
    c.project ? STAGE_LABEL[c.project.stage] || '' : '', c.project ? projectStats(c).paid : '', c.project ? projectStats(c).due - projectStats(c).paid : '', c.care && c.care.active ? c.care.monthly ?? '' : '']);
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
      <select id="f-x" aria-label="Filtro rápido"><option value="">Cualquier situación</option><option value="vencida">Acción vencida</option><option value="sinaccion">Sin próxima acción</option><option value="sinweb">Sin web propia</option><option value="hot">Mejores leads (potencial 70 o más)</option><option value="nocontact">No contactar</option></select>
      <select id="f-o" aria-label="Responsable" hidden></select>
      <div class="seg"><button data-mode="lista">Lista</button><button data-mode="tablero">Tablero</button><button data-mode="proyectos">Proyectos</button></div>
      <button class="btn" id="csv" title="Descarga en CSV los clientes que estás viendo">Exportar CSV</button></div>
      <div id="c-body"></div>`;
    $('#f-q').oninput = (e) => { filt.q = e.target.value; renderClientesBody(); };
    $('#f-s').onchange = (e) => { filt.status = e.target.value; renderClientesBody(); };
    $('#f-x').onchange = (e) => { filt.x = e.target.value; renderClientesBody(); };
    $('#f-o').onchange = (e) => { filt.owner = e.target.value; renderClientesBody(); };
    $('#csv').onclick = exportCSV;
    $('#c-body').addEventListener('click', (e) => {
      const th = e.target.closest('[data-sort]'); if (!th) return;
      const k = th.dataset.sort, cur = filt.sort;
      filt.sort = cur && cur.k === k ? (cur.dir === 'asc' ? { k, dir: 'desc' } : null) : { k, dir: k === 'price' || k === 'score' ? 'desc' : 'asc' };
      renderClientesBody();
    });
    el.querySelector('.seg').onclick = (e) => { const b = e.target.closest('button'); if (b) { filt.mode = b.dataset.mode; renderClientesBody(); } };
  }
  renderClientesBody();
}
function fillOwnerFilter() { // solo quien ve a todo el equipo tiene sentido que filtre por responsable
  const sel = $('#f-o'), on = cloud && can('clients.view_all');
  sel.hidden = !on; if (!on) { filt.owner = ''; return; }
  sel.innerHTML = `<option value="">Todo el equipo</option><option value="mine">Mis clientes</option><option value="none">Sin asignar</option>` +
    TEAM.filter((t) => t.id !== (ME && ME.id)).map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('');
  sel.value = filt.owner;
}
function renderClientesBody() {
  fillOwnerFilter(); $('#csv').hidden = !can('clients.export');
  const showOwner = cloud && can('clients.view_all');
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
    body.innerHTML = `<div class="card tbl"><table><thead><tr>${th('name', 'Negocio')}${th('status', 'Estado')}${th('score', 'Potencial')}${showOwner ? '<th class="hide-m">Responsable</th>' : ''}<th class="hide-m">Teléfono</th>${th('next', 'Próxima acción', 'hide-m')}${th('price', 'Precio', 'hide-m')}</tr></thead><tbody>
      ${list.map((c) => `<tr class="row" data-open="${c.id}"><td class="nm"><b>${esc(c.name)}</b>${c.noContact ? ' <span class="nc" title="No contactar">🚫</span>' : ''}<span>${esc(c.type || c.address)}</span></td><td>${badge(c.status)}</td><td>${isOpen(c) ? leadBadge(c) : '<span class="sub">—</span>'}</td>${showOwner ? `<td class="hide-m">${esc(ownerName(c.owner))}</td>` : ''}
      <td class="hide-m">${esc(c.phone) || '—'}</td><td class="hide-m" ${c.nextDate && c.nextDate < t ? 'style="color:#dc2626"' : ''}>${c.nextDate ? fdate(c.nextDate) + ' · ' + esc(c.nextText) : '—'}</td><td class="hide-m">${money(c.price)}</td></tr>`).join('')}
      </tbody></table>${list.length ? '' : '<p class="empty">Sin resultados.</p>'}</div>`;
  } else if (filt.mode === 'proyectos') {
    renderProyectos(body, list);
  } else {
    body.innerHTML = `<div class="board">${STATUSES.map(([s, l]) => {
      const col = list.filter((c) => c.status === s);
      return `<div class="col" data-col="${s}"><h3><span style="color:var(--s-${s})">● ${l}</span><span>${col.length}</span></h3>${col.map((c) => `
        <div class="tile" draggable="${COARSE || !canEditC(c) ? 'false' : 'true'}" data-open="${c.id}" data-id="${c.id}"><b>${esc(c.name)}</b><span>${esc(c.type || c.address)}</span>
        ${c.price ? `<span>${money(c.price)}</span>` : ''}${showOwner && c.owner ? `<span>👤 ${esc(ownerName(c.owner))}</span>` : ''}${c.nextDate ? `<div class="nx ${c.nextDate < t ? 'late' : ''}">⏰ ${fdate(c.nextDate)} ${esc(c.nextText)}</div>` : ''}</div>`).join('')}</div>`;
    }).join('')}</div>`;
    touchDrag(body);
    body.querySelectorAll('.tile').forEach((el) => el.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', el.dataset.id); }));
    body.querySelectorAll('.col').forEach((col) => {
      col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('over'); });
      col.addEventListener('dragleave', () => col.classList.remove('over'));
      col.addEventListener('drop', (e) => {
        e.preventDefault(); col.classList.remove('over');
        const c = byId(e.dataTransfer.getData('text/plain'));
        if (c && !canEditC(c)) { toast('No tienes permiso para mover este cliente.'); return; }
        if (c && c.status !== col.dataset.col) { setStatus(c, col.dataset.col); renderClientesBody(); }
      });
    });
  }
}
/* Arrastre con el dedo: mantén pulsada una tarjeta (~0,35 s) y suéltala en otra columna. Un deslizamiento normal sigue haciendo scroll. */
const COARSE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
let tdrag = null, tLast = null, justDragged = false;
document.addEventListener('click', (e) => { if (justDragged && e.target.closest('.board')) { e.stopPropagation(); e.preventDefault(); } }, true);
function touchDrag(body) {
  let timer = null, sx = 0, sy = 0;
  const cancel = () => { clearTimeout(timer); timer = null; };
  const colAt = (x, y) => { // un dedo en el margen junto al tablero cuenta como dentro de su primera/última columna
    const bd = document.querySelector('.board'), r = bd && bd.getBoundingClientRect();
    return document.elementFromPoint(r ? Math.min(Math.max(x, r.left + 2), r.right - 2) : x, y)?.closest('.col') || null;
  };
  const markOver = () => { // resalta la columna que hay bajo el dedo (también mientras el tablero se desplaza solo)
    const over = tLast ? colAt(tLast.x, tLast.y) : null;
    body.querySelectorAll('.col').forEach((c) => c.classList.toggle('over', c === over));
  };
  const autoScroll = () => { // con el dedo cerca de un borde, el tablero se desplaza despacio
    const bd = document.querySelector('.board'); if (!bd || !tLast) return;
    const r = bd.getBoundingClientRect(), before = bd.scrollLeft;
    if (tLast.x < r.left + 56) bd.scrollLeft -= 5; else if (tLast.x > r.right - 56) bd.scrollLeft += 5;
    if (bd.scrollLeft !== before) markOver();
  };
  const end = (drop) => {
    if (!tdrag) return;
    clearInterval(tdrag.iv); tdrag.ghost.remove(); tdrag.el.classList.remove('lift');
    body.querySelectorAll('.col.over').forEach((c) => c.classList.remove('over'));
    const col = drop && tLast ? colAt(tLast.x, tLast.y) : null, c = byId(tdrag.id);
    tdrag = null; justDragged = true; setTimeout(() => (justDragged = false), 400);
    if (col && c && canEditC(c) && c.status !== col.dataset.col) { setStatus(c, col.dataset.col); renderClientesBody(); }
  };
  body.querySelectorAll('.tile').forEach((el) => {
    el.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) { cancel(); return; }
      const tc = byId(el.dataset.id); if (!tc || !canEditC(tc)) return; // sin permiso de edición no se arrastra
      const t = e.touches[0]; sx = t.clientX; sy = t.clientY; tLast = { x: sx, y: sy };
      timer = setTimeout(() => {
        const r = el.getBoundingClientRect(), ghost = el.cloneNode(true);
        ghost.classList.add('ghost'); ghost.removeAttribute('data-open');
        ghost.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;pointer-events:none;z-index:200`;
        document.body.appendChild(ghost); el.classList.add('lift');
        tdrag = { id: el.dataset.id, el, ghost, dx: sx - r.left, dy: sy - r.top, iv: setInterval(autoScroll, 16) };
        navigator.vibrate?.(15);
      }, 350);
    }, { passive: true });
    el.addEventListener('touchmove', (e) => {
      const t = e.touches[0]; tLast = { x: t.clientX, y: t.clientY };
      if (!tdrag) { if (Math.hypot(t.clientX - sx, t.clientY - sy) > 10) cancel(); return; }
      e.preventDefault();
      tdrag.ghost.style.left = (t.clientX - tdrag.dx) + 'px'; tdrag.ghost.style.top = (t.clientY - tdrag.dy) + 'px';
      markOver();
    }, { passive: false });
    el.addEventListener('touchend', () => { cancel(); end(true); });
    el.addEventListener('touchcancel', () => { cancel(); end(false); });
    el.addEventListener('contextmenu', (e) => { if (tdrag || timer) e.preventDefault(); });
  });
}
function setStatus(c, s) {
  c.status = s;
  c.closedAt = s === 'ganado' || s === 'perdido' ? today() : ''; // fecha del cierre, para la evolución mensual
  if (s === 'ganado' && !c.project && typeof startProject === 'function') startProject(c); // empieza la entrega
  c.contacts.unshift({ id: uid(), date: today(), type: 'Estado', text: `Cambió a «${SLABEL[s]}»` });
  touch(c);
}

/* ---------- ficha (drawer) ---------- */
function openClient(id) {
  const c = byId(id); if (!c) return;
  const keep = openId === id && !$('#drawer').hidden ? $('#drawer').scrollTop : 0; // al editar dentro de la ficha no salta arriba
  openId = id;
  const pk = phoneKind(c.phone);
  const d = $('#drawer');
  const field = (k, label, type = 'text', cls = '') => `<div class="${cls}"><label for="d-${k}">${label}</label><input id="d-${k}" data-k="${k}" type="${type}" value="${esc(c[k] ?? '')}"></div>`;
  d.innerHTML = `
  <div class="top"><div style="flex:1"><input data-k="name" value="${esc(c.name)}" aria-label="Nombre del negocio" placeholder="Nombre del negocio">
    <div class="sub" style="margin-left:0">${c.rating ? `★ ${c.rating} (${c.ratingCount || 0} reseñas) · ` : ''}${esc(c.type)}</div></div>
    <button class="btn sm" data-act="close" aria-label="Cerrar">✕</button></div>
  <div class="pipe" id="d-pipe">${STATUSES.map(([s, l]) => `<button data-s="${s}" class="${c.status === s ? 'on' : ''}" style="${c.status === s ? `background:var(--s-${s})` : ''}">${l}</button>`).join('')}</div>
  <div class="metarow">${isOpen(c) ? `<span class="sub">Potencial</span> ${leadBadge(c)}` : ''}<label class="chk nc"><input type="checkbox" data-k="noContact" ${c.noContact ? 'checked' : ''}> No contactar</label></div>
  ${cloud ? (can('clients.assign')
    ? `<div class="ownerrow"><label for="d-owner">Responsable</label><select id="d-owner" data-k="owner"><option value="">Sin asignar</option>${TEAM.map((t) => `<option value="${esc(t.id)}" ${c.owner === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>`
    : `<p class="sub ownerrow">Responsable: <b>${esc(ownerName(c.owner))}</b></p>`) : ''}
  <div class="card sec"><h2>Contacto</h2><div class="f">
    ${field('phone', 'Teléfono', 'tel')}${field('email', 'Email', 'email')}${field('website', 'Web actual', 'url')}${field('type', 'Tipo de negocio')}${field('address', 'Dirección', 'text', 'full')}${field('source', 'Origen (de dónde salió este cliente)', 'text', 'full')}
    <div class="full quick"><button class="btn sm" data-act="call">📞 Llamar</button><button class="btn sm ${pk === 'fijo' ? 'dim' : ''}" data-act="wa" ${pk === 'fijo' ? 'title="Es un teléfono fijo: mejor llamar"' : ''}>💬 WhatsApp</button><button class="btn sm" data-act="mail">✉ Email</button>${PHONE_LABEL[pk] ? `<span class="chip">${PHONE_LABEL[pk]}</span>` : ''}
    <span>${c.lat != null ? `<a href="https://www.google.com/maps/search/?api=1&query=${c.lat},${c.lng}${c.placeId ? '&query_place_id=' + encodeURIComponent(c.placeId) : ''}" target="_blank" rel="noopener">Ver en Google Maps ↗</a>` : ''} ${safeUrl(c.website) ? `<a href="${esc(c.website)}" target="_blank" rel="noopener" style="margin-left:10px">Abrir web ↗</a>` : ''}</span></div></div></div>
  <div class="card sec" id="m-card"><h2>Mensaje</h2>
    <select id="m-tpl" aria-label="Plantilla"><option value="">Elige una plantilla…</option>${tpls().map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}</select>
    <textarea id="m-text" aria-label="Texto del mensaje" placeholder="El mensaje se rellena con los datos del cliente. Puedes editarlo antes de enviar." style="margin-top:8px"></textarea>
    <div class="quick" style="margin-top:8px"><button class="btn sm" data-act="m-wa">💬 WhatsApp</button><button class="btn sm" data-act="m-mail">✉ Email</button><button class="btn sm" data-act="m-copy">Copiar</button></div>
    <p class="sub" style="font-size:13px">Los <b>[campos entre corchetes]</b> faltan en la ficha: complétalos antes de enviar. Al enviar se apunta en el historial.</p></div>
  <div class="card sec"><h2>Próxima acción</h2><div class="f">${field('nextDate', 'Fecha', 'date')}${field('nextText', 'Qué hacer (ej. llamar para agendar demo)')}</div></div>
  <div class="card sec"><h2>Venta</h2><div class="f">${field('soldSite', 'Web vendida / propuesta')}${field('price', 'Precio', 'number')}</div></div>
  ${projectSection(c)}${careSection(c)}
  <div class="card sec"><h2>Notas</h2><textarea data-k="notes" aria-label="Notas">${esc(c.notes)}</textarea></div>
  <div class="card sec"><h2>Historial de contactos</h2>
    <div class="addc"><select id="h-type">${CONTACT_TYPES.map((t) => `<option>${t}</option>`).join('')}</select><input type="date" id="h-date" value="${today()}"><input id="h-text" placeholder="Qué se habló…"><button class="btn primary sm" data-act="addc">Añadir</button></div>
    <div class="hist">${c.contacts.length ? c.contacts.map((h) => `<div class="hi"><small>${fdate(h.date)} · ${esc(h.type)}</small><span style="flex:1">${esc(h.text)}</span><button class="btn sm" data-del-h="${h.id}" aria-label="Borrar entrada">✕</button></div>`).join('') : '<p class="empty">Sin contactos registrados.</p>'}</div></div>
  ${canDeleteC(c) ? '<p style="margin-top:18px"><button class="btn danger" data-act="del">Eliminar cliente</button></p>' : ''}`;
  if (!canEditC(c)) { // solo lectura: se desactiva todo salvo cerrar y los botones de contacto (el servidor también lo impide)
    d.querySelectorAll('input[data-k],textarea[data-k],select[data-k],#h-type,#h-date,#h-text,[data-s],[data-act="addc"],[data-del-h]').forEach((x) => (x.disabled = true));
    const mc = d.querySelector('#m-card'); if (mc) mc.remove();
    d.querySelector('.top').insertAdjacentHTML('afterend', '<p class="notice">Solo lectura: no puedes modificar este cliente.</p>');
  }
  d.hidden = false; d.setAttribute('aria-hidden', 'false'); $('#scrim').hidden = false;
  d.scrollTop = keep;
}
function closeDrawer() {
  $('#drawer').hidden = true; $('#scrim').hidden = true; openId = null; draft = null; render();
}
$('#scrim').onclick = closeDrawer;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openId) closeDrawer(); });

$('#drawer').addEventListener('change', (e) => {
  if (e.target.id === 'm-tpl') {
    const c = byId(openId), t = tpls().find((x) => x.id === e.target.value);
    $('#m-text').value = c && t ? fillTemplate(t.text, c) : ''; return;
  }
  const c = byId(openId), k = e.target.dataset.k; if (!c || !k || !canEditC(c)) return;
  let v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
  if (k === 'price') v = v === '' ? null : Math.max(0, +v);
  c[k] = v; touch(c);
});
$('#drawer').addEventListener('click', async (e) => {
  const c = byId(openId); if (!c) return;
  const s = e.target.closest('[data-s]'), act0 = e.target.closest('[data-act]')?.dataset.act;
  if (!canEditC(c) && (s || e.target.closest('[data-del-h]') || (act0 && !['close', 'call', 'wa', 'mail'].includes(act0)))) return;
  if (['call', 'wa', 'mail', 'm-wa', 'm-mail'].includes(act0) && c.noContact && !(await ask(`«${c.name}» está marcado como «No contactar». ¿Contactar igualmente?`))) return;
  if (s && s.dataset.s !== c.status) { setStatus(c, s.dataset.s); openClient(c.id); return; }
  const dh = e.target.closest('[data-del-h]');
  if (dh) { c.contacts = c.contacts.filter((h) => h.id !== dh.dataset.delH); touch(c); openClient(c.id); return; }
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'close') closeDrawer();
  if (act === 'call') { const t = (c.phone || '').replace(/[^\d+]/g, ''); t ? openLink('tel:' + t) : toast('Este cliente no tiene teléfono'); }
  if (act === 'wa') { const n = waNumber(c.phone); n ? window.open('https://wa.me/' + n, '_blank', 'noopener') : toast('Añade un teléfono válido'); }
  if (act === 'mail') { c.email ? openLink('mailto:' + c.email) : toast('Este cliente no tiene email'); }
  if (act === 'm-copy') {
    const text = $('#m-text').value.trim(); if (!text) { $('#m-text').focus(); return; }
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast('Mensaje copiado'), () => { $('#m-text').select(); toast('Selecciona y copia (Ctrl+C)'); });
  }
  if (act === 'm-wa' || act === 'm-mail') {
    const text = $('#m-text').value.trim(); if (!text) { $('#m-text').focus(); return; }
    const t = tpls().find((x) => x.id === $('#m-tpl').value), wa = act === 'm-wa';
    if (wa) { const n = waNumber(c.phone); if (!n) { toast('Añade un teléfono válido'); return; } window.open(`https://wa.me/${n}?text=${encodeURIComponent(text)}`, '_blank', 'noopener'); }
    else {
      if (!c.email) { toast('Este cliente no tiene email'); return; }
      const subject = fillTemplate(t?.subject || 'Propuesta para {nombre}', c);
      openLink(`mailto:${c.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`);
    }
    c.contacts.unshift({ id: uid(), date: today(), type: wa ? 'WhatsApp' : 'Email', text: `Mensaje${t ? ' «' + t.name + '»' : ''} preparado para enviar` });
    if (c.status === 'prospecto') { c.status = 'contactado'; toast('Estado cambiado a «Contactado»'); }
    touch(c);
    const keep = { tpl: $('#m-tpl').value, text: $('#m-text').value };
    openClient(c.id); $('#m-tpl').value = keep.tpl; $('#m-text').value = keep.text;
  }
  if (act === 'addc') {
    const text = $('#h-text').value.trim(); if (!text) { $('#h-text').focus(); return; }
    c.contacts.unshift({ id: uid(), date: $('#h-date').value || today(), type: $('#h-type').value, text });
    c.contacts.sort((a, b) => b.date.localeCompare(a.date)); touch(c);
    if (c.status === 'prospecto') { c.status = 'contactado'; toast('Estado cambiado a «Contactado»'); touch(c); }
    openClient(c.id);
  }
  if (act === 'del' && canDeleteC(c) && await ask(`¿Eliminar a «${c.name}» y todo su historial? No se puede deshacer.`)) {
    data.clients = data.clients.filter((x) => x.id !== c.id); save(); closeDrawer();
  }
});

/* acciones globales (nuevo cliente, abrir ficha) */
document.addEventListener('click', (e) => {
  if (e.target.closest('#drawer')) return;
  const o = e.target.closest('[data-open]'); if (o) { openClient(o.dataset.open); return; }
  if (e.target.closest('[data-act="new"]')) {
    if (!can('clients.create')) return;
    draft = newClient({ source: 'Manual', owner: defaultOwner() }); openClient(draft.id);
    $('#drawer [data-k="name"]').focus();
  }
});

/* ---------- ajustes ---------- */
let tempBox = null; // contraseña temporal recién generada: se muestra una sola vez
const fdt = (iso) => (iso ? new Date(iso).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' }) : 'Nunca');
function accountCard() {
  return `<div class="card" style="margin-top:16px"><h2>Mi cuenta</h2>
    <p class="sub">Has entrado como <b>${esc(ME.username)}</b> · ${esc(ME.roleLabel || ME.role)}</p>
    ${ME.id === 'root' ? '<p class="sub">Esta es la cuenta de emergencia: su contraseña es la variable <code>CRM_PASSWORD</code> de Netlify (no se cambia desde aquí).</p>' : `
    <div class="f" style="max-width:560px;margin-top:10px">
      <div class="full"><label for="ac-name">Tu nombre (sale en los mensajes como <code>{tu_nombre}</code>)</label><input id="ac-name" value="${esc(ME.name)}" maxlength="60"></div>
      <div><label for="ac-cur">Contraseña actual</label><input id="ac-cur" type="password" autocomplete="current-password"></div>
      <div><label for="ac-new">Nueva contraseña (mínimo 10)</label><input id="ac-new" type="password" autocomplete="new-password"></div>
    </div><p><button class="btn primary" id="ac-save">Guardar cambios</button> <span class="sub" id="ac-msg"></span></p>`}
    <p><button class="btn" id="logout">Cerrar sesión</button></p></div>`;
}
function renderAjustes() {
  const exp = can('clients.export'), imp = can('data.import'), tplEdit = can('templates.edit');
  $('#v-ajustes').innerHTML = `<header class="head"><div><h1>Ajustes</h1><p class="sub">${cloud ? 'Tu cuenta, el equipo y la configuración.' : 'Copia de seguridad y estado de la configuración.'}</p></div></header>
  ${cloud ? accountCard() : ''}
  ${cloud && can('users.manage') ? `<div class="card" style="margin-top:16px"><h2>Equipo</h2><div id="team-box"><p class="sub">Cargando…</p></div></div>
    <div class="card" style="margin-top:16px"><h2>Roles y permisos</h2><div id="roles-box"><p class="sub">Cargando…</p></div></div>` : ''}
  ${cloud && can('audit.view') ? '<div class="card" style="margin-top:16px"><h2>Registro de actividad</h2><div id="audit-box"></div></div>' : ''}
  <div class="card" style="margin-top:16px"><h2>Datos</h2><p class="sub">${cloud ? 'Se guardan en Netlify Blobs, con una copia diaria durante 30 días.' : 'Se guardan en <code>crm/data/crm.json</code> (ignorado por git).'} ${data.clients.length} clientes${cloud && !can('clients.view_all') ? ' (los tuyos)' : ''}.</p>
    <p>${exp ? '<button class="btn" id="exp">Exportar JSON</button> ' : ''}${imp ? '<label class="btn" style="display:inline-block;margin:0;cursor:pointer">Importar JSON<input id="imp" type="file" accept="application/json" hidden></label>' : ''}${!exp && !imp ? '<span class="sub">Tu rol no permite exportar ni importar.</span>' : ''}</p></div>
  <div class="card" style="margin-top:16px"><h2>Google Maps</h2><p class="sub">${CFG.googleMapsKey ? 'Clave de Google Maps cargada.' : 'Sin clave. En local: <code>config.local.js</code>. En Netlify: variable <code>GOOGLE_MAPS_KEY</code>.'}</p></div>
  <div class="card" style="margin-top:16px"><h2>Mensajes</h2>
    <p class="sub">Plantillas para WhatsApp y email, con variables: <code>{nombre}</code> <code>{tipo}</code> <code>{saludo}</code> <code>{tu_nombre}</code> <code>{web_actual}</code> <code>{web_propuesta}</code> <code>{precio}</code>. Si falta un dato en la ficha, sale como [campo] para completarlo.${tplEdit ? '' : ' Las plantillas las gestiona un administrador.'}</p>
    ${cloud ? '' : `<div style="max-width:320px;margin:12px 0"><label for="me-name">Tu nombre (para <code>{tu_nombre}</code>)</label><input id="me-name" value="${esc(me().name)}"></div>`}
    ${tplEdit ? `<div id="tpls">${tpls().map((t) => `<div class="tpl" data-t="${esc(t.id)}"><div class="f"><div><label>Nombre</label><input data-tk="name" value="${esc(t.name)}"></div><div><label>Asunto (email)</label><input data-tk="subject" value="${esc(t.subject)}"></div></div>
      <textarea data-tk="text" aria-label="Texto de la plantilla">${esc(t.text)}</textarea><button class="btn sm danger" data-tdel>Eliminar plantilla</button></div>`).join('')}</div>
    <p><button class="btn" id="tpl-add">+ Añadir plantilla</button> <button class="btn" id="tpl-reset">Restaurar ejemplos</button></p>`
      : `<ul class="sub" style="margin:10px 0 0 18px">${tpls().map((t) => `<li>${esc(t.name)}</li>`).join('')}</ul>`}</div>`;

  if ($('#me-name')) $('#me-name').onchange = (e) => { me().name = e.target.value.trim(); save(); };
  if (tplEdit) {
    $('#tpls').addEventListener('change', (e) => {
      const k = e.target.dataset.tk, id = e.target.closest('.tpl')?.dataset.t, t = tpls().find((x) => x.id === id);
      if (k && t) { t[k] = e.target.value; save(); }
    });
    $('#tpls').addEventListener('click', async (e) => {
      const del = e.target.closest('[data-tdel]'); if (!del) return;
      const t = tpls().find((x) => x.id === del.closest('.tpl').dataset.t);
      if (t && await ask(`¿Eliminar la plantilla «${t.name}»?`)) { data.templates = tpls().filter((x) => x !== t); save(); renderAjustes(); }
    });
    $('#tpl-add').onclick = () => { tpls().push({ id: uid(), name: 'Nueva plantilla', subject: '', text: '' }); save(); renderAjustes(); };
    $('#tpl-reset').onclick = async () => { if (await ask('Se sustituirán todas las plantillas por las de ejemplo. ¿Continuar?')) { data.templates = DEFAULT_TEMPLATES.map((t) => ({ ...t })); save(); renderAjustes(); } };
  }
  if ($('#logout')) $('#logout').onclick = () => { setToken(''); location.reload(); };
  if ($('#ac-save')) $('#ac-save').onclick = saveAccount;
  if ($('#team-box')) { bindTeam(); loadTeam(); loadRoles(); }
  if ($('#audit-box')) initAudit();
  if ($('#exp')) $('#exp').onclick = () => {
    const a = document.createElement('a');
    const out = cloud ? { clients: data.clients, templates: tpls() } : data;
    a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }));
    a.download = `crm-${today()}.json`; a.click(); URL.revokeObjectURL(a.href);
  };
  if ($('#imp')) $('#imp').onchange = async (e) => {
    try {
      const j = JSON.parse(await e.target.files[0].text());
      if (!Array.isArray(j.clients)) throw 0;
      if (!(await ask(`Esto reemplazará los ${data.clients.length} clientes actuales por ${j.clients.length} del archivo. ¿Continuar?`))) return;
      if (cloud) {
        const r = await post('/api/sync', { replaceAll: j.clients.map(({ _v, ...c }) => c) }), res = await r.json().catch(() => ({}));
        if (!r.ok) { toast('⚠ ' + (res.error || 'No se pudo importar')); return; }
        if (Array.isArray(j.templates)) await post('/api/sync', { templates: j.templates });
        await loadData(); render(); toast('Datos importados');
      } else {
        data = { clients: j.clients.map((c) => newClient(c)), templates: Array.isArray(j.templates) ? j.templates : data.templates, profile: j.profile || data.profile }; save(); renderAjustes(); toast('Datos importados');
      }
    } catch { toast('Archivo no válido'); }
  };
}
async function saveAccount() {
  const body = {}, name = $('#ac-name').value.trim(), np = $('#ac-new').value, msg = $('#ac-msg');
  if (name && name !== ME.name) body.name = name;
  if (np) { body.newPassword = np; body.currentPassword = $('#ac-cur').value; }
  if (!Object.keys(body).length) { msg.textContent = 'No hay cambios.'; return; }
  const r = await post('/api/account', body), j = await r.json().catch(() => ({}));
  if (!r.ok) { msg.textContent = j.error || 'No se pudo guardar.'; return; }
  ME = j.me; if (j.token) setToken(j.token);
  TEAM = TEAM.map((t) => (t.id === ME.id ? { ...t, name: ME.name } : t));
  $('#ac-cur').value = $('#ac-new').value = ''; msg.textContent = 'Guardado ✓'; applyPerms();
}
/* registro de actividad (solo con permiso audit.view; el servidor lo vuelve a comprobar) */
const FIELD_ES = { name: 'nombre', type: 'tipo', address: 'dirección', phone: 'teléfono', email: 'email', website: 'web', status: 'estado', source: 'origen', notes: 'notas',
  nextDate: 'fecha de la próxima acción', nextText: 'próxima acción', soldSite: 'web vendida', price: 'precio', closedAt: 'fecha de cierre', contacts: 'historial',
  project: 'proyecto', care: 'mantenimiento', noContact: 'no contactar' };
const ROLE_ES = { admin: 'Admin', comercial: 'Comercial', lector: 'Solo lectura' };
const DENIED_ES = { create: 'crear un cliente', update: 'editar', delete: 'eliminar', templates: 'editar las plantillas', users: 'gestionar usuarios', import: 'importar datos' };
function describeEvent(e) { // frase en español; todo lo que viene de datos pasa por esc()
  const t = e.target || {}, d = e.detail || {}, q = (x) => `«${esc(x)}»`, who = (x) => esc(x || 'sin asignar');
  const rol = (r) => esc(ROLE_ES[r] || r || '?'), uname = (e.actor && e.actor.username) || '?';
  switch (e.action) {
    case 'auth.login': return 'Inició sesión';
    case 'auth.login_failed': return `Intento de acceso fallido como ${q(uname)}${d.reason ? ` (${esc(d.reason)})` : ''}`;
    case 'auth.locked': return `Acceso bloqueado 15 min por demasiados intentos como ${q(uname)}`;
    case 'account.password': return 'Cambió su contraseña';
    case 'account.rename': return `Cambió su nombre a ${q(d.to)}`;
    case 'user.create': return `Creó al usuario ${q(t.name)} (@${esc(t.username)}) con rol ${rol(d.role)}`;
    case 'user.rename': return `Cambió el nombre de ${q(d.from)} a ${q(d.to)}`;
    case 'user.role': return `Cambió el rol de ${q(t.name)}: ${rol(d.from)} → ${rol(d.to)}`;
    case 'user.active': return `${d.active ? 'Activó' : 'Desactivó'} a ${q(t.name)}`;
    case 'user.reset': return `Restableció la contraseña de ${q(t.name)}`;
    case 'user.delete': return `Eliminó al usuario ${q(t.name)}${d.unassigned ? ` (${+d.unassigned} cliente${d.unassigned > 1 ? 's' : ''} sin responsable)` : ''}`;
    case 'client.create': return `Creó el cliente ${q(t.name)}`;
    case 'client.update': return `Editó ${q(t.name)}: ${(d.fields || []).map((f) => esc(FIELD_ES[f] || f)).join(', ')}${d.status ? ` (estado ${esc(SLABEL[d.status[0]] || d.status[0])} → ${esc(SLABEL[d.status[1]] || d.status[1])})` : ''}`;
    case 'client.assign': return `Reasignó ${q(t.name)}: de ${who(d.fromName)} a ${who(d.toName)}`;
    case 'client.delete': return `Eliminó el cliente ${q(t.name)}`;
    case 'data.import': return `Importó ${+d.count || 0} clientes (reemplazó todos los anteriores)`;
    case 'data.templates': return 'Editó las plantillas de mensaje';
    case 'audit.truncated': return 'Se alcanzó el tope diario del registro: se dejaron de anotar eventos hasta mañana';
    default: return e.action.startsWith('denied.')
      ? `Intento no permitido: ${esc(DENIED_ES[e.action.slice(7)] || e.action.slice(7))}${t.name ? ' ' + q(t.name) : ''}`
      : esc(e.action);
  }
}
function initAudit() {
  const box = $('#audit-box');
  box.innerHTML = `<p class="sub">Quién hizo qué y cuándo. No guarda contraseñas ni el contenido de las notas, y nadie puede borrarlo desde la web. Se conservan 90 días.</p>
    <div class="auditbar"><select id="au-days" aria-label="Periodo"><option value="1">Hoy</option><option value="7" selected>Últimos 7 días</option><option value="30">Últimos 30 días</option><option value="90">Últimos 90 días</option></select>
    <select id="au-cat" aria-label="Tipo de actividad"><option value="">Toda la actividad</option><option value="auth">Accesos</option><option value="account">Cuentas</option><option value="user">Usuarios</option><option value="client">Clientes</option><option value="data">Datos y plantillas</option><option value="denied">Intentos no permitidos</option></select>
    <select id="au-actor" aria-label="Persona"><option value="">Cualquier persona</option>${TEAM.map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')}</select>
    <button type="button" class="btn sm" id="au-go">Actualizar</button></div><div id="au-list" class="tbl"><p class="sub">Cargando…</p></div>`;
  box.addEventListener('change', (e) => { if (e.target.closest('.auditbar select')) loadAudit(); });
  $('#au-go').onclick = loadAudit;
  loadAudit();
}
async function loadAudit() {
  const list = $('#au-list'); if (!list) return;
  const qs = new URLSearchParams({ days: $('#au-days').value, category: $('#au-cat').value, actor: $('#au-actor').value, limit: 200 });
  const r = await api('/api/audit?' + qs), j = await r.json().catch(() => ({}));
  if (!r.ok) { list.innerHTML = `<p class="sub">${esc(j.error || 'No se pudo cargar el registro.')}</p>`; return; }
  if (!j.events.length) { list.innerHTML = '<p class="sub" style="padding:8px 4px">No hay actividad con estos filtros.</p>'; return; }
  list.innerHTML = `<table class="audit"><thead><tr><th>Cuándo</th><th>Quién</th><th>Qué</th></tr></thead><tbody>
    ${j.events.map((e) => `<tr class="${e.action.startsWith('denied.') || e.action === 'auth.login_failed' || e.action === 'auth.locked' ? 'ev-bad' : ''}"><td class="nowrap">${esc(fdt(e.t))}</td>
      <td>${e.actor ? `${esc(e.actor.name || '')} <small class="sub">@${esc(e.actor.username || '')}</small>` : '—'}</td>
      <td>${describeEvent(e)}${e.detail && e.detail.ip ? ` <small class="sub">· IP ${esc(e.detail.ip)}</small>` : ''}</td></tr>`).join('')}</tbody></table>
    ${j.truncated ? '<p class="sub" style="padding:8px 4px;font-size:13px">Se muestran los 200 más recientes. Acota por periodo, tipo o persona para ver el resto.</p>' : ''}`;
}
/* equipo (solo con permiso users.manage; el servidor lo vuelve a comprobar) */
async function userCall(method, path, body, okMsg) {
  const r = await post(path, body || {}, method), j = await r.json().catch(() => ({}));
  if (!r.ok) { toast('⚠ ' + (j.error || 'No se pudo completar la acción')); return null; }
  if (okMsg) toast(okMsg);
  return j;
}
async function loadTeam() {
  const box = $('#team-box'); if (!box) return;
  const r = await api('/api/users'); if (!r.ok) { box.innerHTML = '<p class="sub">No se pudo cargar el equipo.</p>'; return; }
  const { users } = await r.json();
  TEAM = [{ id: 'root', name: 'Administrador' }, ...users.filter((u) => !u.builtin && u.active).map((u) => ({ id: u.id, name: u.name }))];
  const role = (u) => `<select data-role="${u.id}" aria-label="Rol de ${esc(u.name)}" ${u.builtin || u.id === ME.id ? 'disabled' : ''}>${['admin', 'comercial', 'lector'].map((k) => `<option value="${k}" ${u.role === k ? 'selected' : ''}>${esc(ROLE_LABELS[k])}</option>`).join('')}</select>`;
  const owned = (id) => data.clients.filter((c) => c.owner === id).length;
  box.innerHTML = `${tempBox ? `<div class="tempbox" role="status"><div>Contraseña temporal de <b>${esc(tempBox.name)}</b> (usuario <code>${esc(tempBox.username)}</code>):</div>
      <div><code class="pw" id="tmp-pw">${esc(tempBox.pw)}</code> <button class="btn sm" data-tact="copy">Copiar</button> <button class="btn sm" data-tact="hide">Ocultar</button></div>
      <p class="sub" style="margin:6px 0 0">Cópiala ahora: no se vuelve a mostrar. Tendrá que cambiarla al entrar por primera vez.</p></div>` : ''}
    <div class="tbl"><table><thead><tr><th>Nombre</th><th>Usuario</th><th>Rol</th><th>Estado</th><th class="hide-m">Último acceso</th><th></th></tr></thead><tbody>
    ${users.map((u) => `<tr data-uid="${esc(u.id)}"><td><b>${esc(u.name)}</b>${u.mustChange ? ' <small class="sub">(pendiente de cambiar contraseña)</small>' : ''}</td><td><code>${esc(u.username)}</code></td>
      <td>${role(u)}</td><td>${u.active ? '<span class="badge" style="background:var(--s-ganado)">Activo</span>' : '<span class="badge" style="background:var(--s-prospecto)">Desactivado</span>'}</td>
      <td class="hide-m">${u.builtin ? 'Cuenta de emergencia' : esc(fdt(u.lastLogin))}</td>
      <td class="acts">${u.builtin || u.id === ME.id ? '' : `<button class="btn sm" data-tact="toggle" data-active="${u.active ? 1 : 0}">${u.active ? 'Desactivar' : 'Activar'}</button> <button class="btn sm" data-tact="reset">Restablecer contraseña</button> <button class="btn sm danger" data-tact="del" data-owned="${owned(u.id)}">Eliminar</button>`}</td></tr>`).join('')}
    </tbody></table></div>
    <form id="team-add" class="f" style="max-width:640px;margin-top:14px;grid-template-columns:1fr 1fr 1fr auto;align-items:end">
      <div><label for="nu-name">Nombre</label><input id="nu-name" required maxlength="60" placeholder="Ana García"></div>
      <div><label for="nu-user">Usuario</label><input id="nu-user" required maxlength="32" pattern="[a-zA-Z0-9][a-zA-Z0-9._\\-]{2,31}" placeholder="ana" autocapitalize="none"></div>
      <div><label for="nu-role">Rol</label><select id="nu-role">${['comercial', 'lector', 'admin'].map((k) => `<option value="${k}">${esc(ROLE_LABELS[k])}</option>`).join('')}</select></div>
      <button class="btn primary">Crear usuario</button></form>`;
}
const ROLE_LABELS = { admin: 'Admin', comercial: 'Comercial', lector: 'Solo lectura' };
function bindTeam() {
  const box = $('#team-box');
  box.addEventListener('submit', async (e) => {
    if (e.target.id !== 'team-add') return; e.preventDefault();
    const j = await userCall('POST', '/api/users', { name: $('#nu-name').value, username: $('#nu-user').value, role: $('#nu-role').value }, 'Usuario creado');
    if (j) { tempBox = { name: j.user.name, username: j.user.username, pw: j.tempPassword }; loadTeam(); }
  });
  box.addEventListener('change', async (e) => {
    const sel = e.target.closest('[data-role]'); if (!sel) return;
    if (await userCall('PATCH', '/api/users/' + sel.dataset.role, { role: sel.value }, 'Rol actualizado')) await reloadData();
    loadTeam();
  });
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-tact]'); if (!b) return;
    const tr = b.closest('tr'), id = tr && tr.dataset.uid, name = tr ? tr.querySelector('b').textContent : '';
    switch (b.dataset.tact) {
      case 'copy': (navigator.clipboard ? navigator.clipboard.writeText(tempBox.pw) : Promise.reject()).then(() => toast('Contraseña copiada'), () => toast('Cópiala a mano')); break;
      case 'hide': tempBox = null; loadTeam(); break;
      case 'toggle': await userCall('PATCH', '/api/users/' + id, { active: b.dataset.active !== '1' }, b.dataset.active === '1' ? 'Usuario desactivado' : 'Usuario activado'); await reloadData(); loadTeam(); break;
      case 'reset': {
        if (!(await ask(`¿Restablecer la contraseña de ${name}? Se cerrará su sesión y tendrá que cambiarla al entrar.`))) break;
        const j = await userCall('PATCH', '/api/users/' + id, { resetPassword: true });
        if (j) { tempBox = { name, username: tr.querySelector('code').textContent, pw: j.tempPassword }; loadTeam(); }
        break;
      }
      case 'del': {
        const n = +b.dataset.owned;
        if (!(await ask(`¿Eliminar a ${name}?${n ? ` Sus ${n} cliente${n > 1 ? 's' : ''} quedarán sin responsable.` : ''} No se puede deshacer.`))) break;
        if (await userCall('DELETE', '/api/users/' + id, {}, 'Usuario eliminado')) { await reloadData(); loadTeam(); }
        break;
      }
    }
  });
}
// Vuelve a pedir los datos (cambian los responsables o los permisos): solo si no hay cambios pendientes.
async function reloadData() {
  if (!cloud || diffOps()) return;
  const r = await api('/api/data'); if (!r.ok) return;
  applyServerData(await r.json()); applyPerms();
}
async function loadRoles() {
  const box = $('#roles-box'); if (!box) return;
  const r = await api('/api/roles'); if (!r.ok) { box.innerHTML = '<p class="sub">No se pudo cargar.</p>'; return; }
  const { roles, permissions } = await r.json(), keys = Object.keys(roles);
  box.innerHTML = `<p class="sub">Cada rol tiene permisos fijos; el servidor los comprueba en cada operación.</p><div class="tbl"><table class="matrix"><thead><tr><th>Permiso</th>${keys.map((k) => `<th title="${esc(roles[k].desc)}">${esc(roles[k].label)}</th>`).join('')}</tr></thead><tbody>
    ${Object.entries(permissions).map(([p, label]) => `<tr><td>${esc(label)}</td>${keys.map((k) => (roles[k].perms.includes(p) ? '<td class="yes" aria-label="Sí">✓</td>' : '<td class="no" aria-label="No">—</td>')).join('')}</tr>`).join('')}</tbody></table></div>
    <ul class="sub" style="margin:10px 0 0 18px">${keys.map((k) => `<li><b>${esc(roles[k].label)}</b>: ${esc(roles[k].desc)}</li>`).join('')}</ul>`;
}

/* ---------- buscador Google Maps (Places API nueva) ---------- */
// found = todo lo encontrado (se acumula al buscar «en esta zona»); results = lo que se ve tras filtrar y ordenar.
let map = null, mapsReady = null, found = [], results = [], markers = [], hlIdx = -1, searches = 0;
const sel = new Set(); // placeId elegidos para guardar en bloque
const SEARCH_FIELDS = ['id', 'displayName', 'formattedAddress', 'location', 'nationalPhoneNumber', 'websiteURI', 'rating', 'userRatingCount', 'primaryTypeDisplayName'];

let mapsScriptP = null;
const hasMapsKey = () => !!CFG.googleMapsKey && !CFG.googleMapsKey.startsWith('PEGA_');
function mapsScript() { // carga la API de Google Maps una sola vez; la comparten Buscar y la ruta de visitas
  if (mapsScriptP) return mapsScriptP;
  mapsScriptP = new Promise((res, rej) => {
    window.__gmReady = res;
    window.gm_authFailure = () => {
      const setup = $('#map-setup');
      if (setup) { setup.hidden = false; setup.innerHTML = '<b>Google rechazó la clave.</b> Revisa que esté activa, que tenga habilitadas las APIs y que permita este dominio (<code>localhost</code> o el de tu sitio en Netlify).'; }
      toast('Google rechazó la clave de Maps.');
    };
    const sc = document.createElement('script');
    sc.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(CFG.googleMapsKey)}&v=weekly&loading=async&language=${CFG.language}${CFG.region ? '&region=' + CFG.region : ''}&callback=__gmReady`;
    sc.async = true; sc.onerror = () => { mapsScriptP = null; rej(new Error('No se pudo cargar Google Maps')); };
    document.head.appendChild(sc);
  });
  return mapsScriptP;
}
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
    mapsReady = mapsScript()
    .then(async () => {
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
  if (!can('search.use')) return;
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
    const fresh = places.map((p) => ({ ...toResult(p, type), source: area ? `${type} · zona del mapa` : `${type} en ${zone}` }));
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
  if (so === 'score') v = [...v].sort((a, b) => leadScore(b).score - leadScore(a).score);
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
      <p>${r.rating ? `★ ${r.rating} (${r.ratingCount || 0})` : 'Sin valoración'}${r.phone ? ' · ' + esc(r.phone) + ' ' + (PHONE_LABEL[phoneKind(r.phone)] || '') : ''} · Potencial ${leadBadge(r)}</p>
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
  list.forEach((r) => { if (!isSaved(r)) data.clients.unshift(newClient({ ...r, owner: defaultOwner() })); sel.delete(r.placeId); });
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
async function init() {
  try { await loadData(); } catch { toast('No se pudo leer los datos. Revisa la conexión o el servidor.'); }
  go('panel'); if (loaded) maybeAlert();
}
// DOMContentLoaded llega cuando todos los scripts de la página (incluidos los que se cargan después de este) ya se ejecutaron.
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
