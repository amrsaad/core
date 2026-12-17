import { formOf, type Form } from '../moments/form';
import type { Moment } from '../moments/types';
import { langOf, type Lang } from '../moments/focus';
import { clipIdOf, shortHash } from './clipsec';
import { renderCard } from './card';

/**
 * Share (Brief 05, Entscheidung 27, Issue 21, Issue 52): Text plus Link zur öffentlichen Clip-Seite.
 * Alles, was die Seite braucht, steht im Link selbst (Fragment, erreicht nie einen Server). Keine Pool-ID, kein Schlüssel, nichts über Max.
 *
 * Issue 52: Der erste echte Link hatte rund 1000 Zeichen, weil die ganze Nutzlast als base64url-JSON im Hash stand. Jetzt trägt der Link
 * nur noch v, form, src, start, end, lang, dir, hook mit kurzen Schlüsseln (v, f, s, a, b, l, d, h), als deflate-raw komprimiert
 * (CompressionStream, iOS 16.4 plus) und base64url. Kontext, Kanal, Folge und Folgenseite stehen im geteilten Text, die Clip-Seite
 * zeigt Hook, Ausschnitt und "Open the original" (aus src abgeleitet). Das erste Zeichen des Hashs sagt, wie er zu lesen ist:
 *   "z" komprimiert, "j" unkomprimiert mit kurzen Schlüsseln (Fallback ohne CompressionStream), alles andere ist das alte Format
 *   (base64url von JSON mit langen Schlüsseln, beginnt immer mit "ey"). Die Clip-Seite liest alle drei.
 * Reine Regeln ohne DOM, geprüft in tests/share-link.test.ts.
 */

/** Inhalt des Moments fürs Teilen. `src` ist die Original-URL der Datei (Audio, eigener Stream, Textquelle) oder die 11-stellige YouTube-ID.
 *  Im Link stehen nur v, form, src, start, end, lang, dir und hook. Die übrigen Felder gehören in den geteilten Text (shareText) und sind beim Lesen eines Links leer. */
export interface ClipPayload {
  v: 1;
  form: Form;
  src: string;
  start: number;
  end: number;
  hook: string;
  /** Zwei Sätze Kontext, bei Text die Passage selbst (Zeilenumbruch je Satz). Nur im Text, nicht im Link. */
  context?: string;
  /** Kanal, nur im Text, nicht im Link */
  channel?: string;
  episode?: string;
  lang: Lang;
  dir: 'ltr' | 'rtl';
  /** Seite der Folge beim Original-Host, wenn sie nicht die Datei selbst ist (Podcast-Seite). Nur im Text. Die Clip-Seite zeigt auf src. */
  url?: string;
}

/** Längste Zeichenkette je Feld beim Lesen eines fremden Links */
export const MAX_FIELD = 2000;
/** Längster Hash, den die Clip-Seite überhaupt anfasst (ein fremder Link könnte sonst beliebig viel entpacken lassen) */
export const MAX_HASH = 8000;

/** Kennung im ersten Zeichen des Hashs */
export const MARK_DEFLATE = 'z';
export const MARK_PLAIN = 'j';

export const isYtId = (s: string) => /^[A-Za-z0-9_-]{11}$/.test(s) && !/^(pod|txt)-/.test(s);

