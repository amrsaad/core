// Verfahren der Pipeline (core-content, pipeline/moments/clip-share.ts) für die End-to-End-Prüfungen nachgebaut: Testschlüssel mit festem Bytewert,
// kein echter Schlüssel. Prüft sich beim Laden gegen den festen Vektor, damit eine Abweichung vom Verfahren sofort auffällt.
import { createCipheriv, createHash, createHmac, hkdfSync } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

export const RAW = Buffer.from(Array.from({ length: 32 }, (_, i) => i + 1));
export const clipId = (id) => createHash('sha256').update(`clip-id:${id}`).digest().subarray(0, 5).toString('base64url');
export const clipSk = (id) => createHmac('sha256', RAW).update(`clip-sk:${id}`).digest().subarray(0, 12);
export const seal = (sk, rec) => {
  const kb = Buffer.from(hkdfSync('sha256', sk, Buffer.alloc(0), 'core-clip-v2', 16));
  const plain = Buffer.from(JSON.stringify(rec));
  const iv = createHmac('sha256', kb).update(plain).digest().subarray(0, 12);
  const c = createCipheriv('aes-128-gcm', kb, iv);
  return Buffer.concat([iv, c.update(plain), c.final(), c.getAuthTag()]).toString('base64url');
};
const VEC = seal(clipSk('pod-example:120'), { v: 2, f: 'audio', s: 'https://cdn.example.org/ep1.mp3', a: 120, b: 185.5, l: 'ar', d: 'rtl', h: 'العين لا تنام', c: 'Example Channel', e: 'Episode 1', u: 'https://podcast.example.org/ep1', r: 'brain', q: [[0, 'Line one'], [3.2, 'Line two']] });
if (!VEC.startsWith('O5T5NApBm8XXH5dX0M4uT0TSbjfmnllInDTnnCJFXFGEfZgAaCS3CZzQJwLV37QYSNqcm1Uj3rRBprOnNdaK7a8UtKXb1')) throw new Error('Testverfahren weicht vom Vektor ab');

/** Schreibt Datensätze (Moment-ID zu Datensatz) als Teildateien nach <dir>/<xx>.json und gibt je ID cid, sk und Hash zurück */
export function writeClips(dir, recs) {
  const shards = {};
  const out = {};
  for (const [id, rec] of Object.entries(recs)) {
    const cid = clipId(id);
    const sk = clipSk(id);
    const x = Buffer.from(cid, 'base64url')[0].toString(16).padStart(2, '0');
    (shards[x] ??= {})[cid] = seal(sk, rec);
    out[id] = { cid, sk: sk.toString('base64url'), hash: `s${cid}.${sk.toString('base64url')}` };
  }
  mkdirSync(dir, { recursive: true });
  // Mehrere Prüfungen legen Teildateien in dasselbe dist: vorhandene Einträge bleiben erhalten
  for (const [x, o] of Object.entries(shards)) {
    const f = `${dir}/${x}.json`;
    const old = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {};
    writeFileSync(f, JSON.stringify(Object.fromEntries(Object.entries({ ...old, ...o }).sort())) + '\n');
  }
  return out;
}
