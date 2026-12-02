'use strict';
/* Después de vender: proyecto de entrega (etapas, lo que falta del cliente, cobros) y plan de mantenimiento
   (cuota mensual, renovaciones de dominio y hosting). Se carga después de app.js y hoy.js. */

const STAGES = [['briefing', 'Briefing'], ['diseno', 'Diseño'], ['revision', 'Revisión del cliente'], ['publicada', 'Publicada']];
const STAGE_LABEL = Object.fromEntries(STAGES);
const DEFAULT_PENDING = ['Logo', 'Fotos del local y del equipo', 'Horario, teléfono y dirección', 'Textos y servicios', 'Redes sociales y enlaces'];
const sumAmounts = (list) => list.reduce((a, x) => a + (+x.amount || 0), 0);

function startProject(c) {
  c.project = { stage: 'briefing', startedAt: today(), dueDate: '', liveAt: '', pending: DEFAULT_PENDING.map((text) => ({ id: uid(), text, done: false })), payments: [] };
  return c.project;
}
function setStage(c, stage) {
  const pj = c.project || startProject(c);
  pj.stage = stage;
  if (stage === 'publicada') { if (!pj.liveAt) pj.liveAt = today(); } else pj.liveAt = ''; // «publicada el» solo tiene sentido en esa etapa
  touch(c);
}
const projectStats = (c) => {
  const pj = c.project || { pending: [], payments: [] }, t = today(), pays = pj.payments || [];
  return {
    done: (pj.pending || []).filter((x) => x.done).length, total: (pj.pending || []).length,
    paid: sumAmounts(pays.filter((x) => x.paidAt)), due: sumAmounts(pays), late: pays.filter((x) => !x.paidAt && x.dueDate && x.dueDate < t).length,
  };
};

