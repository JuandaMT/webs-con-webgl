'use strict';
/* Ruta de visitas: elegir negocios con ubicación, ordenarlos para recorrer el menor camino y abrirlos en Google Maps.
   Está dentro de «Hoy». Se carga después de hoy.js. */

/* ---------- cálculo (funciones puras, sin pantalla) ---------- */
const EARTH_KM = 6371.0088, STREET_FACTOR = 1.3; // la distancia en línea recta se queda corta por las calles: se multiplica por 1,3
const SPEED_KMH = { walking: 4.5, driving: 22 };  // velocidades medias urbanas; son una estimación, no un cálculo de Google
const rad = (g) => (g * Math.PI) / 180;
function haversine(a, b) { // distancia en km entre dos puntos {lat, lng}
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}
function pathKm(origin, order) { // km del camino: del origen (si hay) a la primera parada y entre paradas
  let km = 0, prev = origin;
  for (const p of order) { if (prev) km += haversine(prev, p); prev = p; }
  return km;
}
const travelMinutes = (km, mode) => Math.round(((km * STREET_FACTOR) / (SPEED_KMH[mode] || SPEED_KMH.walking)) * 60);

function permutations(items, visit) { // todas las ordenaciones (para pocas paradas)
  const a = items.slice(), n = a.length;
  (function go(k) {
    if (k === n) { visit(a); return; }
    for (let i = k; i < n; i++) { [a[k], a[i]] = [a[i], a[k]]; go(k + 1); [a[k], a[i]] = [a[i], a[k]]; }
  })(0);
}
function nearestNeighbour(origin, stops, first) { // desde el origen (o desde la parada «first») va siempre a la más cercana
  const left = stops.slice(), out = [];
  let cur = origin;
  if (!cur) { out.push(left.splice(first, 1)[0]); cur = out[0]; }
  while (left.length) {
    let bi = 0, bd = Infinity;
    left.forEach((s, i) => { const d = haversine(cur, s); if (d < bd) { bd = d; bi = i; } });
    cur = left.splice(bi, 1)[0]; out.push(cur);
  }
  return out;
}
function twoOpt(origin, order) { // mejora el camino invirtiendo tramos mientras acorte la ruta
  let best = order.slice(), bestKm = pathKm(origin, best), improved = true;
  while (improved) {
    improved = false;
    for (let i = 0; i < best.length - 1; i++) {
      for (let j = i + 1; j < best.length; j++) {
        const cand = best.slice(0, i).concat(best.slice(i, j + 1).reverse(), best.slice(j + 1)), km = pathKm(origin, cand);
        if (km < bestKm - 1e-9) { best = cand; bestKm = km; improved = true; }
      }
    }
  }
  return best;
}
// Ordena las paradas para el camino más corto, que empieza en origin (o en la mejor parada si no hay origen) y termina donde toque.
// Hasta 8 paradas prueba todas las ordenaciones (resultado óptimo); con más usa el vecino más cercano mejorado con 2-opt.
function orderRoute(origin, stops) {
  const n = stops.length;
  if (n <= 1) return stops.slice();
  if (n <= 8) {
    let best = null, bestKm = Infinity;
    permutations(stops, (p) => { const km = pathKm(origin, p); if (km < bestKm - 1e-12) { bestKm = km; best = p.slice(); } });
    return best;
  }
  let best = null, bestKm = Infinity;
  const starts = origin ? [0] : stops.map((_, i) => i);
  for (const f of starts) { const o = twoOpt(origin, nearestNeighbour(origin, stops, f)), km = pathKm(origin, o); if (km < bestKm) { bestKm = km; best = o; } }
  return best;
}
// Enlace de Google Maps con la ruta (hasta 9 paradas intermedias). Usa coordenadas, así que no depende de las direcciones.
function mapsUrl(origin, order, mode) {
  if (!order.length) return '';
  const pt = (p) => `${p.lat},${p.lng}`, rest = origin ? order : order.slice(1);
  const q = new URLSearchParams({ api: '1', destination: pt(rest.length ? rest[rest.length - 1] : order[0]), travelmode: mode === 'driving' ? 'driving' : 'walking' });
  if (origin || order.length > 1) q.set('origin', pt(origin || order[0]));
  if (rest.length > 1) q.set('waypoints', rest.slice(0, -1).map(pt).join('|'));
  return 'https://www.google.com/maps/dir/?' + q.toString();
}

