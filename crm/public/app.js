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
    if (loaded) flush(); else { if (await loadData()) { go(view); maybeAlert(); } }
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

/* ---------- plantillas de mensaje y contacto rápido ---------- */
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
const me = () => data.profile || (data.profile = { name: '' });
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
const dueCount = () => {
  const t = today(); let late = 0, now = 0;
  data.clients.forEach((c) => { if (!['ganado', 'perdido'].includes(c.status) && c.nextDate) { if (c.nextDate < t) late++; else if (c.nextDate === t) now++; } });
  return { late, now };
};
function updateBadge() {
  const { late, now } = dueCount(), n = late + now;
  document.querySelectorAll('.nb').forEach((b) => { b.hidden = !n; b.textContent = n; b.title = `${late} vencida${late === 1 ? '' : 's'} · ${now} para hoy`; });
}
let alerted = false;
function maybeAlert() { // una vez al abrir; «Ver» o ✕ lo silencian el resto del día
  if (alerted) return; alerted = true;
  const { late, now } = dueCount(); if (!late && !now) return;
  let seen = ''; try { seen = localStorage.getItem('crm_alert_day') || ''; } catch {}
  if (seen === today()) return;
  $('#alert-text').textContent = '⏰ ' + [late && `${late} acción${late > 1 ? 'es' : ''} vencida${late > 1 ? 's' : ''}`, now && `${now} para hoy`].filter(Boolean).join(' · ');
  $('#alert').hidden = false;
}
const closeAlert = () => { $('#alert').hidden = true; try { localStorage.setItem('crm_alert_day', today()); } catch {} };
$('#alert-go').onclick = () => { closeAlert(); go('panel'); };
$('#alert-x').onclick = closeAlert;

