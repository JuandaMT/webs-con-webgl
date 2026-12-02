'use strict';
/* Vista «Hoy»: lo que toca hacer hoy, por orden de prioridad (cobros, acciones vencidas, las de hoy, renovaciones,
   seguimientos sin fecha, mantenimiento por ofrecer y contactos nuevos hasta llegar al objetivo diario).
   Se carga después de app.js y usa sus funciones globales (data, touch, openClient, toast, ask…). */

const REAL_CONTACTS = ['Llamada', 'WhatsApp', 'Email', 'Visita', 'Reunión']; // lo que cuenta para el objetivo (no «Estado» ni «Otro»)
const STALE_DAYS = { contactado: 4, reunion: 2, propuesta: 3 };               // días sin contacto para pedir seguimiento
const ymd = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const dayDiff = (a, b) => Math.round((new Date(a + 'T12:00:00') - new Date(b + 'T12:00:00')) / 864e5); // a - b, en días
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const lastContact = (c) => (c.contacts || []).filter((h) => h.type !== 'Estado').map((h) => h.date).sort().pop() || (c.createdAt || '').slice(0, 10) || today();
const contactsToday = () => data.clients.reduce((n, c) => n + (c.contacts || []).filter((h) => h.date === today() && REAL_CONTACTS.includes(h.type)).length, 0);
const getGoal = () => { try { const g = parseInt(localStorage.getItem('crm_goal'), 10); return g >= 1 && g <= 100 ? g : 10; } catch { return 10; } };
const setGoal = (g) => { try { localStorage.setItem('crm_goal', String(Math.max(1, Math.min(100, g)))); } catch { /* sin almacenamiento */ } };

/* ---------- qué toca ---------- */
function buildTasks() {
  const t = today(), G = { cobros: [], vencidas: [], hoy: [], renovaciones: [], seguimientos: [], mantenimiento: [], nuevos: [] };
  for (const c of data.clients) {
    const open = isOpen(c), can_ = !c.noContact; // a quien pidió no ser molestado no se le sugiere contactar
    for (const pay of (c.project && c.project.payments) || []) {
      if (pay.paidAt || !pay.dueDate) continue;
      const d = dayDiff(pay.dueDate, t);
      if (d <= 7) G.cobros.push({ kind: 'cobro', c, pay, d, urgent: d < 0, sort: d });
    }
    if (open && can_ && c.nextDate) {
      const d = dayDiff(c.nextDate, t);
      if (d < 0) G.vencidas.push({ kind: 'accion', c, d, urgent: true, sort: d });
      else if (d === 0) G.hoy.push({ kind: 'accion', c, d, urgent: true, sort: 0 });
    }
    if (open && can_ && !c.nextDate && STALE_DAYS[c.status]) {
      const since = dayDiff(t, lastContact(c));
      if (since >= STALE_DAYS[c.status]) G.seguimientos.push({ kind: 'seguimiento', c, since, sort: -since });
    }
    if (c.care && c.care.active) {
      for (const [field, label] of [['domainRenews', 'dominio'], ['hostingRenews', 'hosting']]) {
        if (!c.care[field]) continue;
        const d = dayDiff(c.care[field], t);
        if (d <= 14) G.renovaciones.push({ kind: 'renovacion', c, field, label, d, urgent: true, sort: d });
      }
    }
    if (can_ && c.project && c.project.stage === 'publicada' && c.project.liveAt && !c.care && dayDiff(t, c.project.liveAt) >= 3) {
      G.mantenimiento.push({ kind: 'upsell', c, since: dayDiff(t, c.project.liveAt), sort: -dayDiff(t, c.project.liveAt) });
    }
  }
  Object.values(G).forEach((l) => l.sort((a, b) => a.sort - b.sort));
  // contactos nuevos: los mejores prospectos hasta llegar al objetivo diario
  const goal = getGoal(), done = contactsToday(), pending = G.vencidas.length + G.hoy.length + G.seguimientos.length;
  const cands = data.clients.filter((c) => c.status === 'prospecto' && !c.noContact && !c.nextDate && !(c.contacts || []).some((h) => h.type !== 'Estado'))
    .sort((a, b) => leadScore(b).score - leadScore(a).score);
  const want = Math.max(0, Math.min(10, goal - done - pending));
  G.nuevos = cands.slice(0, want).map((c) => ({ kind: 'nuevo', c }));
  return { G, goal, done, pending, candidates: cands.length };
}
// Para el contador del menú y el aviso al abrir: solo lo urgente.
function taskCounts() {
  const { G } = buildTasks();
  return { late: G.vencidas.length, now: G.hoy.length, payLate: G.cobros.filter((x) => x.urgent).length, renew: G.renovaciones.length };
}