/* ---------- pantalla ---------- */
const RUTA_MAX = 9, RUTA_RADIO_KM = 25;
let rutaSel = new Set(), rutaOrigin = null, rutaMode = 'walking', rutaVisit = null, rutaMap = null, rutaMapEl = null, rutaOverlays = [];
const hasGeo = (c) => typeof c.lat === 'number' && typeof c.lng === 'number' && Number.isFinite(c.lat) && Number.isFinite(c.lng);
const rutaCands = () => data.clients.filter((c) => isOpen(c) && !c.noContact && hasGeo(c));
const kmText = (km) => `${km < 10 ? km.toFixed(1) : Math.round(km)} km`.replace('.', ',');

function renderRuta(el) {
  const cands = rutaCands(), noGeo = data.clients.filter((c) => isOpen(c) && !c.noContact && !hasGeo(c)).length;
  if (rutaOrigin && rutaOrigin.id && !byId(rutaOrigin.id)) rutaOrigin = null;
  el.innerHTML = `<header class="head"><div><h1>Hoy</h1><p class="sub">Lo que toca, por orden de prioridad.</p></div></header>${hoyTabs('ruta')}
    ${cands.length ? `<div class="card routebar"><div class="rb-row"><span class="sub">Salgo desde</span><button type="button" class="btn sm" data-r="geo">📍 Mi ubicación</button>
      <select id="r-origin" aria-label="Punto de salida"><option value="">Sin punto de salida: empiezo en la primera parada</option>${rutaOrigin && !rutaOrigin.id ? `<option value="geo" selected>${esc(rutaOrigin.label)}</option>` : ''}${cands.map((c) => `<option value="${esc(c.id)}" ${rutaOrigin && rutaOrigin.id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
      <span class="sub">Voy</span><select id="r-mode" aria-label="Cómo me muevo"><option value="walking" ${rutaMode === 'walking' ? 'selected' : ''}>andando</option><option value="driving" ${rutaMode === 'driving' ? 'selected' : ''}>en coche</option></select></div>
      <div class="rb-row"><button type="button" class="btn sm" data-r="today">Añadir los pendientes de hoy</button><button type="button" class="btn sm" data-r="auto">Elegir los mejores cerca</button><button type="button" class="btn sm" data-r="clear">Vaciar la ruta</button>
      <span class="sub">Máximo ${RUTA_MAX} paradas</span></div></div>` : ''}
    ${hasMapsKey() && cands.length ? '<div id="route-mapbox" class="routemap" hidden><div id="route-map"></div></div>' : ''}
    <div id="ruta-route"></div><div id="ruta-list"></div>
    ${cands.length ? '' : `<div class="card empty">No hay negocios con ubicación para planificar una ruta. Los que guardas desde <b>Buscar</b> traen su ubicación de Google; los que añades a mano no.</div>`}
    ${noGeo && cands.length ? `<p class="sub" style="font-size:13px">${plural(noGeo, 'cliente', 'clientes')} sin ubicación no se pueden incluir en la ruta.</p>` : ''}`;
  rutaMapEl = null; rutaParts();
}
function rutaTaskReasons() { // qué clientes tienen algo pendiente hoy, para destacarlos y poder añadirlos de golpe
  const { G } = buildTasks(), m = new Map();
  [['vencidas', 'vencida'], ['hoy', 'hoy'], ['seguimientos', 'seguimiento']].forEach(([k, l]) => G[k].forEach((x) => m.set(x.c.id, l)));
  return m;
}
function rutaParts() {
  const route = $('#ruta-route'), list = $('#ruta-list'); if (!route || !list) return;
  const stops = [...rutaSel].map(byId).filter((c) => c && hasGeo(c) && isOpen(c)); rutaSel = new Set(stops.map((c) => c.id));
  const order = orderRoute(rutaOrigin, stops), total = pathKm(rutaOrigin, order), edit = (c) => canEditC(c);
  if (order.length) {
    let prev = rutaOrigin;
    const url = mapsUrl(rutaOrigin, order, rutaMode);
    route.innerHTML = `<div class="card" style="margin-bottom:16px"><h2>Tu ruta · ${plural(order.length, 'parada', 'paradas')}</h2>
      <p class="sub">${order.length > 1 || rutaOrigin ? `≈ <b>${kmText(total * STREET_FACTOR)}</b> y unos <b>${travelMinutes(total, rutaMode)} min</b> ${rutaMode === 'driving' ? 'en coche' : 'andando'} (estimación del desplazamiento, sin contar las visitas)` : 'Añade más paradas o un punto de salida para calcular el recorrido.'}</p>
      <ol class="stops">${order.map((c, i) => { const leg = prev ? haversine(prev, c) : 0; prev = c; const id = esc(c.id); return `<li><span class="stop-n">${i + 1}</span><div class="stop-b"><b>${esc(c.name)}</b>
        <span class="sub">${esc(c.address || c.type || '')}${i > 0 || rutaOrigin ? ` · ${kmText(leg * STREET_FACTOR)} desde la anterior` : ''}${c.phone ? ` · ${esc(c.phone)}` : ''}</span>
        <div class="tk-a">${edit(c) ? `<button type="button" class="btn sm primary" data-r="visit" data-id="${id}">Ya la visité</button>` : ''}<button type="button" class="btn sm" data-r="rm" data-id="${id}">Quitar</button><button type="button" class="btn sm" data-h="open" data-id="${id}">Abrir ficha</button></div>
        ${rutaVisit === c.id ? `<div class="outs"><span class="sub">¿Cómo fue?</span><button type="button" class="btn sm" data-r="vout" data-id="${id}" data-o="dueno">Hablé con el responsable</button><button type="button" class="btn sm" data-r="vout" data-id="${id}" data-o="tarjeta">Dejé tarjeta</button>
          <button type="button" class="btn sm" data-r="vout" data-id="${id}" data-o="cerrado">Cerrado / no estaba</button><button type="button" class="btn sm danger" data-r="vout" data-id="${id}" data-o="no">No le interesa</button></div>` : ''}</div></li>`; }).join('')}</ol>
      <div class="tk-a"><a class="btn primary sm" href="${esc(url)}" target="_blank" rel="noopener">Abrir la ruta en Google Maps ↗</a><button type="button" class="btn sm" data-r="copy">Copiar la lista</button></div></div>`;
  } else route.innerHTML = '';
  // candidatos: primero los que tienen algo pendiente hoy, luego por potencial
  const why = rutaTaskReasons(), cands = rutaCands().sort((a, b) => (why.has(b.id) ? 1 : 0) - (why.has(a.id) ? 1 : 0) || leadScore(b).score - leadScore(a).score);
  list.innerHTML = cands.length ? `<div class="card"><h2>Elige los negocios <span class="cnt">${rutaSel.size}/${RUTA_MAX}</span></h2>
    ${cands.slice(0, 80).map((c) => `<label class="rc"><input type="checkbox" data-r-sel="${esc(c.id)}" ${rutaSel.has(c.id) ? 'checked' : ''}><span class="rc-n"><b>${esc(c.name)}</b><span class="sub">${esc(c.type || '')}${c.address ? ' · ' + esc(c.address) : ''}</span></span>
      ${why.has(c.id) ? `<span class="chip">${why.get(c.id)}</span>` : ''}${rutaOrigin ? `<span class="sub">${kmText(haversine(rutaOrigin, c) * STREET_FACTOR)}</span>` : ''}${leadBadge(c)}</label>`).join('')}
    ${cands.length > 80 ? `<p class="sub" style="font-size:13px">Se muestran 80 de ${cands.length}. Elige de la lista o usa «Elegir los mejores cerca».</p>` : ''}</div>` : '';
  drawRouteMap(order);
}
async function drawRouteMap(order) { // el mapa es opcional: sin clave de Google solo hay lista y enlace
  const box = $('#route-mapbox'); if (!box || !hasMapsKey()) return;
  try {
    await mapsScript();
    const { Map } = await google.maps.importLibrary('maps'); await google.maps.importLibrary('marker');
    const el = $('#route-map'); if (!el) return;
    box.hidden = false;
    if (!rutaMap || rutaMapEl !== el) { rutaMap = new Map(el, { center: CFG.defaultCenter, zoom: CFG.defaultZoom, mapId: CFG.mapId, mapTypeControl: false, streetViewControl: false }); rutaMapEl = el; rutaOverlays = []; }
    rutaOverlays.forEach((o) => { if (o.setMap) o.setMap(null); else o.map = null; }); rutaOverlays = [];
    if (!order.length) return;
    const pts = (rutaOrigin ? [rutaOrigin] : []).concat(order), bounds = new google.maps.LatLngBounds();
    pts.forEach((p) => bounds.extend({ lat: p.lat, lng: p.lng }));
    rutaOverlays.push(new google.maps.Polyline({ path: pts.map((p) => ({ lat: p.lat, lng: p.lng })), map: rutaMap, strokeColor: '#4f46e5', strokeWeight: 3 }));
    order.forEach((c, i) => { const pin = document.createElement('div'); pin.className = 'pin num'; pin.textContent = String(i + 1); rutaOverlays.push(new google.maps.marker.AdvancedMarkerElement({ map: rutaMap, position: { lat: c.lat, lng: c.lng }, content: pin, title: c.name })); });
    rutaMap.fitBounds(bounds, 60);
  } catch { /* sin mapa: la lista y el enlace siguen funcionando */ }
}
async function visitOutcome(c, o) {
  const msg = { dueno: 'Visita: hablé con el responsable', tarjeta: 'Visita: dejé tarjeta o folleto', cerrado: 'Visita: estaba cerrado o no había nadie', no: 'Visita: no le interesa' }[o];
  if (o === 'no' && !(await ask(`¿Marcar «${c.name}» como perdido? Quedará en el historial.`))) return;
  addContact(c, 'Visita', msg);
  if (o === 'dueno') { if (c.status === 'prospecto') c.status = 'contactado'; c.nextDate = ymd(3); c.nextText = 'Enviar propuesta o ejemplos'; }
  else if (o === 'tarjeta') { if (c.status === 'prospecto') c.status = 'contactado'; c.nextDate = ymd(3); c.nextText = 'Llamar para saber si la vio'; }
  else if (o === 'cerrado') { c.nextDate = ymd(3); c.nextText = 'Volver a pasar'; }
  else { setStatus(c, 'perdido'); c.nextDate = ''; c.nextText = ''; }
  touch(c); rutaSel.delete(c.id); rutaVisit = null; rutaParts(); updateBadge(); toast('Visita registrada');
}
$('#v-hoy').addEventListener('change', (e) => {
  const t = e.target;
  if (t.matches('[data-r-sel]')) {
    if (t.checked && rutaSel.size >= RUTA_MAX) { t.checked = false; toast(`Máximo ${RUTA_MAX} paradas`); return; }
    t.checked ? rutaSel.add(t.dataset.rSel) : rutaSel.delete(t.dataset.rSel); rutaParts();
  } else if (t.id === 'r-origin') {
    const c = t.value && t.value !== 'geo' ? byId(t.value) : null;
    rutaOrigin = c ? { lat: c.lat, lng: c.lng, label: c.name, id: c.id } : t.value === 'geo' ? rutaOrigin : null; rutaParts();
  } else if (t.id === 'r-mode') { rutaMode = t.value; rutaParts(); }
});
$('#v-hoy').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-r]'); if (!b) return;
  const c = b.dataset.id ? byId(b.dataset.id) : null;
  switch (b.dataset.r) {
    case 'geo':
      if (!navigator.geolocation) { toast('Este navegador no permite usar tu ubicación.'); break; }
      navigator.geolocation.getCurrentPosition((p) => { rutaOrigin = { lat: p.coords.latitude, lng: p.coords.longitude, label: 'Mi ubicación' }; renderRuta($('#v-hoy')); toast('Ubicación detectada'); },
        () => toast('No se pudo obtener tu ubicación. Elige un cliente como punto de salida.'), { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 });
      break;
    case 'today': { const ids = [...rutaTaskReasons().keys()].filter((id) => hasGeo(byId(id))); ids.forEach((id) => { if (rutaSel.size < RUTA_MAX) rutaSel.add(id); }); rutaParts(); toast(ids.length ? `${plural(Math.min(ids.length, RUTA_MAX), 'parada añadida', 'paradas añadidas')}` : 'No hay pendientes con ubicación.'); break; }
    case 'auto': { // los mejores por potencial, penalizando la distancia a la salida (o a la mejor candidata)
      const all = rutaCands(); if (!all.length) break;
      const anchor = rutaOrigin || all.slice().sort((a, b) => leadScore(b).score - leadScore(a).score)[0];
      const cands = all.filter((x) => haversine(anchor, x) <= RUTA_RADIO_KM); // solo los que caen razonablemente cerca
      rutaSel = new Set(cands.map((x) => [x, leadScore(x).score - 8 * haversine(anchor, x)]).sort((a, b) => b[1] - a[1]).slice(0, RUTA_MAX - 1).map(([x]) => x.id));
      rutaParts(); toast(`${plural(rutaSel.size, 'parada elegida', 'paradas elegidas')} a menos de ${RUTA_RADIO_KM} km`); break;
    }
    case 'clear': rutaSel = new Set(); rutaVisit = null; rutaParts(); break;
    case 'rm': rutaSel.delete(b.dataset.id); if (rutaVisit === b.dataset.id) rutaVisit = null; rutaParts(); break;
    case 'visit': rutaVisit = rutaVisit === b.dataset.id ? null : b.dataset.id; rutaParts(); break;
    case 'vout': if (c && canEditC(c)) await visitOutcome(c, b.dataset.o); break;
    case 'copy': {
      const order = orderRoute(rutaOrigin, [...rutaSel].map(byId).filter(Boolean));
      const text = order.map((x, i) => `${i + 1}. ${x.name}${x.address ? ' — ' + x.address : ''}${x.phone ? ' — ' + x.phone : ''}`).join('\n');
      (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast('Lista copiada'), () => toast('No se pudo copiar'));
      break;
    }
  }
});
