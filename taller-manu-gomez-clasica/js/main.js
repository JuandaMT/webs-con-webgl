/* Talleres Manu Gómez · JS mínimo: menú móvil, cabecera, horario y formulario de cita. */

/* ===== Horario (editar aquí y en el HTML) ===== */
// día de la semana (0 = domingo) -> [apertura, cierre] en minutos desde medianoche
const HORARIO = { 1: [510, 1170], 2: [510, 1170], 3: [510, 1170], 4: [510, 1170], 5: [510, 1170], 6: [540, 780] };
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const hhmm = m => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;

function estadoTaller(now = new Date()) {
  const d = now.getDay(), min = now.getHours() * 60 + now.getMinutes(), h = HORARIO[d];
  if (h && min >= h[0] && min < h[1]) return { abierto: true, txt: `Abierto ahora · cierra a las ${hhmm(h[1])}` };
  if (h && min < h[0]) return { abierto: false, txt: `Cerrado · abre hoy a las ${hhmm(h[0])}` };
  for (let i = 1; i <= 7; i++) {
    const nd = (d + i) % 7;
    if (HORARIO[nd]) return { abierto: false, txt: `Cerrado · abre ${i === 1 ? 'mañana' : 'el ' + DIAS[nd]} a las ${hhmm(HORARIO[nd][0])}` };
  }
}
const est = estadoTaller(), estEl = document.getElementById('estado');
estEl.textContent = est.txt; estEl.classList.toggle('abierto', est.abierto);
document.querySelector(`.hours tr[data-d="${new Date().getDay()}"]`)?.classList.add('hoy');
document.getElementById('year').textContent = new Date().getFullYear();

/* ===== Menú móvil ===== */
const nav = document.getElementById('nav'), menuBtn = document.getElementById('menu-btn');
const setMenu = open => { nav.classList.toggle('open', open); menuBtn.setAttribute('aria-expanded', open); menuBtn.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú'); };
menuBtn.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
nav.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false); });
addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });

/* ===== Línea bajo la cabecera al hacer scroll ===== */
const header = document.getElementById('header');
const onScroll = () => header.classList.toggle('scrolled', scrollY > 8);
addEventListener('scroll', onScroll, { passive: true }); onScroll();

/* ===== Formulario de cita ===== */
// URL que reciba un POST JSON (Formspree, Netlify Forms, tu API…). Vacío = demo: no se envía nada.
const FORM_ENDPOINT = '';
const form = document.getElementById('cita'), msg = document.getElementById('b-msg');
const pad = n => String(n).padStart(2, '0'), hoy = new Date();
form.fecha.min = `${hoy.getFullYear()}-${pad(hoy.getMonth() + 1)}-${pad(hoy.getDate())}`;

const limpiarFecha = () => { form.fecha.setCustomValidity(''); form.franja.setCustomValidity(''); };
form.fecha.addEventListener('input', limpiarFecha);
form.franja.addEventListener('input', limpiarFecha);

form.addEventListener('submit', async e => {
  e.preventDefault(); msg.textContent = '';
  if (form.web.value) return;                                   // campo trampa para bots
  const dia = form.fecha.value ? new Date(form.fecha.value + 'T12:00').getDay() : -1;
  form.fecha.setCustomValidity(dia === 0 ? 'Los domingos estamos cerrados' : '');
  form.franja.setCustomValidity(dia === 6 && form.franja.value === 'tarde' ? 'Los sábados solo abrimos por la mañana' : '');
  if (!form.checkValidity()) { form.reportValidity(); return; }

  const data = Object.fromEntries(new FormData(form)); delete data.web;
  const btn = form.querySelector('.send'); btn.disabled = true; btn.textContent = 'Enviando…';
  try {
    if (FORM_ENDPOINT) {
      const r = await fetch(FORM_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(data) });
      if (!r.ok) throw new Error(r.status);
    } else {
      await new Promise(r => setTimeout(r, 500));
    }
    document.getElementById('ok-nombre').textContent = data.nombre.split(' ')[0];
    document.getElementById('ok-tel').textContent = data.telefono;
    document.getElementById('ok-demo').textContent = FORM_ENDPOINT ? '' : 'Web de demostración: la solicitud no se ha enviado a ningún sitio.';
    form.classList.add('done');
    form.querySelector('.ok h2').setAttribute('tabindex', '-1'); form.querySelector('.ok h2').focus();
  } catch {
    msg.textContent = 'No se ha podido enviar. Llámanos al 600 000 000 o inténtalo de nuevo en un momento.';
  }
  btn.disabled = false; btn.textContent = 'Enviar solicitud';
});
document.getElementById('b-new').addEventListener('click', () => { form.reset(); form.classList.remove('done'); form.nombre.focus(); });
