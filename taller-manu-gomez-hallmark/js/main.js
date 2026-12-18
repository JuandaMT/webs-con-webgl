/* Talleres Manu Gómez · versión Hallmark: estado abierto/cerrado, días de cita, filtro de servicios,
   panel fijo del taller, barra de cita y formulario. Sin dependencias. */

/* ===== Horario (editar aquí y en el HTML) =====
   día de la semana (0 = domingo) -> [apertura, cierre] en minutos desde medianoche */
const HORARIO = { 1: [510, 1170], 2: [510, 1170], 3: [510, 1170], 4: [510, 1170], 5: [510, 1170], 6: [540, 780] };
const CORTE = 840; // 14:00, separa mañana y tarde
// Festivos nacionales de fecha fija (MM-DD). Añade aquí los locales y autonómicos del taller.
const FESTIVOS = ['01-01', '01-06', '05-01', '08-15', '10-12', '11-01', '12-06', '12-08', '12-25'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const DIAS_C = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const hhmm = m => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const now = new Date();
const festivo = d => FESTIVOS.includes(`${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
const horarioDe = d => festivo(d) ? null : HORARIO[d.getDay()] || null;

/* ===== Estado en la cabecera y en la barra ===== */
function estado(t = now) {
  const min = t.getHours() * 60 + t.getMinutes(), h = horarioDe(t);
  if (h && min >= h[0] && min < h[1]) return { open: true, txt: `Abierto, cierra a las ${hhmm(h[1])}` };
  if (h && min < h[0]) return { open: false, txt: `Cerrado, abre hoy a las ${hhmm(h[0])}` };
  for (let i = 1; i <= 14; i++) {
    const nd = addDays(t, i), nh = horarioDe(nd);
    if (nh) return { open: false, txt: `Cerrado, abre ${i === 1 ? 'mañana' : 'el ' + DIAS[nd.getDay()]} a las ${hhmm(nh[0])}` };
  }
}
const est = estado();
const estEl = document.getElementById('estado');
estEl.textContent = est.txt;
estEl.classList.toggle('tag--in', est.open);
document.getElementById('bar-state').textContent = est.open ? `${est.txt}. Pide cita y te llamamos.` : `${est.txt}. Deja tu cita y te llamamos.`;

/* ===== Próximos días con hueco: salen del horario, no de una lista escrita a mano ===== */
const franjasDe = d => {
  const h = horarioDe(d); if (!h) return [];
  const f = [];
  if (h[0] < CORTE) f.push({ v: 'manana', txt: `${hhmm(h[0])} a ${hhmm(Math.min(h[1], CORTE))}` });
  if (h[1] > CORTE) f.push({ v: 'tarde', txt: `${hhmm(Math.max(h[0], CORTE))} a ${hhmm(h[1])}` });
  return f;
};
const proximos = [];
// Desde mañana (hoy ya no da tiempo a llamar y confirmar), los seis próximos días abiertos.
for (let i = 1; proximos.length < 6 && i < 21; i++) { const d = addDays(now, i); if (horarioDe(d)) proximos.push(d); }

const daysEl = document.getElementById('days');
daysEl.innerHTML = proximos.map((d, i) => {
  const rel = iso(d) === iso(addDays(now, 1)) ? '<small>Mañana</small>' : '';
  return `<input type="radio" name="h-dia" id="d${i}" value="${iso(d)}"${i === 0 ? ' checked' : ''}>` +
    `<label for="d${i}"><span>${DIAS_C[d.getDay()]}</span><b>${d.getDate()}</b>${rel || `<span>${MESES[d.getMonth()]}</span>`}</label>`;
}).join('');

const counter = document.getElementById('counter');
const pickEl = document.getElementById('pick');
function syncCounter() {
  const dv = counter.querySelector('input[name="h-dia"]:checked')?.value; if (!dv) return;
  const d = new Date(dv + 'T12:00');
  const fr = franjasDe(d);
  ['manana', 'tarde'].forEach(v => {
    const inp = document.getElementById('f-' + v), f = fr.find(x => x.v === v);
    inp.disabled = !f;
    document.getElementById(`f-${v}-h`).textContent = f ? f.txt : 'Cerrado';
  });
  const sel = counter.querySelector('input[name="h-franja"]:checked');
  if (!sel || sel.disabled) { const first = counter.querySelector('input[name="h-franja"]:not(:disabled)'); if (first) first.checked = true; }
  const fv = counter.querySelector('input[name="h-franja"]:checked')?.value;
  pickEl.textContent = `${DIAS[d.getDay()][0].toUpperCase() + DIAS[d.getDay()].slice(1)} ${d.getDate()} de ${MESES[d.getMonth()]}, por la ${fv === 'tarde' ? 'tarde' : 'mañana'}.`;
}
counter.addEventListener('change', syncCounter);
syncCounter();

const form = document.getElementById('cita');
counter.addEventListener('submit', e => {
  e.preventDefault();
  form.fecha.value = counter.querySelector('input[name="h-dia"]:checked').value;
  form.franja.value = counter.querySelector('input[name="h-franja"]:checked').value;
  form.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  form.nombre.focus({ preventScroll: true });
});

/* ===== Semana en el horario: los próximos siete días, hoy marcado ===== */
const week = document.getElementById('week');
week.innerHTML = Array.from({ length: 7 }, (_, i) => {
  const d = addDays(now, i), h = horarioDe(d);
  const name = i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : DIAS[d.getDay()][0].toUpperCase() + DIAS[d.getDay()].slice(1);
  const cls = [i === 0 ? 'is-today' : '', h ? '' : 'is-closed'].join(' ').trim();
  const tag = i === 0 && est.open ? '<i class="tag tag--in">Abierto</i>' : '';
  return `<tr${cls ? ` class="${cls}"` : ''}><th scope="row">${name}, ${d.getDate()} de ${MESES[d.getMonth()]}</th><td>${h ? `${hhmm(h[0])} a ${hhmm(h[1])}` : festivo(d) ? 'Festivo, cerrado' : 'Cerrado'}${tag}</td></tr>`;
}).join('');

/* ===== Filtro de servicios ===== */
const q = document.getElementById('q'), rows = [...document.querySelectorAll('#list li')], empty = document.getElementById('empty');
const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
q.addEventListener('input', () => {
  const t = norm(q.value.trim());
  let n = 0;
  rows.forEach(li => { const hit = !t || norm(li.textContent + ' ' + li.dataset.k).includes(t); li.hidden = !hit; n += hit; });
  empty.hidden = n > 0;
});

/* ===== Panel fijo del taller: la zona que se ve queda marcada ===== */
const zoneLinks = [...document.querySelectorAll('#zones a')];
const zio = new IntersectionObserver(es => es.forEach(e => {
  if (!e.isIntersecting) return;
  zoneLinks.forEach(a => a.setAttribute('aria-current', a.getAttribute('href') === '#' + e.target.id ? 'true' : 'false'));
}), { rootMargin: '-45% 0px -45% 0px' });
document.querySelectorAll('[data-zone]').forEach(f => zio.observe(f));

/* ===== Barra de cita: aparece al dejar la portada, se va al llegar al formulario ===== */
const bar = document.getElementById('bar');
const vis = { hero: true, form: false, footer: false };
const syncBar = () => {
  const on = !vis.hero && !vis.form && !vis.footer;
  bar.classList.toggle('is-on', on);
  bar.setAttribute('aria-hidden', String(!on));
  bar.querySelectorAll('a').forEach(a => a.tabIndex = on ? 0 : -1);
};
const watch = (el, key) => new IntersectionObserver(([e]) => { vis[key] = e.isIntersecting; syncBar(); }).observe(el);
watch(document.querySelector('.hero'), 'hero');
watch(form, 'form');
watch(document.querySelector('.footer'), 'footer');

/* ===== Formulario de cita =====
   data-endpoint en el <form>: una URL que acepte POST (Formspree, Netlify Forms, tu API).
   Vacío = sin conectar: no se finge un envío, se dice que no ha salido. */
const help = document.getElementById('b-help');
form.fecha.min = iso(now);
const limpiar = () => { form.fecha.setCustomValidity(''); form.franja.setCustomValidity(''); };
form.fecha.addEventListener('input', limpiar);
form.franja.addEventListener('input', limpiar);
form.addEventListener('submit', async e => {
  e.preventDefault();
  help.textContent = ''; help.classList.remove('is-error');
  if (form.web.value) return; // campo trampa para bots
  const fd = form.fecha.value ? new Date(form.fecha.value + 'T12:00') : null, dia = fd ? fd.getDay() : -1;
  form.fecha.setCustomValidity(dia === 0 ? 'Los domingos está cerrado.' : fd && festivo(fd) ? 'Ese día es festivo y está cerrado.' : '');
  form.franja.setCustomValidity(dia === 6 && form.franja.value === 'tarde' ? 'Los sábados solo abre por la mañana.' : '');
  [...form.elements].forEach(el => el.willValidate && el.setAttribute('aria-invalid', String(!el.checkValidity())));
  if (!form.checkValidity()) { form.reportValidity(); return; }

  if (!form.dataset.endpoint) {
    help.textContent = 'No se ha enviado: esta web es una demostración y el formulario aún no está conectado. Para pedir cita, llama al 600 000 000.';
    return;
  }
  const btn = form.querySelector('.booking__send');
  btn.disabled = true; btn.setAttribute('aria-busy', 'true');
  const data = Object.fromEntries(new FormData(form)); delete data.web;
  try {
    const r = await fetch(form.dataset.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(data) });
    if (!r.ok) throw new Error(r.status);
    help.textContent = `Recibido. Te llamamos al ${data.telefono} para confirmar.`;
    form.reset();
  } catch {
    help.textContent = 'No ha salido. Inténtalo en un minuto o llámanos.'; help.classList.add('is-error');
  }
  btn.disabled = false; btn.removeAttribute('aria-busy');
});
