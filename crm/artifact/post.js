/* Capa de adaptación para el artefacto. Se carga DESPUÉS de app.js: ajusta lo que depende del entorno
   (sin servidor, sin Google Maps, enlaces de contacto) y añade los datos de ejemplo. */
(() => {
  'use strict';
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const copy = (t) => { try { navigator.clipboard.writeText(t).catch(() => {}); } catch { /* sin portapapeles */ } };

  /* Enlaces: un <a target="_blank"> sí se abre desde un artefacto; window.open y tel:/mailto: no siempre. */
  const openA = (url) => { const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; document.body.appendChild(a); a.click(); a.remove(); };
  window.open = (url) => { openA(url); return null; };
  window.openLink = (url) => { // tel: y mailto: pueden no hacer nada aquí: se copia el dato y se muestra
    const val = decodeURIComponent(String(url).replace(/^(tel|mailto):/, '').split('?')[0]);
    openA(url); copy(val); toast(`Si no se abre, ya lo tienes copiado: ${val}`);
  };

  /* Textos que hablaban de un servidor, del buscador de Google Maps o de config.local.js. */
  const patch = (name, after) => { const orig = window[name]; window[name] = function (...a) { const r = orig.apply(this, a); after(); return r; }; };
  const REGIONS = ['EUR', 'USD', 'GBP', 'MXN', 'COP', 'ARS', 'CLP', 'PEN', 'BRL'];
  patch('renderAjustes', () => {
    const v = document.getElementById('v-ajustes');
    $$('p.sub', v).forEach((p) => {
      if (p.textContent.includes('crm/data/crm.json')) {
        p.innerHTML = (window.__crmStorage === 'db'
          ? 'Tus datos son <b>privados</b>: se guardan en tu cuenta de Claude y solo tú los ves.'
          : 'Tus datos se guardan <b>solo en este navegador</b>. Con una sesión de Claude y permiso para guardar, irían a tu cuenta.') + ` ${data.clients.length} clientes.`;
      }
    });
    const maps = $$('.card', v).find((c) => (c.querySelector('h2') || {}).textContent === 'Google Maps');
    if (maps) {
      maps.insertAdjacentHTML('beforebegin', `<div class="card" style="margin-top:16px"><h2>Moneda y teléfonos</h2>
        <div class="f" style="max-width:440px;margin-top:8px"><div><label for="rg-cur">Moneda de los precios</label><select id="rg-cur">${REGIONS.map((c) => `<option ${c === CFG.currency ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
        <div><label for="rg-pre">Prefijo de tu país (WhatsApp)</label><input id="rg-pre" inputmode="numeric" maxlength="4" value="${esc(CFG.phonePrefix || '')}" placeholder="34"></div></div>
        <p class="sub" style="font-size:13px">El prefijo se añade a los teléfonos que no empiezan por + o 00 (34 España, 52 México, 57 Colombia, 54 Argentina…).</p></div>`);
      maps.querySelector('p').innerHTML = 'El buscador de negocios con Google Maps no está disponible en esta versión compartida. Añade clientes con <b>+ Nuevo cliente</b> o importa un archivo JSON.';
    }
    const region = () => { CFG.currency = $('#rg-cur').value; CFG.phonePrefix = $('#rg-pre').value.replace(/\D/g, ''); data.region = { currency: CFG.currency, phonePrefix: CFG.phonePrefix }; save(); toast('Guardado'); };
    if ($('#rg-cur')) { $('#rg-cur').onchange = region; $('#rg-pre').onchange = region; }
  });
  patch('renderClientesBody', () => {
    const e = document.querySelector('#c-body .empty');
    if (e && e.textContent.includes('Usa')) e.innerHTML = 'Aún no tienes clientes. Añade uno con <b>+ Nuevo cliente</b> o carga los de ejemplo desde el aviso de arriba.';
  });

  /* Datos de ejemplo: así se ve qué hace cada pantalla sin tener que escribir nada. */
  const bar = document.getElementById('demo-bar');
  const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const EXAMPLES = [ // nombre, tipo, estado, precio, cierre (días), próxima acción (días, texto), web, origen
    ['Panadería La Espiga', 'Panadería', 'ganado', 450, -8, null, '', 'panadería en Valencia'],
    ['Panadería Pan de Oro', 'Panadería', 'ganado', 400, -45, null, '', 'panadería en Valencia'],
    ['Horno Viejo', 'Panadería', 'perdido', null, -66, null, '', 'panadería en Valencia'],
    ['Cafetería El Rincón', 'Cafetería', 'ganado', 420, -118, null, '', 'cafetería en Valencia'],
    ['Café Central', 'Cafetería', 'perdido', null, -15, null, 'https://www.facebook.com/cafecentral', 'cafetería en Valencia'],
    ['Bar Plaza', 'Cafetería', 'perdido', null, -52, null, '', 'cafetería en Valencia'],
    ['La Tertulia', 'Cafetería', 'contactado', null, null, [4, 'Mandar ejemplos de webs'], '', 'cafetería · zona del mapa'],
    ['Peluquería Estilo', 'Peluquería', 'ganado', 380, -24, null, '', 'peluquería · zona del mapa'],
    ['Peluquería Corte Fino', 'Peluquería', 'ganado', 350, -72, null, 'https://www.instagram.com/cortefino', 'peluquería · zona del mapa'],
    ['Tijeras de Plata', 'Peluquería', 'perdido', null, -90, null, '', 'peluquería · zona del mapa'],
    ['Barbería Navaja', 'Peluquería', 'propuesta', 500, null, [-1, 'Llamar para cerrar'], 'https://www.instagram.com/barberianavaja', 'peluquería · zona del mapa'],
    ['Joyería Brillante', 'Joyería', 'ganado', 900, -58, null, 'https://www.instagram.com/joyeriabrillante', 'joyería en Valencia'],
    ['Joyería Oro Viejo', 'Joyería', 'perdido', null, -33, null, 'https://joyeriaoroviejo.example', 'joyería en Valencia'],
    ['Floristería Margarita', 'Floristería', 'ganado', 350, -96, null, '', 'Manual'],
    ['Floristería Pétalos', 'Floristería', 'reunion', null, null, [0, 'Reunión a las 17:00'], '', 'Manual'],
    ['Clínica Dental Sol', 'Clínica dental', 'ganado', 1500, -38, null, 'https://clinicadentalsol.example', 'Manual'],
    ['Óptica Visión', 'Óptica', 'propuesta', 700, null, [2, 'Enviar el presupuesto final'], '', 'joyería en Valencia'],
    ['Veterinaria Patitas', 'Veterinaria', 'contactado', null, null, [-3, 'Volver a llamar'], '', 'Manual'],
    ['Restaurante La Brasa', 'Restaurante', 'prospecto', null, null, null, '', 'cafetería en Valencia'],
    ['Tienda de Mascotas Fido', 'Tienda de mascotas', 'prospecto', null, null, null, 'https://www.facebook.com/fidomascotas', 'Manual'],
    ['Academia Lingua', 'Academia de idiomas', 'prospecto', null, null, null, '', 'Manual'],
  ];
  // Proyectos y mantenimiento de algunos ejemplos: etapa, lo pendiente del cliente, cobros y plan de cuidado.
  const PROJ = {
    'Panadería La Espiga': { stage: 'publicada', live: -6, pending: [1, 1, 1], pay: [[300, -8, -8], [150, -6, -6]], care: { active: true, monthly: 25, dom: 200, domCost: 12, host: 120, hostCost: 48 } },
    'Panadería Pan de Oro': { stage: 'publicada', live: -40, pending: [1, 1, 1], pay: [[400, -45, -45]], care: { active: true, monthly: 30, dom: 9, domCost: 12, host: 300, hostCost: 48 } },
    'Cafetería El Rincón': { stage: 'publicada', live: -110, pending: [1, 1, 1], pay: [[420, -118, -118]], care: { declined: true } },
    'Peluquería Estilo': { stage: 'revision', pending: [1, 0, 1], pay: [[190, -24, -24], [190, -2, null]] },
    'Peluquería Corte Fino': { stage: 'publicada', live: -60, pending: [1, 1, 1], pay: [[350, -72, -72]] },
    'Joyería Brillante': { stage: 'diseno', pending: [1, 0, 0], pay: [[450, -58, -58], [450, 5, null]] },
    'Floristería Margarita': { stage: 'publicada', live: -90, pending: [1, 1, 1], pay: [[350, -96, -96]], care: { active: true, monthly: 20, dom: 40, domCost: 12, host: 200, hostCost: 36 } },
    'Clínica Dental Sol': { stage: 'briefing', pending: [0, 0, 0], pay: [[750, -38, -38], [750, -3, null]] },
  };
  const PENDING = ['Logotipo y colores', 'Fotos del local', 'Textos y horarios'];
  function projectFor(name) {
    const x = PROJ[name]; if (!x) return { project: null, care: null };
    const project = { stage: x.stage, startedAt: day(-30), dueDate: '', liveAt: x.live != null ? day(x.live) : '',
      pending: PENDING.map((text, k) => ({ id: uid(), text, done: !!x.pending[k] })),
      payments: x.pay.map(([amount, due, paid], k) => ({ id: uid(), concept: k === 0 ? 'Señal' : 'Resto', amount, dueDate: day(due), paidAt: paid != null ? day(paid) : '' })) };
    const c = x.care;
    const care = c ? { active: !!c.active, declined: !!c.declined, monthly: c.monthly ?? null, domainName: c.active ? 'ejemplo.es' : '', domainRenews: c.dom != null ? day(c.dom) : '', domainCost: c.domCost ?? null,
      hostingRenews: c.host != null ? day(c.host) : '', hostingCost: c.hostCost ?? null } : null;
    return { project, care };
  }
  function loadExamples() {
    const SL = { ganado: 'Ganado', perdido: 'Perdido', propuesta: 'Propuesta', reunion: 'Reunión', contactado: 'Contactado' };
    EXAMPLES.forEach(([name, type, status, price, closed, next, website, source], i) => {
      const contacts = [];
      if (status !== 'prospecto') contacts.push({ id: uid(), date: day(-(Math.abs(closed || 0) + 20 + i)), type: 'Llamada', text: 'Primera llamada: le interesa tener una web que se vea bien en el móvil.' });
      if (closed != null) contacts.unshift({ id: uid(), date: day(closed), type: 'Estado', text: `Cambió a «${SL[status]}»` });
      data.clients.push(newClient({
        id: uid(), example: true, name, type, status, price, website, source, address: 'Calle Mayor ' + (10 + i), phone: i % 3 === 2 ? `96 3${String(10 + i).padStart(2, '0')} ${String(40 + i).padStart(2, '0')} ${String(20 + i).padStart(2, '0')}` : `600 ${String(100 + i * 7).padStart(3, '0')} ${String(200 + i * 3).padStart(3, '0')}`,
        lat: 39.4699 + ((i * 37) % 21 - 10) * 0.0013, lng: -0.3763 + ((i * 53) % 21 - 10) * 0.0016, rating: [4.6, 4.2, 3.8, 4.4, 4.8][i % 5], ratingCount: [120, 45, 12, 80, 210][i % 5], ...projectFor(name),
        closedAt: closed != null ? day(closed) : '', nextDate: next ? day(next[0]) : '', nextText: next ? next[1] : '', soldSite: status === 'ganado' || status === 'propuesta' ? 'Web con reservas' : '',
        contacts, createdAt: day((closed != null ? closed : -10) - 30) + 'T10:00:00Z', updatedAt: new Date().toISOString(),
      }));
    });
    save(); render(); toast(`Cargados ${EXAMPLES.length} clientes de ejemplo`);
  }
  function updateDemoBar() {
    if (!bar) return;
    const n = data.clients.length, ex = data.clients.filter((c) => c.example).length;
    bar.hidden = !loaded || !(n === 0 || ex > 0);
    bar.innerHTML = n === 0
      ? '<span>Tu CRM está vacío.</span><button type="button" class="btn sm primary" data-demo="load">Cargar clientes de ejemplo</button>'
      : `<span>Estás viendo <b>${ex}</b> clientes de ejemplo.</span><button type="button" class="btn sm" data-demo="clear">Borrar los de ejemplo</button>`;
  }
  if (bar) bar.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-demo]'); if (!b) return;
    if (b.dataset.demo === 'load') loadExamples();
    else if (await ask('¿Borrar todos los clientes de ejemplo? Los que hayas creado tú no se tocan.')) { data.clients = data.clients.filter((c) => !c.example); save(); render(); toast('Ejemplos borrados'); }
  });
  patch('render', updateDemoBar);
  updateDemoBar(); // por si los datos ya se habían cargado antes de instalar los ajustes
})();
