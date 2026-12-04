// Almacén de documentos JSON con la misma interfaz que Netlify Blobs que usa el CRM:
// get, getWithMetadata (con etag), setJSON (con onlyIfMatch / onlyIfNew), list({prefix}) y delete.
//  - Si existe CRM_DATA_DIR (p. ej. un volumen de Railway) se guarda en ese directorio, un archivo por documento.
//  - Si no, se usa Netlify Blobs.
// El modo en disco asume UN solo proceso (una réplica): las escrituras condicionales se serializan con un cerrojo en memoria.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { getStore as blobsStore } from '@netlify/blobs';

const locks = new Map(); // un cerrojo por documento, para que leer-comprobar-escribir sea atómico
function withLock(id, fn) {
  const run = (locks.get(id) || Promise.resolve()).then(fn, fn);
  const tail = run.catch(() => {});
  locks.set(id, tail);
  tail.then(() => { if (locks.get(id) === tail) locks.delete(id); });
  return run;
}
const etagOf = (text) => crypto.createHash('sha1').update(text).digest('hex');

function diskStore(root, name) {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error('Nombre de almacén no válido');
  const dir = path.join(root, name);
  const file = (key) => path.join(dir, encodeURIComponent(key) + '.json');
  const read = async (key) => {
    try { const text = await fs.readFile(file(key), 'utf8'); return { text, data: JSON.parse(text) }; }
    catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  };
  const write = async (key, text) => {
    await fs.mkdir(dir, { recursive: true });
    const tmp = file(key) + '.' + crypto.randomBytes(6).toString('hex') + '.tmp';
    await fs.writeFile(tmp, text); await fs.rename(tmp, file(key)); // rename es atómico: nunca queda un archivo a medias
  };
  return {
    async get(key) { const r = await read(key); return r ? r.data : null; },
    async getWithMetadata(key) { const r = await read(key); return r ? { data: r.data, etag: etagOf(r.text) } : null; },
    setJSON(key, value, opts = {}) {
      return withLock(name + '/' + key, async () => {
        if (opts.onlyIfNew || opts.onlyIfMatch) {
          const cur = await read(key);
          if (opts.onlyIfNew && cur) return { modified: false };
          if (opts.onlyIfMatch && (!cur || etagOf(cur.text) !== opts.onlyIfMatch)) return { modified: false };
        }
        const text = JSON.stringify(value);
        await write(key, text);
        return { modified: true, etag: etagOf(text) };
      });
    },
    async list({ prefix = '' } = {}) {
      let names = [];
      try { names = await fs.readdir(dir); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      const blobs = names.filter((n) => n.endsWith('.json')).map((n) => ({ key: decodeURIComponent(n.slice(0, -5)) })).filter((b) => b.key.startsWith(prefix));
      return { blobs };
    },
    delete(key) { return withLock(name + '/' + key, () => fs.rm(file(key), { force: true })); },
  };
}

export const getStore = (name) => (process.env.CRM_DATA_DIR ? diskStore(process.env.CRM_DATA_DIR, name) : blobsStore(name));