/* ---------- ficha: proyecto y mantenimiento ---------- */
function projectSection(c) {
  if (c.status !== 'ganado' && !c.project) return '';
  const dis = canEditC(c) ? '' : 'disabled', pj = c.project;
  if (!pj) return `<div class="card sec" id="project-card"><h2>Proyecto de entrega</h2><p class="sub">Aún no hay proyecto: empieza uno para seguir las etapas, lo que falta del cliente y los cobros.</p><button type="button" class="btn primary sm" data-pj="start" ${dis}>Empezar proyecto</button></div>`;
  const st = projectStats(c), t = today();
  const pays = (pj.payments || []).map((p) => {
    const od = !p.paidAt && p.dueDate && p.dueDate < t;
    return `<div class="pay ${od ? 'od' : ''}"><b>${esc(p.concept || 'Cobro')}</b><span>${money(p.amount)}</span><span class="sub">${p.dueDate ? 'vence ' + fdate(p.dueDate) : 'sin fecha'}</span>
      <label class="chk"><input type="checkbox" data-pj-paid="${esc(p.id)}" ${p.paidAt ? 'checked' : ''} ${dis}> Cobrado${p.paidAt ? ' el ' + fdate(p.paidAt) : ''}</label>
      <button type="button" class="btn sm" data-pj="pay-del" data-id="${esc(p.id)}" aria-label="Quitar el cobro" ${dis}>✕</button></div>`;
  }).join('');
  return `<div class="card sec" id="project-card"><h2>Proyecto de entrega</h2>
    <div class="pipe stages">${STAGES.map(([k, l]) => `<button type="button" data-stage="${k}" class="${pj.stage === k ? 'on' : ''}" ${dis}>${l}</button>`).join('')}</div>
    <div class="f" style="margin-top:12px"><div><label for="pj-due">Entrega prevista</label><input id="pj-due" type="date" data-pj-f="dueDate" value="${esc(pj.dueDate || '')}" ${dis}></div>
      <div><label for="pj-live">Publicada el</label><input id="pj-live" type="date" data-pj-f="liveAt" value="${esc(pj.liveAt || '')}" ${dis}></div></div>
    <h3 class="h3">Pendiente del cliente <small>${st.done}/${st.total}</small></h3>
    <div>${(pj.pending || []).map((x) => `<div class="pi"><label class="chk"><input type="checkbox" data-pj-pend="${esc(x.id)}" ${x.done ? 'checked' : ''} ${dis}> <span class="${x.done ? 'done' : ''}">${esc(x.text)}</span></label>
      <button type="button" class="btn sm" data-pj="pend-del" data-id="${esc(x.id)}" aria-label="Quitar" ${dis}>✕</button></div>`).join('') || '<p class="sub">Nada pendiente.</p>'}</div>
    <div class="addrow"><input id="pj-pend-text" placeholder="Qué falta (ej. logo en vector)" maxlength="120" ${dis}><button type="button" class="btn sm" data-pj="pend-add" ${dis}>Añadir</button></div>
    <h3 class="h3">Cobros <small>${money(st.paid, true)} cobrados de ${money(st.due, true)}${st.late ? ` · <b class="late">${st.late} vencido${st.late > 1 ? 's' : ''}</b>` : ''}</small></h3>
    <div>${pays || '<p class="sub">Sin cobros anotados.</p>'}</div>
    <div class="addrow pay-add"><input id="pj-pay-concept" placeholder="Concepto (ej. Señal)" maxlength="80" ${dis}><input id="pj-pay-amount" type="number" min="0" step="any" placeholder="Importe" ${dis}><input id="pj-pay-due" type="date" aria-label="Vence" ${dis}>
      <button type="button" class="btn sm" data-pj="pay-add" ${dis}>Añadir cobro</button>${!(pj.payments || []).length && +c.price > 0 ? `<button type="button" class="btn sm primary" data-pj="pay-split" ${dis}>Crear señal y resto (50/50)</button>` : ''}</div></div>`;
}
function careSection(c) {
  if (c.status !== 'ganado' && !c.care) return '';
  const dis = canEditC(c) ? '' : 'disabled', ca = c.care;
  if (ca && ca.declined && !ca.active) return `<div class="card sec" id="care-card"><h2>Mantenimiento</h2><p class="sub">Rechazó el plan de mantenimiento.</p><button type="button" class="btn sm" data-pj="care-reoffer" ${dis}>Volver a ofrecerlo</button></div>`;
  if (!ca) return `<div class="card sec" id="care-card"><h2>Mantenimiento</h2><p class="sub">Sin plan de mantenimiento: la cuota mensual y las renovaciones de dominio y hosting son ingresos que se repiten.</p>
    <button type="button" class="btn primary sm" data-pj="care-on" ${dis}>Activar plan</button> <button type="button" class="btn sm" data-pj="care-no" ${dis}>No lo quiere</button></div>`;
  const yearly = (+ca.domainCost || 0) + (+ca.hostingCost || 0), t = today();
  const next = [['dominio', ca.domainRenews], ['hosting', ca.hostingRenews]].filter(([, d]) => d).sort((a, b) => a[1].localeCompare(b[1]))[0];
  const inp = (key, label, type = 'text', extra = '') => `<div><label for="cf-${key}">${label}</label><input id="cf-${key}" data-cf="${key}" data-t="${type === 'number' ? 'num' : type}" type="${type}" ${type === 'number' ? 'min="0" step="any"' : ''} value="${esc(ca[key] ?? '')}" ${extra} ${dis}></div>`;
  return `<div class="card sec" id="care-card"><h2>Mantenimiento</h2>
    <label class="chk" for="cf-active"><input id="cf-active" type="checkbox" data-cf="active" ${ca.active ? 'checked' : ''} ${dis}> Plan de mantenimiento activo</label>
    <div class="f" style="margin-top:10px">${inp('monthly', 'Cuota mensual (€)', 'number')}${inp('domainName', 'Dominio')}${inp('domainRenews', 'El dominio se renueva el', 'date')}${inp('domainCost', 'Coste anual del dominio (€)', 'number')}
      ${inp('hostingRenews', 'El hosting se renueva el', 'date')}${inp('hostingCost', 'Coste anual del hosting (€)', 'number')}</div>
    <p class="sub" style="font-size:13px;margin:10px 0 0">${ca.active && +ca.monthly ? `<b>${money(ca.monthly)}/mes</b> (${money(ca.monthly * 12)} al año)` : 'Sin cuota mensual'} · renovaciones: ${yearly ? money(yearly) + ' al año' : 'sin costes anotados'}${next ? ` · próxima: ${next[0]} el ${fdate(next[1])}${next[1] < t ? ' <b class="late">(caducada)</b>' : ''}` : ''}</p></div>`;
}
// Los cambios de la ficha de proyecto y mantenimiento llegan por sus propios atributos (data-pj…, data-stage, data-cf).
$('#drawer').addEventListener('click', (e) => {
  const c = byId(openId); if (!c || !canEditC(c)) return;
  const st = e.target.closest('[data-stage]');
  if (st) { setStage(c, st.dataset.stage); openClient(c.id); return; }
  const b = e.target.closest('[data-pj]'); if (!b) return;
  const pj = c.project, id = b.dataset.id;
  switch (b.dataset.pj) {
    case 'start': startProject(c); break;
    case 'pend-add': { const t = $('#pj-pend-text').value.trim(); if (!t) { $('#pj-pend-text').focus(); return; } pj.pending.push({ id: uid(), text: t, done: false }); break; }
    case 'pend-del': pj.pending = pj.pending.filter((x) => x.id !== id); break;
    case 'pay-add': {
      const concept = $('#pj-pay-concept').value.trim(), amount = $('#pj-pay-amount').value;
      if (!concept && amount === '') { $('#pj-pay-concept').focus(); return; }
      pj.payments.push({ id: uid(), concept: concept || 'Cobro', amount: amount === '' ? null : Math.max(0, +amount), dueDate: $('#pj-pay-due').value || '', paidAt: '' }); break;
    }
    case 'pay-del': pj.payments = pj.payments.filter((x) => x.id !== id); break;
    case 'pay-split': {
      const half = Math.round((+c.price / 2) * 100) / 100;
      pj.payments.push({ id: uid(), concept: 'Señal (50%)', amount: half, dueDate: today(), paidAt: '' }, { id: uid(), concept: 'Resto (50%)', amount: Math.round((+c.price - half) * 100) / 100, dueDate: pj.dueDate || ymd(30), paidAt: '' }); break;
    }
    case 'care-on': c.care = { active: true, monthly: null, domainName: '', domainRenews: '', domainCost: null, hostingRenews: '', hostingCost: null }; break;
    case 'care-no': c.care = { active: false, declined: true }; break;
    case 'care-reoffer': c.care = null; break;
    default: return;
  }
  touch(c); openClient(c.id);
});
$('#drawer').addEventListener('change', (e) => {
  const c = byId(openId); if (!c || !canEditC(c)) return;
  const pf = e.target.closest('[data-pj-f]'), pp = e.target.closest('[data-pj-pend]'), pd = e.target.closest('[data-pj-paid]'), cf = e.target.closest('[data-cf]');
  if (pf && c.project) { c.project[pf.dataset.pjF] = pf.value; }
  else if (pp && c.project) { const x = c.project.pending.find((y) => y.id === pp.dataset.pjPend); if (x) x.done = pp.checked; }
  else if (pd && c.project) { const x = c.project.payments.find((y) => y.id === pd.dataset.pjPaid); if (x) x.paidAt = pd.checked ? today() : ''; }
  else if (cf) {
    if (!c.care) c.care = { active: true };
    const k = cf.dataset.cf; c.care[k] = k === 'active' ? cf.checked : cf.dataset.t === 'num' ? (cf.value === '' ? null : Math.max(0, +cf.value)) : cf.value;
    if (k === 'active') c.care.declined = false;
  } else return;
  touch(c); openClient(c.id);
});