/* ---------- cómo contactar ---------- */
const CH = { wa: ['💬 WhatsApp', 'WhatsApp'], call: ['📞 Llamar', 'Llamada'], mail: ['✉ Email', 'Email'] };
function channelFor(c) { // el canal que mejor funciona: WhatsApp a un móvil, llamar a un fijo, o email si no hay teléfono
  if (c.phone && phoneKind(c.phone) === 'movil' && waNumber(c.phone)) return 'wa';
  if (c.phone) return 'call';
  if (c.email) return 'mail';
  return '';
}
function suggestedMessage(c) { // plantilla según el momento; si faltan datos ([campo]) no se manda precargado
  const tpl = c.status === 'propuesta' ? 't-propuesta' : c.status === 'prospecto' ? (webKind(c) === 'own' ? 't-mejorable' : 't-sinweb') : 't-seguimiento';
  const t = tpls().find((x) => x.id === tpl); if (!t) return '';
  const text = fillTemplate(t.text, c);
  return /\[[^\]]+\]/.test(text) ? '' : text;
}
let openOutcome = null; const lastCh = {};
let hoyTab = 'cola'; // 'cola' | 'ruta'
const hoyTabs = (active) => `<div class="seg hoytabs" style="margin-bottom:16px"><button type="button" data-h="tab" data-t="cola" class="${active === 'cola' ? 'on' : ''}">Cola de hoy</button><button type="button" data-h="tab" data-t="ruta" class="${active === 'ruta' ? 'on' : ''}">Ruta de visitas</button></div>`;
function contactVia(c, ch) {
  lastCh[c.id] = ch;
  if (ch === 'wa') { const n = waNumber(c.phone), m = suggestedMessage(c); window.open('https://wa.me/' + n + (m ? '?text=' + encodeURIComponent(m) : ''), '_blank', 'noopener'); }
  else if (ch === 'call') openLink('tel:' + (c.phone || '').replace(/[^\d+]/g, ''));
  else if (ch === 'mail') openLink('mailto:' + c.email);
  if (canEditC(c)) { openOutcome = c.id; renderHoy(); toast('Cuando acabes, registra el resultado.'); }
}
function addContact(c, type, text) {
  c.contacts.unshift({ id: uid(), date: today(), type, text });
  c.contacts.sort((a, b) => b.date.localeCompare(a.date));
}
async function outcome(c, o) {
  const ch = lastCh[c.id] || channelFor(c) || 'call', type = CH[ch][1];
  if (o === 'si') { addContact(c, type, 'Hablado: interesado'); if (c.status === 'prospecto') c.status = 'contactado'; c.nextDate = ymd(3); c.nextText = 'Enviar propuesta o ejemplos'; }
  else if (o === 'nada') { addContact(c, type, 'No contesta'); c.nextDate = ymd(2); c.nextText = 'Volver a intentarlo'; }
  else if (o === 'luego') { addContact(c, type, 'Pide que se le contacte más adelante'); if (c.status === 'prospecto') c.status = 'contactado'; c.nextDate = ymd(7); c.nextText = 'Retomar'; }
  else if (o === 'no') {
    if (!(await ask(`¿Marcar «${c.name}» como perdido? Quedará en el historial.`))) return;
    addContact(c, type, 'No le interesa'); setStatus(c, 'perdido'); c.nextDate = ''; c.nextText = '';
  }
  touch(c); openOutcome = null; delete lastCh[c.id]; render(); toast('Resultado registrado');
}
function snooze(c, n) { c.nextDate = ymd(n); if (!c.nextText) c.nextText = 'Retomar'; touch(c); render(); toast(`Pospuesto ${n === 1 ? 'a mañana' : `${n} días`}`); }