function newClient(p = {}) {
  return Object.assign({
    id: uid(), name: '', type: '', address: '', phone: '', email: '', website: '', rating: null, ratingCount: null,
    placeId: '', lat: null, lng: null, status: 'prospecto', source: '', closedAt: '', notes: '', contacts: [],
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
  updateBadge();
}

/* ---------- panel ---------- */
/* ---------- estadísticas de conversión: por tipo de negocio / por origen ---------- */
// Agrupa sin distinguir mayúsculas ni acentos («Joyería» = «joyeria»). Conversión = ganados ÷ (ganados + perdidos).
const FEW_CLOSED = 5; // con menos cierres que esto, la tasa es poco fiable
const GROUPS = {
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
    : 'Contactados = cualquiera que ya no sea prospecto.';
  return `<div class="card tbl" id="stats" style="margin-top:16px"><div class="cardhead"><h2>${g.title}</h2>
    <div class="seg"><button data-statsby="type" class="${statsBy === 'type' ? 'on' : ''}">Por tipo</button><button data-statsby="source" class="${statsBy === 'source' ? 'on' : ''}">Por origen</button></div></div>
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
};
const SORTS = { // cada función devuelve un valor comparable; null/'' van siempre al final
  name: (c) => c.name.toLowerCase(), status: (c) => STATUSES.findIndex(([s]) => s === c.status),
  next: (c) => c.nextDate || null, price: (c) => (c.price == null ? null : +c.price),
};
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
function filtered() {
  const q = norm(filt.q);
  const list = data.clients.filter((c) => (!filt.status || c.status === filt.status) && (!filt.x || QUICK[filt.x](c)) &&
    (!q || norm([c.name, c.address, c.type, c.source, c.phone, c.soldSite].join(' ')).includes(q)));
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
  const head = ['Nombre', 'Tipo', 'Origen', 'Estado', 'Teléfono', 'Email', 'Web', 'Dirección', 'Valoración', 'Reseñas', 'Próxima acción (fecha)', 'Qué hacer', 'Web vendida / propuesta', 'Precio', 'Notas', 'Último contacto', 'Creado'];
  const rows = list.map((c) => [c.name, c.type, c.source, SLABEL[c.status], c.phone, c.email, c.website, c.address, c.rating, c.ratingCount, c.nextDate, c.nextText, c.soldSite, c.price,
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
        <div class="tile" draggable="${COARSE ? 'false' : 'true'}" data-open="${c.id}" data-id="${c.id}"><b>${esc(c.name)}</b><span>${esc(c.type || c.address)}</span>
        ${c.price ? `<span>${money(c.price)}</span>` : ''}${c.nextDate ? `<div class="nx ${c.nextDate < t ? 'late' : ''}">⏰ ${fdate(c.nextDate)} ${esc(c.nextText)}</div>` : ''}</div>`).join('')}</div>`;
    }).join('')}</div>`;
    touchDrag(body);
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
    if (col && c && c.status !== col.dataset.col) { setStatus(c, col.dataset.col); renderClientesBody(); }
  };
  body.querySelectorAll('.tile').forEach((el) => {
    el.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) { cancel(); return; }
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
    ${field('phone', 'Teléfono', 'tel')}${field('email', 'Email', 'email')}${field('website', 'Web actual', 'url')}${field('type', 'Tipo de negocio')}${field('address', 'Dirección', 'text', 'full')}${field('source', 'Origen (de dónde salió este cliente)', 'text', 'full')}
    <div class="full quick"><button class="btn sm" data-act="call">📞 Llamar</button><button class="btn sm" data-act="wa">💬 WhatsApp</button><button class="btn sm" data-act="mail">✉ Email</button>
    <span>${c.lat != null ? `<a href="https://www.google.com/maps/search/?api=1&query=${c.lat},${c.lng}${c.placeId ? '&query_place_id=' + encodeURIComponent(c.placeId) : ''}" target="_blank" rel="noopener">Ver en Google Maps ↗</a>` : ''} ${safeUrl(c.website) ? `<a href="${esc(c.website)}" target="_blank" rel="noopener" style="margin-left:10px">Abrir web ↗</a>` : ''}</span></div></div></div>
  <div class="card sec"><h2>Mensaje</h2>
    <select id="m-tpl" aria-label="Plantilla"><option value="">Elige una plantilla…</option>${tpls().map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}</select>
    <textarea id="m-text" aria-label="Texto del mensaje" placeholder="El mensaje se rellena con los datos del cliente. Puedes editarlo antes de enviar." style="margin-top:8px"></textarea>
    <div class="quick" style="margin-top:8px"><button class="btn sm" data-act="m-wa">💬 WhatsApp</button><button class="btn sm" data-act="m-mail">✉ Email</button><button class="btn sm" data-act="m-copy">Copiar</button></div>
    <p class="sub" style="font-size:13px">Los <b>[campos entre corchetes]</b> faltan en la ficha: complétalos antes de enviar. Al enviar se apunta en el historial.</p></div>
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
  if (e.target.id === 'm-tpl') {
    const c = byId(openId), t = tpls().find((x) => x.id === e.target.value);
    $('#m-text').value = c && t ? fillTemplate(t.text, c) : ''; return;
  }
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
  if (act === 'del' && confirm(`¿Eliminar a «${c.name}» y todo su historial? No se puede deshacer.`)) {
    data.clients = data.clients.filter((x) => x.id !== c.id); save(); closeDrawer();
  }
});

/* acciones globales (nuevo cliente, abrir ficha) */
document.addEventListener('click', (e) => {
  if (e.target.closest('#drawer')) return;
  const o = e.target.closest('[data-open]'); if (o) { openClient(o.dataset.open); return; }
  if (e.target.closest('[data-act="new"]')) {
    draft = newClient({ source: 'Manual' }); openClient(draft.id);
    $('#drawer [data-k="name"]').focus();
  }
});