/* ---------- Panel: proyectos en curso, ingresos recurrentes y cobros ---------- */
function projectsCard() {
  const rows = data.clients.filter((c) => c.project && c.project.stage !== 'publicada').sort((a, b) => (a.project.dueDate || '9999').localeCompare(b.project.dueDate || '9999'));
  if (!rows.length) return '';
  const t = today();
  return `<div class="card tbl" style="margin-top:16px"><div class="cardhead"><h2>Proyectos en curso</h2></div><table><thead><tr><th>Cliente</th><th>Etapa</th><th>Pendiente</th><th class="hide-m">Entrega</th><th class="hide-m">Cobrado</th></tr></thead><tbody>
    ${rows.map((c) => { const s = projectStats(c), pj = c.project; return `<tr class="row" data-open="${esc(c.id)}"><td class="nm"><b>${esc(c.name)}</b><span>${esc(c.type || '')}</span></td><td>${esc(STAGE_LABEL[pj.stage] || pj.stage)}</td>
      <td>${s.total ? `${s.done}/${s.total}` : '—'}</td><td class="hide-m" ${pj.dueDate && pj.dueDate < t ? 'style="color:#dc2626"' : ''}>${pj.dueDate ? fdate(pj.dueDate) + (pj.dueDate < t ? ' · tarde' : '') : '—'}</td>
      <td class="hide-m">${s.due ? `${money(s.paid, true)} / ${money(s.due)}${s.late ? ' <b class="late">vencido</b>' : ''}` : '—'}</td></tr>`; }).join('')}</tbody></table></div>`;
}
function recurringInfo() {
  const t = today(), won = data.clients.filter((c) => c.status === 'ganado'), cares = data.clients.filter((c) => c.care && c.care.active);
  const mrr = cares.reduce((a, c) => a + (+c.care.monthly || 0), 0);
  const unpaid = []; data.clients.forEach((c) => ((c.project && c.project.payments) || []).forEach((p) => { if (!p.paidAt) unpaid.push({ c, p }); }));
  const unpaidTotal = sumAmounts(unpaid.map((x) => x.p)), lateTotal = sumAmounts(unpaid.filter((x) => x.p.dueDate && x.p.dueDate < t).map((x) => x.p));
  const horizon = ymd(60), renewals = [];
  cares.forEach((c) => [['dominio', 'domainRenews', 'domainCost'], ['hosting', 'hostingRenews', 'hostingCost']].forEach(([label, f, cost]) => { if (c.care[f] && c.care[f] <= horizon) renewals.push({ c, label, date: c.care[f], cost: +c.care[cost] || 0 }); }));
  renewals.sort((a, b) => a.date.localeCompare(b.date));
  return { won, cares, mrr, unpaidTotal, lateTotal, unpaid, renewals };
}
function recurringCard() {
  const r = recurringInfo();
  if (!r.cares.length && !r.unpaid.length) return '';
  const t = today(), attach = r.won.length ? Math.round((r.cares.length / r.won.length) * 100) : 0;
  return `<div class="card" style="margin-top:16px"><h2>Ingresos recurrentes y cobros</h2>
    <div class="mini"><div><small>Recurrente al mes</small><b>${r.mrr ? money(r.mrr) : '—'}</b></div><div><small>Con plan de mantenimiento</small><b>${r.cares.length} de ${r.won.length}</b><span class="sub">${attach}% de los ganados</span></div>
      <div><small>Por cobrar</small><b>${r.unpaidTotal ? money(r.unpaidTotal) : '—'}</b>${r.lateTotal ? `<span class="late">${money(r.lateTotal)} vencido</span>` : ''}</div></div>
    ${r.renewals.length ? `<h3 class="h3">Renovaciones en los próximos 60 días</h3><div class="tbl"><table><tbody>${r.renewals.map((x) => `<tr class="row" data-open="${esc(x.c.id)}"><td><b>${esc(x.c.name)}</b></td><td>${x.label}</td><td ${x.date < t ? 'style="color:#dc2626"' : ''}>${fdate(x.date)}${x.date < t ? ' · caducada' : ''}</td><td>${x.cost ? money(x.cost) : '—'}</td></tr>`).join('')}</tbody></table></div>` : ''}</div>`;
}

