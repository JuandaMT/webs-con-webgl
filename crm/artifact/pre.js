/* Capa de adaptación para ejecutar el CRM como artefacto de claude.ai. Se carga ANTES de app.js.
   En un artefacto no hay servidor: se simula /api/data con almacenamiento propio, y se sustituyen
   confirm() y las descargas, que la página incrustada no permite. app.js no se modifica. */
(() => {
  'use strict';
  const realFetch = window.fetch.bind(window);
  const LS_KEY = 'crm_artifact_data_v1', FORCE_LOCAL = 'crm_artifact_force_local';
  window.__crmStorage = 'local'; // 'db' = espacio privado de la cuenta; 'local' = solo este navegador

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (m, ms = 0) => setTimeout(() => { try { toast(m); } catch { /* app.js aún no cargó */ } }, ms);
  const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
  const pickMeta = (d) => ({ templates: d.templates ?? null, profile: d.profile ?? null, region: d.region ?? null });
  const withRetry = async (fn) => {
    for (let i = 0; ; i++) {
      try { return await fn(); } catch (e) {
        const c = e && e.code;
        if (i < 3 && (c === 'resource_exhausted' || c === 'unavailable')) await sleep(400 * (i + 1) + Math.random() * 300); else throw e;
      }
    }
  };
  async function pool(jobs, n) { // pocas escrituras a la vez para no pasarse del ritmo permitido
    let i = 0, err = null;
    await Promise.all(Array.from({ length: Math.min(n, jobs.length) }, async () => {
      while (i < jobs.length && !err) { const job = jobs[i++]; try { await job(); } catch (e) { err = err || e; } }
    }));
    if (err) throw err;
  }

  /* ---------- almacenamiento ---------- */
  const localBackend = () => ({
    mode: 'local',
    async load() { try { return JSON.parse(localStorage.getItem(LS_KEY)) || { clients: [] }; } catch { return { clients: [] }; } },
    async save(doc) { localStorage.setItem(LS_KEY, JSON.stringify(doc)); }, // lanza si el navegador lo impide
  });
  // Un documento por cliente (límite de 256 KiB por documento) en el espacio privado de cada persona.
  const docId = (id) => 'c-' + String(id).replace(/[^A-Za-z0-9_.~:@+-]/g, '_').slice(0, 150);
  function dbBackend(db, uid) {
    const col = db.collection('data/users/' + uid);
    let known = new Map(), knownMeta = '';
    return {
      mode: 'db',
      async load() {
        const snap = await withRetry(() => col.limit(1000).get());
        const clients = []; let meta = {}; known = new Map();
        for (const d of snap.docs) {
          if (!d.exists) continue;
          if (d.id === 'meta') meta = d.data() || {};
          else if (d.id.startsWith('c-')) { const c = JSON.parse(JSON.stringify(d.data())); clients.push(c); known.set(d.id, canon(c)); }
        }
        knownMeta = canon(pickMeta(meta));
        if (snap.size >= 1000) say('Se cargaron 1000 clientes; puede haber más sin mostrar.', 1500);
        return { clients, ...pickMeta(meta) };
      },
      async save(doc) {
        const jobs = [], next = new Map();
        for (const c of doc.clients || []) next.set(docId(c.id), c);
        for (const [id, c] of next) {
          const s = canon(c);
          if (known.get(id) !== s) jobs.push(() => withRetry(() => col.doc(id).set(JSON.parse(JSON.stringify(c)))).then(() => known.set(id, s)));
        }
        for (const id of [...known.keys()]) if (!next.has(id)) jobs.push(() => withRetry(() => col.doc(id).delete()).then(() => known.delete(id)));
        const meta = pickMeta(doc), ms = canon(meta);
        if (ms !== knownMeta) jobs.push(() => withRetry(() => col.doc('meta').set(meta)).then(() => { knownMeta = ms; }));
        await pool(jobs, 4);
      },
    };
  }
  async function pickBackend() {
    try { if (localStorage.getItem(FORCE_LOCAL) === '1') return localBackend(); } catch { /* sin acceso a localStorage */ }
    try {
      if (window.claude && window.claude.use) {
        const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
        if (db && user && (await user.can('data.write')) !== false) {
          const uid = await user.id();
          if (uid) { window.__crmStorage = 'db'; return dbBackend(db, String(uid)); }
        }
      }
    } catch { /* sin acceso a la base de datos: se usa el navegador */ }
    return localBackend();
  }
  let backend = null;
  const ready = pickBackend().then((b) => (backend = b));
  const reply = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });

  window.fetch = async (url, opts = {}) => {
    if (String(url) !== '/api/data') return realFetch(url, opts);
    const be = await ready;
    if ((opts.method || 'GET').toUpperCase() === 'GET') {
      const doc = await be.load();
      if (doc.region && typeof CFG !== 'undefined') { // moneda y prefijo del país elegidos por la persona
        if (doc.region.currency) CFG.currency = doc.region.currency;
        if (doc.region.phonePrefix !== undefined) CFG.phonePrefix = doc.region.phonePrefix;
      }
      if (be.mode === 'local') say('Los datos se guardan solo en este navegador (sin sesión o sin permiso para guardar en tu cuenta).', 1400);
      return reply(doc);
    }
    const body = JSON.parse(opts.body);
    try { await backend.save(body); return reply({ ok: true }); } catch (e) {
      const c = e && e.code;
      if (backend.mode === 'db' && (c === 'invalid_argument' || c === 'not_granted' || c === 'revoked' || c === 'capability_disabled')) {
        // tu cuenta no puede guardar aquí (p. ej. solo comentarista): se sigue en este navegador
        try { localStorage.setItem(FORCE_LOCAL, '1'); } catch { /* ignorar */ }
        backend = localBackend(); window.__crmStorage = 'local';
        try { await backend.save(body); say('Tu cuenta no puede guardar datos en esta página: se guardan solo en este navegador.'); return reply({ ok: true }); } catch { /* cae al error */ }
      }
      return reply({ error: 'save_failed' }, 500);
    }
  };

  /* ---------- confirmaciones: confirm() no existe en una página incrustada ---------- */
  window.__ask = (msg) => new Promise((resolve) => {
    const bg = document.createElement('div'); bg.className = 'askbg'; bg.setAttribute('role', 'alertdialog'); bg.setAttribute('aria-modal', 'true');
    const box = document.createElement('div'); box.className = 'ask';
    const p = document.createElement('p'); p.textContent = msg;
    const row = document.createElement('div'); row.className = 'askrow';
    const mk = (label, primary) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn' + (primary ? ' primary' : ''); b.textContent = label; return b; };
    const no = mk('Cancelar'), yes = mk('Aceptar', true);
    const done = (v) => { document.removeEventListener('keydown', onKey, true); bg.remove(); resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); done(false); } };
    no.onclick = () => done(false); yes.onclick = () => done(true); bg.onclick = (e) => { if (e.target === bg) done(false); };
    document.addEventListener('keydown', onKey, true);
    row.append(no, yes); box.append(p, row); bg.append(box); document.body.append(bg); yes.focus();
  });

  /* ---------- descargas: se piden a la capacidad «downloads» (los enlaces con download no funcionan) ---------- */
  const blobs = new Map(), createURL = URL.createObjectURL.bind(URL);
  URL.createObjectURL = (b) => { const u = createURL(b); blobs.set(u, b); return u; };
  const anchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download && blobs.has(this.href)) { saveFile(this.download, blobs.get(this.href)); return; }
    return anchorClick.call(this);
  };
  async function saveFile(filename, blob) {
    try {
      const dl = window.claude && window.claude.use ? await window.claude.use('downloads') : null;
      if (!dl) throw { code: 'unavailable' };
      await dl.save({ filename, data: blob });
    } catch (e) {
      const c = e && e.code;
      if (c === 'declined') return;
      say(c === 'host_unavailable' ? 'Esta app no puede guardar archivos: ábrelo en un navegador o en un ordenador.' : 'No se pudo guardar el archivo aquí.');
    }
  }
})();