/** Base64url ohne Füllzeichen aus Bytes */
export function b64urlFromBytes(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64urlToBytes(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** Base64url ohne Füllzeichen, UTF-8-sicher (Arabisch) */
export const b64urlEncode = (s: string): string => b64urlFromBytes(new TextEncoder().encode(s));
export const b64urlDecode = (s: string): string => new TextDecoder().decode(b64urlToBytes(s));

/** deflate-raw über CompressionStream. Fehlt sie (ältere Browser), kommt null zurück und der Link bleibt unkomprimiert. */
export async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const body = new Response(bytes as BufferSource).body;
    if (!body) return null;
    const out = await new Response(body.pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
    return new Uint8Array(out);
  } catch {
    return null;
  }
}

/** Gegenstück zu deflateRaw. Ohne DecompressionStream oder bei kaputten Daten null. */
export async function inflateRaw(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  try {
    const body = new Response(bytes as BufferSource).body;
    if (!body) return null;
    const out = await new Response(body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
    return new Uint8Array(out);
  } catch {
    return null;
  }
}

/** Der Inhalt fürs Teilen aus einem Moment. Bei Text ist die Passage der Kontext, die Quelle der Link. */
export function payloadOf(m: Moment): ClipPayload | null {
  const form = formOf(m);
  const lang = langOf(m);
  const src = form === 'text' ? m.sourceUrl : form === 'audio' ? m.hls : isYtId(m.videoId) ? m.videoId : m.hls;
  if (!src) return null;
  const context = form === 'text' ? (m.excerpt?.trim() || m.context?.trim()) : m.context?.trim();
  const p: ClipPayload = {
    v: 1,
    form,
    src,
    start: Math.max(0, Math.floor(m.start)),
    end: Math.max(0, Math.floor(m.end)),
    hook: m.hook.trim(),
    channel: m.channel.trim(),
    lang,
    dir: lang === 'ar' ? 'rtl' : 'ltr',
  };
  if (context) p.context = context;
  if (m.videoTitle?.trim()) p.episode = m.videoTitle.trim();
  if (form !== 'text' && m.url && m.url !== src) p.url = m.url;
  return p;
}

/** Nur die Felder, die in den Link gehören (Issue 52) */
export function linkPayload(p: ClipPayload): ClipPayload {
  return { v: 1, form: p.form, src: p.src, start: p.start, end: p.end, lang: p.lang, dir: p.dir, hook: p.hook };
}

/** JSON mit kurzen Schlüsseln, Reihenfolge fest, damit gleiche Momente gleiche Links ergeben */
export function packLink(p: ClipPayload): string {
  return JSON.stringify({ v: 1, f: p.form, s: p.src, a: p.start, b: p.end, l: p.lang, d: p.dir, h: p.hook });
}

/** Unkomprimierter Hash mit kurzen Schlüsseln ("j…"), synchron. Fallback und Messgröße. */
export const encodePayloadPlain = (p: ClipPayload): string => MARK_PLAIN + b64urlEncode(packLink(p));

/** Hash für den Link: komprimiert ("z…") wenn der Browser CompressionStream hat, sonst unkomprimiert ("j…"). Nimmt die kürzere Form. */
export async function encodePayload(p: ClipPayload): Promise<string> {
  const plain = encodePayloadPlain(p);
  const z = await deflateRaw(new TextEncoder().encode(packLink(p)));
  if (!z) return plain;
  const packed = MARK_DEFLATE + b64urlFromBytes(z);
  return packed.length < plain.length ? packed : plain;
}

/**
 * Prüft ein gelesenes JSON-Objekt (alte lange oder neue kurze Schlüssel) auf Typ und Länge. Die Seite ist öffentlich, ein fremder Link darf nichts einschleusen.
 * Felder, die nicht mehr im Link stehen (context, channel, episode, url), werden aus alten Links weiter gelesen.
 */
export function payloadFromJson(j: unknown, short: boolean): ClipPayload | null {
  if (!j || typeof j !== 'object') return null;
  const o = j as Record<string, unknown>;
  const key = (long: string, s: string) => (short ? s : long);
  const str = (k: string): string | undefined => (typeof o[k] === 'string' && (o[k] as string).length <= MAX_FIELD ? (o[k] as string) : undefined);
  const num = (k: string): number | undefined => (typeof o[k] === 'number' && Number.isFinite(o[k] as number) && (o[k] as number) >= 0 ? (o[k] as number) : undefined);
  const form = str(key('form', 'f'));
  const src = str(key('src', 's'));
  const hook = str(key('hook', 'h'));
  const start = num(key('start', 'a'));
  const end = num(key('end', 'b'));
  if (o.v !== 1 || !form || !['video', 'audio', 'text'].includes(form) || !src || !hook || start === undefined || end === undefined) return null;
  // Nur http(s)-Quellen oder eine YouTube-ID, sonst könnte ein fremder Link javascript: oder data: einschleusen
  if (!/^https?:\/\//i.test(src) && !isYtId(src)) return null;
  const lang = str(key('lang', 'l'));
  const dir = str(key('dir', 'd'));
  const p: ClipPayload = {
    v: 1,
    form: form as Form,
    src,
    start,
    end: Math.max(start, end),
    hook,
    lang: lang === 'ar' || lang === 'de' || lang === 'en' ? lang : 'en',
    dir: dir === 'rtl' ? 'rtl' : 'ltr',
  };
  if (short) return p;
  // Altes Format: die Seite zeigt weiter Kanal, Folge, Caption und Folgenseite, wenn sie im Link stehen
  const channel = str('channel');
  const context = str('context');
  const episode = str('episode');
  const url = str('url');
  if (!channel) return null;
  p.channel = channel;
  if (context) p.context = context;
  if (episode) p.episode = episode;
  if (url && /^https?:\/\//i.test(url)) p.url = url;
  return p;
}

const parseJson = (s: string): unknown => {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
};

/** Liest den Link zurück, alle drei Formate. Fremde oder kaputte Hashes ergeben null. */
export async function decodePayload(hash: string): Promise<ClipPayload | null> {
  const raw = hash.replace(/^#/, '').trim();
  if (!raw || raw.length > MAX_HASH || !/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  const mark = raw[0];
  try {
    if (mark === MARK_DEFLATE) {
      const bytes = await inflateRaw(b64urlToBytes(raw.slice(1)));
      if (!bytes) return null;
      return payloadFromJson(parseJson(new TextDecoder().decode(bytes)), true);
    }
    if (mark === MARK_PLAIN) return payloadFromJson(parseJson(b64urlDecode(raw.slice(1))), true);
    return payloadFromJson(parseJson(b64urlDecode(raw)), false);
  } catch {
    return null;
  }
}

/** Link zur Clip-Seite: Basis-Pfad der laufenden App (Vorschau und echte App bleiben getrennt), Inhalt im Fragment */
export async function clipUrl(p: ClipPayload, origin: string, base: string): Promise<string> {
  const b = base.endsWith('/') ? base : `${base}/`;
  return `${origin}${b}clip/#${await encodePayload(p)}`;
}

/** Kurzer Link (Runde 66): <Basis>clip/#s<cid>.<sk>, rund 60 Zeichen */
export function shortClipUrl(cid: string, sk: string, origin: string, base: string): string {
  const b = base.endsWith('/') ? base : `${base}/`;
  return `${origin}${b}clip/#${shortHash(cid, sk)}`;
}

/** Anzeige im Share-Blatt: Host, Pfad und der Anfang des Hashs, der Rest ist für Menschen ohne Wert */
export function shortLink(url: string): string {
  const [head, hash = ''] = url.split('#');
  const h = head.replace(/^https?:\/\//, '');
  return hash.length > 12 ? `${h}#${hash.slice(0, 12)}…` : `${h}${hash ? `#${hash}` : ''}`;
}

/** Kürzt auf höchstens max Zeichen an einer Wortgrenze, mit "…" (Folgentitel in der Nachricht: 80) */
export function clipTitle(t: string, max = 80): string {
  const s = t.replace(/\s+/g, ' ').trim();
  if (Array.from(s).length <= max) return s;
  const cut = Array.from(s).slice(0, max - 1).join('');
  const atWord = cut.replace(/\s+\S*$/, '');
  return `${(atWord && atWord.length > max / 2 ? atWord : cut).replace(/[\s,;:.\-–]+$/, '')}…`;
}

/**
 * Nachricht (Runde 66): zwei Zeilen, wenn die Karte mitgeht (Zeile 1 "<Kanal> · <Folgentitel>", Zeile 2 der Link), sonst drei (die Überschrift steht davor).
 * Keine Zeitmarke, keine Kontextsätze. Sprache des Tracks, nur Inhalte des Moments.
 */
export function shareMessage(p: ClipPayload, url: string, withCard: boolean): string {
  const where = [p.channel?.trim(), p.episode ? clipTitle(p.episode) : ''].filter(Boolean).join(' · ');
  return [withCard ? '' : p.hook, where, url].filter(Boolean).join('\n');
}

export interface ShareBundle {
  title: string;
  /** Nachricht mit Karte: zwei Zeilen, der Link ist die zweite */
  text: string;
  /** Nachricht ohne Karte (Fallback, Kopieren): drei Zeilen, die Überschrift steht vorn */
  textPlain: string;
  url: string;
  /** Zitatkarte als PNG, null wenn sie sich nicht zeichnen ließ */
  card: File | null;
}

/** Was navigator.share bekommt: Karte plus Text, wenn das System Dateien teilen kann, sonst nur der Text mit Überschrift */
export function shareData(b: ShareBundle): ShareData {
  if (b.card && typeof navigator !== 'undefined' && typeof navigator.canShare === 'function') {
    try {
      if (navigator.canShare({ files: [b.card] })) return { files: [b.card], text: b.text };
    } catch {
      /* Fallback auf Text */
    }
  }
  return { title: b.title, text: b.textPlain };
}

/**
 * Runde 90: "Share link", nur Text mit Link, ohne Datei. Der Link steht nur im Feld url (nicht auch im Text), sonst käme er in WhatsApp doppelt an.
 * Text: Überschrift und Zeile "<Kanal> · <Folgentitel>" (textPlain ohne die Link-Zeile).
 */
export function shareLinkData(b: ShareBundle): ShareData {
  const text = b.textPlain
    .split('\n')
    .filter((l) => l !== b.url)
    .join('\n');
  return { title: b.title, text, url: b.url };
}

/** Runde 90: Nachricht mit Link für die Zwischenablage beim Teilen der Karte (WhatsApp verwirft bei einer Datei den Text, der Nutzer fügt sie als Bildunterschrift ein) */
export const shareClipboardText = (b: ShareBundle): string => b.text;

/** Text, Link und Karte zu einem Moment. Asynchron wegen Kompression (langer Link) und Karte, beides entsteht schon beim Öffnen des Blatts. */
export async function shareOf(m: Moment, origin: string, base: string): Promise<ShareBundle | null> {
  const p = payloadOf(m);
  if (!p) return null;
  // Runde 66: mit Geheimnis (sk) der kurze Link, der Inhalt liegt verschlüsselt in moments/clips/<xx>.json. Sonst wie bisher der lange.
  const short = !!m.sk && /^[A-Za-z0-9_-]{16}$/.test(m.sk);
  const url = short ? shortClipUrl(await clipIdOf(m.id), m.sk!, origin, base) : await clipUrl(p, origin, base);
  // Runde 90: der kurze Link steht sichtbar auf der Karte (der lange passt nicht auf die Fläche)
  const card = await renderCard({ hook: p.hook, channel: p.channel ?? '', area: m.area, seconds: Math.max(0, m.end - m.start), rtl: p.dir === 'rtl', link: short ? url : undefined });
  return { title: p.hook, text: shareMessage(p, url, true), textPlain: shareMessage(p, url, false), url, card };
}

/** Link zur ganzen Folge beim Original-Host, für die Clip-Seite */
export function episodeUrlOf(p: ClipPayload): string {
  if (p.form === 'video' && isYtId(p.src)) return `https://www.youtube.com/watch?v=${p.src}&t=${p.start}`;
  if (p.url) return p.url;
  // Direkte Mediendatei: Medienfragment, damit der Browser an der Stelle beginnt
  return p.form === 'text' ? p.src : `${p.src}#t=${p.start}`;
}

/** Absender für die Kopfzeile der Clip-Seite: der Kanal aus alten Links, sonst der Host der Quelle (neue Links tragen keinen Kanal mehr) */
export function sourceLabel(p: ClipPayload): string {
  if (p.channel) return p.channel;
  if (p.form === 'video' && isYtId(p.src)) return 'YouTube';
  try {
    return new URL(p.src).hostname.replace(/^www\./, '');
  } catch {
    return 'Clip';
  }
}