/* ---------- Clientes → Proyectos (tablero por etapa) ---------- */
function renderProyectos(body, list) {
  const won = list.filter((c) => c.status === 'ganado'), t = today();
  if (!won.length) { body.innerHTML = '<div class="card empty">Aquí aparecen los clientes ganados con su proyecto de entrega. Cuando ganes uno, empieza en «Briefing».</div>'; return; }
  const cols = [['', 'Sin empezar'], ...STAGES];
  body.innerHTML = `<div class="board five">${cols.map(([k, l]) => {
    const col = won.filter((c) => (c.project ? c.project.stage : '') === k);
    return `<div class="col"><h3><span>${l}</span><span>${col.length}</span></h3>${col.map((c) => {
      const s = projectStats(c), pj = c.project, ed = canEditC(c);
      return `<div class="tile"><div data-open="${esc(c.id)}" class="tile-main"><b>${esc(c.name)}</b><span>${esc(c.type || c.address || '')}</span>
        ${pj && s.total ? `<span>Pendiente del cliente ${s.done}/${s.total}</span>` : ''}${pj && pj.dueDate ? `<div class="nx ${pj.dueDate < t && k !== 'publicada' ? 'late' : ''}">📅 Entrega ${fdate(pj.dueDate)}</div>` : ''}
        ${s.due ? `<span>Cobrado ${money(s.paid, true)} / ${money(s.due)}${s.late ? ' · <b class="late">vencido</b>' : ''}</span>` : ''}${c.care && c.care.active ? '<span>🔧 Mantenimiento</span>' : ''}</div>
        <select data-stage-sel="${esc(c.id)}" aria-label="Etapa de ${esc(c.name)}" ${ed ? '' : 'disabled'}>${cols.filter(([x]) => x).map(([x, y]) => `<option value="${x}" ${k === x ? 'selected' : ''}>${y}</option>`).join('')}${k === '' ? '<option value="" selected>Sin empezar</option>' : ''}</select></div>`;
    }).join('')}</div>`;
  }).join('')}</div>`;
  body.querySelectorAll('[data-stage-sel]').forEach((sel) => { sel.onchange = () => { const c = byId(sel.dataset.stageSel); if (c && canEditC(c) && sel.value) { setStage(c, sel.value); renderClientesBody(); } }; });
}
