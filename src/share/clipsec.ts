import { b64urlFromBytes, b64urlToBytes, isYtId, type ClipPayload } from './link';

/**
 * Kurzer Teilen-Link ohne Server (Runde 66): Link ist https://<Basis>/clip/#s<cid>.<sk>. Der Inhalt liegt verschlüsselt in
 * moments/clips/<xx>.json (xx = erstes Byte der cid als Hex), das Geheimnis sk steht nur im Link und in der verschlüsselten pool.enc.
 * Verfahren (Gegenstück zu pipeline/moments/clip-share.ts im Repo core-content, dieselben Testvektoren in tests/clip-share.test.ts):
 *   cid = SHA-256("clip-id:" + Moment-ID), erste 5 Byte, base64url (7 Zeichen)
 *   kb  = HKDF-SHA256(sk, Salt leer, Info "core-clip-v2"), 128 Bit, AES-GCM-Schlüssel
 *   Teildatei-Wert = base64url(iv(12) + Chiffrat)
 * Reine Regeln plus Laden, geprüft in tests/clip-share.test.ts.
 */

export type ClipArea = 'beat' | 'body' | 'brain';

/** Entschlüsselter Datensatz (kurze Schlüssel) */
export interface ClipRecord {
  v: 2;
  f: 'audio' | 'video' | 'text';
  s: string;
  a: number;
  b: number;
  l: 'ar' | 'de' | 'en';
  d: 'ltr' | 'rtl';
  h: string;
  c: string;
  e?: string;
  u?: string;
  i?: string;
  r?: ClipArea;
  q?: [number, string][];
  x?: string;
}

export const MARK_SHORT = 's';
const enc = new TextEncoder();

/** Kurzkennung eines Moments, wie build-enc sie berechnet */
export async function clipIdOf(momentId: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(`clip-id:${momentId}`)));
  return b64urlFromBytes(h.slice(0, 5));
}

/** Name der Teildatei: erstes Byte der cid als zwei Hex-Zeichen */
export const shardName = (cid: string): string => b64urlToBytes(cid)[0]!.toString(16).padStart(2, '0');

/** Hash des kurzen Links, ohne "#" */
export const shortHash = (cid: string, sk: string): string => `${MARK_SHORT}${cid}.${sk}`;

const SHORT = /^s([A-Za-z0-9_-]{7})\.([A-Za-z0-9_-]{16})$/;
export function parseShortHash(hash: string): { cid: string; sk: string } | null {
  const m = SHORT.exec(hash.replace(/^#/, '').trim());
  return m ? { cid: m[1]!, sk: m[2]! } : null;
}

/** Entschlüsselt einen Teildatei-Wert. Falsches Geheimnis oder beschädigte Daten ergeben null. */
export async function openClip(sk: string, sealed: string): Promise<ClipRecord | null> {
  try {
    const skBytes = b64urlToBytes(sk);
    if (skBytes.length !== 12) return null;
    const base = await crypto.subtle.importKey('raw', skBytes as BufferSource, 'HKDF', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode('core-clip-v2') }, base, { name: 'AES-GCM', length: 128 }, false, ['decrypt']);
    const all = b64urlToBytes(sealed);
    if (all.length < 13 + 16) return null;
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) as BufferSource }, key, all.slice(12) as BufferSource);
    return validateRecord(JSON.parse(new TextDecoder().decode(plain)));
  } catch {
    return null;
  }
}