/* ---------- ajustes ---------- */
function renderAjustes() {
  $('#v-ajustes').innerHTML = `<header class="head"><div><h1>Ajustes</h1><p class="sub">Copia de seguridad y estado de la configuración.</p></div></header>
  <div class="card"><h2>Datos</h2><p class="sub">${rev !== null ? 'Se guardan en Netlify Blobs.' : 'Se guardan en <code>crm/data/crm.json</code> (ignorado por git).'} ${data.clients.length} clientes.</p>
    <p><button class="btn" id="exp">Exportar JSON</button> <label class="btn" style="display:inline-block;margin:0;cursor:pointer">Importar JSON<input id="imp" type="file" accept="application/json" hidden></label></p></div>
  <div class="card" style="margin-top:16px"><h2>Google Maps</h2><p class="sub">${CFG.googleMapsKey ? 'Clave de Google Maps cargada.' : 'Sin clave. En local: <code>config.local.js</code>. En Netlify: variable <code>GOOGLE_MAPS_KEY</code>.'}</p></div>
  <div class="card" style="margin-top:16px"><h2>Mensajes</h2>
    <p class="sub">Plantillas para WhatsApp y email, con variables: <code>{nombre}</code> <code>{tipo}</code> <code>{saludo}</code> <code>{tu_nombre}</code> <code>{web_actual}</code> <code>{web_propuesta}</code> <code>{precio}</code>. Si falta un dato en la ficha, sale como [campo] para completarlo.</p>
    <div style="max-width:320px;margin:12px 0"><label for="me-name">Tu nombre (para <code>{tu_nombre}</code>)</label><input id="me-name" value="${esc(me().name)}"></div>
    <div id="tpls">${tpls().map((t) => `<div class="tpl" data-t="${esc(t.id)}"><div class="f"><div><label>Nombre</label><input data-tk="name" value="${esc(t.name)}"></div><div><label>Asunto (email)</label><input data-tk="subject" value="${esc(t.subject)}"></div></div>
      <textarea data-tk="text" aria-label="Texto de la plantilla">${esc(t.text)}</textarea><button class="btn sm danger" data-tdel>Eliminar plantilla</button></div>`).join('')}</div>
    <p><button class="btn" id="tpl-add">+ Añadir plantilla</button> <button class="btn" id="tpl-reset">Restaurar ejemplos</button></p></div>
  ${getToken() ? '<div class="card" style="margin-top:16px"><h2>Sesión</h2><p><button class="btn" id="logout">Cerrar sesión</button></p></div>' : ''}`;
  $('#me-name').onchange = (e) => { me().name = e.target.value.trim(); save(); };
  $('#tpls').addEventListener('change', (e) => {
    const k = e.target.dataset.tk, id = e.target.closest('.tpl')?.dataset.t, t = tpls().find((x) => x.id === id);
    if (k && t) { t[k] = e.target.value; save(); }
  });
  $('#tpls').addEventListener('click', (e) => {
    const del = e.target.closest('[data-tdel]'); if (!del) return;
    const t = tpls().find((x) => x.id === del.closest('.tpl').dataset.t);
    if (t && confirm(`¿Eliminar la plantilla «${t.name}»?`)) { data.templates = tpls().filter((x) => x !== t); save(); renderAjustes(); }
  });
  $('#tpl-add').onclick = () => { tpls().push({ id: uid(), name: 'Nueva plantilla', subject: '', text: '' }); save(); renderAjustes(); };
  $('#tpl-reset').onclick = () => { if (confirm('Se sustituirán todas tus plantillas por las de ejemplo. ¿Continuar?')) { data.templates = DEFAULT_TEMPLATES.map((t) => ({ ...t })); save(); renderAjustes(); } };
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
      data = { clients: j.clients.map((c) => newClient(c)), templates: Array.isArray(j.templates) ? j.templates : data.templates, profile: j.profile || data.profile }; save(); renderAjustes(); toast('Datos importados');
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
  go('panel'); maybeAlert();
})();