/* ---------- pantalla ---------- */
const HOY_GROUPS = [
  ['cobros', 'Cobros'], ['vencidas', 'Acciones vencidas'], ['hoy', 'Para hoy'], ['renovaciones', 'Renovaciones próximas'],
  ['seguimientos', 'Seguimientos sin fecha'], ['mantenimiento', 'Mantenimiento por ofrecer'], ['nuevos', 'Contactos nuevos'],
];
function reason(it) {
  const c = it.c;
  switch (it.kind) {
    case 'accion': return `${it.d < 0 ? `<b class="late">Vencida hace ${plural(-it.d, 'día', 'días')}</b>` : '<b>Hoy</b>'} · ${esc(c.nextText || 'Sin descripción')}`;
    case 'seguimiento': return `Sin acción programada · último contacto hace ${plural(it.since, 'día', 'días')}`;
    case 'nuevo': return `Primer contacto · ${esc(leadScore(c).parts.filter((p) => p[1] >= 20).map((p) => p[0]).join(', ') || 'prospecto')}`;
    case 'cobro': return `${esc(it.pay.concept || 'Cobro')} · <b>${money(it.pay.amount)}</b> · ${it.d < 0 ? `<b class="late">vencido hace ${plural(-it.d, 'día', 'días')}</b>` : it.d === 0 ? '<b>vence hoy</b>' : `vence en ${plural(it.d, 'día', 'días')}`}`;
    case 'renovacion': return `Renueva el ${it.label}: ${it.d < 0 ? `<b class="late">caducó hace ${plural(-it.d, 'día', 'días')}</b>` : it.d === 0 ? '<b>hoy</b>' : `en ${plural(it.d, 'día', 'días')}`}`;
    case 'upsell': return `Web publicada hace ${plural(it.since, 'día', 'días')} y sin plan de mantenimiento`;
    default: return '';
  }
}
function actions(it) {
  const c = it.c, id = esc(c.id), edit = canEditC(c), open = `<button class="btn sm" data-h="open" data-id="${id}">Abrir ficha</button>`;
  if (it.kind === 'cobro') return edit ? `<button class="btn primary sm" data-h="paid" data-id="${id}" data-pay="${esc(it.pay.id)}">Marcar cobrado</button>${open}` : open;
  if (it.kind === 'renovacion') return edit ? `<button class="btn primary sm" data-h="renew" data-id="${id}" data-field="${it.field}">Renovada (+1 año)</button>${open}` : open;
  if (it.kind === 'upsell') return edit ? `<button class="btn primary sm" data-h="offer" data-id="${id}">Ofrecer mantenimiento</button><button class="btn sm" data-h="decline" data-id="${id}">No ofrecer</button>${open}` : open;
  const pref = channelFor(c), pk = phoneKind(c.phone), btns = [];
  if (pref) btns.push(`<button class="btn primary sm" data-h="ch" data-id="${id}" data-ch="${pref}">${CH[pref][0]}</button>`);
  if (c.phone && pref !== 'call') btns.push(`<button class="btn sm" data-h="ch" data-id="${id}" data-ch="call">${CH.call[0]}</button>`);
  if (pk === 'fijo') btns.push('<span class="chip" title="WhatsApp no suele funcionar en un fijo">☎ Fijo</span>');
  if (c.email && pref !== 'mail') btns.push(`<button class="btn sm" data-h="ch" data-id="${id}" data-ch="mail">${CH.mail[0]}</button>`);
  if (!btns.length) btns.push('<span class="sub">Sin teléfono ni email: complétalo en la ficha</span>');
  if (edit) btns.push(`<button class="btn sm" data-h="res" data-id="${id}">Registrar resultado</button>`);
  const snz = edit ? `<span class="snz">Posponer <button class="btn sm" data-h="snz" data-id="${id}" data-n="1">1 día</button><button class="btn sm" data-h="snz" data-id="${id}" data-n="3">3 días</button><button class="btn sm" data-h="snz" data-id="${id}" data-n="7">1 semana</button></span>` : '';
  const outs = edit && openOutcome === c.id ? `<div class="outs"><span class="sub">¿Cómo ha ido?</span>
    <button class="btn sm" data-h="out" data-id="${id}" data-o="si">✓ Interesado</button><button class="btn sm" data-h="out" data-id="${id}" data-o="nada">No contesta</button>
    <button class="btn sm" data-h="out" data-id="${id}" data-o="luego">Más adelante</button><button class="btn sm danger" data-h="out" data-id="${id}" data-o="no">No le interesa</button></div>` : '';
  return btns.join('') + snz + open + outs;
}
function taskCard(it) {
  const c = it.c;
  return `<div class="tk ${it.urgent ? 'tk-urgent' : ''}"><div class="tk-h"><div class="tk-n"><b>${esc(c.name)}</b>${c.noContact ? ' <span class="nc">🚫</span>' : ''}<span class="sub">${esc(c.type || c.address || '')}</span></div>
    ${isOpen(c) ? leadBadge(c) : ''}${badge(c.status)}</div><p class="tk-r">${reason(it)}</p><div class="tk-a">${actions(it)}</div></div>`;
}
function renderHoy() {
  const el = $('#v-hoy');
  if (hoyTab === 'ruta' && typeof renderRuta === 'function') { renderRuta(el); return; }
  const { G, goal, done, pending, candidates } = buildTasks();
  const total = HOY_GROUPS.reduce((n, [k]) => n + G[k].length, 0), pct = Math.min(100, Math.round((done / goal) * 100));
  el.innerHTML = `<header class="head"><div><h1>Hoy</h1><p class="sub">Lo que toca, por orden de prioridad.</p></div></header>${hoyTabs('cola')}
    <div class="card goalcard"><div class="goalrow"><b>Contactos de hoy${cloud && can('clients.view_all') ? ' (todo el equipo)' : ''}</b><span><b>${done}</b> / ${goal}</span></div>
      <div class="pbar" role="progressbar" aria-valuenow="${done}" aria-valuemin="0" aria-valuemax="${goal}"><i style="width:${pct}%"></i></div>
      <div class="goalctl"><span class="sub">Objetivo diario</span><button class="btn sm" data-h="goal" data-n="-1" aria-label="Bajar el objetivo">−</button><b>${goal}</b><button class="btn sm" data-h="goal" data-n="1" aria-label="Subir el objetivo">+</button></div></div>
    ${total ? HOY_GROUPS.filter(([k]) => G[k].length).map(([k, title]) => `<section class="hg"><h2>${title} <span class="cnt">${G[k].length}</span></h2>${G[k].map(taskCard).join('')}</section>`).join('')
      : `<div class="card empty">${data.clients.length ? 'No hay nada pendiente por ahora.' : 'Aún no tienes clientes.'} ${candidates ? 'Sube el objetivo diario para ver más prospectos.' : 'Añade clientes con «+ Nuevo cliente»' + (can('search.use') ? ' o encuentra más en Buscar.' : '.')}</div>`}
    ${total && !G.nuevos.length && pending >= goal - done ? '<p class="sub" style="text-align:center">Con lo pendiente ya cubres el objetivo de hoy.</p>' : ''}`;
}
$('#v-hoy').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-h]'); if (!b) return;
  if (b.dataset.h === 'tab') { hoyTab = b.dataset.t; renderHoy(); return; }
  if (b.dataset.h === 'goal') { setGoal(getGoal() + +b.dataset.n); renderHoy(); return; }
  const c = byId(b.dataset.id); if (!c) return;
  const edit = canEditC(c);
  switch (b.dataset.h) {
    case 'open': openClient(c.id); break;
    case 'ch': if (c.noContact && !(await ask(`«${c.name}» está marcado como «No contactar». ¿Contactar igualmente?`))) break; contactVia(c, b.dataset.ch); break;
    case 'res': openOutcome = openOutcome === c.id ? null : c.id; renderHoy(); break;
    case 'out': if (edit) await outcome(c, b.dataset.o); break;
    case 'snz': if (edit) snooze(c, +b.dataset.n); break;
    case 'paid': { const p = ((c.project && c.project.payments) || []).find((x) => x.id === b.dataset.pay); if (edit && p) { p.paidAt = today(); touch(c); render(); toast('Cobro marcado como cobrado'); } break; }
    case 'renew': { const f = b.dataset.field; if (edit && c.care && c.care[f]) { const d = new Date(c.care[f] + 'T12:00:00'); d.setFullYear(d.getFullYear() + 1); c.care[f] = d.toISOString().slice(0, 10); touch(c); render(); toast('Renovación anotada: un año más'); } break; }
    case 'offer': openClient(c.id); setTimeout(() => { const s = document.getElementById('care-card'); if (s) s.scrollIntoView({ block: 'start' }); }, 50); break;
    case 'decline': if (edit) { c.care = { active: false, declined: true }; touch(c); render(); toast('No se volverá a sugerir'); } break;
  }
});