const MAX = 4000;
/** Prüft den entschlüsselten Datensatz auf Typ und Länge. Nur http(s)-Quellen oder eine YouTube-ID. */
export function validateRecord(j: unknown): ClipRecord | null {
  if (!j || typeof j !== 'object') return null;
  const o = j as Record<string, unknown>;
  const str = (k: string, max = MAX): string | undefined => (typeof o[k] === 'string' && (o[k] as string).length <= max ? (o[k] as string) : undefined);
  const num = (k: string): number | undefined => (typeof o[k] === 'number' && Number.isFinite(o[k] as number) && (o[k] as number) >= 0 ? (o[k] as number) : undefined);
  const f = str('f');
  const s = str('s');
  const h = str('h');
  const c = str('c');
  const a = num('a');
  const b = num('b');
  if (o.v !== 2 || !f || !['audio', 'video', 'text'].includes(f) || !s || !h || c === undefined || a === undefined || b === undefined) return null;
  if (!/^https?:\/\//i.test(s) && !isYtId(s)) return null;
  const l = str('l');
  const r = str('r');
  const rec: ClipRecord = { v: 2, f: f as ClipRecord['f'], s, a, b: Math.max(a, b), l: l === 'ar' || l === 'de' ? l : 'en', d: str('d') === 'rtl' ? 'rtl' : 'ltr', h, c };
  const e = str('e', 400);
  const u = str('u');
  const i = str('i');
  if (e) rec.e = e;
  if (u && /^https?:\/\//i.test(u)) rec.u = u;
  if (i && /^https?:\/\//i.test(i)) rec.i = i;
  if (r === 'beat' || r === 'body' || r === 'brain') rec.r = r;
  const x = str('x', 20000);
  if (x) rec.x = x;
  if (Array.isArray(o.q) && o.q.length <= 400) {
    const q = o.q.filter((p): p is [number, string] => Array.isArray(p) && typeof p[0] === 'number' && Number.isFinite(p[0]) && typeof p[1] === 'string' && p[1].length <= 400);
    if (q.length) rec.q = q;
  }
  return rec;
}

export type ClipLoad = { ok: true; rec: ClipRecord } | { ok: false; error: 'notfound' | 'network' | 'decrypt' };

/** Lädt die Teildatei der cid (relativ zur App-Basis, z. B. "/core/") und entschlüsselt den Datensatz. */
export async function loadClip(hash: string, base: string, doFetch: typeof fetch = fetch): Promise<ClipLoad | null> {
  const p = parseShortHash(hash);
  if (!p) return null;
  const b = base.endsWith('/') ? base : `${base}/`;
  let shard: unknown;
  try {
    const res = await doFetch(`${b}moments/clips/${shardName(p.cid)}.json`, { cache: 'no-cache' });
    if (res.status === 404) return { ok: false, error: 'notfound' };
    if (!res.ok) return { ok: false, error: 'network' };
    // Ohne die Datei liefert ein Server mit Weiterleitung auf die Startseite HTML statt JSON: kein Datensatz, nicht "Netzfehler"
    shard = await res.json().catch(() => null);
  } catch {
    return { ok: false, error: 'network' };
  }
  const sealed = shard && typeof shard === 'object' ? (shard as Record<string, unknown>)[p.cid] : undefined;
  if (typeof sealed !== 'string') return { ok: false, error: 'notfound' };
  const rec = await openClip(p.sk, sealed);
  return rec ? { ok: true, rec } : { ok: false, error: 'decrypt' };
}

/** Datensatz als ClipPayload, damit die Clip-Seite alte und kurze Links gleich behandelt */
export function payloadOfRecord(r: ClipRecord): ClipPayload {
  const p: ClipPayload = { v: 1, form: r.f, src: r.s, start: Math.floor(r.a), end: Math.floor(r.b), hook: r.h, channel: r.c, lang: r.l, dir: r.d };
  if (r.e) p.episode = r.e;
  if (r.u) p.url = r.u;
  return p;
}

/** Klare Texte für die Fehlerfälle der Clip-Seite */
export const CLIP_ERRORS: Record<'notfound' | 'network' | 'decrypt', { title: string; note: string }> = {
  notfound: { title: 'This moment is no longer available.', note: 'It was removed from the collection. Ask the sender for another one.' },
  network: { title: 'The clip could not be loaded.', note: 'Check your connection and reload this page.' },
  decrypt: { title: 'This link could not be opened.', note: 'The link is damaged or incomplete. Ask the sender to share the moment again.' },
};
