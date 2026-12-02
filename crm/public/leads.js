'use strict';
/* Leads: qué tipo de web y de teléfono tiene un negocio, y cuánto interesa como cliente.
   Son funciones puras (sin DOM): se cargan antes de app.js y se pueden probar por separado. */

/* ---------- tipo de web ---------- */
const SOCIAL = /(^|\.)(facebook\.com|fb\.com|fb\.me|instagram\.com|linktr\.ee|linktree\.com|tiktok\.com|twitter\.com|x\.com|wa\.me|whatsapp\.com|youtube\.com|youtu\.be|linkedin\.com|business\.site|g\.page|goo\.gl|google\.com)$/i;
// 'none' = sin web, 'social' = solo redes sociales o ficha de Google, 'own' = web propia
const webKind = (r) => {
  const u = safeUrl(r.website); if (!u) return 'none';
  try { return SOCIAL.test(new URL(u).hostname) ? 'social' : 'own'; } catch { return 'own'; }
};

/* ---------- móvil o fijo ---------- */
// Para decidir entre WhatsApp y llamar. Solo se conocen las reglas de España (34) y Colombia (57);
// en otros países se devuelve '' (no se sabe) en vez de adivinar.
function phoneKind(phone, prefix) {
  const cc = String(prefix ?? (typeof CFG !== 'undefined' ? CFG.phonePrefix : '34') ?? '');
  let d = String(phone || '').trim();
  const intl = /^(\+|00)/.test(d);
  d = d.replace(/\D/g, '');
  if (!d) return '';
  if (intl) { d = d.replace(/^00/, ''); if (d.startsWith('34')) return spainKind(d.slice(2)); if (d.startsWith('57')) return colombiaKind(d.slice(2)); return ''; }
  if (cc === '34') return spainKind(d.replace(/^0+/, ''));
  if (cc === '57') return colombiaKind(d.replace(/^0+/, ''));
  return '';
}
function spainKind(n) { // 9 cifras: 6xx y 71x-74x móviles; 81x-98x fijos (80x y 90x son números especiales)
  if (n.length !== 9) return '';
  if (/^6/.test(n) || /^7[1-4]/.test(n)) return 'movil';
  if (/^[89][1-8]/.test(n)) return 'fijo';
  return '';
}
function colombiaKind(n) { // 10 cifras: 3xx móviles; 60x fijos
  if (n.length !== 10) return '';
  if (/^3/.test(n)) return 'movil';
  if (/^60/.test(n)) return 'fijo';
  return '';
}
const PHONE_LABEL = { movil: '📱 Móvil', fijo: '☎ Fijo' };

/* ---------- potencial como cliente (0-100) ---------- */
// Para quien vende webs: el mejor cliente es un negocio que funciona bien (valoración y reseñas), no tiene web
// propia y se le puede escribir por WhatsApp. Cada parte suma como máximo 40 / 20 / 20 / 20.
function leadScore(c) {
  const wk = webKind(c), r = +c.rating || 0, n = +c.ratingCount || 0, pk = phoneKind(c.phone);
  const parts = [
    wk === 'none' ? ['Sin web', 40] : wk === 'social' ? ['Solo redes sociales', 30] : ['Ya tiene web', 5],
    r >= 4.3 ? [`Valoración ${r}`, 20] : r >= 4 ? [`Valoración ${r}`, 12] : r > 0 ? [`Valoración ${r}`, 4] : ['Sin valoración', 0],
    n >= 100 ? [`${n} reseñas`, 20] : n >= 30 ? [`${n} reseñas`, 14] : n >= 10 ? [`${n} reseñas`, 7] : n > 0 ? [`${n} reseñas`, 2] : ['Sin reseñas', 0],
    pk === 'movil' ? ['Móvil (WhatsApp)', 20] : pk === 'fijo' ? ['Teléfono fijo', 12] : c.phone ? ['Teléfono', 10] : c.email ? ['Solo email', 8] : ['Sin teléfono ni email', 0],
  ];
  const score = Math.min(100, parts.reduce((a, [, p]) => a + p, 0));
  return { score, parts, tier: score >= 70 ? 'hot' : score >= 45 ? 'warm' : 'cold' };
}
const LEAD_TIER = { hot: 'Muy interesante', warm: 'Interesante', cold: 'Poco interesante' };
function leadBadge(c) { // etiqueta con el detalle de la puntuación al pasar el ratón
  const l = leadScore(c);
  return `<span class="lead lead-${l.tier}" title="${esc(LEAD_TIER[l.tier] + ': ' + l.parts.map(([t, p]) => `${t} +${p}`).join(', '))}">${l.score}</span>`;
}
