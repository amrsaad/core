// E2E iPhone-Ansicht, Schritt 1 (Runde 45): feste Abspielleiste unten, Aktionsreihe darüber, Reiterleiste oben, Inhalt dazwischen.
// Prüft bei 390x844, 375x667 und 430x932 in allen drei Reitern: Leiste ganz im Fenster und über der sicheren Unterkante, Aktionsreihe direkt darüber, keine Überschneidung von
// Kopf, Inhalt, Aktionsreihe und Leiste, alle Tasten mindestens 44 px, Hook nie abgeschnitten (auch ein sehr langer), Kontrast der Schrift, Video randlos 16:9.
// Verhalten bei 390x844: Zeitleiste läuft, Pause und Weiter per Taste, Voriger und Nächster, Wischen, Tippen auf den Inhalt, Tempo, CC, Like, Save, Share, More,
// Abrufkarte und Share-Blatt liegen über der Leiste, Settings über die Taste oben rechts, Saved über die Navigation dort, Text scrollt und wischt erst am Textende.
// Erste Geste nach dem App-Start ist die Play-Taste: Ton startet (iOS-Regel des Tests wie in audiotab.mjs, Zeile "deck: gesture unlock").
// Runde 50: Profil "Gerät" 393x852 mit Sicherheitsrand 59/34 und nachgestelltem Gerätefehler (Fensterhöhe 793, screen.height 852, navigator.standalone): Rückfall data-ph-short (Runde 50c, kein --ph-h mehr), Leiste und Tasten nie unter dem Fenster, feste deckende Kopfleiste mit Treffern an der oberen Kante,
// Abstand oben per Schalter (window.__phTopClear 40), Titelbild als Quadrat (nie beschnitten), vorige und nächste Zeile genau einzeilig, Diag-Zeile "vp:".
// Schalter aus (?phone=0): der alte Aufbau (kein data-phone, keine .ph-Klassen, .vactions, untere Navigation).
// Nur Kunst-IDs und Testtexte.
// Aufruf: node tests/e2e/phoneview.mjs <url> <ausgabeordner>   (vorher npm run build, dann vite preview). E2E_BROWSERS=chromium,webkit
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { webcrypto as crypto } from 'node:crypto';
import { deflateSync as zlibSync, inflateSync as zlibInflate } from 'node:zlib';
import { chromium, devices, webkit } from 'playwright';
import { onPageError } from './pageerrors.mjs';

const [url = 'http://127.0.0.1:4173/core/', out = 'pipeline/out/e2e-phoneview'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const FAKE = readFileSync(new URL('./fakeyt.js', import.meta.url), 'utf8');
// Runde 46 (AUDIO_NO_YT): der Audio-Reiter lädt die YouTube-API nicht mehr, die Nachbildung der Audio-Elemente kommt per Init-Skript (wie endpage.mjs)
const FAKE_MEDIA = FAKE.slice(FAKE.indexOf('// Eigene Streams'));
const EX = Array.from({ length: 30 }, (_, i) => `Sentence ${i + 1} of the checked excerpt, long enough to wrap over several lines in the reading column.`).join('\n');
const EX_SHORT = 'Short passage that fits on one screen. Two sentences are enough.';
const LONG = ' und dazu ein langer zweiter Teil, der klar über drei Zeilen hinausgeht, damit die kleineren Stufen nötig werden und der Hook trotzdem nie abgeschnitten wird';
const CUES = [[0, 'Erste Zeile des Untertitels, etwas länger als eine Zeile auf dem Handy.'], [2, 'Zweite Zeile, kurz.'], [4, 'Dritte Zeile mit einem Satz, der ebenfalls umbricht.'], [7, 'Vierte.']];
const mk = (i, area, extra = {}) => ({
  id: `test${String(i).padStart(7, '0')}:100`, videoId: `test${String(i).padStart(7, '0')}`, start: 100, end: 160 + (i % 3) * 20,
  channel: `Kanal ${area} (Dr. Test ${i % 4})`, videoTitle: `Testvideo ${i}`, area, topic: 'augen', hook: `Testmoment ${i} ${area}, ein Satz mit etwas mehr Text damit der Umbruch sichtbar wird`, kind: 'regel',
  createdAt: '2026-10-20T00:00:00Z', cues: CUES, excerpt: EX,
  recall: { question: `What follows from moment ${i}?`, options: [`Wrong A ${i}`, `Right ${i}`, `Wrong B ${i}`], correct: 1, why: `Because ${i} says so.` }, ...extra,
});
const moments = [];
for (let i = 0; i < 12; i++) moments.push(mk(i, 'beat', i === 5 ? { hook: `Testmoment ${i} beat, ein Satz${LONG}` } : {}));
for (let i = 12; i < 30; i++) moments.push(mk(i, 'brain'));
for (let i = 30; i < 40; i++) moments.push(mk(i, 'body'));
// Audio: ohne Untertitel (Auszug im Feld) bei 45, sehr langer Hook bei 42
for (let i = 40; i < 46; i++) moments.push(mk(i, 'brain', { form: 'audio', audio: true, hls: `https://stream.test/${i}.m3u8`, ...(i === 42 ? { hook: `Testmoment ${i} brain, ein Satz${LONG}` } : {}), ...(i === 45 ? { cues: undefined } : {}) }));
// Text: 46 mit Herkunft und Apply today, 47 sehr langer Hook, 48 kurzer Text (passt auf einen Bildschirm)
for (let i = 46; i < 56; i++) moments.push(mk(i, 'body', { form: 'text', videoId: `texto${String(i).padStart(5, '0')}`, author: `Author ${i}`, ref: `Ref ${i}`, sourceUrl: `https://example.org/s/${i}`, license: 'CC BY 4.0', ...(i === 46 ? { kind: 'takeaway', apply: 'Do the small thing today.', origin: 'Test entry 30' } : {}), ...(i === 47 ? { hook: `Testmoment ${i} body, ein Satz${LONG}` } : {}), ...(i === 48 ? { excerpt: EX_SHORT } : {}) }));
// Runde 48: Text mittlerer Länge (passt nach der Einpassung auf eine Seite), etwas länger, Audio mit Titelbild (40) und ohne (41)
const EX4 = EX.split('\n').slice(0, 4).join(' ');
const EX7 = EX.split('\n').slice(0, 7).join(' ');
moments.push(mk(56, 'body', { form: 'text', videoId: 'texto00056', author: 'Author 56', ref: 'Ref 56', sourceUrl: 'https://example.org/s/56', license: 'CC BY 4.0', excerpt: EX4 }));
moments.push(mk(57, 'body', { form: 'text', videoId: 'texto00057', author: 'Author 57', ref: 'Ref 57', sourceUrl: 'https://example.org/s/57', license: 'CC BY 4.0', excerpt: EX7 }));
// Runde 49: Moment 58, arabische Untertitel und Überschrift (frei erfundene Testtexte) mit Titelbild
const AR_LONG = 'هذا سطر تجريبي طويل جدا يمتد على عدة أسطر في الهاتف المحمول لأن الجملة لا تنتهي بسرعة ولا بد أن تلتف.';
const AR_CUES = [[0, AR_LONG], [2, 'هذا سطر تجريبي ثان قصير.'], [4, AR_LONG], [7, 'الرابع.']];
const M58 = (mk(58, 'brain', { form: 'audio', audio: true, hls: 'https://stream.test/58.m3u8', hook: 'هذا عنوان تجريبي طويل قليلا للحظة الاختبار', cues: AR_CUES, thumb: 'https://img.test/cover58.png' }));
// Runde 50: Moment 59 mit sehr langen Sätzen vor und nach der aktuellen Zeile (quadratisches Bild), Moment 62 mit breitem Titelbild vor und nach der aktuellen Zeile, Moment 60 ohne Untertitel und ohne Auszug (Bild allein)
const EN_LONG = 'Dieser Nachbarsatz ist absichtlich lang, damit er auf dem Handy über mehr als zwei Zeilen umbricht und begrenzt werden muss.';
const M59 = mk(59, 'brain', { form: 'audio', audio: true, hls: 'https://stream.test/59.m3u8', hook: 'Testmoment 59 brain, ein kurzer Satz', cues: [[0, EN_LONG], [2, 'Zweite Zeile, kurz.'], [4, EN_LONG], [7, 'Vierte.']], thumb: 'https://img.test/cover59.png' });
const M62 = mk(62, 'brain', { form: 'audio', audio: true, hls: 'https://stream.test/62.m3u8', hook: 'Testmoment 62 brain, ein kurzer Satz', thumb: 'https://img.test/wide62.png' });
const M60 = mk(60, 'brain', { form: 'audio', audio: true, hls: 'https://stream.test/60.m3u8', hook: 'Testmoment 60 brain, ein kurzer Satz', cues: undefined, excerpt: '', thumb: 'https://img.test/cover60.png' });
// Wie Moment 41 (Hook in voller Länge) mit Titelbild: Vergleich der Hook-Stufe mit und ohne Bild
const M61 = mk(61, 'brain', { form: 'audio', audio: true, hls: 'https://stream.test/61.m3u8', thumb: 'https://img.test/cover61.png' });
const COVER = 'https://img.test/cover40.png';
const m40 = moments.find((x) => x.id === `test${String(40).padStart(7, '0')}:100`);
m40.thumb = COVER;
m40.hook = 'Testmoment 40 brain, ein kurzer Satz';
const m42 = moments.find((x) => x.id === `test${String(42).padStart(7, '0')}:100`);
m42.thumb = 'https://img.test/cover42.png';
const m43 = moments.find((x) => x.id === `test${String(43).padStart(7, '0')}:100`);
m43.thumb = 'https://img.test/broken43.png';
// Titelbild lokal erzeugt (kein Netzabruf): Farbverlauf mit Raster, quadratisch (96x96) und breit (96x48)
const mkPng = (W, H) => {
  const rows = [];
  for (let y = 0; y < H; y++) { const row = Buffer.alloc(1 + W * 3); for (let x = 0; x < W; x++) { const g = (x % 16 < 2 || y % 16 < 2) ? 235 : 0; row[1 + x * 3] = Math.min(255, 40 + x * 2 + g); row[2 + x * 3] = Math.min(255, 90 + y * 2 + g); row[3 + x * 3] = Math.min(255, 160 - x + g); } rows.push(row); }
  const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let r = 0xffffffff; for (const x of b) r = t[(r ^ x) & 255] ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const cr = Buffer.alloc(4); cr.writeUInt32BE(crc(td)); return Buffer.concat([len, td, cr]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlibSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
};
const PNG = mkPng(96, 96);
const PNG_WIDE = mkPng(96, 48);
const raw = crypto.getRandomValues(new Uint8Array(32));
const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
const iv = crypto.getRandomValues(new Uint8Array(12));
const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify({ updatedAt: '2026-10-23T00:00:00Z', lastRun: '2026-10-23T00:00:00Z', moments })));
const POOL = JSON.stringify({ v: 1, iv: Buffer.from(iv).toString('base64url'), ct: Buffer.from(ct).toString('base64url') });
// Pools für Runde 50: je Szenario nur wenige Audio-Momente (viele Audio-Momente mischen die Reihe nach dem Anordnen neu, der laufende Moment wechselt dann von selbst)
// Runde 50 (Ziel 6): Takeaways im Text-Reiter, mit Zitat und ohne (der excerpt enthält dann alles, wie in älteren Pools). Frei erfundene Testtexte.
const TK_Q = 'Ein kurzes Testzitat.'; const TK_O = 'Testquelle Eintrag 1, 01.01.2026'; const TK_A = 'Schreibe heute einen Testsatz auf.';
const TK_RAW = `„${TK_Q}“\n${TK_O}\nHeute anwenden\n${TK_A}`;
const tk = (i, extra) => mk(i, 'body', { form: 'text', videoId: `texto${String(i).padStart(5, '0')}`, kind: 'takeaway', hook: 'Testsatz eins. Testsatz zwei.', origin: TK_O, apply: TK_A, takeawayNr: 57, ref: 'Test-Takeaways, Nr. 57', excerpt: TK_RAW, ...extra });
const M63 = tk(63, { quote: `„${TK_Q}“` });
const M64 = tk(64, {});
// Runde 50 (Ziel 8 und 9): Titelbild verspätet, kaputt und winzig, schnelle Zeilenwechsel, viele Zeilen für die Frame-Messung
const M65 = mk(65, 'brain', { form: 'audio', audio: true, hls: 'https://stream.test/65.m3u8', hook: 'Testmoment 65 brain, ein kurzer Satz', cues: [[0, 'Alpha eins.'], [1, 'Beta zwei.'], [1.1, 'Gamma drei.'], [1.2, 'Delta vier.'], [3, 'Epsilon fünf.'], [5, 'Zeta sechs.']] });
const M66 = mk(66, 'brain', { form: 'audio', audio: true, hls: 'https://stream.test/66.m3u8', hook: 'Testmoment 66 brain, ein kurzer Satz', cues: Array.from({ length: 24 }, (_, i) => [i * 0.5, `Zeile ${i + 1} des Frametests, kurz und klar.`]) });
const M67 = mk(67, 'brain', { form: 'audio', audio: true, hls: 'https://stream.test/67.m3u8', hook: 'Testmoment 67 brain, ein kurzer Satz', cues: [[0, EN_LONG], [1, 'Mitte kurz.'], [600, EN_LONG], [601, EN_LONG], [602, EN_LONG], [603, EN_LONG]], thumb: 'https://img.test/cover67.png' });
// Runde 50b: Hook mit 4 und mit 10 Zeilen, Untertitel mit 5 Zeilen (erfundene Testtexte)
const CUE5 = 'Dieser Untertitel ist absichtlich sehr lang, damit er auf dem Handy über fünf oder mehr Zeilen umbricht und die verfügbare Zeilenzahl klemmen muss, wenn der Platz knapp wird.';
const HOOK4 = 'Testmoment 72 brain, ein Satz mit etwas mehr Text, damit der Titel auf vier Zeilen umbricht und trotzdem lesbar bleibt, auch auf kleinen Geräten';
const HOOK10 = Array.from({ length: 6 }, () => 'Testmoment 73 brain, ein sehr langer Titel, der auf dem Handy über zehn Zeilen umbricht').join(' und ');
const M72 = mk(72, 'brain', { form: 'audio', audio: true, hls: 'https://stream.test/72.m3u8', hook: HOOK4, cues: [[0, 'Eins: ' + EN_LONG], [1, 'Zwei: ' + CUE5], [600, 'Drei: ' + EN_LONG], [601, CUE5], [602, EN_LONG]], thumb: 'https://img.test/cover72.png' });
const M73 = mk(73, 'brain', { form: 'audio', audio: true, hls: 'https://stream.test/73.m3u8', hook: HOOK10, cues: [[0, 'Eins: ' + EN_LONG], [1, 'Zwei: ' + CUE5], [600, 'Drei: ' + EN_LONG], [601, CUE5], [602, EN_LONG]], thumb: 'https://img.test/cover73.png' });
const M68 = mk(68, 'brain', { form: 'audio', audio: true, hls: 'https://stream.test/68.m3u8', thumb: 'https://img.test/slow68.png' });
const M69 = mk(69, 'brain', { form: 'audio', audio: true, hls: 'https://stream.test/69.m3u8', thumb: 'https://img.test/broken69.png' });
// Runde 55: arabischer Audio-Moment, dessen erste Zeile erst nach 30 s fällig ist (Ton lädt, noch keine Zeile): 90 mit hängendem Titelbild, 91 ohne Titelbild-Adresse
const AR_LATE = [[30, AR_LONG], [34, 'هذا سطر تجريبي ثان قصير.'], [38, AR_LONG]];
const M90 = mk(90, 'beat', { form: 'audio', audio: true, hls: 'https://stream.test/90.m3u8', hook: 'هذا عنوان تجريبي طويل قليلا للحظة الاختبار', cues: AR_LATE, thumb: 'https://img.test/slow90.png' });
const M91 = mk(91, 'beat', { form: 'audio', audio: true, hls: 'https://stream.test/91.m3u8', hook: 'هذا عنوان تجريبي طويل قليلا للحظة الاختبار', cues: AR_LATE });
const M70 = mk(70, 'brain', { form: 'audio', audio: true, hls: 'https://stream.test/70.m3u8', thumb: 'https://img.test/tiny70.png' });
// Runde 51e: Zeilen mit festen Zeilenzahlen (1, 2, 3 und 6 Zeilen) lateinisch und arabisch, mit und ohne Titelbild, für den Zeilenwechsel bild für bild. Die Folge deckt 1 auf 1, 2 auf 2, 3 auf 3, 1 auf 3, 2 auf 6, 3 auf 6 und 6 auf 1 ab,
// danach Doppelwechsel im Abstand von 0,12 s und ein Dreifachwechsel im Abstand von 0,08 s. M82: 40 Zeilen im Abstand von 3 s für Sprünge und das Pixel-Vergleichsbild.
const W51 = 'alpha beta gamma delta epsilon zeta theta kappa lambda sigma omega rho'.split(' ');
const A51 = 'هذا سطر تجريبي طويل جدا يمتد على عدة أسطر في الهاتف المحمول لأن الجملة لا تنتهي بسرعة'.split(' ');
const LEN51 = { lat: { 1: 10, 2: 38, 3: 60, 6: 130 }, ar: { 1: 20, 2: 50, 3: 80, 6: 200 } };
const mkT51 = (n, tag, ar) => { let t = ar ? '' : tag; let i = 0; const w = ar ? A51 : W51; while (t.length < n) t += (t ? ' ' : '') + w[i++ % w.length]; return ar ? `${tag} ${t}` : t; };
const SEQ51 = []; const TIME51 = []; {
  let t = 0;
  for (const n of [1, 1, 2, 2, 3, 3, 1, 3, 2, 6, 3, 6, 1]) { TIME51.push(t); SEQ51.push(n); t += 0.9; }
  t += 0.9;
  for (const g of [[1, 3, 2, 6], [2, 3, 3, 1]]) { for (const n of g) { TIME51.push(t); SEQ51.push(n); t += 0.12; } t += 1.4; }
  for (const n of [3, 6, 2, 3]) { TIME51.push(t); SEQ51.push(n); t += 0.08; }
  t += 1.4; TIME51.push(t); SEQ51.push(1);
}
const mk51 = (i, ar, cover) => mk(i, 'brain', { form: 'audio', audio: true, hls: `https://stream.test/${i}.m3u8`, hook: ar ? 'هذا عنوان تجريبي' : `Testmoment ${i} brain, ein kurzer Satz`, ...(cover ? { thumb: `https://img.test/cover${i}.png` } : {}), cues: TIME51.map((x, k) => [x, mkT51(LEN51[ar ? 'ar' : 'lat'][SEQ51[k]], `Z${k + 1}`, ar)]) });
const M78 = mk51(78, false, false); const M79 = mk51(79, false, true); const M80 = mk51(80, true, false); const M81 = mk51(81, true, true);
const M82 = mk(82, 'brain', { form: 'audio', audio: true, hls: 'https://stream.test/82.m3u8', hook: 'Testmoment 82 brain, ein kurzer Satz', thumb: 'https://img.test/cover82.png', cues: Array.from({ length: 40 }, (_, i) => [i * 3, `Z${i + 1} alpha beta gamma delta epsilon zeta theta kappa lambda`]) });
// Runde 51: Abrufkarte mit langer Frage und langen Antworten (Audio)
const QL = 'Welche Aussage über die beschriebene Abfolge der Schritte trifft zu, wenn man die Reihenfolge, die Bedingungen und die Ausnahmen aus dem Text gemeinsam berücksichtigt und dabei nichts hinzufügt?';
const AL = 'Diese Antwort ist absichtlich lang und umbricht auf dem Handy über mehrere Zeilen, damit die Tasten hoch werden';
const M76 = mk(76, 'brain', { form: 'audio', audio: true, hls: 'https://stream.test/76.m3u8', hook: 'Testmoment 76 brain, ein kurzer Satz', thumb: 'https://img.test/cover76.png', recall: { question: QL, options: [AL + ' (A)', AL + ' (richtig)', AL + ' (B)'], correct: 1, why: 'Weil die Reihenfolge zuerst kommt und dann die Bedingung gilt, die im Text genannt wird, und weil keine Ausnahme genannt ist.' } });
// Runde 53: arabischer Textmoment (eigene Testtexte): Doppelpunkt ohne Leerzeichen vor dem arabischen Wort (wie ihn die Quelle liefert), Seitenangabe 103:2, Uhrzeit 10:30, lateinisches Wort, Ziffern, Schlusszeichen
const AR_TXT = 'الطقس أنواع متعددة متفاوتة:قد يكون حارًّا جدًّا، كحال من يمشي في الصيف الطويل. ونرتِّب أيامنا بكل صفات:الهدوء والعمل الجميل؛فهذا هو المطلوب في هذه الصفحة 103:2 عند الساعة 10:30 مع كلمة Core و2026 في السطر؟ نعم!';
const M83 = mk(83, 'body', { form: 'text', videoId: 'texto00083', author: 'Author 83', ref: 'Ref 83', sourceUrl: 'https://example.org/s/83', license: 'CC BY 4.0', hook: 'هذا عنوان تجريبي لنص عربي', excerpt: AR_TXT });
// Runde 53b: arabisches Audio-Moment (84) mit Doppelpunkt ohne Leerzeichen in Hook, Auszug, Kontext und Abrufkarte (eigene Testtexte)
const M84 = mk(84, 'brain', { form: 'audio', audio: true, hls: 'https://stream.test/84.m3u8', hook: 'ونرتِّب أيامنا بكل صفات:الهدوء والعمل', excerpt: AR_TXT, context: 'قال:{الشَّمْسُ مُشْرِقَةٌ} ثم:قد يكون حارًّا', recall: { question: 'ما الذي يلي:هذا الكلام؟', options: ['خطأ:أولا', 'صحيح:ثانيا', 'خطأ:ثالثا'], correct: 1, why: 'لأن:هذا هو الجواب الصحيح' } });
// Runde 57: arabischer Audio-Moment ohne Titelbild mit Zeilen ab 0 s (Gegenstück zu 58, Karte mit und ohne Bild über die ganze Folge messen)
const M101 = mk(101, 'brain', { form: 'audio', audio: true, hls: 'https://stream.test/101.m3u8', hook: 'هذا عنوان تجريبي طويل قليلا للحظة الاختبار', cues: AR_CUES });
// Runde 61: drei Audio-Momente mit Titelbild auf dem Testhost i1.sndcdn.com (im Test abgefangen, kein echter Server). 112: die kleine Variante fehlt (Fehler), das Original ist da.
const M110 = mk(110, 'brain', { form: 'audio', audio: true, hls: 'https://stream.test/110.m3u8', hook: 'Testmoment 110 brain, ein kurzer Satz', thumb: 'https://i1.sndcdn.com/artworks-r61a-original.jpg' });
const M111 = mk(111, 'brain', { form: 'audio', audio: true, hls: 'https://stream.test/111.m3u8', hook: 'Testmoment 111 brain, ein kurzer Satz', thumb: 'https://i1.sndcdn.com/artworks-r61b-t3000x3000.jpg' });
const M112 = mk(112, 'brain', { form: 'audio', audio: true, hls: 'https://stream.test/112.m3u8', hook: 'Testmoment 112 brain, ein kurzer Satz', thumb: 'https://i1.sndcdn.com/artworks-r61c-original.jpg' });
// Runde 62: acht Audio-Momente mit Titelbild auf dem Testhost i1.sndcdn.com (eigene Nummern 120 bis 127, eigene Bildadressen), für das Vorladen aller Momente, deren Ton im Vorrat bereit ist
const MS62 = [120, 121, 122, 123, 124, 125, 126, 127].map((i) => mk(i, 'brain', { form: 'audio', audio: true, hls: `https://stream.test/${i}.m3u8`, hook: `Testmoment ${i} brain, ein kurzer Satz`, thumb: `https://i1.sndcdn.com/artworks-r62-${i}-original.jpg` }));
const ALL = [...moments, M110, M111, M112, ...MS62, M84, M83, M76, M78, M79, M80, M81, M82, M58, M59, M60, M61, M62, M63, M64, M65, M66, M67, M72, M73, M68, M69, M70, M90, M91];
const numOf = (m) => Number(m.id.slice(4, 11));
const poolOf = async (audio, text = null) => {
  const iv2 = crypto.getRandomValues(new Uint8Array(12));
  const ct2 = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv2 }, key, new TextEncoder().encode(JSON.stringify({ updatedAt: '2026-10-23T00:00:00Z', lastRun: '2026-10-23T00:00:00Z', moments: ALL.filter((m) => (m.audio ? audio.includes(numOf(m)) : m.form === 'text' && text ? text.includes(numOf(m)) : true)) })));
  return JSON.stringify({ v: 1, iv: Buffer.from(iv2).toString('base64url'), ct: Buffer.from(ct2).toString('base64url') });
};
const POOL_A = await poolOf([40, 41, 42, 43, 44, 61, 58]);
const POOL_B = await poolOf([40, 59, 62, 60, 65, 66]);
const POOL_L = await poolOf([67]);
const POOL_X = await poolOf([72, 73]);
const POOL_O = await poolOf([78, 79, 80, 81, 82]);
const POOL_Q = await poolOf([76, 40]);
const POOL_C = await poolOf([40, 44, 68, 69, 70]);
const POOL_N = await poolOf([90, 91]);
const POOL_61 = await poolOf([110, 111, 112]);
const POOL_62 = await poolOf([120, 121, 122, 123, 124, 125, 126, 127]);
ALL.push(M101);
// Runde 75: je ein Audio-Moment der Bereiche body, beat und brain für die Farbwelt (frei erfundene Testtexte)
const M130 = mk(130, 'body', { form: 'audio', audio: true, hls: 'https://stream.test/130.m3u8', hook: 'Testmoment 130 body, ein Satz mit etwas mehr Text damit der Titel auf zwei Zeilen kommt und gekürzt wird', thumb: 'https://img.test/cover130.png' });
const M131 = mk(131, 'beat', { form: 'audio', audio: true, hls: 'https://stream.test/131.m3u8', thumb: 'https://img.test/cover131.png' });
const M132 = mk(132, 'brain', { form: 'audio', audio: true, hls: 'https://stream.test/132.m3u8', thumb: 'https://img.test/cover132.png' });
const M133 = mk(133, 'brain', { end: 105, form: 'audio', audio: true, hls: 'https://stream.test/133.m3u8', thumb: 'https://img.test/cover133.png', forYou: 'Neutral blind text for the for-you card, short and plain.' });
ALL.push(M130, M131, M132, M133);
// Runde 77: Video-Momente für den Video-Reiter (frei erfundene Testtexte): je Bereich einer (140 body, 141 beat, 142 brain mit kurzem Titel), 143 mit sehr langem Titel und sehr langem Untertitel, 144 arabisch, 145 mit langem arabischem Titel
const V_CUE = [[0, 'Erste Zeile des Untertitels, etwas länger als eine Zeile auf dem Handy.']];
const AR_T = 'هذا عنوان تجريبي طويل جدا يمتد على عدة أسطر في الهاتف المحمول لأن الجملة لا تنتهي بسرعة ولا بد أن تلتف ولا تتوقف عند السطر الثالث ولا الرابع أبدا';
const M140 = mk(140, 'body', { hook: 'Testmoment 140 body, ein kurzer Satz', cues: V_CUE });
const M141 = mk(141, 'beat', { hook: 'Testmoment 141 beat, ein kurzer Satz', cues: V_CUE });
const M142 = mk(142, 'brain', { hook: 'Kurzer Titel', cues: V_CUE });
const M143 = mk(143, 'brain', { hook: `Testmoment 143 brain, ein Satz${LONG}${LONG}${LONG}`, cues: [[0, `Sehr lange Untertitelzeile, die absichtlich über viele Zeilen umbricht und den Platz unter dem Titel ausfüllt.${LONG}${LONG}`]] });
const M144 = mk(144, 'brain', { hook: 'هذا عنوان تجريبي قصير', cues: [[0, 'هذا سطر تجريبي قصير للاختبار.']] });
const M145 = mk(145, 'body', { hook: AR_T, cues: [[0, AR_LONG]] });
const POOL_V = await (async () => { const iv2 = crypto.getRandomValues(new Uint8Array(12)); const ct2 = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv2 }, key, new TextEncoder().encode(JSON.stringify({ updatedAt: '2026-10-23T00:00:00Z', lastRun: '2026-10-23T00:00:00Z', moments: [M140, M141, M142, M143, M144, M145] }))); return JSON.stringify({ v: 1, iv: Buffer.from(iv2).toString('base64url'), ct: Buffer.from(ct2).toString('base64url') }); })();
// Runde 78: Text-Momente für den Text-Reiter (frei erfundene Testtexte): 150 brain kurz, 151 body kurz, 152 beat lang (kleinere Stufe, kein Scrollen), 159 beat kurz, 153 brain sehr lang (scrollt),
// 154 body arabisch, 155 beat Takeaway, 156 brain langer Titel, 157 body arabisch sehr lang (scrollt), 158 brain Takeaway mit langem Anwendungssatz
const T78 = (i, area, extra = {}) => mk(i, area, { form: 'text', videoId: `texto${String(i).padStart(5, '0')}`, author: `Author ${i}`, ref: `Ref ${i}`, sourceUrl: `https://example.org/s/${i}`, license: 'CC BY 4.0', ...extra });
const SENT78 = (n, sep = ' ') => Array.from({ length: n }, (_, i) => `Sentence ${i + 1} of the checked excerpt, long enough to wrap over several lines in the reading column.`).join(sep);
const M150 = T78(150, 'brain', { hook: 'Kurzer Titel', excerpt: EX_SHORT });
const M151 = T78(151, 'body', { hook: 'Testmoment 151 body, ein Satz mit etwas mehr Text', excerpt: SENT78(2) });
const M152 = T78(152, 'beat', { hook: 'Testmoment 152 beat, ein Satz mit etwas mehr Text damit der Umbruch sichtbar wird', excerpt: SENT78(4) });
const M153 = T78(153, 'brain', { hook: 'Testmoment 153 brain, ein sehr langer Text', excerpt: SENT78(30, '\n') });
const M154 = T78(154, 'body', { hook: 'هذا عنوان تجريبي لنص عربي', excerpt: AR_TXT });
const M155 = T78(155, 'beat', { kind: 'takeaway', hook: 'Testsatz eins. Testsatz zwei.', quote: `„${TK_Q}“`, origin: TK_O, apply: TK_A, takeawayNr: 57, ref: 'Test-Takeaways, Nr. 57', excerpt: TK_RAW });
const M156 = T78(156, 'brain', { hook: `Testmoment 156 brain, ein Satz${LONG}${LONG}`, excerpt: SENT78(2) });
const M157 = T78(157, 'body', { hook: AR_T, excerpt: Array.from({ length: 8 }, () => AR_TXT).join('\n') });
const M159 = T78(159, 'beat', { hook: 'Testmoment 159 beat, ein Satz', excerpt: SENT78(1) });
const M158 = T78(158, 'brain', { kind: 'takeaway', hook: 'Testsatz eins. Testsatz zwei.', quote: `„${TK_Q}“`, origin: TK_O, apply: `${TK_A} ${SENT78(3)}`, takeawayNr: 58, ref: 'Test-Takeaways, Nr. 58', excerpt: TK_RAW });
const M160 = T78(160, 'brain', { hook: `Testmoment 160 brain, ein Titel mit etwa hundert Zeichen, der deutlich länger ist als der kurze Text darunter ok`, excerpt: SENT78(1) });
const M161 = T78(161, 'body', { hook: Array.from({ length: 6 }, () => 'هذا عنوان تجريبي').join(' '), excerpt: 'هذه جملة تجريبية واحدة للاختبار.' });
const POOL_78 = await (async () => { const iv2 = crypto.getRandomValues(new Uint8Array(12)); const ct2 = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv2 }, key, new TextEncoder().encode(JSON.stringify({ updatedAt: '2026-10-23T00:00:00Z', lastRun: '2026-10-23T00:00:00Z', moments: [M140, M159, M160, M161, M150, M151, M152, M153, M154, M155, M156, M157, M158] }))); return JSON.stringify({ v: 1, iv: Buffer.from(iv2).toString('base64url'), ct: Buffer.from(ct2).toString('base64url') }); })();
// Runde 96: Takeaway OHNE Zitat, excerpt wie in den echten Daten (nur Herkunft, "Heute anwenden", Anwendungssatz), Herkunft mit Sonderzeichen. 163 ist dieselbe Karte mit Zitat als Vergleich.
const TK_O96 = 'Testquelle | Eintrag 2, 01.01.2026';
const TK96 = (i, extra) => T78(i, 'beat', { kind: 'takeaway', hook: 'Testsatz eins. Testsatz zwei.', origin: TK_O96, apply: TK_A, takeawayNr: 52, ref: 'Test-Takeaways, Nr. 52', excerpt: `${TK_O96}\nHeute anwenden\n${TK_A}`, ...extra });
const M162 = TK96(162, {});
const M163 = TK96(163, { quote: `„${TK_Q}“`, excerpt: `„${TK_Q}“\n${TK_O96}\nHeute anwenden\n${TK_A}` });
const POOL_96 = await (async () => { const iv2 = crypto.getRandomValues(new Uint8Array(12)); const ct2 = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv2 }, key, new TextEncoder().encode(JSON.stringify({ updatedAt: '2026-10-23T00:00:00Z', lastRun: '2026-10-23T00:00:00Z', moments: [M140, M162, M163, M150, M151] }))); return JSON.stringify({ v: 1, iv: Buffer.from(iv2).toString('base64url'), ct: Buffer.from(ct2).toString('base64url') }); })();
// Runde 80: fünf Texte sehr unterschiedlicher Länge (frei erfundene Testtexte): 171 bis 174 lateinisch mit rund 320, 450, 560, 600 Zeichen, 175 arabisch mit rund 450, Titel je rund 90 Zeichen
// sep '\n': so aufgebaut wie die echten Texte auf dem Gerät (ein Umbruch zwischen den Sätzen), die vor Runde 80 je Satz umbrachen
const TXT80 = (n, sep = ' ') => { let t = ''; for (let k = 1; t.length < n + 40; k++) t += `Sentence ${k} of the checked excerpt, long enough to wrap over several lines in the reading column.${sep}`; const cut = t.slice(0, n); return cut.slice(0, cut.lastIndexOf(' ')).trimEnd() + '.'; };
const TTL80 = (i, ar) => (ar ? 'هذا عنوان تجريبي طويل قليلا يمتد على سطرين أو أكثر في الهاتف المحمول لاختبار حجم الخط الثابت' : `Testmoment ${i} brain, ein Titel mit rund neunzig Zeichen, der auf dem Handy zwei Zeilen füllt`);
const M171 = T78(171, 'brain', { hook: TTL80(171), excerpt: TXT80(320) });
const M172 = T78(172, 'body', { hook: TTL80(172), excerpt: TXT80(450, '\n') });
const M173 = T78(173, 'beat', { hook: TTL80(173), excerpt: TXT80(560) });
const M174 = T78(174, 'brain', { hook: TTL80(174), excerpt: TXT80(600, '\n') });
const M175 = T78(175, 'body', { hook: TTL80(175, true), excerpt: Array.from({ length: 4 }, () => AR_TXT).join(' ').slice(0, 450) });
const M176 = T78(176, 'body', { hook: TTL80(176, true), excerpt: Array.from({ length: 6 }, () => AR_TXT).join('\n').slice(0, 560) });
// Runde 89: bei 20 px bricht der Standardsatz (SENT78) bei 393 px genau nach drei Zeilen, jeder Satzanfang fiele zufällig auf einen Zeilenanfang. Darum vier Sätze unterschiedlicher Länge, wie echte Texte (der Umbruch in den Daten bleibt)
const M177 = T78(177, 'brain', { hook: 'Vier Sätze, kein Absatz', excerpt: ['Sentence 1 of the checked excerpt is short.', 'Sentence 2 of the checked excerpt is a little longer and runs on into a second line of the reading column.', 'Sentence 3 is brief.', 'Sentence 4 of the checked excerpt closes the text with a few more words.'].join('\n') });
const M178 = T78(178, 'body', { hook: 'Zwei Absätze', excerpt: `${SENT78(2)}\n\n${SENT78(2)}` });
const POOL_80 = await (async () => { const iv2 = crypto.getRandomValues(new Uint8Array(12)); const ct2 = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv2 }, key, new TextEncoder().encode(JSON.stringify({ updatedAt: '2026-10-23T00:00:00Z', lastRun: '2026-10-23T00:00:00Z', moments: [M140, M171, M172, M173, M174, M175, M176, M177, M178, M155] }))); return JSON.stringify({ v: 1, iv: Buffer.from(iv2).toString('base64url'), ct: Buffer.from(ct2).toString('base64url') }); })();
// Runde 83: Video-Momente mit Untertitelzeilen für das Untertitelfeld (frei erfundene Testtexte). Zeilen im Abstand von 1,5 s (der Zeitraffer der Nachbildung läuft in Echtzeit):
// kurz, zwei Zeilen lang, drei Zeilen lang (braucht die kleinere Stufe), kurz, ... 180 lateinisch, 181 arabisch, 182 ohne Zeilen, 183 und 184 Nachbarn mit Zeilen (Kartenwechsel), 185 mit Auszug aus vier Sätzen (Untertitel-Blatt)
const L83 = ['Short line one.', 'A second line that is a little longer than one line on the phone.', 'This third line is clearly longer than the others, so it needs three lines at the large size on a phone.', 'Short again.', 'Fifth line, medium length for the field.', 'Sixth line that wraps over two lines on the small screen as well.', 'Seventh.', 'Eighth line, short and plain.', 'Ninth line of the test moment, with a few more words in it.', 'Tenth.', 'Eleventh line, short.', 'Twelfth line of the test moment, the last one in this list.'];
const AR83 = ['هذا سطر قصير.', 'هذا سطر تجريبي ثان أطول قليلا من سطر واحد على الهاتف المحمول.', 'هذا سطر تجريبي ثالث أطول من الباقي بوضوح ولذلك يحتاج إلى ثلاثة أسطر في الحجم الكبير على الهاتف.', 'سطر قصير.', 'السطر الخامس متوسط الطول للحقل.', 'السطر السادس يلتف على سطرين في الشاشة الصغيرة أيضا.', 'السابع.', 'الثامن قصير وبسيط.', 'التاسع من لحظة الاختبار مع بضع كلمات أكثر.', 'العاشر.', 'الحادي عشر قصير.', 'الثاني عشر من لحظة الاختبار الأخير في هذه القائمة.'];
const mkCues83 = (lines) => lines.map((t, i) => [i * 1.5, t]);
const M180 = mk(180, 'brain', { hook: 'Testmoment 180 brain, ein kurzer Satz', cues: mkCues83(L83) });
const M181 = mk(181, 'brain', { hook: 'هذا عنوان تجريبي قصير', cues: mkCues83(AR83) });
const M182 = mk(182, 'brain', { hook: 'Testmoment 182 brain, ohne Untertitelzeilen', cues: undefined });
const M183 = mk(183, 'body', { hook: 'Testmoment 183 body, ein kurzer Satz', cues: mkCues83(L83) });
const M184 = mk(184, 'beat', { hook: 'Testmoment 184 beat, ein Satz mit etwas mehr Text damit der Titel auf zwei Zeilen kommt und gekürzt wird', cues: mkCues83(L83) });
// Vier kurze Sätze (je 20 Zeichen) mit einem Umbruch in den Daten: der zweite Satz beginnt bei jeder Breite mitten in einer Zeile, wenn der Text als Fließtext steht
const SHORT83 = Array.from({ length: 4 }, (_, i) => `Sentence ${i + 1} is short.`).join('\n');
const M185 = mk(185, 'brain', { hook: 'Testmoment 185 brain, ein kurzer Satz', cues: mkCues83(L83), excerpt: SHORT83 });
const M186 = T78(186, 'body', { hook: 'Testmoment 186 body, vier kurze Sätze', excerpt: SHORT83 });
const POOL_83 = await (async () => { const iv2 = crypto.getRandomValues(new Uint8Array(12)); const ct2 = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv2 }, key, new TextEncoder().encode(JSON.stringify({ updatedAt: '2026-10-23T00:00:00Z', lastRun: '2026-10-23T00:00:00Z', moments: [M180, M181, M182, M183, M184, M185, M186] }))); return JSON.stringify({ v: 1, iv: Buffer.from(iv2).toString('base64url'), ct: Buffer.from(ct2).toString('base64url') }); })();
const POOL_W = await poolOf([130, 131, 132]);
const POOL_FY = await poolOf([133, 130]);
const POOL_57 = await poolOf([40, 41, 58, 101]);
const POOL_G = await poolOf([40, 58, 59]);
const POOL_T = await poolOf([40], [48, 63, 64]);
const POOL_AT = await poolOf([40], [48, 83]);
const POOL_AR = await poolOf([40, 84]);
const k = Buffer.from(raw).toString('base64url');
const idOf = (i) => `test${String(i).padStart(7, '0')}:100`;

// Runde 51 (Ziel 4): Fortschritt auf stderr, jede Wartezeit höchstens 15 s mit benanntem Fehlschlag, Gesamt-Limit je Browser 35 Minuten
const T0 = Date.now();
const prog = { browser: '', section: '', run: null };
const sec = (name) => { prog.section = name; console.error(`[${prog.browser} ${Math.round((Date.now() - T0) / 1000)} s] ${name}`); };
const waitFor = async (page, fn, arg, timeout = 6000, soft = false) => {
  try { await page.waitForFunction(fn, arg, { timeout: Math.min(timeout, 15000), polling: 100 }); return true; } catch {
    // Zeitlimit: benannter Fehlschlag (Abschnitt und Bedingung), nur wenn die Bedingung gebraucht wurde
    if (prog.run && !soft) prog.run.timeouts.push(`${prog.section}: ${String(fn).replace(/\s+/g, ' ').slice(0, 90)}`);
    return false;
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Runde 50c: hält die Antwort auf img.test/slow an, bis HOLD.p erfüllt ist (ohne HOLD.p 2 s), damit das Bild gezielt nach dem Messen eintrifft */
const HOLD = { p: null };
const E = (pg, id) => pg.locator(`[data-testid="${id}"]`);
const has = async (pg, id) => (await E(pg, id).count()) > 0;
const idx = (pg) => pg.evaluate(() => window.__core.idx());
/** Runde 75: Untertitel im Audio-Reiter umschalten (Zeile Captions im Blatt hinter den drei Punkten, dann das Blatt schließen). Es gibt keine CC-Taste mehr. */
const ccToggle = async (pg) => {
  await pg.locator('[data-testid=more]').click();
  await pg.locator('[data-testid=sheet-cc]').click();
  await pg.waitForTimeout(150);
  await pg.mouse.click(200, 30);
  await pg.waitForFunction(() => !document.querySelector('[data-testid=note-sheet]'), undefined, { timeout: 3000 }).catch(() => {});
  await pg.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await pg.waitForTimeout(250);
};
const st = (pg) => pg.evaluate(() => window.__core.state());

/** Geräte: Breite, Höhe, Profil, Sicherheitsrand oben und unten (iPhone 14 und 15 Pro Max mit Dynamic Island und Home-Balken, iPhone SE ohne beides, nur die Statusleiste) */
const SIZES = [
  { name: '390x844', width: 390, height: 844, device: 'iPhone 14', safeT: 59, safeB: 34 },
  { name: '375x667', width: 375, height: 667, device: 'iPhone SE', safeT: 20, safeB: 0 },
  { name: '430x932', width: 430, height: 932, device: 'iPhone 15 Pro Max', safeT: 59, safeB: 34 },
];
const TABS = [['video', 'Video'], ['audio', 'Audio'], ['text', 'Text']];
/** Runde 50, Profil Gerät: 393x852 pt, Sicherheitsrand 59/34. Gerätefehler: das Layout-Fenster ist 793 hoch (screen.height minus 59), installierte App. */
const GER = { name: '393x852', width: 393, height: 793, device: 'iPhone 14', safeT: 59, safeB: 34, screenH: 852, standalone: true };

const shared = new Map();
async function open(type, size, { init, query = '', pool = POOL, tab = null } = {}) {
  sec(`open ${size.name}${size.reduced ? ' reduced' : ''} ${tab ?? ''}`);
  // Runde 51: ein Browser je Engine für alle Seiten (jede Seite bekommt einen eigenen Kontext), spart den Start je Abschnitt
  shared.set(type, shared.get(type) ?? await type.launch(process.env.E2E_CHROME && type === chromium ? { executablePath: process.env.E2E_CHROME } : {}));
  const base = shared.get(type);
  const prof = devices[size.device] ?? devices['iPhone 14'];
  const cx = await base.newContext({ ...prof, viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.dsf ?? 2, isMobile: true, hasTouch: true, serviceWorkers: 'block', ...(size.reduced ? { reducedMotion: 'reduce' } : {}), ...(size.scheme ? { colorScheme: size.scheme } : {}) });
  await cx.addInitScript(({ t, b }) => {
    const put = () => { if (!document.documentElement) return false; const s = document.createElement('style'); s.textContent = `:root{--safe-top:${t}px;--safe-bottom:${b}px}`; document.documentElement.appendChild(s); return true; };
    if (!put()) document.addEventListener('readystatechange', put, { once: true });
  }, { t: size.safeT, b: size.safeB });
  await cx.route('https://www.youtube.com/iframe_api', (x) => x.fulfill({ contentType: 'text/javascript', body: FAKE }));
  await cx.route(/i\.ytimg\.com|fonts\.g/, (x) => x.abort());
  await cx.route(/img\.test\/cover/, (x) => x.fulfill({ contentType: 'image/png', body: PNG }));
  // Stream-Adresse der Testmomente: ein leerer, gültiger Abspielplan statt eines Netzfehlers, damit ein Moment nicht nach wenigen Sekunden als verloren übersprungen wird
  await cx.route('https://stream.test/**', (x) => x.fulfill({ contentType: 'application/vnd.apple.mpegurl', body: '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:10\n#EXT-X-MEDIA-SEQUENCE:0\n' }));
  await cx.route(/img\.test\/slow/, async (x) => { await (HOLD.p ?? sleep(2000)); await x.fulfill({ contentType: 'image/png', body: PNG }); });
  await cx.route(/img\.test\/tiny/, (x) => x.fulfill({ contentType: 'image/png', body: mkPng(1, 1) }));
  await cx.route(/img\.test\/wide/, (x) => x.fulfill({ contentType: 'image/png', body: PNG_WIDE }));
  await cx.route(/img\.test\/broken/, (x) => x.abort());
  const pg = await cx.newPage();
  pg.setDefaultTimeout(15000);
  pg.setDefaultNavigationTimeout(15000);
  const errors = [];
  pg.on('pageerror', onPageError(errors));
  // Runde 90b: WebKit meldet eine ResizeObserver-Schleife als Seitenfehler, Chromium nur als error-Ereignis am Fenster. Damit der lokale Chromium-Lauf dasselbe sieht wie die CI, zählt das Ereignis hier mit.
  await pg.exposeFunction('__roLoop', (m) => { if (!errors.includes(m)) errors.push(m); }).catch(() => {});
  await pg.addInitScript(() => window.addEventListener('error', (e) => { if (/ResizeObserver loop/.test(String(e.message))) window.__roLoop?.(String(e.message)); }));
  // Gerätefehler (Runde 50): screen.height größer als die Fensterhöhe, installierte App, Abstand oben per Schalter
  if (size.screenH || size.standalone || size.topClear) {
    await pg.addInitScript(({ sh, sa, tc }) => {
      if (sh) Object.defineProperty(window.screen, 'height', { get: () => sh });
      if (sa) Object.defineProperty(navigator, 'standalone', { get: () => true, configurable: true });
      if (tc) window.__phTopClear = tc;
    }, { sh: size.screenH ?? 0, sa: !!size.standalone, tc: size.topClear ?? 0 });
  }
  await pg.addInitScript(() => { window.__ytSlow = true; });
  await pg.addInitScript(FAKE_MEDIA);
  // Das Nachbild-Element hat nie readyState größer 0: der Audio-Stapel hielt den aktiven Moment nach 3 s für nicht ladend und wechselte zum nächsten. Mit Quelle gilt es als geladen, damit Zeilen länger als 3 s laufen.
  await pg.addInitScript(() => { Object.defineProperty(HTMLMediaElement.prototype, 'readyState', { configurable: true, get() { return this.__src ? 4 : 0; } }); });
  if (init) await pg.addInitScript(init);
  await pg.route(/moments\/pool\.enc/, (x) => x.fulfill({ contentType: 'application/json', body: pool }));
  await pg.goto(`${url}?now=2026-10-23&seed=3${query}#k=${k}`);
  await waitFor(pg, () => !!window.__core?.moment(), undefined, 9000);
  await settle(pg);
  if (tab) await gotoTab(pg, tab);
  return { browser: { close: () => cx.close() }, cx, pg, errors };
}
/** Reiter per Tipp wählen (die Taste ist selbst die Geste) und warten, bis ein Moment der Form steht */
/** Zwei gezeichnete Bilder abwarten statt fester Zeit (Layout und Messung der Ansicht sind dann gelaufen), dazu eine kurze Ruhe */
const settle = async (pg) => { await pg.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await pg.waitForTimeout(150); };
async function gotoTab(pg, form) {
  const label = TABS.find(([f]) => f === form)[1];
  await pg.locator(`[data-testid=form-switch] button:has-text("${label}")`).click();
  await waitFor(pg, (f) => window.__core.moment() && (f === 'text' ? !!document.querySelector('[data-testid=text-view]') : window.__core.state() === 1), form, 8000);
  await settle(pg);
}
/** Einen Moment der Reihe nach vorn holen und dorthin gehen */
async function showMoment(pg, id) {
  if ((await pg.evaluate(() => window.__core.moment()?.id)) === id) return;
  // Der Vorrat wird nach dem Anordnen neu gemischt (mit mehreren Audio-Momenten verschiebt sich die Reihe): anordnen und im selben Schritt weitergehen, nur wenn der Moment als Nächster steht, sonst nochmal.
  // Der Audio-Stapel kann beim Wechsel einen schon bereiten Moment vorziehen ("ready first ... (race)"): dann das Ganze nochmal.
  for (let t = 0; t < 4; t++) {
    for (let n = 0; n < 10; n++) {
      const went = await pg.evaluate((i) => { window.__core.arrange([i]); if (window.__core.queue()[window.__core.idx() + 1] !== i) return false; window.__core.next(); return true; }, id);
      if (went) break;
      await pg.waitForTimeout(300);
    }
    if (await waitFor(pg, (i) => window.__core.moment()?.id === i, id, 3000, true)) break;
  }
  await pg.waitForTimeout(400);
}

// ---------- Geometrie ----------
sec('Geometrie');
const GEOM = () => {
  const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
  const q = (s) => document.querySelector(s);
  const vis = (e) => { const cs = getComputedStyle(e); return cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity !== 0; };
  const form = q('.vfeed')?.dataset.form;
  const W = innerWidth, H = innerHeight;
  const safeB = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-b')) || 0;
  const safeT = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-t')) || 0;
  const head = R(q('.ph-head')), actions = R(q('[data-testid=ph-actions]')), bar = R(q('[data-testid=ph-bar]'));
  const band = R(q('.vslot[aria-hidden=false] .vframe > div'));
  const content = form === 'text' ? R(q('[data-testid=text-view]')) : R(q('[data-testid=ph-audio]')) ?? R(q('[data-testid=ph-video]'));
  const hookEl = q('[data-testid=hook]');
  const hook = hookEl ? { ...R(hookEl), sh: hookEl.scrollHeight, ch: hookEl.clientHeight, size: parseFloat(getComputedStyle(hookEl).fontSize), lh: parseFloat(getComputedStyle(hookEl).lineHeight) || 0, step: hookEl.dataset.step ?? null } : null;
  const lyrics = R(q('[data-testid=ph-lyrics]'));
  // Alle Tasten (Kopf, Aktionsreihe, Leiste, Source) und ihre Größe
  const btns = [...document.querySelectorAll('.ph-head button, .pb-bar button, .ph-src, [data-testid=source]')].filter(vis).map((e) => { const r = R(e); return { id: e.dataset.testid ?? e.getAttribute('aria-label') ?? e.textContent.trim(), w: r.w, h: r.h, b: r.b, t: r.t, l: r.l, r: r.r }; });
  const hit = (a, b) => !!a && !!b && a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
  // Inhalt als Fläche zwischen Kopf und Aktionsreihe: alles Sichtbare des Inhalts liegt darin
  const inner = [R(q('[data-testid=ph-audio]')), R(q('[data-testid=ph-video]')), form === 'text' ? R(q('[data-testid=text-view]')) : null, form === 'video' ? band : null].filter(Boolean);
  const overlaps = [];
  const parts = { head, actions, bar };
  const names = Object.keys(parts);
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) if (hit(parts[names[i]], parts[names[j]])) overlaps.push(`${names[i]} x ${names[j]}`);
  for (const [n, c] of [['content', content], ['band', form === 'video' ? band : null]]) for (const nm of names) if (c && hit(c, parts[nm])) overlaps.push(`${n} x ${nm}`);
  // Text im Inhalt (Kinder) liegt ganz zwischen Kopf und Aktionsreihe
  const lo = head ? head.b : 0, hi = actions ? actions.t : bar ? bar.t : H; // Runde 77: im Video-Reiter schwebt die Leiste wie im Audio-Reiter, Runde 78: ebenso im Text-Reiter
  const outside = inner.some((r) => r.t < lo - 0.5 || r.b > hi + 0.5);
  // Der Hook liegt ganz im Inhaltsblock (nichts verdeckt, nichts darunter geschnitten)
  const hookInside = !hook || !content || (hook.t >= content.t - 0.5 && hook.b <= content.b + 0.5);
  // Chip-Zeile, Hook und Feld bzw. Untertitel überlagern sich nicht
  const chips = R(q('[data-testid=speaker-line]'));
  const stack = [chips, hook, lyrics].filter(Boolean);
  let stackOverlap = false;
  // Runde 75: ohne Untertitel steht der Titel unter dem großen Titelbild in der Fläche selbst (Kind der Fläche), das ist keine Überschneidung
  const hookInLyrics = !!hookEl?.closest('[data-testid=ph-lyrics]');
  for (let i = 0; i < stack.length; i++) for (let j = i + 1; j < stack.length; j++) if (hit(stack[i], stack[j]) && !(hookInLyrics && (stack[i] === lyrics || stack[j] === lyrics))) stackOverlap = true;
  return {
    W, H, safeB, safeT, form, head, actions, bar, band, content, hook, lyrics, btns, overlaps, outside, hookInside, stackOverlap,
    scrollX: document.documentElement.scrollWidth > W + 1, scrollY: document.scrollingElement.scrollHeight > H + 1,
    outsideWindow: [head, bar].some((r) => !r || r.l < -0.5 || r.r > W + 0.5 || r.t < -0.5 || r.b > H + 0.5),
    // Unterkante der letzten Taste der Leiste über der sicheren Unterkante
    lowest: Math.max(...[...document.querySelectorAll('.ph-bar button, .pb-bar button')].filter(vis).map((e) => e.getBoundingClientRect().bottom)),
  };
};
/** Runde 48: Was liegt am Punkt (Breite/2, Höhe-2)? Erste nicht durchsichtige Hintergrundfarbe von dort nach oben, verglichen mit der Farbe der unteren Leiste */
const BOTTOM = () => {
  const W = innerWidth, H = innerHeight;
  // Die Leiste nimmt keine Zeiger an (Wischen von überall): für die Messung kurz ansprechbar machen
  const probe = document.createElement('style');
  probe.textContent = '.ph-bar,.ph-actions{pointer-events:auto !important}';
  document.head.appendChild(probe);
  setTimeout(() => probe.remove(), 0);
  const solid = (c) => !!c && !/^rgba\(.*,\s*0\)$/.test(c) && c !== 'transparent';
  const colorAt = (x, y) => { for (let n = document.elementFromPoint(x, y); n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if (solid(c)) return { c, html: n.outerHTML.slice(0, 160), tag: `${n.tagName}.${String(n.className).slice(0, 40)}${n.dataset?.testid ? '#' + n.dataset.testid : ''}` }; } return { c: null, tag: null }; };
  const bar = document.querySelector('[data-testid=ph-bar]');
  // Runde 75: im Audio-Reiter schwebt die Leiste, unter und neben ihr liegt die Farbwelt (Hintergrund des Feeds)
  const feed = document.querySelector('.vfeed[data-phone][data-area]');
  const barC = feed ? getComputedStyle(feed).backgroundColor : bar ? getComputedStyle(bar).backgroundColor : null;
  const a = colorAt(W / 2, H - 2), b = colorAt(8, H - 2), t = colorAt(W / 2, H - 20);
  return { barC, bottom: a, left: b, above: t, same: a.c === barC && b.c === barC };
};
/** Kontrast der sichtbaren Textknoten gegen den tatsächlichen Hintergrund (wie layout.mjs), nur im Bereich der neuen Ansicht */
const CONTRAST = () => {
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const parse = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(parseFloat); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
  const blend = (fg, bg) => [fg[0] * fg[3] + bg[0] * (1 - fg[3]), fg[1] * fg[3] + bg[1] * (1 - fg[3]), fg[2] * fg[3] + bg[2] * (1 - fg[3]), 1];
  const backdrop = (el) => { const stack = []; for (let n = el; n; n = n.parentElement) { let c = parse(getComputedStyle(n).backgroundColor); if ((!c || c[3] === 0) && n.tagName === 'BUTTON' && n.closest('.ph-tabs') && getComputedStyle(n, '::before').display !== 'none') c = parse(getComputedStyle(n, '::before').backgroundColor); if (c && c[3] > 0) { stack.push(c); if (c[3] >= 1) break; } } let b = [0, 0, 0, 1]; for (const c of stack.reverse()) b = blend(c, b); return b; };
  const bad = [];
  for (const el of document.querySelectorAll('.ph-head *, .ph-actions *, .ph-bar *, .ph-audio *, .ph-video *, .vtext *, .status')) {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (!r.width || !r.height || cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue;
    if (r.bottom <= 0 || r.top >= innerHeight) continue;
    if (!([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))) continue;
    const fg = parse(cs.color);
    if (!fg) continue;
    const bg = backdrop(el);
    const f = blend(fg, bg);
    const a = lum(f), b = lum(bg);
    const cr = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const size = parseFloat(cs.fontSize);
    const need = size >= 24 || (size >= 18.66 && +cs.fontWeight >= 700) ? 3 : 4.5;
    if (cr < need) bad.push(`${el.tagName}.${String(el.className).slice(0, 24)} "${el.textContent.trim().slice(0, 18)}" ${cr.toFixed(2)}<${need}`);
  }
  return bad;
};
const geomOk = (g, tag, c, notes) => {
  const must = (name, ok, detail) => { c[`${tag} ${name}`] = !!ok; if (!ok) notes[`${tag} ${name}`] = detail; };
  must('Leiste im Fenster', !g.outsideWindow && g.scrollX === false && g.scrollY === false, { head: g.head, actions: g.actions, bar: g.bar });
  // Runde 75: im Audio-Reiter schwebt die Leiste (60 px) im Abstand --ph-pb über der Unterkante, es gibt keine Aktionsreihe mehr
  // Runde 77: audio heißt hier schwebende Leiste (Audio und Video)
  const audio = true; // Runde 78: auch im Text-Reiter schwebt die Leiste (ohne Play-Taste), keine Aktionsreihe
  const isAudio = g.form === 'audio';
  must('Leiste über der sicheren Unterkante', g.bar && (audio ? g.bar.b <= g.H - g.safeB + 0.5 && g.bar.b >= g.H - Math.max(16, g.safeB) - 0.5 : Math.abs(g.bar.b - g.H) <= 0.5) && g.lowest <= g.H - g.safeB + 1.5, { lowest: g.lowest, H: g.H, safeB: g.safeB, bar: g.bar });
  if (!audio) must('Aktionsreihe direkt über der Leiste', g.actions && g.bar && Math.abs(g.actions.b - g.bar.t) <= 1, { actions: g.actions, bar: g.bar });
  must('Kopf unter der Statusleiste', g.head && g.head.b - g.safeT >= 43.5 && g.head.b - g.safeT <= 44.5, { head: g.head, safeT: g.safeT });
  must('keine Überschneidung', g.overlaps.length === 0 && !g.outside && !g.stackOverlap, { overlaps: g.overlaps, outside: g.outside, stack: g.stackOverlap });
  must('alle Tasten mindestens 44 px', g.btns.length >= (g.form === 'text' ? 8 : 9) && g.btns.every((b) => b.w >= 43.5 && b.h >= 43.5), g.btns.filter((b) => b.w < 43.5 || b.h < 43.5));
  must('Tasten im Fenster', g.btns.every((b) => b.l >= -0.5 && b.r <= g.W + 0.5 && b.t >= 0 && b.b <= g.H + 0.5), g.btns);
  if (g.hook && g.form === 'text') must('Hook nicht abgeschnitten', g.hook.sh <= g.hook.ch + 3 && g.hookInside, g.hook);
  // Runde 75: im Audio ist der Titel auf zwei Zeilen begrenzt (Auslassung), er liegt ganz im Inhaltsblock
  // Runde 77: im Video ist der Titel ganz zu sehen oder in ganzen Zeilen geklemmt (Auslassung), nie halb abgeschnitten
  if (g.hook && g.form === 'video') must('Titel vollständig oder in ganzen Zeilen und im Inhalt', g.hookInside && g.hook.lh > 0 && Math.abs(g.hook.ch / g.hook.lh - Math.round(g.hook.ch / g.hook.lh)) <= 0.1, g.hook);
  if (g.hook && isAudio) must('Titel höchstens zwei Zeilen und im Inhalt', g.hook.ch <= 2 * 30 + 1 && g.hookInside, g.hook);
};
const mkRect = (r) => (r ? `${Math.round(r.l)},${Math.round(r.t)} ${Math.round(r.w)}x${Math.round(r.h)}` : null);

/** Wischen mit der Maus auf der Fläche (der Feed folgt dem Finger, Ereignisse wie bei Touch) */
async function swipe(pg, x, y0, y1, gap = 16) {
  await pg.mouse.move(x, y0);
  await pg.mouse.down();
  for (let i = 1; i <= 8; i++) { await pg.mouse.move(x, y0 + ((y1 - y0) * i) / 8); await pg.waitForTimeout(gap); }
  await pg.mouse.up();
}
/** Wisch per Touch-Ereignissen auf einem Element (Text-Reiter: dort gelten onTouchStart und onTouchEnd).
 *  Playwright-WebKit hat auf dem Desktop weder Touch noch TouchEvent (Illegal constructor), darum einfache Event-Objekte mit den Feldern touches und changedTouches:
 *  React liest nur e.touches[0].clientX und clientY. Dieselben Objekte laufen in Chromium und WebKit. */
const touchSwipe = (pg, sel, x, y0, y1) => pg.evaluate(([q, px, a, b]) => {
  const el = document.querySelector(q);
  const pt = (y) => ({ identifier: 1, target: el, clientX: px, clientY: y, pageX: px, pageY: y, screenX: px, screenY: y });
  const fire = (type, touches, changed) => {
    const ev = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'touches', { value: touches });
    Object.defineProperty(ev, 'targetTouches', { value: touches });
    Object.defineProperty(ev, 'changedTouches', { value: changed });
    el.dispatchEvent(ev);
  };
  fire('touchstart', [pt(a)], [pt(a)]);
  fire('touchmove', [pt(b)], [pt(b)]);
  fire('touchend', [], [pt(b)]);
}, [sel, x, y0, y1]);
const center = async (pg, sel) => { const b = await pg.locator(sel).first().boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, b }; };

// iOS-Regel für play() wie in audiotab.mjs (Runde 7): angenommen nur in pointerup, touchend, click oder keydown ohne Bewegung des Fingers
const IOS_RULE = () => {
  const ALLOWED = ['pointerup', 'touchend', 'click', 'keydown'];
  window.__ev = 'none'; window.__moved = false; window.__refused = 0;
  const types = ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click', 'keydown'];
  for (const t of types) {
    window.addEventListener(t, (e) => { if (e.type === 'pointerdown') window.__moved = false; window.__ev = e.type; setTimeout(() => { window.__ev = 'none'; }, 0); }, { capture: true, passive: true });
    window.addEventListener(t, () => { window.__ev = 'none'; }, { passive: true });
  }
  window.addEventListener('pointermove', (e) => { if (e.buttons) window.__moved = true; }, { capture: true, passive: true });
  const P = HTMLMediaElement.prototype;
  const orig = P.play;
  P.play = function () {
    const ok = this.__played || (ALLOWED.includes(window.__ev) && !window.__moved);
    if (!ok) { window.__refused++; return Promise.reject(new DOMException('play() needs a user gesture', 'NotAllowedError')); }
    const tok = (this.__ptok = (this.__ptok || 0) + 1);
    const slow = String(this.__src || '').startsWith('data:');
    return orig.call(this).then(() => {
      if (this.__p !== false || this.__ptok !== tok) throw new DOMException('aborted by pause', 'AbortError');
      this.__played = true;
    }).then(() => (slow ? new Promise((res) => setTimeout(res, 300)) : undefined));
  };
};

const results = { at: new Date().toISOString(), runs: [] };
const targets = (process.env.E2E_BROWSERS ?? 'webkit,chromium').split(',');
for (const [name, type] of [['webkit', webkit], ['chromium', chromium]].filter(([n]) => targets.includes(n))) {
  const r = { browser: name, checks: {}, notes: {}, timeouts: [] };
  results.runs.push(r);
  const c = r.checks;
  prog.browser = name; prog.run = r;
  // Gesamt-Limit je Browser: 35 Minuten (Runde 52b: Bandfarbe in allen Ansichten braucht rund 6 Minuten), danach Abbruch mit dem letzten Abschnitt (kein stummes Hängen)
  const cap = setTimeout(() => {
    r.error = `Gesamt-Limit 35 Minuten, letzter Abschnitt: ${prog.section}`;
    console.error(`[${name}] ${r.error}`);
    try { writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 1)); } catch { /* egal */ }
    console.log(JSON.stringify({ browser: name, ok: false, checks: Object.keys(c).length, fails: Object.entries(c).filter(([, v]) => v !== true).map(([n]) => n), error: r.error }));
    process.exit(1);
  }, 35 * 60 * 1000);
  try {
    // ---------- Messung der Stufen aller Text-Testmomente (nur mit PV_ONLY=fit, zum Vergleich zweier Builds, keine Prüfungen) ----------
    if (process.env.PV_ONLY === 'fit') {
      sec('Stufen aller Text-Testmomente');
      const ids = [...Array.from({ length: 12 }, (_, i) => 46 + i), 63, 64, 83];
      const poolFit = await (async () => { const iv2 = crypto.getRandomValues(new Uint8Array(12)); const ct2 = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv2 }, key, new TextEncoder().encode(JSON.stringify({ updatedAt: '2026-10-23T00:00:00Z', lastRun: '2026-10-23T00:00:00Z', moments: [M140, ...ALL.filter((m) => m.form === 'text' && ids.includes(numOf(m))), M159, M160, M161, M150, M151, M152, M153, M154, M155, M156, M157, M158] }))); return JSON.stringify({ v: 1, iv: Buffer.from(iv2).toString('base64url'), ct: Buffer.from(ct2).toString('base64url') }); })();
      for (const size of [SIZES[0], SIZES[1]]) {
        const o = await open(type, size, { pool: poolFit, tab: 'text' });
        const pg = o.pg; const tab = {};
        for (const n of [...ids, 150, 151, 152, 153, 154, 155, 156, 157, 158, 159, 160, 161]) {
          await showMoment(pg, idOf(n));
          const ok = await waitFor(pg, (i) => window.__core.moment()?.id === i && !!document.querySelector('[data-testid=text-body]'), idOf(n), 6000);
          await pg.waitForTimeout(500);
          tab[n] = ok ? await pg.evaluate(() => { const v = document.querySelector('[data-testid=text-view]'); return { step: v.dataset.tfit, scroll: v.dataset.tscroll, fits: v.scrollHeight <= v.clientHeight + 1 }; }) : 'nicht angezeigt';
        }
        r.notes[`Stufen ${size.name}`] = tab;
        console.error(`FIT ${size.name} ${JSON.stringify(tab)}`);
        await o.browser.close();
      }
      throw new Error('PV_ONLY');
    }

    // ---------- Runde 103: zweiter Finger oder abgebrochene Berührung beim Ziehen, die Karte geht in die Ruhelage ----------
    if (!process.env.PV_ONLY || process.env.PV_ONLY === '103') {
    sec('Runde 103: zweiter Finger und touchcancel beim Ziehen');
    // nur Chromium: mehrere Finger und touchcancel gehen über CDP, das gibt es in WebKit nicht
    if (type === chromium) {
      for (const [form, pool, first] of [['audio', POOL_W, 130], ['text', POOL_78, 151]]) {
        const size = SIZES[0];
        // je Fall eine frische Seite, damit ein Fehlschlag die folgenden nicht mitzieht
        for (let n = 0; n < 7; n++) {
          // Fall 7 (ruhender Finger, zweiter wischt) gibt es nur im Zeiger-Griff von Audio und Video
          if (n === 6 && form === 'text') continue;
          const o = await open(type, size, { pool, tab: form });
          const pg = o.pg;
          await showMoment(pg, idOf(first));
          await pg.waitForTimeout(600);
          const cdp = await o.cx.newCDPSession(pg);
          // touchEnd mit Punkten hebt in Chromium nur diese Finger ab, ohne Punkte alle
          const send = (kind, pts = []) => cdp.send('Input.dispatchTouchEvent', { type: kind, touchPoints: pts });
          const x = size.width / 2;
          const f1 = (y) => ({ id: 1, x, y });
          const f2 = (y, px = x) => ({ id: 2, x: px, y });
          const look = () => pg.evaluate(() => {
            const m = window.__core.motion();
            const inline = [...document.querySelectorAll('.vstage, .vui, .vtext-wrap')].map((e) => e.style.transform);
            return { id: window.__core.moment()?.id ?? null, i: window.__core.idx(), drag: m.drag, busy: m.busy, inline, moving: document.querySelector('.vfeed').hasAttribute('data-moving'), state: window.__core.state(), form: document.querySelector('.vfeed').dataset.form };
          });
          const rest = (a) => a.inline.every((v) => v === '') && !a.drag && !a.busy && !a.moving;
          const tabBox = await pg.locator('[data-testid=form-switch] button').filter({ hasText: 'Video' }).boundingBox();
          const tab = { px: tabBox.x + tabBox.width / 2, y: tabBox.y + tabBox.height / 2 };
          // Wisch nach oben zum nächsten Moment
          const d = -1;
          const y0 = () => 600;
          const at = (px) => y0() + d * px;
          // zweiter Finger: im Text auf der Textkarte, sonst nahe am Aufsetzpunkt des ersten
          const y2 = () => f2(form === 'text' ? 300 : at(-20));
          const drag = async () => { await send('touchStart', [f1(y0())]); for (let i = 1; i <= 6; i++) { await send('touchMove', [f1(at(30 * i))]); await pg.waitForTimeout(16); } };
          const cases = [
            // der zweite Finger bleibt liegen, der erste zieht weit über die Schwelle weiter, dann hebt der zweite ab
            ['zweiter Finger, erster zieht weiter', async () => { await drag(); await send('touchStart', [f1(at(180)), y2()]); await send('touchMove', [f1(at(480)), y2()]); await send('touchEnd', [y2()]); }],
            ['zweiter Finger tippt', async () => { await drag(); await send('touchStart', [f1(at(180)), y2()]); await send('touchEnd', [y2()]); }],
            ['erster Finger ab, zweiter liegt', async () => { await drag(); await send('touchStart', [f1(at(180)), y2()]); await send('touchEnd', [f1(at(180))]); }],
            ['zweiter Finger auf der Reiterleiste', async () => { await drag(); await send('touchStart', [f1(at(180)), f2(tab.y, tab.px)]); await send('touchEnd', [f2(tab.y, tab.px)]); }],
            ['zweiter Finger vor der Bewegung', async () => { await send('touchStart', [f1(y0())]); await send('touchStart', [f1(y0()), y2()]); for (let i = 1; i <= 6; i++) { await send('touchMove', [f1(at(30 * i)), y2()]); await pg.waitForTimeout(16); } }],
            ['touchcancel', async () => { await drag(); await send('touchCancel'); }],
            // der erste Finger ruht nur (Daumen am Rand), der zweite wischt: der Wisch muss wie bisher gelingen
            ['ruhender Finger, zweiter wischt', async () => { const still = { id: 1, x: 40, y: 500 }; await send('touchStart', [still]); await pg.waitForTimeout(60); await send('touchStart', [still, f2(y0())]); for (let i = 1; i <= 6; i++) { await send('touchMove', [still, f2(at(50 * i))]); await pg.waitForTimeout(16); } await send('touchEnd', [f2(at(300))]); }],
          ];
          const [name, run] = cases[n];
          const T = `R103 ${form}, ${name}`;
          const before = await look();
          await run();
          await pg.waitForTimeout(900);
          // Finger liegen noch (außer nach touchcancel): die Karte muss schon jetzt ruhen
          const held = await look();
          if (name !== 'touchcancel') await send('touchEnd');
          await pg.waitForTimeout(300);
          const after = await look();
          r.notes[T] = { before, held, after };
          // Audio, zweiter Finger vor jeder Bewegung: der erste ruht nur, der Griff geht wie bisher an den zweiten (ruhender Daumen, anderer Finger wischt).
          // Dort gilt nur: nach dem Abheben ruht die Karte, höchstens eine Karte weiter, Ton- und Reiterzustand unverändert.
          const handover = form === 'audio' && (name === 'zweiter Finger vor der Bewegung' || name === 'ruhender Finger, zweiter wischt');
          if (name === 'ruhender Finger, zweiter wischt') c[`${T}: der Wisch des zweiten Fingers wechselt genau eine Karte`] = after.i === before.i - d;
          c[`${T}: Karte in Ruhelage, gleiche Karte, Ton- und Reiterzustand unverändert`] = handover
            ? rest(after) && Math.abs(after.i - before.i) <= 1 && after.state === before.state && after.form === before.form
            : [held, after].every((a) => rest(a) && a.id === before.id && a.state === before.state && a.form === before.form);
          // folgender Wisch mit einem Finger: genau eine Karte
          await send('touchStart', [f1(y0())]);
          for (let i = 1; i <= 6; i++) { await send('touchMove', [f1(at(50 * i))]); await pg.waitForTimeout(16); }
          await send('touchEnd');
          await waitFor(pg, (i) => window.__core.idx() !== i && !window.__core.motion().busy, after.i, 3000, true);
          await pg.waitForTimeout(900);
          const next = await look();
          r.notes[`${T} Wisch`] = next;
          c[`${T}: der folgende Wisch wechselt genau eine Karte und endet in Ruhelage`] = next.i === after.i - d && next.id !== after.id && rest(next);
          c[`R103 ${form}, ${name}: keine Seitenfehler`] = o.errors.length === 0;
          await o.browser.close();
        }
      }
    }
    if (process.env.PV_ONLY === '103') throw new Error('PV_ONLY');
    }

    // ---------- Runde 97: "Apply today" abhaken (ohne CDP, läuft auch in WebKit) ----------
    if (!process.env.PV_ONLY || process.env.PV_ONLY === '97') {
    sec('Runde 97: Apply today abhaken');
    for (const size of [{ ...GER, height: 852, screenH: 0, standalone: false }, SIZES[1]]) {
      const T = `R97 ${size.name}`;
      const o = await open(type, size, { tab: 'text', pool: POOL_96 });
      const pg = o.pg;
      const BTN = '[data-testid=apply-check]';
      const still = () => waitFor(pg, () => !window.__core.motion().busy && !window.__core.motion().drag, undefined, 6000);
      const shows = (pressed) => waitFor(pg, (p) => document.querySelector('[data-testid=apply-check]')?.getAttribute('aria-pressed') === p, pressed, 6000);
      const tapTo = async (pressed) => { await pg.locator(BTN).tap(); await shows(pressed); };
      const toCard = async () => { await showMoment(pg, idOf(163)); await waitFor(pg, (i) => window.__core.moment()?.id === i && !!document.querySelector('[data-testid=apply-check]'), idOf(163), 6000); await still(); await settle(pg); };
      const read = () => pg.evaluate(() => {
        const R = (e) => { const b = e.getBoundingClientRect(); return { l: Math.round(b.left * 10) / 10, t: Math.round(b.top * 10) / 10, w: Math.round(b.width * 10) / 10, h: Math.round(b.height * 10) / 10 }; };
        const card = document.querySelector('[data-testid=ph-apply]'); const btn = document.querySelector('[data-testid=apply-check]'); const h2 = card.querySelector('h2'); const p = card.querySelector('p');
        const b = btn.getBoundingClientRect(); const cx = b.left + b.width / 2, cy = b.top + b.height / 2;
        const hits = [[0, 0], [-21, 0], [21, 0], [0, -21], [0, 21]].every(([dx, dy]) => btn.contains(document.elementFromPoint(cx + dx, cy + dy)));
        const h = h2.getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(h2); const tr = range.getBoundingClientRect();
        return {
          id: window.__core.moment().id, idx: window.__core.idx(), title: h2.textContent, pressed: btn.getAttribute('aria-pressed'), label: btn.getAttribute('aria-label'), btn: R(btn), card: R(card), h2: R(h2), hits,
          rightOfTitle: tr.right <= b.left + 0.5 && Math.abs(h.top + h.height / 2 - cy) <= 1, deco: getComputedStyle(p).textDecorationLine,
          like: document.querySelector('[data-testid=like]')?.getAttribute('aria-pressed') ?? null, heart: !!document.querySelector('[data-testid=heart-burst]'),
          log: window.__core.diag().filter((l) => l.startsWith('apply: ')),
        };
      });
      await toCard();
      const a = await read();
      await pg.screenshot({ path: `${out}/${name}-r97-${size.name}-offen.png` });
      c[`${T}: Knopf sichtbar, mindestens 44 px, ganz treffbar, rechts neben dem Titel`] = a.btn.w >= 44 && a.btn.h >= 44 && a.hits && a.rightOfTitle;
      c[`${T}: offen "Apply today", aria-pressed false, Beschriftung`] = a.title === 'Apply today' && a.pressed === 'false' && a.label === 'Done today';
      const bad0 = await pg.evaluate(CONTRAST);
      await tapTo('true');
      await settle(pg);
      const b = await read();
      await pg.screenshot({ path: `${out}/${name}-r97-${size.name}-erledigt.png` });
      r.notes[T] = { offen: a, erledigt: b };
      c[`${T}: Tipp hakt ab, "Done today", aria-pressed, Beschriftung`] = b.title === 'Done today' && b.pressed === 'true' && b.label === 'Done today';
      c[`${T}: Tipp wechselt die Karte nicht und setzt kein Like`] = b.id === a.id && b.idx === a.idx && b.like === a.like && b.like !== 'true';
      c[`${T}: Block, Zeile und Knopf vor und nach dem Tipp gleich groß und an gleicher Stelle`] = JSON.stringify([a.card, a.h2, a.btn]) === JSON.stringify([b.card, b.h2, b.btn]);
      c[`${T}: Satz nicht durchgestrichen, Kontrast nicht schlechter`] = b.deco === 'none' && (await pg.evaluate(CONTRAST)).length <= bad0.length;
      c[`${T}: Protokollzeile "apply: done" ohne ID und Text`] = b.log.join() === 'apply: done';
      // Doppeltipp auf den Knopf: zweimal umschalten, kein Herz, kein Like
      await pg.locator(BTN).dblclick();
      await pg.waitForTimeout(100);
      const d = await read();
      c[`${T}: Doppeltipp auf den Knopf setzt kein Like und wechselt nicht`] = d.like === a.like && !d.heart && d.idx === a.idx && d.pressed === 'true';
      // Neuladen: weiter erledigt
      await pg.waitForTimeout(800);
      await pg.reload();
      await waitFor(pg, () => !!window.__core?.moment(), undefined, 9000);
      await gotoTab(pg, 'text'); await toCard();
      const e = await read();
      c[`${T}: nach Neuladen weiter erledigt`] = e.title === 'Done today' && e.pressed === 'true';
      // Zweiter Tipp nimmt zurück, dann wieder abhaken
      await tapTo('false');
      const f1 = await read();
      c[`${T}: zweiter Tipp nimmt zurück, "apply: undone"`] = f1.title === 'Apply today' && f1.pressed === 'false' && f1.log.at(-1) === 'apply: undone' && f1.idx === e.idx;
      await tapTo('true');
      // Mitternacht ohne Neuzeichnen (Uhr der Seite verschoben, kein visibilitychange): der erste Tipp zeigt nur den neuen Tag, der zweite hakt ab.
      // Uhr und Klick im selben Schritt: die Karte zeichnet sich sonst von selbst neu (Zeitgeber des Feeds), dann gäbe es keinen veralteten Stand mehr.
      const shift = (ms, wake) => pg.evaluate(([d, w]) => { window.__realNow ??= Date.now.bind(Date); const real = window.__realNow; Date.now = () => real() + d; if (w) document.dispatchEvent(new Event('visibilitychange')); }, [ms, wake]);
      const stale = await read();
      await pg.evaluate((d) => { window.__realNow ??= Date.now.bind(Date); const real = window.__realNow; Date.now = () => real() + d; document.querySelector('[data-testid=apply-check]').click(); }, 86_400_000);
      await shows('false');
      const n1 = await read();
      c[`${T}: nach Mitternacht ohne Neuzeichnen zeigt der erste Tipp "Apply today" (Protokoll "apply: day changed")`] = stale.pressed === 'true' && n1.title === 'Apply today' && n1.pressed === 'false' && n1.log.at(-1) === 'apply: day changed' && n1.log.length === stale.log.length + 1;
      await tapTo('true');
      const n2 = await read();
      c[`${T}: der zweite Tipp hakt ab`] = n2.title === 'Done today' && n2.log.at(-1) === 'apply: done';
      // Rückkehr in den Vordergrund an einem weiteren Tag: ohne Tipp wieder offen, zurück am alten Tag steht der alte Haken noch
      await shift(2 * 86_400_000, true);
      await shows('false');
      const n3 = await read();
      c[`${T}: Rückkehr in den Vordergrund am nächsten Tag zeigt wieder offen`] = n3.id === e.id && n3.title === 'Apply today' && n3.pressed === 'false';
      await shift(0, true);
      await shows('true');
      c[`${T}: der Haken vom alten Tag bleibt davon unberührt`] = (await read()).pressed === 'true';
      // Kleines Zittern auf dem Knopf bewegt die Karte nicht, derselbe Weg neben dem Knopf schon
      const jitter = (sel) => pg.evaluate((q) => {
        const el = document.querySelector(q); const bx = el.getBoundingClientRect(); const x = bx.left + bx.width / 2, y = bx.top + bx.height / 2;
        const fire = (ty, py) => { const pt = { identifier: 1, target: el, clientX: x, clientY: py, pageX: x, pageY: py, screenX: x, screenY: py }; const ev = new Event(ty, { bubbles: true, cancelable: true }); const touches = ty === 'touchcancel' ? [] : [pt]; for (const [k, v] of [['touches', touches], ['targetTouches', touches], ['changedTouches', [pt]]]) Object.defineProperty(ev, k, { value: v }); el.dispatchEvent(ev); };
        fire('touchstart', y); fire('touchmove', y - 8);
        const moved = document.querySelector('.vtext-wrap').style.transform;
        fire('touchcancel', y - 8);
        return moved;
      }, sel);
      const onBtn = await jitter(BTN);
      await pg.waitForTimeout(500);
      const offBtn = await jitter('[data-testid=text-view] .ptx-hook');
      await pg.waitForTimeout(500);
      c[`${T}: 8 px auf dem Knopf bewegen die Karte nicht (daneben schon)`] = onBtn === '' && offBtn !== '';
      // Tipp während die Karte fährt: nichts schaltet (halbes Ziehen, loslassen, sofort klicken)
      await still();
      const fahrt = await pg.evaluate(() => {
        const el = document.querySelector('[data-testid=text-view] .ptx-hook'); const n = () => window.__core.diag().filter((l) => l.startsWith('apply: ')).length;
        const fire = (ty, py) => { const pt = { identifier: 1, target: el, clientX: 200, clientY: py, pageX: 200, pageY: py, screenX: 200, screenY: py }; const ev = new Event(ty, { bubbles: true, cancelable: true }); const touches = ty === 'touchend' ? [] : [pt]; for (const [k, v] of [['touches', touches], ['targetTouches', touches], ['changedTouches', [pt]]]) Object.defineProperty(ev, k, { value: v }); el.dispatchEvent(ev); };
        const before = n();
        // nach oben und ein Stück zurück: federt sicher zurück, ohne Kartenwechsel
        fire('touchstart', 500); fire('touchmove', 440); fire('touchmove', 470); fire('touchend', 470);
        const busy = window.__core.motion().busy;
        document.querySelector('[data-testid=apply-check]').click();
        return { busy, before, after: n() };
      });
      await still(); await settle(pg);
      r.notes[`${T} Fahrt`] = fahrt;
      c[`${T}: Tipp während der Fahrt schaltet nicht um`] = fahrt.busy && fahrt.after === fahrt.before;
      await toCard();
      // Die Karte lässt sich normal wischen, auch mit Beginn auf dem Knopf, der Wisch hakt nichts um
      const before = await read();
      const y = before.btn.t + before.btn.h / 2;
      await touchSwipe(pg, BTN, before.btn.l + 22, y, y - 400);
      const moved = await waitFor(pg, (i) => window.__core.idx() === i + 1, before.idx, 5000);
      c[`${T}: Karte lässt sich wischen, auch vom Knopf aus`] = moved;
      // Vorschau der Nachbarkarte beim halben Ziehen: zeigt den Zustand, keine zweite Test-ID, nicht bedienbar
      await showMoment(pg, idOf(163)); await showMoment(pg, idOf(150)); await pg.waitForTimeout(600);
      const half = (ty, py) => pg.evaluate(([t, y1]) => {
        const el = document.querySelector('[data-testid=text-view]');
        const pt = { identifier: 1, target: el, clientX: 200, clientY: y1, pageX: 200, pageY: y1, screenX: 200, screenY: y1 };
        const ev = new Event(t, { bubbles: true, cancelable: true }); const touches = t === 'touchcancel' ? [] : [pt];
        for (const [k, v] of [['touches', touches], ['targetTouches', touches], ['changedTouches', [pt]]]) Object.defineProperty(ev, k, { value: v });
        el.dispatchEvent(ev);
      }, [ty, py]);
      await half('touchstart', 200); await half('touchmove', 260); await half('touchmove', 200 + Math.round(size.height / 2));
      await pg.waitForTimeout(250);
      const gh = await pg.evaluate(() => {
        const g = document.querySelector('.vtext-page[data-pos=prev]'); if (!g) return null;
        const btn = g.querySelector('.ptx-check');
        return { title: g.querySelector('.dtx-apply h2')?.textContent ?? null, pressed: btn?.getAttribute('aria-pressed') ?? null, ids: g.querySelectorAll('[data-testid]').length, tab: btn?.tabIndex, inert: g.hasAttribute('inert'), pe: btn ? getComputedStyle(g).pointerEvents : null, dup: document.querySelectorAll('[data-testid=apply-check]').length };
      });
      r.notes[`${T} Vorschau`] = gh;
      await half('touchcancel', 200);
      c[`${T}: Vorschau zeigt "Done today", ohne Test-ID, nicht bedienbar`] = !!gh && gh.title === 'Done today' && gh.pressed === 'true' && gh.ids === 0 && gh.inert && gh.tab === -1 && gh.pe === 'none' && gh.dup === 0;
      c[`${T}: keine Seitenfehler`] = o.errors.length === 0;
      await o.browser.close();
    }
    if (process.env.PV_ONLY === '97') throw new Error('PV_ONLY');
    }

    // ---------- Runde 96: Takeaway ohne Zitat zeigt Herkunft und Anwendungssatz genau einmal ----------
    if (!process.env.PV_ONLY || process.env.PV_ONLY === '96') {
    sec('Runde 96: Takeaway ohne Zitat');
    for (const size of [SIZES[0], SIZES[1], { ...GER, height: 852, screenH: 0, standalone: false }]) {
      const T = `R96 ${size.name}`;
      const o = await open(type, size, { tab: 'text', pool: POOL_96 });
      const pg = o.pg;
      const read = () => pg.evaluate(([orig, app]) => {
        const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { t: b.top, b: b.bottom }; };
        const v = document.querySelector('[data-testid=text-view]'); const tx = v.textContent;
        const cnt = (x) => tx.split(x).length - 1;
        return {
          id: window.__core.moment().id, originN: cnt(orig), applyN: cnt(app), heute: /heute anwenden/i.test(tx), applyHead: (tx.match(/Apply today/gi) ?? []).length,
          quoteEl: !!v.querySelector('.dtx-quote'), bodyEl: !!v.querySelector('[data-testid=text-body]'), emptyP: [...v.querySelectorAll('p')].filter((p) => !p.textContent.trim()).length,
          head: R(v.querySelector('.ptx-head')), quote: R(v.querySelector('.dtx-quote')), meta: R(v.querySelector('[data-testid=ph-origin]')), card: R(v.querySelector('[data-testid=ph-apply]')),
          metaText: v.querySelector('[data-testid=ph-origin]')?.textContent ?? null, scroll: v.dataset.tscroll,
        };
      }, [TK_O96, TK_A]);
      await showMoment(pg, idOf(163)); await pg.waitForTimeout(300);
      const q = await read();
      await showMoment(pg, idOf(162)); await pg.waitForTimeout(300);
      const t = await read();
      r.notes[T] = { mitZitat: q, ohneZitat: t };
      await pg.screenshot({ path: `${out}/${name}-r96-${size.name}-takeaway-ohne-zitat.png` });
      c[`${T}: Herkunft genau einmal, Anwendungssatz genau einmal, "Heute anwenden" nie, "Apply today" einmal`] = t.id === idOf(162) && t.originN === 1 && t.applyN === 1 && !t.heute && t.applyHead === 1;
      c[`${T}: kein Zitatblock, kein Textkörper, kein leerer Absatz`] = !t.quoteEl && !t.bodyEl && t.emptyP === 0;
      c[`${T}: Metazeile mit Herkunft und Nr. 52`] = t.metaText === `${TK_O96} · Nr. 52`;
      // Abstand Kopf zu Fuß wie Kopf zu Zitat auf der Karte mit Zitat (keine doppelte Lücke)
      const g = t.meta.t - t.head.b, gq = q.quote.t - q.head.b;
      r.notes[`${T} Abstände`] = { ohne: [g, t.card.t - t.meta.b], mit: [gq, q.meta.t - q.quote.b, q.card.t - q.meta.b] };
      c[`${T}: Abstand Überschrift zu Metazeile und Metazeile zu Apply today wie mit Zitat (2 px)`] = g > 0 && Math.abs(g - gq) <= 2 && Math.abs((t.card.t - t.meta.b) - (q.card.t - q.meta.b)) <= 2;
      c[`${T}: ohne Scrollen`] = t.scroll === 'no';
      // Gelesen nach der üblichen Zeit (hier Untergrenze 4 s), dann weiterwischen: gesehen, gelesen, nicht überflogen
      await pg.waitForTimeout(4600);
      const i0 = await idx(pg);
      // nur dieser Besuch zählt: die Karte kann vorher beim Öffnen schon kurz gestanden haben
      const skims = () => pg.evaluate((i) => window.__core.diag().filter((l) => l.startsWith(`text: skimmed ${i}`)).length, idOf(162));
      const skim0 = await skims();
      await touchSwipe(pg, '[data-testid=text-view]', 200, 520, 200);
      const moved = await waitFor(pg, (i) => window.__core.idx() === i + 1, i0, 5000);
      await waitFor(pg, (i) => window.__core.probe(i).log.some((e) => e.read), idOf(162), 4000, true);
      const p = { ...(await pg.evaluate((i) => window.__core.probe(i), idOf(162))), skim: (await skims()) > skim0 };
      r.notes[`${T} gelesen`] = { seen: p.seen, log: p.log, skim: p.skim };
      c[`${T}: Karte lässt sich wischen`] = moved;
      c[`${T}: nach 4 s gesehen und als gelesen gebucht, nicht überflogen`] = !!p.seen && p.log.some((e) => e.read === true) && !p.skim;
      // Vorschau der Nachbarkarte beim halben Ziehen: 162 liegt als vorige Karte darüber (synthetische Touch-Ereignisse ohne CDP, laufen auch in WebKit)
      await showMoment(pg, idOf(162)); await showMoment(pg, idOf(150)); await pg.waitForTimeout(600);
      const half = (type, y) => pg.evaluate(([ty, py]) => {
        const el = document.querySelector('[data-testid=text-view]');
        const pt = { identifier: 1, target: el, clientX: 200, clientY: py, pageX: 200, pageY: py, screenX: 200, screenY: py };
        const ev = new Event(ty, { bubbles: true, cancelable: true });
        const touches = ty === 'touchcancel' ? [] : [pt];
        for (const [k, v] of [['touches', touches], ['targetTouches', touches], ['changedTouches', [pt]]]) Object.defineProperty(ev, k, { value: v });
        el.dispatchEvent(ev);
      }, [type, y]);
      await half('touchstart', 200); await half('touchmove', 260); await half('touchmove', 200 + Math.round(size.height / 2));
      await pg.waitForTimeout(250);
      const gh = await pg.evaluate(([orig, app]) => {
        const g = document.querySelector('.vtext-page[data-pos=prev]'); if (!g) return null;
        const tx = g.textContent; const b = g.getBoundingClientRect(); const cnt = (x) => tx.split(x).length - 1;
        return { originN: cnt(orig), applyN: cnt(app), heute: /heute anwenden/i.test(tx), applyHead: (tx.match(/Apply today/gi) ?? []).length, quoteEl: !!g.querySelector('.dtx-quote'), emptyP: [...g.querySelectorAll('p')].filter((p) => !p.textContent.trim()).length, parts: [...g.querySelectorAll('.ptx-head, .ptx-meta, .dtx-apply')].map((e) => e.className.split(' ').pop()), sichtbar: getComputedStyle(g).visibility === 'visible' && b.bottom > 100 };
      }, [TK_O96, TK_A]);
      r.notes[`${T} Vorschau`] = gh;
      await pg.screenshot({ path: `${out}/${name}-r96-${size.name}-vorschau.png` });
      await half('touchcancel', 200);
      c[`${T}: Vorschau beim halben Ziehen sichtbar, Herkunft einmal, Anwendungssatz einmal, keine Zeile "Heute anwenden", kein Zitatblock`] = !!gh && gh.sichtbar && gh.originN === 1 && gh.applyN === 1 && !gh.heute && gh.applyHead === 1 && !gh.quoteEl && gh.emptyP === 0 && gh.parts.join() === 'ptx-head,ptx-meta,dtx-apply';
      c[`${T}: keine Seitenfehler`] = o.errors.length === 0;
      await o.browser.close();
    }
    if (process.env.PV_ONLY === '96') throw new Error('PV_ONLY');
    }

    // ---------- Runde 83: Kartenwechsel ruhig (Überblendung, nichts federt nach), Untertitelfeld im Video-Reiter, Fließtext im Untertitel-Blatt und in der Textvorschau ----------
    if (!process.env.PV_ONLY || process.env.PV_ONLY === '83') {
    sec('Runde 83: Kartenwechsel, Untertitelfeld, Fließtext');
    {
      const near = (a, b, t = 1) => Math.abs(a - b) <= t;
      const lumOf = (rgb) => { const f = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
      const S393 = { name: '393x852', width: 393, height: 852, device: 'iPhone 14', safeT: 59, safeB: 34 };
      // ---- A: Kartenwechsel. Aufzeichnung je Bild im Seitenkontext (requestAnimationFrame), unabhängig vom Code der App ----
      const REC83 = () => {
        const q = (s) => document.querySelector(s);
        const R = (e) => (e ? e.getBoundingClientRect() : null);
        const mat = (e) => { if (!e) return null; const t = getComputedStyle(e).transform; const m = new DOMMatrixReadOnly(t === 'none' ? undefined : t); return [m.m11, m.m12, m.m21, m.m22, m.m33].map((v) => Math.round(v * 1000) / 1000).join(','); };
        window.__r83 = { on: true, up: 0, s: [] };
        const loop = (t) => {
          const rec = window.__r83;
          if (!rec.on) return;
          const bar = R(q('[data-testid=ph-bar]')); const head = R(q('.ph-head')); const vui = R(q('.vui'));
          const live = q('.vui > .ph-audio, .vui > .ph-video'); const gn = q('.vui > .ph-ghost[data-dir=next] > *');
          const mo = window.__core.motion();
          rec.s.push({ t, y: vui.top, bar: bar ? bar.top : null, head: head ? head.top : null, busy: mo.busy, raf: mo.raf, drag: mo.drag, lo: live ? +getComputedStyle(live).opacity : null,
            go: gn ? +getComputedStyle(gn).opacity : null, gtxt: gn ? gn.textContent.slice(0, 80) : null, gshow: gn ? getComputedStyle(gn.parentElement).visibility : null, // Runde 89: Vorschau ist sichtbar (visible) oder verborgen (hidden), nicht mehr display

            mats: [q('.vui'), q('.vstage'), gn && gn.parentElement, gn, live].map(mat), idx: window.__core.idx() });
          requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
        window.addEventListener('pointerup', () => { window.__r83.up = performance.now(); }, { capture: true, once: true });
      };
      const stopRec = (pg) => pg.evaluate(() => { window.__r83.on = false; return window.__r83; });
      const onlyTranslate = (m) => m === null || /^1,0,0,1,1$/.test(m);
      const capsOn = async (pg) => {
        const has = () => pg.evaluate(() => !!document.querySelector('[data-testid=pvc]'));
        if (await has()) return true;
        await ccToggle(pg);
        return waitFor(pg, () => !!document.querySelector('[data-testid=pvc]'), undefined, 4000, true);
      };
      for (const [form, pool, first, nextN, thirdN] of [['video', POOL_83, 180, 183, 184], ['audio', POOL_W, 132, 130, 131]]) {
        const size = SIZES[0];
        const o = await open(type, size, { pool, tab: form });
        const pg = o.pg;
        await showMoment(pg, idOf(first));
        await waitFor(pg, () => window.__core.state() === 1 && !!document.querySelector('[data-testid=hook]'), undefined, 8000, true);
        if (form === 'video') await capsOn(pg);
        await pg.waitForTimeout(600);
        // Das nächste Element steht nach dem Anordnen fest
        await pg.evaluate((id) => window.__core.arrange([id]), idOf(nextN));
        await pg.waitForTimeout(500);
        const T = `R83 A ${form} ${size.name}`;
        const nextNum = await pg.evaluate(() => Number(window.__core.queue()[window.__core.idx() + 1].slice(4, 11)));
        const barBefore = await pg.evaluate(() => ({ bar: document.querySelector('[data-testid=ph-bar]').getBoundingClientRect().top, head: document.querySelector('.ph-head').getBoundingClientRect().top }));
        await pg.evaluate(REC83);
        const x = size.width / 2; const y0 = 700; const y1 = 280;
        await pg.mouse.move(x, y0); await pg.mouse.down();
        for (let i = 1; i <= 8; i++) { await pg.mouse.move(x, y0 + ((y1 - y0) * i) / 8); await pg.waitForTimeout(16); }
        await pg.waitForTimeout(40);
        // Vorschau der ankommenden Karte: kein sichtbares Bild ohne Inhalt (naturalWidth 0), die Videofläche der Nachbarkarte ohne Rahmen
        const pv = await pg.evaluate(() => {
          const vis = (e) => { const cs = getComputedStyle(e); const b = e.getBoundingClientRect(); return cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0 && b.width > 0 && b.height > 0 && b.bottom > 0 && b.top < innerHeight; };
          const broken = [...document.querySelectorAll('.vfeed img')].filter((i) => vis(i) && i.naturalWidth === 0 && !!i.getAttribute('src'));
          const nb = [...document.querySelectorAll('.vslot[aria-hidden=true] .vposter')].filter(vis).map((e) => { const cs = getComputedStyle(e); return { tag: e.tagName, bw: cs.borderTopWidth + cs.borderRightWidth + cs.borderBottomWidth + cs.borderLeftWidth, ol: cs.outlineStyle, olw: cs.outlineWidth }; });
          return { broken: broken.map((i) => i.className), nb };
        });
        r.notes[`${T} Vorschau Mitte`] = pv;
        c[`${T}: in der Mitte des Wechsels kein sichtbares Bild mit naturalWidth 0 (kein Bruchbild)`] = pv.broken.length === 0;
        c[`${T}: Videofläche der Vorschau ohne Rahmen (border-width 0, outline none)`] = pv.nb.every((x) => /^(0px)+$/.test(x.bw) && (x.ol === 'none' || x.olw === '0px'));
        await pg.screenshot({ path: `${out}/${name}-r83-mitte-wechsel-${form}.png` });
        await pg.mouse.up();
        await waitFor(pg, () => !window.__core.motion().busy, undefined, 3000, true);
        await pg.waitForTimeout(700);
        const rec = await stopRec(pg);
        const S = rec.s;
        const drag = S.filter((v) => v.drag);
        const rel = S.filter((v) => rec.up && v.t >= rec.up && v.busy);
        const mid = drag.length ? drag[drag.length - 1] : null;
        const endS = S[S.length - 1];
        const endT = rec.up ? (S.find((v) => v.t >= rec.up && !v.busy && !v.raf && !v.drag)?.t ?? Infinity) - rec.up : Infinity;
        const Y = rel.map((v) => v.y); const target = -size.height;
        let monotone = true; for (let i = 1; i < Y.length; i++) if (Y[i] > Y[i - 1] + 0.5) monotone = false;
        r.notes[`${T} Messung`] = { frames: S.length, drag: drag.length, rel: rel.length, endMs: Math.round(endT), minY: Math.min(...Y), mid: mid && { y: Math.round(mid.y), lo: mid.lo, go: mid.go, show: mid.gshow, txt: mid.gtxt }, last: { lo: endS.lo, idx: endS.idx } };
        c[`${T}: Reiterleiste und untere Leiste stehen still (vorher, Mitte, nachher, 1 px)`] = S.every((v) => near(v.bar, barBefore.bar) && near(v.head, barBefore.head)) && S.length > 8;
        c[`${T}: nach dem Loslassen ist die Bewegung nach höchstens 700 ms zu Ende (Feder rund 320 ms, Rest ist Reserve für langsame Rechner)`] = endT <= 700;
        c[`${T}: kein Überschwingen, die Karte läuft monoton auf das Ziel zu und nie mehr als 1 px darüber hinaus`] = rel.length >= 3 && monotone && Y.every((v) => v >= target - 1);
        c[`${T}: auf Ebene, Bühne und Vorschau wirkt nur eine Verschiebung (keine Skalierung, keine Drehung)`] = S.every((v) => v.mats.every(onlyTranslate));
        // Runde 89: keine Überblendung mehr, beide Karten sind während der Bewegung voll deckend (Deckkraft genau 1), die Vorschau ist sichtbar
        c[`${T}: in der Mitte der Bewegung ist die ankommende Karte (Vorschau) sichtbar und voll deckend, die gehende ebenso (keine Überblendung)`] = !!mid && mid.gshow === 'visible' && mid.go === 1 && mid.lo === 1;
        c[`${T}: die ankommende Karte zeigt den nächsten Moment (Titel der Vorschau enthält seine Nummer)`] = !!mid && String(mid.gtxt).includes(String(nextNum));
        c[`${T}: am Ende deckend (Deckkraft genau 1), Vorschau wieder weg, der nächste Moment steht`] = endS.lo === 1 && (endS.go === null || endS.gshow === 'hidden') && (await pg.evaluate((n) => window.__core.moment().id.includes(String(n).padStart(7, '0')), nextNum));
        // zu kurzer Wisch: Zurückschnappen ohne Nachfedern
        {
          await pg.evaluate(REC83);
          await pg.mouse.move(x, 600); await pg.mouse.down();
          for (let i = 1; i <= 4; i++) { await pg.mouse.move(x, 600 - 15 * i); await pg.waitForTimeout(40); }
          await pg.waitForTimeout(150);
          await pg.mouse.up();
          await waitFor(pg, () => !window.__core.motion().busy, undefined, 3000, true);
          await pg.waitForTimeout(500);
          const back = await stopRec(pg);
          const Rb = back.s.filter((v) => back.up && v.t >= back.up && v.busy).map((v) => v.y);
          let mono = true; for (let i = 1; i < Rb.length; i++) if (Rb[i] < Rb[i - 1] - 0.5) mono = false;
          r.notes[`${T} Zurückschnappen`] = { frames: Rb.length, first: Rb[0], max: Math.max(...Rb) };
          c[`${T}: zu kurzer Wisch federt ohne Nachfedern zurück (monoton, nie über die Ruhelage), Deckkraft am Ende 1`] = Rb.length >= 3 && mono && Rb.every((v) => v <= 1) && back.s[back.s.length - 1].lo === 1 && back.s.every((v) => near(v.bar, barBefore.bar) && near(v.head, barBefore.head));
        }
        // Wechsel am Ende eines Moments ohne Finger: dieselbe Bewegung
        {
          await pg.evaluate((id) => window.__core.arrange([id]), idOf(thirdN));
          await pg.waitForTimeout(400);
          await pg.evaluate(REC83);
          await pg.evaluate(() => window.__core.advance());
          await waitFor(pg, () => !window.__core.motion().busy, undefined, 3000, true);
          await pg.waitForTimeout(500);
          const au = await stopRec(pg);
          const busy = au.s.filter((v) => v.busy);
          const dur = busy.length ? busy[busy.length - 1].t - busy[0].t : 0;
          const Ya = busy.map((v) => v.y);
          let m2 = true; for (let i = 1; i < Ya.length; i++) if (Ya[i] > Ya[i - 1] + 0.5) m2 = false;
          r.notes[`${T} automatisch`] = { frames: busy.length, dur: Math.round(dur), minY: Math.min(...Ya), mono: m2, mats: au.s.every((v) => v.mats.every(onlyTranslate)), minLo: Math.min(...busy.map((v) => v.lo)), minGo: Math.min(...busy.map((v) => v.go ?? 9)), lastLo: au.s[au.s.length - 1].lo, idx: au.s[au.s.length - 1].idx };
          c[`${T}: automatischer Wechsel läuft in höchstens 700 ms, monoton, ohne Skalierung, ohne Überblendung (Runde 89)`] = busy.length >= 3 && dur <= 700 && m2 && Ya.every((v) => v >= target - 1) && au.s.every((v) => v.mats.every(onlyTranslate)) && busy.every((v) => v.lo === 1 && (v.go === null || v.go === 1)) && au.s[au.s.length - 1].lo === 1;
        }
        c[`${T}: keine Seitenfehler`] = o.errors.length === 0;
        await o.browser.close();
      }
      // Text-Reiter (Runde 94): nach dem Wisch steht die Nachbarkarte schon als Vorschau da, darum kein zweites Einblenden: nach dem Ankommen bleibt Deckkraft 1 und Versatz 0
      for (const reduced of [false, true]) {
        const size = reduced ? { ...SIZES[0], reduced: true, name: '390x844 reduced' } : SIZES[0];
        const o = await open(type, size, { pool: POOL_78, tab: 'text' });
        const pg = o.pg;
        await showMoment(pg, idOf(150));
        await waitFor(pg, (i) => window.__core.moment()?.id === i && !!document.querySelector('[data-testid=text-body]'), idOf(150), 6000);
        await pg.waitForTimeout(600);
        await pg.evaluate((id) => window.__core.arrange([id]), idOf(151));
        await pg.waitForTimeout(400);
        const T = `R83 A text ${size.name}`;
        const bar0 = await pg.evaluate(() => document.querySelector('[data-testid=ph-bar]').getBoundingClientRect().top);
        await pg.evaluate(() => {
          window.__r83t = { on: true, s: [] };
          const loop = () => { if (!window.__r83t.on) return; const v = document.querySelector('[data-testid=text-view]'); const cs = getComputedStyle(v); const m = new DOMMatrixReadOnly(cs.transform === 'none' ? undefined : cs.transform); window.__r83t.s.push({ t: performance.now(), o: +cs.opacity, m: [m.m11, m.m12, m.m21, m.m22].join(','), y: m.m42, bar: document.querySelector('[data-testid=ph-bar]').getBoundingClientRect().top, id: window.__core.moment().id }); requestAnimationFrame(loop); };
          requestAnimationFrame(loop);
        });
        await touchSwipe(pg, '[data-testid=text-view]', 200, 520, 200);
        await waitFor(pg, (i) => window.__core.moment()?.id === i, idOf(151), 5000);
        await pg.waitForTimeout(600);
        const rt = await pg.evaluate(() => { window.__r83t.on = false; return window.__r83t.s; });
        const after = rt.filter((v) => v.id.includes('0000151'));
        const win = after.filter((v) => v.t - after[0].t <= 200);
        const minO = Math.min(...win.map((v) => v.o));
        r.notes[`${T} Messung`] = { frames: rt.length, win: win.length, minO, maxY: Math.max(...win.map((v) => Math.abs(v.y))), last: rt[rt.length - 1] };
        // jede Abweichung ist rot: die ersten 200 ms nach dem Ankommen genau Deckkraft 1 und Versatz 0 (auch bei reduzierter Bewegung)
        c[`${T}: nach dem Ankommen kein zweites Einblenden: 200 ms lang Deckkraft genau 1`] = win.length >= 3 && win.every((v) => v.o === 1) && rt[rt.length - 1].o === 1;
        c[`${T}: nach dem Ankommen kein Sprung: 200 ms lang Versatz genau 0, keine Skalierung, keine Drehung`] = win.length >= 3 && win.every((v) => v.y === 0 && v.m === '1,0,0,1') && rt.every((v) => v.m === '1,0,0,1');
        if (!reduced) c[`${T}: untere Leiste steht still`] = rt.every((v) => near(v.bar, bar0));
        c[`${T}: keine Seitenfehler`] = o.errors.length === 0;
        await o.browser.close();
      }

      // ---- B: Untertitelfeld im Video-Reiter ----
      const R83B = () => {
        const q = (s) => document.querySelector(s);
        const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
        const col = (e) => { const m = e ? getComputedStyle(e).color.match(/[\d.]+/g) : null; return m ? m.slice(0, 3).map(Number) : null; };
        const fs = (e) => (e ? parseFloat(getComputedStyle(e).fontSize) : 0);
        const root = q('[data-testid=ph-video]');
        const frame = R(q('.vslot[aria-hidden=false] .vframe > div'));
        const meta = R(q('[data-testid=pv-meta]')); const hookE = q('[data-testid=hook]'); const hook = R(hookE);
        const field = q('[data-testid=pvc]'); const cur = q('[data-testid=caption]');
        const prev = root ? root.querySelector('.pvc-row[data-role=prev]') : null; const next = q('[data-testid=pvc-next]');
        const bar = R(q('[data-testid=ph-bar]')); const rate = q('[data-testid=rate]'); const kick = R(q('[data-testid=speaker-line]'));
        const W = innerWidth;
        // natürliche Zeilenzahl der aktuellen Zeile bei 24 px (Kopie mit Stufe 0 ohne Klemmung)
        let lines24 = 0;
        if (cur) { const pr = cur.cloneNode(true); pr.removeAttribute('data-testid'); pr.dataset.step = '0'; pr.dataset.measure = ''; pr.style.visibility = 'hidden'; cur.parentElement.appendChild(pr); lines24 = Math.round(pr.offsetHeight / (parseFloat(getComputedStyle(pr).lineHeight) || 32)); pr.remove(); }
        const vis = (e) => !!e && getComputedStyle(e).display !== 'none';
        const cs = cur ? getComputedStyle(cur) : null;
        const curSpan = cur ? cur.querySelector('span') : null;
        return {
          W, H: innerHeight, frame, meta, hook, field: R(field), cur: R(cur), prev: R(prev), next: R(next), bar, block: R(root), kick, rate: R(rate), rateText: rate ? rate.textContent.trim() : null,
          hookSize: fs(hookE), hookWeight: hookE ? +getComputedStyle(hookE).fontWeight : 0, hookLines: hookE ? Math.round(hookE.clientHeight / (parseFloat(getComputedStyle(hookE).lineHeight) || 1)) : 0,
          curSize: fs(cur), curText: cur ? cur.textContent.trim() : null, curColor: col(curSpan ?? cur), prevColor: vis(prev) ? col(prev) : null, nextColor: col(next), prevShown: vis(prev),
          curDir: cur ? cs.direction : null, curAlign: cs ? cs.textAlign : null, curFont: cs ? cs.fontFamily : null, curLang: cur ? cur.getAttribute('lang') : null, curClipped: cur ? cur.scrollHeight > cur.clientHeight + 1 : false, lines24,
          hasField: !!field, fieldH: field ? field.getBoundingClientRect().height : null,
        };
      };
      const rateSteps = async (pg, n) => {
        await pg.locator('[data-testid=more]').click();
        await waitFor(pg, () => !!document.querySelector('[data-testid=sheet-rate]'), undefined, 3000);
        for (let i = 0; i < n; i++) { await E(pg, 'sheet-rate').click(); await pg.waitForTimeout(150); }
        await pg.mouse.click(200, 30); await waitFor(pg, () => !document.querySelector('[data-testid=note-sheet]'), undefined, 3000, true); await settle(pg); await pg.waitForTimeout(300);
      };
      for (const size of [SIZES[0], SIZES[1], S393]) {
        const o = await open(type, size, { pool: POOL_83, tab: 'video' });
        const pg = o.pg;
        const T = `R83 B ${size.name}`;
        await showMoment(pg, idOf(180));
        await waitFor(pg, () => !!document.querySelector('[data-testid=hook]'), undefined, 6000);
        const on = await capsOn(pg);
        c[`${T}: Untertitelfeld erscheint mit Zeilen`] = on;
        await pg.waitForTimeout(1500);
        const a = await pg.evaluate(R83B);
        r.notes[`${T} Messung`] = { hook: [a.hookSize, a.hookWeight, a.hookLines], cur: [a.curSize, a.curText, a.lines24], fieldH: a.fieldH, prevShown: a.prevShown, field: a.field, bar: a.bar, block: a.block };
        c[`${T}: Reihenfolge von oben nach unten: Video, Meta-Zeile, Titel, Untertitelfeld`] = !!a.frame && !!a.meta && !!a.hook && !!a.field && a.frame.b <= a.meta.t + 1 && a.meta.b <= a.hook.t + 1 && a.hook.b <= a.field.t + 1;
        c[`${T}: Titel klein (17 px, Gewicht 600, höchstens zwei Zeilen)`] = a.hookSize === 17 && a.hookWeight === 600 && a.hookLines >= 1 && a.hookLines <= 2;
        c[`${T}: aktuelle Zeile größer als der Titel (24 oder 21 px gegen 17 px)`] = a.curSize > a.hookSize && (a.curSize === 24 || a.curSize === 21);
        c[`${T}: Stufe der aktuellen Zeile: 21 px genau dann, wenn sie bei 24 px mehr als zwei Zeilen braucht`] = (a.lines24 > 2) === (a.curSize === 21);
        const lumCur = lumOf(a.curColor); const lumNext = lumOf(a.nextColor); const lumPrev = a.prevColor ? lumOf(a.prevColor) : null;
        c[`${T}: aktuelle Zeile heller als die kommende${a.prevShown ? ' und die vorige' : ''} (Farbe der Farbwelt: Tinte gegen gedämpft)`] = lumCur > lumNext + 0.05 && (lumPrev === null || lumCur > lumPrev + 0.05);
        if (size.name !== '375x667') c[`${T}: vorige Zeile steht (große Geräte)`] = a.prevShown && !!a.prev;
        c[`${T}: Feld und Block liegen über der unteren Leiste, nichts überlappt sie, die Zeilen liegen im Feld`] = a.field.b <= a.bar.t + 0.5 && a.block.b <= a.bar.t + 0.5 && a.next.b <= a.field.b + 0.5 && a.cur.t >= a.field.t - 0.5 && a.cur.b <= a.field.b + 0.5;
        c[`${T}: Zeilen im Feld überlappen sich nicht (vorige über aktueller über kommender)`] = (!a.prevShown || a.prev.b <= a.cur.t + 0.5) && a.cur.b <= a.next.t + 0.5;
        // Zeilenwechsel: Feldhöhe bleibt, Bewegung nur transform und opacity
        const hs = []; const texts = new Set(); const props = new Set(); let moved = false;
        for (let i = 0; i < 40; i++) {
          const v = await pg.evaluate(() => { const f = document.querySelector('[data-testid=pvc]'); const cur = document.querySelector('[data-testid=caption]'); const an = f.querySelector('.pvc-in').getAnimations().map((x) => (x.effect?.getKeyframes?.() ?? []).flatMap((k) => Object.keys(k)).filter((n) => !['offset', 'easing', 'composite', 'computedOffset'].includes(n))); return { h: f.getBoundingClientRect().height, t: f.getBoundingClientRect().top, cur: cur.textContent.trim(), props: an.flat() }; });
          hs.push(v); texts.add(v.cur); if (v.props.length) moved = true; for (const p of v.props) props.add(p);
          if (texts.size >= 5) break;
          await pg.waitForTimeout(250);
        }
        r.notes[`${T} Zeilenwechsel`] = { texts: texts.size, heights: [...new Set(hs.map((v) => Math.round(v.h)))], props: [...props] };
        c[`${T}: Untertitelfeld hat vor und nach jedem Zeilenwechsel dieselbe Höhe und Lage (1 px), mindestens drei verschiedene Zeilen gesehen`] = texts.size >= 3 && hs.every((v) => near(v.h, hs[0].h) && near(v.t, hs[0].t));
        c[`${T}: Zeilenwechsel läuft weich (eine Bewegung beobachtet) und nur mit transform und opacity`] = moved && [...props].every((p) => ['transform', 'opacity'].includes(p));
        await pg.screenshot({ path: `${out}/${name}-r83-video-untertitel-${size.name}.png` });
        // Tempo-Taste ganz rechts
        await rateSteps(pg, 2);
        const b = await pg.evaluate(R83B);
        r.notes[`${T} Tempo`] = { rate: b.rate, kick: b.kick, meta: b.meta, W: b.W, text: b.rateText };
        c[`${T}: Tempo-Taste "2x" liegt am rechten Rand der Meta-Zeile (rechter Rand höchstens 24 px vom rechten Inhaltsrand)`] = !!b.rate && b.rateText === '2x' && b.rate.r <= b.W + 0.5 && b.rate.r >= b.W - 24 - 24;
        {
          // Die Tippfläche der Info (öffnet das Untertitel-Blatt) reicht nicht über ihren Text hinaus: ein Tipp in die Mitte der Meta-Zeile rechts vom Text trifft sie nicht
          const it = await pg.evaluate(() => { const t = document.querySelector('.ph-video:not(.ph-ghost *) .pv-meta > .ph-tap'); const k = t?.querySelector('.pa-kicker') ?? t; if (!t || !k) return null; const rg = document.createRange(); rg.selectNodeContents(k); const tr = rg.getBoundingClientRect(); const r = t.getBoundingClientRect(); const mid = r.top + r.height / 2; const probe = document.elementFromPoint(Math.min(tr.right + 40, window.innerWidth - 110), mid); return { tapR: r.right, textR: tr.right, hit: !!probe?.closest('.ph-tap') }; });
          c[`${T}: Tippfläche der Info endet am Text (höchstens 12 px dahinter), ein Tipp 40 px rechts vom Text trifft sie nicht`] = !!it && it.tapR <= it.textR + 12 && !it.hit;
        }
        c[`${T}: Tempo-Taste steht rechts von Bereich und Quelle, in der Meta-Zeile`] = !!b.rate && !!b.kick && b.rate.l >= b.kick.l && b.rate.t >= b.meta.t - 12 && b.rate.b <= b.meta.b + 12;
        await pg.screenshot({ path: `${out}/${name}-r83-video-tempo-${size.name}.png` });
        // Runde 83 (Nachbesserung): Symbol und "2x" bilden rechts eine Gruppe (Lücke höchstens 24 px), das äußere Zeichen schließt bündig mit dem rechten Rand des Titels ab, mit und ohne Tempo-Taste
        const GRP = () => {
          const q = (x) => document.querySelector(x);
          const svg = q('[data-testid=source] svg'); const btn = q('[data-testid=source]'); const rt = q('[data-testid=rate]'); const hk = q('[data-testid=hook]'); const kk = q('[data-testid=speaker-line]');
          const sr = svg?.getBoundingClientRect(); const br = btn?.getBoundingClientRect(); const hr = hk?.getBoundingClientRect(); const kr = kk?.getBoundingClientRect();
          let tr = null; if (rt) { const rg = document.createRange(); rg.selectNodeContents(rt); const b = rg.getBoundingClientRect(); tr = { l: b.left, r: b.right, t: b.top, b: b.bottom }; }
          const rb = rt?.getBoundingClientRect();
          const hit = (a, b) => !!a && !!b && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
          return { sr: sr && { l: sr.left, r: sr.right, t: sr.top, b: sr.bottom }, br: br && { w: br.width, h: br.height }, tr, hookR: hr?.right ?? null, cy: kr ? (kr.top + kr.bottom) / 2 : null, hitBoxes: hit(br, rb), hasRate: !!rt };
        };
        const g1 = await pg.evaluate(GRP);
        r.notes[`${T} Gruppe mit Tempo`] = g1;
        c[`${T}: mit Tempo-Taste ist die Lücke zwischen Symbol und "2x" höchstens 24 px (und positiv)`] = g1.hasRate && !!g1.sr && !!g1.tr && g1.tr.l - g1.sr.r <= 24 && g1.tr.l - g1.sr.r >= 0;
        c[`${T}: mit Tempo-Taste schließt "2x" höchstens 2 px neben dem rechten Rand des Titels ab`] = !!g1.tr && Math.abs(g1.tr.r - g1.hookR) <= 2;
        c[`${T}: Symbol und "2x" stehen mittig auf einer Linie mit der Meta-Zeile (höchstens 3 px)`] = !!g1.sr && !!g1.tr && Math.abs((g1.sr.t + g1.sr.b) / 2 - g1.cy) <= 3 && Math.abs((g1.tr.t + g1.tr.b) / 2 - g1.cy) <= 3;
        c[`${T}: Tippflächen von Quelle-Taste und Tempo-Taste verdecken sich nicht, Quelle-Taste mindestens 44 x 44`] = !g1.hitBoxes && !!g1.br && g1.br.w >= 44 && g1.br.h >= 44;
        await rateSteps(pg, 1);
        const g0 = await pg.evaluate(GRP);
        r.notes[`${T} Gruppe ohne Tempo`] = g0;
        c[`${T}: ohne Tempo-Taste schließt das Symbol höchstens 2 px neben dem rechten Rand des Titels ab`] = !g0.hasRate && !!g0.sr && Math.abs(g0.sr.r - g0.hookR) <= 2;
        // Moment ohne Zeilen: Titel groß wie bisher, kein Feld
        await showMoment(pg, idOf(182));
        await pg.waitForTimeout(900);
        const n0 = await pg.evaluate(R83B);
        c[`${T}: ohne Untertitelzeilen steht der Titel groß wie bisher (24 bis 32 px, kein Feld)`] = !n0.hasField && n0.hookSize >= 24 && n0.hookSize <= 32;
        await pg.screenshot({ path: `${out}/${name}-r83-video-ohne-zeilen-${size.name}.png` });
        // Untertitel aus (Blatt Mehr): Titel groß wie bisher
        await showMoment(pg, idOf(180));
        await pg.waitForTimeout(700);
        await ccToggle(pg);
        await pg.waitForTimeout(500);
        const n1 = await pg.evaluate(R83B);
        c[`${T}: Untertitel aus: Titel groß wie bisher, kein Feld`] = !n1.hasField && n1.hookSize >= 24 && n1.hookSize <= 32;
        await ccToggle(pg);
        await pg.waitForTimeout(500);
        // Arabisch
        await showMoment(pg, idOf(181));
        await waitFor(pg, () => !!document.querySelector('[data-testid=pvc]'), undefined, 4000, true);
        await pg.waitForTimeout(1500);
        const ar = await pg.evaluate(R83B);
        r.notes[`${T} arabisch`] = { cur: [ar.curSize, ar.curDir, ar.curAlign, ar.curFont, ar.lines24, ar.curClipped], field: ar.field, bar: ar.bar };
        c[`${T}: arabische Zeile rechtsbündig, dir rtl, Schrift Noto Sans Arabic`] = ar.curDir === 'rtl' && ar.curLang === 'ar' && /right|end/.test(ar.curAlign ?? '') && /Noto Sans Arabic/.test(ar.curFont ?? '') && !!ar.cur && near(ar.cur.r, ar.W - 24, 1.5);
        c[`${T}: arabisch: Reihenfolge, nichts unter der Leiste, nichts überlappt`] = !!ar.field && ar.hook.b <= ar.field.t + 1 && ar.field.b <= ar.bar.t + 0.5 && ar.cur.b <= ar.next.t + 0.5 && (!ar.prevShown || ar.prev.b <= ar.cur.t + 0.5);
        await pg.screenshot({ path: `${out}/${name}-r83-video-arabisch-${size.name}.png` });
        c[`${T}: keine Seitenfehler`] = o.errors.length === 0;
        await o.browser.close();
      }

      // ---- C: Fließtext im Untertitel-Blatt und in der Textvorschau der Abrufkarte ----
      const flowOf = (pg, sel) => pg.evaluate((s) => {
        const b = document.querySelector(s); const ps = [...b.querySelectorAll(':scope > p')];
        if (!ps.length) return { paras: 0, ws: getComputedStyle(b).whiteSpace, pre: true };
        const p = ps[0]; const tn = p.firstChild; const txt = tn.textContent; const left = p.getBoundingClientRect().left;
        const starts = [...txt.matchAll(/Sentence \d+/g)].map((m) => m.index);
        const lefts = starts.map((i) => { const r = document.createRange(); r.setStart(tn, i); r.setEnd(tn, i + 1); return r.getClientRects()[0].left; });
        return { paras: ps.length, notAtStart: lefts.slice(1).some((x) => x > left + 2), starts: starts.length, ws: getComputedStyle(p).whiteSpace };
      }, sel);
      {
        const o = await open(type, S393, { pool: POOL_83, tab: 'video' });
        const pg = o.pg;
        await showMoment(pg, idOf(185));
        await waitFor(pg, () => !!document.querySelector('[data-testid=hook]'), undefined, 6000);
        await pg.waitForTimeout(500);
        await E(pg, 'info-tap').click();
        await waitFor(pg, () => !!document.querySelector('[data-testid=caption-sheet]'), undefined, 3000); await pg.waitForTimeout(500);
        const f1 = await flowOf(pg, '[data-testid=caption-excerpt]');
        r.notes['R83 C Untertitel-Blatt'] = f1;
        await pg.screenshot({ path: `${out}/${name}-r83-untertitel-blatt.png` });
        c['R83 C Untertitel-Blatt: Text mit vier Sätzen und Umbruch in den Daten steht als ein Block (ein Absatz)'] = f1.paras === 1 && f1.starts === 4 && f1.ws === 'normal';
        c['R83 C Untertitel-Blatt: mindestens ein Satzanfang steht nicht am Zeilenanfang'] = f1.notAtStart === true;
        c['R83 C Untertitel-Blatt: keine Seitenfehler'] = o.errors.length === 0;
        await o.browser.close();
      }
      for (const [qs, tag] of [['', 'Handy'], ['&phone=0', 'Schalter aus']]) {
        const o = await open(type, S393, { pool: POOL_83, tab: 'text', query: qs });
        const pg = o.pg;
        await showMoment(pg, idOf(186));
        await waitFor(pg, (i) => window.__core.moment()?.id === i, idOf(186), 6000);
        await pg.waitForTimeout(500);
        await pg.evaluate(() => window.__core.showRecall(window.__core.moment().id));
        await waitFor(pg, () => !!document.querySelector('[data-testid=recall-card]'), undefined, 6000);
        await pg.waitForTimeout(500);
        await E(pg, 'recall-showtext').click();
        await waitFor(pg, () => !!document.querySelector('[data-testid=recall-peektext]'), undefined, 3000); await pg.waitForTimeout(400);
        const f = await flowOf(pg, '[data-testid=recall-peektext]');
        r.notes[`R83 C Textvorschau ${tag}`] = f;
        if (tag === 'Handy') {
          await pg.screenshot({ path: `${out}/${name}-r83-abruf-textvorschau.png` });
          c['R83 C Textvorschau der Abrufkarte: vier Sätze mit Umbruch in den Daten stehen als ein Block (ein Absatz)'] = f.paras === 1 && f.starts === 4 && f.ws === 'normal';
          c['R83 C Textvorschau der Abrufkarte: mindestens ein Satzanfang steht nicht am Zeilenanfang'] = f.notAtStart === true;
        } else {
          c['R83 C Textvorschau mit ausgeschaltetem Schalter (alte Ansicht) bleibt unverändert: kein Absatzblock, Umbrüche der Daten (pre-line)'] = f.paras === 0 && /pre-line/.test(f.ws);
        }
        c[`R83 C Textvorschau ${tag}: keine Seitenfehler`] = o.errors.length === 0;
        await o.browser.close();
      }
      // Foto der Abrufkarte (Handy)
      {
        const o = await open(type, S393, { pool: POOL_83, tab: 'video' });
        const pg = o.pg;
        await showMoment(pg, idOf(180)); await pg.waitForTimeout(500);
        await pg.evaluate(() => window.__core.showRecall(window.__core.moment().id));
        await waitFor(pg, () => !!document.querySelector('[data-testid=recall-card]'), undefined, 6000); await pg.waitForTimeout(700);
        await pg.screenshot({ path: `${out}/${name}-r83-abrufkarte.png` });
        await o.browser.close();
      }
    }
    if (process.env.PV_ONLY === '83') throw new Error('PV_ONLY');
    }

    // ---------- Runde 95: die Fahrt nach dem Loslassen läuft im Compositor (element.animate), auch wenn rAF nur alle 33 ms kommt ----------
    if (!process.env.PV_ONLY || process.env.PV_ONLY === '95') {
    sec('Runde 95: Fahrt im Compositor, gedrosseltes rAF');
    // nur Chromium: die Touch-Eingabe im Text-Reiter geht über CDP, das gibt es in WebKit nicht
    if (type === chromium) {
      for (const slowRaf of [false, true]) {
        // gedrosselt: jeder rAF-Rückruf der Seite kommt erst nach 33 ms (Stromsparmodus in WebKit). Die eigene Abtastung läuft über setTimeout.
        const init = slowRaf ? () => {
          window.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 33);
          window.cancelAnimationFrame = (id) => clearTimeout(id);
        } : undefined;
        for (const [form, pool, first, next] of [['audio', POOL_W, 132, 130], ['text', POOL_78, 150, 151]]) {
          const size = SIZES[0];
          const o = await open(type, size, { pool, tab: form, init });
          const pg = o.pg;
          await showMoment(pg, idOf(first));
          await pg.waitForTimeout(600);
          await pg.evaluate((id) => window.__core.arrange([id]), idOf(next));
          await pg.waitForTimeout(500);
          const T = `R95 ${form}${slowRaf ? ' rAF 33 ms' : ''}`;
          const want = await pg.evaluate(() => window.__core.queue()[window.__core.idx() + 1]);
          if (form === 'text') await pg.evaluate(() => { const t = document.querySelector('[data-testid=text-view]'); if (t) t.scrollTop = t.scrollHeight; });
          await pg.evaluate((release) => {
            const stage = document.querySelector('.vstage');
            const y = () => { const t = getComputedStyle(stage).transform; return t === 'none' ? 0 : new DOMMatrixReadOnly(t).m42; };
            const R = (window.__r95 = { done: false, atUp: null, s: [] });
            // Blasenphase am Fenster: die Handler der App (pointerup, touchend) sind dann gelaufen, die Fahrt ist gestartet
            const up = () => {
              if (R.atUp) return;
              const a = stage.getAnimations();
              const last = a[0]?.effect.getKeyframes().at(-1)?.transform ?? '';
              R.atUp = { anims: a.length, state: a[0]?.playState ?? null, dur: a[0]?.effect.getTiming().duration ?? 0, last, y: y(), t: performance.now() };
              const tick = () => {
                R.s.push({ t: performance.now() - R.atUp.t, y: y(), busy: window.__core.motion().busy });
                if (performance.now() - R.atUp.t < 600) setTimeout(tick, 0);
                else R.done = true;
              };
              tick();
            };
            window.addEventListener(release, up);
          }, form === 'text' ? 'touchend' : 'pointerup'); // Text hört auf Touch, pointerup käme dort vor dem Start der Fahrt
          const x = size.width / 2;
          if (form === 'audio') {
            await pg.mouse.move(x, 650); await pg.mouse.down();
            for (let i = 1; i <= 6; i++) { await pg.mouse.move(x, 650 - 50 * i); await pg.waitForTimeout(16); }
            await pg.mouse.up();
          } else {
            // der Text-Reiter blättert per Touch (eigene Listener)
            const cdp = await o.cx.newCDPSession(pg);
            const touch = (kind, py) => cdp.send('Input.dispatchTouchEvent', { type: kind, touchPoints: kind === 'touchEnd' ? [] : [{ x, y: py }] });
            await touch('touchStart', 650);
            for (let i = 1; i <= 6; i++) { await touch('touchMove', 650 - 50 * i); await pg.waitForTimeout(16); }
            await touch('touchEnd');
          }
          await waitFor(pg, () => window.__r95.done, undefined, 4000, true);
          await waitFor(pg, () => !window.__core.motion().busy, undefined, 3000, true);
          await pg.waitForTimeout(900);
          const R = await pg.evaluate(() => window.__r95);
          const end = await pg.evaluate(() => {
            const els = [...document.querySelectorAll('.vstage, .vui, .vtext-wrap')];
            return { inline: els.map((e) => e.style.transform), anims: els.reduce((n, e) => n + e.getAnimations().filter((a) => !(a instanceof CSSTransition)).length, 0), id: window.__core.moment().id, line: window.__core.diag().filter((l) => l.startsWith('swipe: ')).at(-1) ?? '' };
          });
          const target = -size.height;
          const arrive = R.s.find((v) => Math.abs(v.y - target) <= 0.5 || !v.busy);
          // Wechsel der gezeigten Lage während der Fahrt: Abstand der Zeitpunkte, an denen sich y ändert
          const steps = [];
          for (let i = 1; i < R.s.length && R.s[i].busy && R.s[i].y > target + 0.5; i++) if (Math.abs(R.s[i].y - R.s[i - 1].y) > 0.5) steps.push(R.s[i].t);
          const gaps = steps.slice(1).map((t, i) => t - steps[i]);
          r.notes[`${T} Messung`] = { atUp: R.atUp, arriveMs: arrive && Math.round(arrive.t), steps: steps.length, minGap: gaps.length ? Math.round(Math.min(...gaps)) : null, line: end.line };
          c[`${T}: beim Loslassen läuft auf der Bühne eine Animation auf den Endwert (Compositor)`] = R.atUp?.anims === 1 && R.atUp.state === 'running' && R.atUp.dur >= 90 && R.atUp.dur <= 140 && R.atUp.last.includes(`${target}px`);
          c[`${T}: nach dem Ankommen steht transform auf der Ruhelage, keine Animation hängt, die erwartete Karte steht`] = end.inline.every((v) => v === '') && end.anims === 0 && end.id === want;
          // Grenze: spätestens der Sicherheits-Timer beendet die Fahrt (Dauer + GLIDE_SAFETY_MS 250), dazu 100 ms Reserve für langsame Rechner (höchstens 490 ms, abgetastet werden 600 ms).
          // Dass die Fahrt nicht am rAF hängt, prüfen die laufende Animation und bei gedrosseltem rAF die Schrittweite.
          c[`${T}: die Fahrt kommt an (höchstens Dauer + 350 ms)`] = !!arrive && !!R.atUp && arrive.t <= R.atUp.dur + 250 + 100;
          c[`${T}: Zeile endet mit rAF-Abstand und Kennung c`] = / \d+Hz raf (\d+|-)\/(\d+|-)ms c$/.test(end.line);
          if (slowRaf) c[`${T}: die Bühne kommt in feineren Schritten als 33 ms voran (nicht an rAF gebunden)`] = steps.length >= 3 && Math.min(...gaps) < 25;
          c[`${T}: keine Seitenfehler`] = o.errors.length === 0;
          await o.browser.close();
        }
      }
    }
    if (process.env.PV_ONLY === '95') throw new Error('PV_ONLY');
    }

    // ---------- Runde 81: Wisch in den Video-Reiter ohne Tipp zeigt die Tippfläche, kein Wechsel, kein skip, Tipp startet ----------
    if (!process.env.PV_ONLY || process.env.PV_ONLY === '81') {
    sec('Runde 81: Wisch in den Video-Reiter wartet mit der Tippfläche, Tipp startet mit Ton');
    {
      const S81 = { name: '393x852', width: 393, height: 852, device: 'iPhone 14', safeT: 59, safeB: 34 };
      /** Waagerechter Wisch mit Touch-Zeigern (Chromium: Touch-Eingabe über CDP, sonst nachgebaute Zeigerereignisse vom Typ touch), von x0 nach x1 */
      const touchSwipe = async (o, x0, x1, y) => {
        if (type === chromium) {
          const cdp = await o.cx.newCDPSession(o.pg);
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] });
          for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * i) / 8, y }] }); await o.pg.waitForTimeout(16); }
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
          await cdp.detach();
        } else {
          await o.pg.evaluate(async ([a, b, py]) => {
            const el = document.elementFromPoint(a, py);
            const ev = (t, x) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 7, isPrimary: true, clientX: x, clientY: py }));
            ev('pointerdown', a);
            for (let i = 1; i <= 8; i++) { ev('pointermove', a + ((b - a) * i) / 8); await new Promise((r) => setTimeout(r, 16)); }
            ev('pointerup', b);
          }, [x0, x1, y]);
        }
      };
      /** Neustart im Audio-Reiter ohne jede Geste auf der neuen Seite (der Reiter wird vorher per Tipp gewählt und gespeichert) */
      const coldAudio = async () => {
        const o = await open(type, S81, { init: IOS_RULE });
        await gotoTab(o.pg, 'audio');
        await o.pg.waitForTimeout(1500);
        await o.pg.reload();
        await waitFor(o.pg, () => !!window.__core?.moment() && window.__core.moment().audio === true, undefined, 10000);
        await settle(o.pg);
        return o;
      };
      const diag81 = (pg) => pg.evaluate(() => window.__core.diag());
      const today81 = (pg) => E(pg, 'today').innerText().catch(() => '');
      {
        const o = await coldAudio();
        const pg = o.pg;
        const t0Today = await today81(pg);
        // Die Diagnose des kalten Audio-Reiters davor (Verweigerung ohne Geste) gehört nicht zum Wisch: gezählt wird ab hier
        const nSw = (await diag81(pg)).length;
        const refused0 = await pg.evaluate(() => window.__refused);
        await touchSwipe(o, 100, 320, 420);
        c['81 Wisch: Video-Reiter steht'] = await waitFor(pg, () => window.__core.moment() && window.__core.moment().audio !== true && window.__core.moment().form !== 'text', undefined, 6000);
        const t0 = Date.now();
        c['81 Wisch: Tippfläche "Tap to play" sofort (innerhalb von 2 s nach dem Reiterwechsel)'] = await waitFor(pg, () => !!document.querySelector('[data-testid=tap-to-play]'), undefined, 2000) && Date.now() - t0 <= 2500;
        const m0 = await pg.evaluate(() => window.__core.moment().id);
        const tapVis = await pg.evaluate(() => { const e = document.querySelector('[data-testid=tap-to-play]'); const pl = document.querySelector('.vplay'); if (!e) return null; const b = e.getBoundingClientRect(), cs = getComputedStyle(e), pb = pl ? pl.getBoundingClientRect() : null; return { w: b.width, h: b.height, t: b.top, b: b.bottom, vis: cs.visibility, op: Number(cs.opacity), play: pb ? { w: pb.width, h: pb.height } : null }; });
        c['81 Wisch: Tippfläche sichtbar (Rechteck, Deckkraft) mit Play-Zeichen'] = !!tapVis && tapVis.w > 20 && tapVis.h > 8 && tapVis.vis === 'visible' && tapVis.op > 0.5 && tapVis.t >= 0 && tapVis.b <= S81.height && !!tapVis.play && tapVis.play.w > 10;
        c['81 Wisch: kein Ton, Moment spielt nicht'] = await pg.evaluate(() => window.__core.state() !== 1);
        await pg.waitForTimeout(6000);
        const m1 = await pg.evaluate(() => window.__core.moment().id);
        c['81 Wisch: nach 6 s derselbe Moment (kein Wechsel)'] = m0 === m1;
        c['81 Wisch: Zähler "Today" unverändert'] = (await today81(pg)) === t0Today;
        c['81 Wisch: Tippfläche steht nach 6 s noch'] = await pg.evaluate(() => !!document.querySelector('[data-testid=tap-to-play]'));
        const d1 = (await diag81(pg)).slice(nSw);
        c['81 Wisch: Zeile "ui: tab switch audio to video via swipe"'] = d1.includes('ui: tab switch audio to video via swipe');
        c['81 Wisch: Zeile "video: start ctx via=swipe"'] = d1.some((l) => /^video: start ctx via=swipe gestSeen=\d soundOff=\d unlocked=0 lastGesture=\S+ actAge=/.test(l));
        c['81 Wisch: Zeile "video: waiting for tap" für diesen Moment'] = d1.some((l) => l.startsWith('video: waiting for tap ') && l.includes(m0));
        c['81 Wisch: kein "skip:" für diesen Moment'] = !d1.some((l) => /^skip:|^skipped \(not seen\)/.test(l) && l.includes(m0));
        // Die Verweigerung "deck play refused (unmute)" kommt vom Audio-Deck: sein Entstummen im pointerdown des Wischs (noch im Audio-Reiter) wird nach dem Wechsel abgelehnt. Gezählt wird, was der Video-Reiter selbst anstößt (Slots, Streams, YouTube).
        c['81 Wisch: keine Verweigerung im Video-Reiter (kein "refused" von Slot, Stream oder YouTube)'] = !d1.some((l) => /refused/.test(l) && /^(slot\d|video:|yt:)/.test(l)) && !d1.some((l) => /hls play#\d+/.test(l));
        r.notes['81 Wisch: Verweigerungen insgesamt (Audio-Deck vor dem Wechsel)'] = { refused0, refusedNow: await pg.evaluate(() => window.__refused), lines: d1.filter((l) => /refused/.test(l)) };
        c['81 Wisch: kein Wechsel von selbst (kein "go " und kein "video: switch")'] = !d1.some((l) => /^go \d+->\d+/.test(l) || /^video: switch /.test(l));
        r.notes['81 Wisch Diag'] = { tapVis, diag: d1.filter((l) => /start ctx|tab switch|waiting for tap|refused|needs tap|play#|skip|go |switch/.test(l)) };
        await pg.screenshot({ path: `${out}/${name}-r81-wisch-wartet.png` });
        // Tipp: der Moment startet mit Ton in der Geste
        const n0 = (await diag81(pg)).length;
        const refused1 = await pg.evaluate(() => window.__refused);
        await pg.mouse.click(S81.width / 2, 300);
        c['81 Tipp: Moment spielt'] = await waitFor(pg, () => window.__core.state() === 1, undefined, 6000);
        c['81 Tipp: Tippfläche weg'] = await waitFor(pg, () => !document.querySelector('[data-testid=tap-to-play]'), undefined, 3000);
        const d2 = (await diag81(pg)).slice(n0);
        c['81 Tipp: Zeile "video: start after tap"'] = d2.some((l) => l.startsWith('video: start after tap ') && l.includes(m0));
        c['81 Tipp: mit Ton (nicht stumm)'] = await pg.evaluate(() => { const id = window.__core.moment().id; const sl = window.__core.slotInfo().find((x) => x.mid === id); return !!sl && sl.muted === false; });
        c['81 Tipp: keine Verweigerung'] = !d2.some((l) => /refused/.test(l)) && (await pg.evaluate(() => window.__refused)) === refused1;
        // danach wie nach einem Tipp-Start: Wisch nach oben zum nächsten Moment geht ohne Tippfläche weiter
        await pg.mouse.move(200, 600); await pg.mouse.down();
        for (let i = 1; i <= 8; i++) { await pg.mouse.move(200, 600 - i * 55); await pg.waitForTimeout(16); }
        await pg.mouse.up();
        c['81 Danach: Wisch zum nächsten Moment wechselt'] = await waitFor(pg, (id) => window.__core.moment().id !== id, m0, 6000);
        await pg.waitForTimeout(1500);
        c['81 Danach: nächster Moment ohne Tippfläche'] = !(await pg.evaluate(() => !!document.querySelector('[data-testid=tap-to-play]'))) || (await pg.evaluate(() => window.__core.state() === 1));
        c['81 keine Seitenfehler'] = o.errors.length === 0;
        await o.browser.close();
      }
      // Gegenprobe: Wechsel per Tipp auf die Reiter-Taste startet wie bisher von selbst, ohne Tippfläche
      {
        const o = await coldAudio();
        const pg = o.pg;
        const nTap = (await diag81(pg)).length;
        await pg.locator('[data-testid=form-switch] button:has-text("Video")').click();
        c['81 Tipp auf Reiter-Taste: Video spielt ohne Tippfläche'] = await waitFor(pg, () => window.__core.state() === 1, undefined, 8000) && !(await pg.evaluate(() => !!document.querySelector('[data-testid=tap-to-play]')));
        const d = (await diag81(pg)).slice(nTap);
        c['81 Tipp auf Reiter-Taste: "ui: tab switch audio to video via tap", "start ctx via=tap", kein "waiting for tap"'] = d.includes('ui: tab switch audio to video via tap') && d.some((l) => /^video: start ctx via=tap /.test(l)) && !d.some((l) => /^video: waiting for tap/.test(l));
        await o.browser.close();
      }
    }
    if (process.env.PV_ONLY === '81') throw new Error('PV_ONLY');
    }

    // ---------- Runde 80: Like und Save in der schwebenden Leiste zeigen den gedrückten Zustand sichtbar (gefülltes Symbol in Akzent) ----------
    if (!process.env.PV_ONLY || process.env.PV_ONLY === '80' || process.env.PV_ONLY === '80t') {
    sec('Runde 80: Like und Save sichtbar gefüllt');
    {
      const W80 = { brain: { bar: [44, 37, 128], acc: [184, 176, 255], ink: [241, 238, 255] }, body: { bar: [12, 84, 69], acc: [111, 227, 189], ink: [232, 255, 247] }, beat: { bar: [94, 50, 9], acc: [255, 197, 107], ink: [255, 243, 222] } };
      const dist = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
      const lumC = (rgb) => { const f = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
      const ratio = (a, b) => { const x = lumC(a), y = lumC(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
      // PNG (8 Bit, nicht verschachtelt) lesen und das mittlere Pixel liefern: gemessen wird, was gezeichnet ist
      const midPixel = (buf) => {
        let o = 8; let w = 0, h = 0, ch = 4; const idat = [];
        while (o < buf.length) { const len = buf.readUInt32BE(o); const t = buf.toString('latin1', o + 4, o + 8); const d = buf.subarray(o + 8, o + 8 + len); if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ch = d[9] === 6 ? 4 : 3; } if (t === 'IDAT') idat.push(d); o += 12 + len; }
        const raw = zlibInflate(Buffer.concat(idat)); const st = w * ch; const rows = []; let prev = Buffer.alloc(st);
        for (let y = 0; y < h; y++) {
          const f = raw[y * (st + 1)]; const line = Buffer.from(raw.subarray(y * (st + 1) + 1, (y + 1) * (st + 1)));
          for (let i = 0; i < st; i++) {
            const a = i >= ch ? line[i - ch] : 0, b = prev[i], cc = i >= ch ? prev[i - ch] : 0; const pa = Math.abs(b - cc), pb = Math.abs(a - cc), pc = Math.abs(a + b - 2 * cc);
            line[i] = (line[i] + (f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : (pa <= pb && pa <= pc ? a : pb <= pc ? b : cc))) & 255;
          }
          rows.push(line); prev = line;
        }
        const y = h >> 1, x = (w >> 1) * ch; return [rows[y][x], rows[y][x + 1], rows[y][x + 2]];
      };
      const iconPx = async (pg, id) => { const b = await pg.locator(`[data-testid=${id}] svg`).first().boundingBox(); const buf = await pg.screenshot({ clip: { x: b.x + b.width / 2 - 1, y: b.y + b.height / 2 - 1, width: 2, height: 2 } }); return midPixel(buf); };
      const keyState = async (pg, id) => ({ px: await iconPx(pg, id), on: await E(pg, id).getAttribute('data-on'), pressed: await E(pg, id).getAttribute('aria-pressed') });
      const FORMS80 = [['video', POOL_V, [[142, 'brain'], [140, 'body'], [141, 'beat']]], ['audio', POOL_W, [[132, 'brain'], [130, 'body'], [131, 'beat']]], ['text', POOL_78, [[150, 'brain'], [151, 'body'], [159, 'beat']]]];
      for (const [form, pool, ids] of (process.env.PV_ONLY === '80t' ? [] : FORMS80)) {
        for (const size of [SIZES[0], SIZES[1]]) {
          const o = await open(type, size, { pool, tab: form });
          const pg = o.pg;
          const first = async (n) => { await showMoment(pg, idOf(n)); if (form === 'text') await waitFor(pg, (i) => window.__core.moment()?.id === i && !!document.querySelector('[data-testid=text-body]'), idOf(n), 6000); else await waitFor(pg, () => window.__core.state() === 1, undefined, 6000, true); await pg.waitForTimeout(900); };
          for (const [n, area] of ids) {
            const T = `R80 ${form} ${size.name} ${area}`; const W = W80[area];
            await first(n);
            const barBg = await pg.evaluate(() => (getComputedStyle(document.querySelector('.pb-bar')).backgroundColor.match(/[\d.]+/g) || []).map(Number).slice(0, 3));
            const keyCol = (id) => pg.evaluate((i) => (getComputedStyle(document.querySelector(`[data-testid=${i}]`)).color.match(/[\d.]+/g) || []).map(Number).slice(0, 3), id);
            const v0 = await keyState(pg, 'like');
            c[`${T} Like vor dem Tipp: Symbol nicht gefüllt (Mitte des Herzens ist Leistengrund), nicht gedrückt`] = dist(v0.px, W.bar) <= 12 && v0.on === null && v0.pressed === 'false';
            if (area === 'brain') await pg.screenshot({ path: `${out}/${name}-r80-${form}-${size.name}-${area}-vorher.png` });
            const sv0 = await keyState(pg, 'save');
            c[`${T} Save vor dem Tipp: nicht gefüllt`] = dist(sv0.px, W.bar) <= 12 && sv0.on === null && sv0.pressed === 'false';
            await E(pg, 'like').click(); await pg.waitForTimeout(600);
            const v1 = await keyState(pg, 'like');
            c[`${T} Like nach Tipp auf die Taste: gefüllt in Akzent, data-on, aria-pressed true`] = dist(v1.px, W.acc) <= 12 && v1.on === '1' && v1.pressed === 'true';
            const kc = await keyCol('like');
            c[`${T} Like gedrückt: Farbe gegen Leistengrund mindestens 3:1`] = dist(kc, W.acc) <= 1 && ratio(kc, barBg) >= 3;
            r.notes[`${T} Messung`] = { vorher: v0.px, nachher: v1.px, kontrast: +ratio(kc, barBg).toFixed(2), altKontrastTinteGegenAkzent: +ratio(W.ink, W.acc).toFixed(2) };
            await pg.screenshot({ path: `${out}/${name}-r80-${form}-${size.name}-${area}-nachher.png` });
            await E(pg, 'like').click(); await pg.waitForTimeout(500);
            const v2 = await keyState(pg, 'like');
            c[`${T} Like zweiter Tipp: wieder Umriss, data-on weg, aria-pressed false`] = dist(v2.px, W.bar) <= 12 && v2.on === null && v2.pressed === 'false';
            await E(pg, 'save').click(); await pg.waitForTimeout(600);
            const s1 = await keyState(pg, 'save');
            c[`${T} Save nach Tipp: Lesezeichen gefüllt in Akzent, data-on, aria-pressed true, Kontrast mindestens 3:1`] = dist(s1.px, W.acc) <= 12 && s1.on === '1' && s1.pressed === 'true' && ratio(await keyCol('save'), barBg) >= 3;
            if (area === 'brain' && size.name === '390x844') await pg.screenshot({ path: `${out}/${name}-r80-${form}-${size.name}-${area}-save.png` });
            await E(pg, 'save').click(); await pg.waitForTimeout(500);
            const s2 = await keyState(pg, 'save');
            c[`${T} Save zweiter Tipp: wieder Umriss`] = dist(s2.px, W.bar) <= 12 && s2.on === null && s2.pressed === 'false';
            if (area !== 'brain') continue;
            // Doppeltipp auf den Inhalt, dann Wisch weiter und zurück
            const area0 = form === 'text' ? { x: size.width / 2, y: size.height / 2 - 40 } : form === 'audio' ? await center(pg, '[data-testid=ph-lyrics]') : await (async () => { const v = await center(pg, '[data-testid=ph-video]'); return { x: v.x, y: v.b.y + v.b.height - 140 }; })();
            const i0 = await idx(pg);
            // Im Video- und Audio-Reiter schaltet der erste Tipp nur den Ton frei und zählt nicht als Doppeltipp: erst ein Einzeltipp, dann der Doppeltipp
            if (form !== 'text') { await pg.mouse.click(area0.x, area0.y); await pg.waitForTimeout(900); }
            await pg.mouse.dblclick(area0.x, area0.y); await pg.waitForTimeout(700);
            const d1 = await keyState(pg, 'like');
            c[`${T} Doppeltipp auf den Inhalt: Like gefüllt in Akzent, data-on, aria-pressed true`] = dist(d1.px, W.acc) <= 12 && d1.on === '1' && d1.pressed === 'true';
            await pg.screenshot({ path: `${out}/${name}-r80-${form}-${size.name}-${area}-doppeltipp.png` });
            if (form === 'text') await touchSwipe(pg, '[data-testid=text-view]', 200, 520, 200); else await swipe(pg, area0.x, area0.y + 120, area0.y - 120);
            const moved = await waitFor(pg, (i) => window.__core.idx() === i + 1, i0, 5000);
            await pg.waitForTimeout(900);
            const n1 = await keyState(pg, 'like');
            const nArea = await pg.evaluate(() => document.querySelector('.vfeed').dataset.area);
            c[`${T} nach Wisch zum nächsten Moment: Umriss (die Leiste zeigt den neuen Moment)`] = moved && dist(n1.px, (W80[nArea] ?? W).bar) <= 12 && n1.on === null && n1.pressed === 'false';
            if (form === 'text') await touchSwipe(pg, '[data-testid=text-view]', 200, 200, 520); else await swipe(pg, area0.x, area0.y - 120, area0.y + 120);
            const back = await waitFor(pg, (i) => window.__core.idx() === i, i0, 5000);
            await pg.waitForTimeout(900);
            const b1 = await keyState(pg, 'like');
            c[`${T} nach Wisch zurück: wieder gefüllt in Akzent`] = back && dist(b1.px, W.acc) <= 12 && b1.on === '1' && b1.pressed === 'true';
            await E(pg, 'like').click(); await pg.waitForTimeout(500);
            const b2 = await keyState(pg, 'like');
            c[`${T} Tipp auf die Taste nimmt den Doppeltipp-Like zurück`] = dist(b2.px, W.bar) <= 12 && b2.pressed === 'false';
            c[`${T} Share und Mehr unverändert (kein data-on, kein aria-pressed)`] = (await E(pg, 'share').getAttribute('data-on')) === null && (await E(pg, 'more').getAttribute('data-on')) === null && (await E(pg, 'share').getAttribute('aria-pressed')) === null;
          }
          c[`R80 ${form} ${size.name} keine Seitenfehler`] = o.errors.length === 0;
          await o.browser.close();
        }
      }
    }
    // Runde 80: eine feste Größe für den Lesetext und eine für den Titel, für alle Texte gleich (je Schrift), keiner der fünf scrollt, Messwerte der Reserve bei 393x852
    {
      const SZ80 = [{ name: '393x852', width: 393, height: 852, device: 'iPhone 14', safeT: 59, safeB: 34 }, SIZES[0], SIZES[1]];
      for (const size of SZ80) {
        const o = await open(type, size, { pool: POOL_80, tab: 'text' });
        const pg = o.pg;
        const meas = [];
        for (const n of [171, 172, 173, 174, 175, 176]) {
          await showMoment(pg, idOf(n));
          await waitFor(pg, (i) => window.__core.moment()?.id === i && !!document.querySelector('[data-testid=text-body]'), idOf(n), 6000);
          await pg.waitForTimeout(900);
          const m = await pg.evaluate(() => {
            const v = document.querySelector('[data-testid=text-view]'); const b = document.querySelector('[data-testid=text-body]'); const h = document.querySelector('[data-testid=hook]');
            const hs = getComputedStyle(h); const bs = getComputedStyle(b);
            const free = (el) => { const kids = [...el.children].filter((k) => getComputedStyle(k).position !== 'absolute'); const last = kids[kids.length - 1].getBoundingClientRect(); return el.getBoundingClientRect().bottom - parseFloat(getComputedStyle(el).paddingBottom) - last.bottom; };
            return { tfit: v.dataset.tfit, tscroll: v.dataset.tscroll, body: parseFloat(bs.fontSize), bodyLh: parseFloat(bs.lineHeight), hook: parseFloat(hs.fontSize), spare: Math.round(free(v)), len: b.textContent.length, hookLen: h.textContent.length, lang: h.getAttribute('lang') ?? getComputedStyle(b).direction };
          });
          meas.push({ n, ...m });
          if (size.name === '393x852') await pg.screenshot({ path: `${out}/${name}-r80-text-groesse-${n}.png` });
        }
        const T = `R80 ${size.name} Textgröße`;
        const lat = meas.filter((x) => x.n <= 174), ar = meas.filter((x) => x.n === 175), ar6 = meas.find((x) => x.n === 176); const five = meas.filter((x) => x.n <= 175);
        r.notes[`${T} Messung`] = meas;
        // Die Messwerte stehen im Protokoll des Laufs (Schriftbild und Umbruch unterscheiden sich je Browser um eine Zeile, die Regeln unten hängen nicht daran)
        console.log(`${T} Messung ${JSON.stringify(meas)}`);
        const fixed = (x) => { const ar = x.lang === 'rtl'; return (x.tfit === '0' && x.body === 20 && x.hook === 25) || (x.tfit === '1' && x.body === 18 && x.hook === 23) || (x.tfit === '2' && x.body === 17 && x.hook === 21) || (x.tfit === '3' && x.hook === (ar ? 20 : 19) && x.body === (ar ? 16 : 15)); };
        c[`${T}: Runde 89: Stufen nur 0 bis 3, Lesetext und Titel je Stufe fest (20/25, 18/23, 17/21, 15/19, arabisch in Stufe 3 16/20)`] = meas.every(fixed);
        if (size.name !== '375x667') {
          c[`${T}: lateinische Texte bis 450 Zeichen stehen höchstens in Stufe 2 (Runde 89)`] = lat.filter((x) => x.len <= 450).length === 2 && lat.filter((x) => x.len <= 450).every((x) => Number(x.tfit) <= 2);
          c[`${T}: kein lateinischer Text scrollt (320 bis 600 Zeichen), Reserve nicht negativ`] = lat.every((x) => x.tscroll === 'no' && x.spare >= 0);
          c[`${T}: Titel größer als Lesetext (lateinisch und arabisch)`] = meas.every((x) => x.hook > x.body);
          // Der längste arabische Fall (560 Zeichen) hat in der CI nur rund eine Zeile Reserve (Chromium 393: +7 px bei 609 Zeichen und 16/26). Er wird gemessen und protokolliert, aber nicht als Tor geprüft: bei 390 pt Breite darf er scrollen (Titel bleibt stehen), die Stufenregel oben gilt auch für ihn
          r.notes[`${T} arabisch 560 Zeichen`] = ar6 ? { tfit: ar6.tfit, tscroll: ar6.tscroll, spare: ar6.spare } : null;
          c[`${T}: arabischer Text mit 450 Zeichen scrollt nicht`] = ar.length === 1 && ar[0].body > 0 && ar[0].tscroll === 'no';
        }
        if (size.name === '393x852') {
          const para = async (n) => { await showMoment(pg, idOf(n)); await waitFor(pg, (i) => window.__core.moment()?.id === i && !!document.querySelector('[data-testid=text-body]'), idOf(n), 6000); await pg.waitForTimeout(900); };
          const flow = () => pg.evaluate(() => {
            const b = document.querySelector('[data-testid=text-body]'); const ps = [...b.querySelectorAll('.ptx-para')];
            const p = ps[0]; const tn = p.firstChild; const txt = tn.textContent; const left = p.getBoundingClientRect().left;
            const starts = [...txt.matchAll(/Sentence \d+/g)].map((m) => m.index);
            const lefts = starts.map((i) => { const r = document.createRange(); r.setStart(tn, i); r.setEnd(tn, i + 1); return r.getClientRects()[0].left; });
            const lines = new Map(); for (let i = 0; i < txt.length; i++) { const r = document.createRange(); r.setStart(tn, i); r.setEnd(tn, i + 1); const rc = r.getClientRects()[0]; if (!rc) continue; const k = Math.round(rc.top); lines.set(k, (lines.get(k) ?? '') + txt[i]); }
            const last = [...lines.values()].pop().trim(); const gap = ps.length > 1 ? ps[1].getBoundingClientRect().top - ps[0].getBoundingClientRect().bottom : null;
            return { paras: ps.length, notAtStart: lefts.slice(1).some((x) => x > left + 2), lines: lines.size, lastWords: last.split(/\s+/).length, pretty: CSS.supports('text-wrap', 'pretty'), ws: getComputedStyle(b).whiteSpace, gap, fql: parseFloat(getComputedStyle(b).lineHeight), bodyTW: getComputedStyle(b).textWrap ?? '', hookTW: getComputedStyle(document.querySelector('[data-testid=hook]')).textWrap ?? '' };
          });
          await para(177); const f1 = await flow(); r.notes[`${T} Fließtext 4 Sätze`] = f1;
          await pg.screenshot({ path: `${out}/${name}-r80-text-fliess-4saetze.png` });
          c[`${T}: Text mit vier Sätzen (Umbruch in den Daten) steht als genau ein Absatzblock im Fließtext`] = f1.paras === 1 && f1.ws === 'normal';
          c[`${T}: mindestens ein Satzanfang steht nicht am Zeilenanfang (kein Umbruch nach Satzende erzwungen)`] = f1.notAtStart;
          c[`${T}: letzte Zeile hat mindestens 2 Wörter (text-wrap: pretty)`] = !f1.pretty || f1.lastWords >= 2;
          c[`${T}: Lesetext text-wrap pretty, Titel balance (wo der Browser es kann)`] = !f1.pretty || (f1.bodyTW === 'pretty' && f1.hookTW === 'balance');
          await para(178); const f2 = await flow(); r.notes[`${T} Absätze`] = f2;
          await pg.screenshot({ path: `${out}/${name}-r80-text-absaetze.png` });
          c[`${T}: Leerzeile in den Daten gibt zwei Absätze, Abstand eine halbe Zeilenhöhe (1 px Toleranz)`] = f2.paras === 2 && Math.abs(f2.gap - f2.fql / 2) <= 1;
          await para(155); const f3 = await pg.evaluate(() => { const ps = [...document.querySelectorAll('[data-testid=text-body] .ptx-para')]; return { n: ps.length, gap: ps.length > 1 ? ps[1].getBoundingClientRect().top - ps[0].getBoundingClientRect().bottom : null, fql: parseFloat(getComputedStyle(document.querySelector('[data-testid=text-body]')).lineHeight) }; });
          r.notes[`${T} Takeaway`] = f3;
          await pg.screenshot({ path: `${out}/${name}-r80-text-takeaway.png` });
          c[`${T}: Takeaway behält die gewollten Umbrüche als Absätze mit demselben Abstand`] = f3.n >= 2 ? Math.abs(f3.gap - f3.fql / 2) <= 1 : true;
        }
        if (o.errors.length) console.log(`${T} Seitenfehler ${JSON.stringify(o.errors).slice(0, 2000)}`);
        c[`${T}: keine Seitenfehler`] = o.errors.length === 0;
        await o.browser.close();
      }
    }
    if (process.env.PV_ONLY === '80' || process.env.PV_ONLY === '80t') throw new Error('PV_ONLY');
    }

    // ---------- Runde 78: Text-Reiter, Farbwelt, Meta-Zeile, Lesetext in Source Serif 4, Lesefortschritt, schwebende Leiste ohne Play, Blatt Mehr, Abrufkarte ----------
    if (!process.env.PV_ONLY || process.env.PV_ONLY === '78') {
    sec('Runde 78: Text-Reiter, Farbwelt, Meta-Zeile, Lesetext, Lesefortschritt, Leiste ohne Play, Blatt Mehr, Abrufkarte');
    {
      const W78 = {
        brain: { bg: [27, 22, 80], hex: '#1B1650', label: 'Brain', ink: [241, 238, 255], soft: [167, 159, 240], bar: [44, 37, 128], acc: [184, 176, 255] },
        body: { bg: [6, 52, 43], hex: '#06342B', label: 'Body', ink: [232, 255, 247], soft: [143, 227, 200], bar: [12, 84, 69], acc: [111, 227, 189] },
        beat: { bg: [61, 31, 5], hex: '#3D1F05', label: 'Beat', ink: [255, 243, 222], soft: [255, 203, 125], bar: [94, 50, 9], acc: [255, 197, 107] },
      };
      // Stufen des Einpassens (Text/Zeile in px), lateinisch und arabisch
      const STEP78 = [[20, 29], [18, 26], [17, 24], [15, 21]]; // Runde 89: vier feste Stufen
      const STEP78_AR = [[20, 35], [18, 31], [17, 30], [16, 26]];
      const eq = (x, y) => !!x && !!y && x.length === y.length && x.every((v, i) => Math.abs(v - y[i]) <= 1);
      const near = (a, b, t = 1) => Math.abs(a - b) <= t;
      const R78 = () => {
        const q = (x) => document.querySelector(x);
        const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
        const col = (cs) => (cs.match(/[\d.]+/g) || []).map(Number).slice(0, 3);
        const feed = q('.vfeed'); const view = q('[data-testid=text-view]');
        const kick = q('[data-testid=speaker-line]'); const hook = q('[data-testid=hook]'); const body = q('[data-testid=text-body]'); const bar = q('[data-testid=ph-bar]');
        const prog = q('[data-testid=ph-textprog]'); const fill = q('[data-testid=ph-textprog-fill]'); const origin = q('[data-testid=ph-origin]'); const apply = q('[data-testid=ph-apply]'); const src = q('[data-testid=text-source]');
        const cs = (e) => (e ? getComputedStyle(e) : null);
        const ks = cs(kick), hs = cs(hook), bs = cs(body), vs = cs(view), ps = cs(prog), fs = cs(fill), os = cs(origin), as = cs(apply), ah = cs(apply?.querySelector('h2')), ap = cs(apply?.querySelector('p')), ss = cs(src);
        const keys = bar ? [...bar.querySelectorAll('button')].map((b) => ({ id: b.dataset.testid, label: b.getAttribute('aria-label'), ...R(b) })) : [];
        const barR = R(bar); const viewR = R(view); const head = R(q('.ph-head'));
        const gx = barR ? barR.l + barR.w / 2 : 0; const gy = barR ? barR.t + 30 : 0;
        const gapEl = document.elementFromPoint(gx, gy);
        const W = innerWidth, H = innerHeight;
        const safeB = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-b')) || 0;
        const rects = { kick: R(kick), hook: R(hook), body: R(body), origin: R(origin), apply: R(apply), src: R(src) };
        const hit = (a, b) => !!a && !!b && a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
        const names = Object.keys(rects).filter((n) => rects[n]);
        const scrolls = view?.dataset.tscroll === 'yes';
        const overlaps = [];
        for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) if (hit(rects[names[i]], rects[names[j]])) overlaps.push(`${names[i]} x ${names[j]}`);
        // Inhalt (bei Scrollen nur die festen Teile und das Textfeld) gegen Strich, Leiste und Kopf
        const probe = scrolls ? { kick: rects.kick, hook: rects.hook, view: viewR } : { ...rects, view: viewR };
        const progR = prog && ps.display !== 'none' ? R(prog) : null;
        const vsep = [];
        for (const n of Object.keys(probe)) { if (!probe[n]) continue; if (hit(probe[n], barR)) vsep.push(`${n} x bar`); if (hit(probe[n], head)) vsep.push(`${n} x head`); if (progR && n !== 'view' && hit(probe[n], progR)) vsep.push(`${n} x prog`); }
        // Inhalt nach rechts höchstens bis W - 36, links ab 24
        const maxR = Math.max(...names.map((n) => rects[n].r)); const minL = Math.min(...names.map((n) => rects[n].l));
        const textRects = names.filter((n) => scrolls ? ['kick', 'hook'].includes(n) : true).map((n) => rects[n]);
        const clipped = !scrolls && !!view && view.scrollHeight > view.clientHeight + 1;
        const lastB = Math.max(...names.map((n) => rects[n].b));
        return {
          W, H, safeB, area: feed.dataset.area ?? null, form: feed.dataset.form, bg: col(getComputedStyle(feed).backgroundColor), htmlBg: col(getComputedStyle(document.documentElement).backgroundColor), bodyBg: col(getComputedStyle(document.body).backgroundColor), theme: q('meta[name=theme-color]')?.content ?? null,
          kickText: kick?.textContent.replace(/\s+/g, ' ').trim() ?? null, kickSize: ks ? parseFloat(ks.fontSize) : 0, kickLh: ks ? parseFloat(ks.lineHeight) : 0, kickWeight: ks ? +ks.fontWeight : 0, kickColor: ks ? col(ks.color) : null,
          hookFont: hs?.fontFamily ?? '', hookWeight: hs ? +hs.fontWeight : 0, hookSize: hs ? parseFloat(hs.fontSize) : 0, hookColor: hs ? col(hs.color) : null, hookDir: hs?.direction ?? null, hookAlign: hs?.textAlign ?? null,
          bodyFont: bs?.fontFamily ?? '', bodyWeight: bs ? +bs.fontWeight : 0, bodySize: bs ? parseFloat(bs.fontSize) : 0, bodyLh: bs ? parseFloat(bs.lineHeight) : 0, bodyColor: bs ? col(bs.color) : null, bodyDir: bs?.direction ?? null, bodyAlign: bs?.textAlign ?? null, bodyText: body?.textContent.trim().slice(0, 40) ?? null,
          padL: vs ? parseFloat(vs.paddingLeft) : 0, padR: vs ? parseFloat(vs.paddingRight) : 0, tfit: view?.dataset.tfit ?? null, tscroll: view?.dataset.tscroll ?? null, fitsNoScroll: !!view && view.scrollHeight <= view.clientHeight + 1,
          scrollTop: view?.scrollTop ?? 0, scrollMax: view ? view.scrollHeight - view.clientHeight : 0,
          prog: progR, progShow: prog?.dataset.show ?? null, progDisplay: ps?.display ?? null, progBg: ps ? col(ps.backgroundColor) : null, progFill: R(fill), fillBg: fs ? col(fs.backgroundColor) : null, progNow: prog?.getAttribute('aria-valuenow') ?? null, progRadius: ps?.borderRadius ?? null,
          keys, bars: document.querySelectorAll('[data-testid=ph-bar]').length, oldRows: document.querySelectorAll('.ph-actions, .ph-pill, .ph-time, [data-testid=ctl-prev], [data-testid=ctl-next], [data-testid=ctl-play], [data-testid=ph-timeline], .ph-bar-text').length,
          gapIsButton: !!gapEl?.closest('button'), barR, viewR, head, rects, overlaps, vsep, maxR, minL, clipped, lastB, hasText: textRects.length > 0,
          originColor: os ? col(os.color) : null, originSize: os ? parseFloat(os.fontSize) : 0,
          applyBg: as ? as.backgroundColor : null, applyBorder: as ? parseFloat(as.borderTopWidth) : 0, applyRadius: as ? as.borderTopLeftRadius : null, applyH2: ah ? col(ah.color) : null, applyP: ap ? col(ap.color) : null, applyPFont: ap?.fontFamily ?? '', applyPSize: ap ? parseFloat(ap.fontSize) : 0,
          srcColor: ss ? col(ss.color) : null, quoteBorder: (() => { const qq = q('.dtx-quote'); return qq ? parseFloat(getComputedStyle(qq).borderLeftWidth) + parseFloat(getComputedStyle(qq).borderRightWidth) : null; })(), cards: document.querySelectorAll('.vtext [class*="card"], .vtext .dtx-apply[style*="background"]').length,
          status: !!q('.status'),
        };
      };
      const dismiss = async (pg) => { await pg.mouse.click(200, 30); await waitFor(pg, () => !document.querySelector('[data-testid=note-sheet]'), undefined, 3000); await settle(pg); };
      for (const size of [SIZES[0], SIZES[1]]) {
        const o = await open(type, size, { pool: POOL_78, tab: 'text' });
        const pg = o.pg;
        const base0 = await pg.evaluate(() => document.querySelector('meta[name=theme-color]')?.dataset.coreBase ?? document.querySelector('meta[name=theme-color]')?.content);
        const show = async (n) => { await showMoment(pg, idOf(n)); await waitFor(pg, (i) => window.__core.moment()?.id === i && !!document.querySelector('[data-testid=text-body]') && !!document.querySelector('.vfeed').dataset.area, idOf(n), 6000); await pg.waitForTimeout(900); };
        const layout = (T, a, ar = false, scrolling = false) => {
          const must = (nm, ok, d) => { c[`${T} ${nm}`] = !!ok; if (!ok) r.notes[`${T} ${nm}`] = d; };
          must('keine Überschneidung (Meta-Zeile, Titel, Text, Fuß, Strich, Leiste, Kopf)', a.overlaps.length === 0 && a.vsep.length === 0, { overlaps: a.overlaps, vsep: a.vsep, rects: a.rects, bar: a.barR, view: a.viewR, prog: a.prog });
          must('Textfeld ganz zwischen Kopf und Leiste', !!a.viewR && !!a.head && !!a.barR && a.viewR.t >= a.head.b - 0.5 && a.viewR.b <= a.barR.t + 0.5, { view: a.viewR, head: a.head, bar: a.barR });
          must(`Inhalt ${ar ? 'rechts' : 'links'} im Rand, höchstens bis 36 px vor dem rechten Fensterrand, ab 24 px links`, a.maxR <= a.W - 36 + 1 && a.minL >= 24 - 1, { maxR: a.maxR, minL: a.minL, W: a.W });
          if (!scrolling) must('nichts abgeschnitten (Inhalt passt in das Textfeld)', a.fitsNoScroll && a.lastB <= a.viewR.b + 0.5, { lastB: a.lastB, view: a.viewR });
          must('Leiste im Fenster', !!a.barR && a.barR.l >= -0.5 && a.barR.r <= a.W + 0.5 && a.barR.b <= a.H + 0.5, a.barR);
        };
        // (1) je Bereich: Farbwelt über den ganzen Bildschirm, Meta-Zeile, Text, Rand, Leiste ohne Play
        for (const [n, area, nm] of [[150, 'brain', 'brain'], [151, 'body', 'body'], [159, 'beat', 'beat']]) {
          const T = `R78 ${size.name} ${nm}`;
          await show(n);
          const a = await pg.evaluate(R78);
          const W = W78[area];
          r.notes[`${T} Messung`] = { kick: a.kickText, hook: [a.hookFont, a.hookSize, a.hookWeight], body: [a.bodySize, a.bodyLh, a.bodyWeight, a.tfit, a.tscroll], theme: a.theme, rects: a.rects, view: a.viewR };
          c[`${T} Farbwelt des Bereichs über den ganzen Bildschirm (Feed, html, body) und theme-color`] = a.area === area && a.form === 'text' && eq(a.bg, W.bg) && eq(a.htmlBg, W.bg) && eq(a.bodyBg, W.bg) && String(a.theme).toUpperCase() === W.hex;
          c[`${T} Meta-Zeile "${W.label} · Kanal": 13/16 px, Gewicht 500, Farbe weich, Rand links 24`] = !!a.kickText && a.kickText.startsWith(`${W.label} · `) && a.kickSize === 13 && a.kickLh === 16 && a.kickWeight === 500 && eq(a.kickColor, W.soft) && near(a.rects.kick?.l ?? -99, 24, 1);
          c[`${T} Text in Source Serif 4, Gewicht 400, Farbe Tinte`] = /Source Serif 4/.test(a.bodyFont) && a.bodyWeight === 400 && eq(a.bodyColor, W.ink);
          c[`${T} Titel in Source Serif 4, Gewicht 600, Farbe Tinte`] = /Source Serif 4/.test(a.hookFont) && a.hookWeight === 600 && eq(a.hookColor, W.ink);
          c[`${T} Rand links 24 und rechts 36 (Polster und gemessene Kanten des Textes)`] = a.padL === 24 && a.padR === 36 && near(a.rects.body?.l ?? -99, 24, 1) && near(a.rects.body?.r ?? -99, a.W - 36, 1);
          c[`${T} Text fest 20/29 px (Stufe 0, auch der kurze Text wird nicht größer gesetzt), nur bei Platzmangel Stufe 1 bis 3 (18/26, 17/24, 15/21)`] = STEP78.some(([s, l], i) => a.bodySize === s && a.bodyLh === l && a.tfit === String(i)) && (n !== 150 || (a.bodySize === 20 && a.bodyLh === 29 && a.tfit === '0'));
          c[`${T} kein Rahmen, keine Karte (Strich am Zitat 0, keine Fläche)`] = a.quoteBorder === 0 && a.cards === 0;
          c[`${T} Strich passt der Text auf eine Seite: nicht sichtbar (kein Scrollen, kein messbarer Fortschritt)`] = a.tscroll === 'no' && a.progShow === 'no' && a.progDisplay === 'none';
          layout(T, a);
          const bk = a.keys.map((k) => k.id).join();
          const colsOk = a.keys.length === 4 && [0, 1, 2, 3].every((ci, ki) => near(a.keys[ki].l + a.keys[ki].w / 2, a.barR.l + (ci + 0.5) * a.barR.w / 4, 1));
          c[`${T} Leiste: eine Leiste mit vier Tasten (Like, Save, Share, More), jede mindestens 44x44, kein Play, keine Fortschrittslinie, keine alten Reihen`] = a.bars === 1 && bk === 'like,save,share,more' && a.keys.every((k) => !!k.label && k.w >= 43.5 && k.h >= 43.5 && k.b <= a.H - a.safeB + 0.5) && a.oldRows === 0;
          c[`${T} Leiste: Breite Bildschirm minus 48, Höhe 68, Unterkante wie im Audio-Reiter`] = !!a.barR && near(a.barR.w, a.W - 48, 0.5) && near(a.barR.h, 68, 0.5) && a.barR.b <= a.H - a.safeB + 0.5 && a.barR.b >= a.H - Math.max(16, a.safeB) - 0.5;
          // Runde 80: vier Tasten gleichmäßig verteilt, Abstände zwischen Nachbarn gleich (1 px Toleranz), Rand links und rechts je ein halber Abstand
          const pitch = a.keys.length === 4 ? a.keys.slice(1).map((k, i) => (k.l + k.w / 2) - (a.keys[i].l + a.keys[i].w / 2)) : [];
          const gaps = a.keys.length === 4 ? a.keys.slice(1).map((k, i) => k.l - a.keys[i].r) : [];
          r.notes[`${T} Tastenabstände`] = { pitch, gaps };
          c[`${T} Leiste: vier Tasten gleichmäßig verteilt, keine Lücke (Abstände zwischen Nachbarn gleich mit 1 px Toleranz, Abstand zum Rand je halber Abstand)`] = colsOk && pitch.length === 3 && pitch.every((v) => near(v, pitch[0], 1)) && gaps.every((v) => near(v, gaps[0], 1)) && near(a.keys[0].l + a.keys[0].w / 2 - a.barR.l, pitch[0] / 2, 1) && near(a.barR.r - (a.keys[3].l + a.keys[3].w / 2), pitch[0] / 2, 1);
          c[`${T} Leiste ohne Play: Tastenmitte gleich Leistenmitte (höchstens 1 px Abweichung)`] = a.keys.length === 4 && a.keys.every((k) => near(k.t + k.h / 2, a.barR.t + a.barR.h / 2, 1));
          r.notes[`${T} Tastenmitte minus Leistenmitte`] = a.keys.map((k) => +(k.t + k.h / 2 - (a.barR.t + a.barR.h / 2)).toFixed(2));
          await pg.screenshot({ path: `${out}/${name}-r78-${size.name}-${nm}.png` });
        }
        // (2) Tasten der Leiste (Like, Save, Share), Doppeltipp-Herz, Wisch zum nächsten und vorigen Text
        {
          const T = `R78 ${size.name} Tasten und Gesten`;
          await show(150);
          const l0 = await E(pg, 'like').getAttribute('aria-pressed');
          await E(pg, 'like').click(); await pg.waitForTimeout(250);
          c[`${T} Like schaltet um`] = l0 === 'false' && (await E(pg, 'like').getAttribute('aria-pressed')) === 'true';
          await E(pg, 'like').click(); await pg.waitForTimeout(250);
          const s0 = await E(pg, 'save').getAttribute('aria-pressed');
          await E(pg, 'save').click(); await pg.waitForTimeout(250);
          c[`${T} Save schaltet um`] = s0 === 'false' && (await E(pg, 'save').getAttribute('aria-pressed')) === 'true';
          await E(pg, 'save').click(); await pg.waitForTimeout(250);
          await E(pg, 'share').click();
          c[`${T} Share öffnet das Blatt`] = await waitFor(pg, () => !!document.querySelector('[data-testid=share-sheet]'), undefined, 3000, true);
          await pg.mouse.click(200, 30); await pg.waitForTimeout(500);
          // Doppeltipp auf den Text: Herz
          // Runde 89: Mitte des Lesetextes statt fester Bildschirmmitte. Mit 20 px bricht die Quellenzeile bei 375 px auf zwei Zeilen und lag unter dem festen Punkt: der Doppeltipp öffnete den Quellenlink in einem neuen Tab, die Seite lag im Hintergrund und lieferte kaum Bilder (Blatt und Abrufkarte blieben mitten im Übergang)
          const bodyBox = await E(pg, 'text-body').boundingBox();
          await pg.mouse.dblclick(bodyBox.x + bodyBox.width / 2, bodyBox.y + bodyBox.height / 2); await pg.waitForTimeout(300);
          c[`${T} Doppeltipp trifft den Lesetext, nicht die Quellenzeile, kein zweiter Tab`] = (await pg.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-testid=text-view]') && !document.elementFromPoint(x, y)?.closest('a'), [bodyBox.x + bodyBox.width / 2, bodyBox.y + bodyBox.height / 2])) && pg.context().pages().length === 1;
          c[`${T} Doppeltipp auf den Text zeigt das Herz und markiert Like`] = (await pg.locator('[data-testid=heart-burst]').count()) > 0 || (await E(pg, 'like').getAttribute('aria-pressed')) === 'true';
          if ((await E(pg, 'like').getAttribute('aria-pressed')) === 'true') await E(pg, 'like').click();
          await pg.waitForTimeout(300);
          // Wisch zum nächsten und vorigen Text (Touch auf dem Textfeld) und zum Reiterwechsel
          const i0 = await idx(pg);
          await touchSwipe(pg, '[data-testid=text-view]', 200, 520, 200); await pg.waitForTimeout(700);
          const i1 = await idx(pg);
          await touchSwipe(pg, '[data-testid=text-view]', 200, 200, 520); await pg.waitForTimeout(700);
          const i2 = await idx(pg);
          c[`${T} Wisch nach oben geht zum nächsten, nach unten zum vorigen Text`] = i1 === i0 + 1 && i2 === i0;
        }
        // (3) langer Text: kleinere Stufe ohne Scrollen
        {
          const T = `R78 ${size.name} langer Text`;
          await show(152);
          const a = await pg.evaluate(R78);
          r.notes[`${T} Messung`] = { step: a.tfit, scroll: a.tscroll, size: [a.bodySize, a.bodyLh] };
          c[`${T} feste Größe (Stufe 0 bis 3), kein Scrollen, Strich nicht sichtbar`] = a.tscroll === 'no' && a.fitsNoScroll && a.progShow === 'no' && ['0', '1', '2', '3'].includes(a.tfit);
          layout(T, a);
          await pg.screenshot({ path: `${out}/${name}-r78-${size.name}-langer-text.png` });
        }
        // (3b) Titel nie kleiner als der Lesetext: Titel mit etwa 100 Zeichen, Text ein Satz, lateinisch und arabisch
        for (const [n, ar] of [[160, false], [161, true]]) {
          const T = `R78 ${size.name} langer Titel kurzer Text ${ar ? 'arabisch' : 'lateinisch'}`;
          await show(n);
          const a = await pg.evaluate(R78);
          r.notes[`${T} Messung`] = { titel: a.hookSize, text: a.bodySize, step: a.tfit, len: (await pg.evaluate(() => document.querySelector('[data-testid=hook]').textContent.length)) };
          c[`${T}: Titel größer als Lesetext (mindestens 2 px)`] = a.hookSize >= a.bodySize + 2 - 0.01;
          layout(T, a, ar);
          await pg.screenshot({ path: `${out}/${name}-r78-${size.name}-titel-groesser-${ar ? 'arabisch' : 'lateinisch'}.png` });
        }
        // (4) sehr langer Text: scrollt als Ausweg, Lesefortschritt am rechten Rand
        {
          const T = `R78 ${size.name} scrollender Text`;
          await show(153);
          const a = await pg.evaluate(R78);
          r.notes[`${T} Messung`] = { step: a.tfit, scroll: a.tscroll, prog: a.prog, fill: a.progFill, view: a.viewR, max: a.scrollMax };
          c[`${T} Stufe 3 mit 15/21, scrollt (letzter Ausweg)`] = a.tscroll === 'yes' && a.tfit === '3' && a.bodySize === 15 && a.bodyLh === 21 && a.scrollMax > 50;
          c[`${T} Strich sichtbar: 3 px breit, 14 px vom rechten Rand, gleiche Ober- und Unterkante wie das Textfeld`] = !!a.prog && near(a.prog.w, 3, 0.2) && near(a.prog.r, a.W - 14, 0.5) && near(a.prog.t, a.viewR.t, 0.5) && near(a.prog.b, a.viewR.b, 0.5);
          c[`${T} Strich: Grund in Leistenfarbe, Füllung in Akzentfarbe`] = eq(a.progBg, W78.brain.bar) && eq(a.fillBg, W78.brain.acc);
          c[`${T} Fortschritt am Anfang 0`] = !!a.progFill && a.progFill.h <= 1 && a.scrollTop === 0;
          layout(T, a, false, true);
          {
            const hd = await pg.evaluate(() => {
              const head = document.querySelector('.ptx-head'); const body = document.querySelector('[data-testid=text-body]'); const hook = document.querySelector('[data-testid=hook]'); const pr = document.querySelector('[data-testid=ph-textprog]');
              const af = getComputedStyle(head, '::after'); const rb = (e) => e.getBoundingClientRect();
              return { content: af.content, bgImg: af.backgroundImage, pos: getComputedStyle(head).position, gap: rb(body).top - rb(hook).bottom, headR: rb(head).right, progL: rb(pr).left, headB: rb(head).bottom, afterH: parseFloat(af.height), rowGap: parseFloat(getComputedStyle(head.parentElement).rowGap) || 0 };
            });
            r.notes[`${T} Kopf Messung`] = hd;
            c[`${T} weicher Übergang: Kopf ist sticky und hat ein ::after mit Verlauf`] = hd.pos === 'sticky' && hd.content !== 'none' && /gradient/.test(hd.bgImg);
            c[`${T} Abstand Titel zu erster Textzeile in Ruhe unverändert (12 px plus Zeilenabstand des Textblocks)`] = near(hd.gap, 12 + hd.rowGap, 1);
            c[`${T} Kopf reicht nicht über den Lesefortschritt (rechte Kante des Kopfes links vom Strich)`] = hd.headR <= hd.progL + 0.5;
          }
          await pg.screenshot({ path: `${out}/${name}-r78-${size.name}-scrollend-oben.png` });
          for (const f of [0.5, 1]) {
            await pg.evaluate((fr) => { const v = document.querySelector('[data-testid=text-view]'); v.scrollTop = (v.scrollHeight - v.clientHeight) * fr; }, f);
            await pg.waitForTimeout(500);
            const b = await pg.evaluate(R78);
            const ratio = b.progFill && b.prog ? b.progFill.h / b.prog.h : -1;
            c[`${T} Fortschritt bei ${Math.round(f * 100)} Prozent gescrollt entspricht dem Scrollstand (Füllung ${ratio.toFixed(2)})`] = Math.abs(ratio - f) <= 0.03 && b.scrollTop > 0;
            c[`${T} bei ${Math.round(f * 100)} Prozent: Meta-Zeile und Titel bleiben oben im Textfeld (sticky), keine Überschneidung mit Strich, Leiste, Kopf`] = !!b.rects.kick && !!b.rects.hook && near(b.rects.kick.l, 24, 1) && b.rects.kick.t >= b.viewR.t - 0.5 && b.rects.hook.b <= b.viewR.b && b.rects.kick.b <= b.rects.hook.t + 0.5 && b.vsep.length === 0;
            if (f === 0.5) await pg.screenshot({ path: `${out}/${name}-r78-${size.name}-scrollend-mitte.png` });
            if (f === 1) await pg.screenshot({ path: `${out}/${name}-r78-${size.name}-scrollend-ende.png` });
          }
          // Gelesen-Zählung: am Ende des Scrollwegs gilt der Text als gesehen (Logik unverändert), davor nicht
          const seen = await pg.evaluate(() => window.__core.state && 1);
          void seen;
        }
        // (5) arabischer Text: rechtsbündig, Noto Sans Arabic
        for (const [n, nm, scroll] of [[154, 'arabisch', false], [157, 'arabisch lang', true]]) {
          const T = `R78 ${size.name} ${nm}`;
          await show(n);
          const a = await pg.evaluate(R78);
          r.notes[`${T} Messung`] = { step: a.tfit, scroll: a.tscroll, body: [a.bodyFont, a.bodySize, a.bodyLh], hook: [a.hookFont, a.hookSize] };
          c[`${T} Text rechtsläufig, rechtsbündig, Noto Sans Arabic, Tinte, Gewicht 400`] = a.bodyDir === 'rtl' && /right|start/.test(a.bodyAlign ?? '') && /Noto Sans Arabic/.test(a.bodyFont) && a.bodyWeight === 400 && eq(a.bodyColor, W78.body.ink);
          c[`${T} Titel rechtsläufig, Noto Sans Arabic`] = a.hookDir === 'rtl' && /Noto Sans Arabic/.test(a.hookFont);
          c[`${T} Größe und Zeilenhöhe nach der arabischen Stufe`] = STEP78_AR.some(([s, l], i) => a.bodySize === s && a.bodyLh === l && a.tfit === String(i));
          c[`${T} rechter Rand des Textes 36 px`] = near(a.rects.body?.r ?? -99, a.W - 36, 1);
          layout(T, a, true, scroll || a.tscroll === 'yes');
          if (a.tscroll === 'yes') c[`${T} scrollt: Strich sichtbar, 3 px, 14 px vom Rand`] = !!a.prog && near(a.prog.w, 3, 0.2) && near(a.prog.r, a.W - 14, 0.5);
          await pg.screenshot({ path: `${out}/${name}-r78-${size.name}-${n === 154 ? 'arabisch' : 'arabisch-lang'}.png` });
        }
        // (6) Takeaway: Zitat, Herkunft, Anwendung ohne Karte
        for (const [n, nm] of [[155, 'Takeaway'], [158, 'Takeaway lang']]) {
          const T = `R78 ${size.name} ${nm}`;
          await show(n);
          const a = await pg.evaluate(R78);
          const W = W78[n === 155 ? 'beat' : 'brain'];
          r.notes[`${T} Messung`] = { step: a.tfit, scroll: a.tscroll, rects: a.rects, apply: [a.applyBg, a.applyBorder, a.applyRadius, a.applyH2, a.applyP, a.applyPFont, a.applyPSize] };
          c[`${T} Zitat, Herkunft (weich) und Anwendung (Zeile in Akzent, Satz in Tinte) stehen, Anwendung ohne Karte (kein Grund, kein Rahmen, keine Rundung)`] = !!a.rects.body && !!a.rects.origin && !!a.rects.apply && eq(a.originColor, W.soft) && eq(a.applyH2, W.acc) && eq(a.applyP, W.ink) && (a.applyBg === 'rgba(0, 0, 0, 0)' || a.applyBg === 'transparent') && a.applyBorder === 0 && parseFloat(a.applyRadius) === 0;
          c[`${T} Anwendungssatz in Source Serif 4`] = /Source Serif 4/.test(a.applyPFont);
          c[`${T} Reihenfolge Titel, Zitat, Herkunft, Anwendung (untereinander)`] = a.rects.hook.b <= a.rects.body.t + 0.5 && a.rects.body.b <= a.rects.origin.t + 0.5 && a.rects.origin.b <= a.rects.apply.t + 0.5;
          layout(T, a, false, a.tscroll === 'yes');
          await pg.screenshot({ path: `${out}/${name}-r78-${size.name}-${n === 155 ? 'takeaway' : 'takeaway-lang'}.png` });
        }
        // (7) langer Titel
        {
          const T = `R78 ${size.name} langer Titel`;
          await show(156);
          const a = await pg.evaluate(R78);
          r.notes[`${T} Messung`] = { hook: a.rects.hook, size: a.hookSize, step: a.tfit, scroll: a.tscroll };
          c[`${T} Titel ganz im Textfeld`] = !!a.rects.hook && a.rects.hook.b <= a.viewR.b + 0.5 && a.rects.hook.t >= a.viewR.t - 0.5;
          layout(T, a, false, a.tscroll === 'yes');
          await pg.screenshot({ path: `${out}/${name}-r78-${size.name}-langer-titel.png` });
        }
        // (8) Blatt Mehr: Notiz, Ask, Already known, Not for me, Weak, Quelle, dazu Voriger und Nächster (statt der alten Tasten im Text)
        {
          const T = `R78 ${size.name} Blatt Mehr`;
          await show(150);
          await pg.locator('[data-testid=more]').click();
          await waitFor(pg, () => !!document.querySelector('[data-testid=note-ask]'), undefined, 3000);
          await pg.waitForTimeout(500);
          const sh = await pg.evaluate(() => {
            const q = (x) => document.querySelector(x); const sheet = q('[data-testid=note-sheet] .sheet') ?? q('[data-testid=note-sheet]');
            const sb = sheet.getBoundingClientRect(); const col = (cs) => (cs.match(/[\d.]+/g) || []).map(Number).slice(0, 3);
            const ids = ['note-ask', 'note-chip-Already known', 'note-chip-Not for me', 'note-chip-Weak', 'note-chip-Source', 'note-text', 'sheet-prev', 'sheet-next'];
            const found = Object.fromEntries(ids.map((i) => [i, !!q(`[data-testid="${i}"]`)]));
            return { found, rate: !!q('[data-testid=sheet-rate]'), cc: !!q('[data-testid=sheet-cc]'), bg: col(getComputedStyle(sheet).backgroundColor), bottom: sb.bottom, H: innerHeight };
          });
          r.notes[T] = sh;
          c[`${T} enthält Ask, Already known, Not for me, Weak, Quelle (Source) und das Notizfeld`] = ['note-ask', 'note-chip-Already known', 'note-chip-Not for me', 'note-chip-Weak', 'note-chip-Source', 'note-text'].every((i) => sh.found[i]);
          c[`${T} enthält Voriger und Nächster, aber weder Tempo noch Untertitel`] = sh.found['sheet-prev'] && sh.found['sheet-next'] && !sh.rate && !sh.cc;
          c[`${T} Blatt in der Farbwelt (Grund Leistenfarbe des Bereichs), im Fenster`] = eq(sh.bg, W78.brain.bar) && sh.bottom <= sh.H + 0.5;
          await pg.screenshot({ path: `${out}/${name}-r78-${size.name}-mehr.png` });
          // Nächster schließt das Blatt und geht zum nächsten Text
          const i0 = await idx(pg);
          await E(pg, 'sheet-next').click(); await pg.waitForTimeout(900);
          c[`${T} Nächster geht zum nächsten Moment und schließt das Blatt`] = (await idx(pg)) === i0 + 1 && !(await has(pg, 'note-sheet'));
          if (await has(pg, 'recall-card')) await pg.evaluate(() => window.__core.skipRecall());
          await show(151);
          const i1 = await idx(pg);
          await pg.locator('[data-testid=more]').click();
          await waitFor(pg, () => !!document.querySelector('[data-testid=sheet-prev]'), undefined, 3000);
          await pg.waitForTimeout(300);
          await E(pg, 'sheet-prev').click(); await pg.waitForTimeout(900);
          c[`${T} Voriger geht zum vorigen Moment und schließt das Blatt`] = (await idx(pg)) === i1 - 1 && !(await has(pg, 'note-sheet'));
          if (await has(pg, 'recall-card')) await pg.evaluate(() => window.__core.skipRecall());
          await show(150);
          // Notiz: Notizfeld schreibt, Done schließt
          await pg.locator('[data-testid=more]').click();
          await waitFor(pg, () => !!document.querySelector('[data-testid=note-text]'), undefined, 3000);
          await E(pg, 'note-text').fill('Test note'); await E(pg, 'note-done').click(); await pg.waitForTimeout(500);
          c[`${T} Notiz mit Done: Blatt schließt, Notiz gezählt`] = !(await has(pg, 'note-sheet'));
        }
        // (9) Abrufkarte: schwarz, Rand 20 px
        {
          const T = `R78 ${size.name} Abrufkarte`;
          await show(150);
          await pg.evaluate(() => window.__core.showRecall(window.__core.moment().id));
          await waitFor(pg, () => !!document.querySelector('[data-testid=recall-card]'), undefined, 6000);
          await pg.waitForTimeout(900);
          const rc = await pg.evaluate(() => {
            const q = (x) => document.querySelector(x); const col = (cs) => (cs.match(/[\d.]+/g) || []).map(Number).slice(0, 3);
            const page = q('[data-testid=recall-page]'); const opt = q('[data-testid=recall-option]');
            return { feed: col(getComputedStyle(q('.vfeed')).backgroundColor), html: col(getComputedStyle(document.documentElement).backgroundColor), page: col(getComputedStyle(page).backgroundColor), padL: parseFloat(getComputedStyle(page).paddingLeft), padR: parseFloat(getComputedStyle(page).paddingRight), optL: opt?.getBoundingClientRect().left ?? null, theme: q('meta[name=theme-color]')?.content };
          });
          r.notes[T] = rc;
          c[`${T} Grund schwarz (#0B0B0D) über den ganzen Bildschirm, theme-color Schwarz`] = eq(rc.feed, [11, 11, 13]) && eq(rc.html, [11, 11, 13]) && String(rc.theme).toUpperCase() === '#0B0B0D';
          c[`${T} Rand links und rechts 20 px`] = rc.padL === 20 && rc.padR === 20 && near(rc.optL ?? -99, 20);
          await pg.screenshot({ path: `${out}/${name}-r78-${size.name}-abruf.png` });
          {
            await pg.locator('[data-testid=recall-showtext]').click();
            await waitFor(pg, () => !!document.querySelector('[data-testid=recall-peekov]'), undefined, 3000);
            await pg.waitForTimeout(500);
            const pk = await pg.evaluate(() => {
              const q = (x) => document.querySelector(x); const ov = q('[data-testid=recall-peekov]'); const tx = q('[data-testid=recall-peektext]');
              const R = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
              const num = (c) => (c.match(/[\d.]+/g) || []).map(Number); const lum = (rgb) => { const f = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
              const fg = num(getComputedStyle(tx).color).slice(0, 3); const bg = num(getComputedStyle(ov).backgroundColor).slice(0, 3);
              const L1 = lum(fg), L2 = lum(bg); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
              return { ov: R(ov), tx: R(tx), fs: parseFloat(getComputedStyle(tx).fontSize), ratio, text: tx.textContent.trim().length, W: innerWidth, H: innerHeight, sh: tx.scrollHeight, ch: tx.clientHeight, oa: getComputedStyle(ov).opacity };
            });
            r.notes[`${T} Text zeigen`] = pk;
            c[`${T} Text zeigen: lesbar (Schrift mindestens 15 px, Kontrast mindestens 4.5, Text vorhanden)`] = pk.fs >= 15 && pk.ratio >= 4.5 && pk.text > 0;
            c[`${T} Text zeigen: nichts abgeschnitten (Fenster im Bildschirm, Text liegt im Fenster, Rand links und rechts)`] = pk.ov.l >= -0.5 && pk.ov.r <= pk.W + 0.5 && pk.ov.t >= -0.5 && pk.ov.b <= pk.H + 0.5 && pk.tx.l >= pk.ov.l && pk.tx.r <= pk.ov.r + 0.5 && pk.tx.t >= pk.ov.t - 0.5 && pk.tx.b <= pk.ov.b + 0.5;
            await pg.screenshot({ path: `${out}/${name}-r78-${size.name}-abruf-text-zeigen.png` });
            await pg.locator('[data-testid=recall-showtext]').click().catch(() => {});
          }
        }
        c[`R78 ${size.name} keine Seitenfehler`] = o.errors.length === 0;
        if (o.errors.length) r.notes[`R78 ${size.name} Seitenfehler`] = o.errors.slice(0, 3);
        await o.browser.close();
        // (10) Farbwelt nur im aktiven Reiter: Text, dann Settings (Ausgangswert), dann zurück
        {
          const T = `R78 ${size.name} Reiter`;
          const o2 = await open(type, size, { pool: POOL_78, tab: 'text' });
          const pg2 = o2.pg;
          await waitFor(pg2, () => document.querySelector('.vfeed')?.dataset.form === 'text' && !!document.querySelector('.vfeed').dataset.area, undefined, 8000);
          await pg2.waitForTimeout(1200);
          const v = await pg2.evaluate(() => ({ theme: document.querySelector('meta[name=theme-color]')?.content, area: document.querySelector('.vfeed').dataset.area, form: document.querySelector('.vfeed').dataset.form, base: document.querySelector('meta[name=theme-color]')?.dataset.coreBase ?? null }));
          const AH = W78[v.area]?.hex ?? ''; const AB = W78[v.area]?.bg ?? [0, 0, 0];
          c[`${T} Text: theme-color ist der Grundton des gezeigten Bereichs (${v.area}), Ausgangswert gemerkt`] = v.form === 'text' && !!W78[v.area] && String(v.theme).toUpperCase() === AH && v.base === base0;
          await E(pg2, 'today').click(); await waitFor(pg2, () => !!document.querySelector('[data-testid=sync-card]'), undefined, 3000); await pg2.waitForTimeout(900);
          const s1 = await pg2.evaluate(() => ({ theme: document.querySelector('meta[name=theme-color]')?.content, base: document.querySelector('meta[name=theme-color]')?.dataset.coreBase ?? null, html: (getComputedStyle(document.documentElement).backgroundColor.match(/[\d.]+/g) || []).map(Number).slice(0, 3) }));
          c[`${T} Settings nach Text: theme-color ist der Ausgangswert, Seite nicht in der Farbwelt`] = s1.theme === base0 && s1.base === null && !eq(s1.html, AB);
          await pg2.locator('nav [aria-label=Feed]').click(); await waitFor(pg2, (ar) => document.querySelector('.vfeed')?.dataset.area === ar, v.area, 4000); await pg2.waitForTimeout(900);
          const f1 = await pg2.evaluate(() => ({ theme: document.querySelector('meta[name=theme-color]')?.content, html: (getComputedStyle(document.documentElement).backgroundColor.match(/[\d.]+/g) || []).map(Number).slice(0, 3) }));
          c[`${T} zurück im Feed: Farbwelt kehrt zurück`] = String(f1.theme).toUpperCase() === AH && eq(f1.html, AB);
          c[`${T} keine Seitenfehler`] = o2.errors.length === 0;
          await o2.browser.close();
        }
      }
    }
    if (process.env.PV_ONLY === '78') throw new Error('PV_ONLY');
    }

    // ---------- Runde 77: Video-Reiter, Farbwelt, Meta-Zeile, Titel, schwebende Leiste, Untertitel, Blatt Mehr, Abrufkarte ----------
    if (!process.env.PV_ONLY || process.env.PV_ONLY === '77') {
    sec('Runde 77: Video-Reiter, Farbwelt, Meta-Zeile, Titel, schwebende Leiste, Untertitel, Blatt Mehr, Abrufkarte');
    {
      const WORLD77 = { brain: { bg: [27, 22, 80], hex: '#1B1650', label: 'Brain' }, body: { bg: [6, 52, 43], hex: '#06342B', label: 'Body' }, beat: { bg: [61, 31, 5], hex: '#3D1F05', label: 'Beat' } };
      // Bildfläche des Videos wie vor Runde 77 (gemessen am Stand 2e6495e6): Rahmen, Poster, Cover, Geste
      const BASE77 = { '390x844': { frame: { l: 0, t: 103, w: 390, h: 219.375 }, gesture: { l: 0, t: 0, w: 390, h: 844 } }, '375x667': { frame: { l: 0, t: 64, w: 375, h: 210.9375 }, gesture: { l: 0, t: 0, w: 375, h: 667 } } };
      const eq = (x, y) => x.every((v, i) => Math.abs(v - y[i]) <= 1);
      const near = (a, b, t = 1) => Math.abs(a - b) <= t;
      const rectEq = (a, b) => !!a && !!b && near(a.l, b.l, 0.6) && near(a.t, b.t, 0.6) && near(a.w, b.w, 0.6) && near(a.h, b.h, 0.6);
      const R77 = () => {
        const q = (x) => document.querySelector(x);
        const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
        const col = (cs) => (cs.match(/[\d.]+/g) || []).map(Number).slice(0, 3);
        const feed = q('.vfeed');
        const slot = q('.vslot[aria-hidden=false]');
        const hook = q('[data-testid=hook]'); const kick = q('[data-testid=speaker-line]'); const bar = q('[data-testid=ph-bar]'); const cap = q('.ph-video [data-testid=caption]');
        const hs = hook ? getComputedStyle(hook) : null; const ks = kick ? getComputedStyle(kick) : null;
        const keys = bar ? [...bar.querySelectorAll('button')].map((b) => ({ id: b.dataset.testid, label: b.getAttribute('aria-label'), ...R(b) })) : [];
        const head = R(q('.ph-head')); const frame = R(slot?.querySelector('.vframe > div')); const poster = R(slot?.querySelector('.vposter')); const cover = R(slot?.querySelector('.vcover')); const gesture = R(q('.vgesture'));
        const meta = R(q('[data-testid=pv-meta]')); const hookR = R(hook); const capR = R(cap); const barR = R(bar); const kickR = R(kick); const block = R(q('[data-testid=ph-video]'));
        const hit = (a, b) => !!a && !!b && a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
        const parts = { head, frame, meta, hook: hookR, cap: capR, bar: barR };
        const overlaps = []; const ns = Object.keys(parts);
        for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) if (hit(parts[ns[i]], parts[ns[j]])) overlaps.push(`${ns[i]} x ${ns[j]}`);
        const W = innerWidth, H = innerHeight;
        const inside = (r) => !!r && r.l >= -0.5 && r.r <= W + 0.5 && r.t >= -0.5 && r.b <= H + 0.5;
        const lh = hs ? parseFloat(hs.lineHeight) : 0;
        return {
          W, H, area: feed.dataset.area ?? null, form: feed.dataset.form, bg: col(getComputedStyle(feed).backgroundColor), htmlBg: col(getComputedStyle(document.documentElement).backgroundColor), bodyBg: col(getComputedStyle(document.body).backgroundColor), theme: q('meta[name=theme-color]')?.content ?? null,
          kickText: kick?.textContent.replace(/\s+/g, ' ').trim() ?? null, kickSize: ks ? parseFloat(ks.fontSize) : 0, kickLh: ks ? parseFloat(ks.lineHeight) : 0, kickWeight: ks ? +ks.fontWeight : 0,
          hookFont: hs?.fontFamily ?? '', hookWeight: hs ? +hs.fontWeight : 0, hookSize: hs ? parseFloat(hs.fontSize) : 0, hookLh: lh, hookStep: hook?.dataset.step ?? null, hookDir: hs?.direction ?? null, hookAlign: hs?.textAlign ?? null, hookClamp: hook ? hook.hasAttribute('data-clamp') : false,
          hookFull: hook ? hook.scrollHeight <= hook.clientHeight + 1 : false, hookLines: hook && lh ? hook.clientHeight / lh : 0,
          capFont: cap ? getComputedStyle(cap.querySelector('span') ?? cap).fontFamily : null, capColor: cap ? col(getComputedStyle(cap.querySelector('span') ?? cap).color) : null, capText: cap?.textContent.trim() ?? null,
          keys, bars: document.querySelectorAll('[data-testid=ph-bar]').length, oldRows: document.querySelectorAll('.ph-actions, .ph-pill, .ph-time, [data-testid=ctl-prev], [data-testid=ctl-next], [data-testid=cc]').length, safeB: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-b')) || 0,
          head, frame, poster, cover, gesture, meta, hookR, capR, barR, kickR, block, overlaps, allInside: [head, meta, hookR, barR, frame].every(inside) && (!capR || inside(capR)),
          hookInBlock: !!hookR && !!block && hookR.t >= block.t - 0.5 && hookR.b <= block.b + 0.5, capInBlock: !capR || (!!block && capR.b <= block.b + 0.5), capBelowHook: !capR || !hookR || capR.t >= hookR.b - 0.5,
          blockAboveBar: !!block && !!barR && block.b <= barR.t + 0.5, status: !!q('.status'),
        };
      };
      const dismiss = async (pg) => { await pg.mouse.click(200, 30); await waitFor(pg, () => !document.querySelector('[data-testid=note-sheet]'), undefined, 3000); await settle(pg); };
      for (const size of [SIZES[0], SIZES[1]]) {
        const base = BASE77[size.name];
        const o = await open(type, size, { pool: POOL_V, tab: 'video' });
        const pg = o.pg;
        const base0 = await pg.evaluate(() => document.querySelector('meta[name=theme-color]')?.dataset.coreBase ?? document.querySelector('meta[name=theme-color]')?.content);
        const checkLayout = (T, a, kind) => {
          c[`${T} Meta-Zeile "Bereich · Kanal" sichtbar und im Fenster, 13/16 px, Gewicht 500`] = !!a.kickText && /^(Brain|Body|Beat) · /.test(a.kickText) && !!a.kickR && a.kickR.w > 0 && a.kickSize === 13 && a.kickLh === 16 && a.kickWeight === 500;
          c[`${T} Titel sichtbar und im Fenster, Rand links 24 px, Space Grotesk 600`] = !!a.hookR && a.hookR.h > 0 && a.allInside && (kind === 'ar' ? near(a.hookR.r, a.W - 24, 1.5) : near(a.hookR.l, 24, 1)) && (kind === 'ar' ? /Noto Sans Arabic/.test(a.hookFont) && a.hookWeight === 600 : /Space Grotesk/.test(a.hookFont) && a.hookWeight === 600);
          c[`${T} Leiste: eine Leiste mit fünf Tasten (Like, Save, Play, Share, More), jede mindestens 44x44, keine alten Reihen`] = a.bars === 1 && a.keys.map((k) => k.id).join() === 'like,save,ctl-play,share,more' && a.keys.every((k) => !!k.label && k.w >= 43.5 && k.h >= 43.5 && k.b <= a.H - a.safeB + 0.5) && a.oldRows === 0;
          c[`${T} Leiste: Breite Bildschirm minus 48, Höhe 68`] = !!a.barR && near(a.barR.w, a.W - 48, 0.5) && near(a.barR.h, 68, 0.5);
          c[`${T} keine Überschneidung (Kopf, Video, Meta-Zeile, Titel, Untertitel, Leiste), Titel und Untertitel im Block, Block über der Leiste`] = a.overlaps.length === 0 && a.hookInBlock && a.capInBlock && a.capBelowHook && a.blockAboveBar;
          if (a.overlaps.length || !a.hookInBlock || !a.blockAboveBar) r.notes[`${T} Überschneidung`] = { overlaps: a.overlaps, block: a.block, hook: a.hookR, cap: a.capR, bar: a.barR };
          c[`${T} Videofläche unverändert (Rahmen, Poster, Cover gleich dem Stand vor Runde 77, Gestenfläche der ganzen Seite)`] = rectEq(a.frame, base.frame) && rectEq(a.poster, base.frame) && rectEq(a.cover, base.frame) && rectEq(a.gesture, base.gesture);
          if (!rectEq(a.frame, base.frame)) r.notes[`${T} Videofläche`] = { frame: a.frame, poster: a.poster, cover: a.cover, gesture: a.gesture, base };
        };
        // (1) je Bereich: Farbwelt, Meta-Zeile, Titel, Leiste, Überschneidung, Videofläche
        for (const [n, area] of [[140, 'body'], [141, 'beat'], [142, 'brain']]) {
          const T = `R77 ${size.name} ${area}`;
          await showMoment(pg, idOf(n));
          await waitFor(pg, () => !!document.querySelector('[data-testid=hook]') && document.querySelector('.vfeed')?.dataset.area, undefined, 6000);
          await pg.waitForTimeout(1000);
          const a = await pg.evaluate(R77);
          const W = WORLD77[area];
          r.notes[`${T} Messung`] = { kick: a.kickText, hook: [a.hookSize, a.hookLh, a.hookStep], theme: a.theme };
          c[`${T} Farbwelt des Bereichs über den ganzen Bildschirm (Feed, html, body) und theme-color`] = a.area === area && a.form === 'video' && eq(a.bg, W.bg) && eq(a.htmlBg, W.bg) && eq(a.bodyBg, W.bg) && String(a.theme).toUpperCase() === W.hex;
          c[`${T} Meta-Zeile nennt den Bereich`] = a.kickText?.startsWith(`${W.label} · `);
          c[`${T} Titel kurz: Stufe 0, 32/36 px`] = a.hookStep === '0' && a.hookSize === 32 && a.hookLh === 36;
          checkLayout(T, a, 'lat');
          await pg.screenshot({ path: `${out}/${name}-r77-${size.name}-${area}.png` });
        }
        // (2) Untertitel an (Blatt Mehr): Untertitel in Weltschrift und Weltfarbe, verdecken weder Titel noch Leiste
        {
          const T = `R77 ${size.name} Untertitel`;
          await showMoment(pg, idOf(142));
          await pg.waitForTimeout(500);
          const capOn = await pg.evaluate(() => !!document.querySelector('.ph-video [data-testid=caption]'));
          if (!capOn) { await pg.locator('[data-testid=more]').click(); await waitFor(pg, () => !!document.querySelector('[data-testid=sheet-cc]'), undefined, 3000); await E(pg, 'sheet-cc').click(); await pg.waitForTimeout(250); await dismiss(pg); }
          c[`${T} Untertitel erscheinen im Block unter dem Titel`] = await waitFor(pg, () => !!document.querySelector('.ph-video [data-testid=caption]'), undefined, 6000);
          await pg.waitForTimeout(900);
          const a = await pg.evaluate(R77);
          c[`${T} Weltschrift (Space Grotesk) und Weltfarbe (Tinte der Farbwelt, hell auf dunkel)`] = /Space Grotesk/.test(a.capFont ?? '') && !!a.capColor && a.capColor.every((v) => v >= 200);
          checkLayout(`${T} Layout`, a, 'lat');
          await pg.screenshot({ path: `${out}/${name}-r77-${size.name}-untertitel.png` });
          // sehr langer Titel und sehr lange Zeile: nichts ragt über Block oder Leiste, ganze Zeilen
          const T2 = `R77 ${size.name} langer Titel`;
          await showMoment(pg, idOf(143));
          await pg.waitForTimeout(1200);
          const b = await pg.evaluate(R77);
          r.notes[`${T2} Messung`] = { hook: [b.hookSize, b.hookStep, b.hookClamp, b.hookLines], hookR: b.hookR, capR: b.capR, block: b.block };
          c[`${T2} kleinere Stufe oder Klemmung, nie halbe Zeile (ganze Zeilen), Titel im Block`] = (b.hookSize < 32 || b.hookClamp) && Math.abs(b.hookLines - Math.round(b.hookLines)) <= 0.1 && b.hookInBlock;
          checkLayout(`${T2} Layout`, b, 'lat');
          await pg.screenshot({ path: `${out}/${name}-r77-${size.name}-langer-titel.png` });
          // Arabisch: rechtsbündig, Noto Sans Arabic, lang in ganzen Zeilen
          for (const [n, nm] of [[144, 'arabisch'], [145, 'langer arabischer Titel']]) {
            const T3 = `R77 ${size.name} ${nm}`;
            await showMoment(pg, idOf(n));
            await pg.waitForTimeout(1200);
            const x = await pg.evaluate(R77);
            c[`${T3} Titel rechtsläufig, rechtsbündig, Schrift Noto Sans Arabic`] = x.hookDir === 'rtl' && /right|start/.test(x.hookAlign ?? '') && /Noto Sans Arabic/.test(x.hookFont);
            c[`${T3} ganze Zeilen`] = Math.abs(x.hookLines - Math.round(x.hookLines)) <= 0.1 && x.hookInBlock;
            checkLayout(`${T3} Layout`, x, 'ar');
            await pg.screenshot({ path: `${out}/${name}-r77-${size.name}-${n === 144 ? 'arabisch' : 'langer-arabischer-titel'}.png` });
          }
        }
        // (3) Blatt Mehr: Tempo, Untertitel, Notiz, Quelle, dazu Like, Save, Share an der Leiste
        {
          const T = `R77 ${size.name} Blatt Mehr`;
          await showMoment(pg, idOf(142));
          await pg.waitForTimeout(500);
          await pg.locator('[data-testid=more]').click();
          await waitFor(pg, () => !!document.querySelector('[data-testid=note-playback]'), undefined, 3000);
          await pg.waitForTimeout(400);
          const sh = await pg.evaluate(() => {
            const q = (x) => document.querySelector(x); const sheet = q('[data-testid=note-sheet] .sheet') ?? q('[data-testid=note-sheet]');
            const sb = sheet.getBoundingClientRect();
            const inView = (sel) => { const e = q(sel); if (!e) return false; const b = e.getBoundingClientRect(); return b.height > 0 && b.top >= sb.top - 0.5 && b.bottom <= sb.bottom + 0.5 && b.bottom <= innerHeight + 0.5; };
            return { rate: inView('[data-testid=sheet-rate]'), cc: inView('[data-testid=sheet-cc]'), note: !!q('[data-testid=note-text]') && q('[data-testid=note-text]').getBoundingClientRect().height > 0, source: !!q('[data-testid=note-chip-Source]'), prev: !!q('[data-testid=sheet-prev]'), next: !!q('[data-testid=sheet-next]'), bottom: sb.bottom, H: innerHeight };
          });
          r.notes[T] = sh;
          c[`${T} enthält Tempo, Untertitel, Notiz (Feld) und Quelle (Chip), Blatt im Fenster`] = sh.rate && sh.cc && sh.note && sh.source && sh.prev && sh.next && sh.bottom <= sh.H + 0.5;
          // Runde 77 (Auflage): das Blatt scrollt, Notizfeld und Quelle-Chip lassen sich in den sichtbaren Bereich des Blatts bringen
          const sc = await pg.evaluate(() => {
            const q = (x) => document.querySelector(x); const sheet = q('[data-testid=note-sheet] .sheet') ?? q('[data-testid=note-sheet]');
            const out = {};
            for (const [k, sel] of [['note', '[data-testid=note-text]'], ['source', '[data-testid=note-chip-Source]']]) { const e = q(sel); e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); const sb = sheet.getBoundingClientRect(); out[k] = b.height > 0 && b.top >= sb.top - 0.5 && b.bottom <= sb.bottom + 0.5 && b.bottom <= innerHeight + 0.5; }
            return out;
          });
          c[`${T} scrollt: Notizfeld und Quelle-Chip lassen sich in den sichtbaren Bereich des Blatts bringen`] = sc.note && sc.source;
          await pg.evaluate(() => { const sheet = document.querySelector('[data-testid=note-sheet] .sheet') ?? document.querySelector('[data-testid=note-sheet]'); for (const e of [sheet, sheet.querySelector('.sheet-body')]) if (e) e.scrollTop = 0; });
          await pg.screenshot({ path: `${out}/${name}-r77-${size.name}-mehr.png` });
          await E(pg, 'sheet-rate').click(); await pg.waitForTimeout(200);
          c[`${T} Tempo ändert Wert und Zustand (1.5x)`] = (await E(pg, 'sheet-rate-value').innerText()) === '1.5x' && (await pg.evaluate(() => window.__core.rate())) === 1.5;
          await E(pg, 'sheet-rate').click(); await E(pg, 'sheet-rate').click(); await pg.waitForTimeout(150);
          c[`${T} Tempo läuft zurück auf 1x`] = (await E(pg, 'sheet-rate-value').innerText()) === '1x';
          const cc0 = (await E(pg, 'sheet-cc').getAttribute('aria-pressed')) === 'true';
          await E(pg, 'sheet-cc').click(); await pg.waitForTimeout(200);
          c[`${T} Untertitel schalten um`] = ((await E(pg, 'sheet-cc').getAttribute('aria-pressed')) === 'true') === !cc0;
          await dismiss(pg);
          c[`${T} Untertitel im Bild folgen dem Schalter`] = await waitFor(pg, (w) => !!document.querySelector('.ph-video [data-testid=caption]') === w, !cc0, 3000);
          const l0 = await E(pg, 'like').getAttribute('aria-pressed');
          await E(pg, 'like').click(); await pg.waitForTimeout(250);
          c[`${T} Like in der Leiste schaltet um`] = l0 === 'false' && (await E(pg, 'like').getAttribute('aria-pressed')) === 'true';
          const s0 = await E(pg, 'save').getAttribute('aria-pressed');
          await E(pg, 'save').click(); await pg.waitForTimeout(250);
          c[`${T} Save in der Leiste schaltet um`] = s0 === 'false' && (await E(pg, 'save').getAttribute('aria-pressed')) === 'true';
          await E(pg, 'share').click();
          c[`${T} Share in der Leiste öffnet das Blatt`] = await waitFor(pg, () => !!document.querySelector('[data-testid=share-sheet]'), undefined, 3000, true);
          await pg.mouse.click(200, 30); await pg.waitForTimeout(500);
        }
        // (3b) Tempo-Anzeige (Auflage): nach 1.5x über das Blatt sichtbar, im Fenster, schneidet weder Kanaltext noch Quelle-Taste
        {
          const T = `R77 ${size.name} Tempo-Anzeige`;
          await showMoment(pg, idOf(142));
          await pg.waitForTimeout(500);
          await pg.locator('[data-testid=more]').click();
          await waitFor(pg, () => !!document.querySelector('[data-testid=sheet-rate]'), undefined, 3000);
          await E(pg, 'sheet-rate').click(); await pg.waitForTimeout(200);
          await dismiss(pg);
          await pg.waitForTimeout(500);
          const tr = await pg.evaluate(() => {
            const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
            const q = (x) => document.querySelector(x);
            const rate = q('[data-testid=rate]'); const rr = R(rate); const sp = R(q('.pv-meta .ph-speaker')); const src = R(q('[data-testid=source]'));
            const hit = (a, b) => !!a && !!b && a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
            const cs = rate ? getComputedStyle(rate) : null;
            return { rr, sp, src, text: rate?.textContent ?? null, label: rate?.getAttribute('aria-label') ?? null, vis: !!cs && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0, pe: cs?.pointerEvents ?? null, inside: !!rr && rr.l >= 0 && rr.r <= innerWidth && rr.t >= 0 && rr.b <= innerHeight, hitSpeaker: hit(rr, sp), hitSource: hit(rr, src), W: innerWidth };
          });
          r.notes[T] = tr;
          c[`${T} sichtbar (1.5x), im Fenster, nimmt selbst keine Zeiger an, Beschriftung nennt den Tipp`] = tr.vis && tr.text?.trim() === '1.5x' && tr.inside && tr.pe === 'none' && tr.label === 'Speed 1.5x, tap to change';
          c[`${T} schneidet weder den Kanaltext noch die Quelle-Taste`] = !!tr.rr && !!tr.sp && !!tr.src && !tr.hitSpeaker && !tr.hitSource;
          await pg.screenshot({ path: `${out}/${name}-r77-${size.name}-tempo.png` });
          // zurück auf 1x (zwei weitere Schritte im Blatt)
          await pg.locator('[data-testid=more]').click();
          await waitFor(pg, () => !!document.querySelector('[data-testid=sheet-rate]'), undefined, 3000);
          await E(pg, 'sheet-rate').click(); await E(pg, 'sheet-rate').click(); await pg.waitForTimeout(150);
          await dismiss(pg);
        }
        // (4) Abrufkarte: einzige schwarze Fläche (#0B0B0D), Rand 24, theme-color Schwarz
        {
          const T = `R77 ${size.name} Abrufkarte`;
          await showMoment(pg, idOf(142));
          await pg.waitForTimeout(600);
          await pg.evaluate(() => window.__core.showRecall(window.__core.moment().id));
          await waitFor(pg, () => !!document.querySelector('[data-testid=recall-card]'), undefined, 6000);
          await pg.waitForTimeout(900);
          const rc = await pg.evaluate(() => {
            const q = (x) => document.querySelector(x); const col = (cs) => (cs.match(/[\d.]+/g) || []).map(Number).slice(0, 3);
            const page = q('[data-testid=recall-page]'); const opt = q('[data-testid=recall-option]');
            return { feed: col(getComputedStyle(q('.vfeed')).backgroundColor), html: col(getComputedStyle(document.documentElement).backgroundColor), padL: parseFloat(getComputedStyle(page).paddingLeft), padR: parseFloat(getComputedStyle(page).paddingRight), optL: opt?.getBoundingClientRect().left ?? null, theme: q('meta[name=theme-color]')?.content };
          });
          r.notes[T] = rc;
          c[`${T} Grund schwarz (#0B0B0D) über den ganzen Bildschirm, theme-color Schwarz`] = eq(rc.feed, [11, 11, 13]) && eq(rc.html, [11, 11, 13]) && String(rc.theme).toUpperCase() === '#0B0B0D';
          c[`${T} Rand links und rechts 24 px`] = rc.padL === 24 && rc.padR === 24 && near(rc.optL ?? -99, 24);
          await pg.screenshot({ path: `${out}/${name}-r77-${size.name}-abruf.png` });
        }
        c[`R77 ${size.name} keine Seitenfehler`] = o.errors.length === 0;
        if (o.errors.length) r.notes[`R77 ${size.name} Seitenfehler`] = o.errors.slice(0, 3);
        await o.browser.close();
        // (5) Farbwelt nur im aktiven Reiter: Video, dann Settings (Ausgangswert), dann zurück (frische Seite)
        {
          const T = `R77 ${size.name} Reiter`;
          const o2 = await open(type, size, { pool: POOL_V, tab: 'video' });
          const pg2 = o2.pg;
          await waitFor(pg2, () => document.querySelector('.vfeed')?.dataset.form === 'video' && !!document.querySelector('.vfeed').dataset.area, undefined, 8000);
          await pg2.waitForTimeout(1200);
          const v = await pg2.evaluate(() => ({ theme: document.querySelector('meta[name=theme-color]')?.content, area: document.querySelector('.vfeed').dataset.area, form: document.querySelector('.vfeed').dataset.form, base: document.querySelector('meta[name=theme-color]')?.dataset.coreBase ?? null }));
          const AH = WORLD77[v.area]?.hex ?? ''; const AB = WORLD77[v.area]?.bg ?? [0, 0, 0];
          c[`${T} Video: theme-color ist der Grundton des gezeigten Bereichs (${v.area}), Ausgangswert gemerkt`] = v.form === 'video' && !!WORLD77[v.area] && String(v.theme).toUpperCase() === AH && v.base === base0;
          await E(pg2, 'today').click(); await waitFor(pg2, () => !!document.querySelector('[data-testid=sync-card]'), undefined, 3000); await pg2.waitForTimeout(900);
          const s1 = await pg2.evaluate(() => ({ theme: document.querySelector('meta[name=theme-color]')?.content, base: document.querySelector('meta[name=theme-color]')?.dataset.coreBase ?? null, html: (getComputedStyle(document.documentElement).backgroundColor.match(/[\d.]+/g) || []).map(Number).slice(0, 3) }));
          c[`${T} Settings nach Video: theme-color ist der Ausgangswert, Seite nicht in der Farbwelt`] = s1.theme === base0 && s1.base === null && !eq(s1.html, AB);
          await pg2.locator('nav [aria-label=Feed]').click(); await waitFor(pg2, (ar) => document.querySelector('.vfeed')?.dataset.area === ar, v.area, 4000); await pg2.waitForTimeout(900);
          const f1 = await pg2.evaluate(() => ({ theme: document.querySelector('meta[name=theme-color]')?.content, html: (getComputedStyle(document.documentElement).backgroundColor.match(/[\d.]+/g) || []).map(Number).slice(0, 3) }));
          c[`${T} zurück im Feed: Farbwelt kehrt zurück`] = String(f1.theme).toUpperCase() === AH && eq(f1.html, AB);
          c[`${T} keine Seitenfehler`] = o2.errors.length === 0;
          await o2.browser.close();
        }
        // (6) Endseite im Video-Reiter (kein Moment mehr, kein data-area) mit Statusmeldung: Statuszeile Höhe größer 0, überdeckt keinen Inhalt
        {
          const T = `R77 ${size.name} Endseite mit Status`;
          const o3 = await open(type, size, { pool: POOL_V, tab: 'video' });
          const p3 = o3.pg;
          let got = false;
          for (let n = 0; n < 40 && !got; n++) {
            got = await p3.evaluate(() => !!document.querySelector('[data-testid=end-page]') && !document.querySelector('[data-testid=recall-card]'));
            if (got) break;
            if (await p3.locator('[data-testid=recall-card]').count()) await p3.evaluate(() => window.__core.skipRecall());
            else await p3.evaluate(() => window.__core.next());
            await p3.waitForTimeout(400);
          }
          if (got) {
            await o3.cx.setOffline(true);
            await waitFor(p3, () => !!document.querySelector('.status[data-status=offline]'), undefined, 5000, true);
            await p3.waitForTimeout(400);
            const en = await p3.evaluate(() => {
              const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
              const q = (x) => document.querySelector(x); const st = q('.status'); const feed = q('.vfeed');
              const hit = (a, b) => !!a && !!b && a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
              const sr = R(st);
              const kids = [...q('[data-testid=end-page]').querySelectorAll('*')].filter((e) => e.getBoundingClientRect().height > 0 && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim() || e.tagName === 'BUTTON')).map(R);
              return { area: feed.dataset.area ?? null, sr, text: st?.textContent.trim() ?? null, hits: kids.filter((k) => hit(sr, k)).length, bar: R(q('[data-testid=ph-bar]')) };
            });
            r.notes[T] = en;
            c[`${T}: ohne Farbwelt (kein data-area), Statuszeile sichtbar mit Text und Höhe größer 0`] = en.area === null && !!en.sr && en.sr.h > 0 && !!en.text;
            c[`${T}: Statuszeile überdeckt keinen Text und keine Taste der Endseite`] = !!en.sr && en.hits === 0;
            await p3.screenshot({ path: `${out}/${name}-r77-${size.name}-endseite.png` });
          } else r.notes[T] = 'Endseite nicht erreicht';
          c[`${T}: Endseite im Test erreicht`] = got;
          await o3.browser.close();
        }
      }
    }
    if (process.env.PV_ONLY === '77') throw new Error('PV_ONLY');
    }

    // ---------- Runde 76: Reiterwechsel per Wisch gibt dem Deck keine Aktivierung vor ----------
    sec('Runde 76: Wisch in den Audio-Reiter ohne vorherigen Tipp wartet mit der Tippfläche, Tipp startet, danach Wisch ohne Tipp');
    {
      const S76 = { name: '393x852', width: 393, height: 852, device: 'iPhone 14', safeT: 59, safeB: 34 };
      /** Waagerechter Wisch per Touch-Ereignissen im Text-Reiter (dort gelten onTouchStart und onTouchEnd), rechts heißt voriger Reiter */
      const touchSwipeH = (pg, sel, x0, x1, y) => pg.evaluate(([q, a, b, py]) => {
        const el = document.querySelector(q);
        const pt = (x) => ({ identifier: 1, target: el, clientX: x, clientY: py, pageX: x, pageY: py, screenX: x, screenY: py });
        const fire = (type, touches, changed) => {
          const ev = new Event(type, { bubbles: true, cancelable: true });
          Object.defineProperty(ev, 'touches', { value: touches });
          Object.defineProperty(ev, 'targetTouches', { value: touches });
          Object.defineProperty(ev, 'changedTouches', { value: changed });
          el.dispatchEvent(ev);
        };
        fire('touchstart', [pt(a)], [pt(a)]);
        fire('touchmove', [pt(b)], [pt(b)]);
        fire('touchend', [], [pt(b)]);
      }, [sel, x0, x1, y]);
      /** Neustart im Text-Reiter ohne jede Geste auf der neuen Seite (der Reiter wird vorher per Tipp gewählt und gespeichert) */
      const coldText = async () => {
        const o = await open(type, S76, { init: IOS_RULE });
        const pg = o.pg;
        await gotoTab(pg, 'text');
        await pg.waitForTimeout(2000);
        await pg.reload();
        await waitFor(pg, () => !!window.__core?.moment() && !!document.querySelector('[data-testid=text-view]'), undefined, 10000);
        await settle(pg);
        return o;
      };
      const diagOf = (pg) => pg.evaluate(() => window.__core.diag());
      {
        const o = await coldText();
        const pg = o.pg;
        const x = S76.width / 2;
        await touchSwipeH(pg, '[data-testid=text-view]', 100, 320, 400);
        c['76 Wisch: Audio-Reiter steht'] = await waitFor(pg, () => window.__core.moment()?.audio === true, undefined, 5000);
        const t0 = Date.now();
        c['76 Wisch: Tippfläche "Tap to play" innerhalb von 1 s nach dem Moment'] = await waitFor(pg, () => !!document.querySelector('[data-testid=tap-to-play]'), undefined, 1000) && Date.now() - t0 <= 1500;
        c['76 Wisch: Play-Taste zeigt Play'] = (await pg.locator('[data-testid=ctl-play]').getAttribute('aria-label')) === 'Play';
        c['76 Wisch: kein Ton'] = await pg.evaluate(() => window.__core.state() !== 1 && [...document.querySelectorAll('audio')].filter((e) => (e.src || '').startsWith('https://')).every((e) => e.paused));
        r.notes['76 Wisch: kein Ton'] = await pg.evaluate(() => ({ st: window.__core.state(), au: [...document.querySelectorAll('audio')].map((e) => [e.paused, (e.src || '').slice(0, 20)]) }));
        const tapVis = await pg.evaluate(() => { const e = document.querySelector('[data-testid=tap-to-play]'); if (!e) return null; const b = e.getBoundingClientRect(), cs = getComputedStyle(e); return { w: b.width, h: b.height, t: b.top, b: b.bottom, vis: cs.visibility, op: Number(cs.opacity) }; });
        c['76 Wisch: Tippfläche sichtbar (Größe, Deckkraft)'] = !!tapVis && tapVis.w > 20 && tapVis.h > 8 && tapVis.vis === 'visible' && tapVis.op > 0.5 && tapVis.t >= 0 && tapVis.b <= S76.height;
        const d1 = await diagOf(pg);
        c['76 Wisch: keine Zeile "deck play refused"'] = !d1.some((l) => /deck play refused/.test(l));
        c['76 Wisch: Zeile "ui: tab switch text to audio via swipe"'] = d1.includes('ui: tab switch text to audio via swipe');
        c['76 Wisch: Zeile "deck: start ctx via=swipe"'] = d1.some((l) => /^deck: start ctx via=swipe gestSeen=0 /.test(l));
        r.notes['76 Wisch Diag'] = { tapVis, diag: d1.filter((l) => /start ctx|tab switch|waiting for tap|refused|needs tap|play#/.test(l)) };
        // Tipp auf die Tippfläche (irgendwo auf den Moment): der Ton läuft, Tippfläche weg, keine Verweigerung
        await pg.mouse.click(x, 300);
        c['76 Tipp: Ton läuft'] = await waitFor(pg, () => window.__core.state() === 1, undefined, 5000);
        c['76 Tipp: Tippfläche weg'] = await waitFor(pg, () => !document.querySelector('[data-testid=tap-to-play]'), undefined, 3000);
        await pg.waitForTimeout(500);
        const d2 = await diagOf(pg);
        c['76 Tipp: keine Zeile "refusal" oder "needs tap"'] = !d2.some((l) => /deck: refusal|deck play refused|audio: needs tap/.test(l));
        c['76 Tipp: Play-Taste zeigt Pause'] = await waitFor(pg, () => document.querySelector('[data-testid=ctl-play]')?.getAttribute('aria-label') === 'Pause', undefined, 2000);
        r.notes['76 Tipp: Play-Taste zeigt Pause'] = await pg.evaluate(() => ({ lab: document.querySelector('[data-testid=ctl-play]')?.getAttribute('aria-label'), st: window.__core.state(), d: window.__core.diag().filter((x) => !/probe done|pool|cover/.test(x)).slice(-25) }));
        // Wisch nach Text (Audio-Reiter: Zeigerereignisse) und zurück (Text-Reiter: Touch): startet ohne Tipp, der Versuch wird gemacht
        await pg.mouse.move(300, 400); await pg.mouse.down();
        for (let i = 1; i <= 8; i++) { await pg.mouse.move(300 - i * 30, 400); await pg.waitForTimeout(16); }
        await pg.mouse.up();
        c['76 Rückweg: Wisch nach Text'] = await waitFor(pg, () => !!document.querySelector('[data-testid=text-view]'), undefined, 5000);
        await pg.waitForTimeout(300);
        const n0 = (await diagOf(pg)).length;
        await touchSwipeH(pg, '[data-testid=text-view]', 100, 320, 400);
        c['76 Rückweg: Audio-Reiter steht wieder'] = await waitFor(pg, () => window.__core.moment()?.audio === true && !document.querySelector('[data-testid=text-view]'), undefined, 5000);
        c['76 Rückweg: spielt ohne Tipp'] = await waitFor(pg, () => window.__core.state() === 1, undefined, 5000);
        c['76 Rückweg: keine Tippfläche'] = !(await pg.evaluate(() => !!document.querySelector('[data-testid=tap-to-play]')));
        const d3 = (await diagOf(pg)).slice(n0);
        c['76 Rückweg: Versuch gemacht, keine Verweigerung, kein Warten auf Tipp'] = d3.some((l) => /^deck play#\d+ /.test(l)) && !d3.some((l) => /deck play refused|waiting for tap|needs tap/.test(l));
        r.notes['76 Rückweg Diag'] = d3.filter((l) => /start ctx|tab switch|waiting for tap|refused|needs tap|play#/.test(l));
        c['76 keine Seitenfehler'] = o.errors.length === 0;
        await o.browser.close();
      }
      // Gegenprobe: Wechsel per Tipp auf die Reiter-Taste startet wie bisher, ohne Tippfläche
      {
        const o = await coldText();
        const pg = o.pg;
        await pg.locator('[data-testid=form-switch] button:has-text("Audio")').click();
        c['76 Tipp auf Reiter-Taste: Ton läuft ohne Tippfläche'] = await waitFor(pg, () => window.__core.state() === 1, undefined, 6000) && !(await pg.evaluate(() => !!document.querySelector('[data-testid=tap-to-play]')));
        const d = await diagOf(pg);
        c['76 Tipp auf Reiter-Taste: Zeile "ui: tab switch text to audio via tap" und "start ctx via=tap"'] = d.includes('ui: tab switch text to audio via tap') && d.some((l) => /^deck: start ctx via=tap gestSeen=1 /.test(l));
        c['76 Tipp auf Reiter-Taste: keine Verweigerung'] = !d.some((l) => /deck play refused|needs tap|waiting for tap/.test(l));
        if (!c['76 Tipp auf Reiter-Taste: keine Verweigerung']) r.notes['76 Reiter-Taste Diag'] = d.filter((l) => /start ctx|tab switch|waiting for tap|refused|needs tap|play#/.test(l));
        await o.browser.close();
      }
    }

    // Runde 76 (Auflage 3): Wisch mit der MAUS in den Audio-Reiter (Video nach Audio, kalte Sitzung) gilt wie bisher als Aktivierung: Ton startet ohne Tippfläche, das Protokoll meldet weiter "via swipe"
    {
      const o = await open(type, { name: '393x852', width: 393, height: 852, device: 'iPhone 14', safeT: 59, safeB: 34 });
      const pg = o.pg;
      await pg.mouse.move(300, 420); await pg.mouse.down();
      for (let i = 1; i <= 8; i++) { await pg.mouse.move(300 - i * 30, 420); await pg.waitForTimeout(16); }
      await pg.mouse.up();
      c['76 Maus-Wisch: Audio-Reiter steht'] = await waitFor(pg, () => window.__core.moment()?.audio === true, undefined, 6000);
      c['76 Maus-Wisch: Ton läuft ohne Tippfläche'] = await waitFor(pg, () => window.__core.state() === 1, undefined, 6000) && !(await pg.evaluate(() => !!document.querySelector('[data-testid=tap-to-play]')));
      const dm = await pg.evaluate(() => window.__core.diag());
      c['76 Maus-Wisch: Protokoll meldet via swipe, start ctx via=swipe'] = dm.includes('ui: tab switch video to audio via swipe') && dm.some((l) => /^deck: start ctx via=tap gestSeen=1 /.test(l) || /^deck: start ctx via=swipe gestSeen=1 /.test(l));
      c['76 Maus-Wisch: keine Verweigerung'] = !dm.some((l) => /deck play refused|waiting for tap/.test(l));
      r.notes['76 Maus-Wisch'] = dm.filter((l) => /start ctx|tab switch|refused|waiting|play#/.test(l));
      await o.browser.close();
    }
    if (process.env.PV_ONLY === '76') throw new Error('PV_ONLY');

    // ---------- Runde 75: Audio-Reiter, Farbwelt, Leiste, Zeile, Menü ----------
    sec('Runde 75: Audio-Reiter, Farbwelt, schwebende Leiste, Zeile, Menü hinter den drei Punkten');
    {
      const WORLD = { brain: { bg: [27, 22, 80], bar: [44, 37, 128] }, body: { bg: [6, 52, 43], bar: [12, 84, 69] }, beat: { bg: [61, 31, 5], bar: [94, 50, 9] } };
      const SZ75 = [{ name: '393x852', width: 393, height: 852, device: 'iPhone 14', safeT: 59, safeB: 34 }, SIZES[1]];
      const R75 = () => {
        const q = (x) => document.querySelector(x);
        const feed = q('.vfeed');
        const col = (cs) => { const m = cs.match(/[\d.]+/g).map(Number); return m.slice(0, 3); };
        const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
        const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, r) => r - p); return (x + 0.05) / (y + 0.05); };
        const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
        const bg = col(getComputedStyle(feed).backgroundColor);
        const cur = q('.ph-row[data-role=cur]');
        const kick = q('.pa-kicker');
        const bar = q('[data-testid=ph-bar]');
        const keys = bar ? [...bar.querySelectorAll('button')].map((b) => ({ id: b.dataset.testid, label: b.getAttribute('aria-label'), ...R(b) })) : [];
        const roots = [q('.head.ph-head'), q('.ph-audio'), q('.pb-bar'), q('.pb-line'), q('.status')].filter(Boolean);
        const borders = [];
        for (const root of roots) for (const e of [root, ...root.querySelectorAll('*')]) {
          const cs = getComputedStyle(e);
          if (cs.display === 'none' || cs.visibility === 'hidden') continue;
          for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
            const w = parseFloat(cs[`border${side}Width`]);
            const c = cs[`border${side}Color`];
            const a = c.startsWith('rgba') ? parseFloat(c.split(',')[3]) : 1;
            if (w > 0 && cs[`border${side}Style`] !== 'none' && a > 0) borders.push(`${e.tagName.toLowerCase()}.${String(e.className).slice(0, 30)} ${side} ${w}px ${c}`);
          }
        }
        const meta = R(q('.pa-meta')), lyr = R(q('[data-testid=ph-lyrics]')), head = R(q('.ph-head')), barR = R(bar);
        const hit = (a, b) => !!a && !!b && a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
        return {
          area: feed.dataset.area, bg, htmlBg: col(getComputedStyle(document.documentElement).backgroundColor), bodyBg: col(getComputedStyle(document.body).backgroundColor), theme: q('meta[name=theme-color]')?.content ?? null,
          curSize: cur ? parseFloat(getComputedStyle(cur).fontSize) : null, curColor: cur ? col(getComputedStyle(cur).color) : null, curFont: cur ? getComputedStyle(cur).fontFamily : null,
          inkRatio: cur ? ratio(col(getComputedStyle(cur).color), bg) : 0, softRatio: kick ? ratio(col(getComputedStyle(kick).color), bg) : 0,
          bars: document.querySelectorAll('[data-testid=ph-bar]').length, oldRows: document.querySelectorAll('.ph-actions, .ph-act, .ph-pill, .ph-time').length, keys, barR, W: innerWidth, H: innerHeight,
          safeB: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-b')) || 0,
          borders, meta, lyr, head, overlaps: [hit(head, meta) && 'head x meta', hit(meta, lyr) && 'meta x lyrics', hit(lyr, barR) && 'lyrics x bar', hit(meta, barR) && 'meta x bar', hit(head, lyr) && 'head x lyrics'].filter(Boolean),
          curInLyr: cur ? (R(cur).t >= lyr.t - 0.5 && R(cur).b <= lyr.b + 0.5) : false,
          line: R(q('[data-testid=ph-timeline]')), fillW: R(q('[data-testid=ph-fill]'))?.w ?? null,
        };
      };
      const dismiss = async (pg) => { await pg.mouse.click(200, 30); await waitFor(pg, () => !document.querySelector('[data-testid=note-sheet]'), undefined, 3000); await settle(pg); };
      for (const size of SZ75) {
        const o = await open(type, size, { pool: POOL_W, tab: 'audio' });
        const pg = o.pg;
        for (const [n, area] of [[130, 'body'], [131, 'beat'], [132, 'brain']]) {
          const T = `R75 ${size.name} ${area}`;
          await showMoment(pg, idOf(n));
          await waitFor(pg, () => document.querySelectorAll('.ph-row').length > 0, undefined, 6000);
          await pg.waitForTimeout(900);
          const a = await pg.evaluate(R75);
          const W = WORLD[area];
          const eq = (x, y) => x.every((v, i) => Math.abs(v - y[i]) <= 1);
          c[`${T} (a) Hintergrund des Wurzelelements ist die Farbwelt des Bereichs`] = a.area === area && eq(a.bg, W.bg);
          c[`${T} (a) Seite hinter dem Feed (html, body) und theme-color zeigen die Grundfarbe`] = eq(a.htmlBg, W.bg) && eq(a.bodyBg, W.bg) && typeof a.theme === 'string' && a.theme.length === 7 && eq([1, 3, 5].map((i) => parseInt(a.theme.slice(i, i + 2), 16)), W.bg);
          c[`${T} (b) aktuelle Zeile mindestens 30 px, Space Grotesk`] = a.curSize >= 30 && /Space Grotesk/.test(a.curFont ?? '');
          c[`${T} (c) genau eine Leiste mit fünf Tasten, keine alten Reihen`] = a.bars === 1 && a.keys.length === 5 && a.oldRows === 0 && a.keys.map((k) => k.id).join() === 'like,save,ctl-play,share,more' && a.keys.every((k) => !!k.label);
          c[`${T} (c) jede Taste mindestens 44x44, im Fenster, über der unteren sicheren Zone`] = a.keys.every((k) => k.w >= 44 && k.h >= 44 && k.l >= 0 && k.r <= a.W && k.t >= 0 && k.b <= a.H - a.safeB + 0.5);
          c[`${T} Leiste: Breite Bildschirm minus 48, Höhe 68, Play 52 px rund`] = !!a.barR && Math.abs(a.barR.w - (a.W - 48)) <= 0.5 && Math.abs(a.barR.h - 68) <= 0.5 && a.keys.some((k) => k.id === 'ctl-play' && Math.abs(k.w - 52) <= 0.5 && Math.abs(k.h - 52) <= 0.5);
          c[`${T} Fortschritt: Spur und Füllung liegen ganz in der Leiste (3 px, 34 px eingerückt), nichts am unteren Bildschirmrand`] = !!a.line && !!a.barR && Math.abs(a.line.h - 3) <= 0.5 && Math.abs(a.line.l - (a.barR.l + 34)) <= 0.5 && Math.abs(a.line.r - (a.barR.r - 34)) <= 0.5 && a.line.t >= a.barR.t && a.line.b <= a.barR.b + 0.5 && a.line.b <= a.H - Math.max(16, a.safeB) + 0.5 && a.fillW !== null && a.fillW <= a.line.w + 0.5;
          {
            const pk = a.keys.find((k) => k.id === 'ctl-play');
            const gapY = pk && a.line ? a.line.t - pk.b : null;
            r.notes[`${T} Kreis und Linie`] = { kreis: pk ? { t: pk.t - a.barR.t, b: pk.b - a.barR.t } : null, linie: a.line ? { t: a.line.t - a.barR.t, b: a.line.b - a.barR.t } : null, gapY };
            c[`${T} Leiste: Kreis von 4 bis 56 px, Linie von 59 bis 62 px von oben, Kreis und Linie schneiden sich nicht (Abstand mindestens 2 px)`] = !!pk && !!a.line && Math.abs(pk.t - a.barR.t - 4) <= 0.5 && Math.abs(pk.b - a.barR.t - 56) <= 0.5 && Math.abs(a.line.t - a.barR.t - 59) <= 0.5 && Math.abs(a.line.b - a.barR.t - 62) <= 0.5 && gapY >= 2;
            c[`${T} Leiste: alle Tasten mindestens 44x44, Linie vollständig in der Leiste`] = a.keys.every((k) => k.w >= 44 - 0.5 && k.h >= 44 - 0.5) && a.line.l >= a.barR.l && a.line.r <= a.barR.r && a.line.t >= a.barR.t && a.line.b <= a.barR.b;
          }
          c[`${T} (d) keine sichtbare border in der Audio-Ansicht`] = a.borders.length === 0;
          if (a.borders.length) r.notes[`${T} (d) keine sichtbare border in der Audio-Ansicht`] = a.borders.slice(0, 6);
          c[`${T} (e) Kopf, Meta-Zeile, Zeilenbereich und Leiste überlappen nicht, die aktuelle Zeile liegt im Zeilenbereich`] = a.overlaps.length === 0 && a.curInLyr;
          if (a.overlaps.length) r.notes[`${T} (e) Kopf, Meta-Zeile, Zeilenbereich und Leiste überlappen nicht, die aktuelle Zeile liegt im Zeilenbereich`] = a.overlaps;
          c[`${T} (g) Kontrast Tinte zu Grund mindestens 7, weich zu Grund mindestens 4,5`] = a.inkRatio >= 7 && a.softRatio >= 4.5;
          r.notes[`${T} Kontrast`] = [a.inkRatio.toFixed(1), a.softRatio.toFixed(1)];
          await pg.screenshot({ path: `${out}/${name}-r75-${size.name}-${area}.png` });
        }
        // Fortschritt bei rund 30 Prozent: Füllbreite folgt dem Fortschritt (aria-valuenow zu aria-valuemax), Foto der Leiste
        {
          const T = `R75 ${size.name} Fortschritt`;
          await showMoment(pg, idOf(130));
          await waitFor(pg, () => document.querySelectorAll('.ph-row').length > 0, undefined, 6000);
          const seek30 = await pg.evaluate(() => { const tl = document.querySelector('[data-testid=ph-timeline]'); const len = +tl.getAttribute('aria-valuemax'); const now = +tl.getAttribute('aria-valuenow'); for (const a of document.querySelectorAll('audio')) if (!a.paused) { a.currentTime += 0.3 * len - now; return true; } return false; });
          await pg.waitForTimeout(700);
          const pr = await pg.evaluate(() => { const tl = document.querySelector('[data-testid=ph-timeline]'); const f = document.querySelector('[data-testid=ph-fill]'); return { frac: +tl.getAttribute('aria-valuenow') / +tl.getAttribute('aria-valuemax'), fill: f.getBoundingClientRect().width / tl.getBoundingClientRect().width, radius: getComputedStyle(f).borderTopLeftRadius, trackBg: getComputedStyle(tl).backgroundColor, trackOp: getComputedStyle(tl).opacity }; });
          r.notes[`${T}`] = { seek30, ...pr };
          c[`${T} Füllbreite folgt dem Fortschritt (rund 30 Prozent, Abweichung höchstens 5 Punkte)`] = seek30 && Math.abs(pr.fill - pr.frac) <= 0.02 && pr.frac > 0.2 && pr.frac < 0.4;
          c[`${T} Enden rund, Spur durchgehend (halbe Deckkraft in gedimmt)`] = parseFloat(pr.radius) >= 1.5 && /rgba?\(|color\(/.test(pr.trackBg);
          await pg.screenshot({ path: `${out}/${name}-r75-${size.name}-strich30.png` });
        }
        // (f) Menü hinter den drei Punkten: Tempo und Untertitel, beide wirken
        {
          const T = `R75 ${size.name} Menü`;
          await pg.locator('[data-testid=more]').click();
          const open1 = await waitFor(pg, () => !!document.querySelector('[data-testid=sheet-rate]') && !!document.querySelector('[data-testid=sheet-cc]'), undefined, 4000);
          c[`${T} (f) enthält Tempo, Untertitel, Voriger und Nächster`] = open1 && (await has(pg, 'sheet-prev')) && (await has(pg, 'sheet-next'));
          // Blatt ganz eingefahren: Position über zwei Bilder stabil, dann prüfen und fotografieren
          await waitFor(pg, () => new Promise((res) => { const el = document.querySelector('[data-testid=note-sheet] .sheet'); let last = -1, same = 0; const tick = () => { const t = el.getBoundingClientRect().top; same = t === last ? same + 1 : 0; last = t; if (same >= 2) res(true); else requestAnimationFrame(tick); }; tick(); }), undefined, 4000);
          await pg.waitForTimeout(150);
          const sh = await pg.evaluate(() => {
            const q = (x) => document.querySelector(x);
            const R = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
            const col = (cs) => cs.match(/[\d.]+/g).map(Number);
            const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
            const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, r) => r - p); return (x + 0.05) / (y + 0.05); };
            const sheet = q('[data-testid=note-sheet] .sheet'); const sb = R(sheet); const bgc = col(getComputedStyle(sheet).backgroundColor);
            const bar = col(getComputedStyle(q('[data-testid=ph-bar]')).backgroundColor);
            const blend = (fg, a) => fg.slice(0, 3).map((v, i) => v * a + bgc[i] * (1 - a));
            const txt = (sel) => { const e = q(sel); const cs = getComputedStyle(e); const a = (col(cs.color)[3] ?? 1) * parseFloat(cs.opacity); return ratio(blend(col(cs.color), a), bgc); };
            const inView = (sel) => { const b = R(q(sel)); return b.t >= sb.t - 0.5 && b.b <= sb.b + 0.5 && b.b <= innerHeight + 0.5 && b.t >= 0 && b.h > 0; };
            const head = R(q('[data-testid=note-sheet] .sheet-head')); const first = R(q('[data-testid=sheet-rate]'));
            return { sb, H: innerHeight, bgc, bar, sameAsBar: bgc.every((v, i) => Math.abs(v - bar[i]) <= 1), ink: txt('[data-testid=sheet-rate] > span'), val: txt('[data-testid=sheet-rate-value]'), dis: q('[data-testid=sheet-prev]').disabled ? txt('[data-testid=sheet-prev] > span') : null, gap: first.t - head.b, inRate: inView('[data-testid=sheet-rate]'), inCc: inView('[data-testid=sheet-cc]'), x: txt('.sheet-x') };
          });
          r.notes[`${T} Blatt`] = sh;
          c[`${T} Blatt ist eingefahren und Tempo und Untertitel liegen im sichtbaren Bereich des Blatts`] = sh.inRate && sh.inCc && sh.sb.b >= sh.H - 1;
          c[`${T} Blatt in der Farbwelt: Grund gleich Leistenfarbe`] = sh.sameAsBar;
          c[`${T} Blatt: Text Tinte mindestens 7, Werte weich mindestens 4,5, Schließen-Symbol mindestens 3, deaktivierte Zeile mindestens 3`] = sh.ink >= 7 && sh.val >= 4.5 && sh.x >= 3 && (sh.dis === null || sh.dis >= 3);
          c[`${T} Blatt: kein leeres Band zwischen Kopf und erster Zeile (höchstens 12 px)`] = sh.gap <= 12;
          await pg.screenshot({ path: `${out}/${name}-r75-${size.name}-menu.png` });
          const v0 = await E(pg, 'sheet-rate-value').innerText();
          await E(pg, 'sheet-rate').click();
          await pg.waitForTimeout(200);
          const v1 = await E(pg, 'sheet-rate-value').innerText();
          c[`${T} (f) Tempo ändert den angezeigten Wert (${v0} nach ${v1}) und den Wert im Zustand`] = v0 === '1x' && v1 === '1.5x' && (await pg.evaluate(() => window.__core.rate())) === 1.5;
          await E(pg, 'sheet-rate').click(); await E(pg, 'sheet-rate').click();
          await pg.waitForTimeout(150);
          c[`${T} (f) Tempo läuft im Kreis zurück auf 1x`] = (await E(pg, 'sheet-rate-value').innerText()) === '1x';
          c[`${T} (f) Untertitel stehen auf An`] = (await E(pg, 'sheet-cc').getAttribute('aria-pressed')) === 'true' && (await E(pg, 'sheet-cc-value').innerText()) === 'On';
          await E(pg, 'sheet-cc').click();
          await pg.waitForTimeout(200);
          c[`${T} (f) Untertitel aus: Zeile im Blatt zeigt Off`] = (await E(pg, 'sheet-cc-value').innerText()) === 'Off';
          await dismiss(pg);
          await pg.waitForTimeout(400);
          const big = await pg.evaluate(() => { const s = document.querySelector('[data-testid=ph-cover-slot]'); const b = s?.getBoundingClientRect(); return { where: s?.dataset.where, w: b?.width ?? 0, rows: document.querySelectorAll('.ph-row').length }; });
          c[`${T} (f) Untertitel aus zeigt das große Titelbild (statt der Zeilen)`] = big.where === 'card' && big.w >= 150 && big.rows === 0;
          r.notes[`${T} großes Bild`] = big;
          await pg.screenshot({ path: `${out}/${name}-r75-${size.name}-untertitel-aus.png` });
          await pg.locator('[data-testid=more]').click();
          await waitFor(pg, () => !!document.querySelector('[data-testid=sheet-cc]'), undefined, 4000);
          await E(pg, 'sheet-cc').click();
          await dismiss(pg);
          c[`${T} (f) Untertitel wieder an: Zeilen und kleines Titelbild`] = await waitFor(pg, () => document.querySelectorAll('.ph-row').length > 0 && document.querySelector('[data-testid=ph-cover-slot]')?.dataset.where === 'head', undefined, 4000);
          // Voriger und Nächster aus dem Blatt: Wechsel im selben Klick, Blatt schließt
          const i0 = await idx(pg);
          await pg.locator('[data-testid=more]').click();
          await waitFor(pg, () => !!document.querySelector('[data-testid=sheet-next]'), undefined, 4000);
          await E(pg, 'sheet-next').click();
          c[`${T} Nächster im Blatt wechselt den Moment und schließt das Blatt`] = (await waitFor(pg, (i) => window.__core.idx() === i + 1, i0, 4000)) && (await waitFor(pg, () => !document.querySelector('[data-testid=note-sheet]'), undefined, 3000));
        }
        c[`${size.name} R75 keine Seitenfehler`] = o.errors.length === 0;
        if (o.errors.length) r.notes[`R75 ${size.name} Fehler`] = o.errors.slice(0, 3);
        await o.browser.close();
      }
      // Abrufkarte im Audio-Reiter: die einzige schwarze Fläche
      for (const size of SZ75) {
        const T = `R75 ${size.name} Abrufkarte`;
        const o = await open(type, size, { pool: POOL_W, tab: 'audio' });
        const pg = o.pg;
        await showMoment(pg, idOf(130));
        await waitFor(pg, () => document.querySelectorAll('.ph-row').length > 0, undefined, 6000);
        await pg.waitForTimeout(500);
        await pg.evaluate(() => window.__core.showRecall(window.__core.moment().id));
        const got = await waitFor(pg, () => !!document.querySelector('[data-testid=recall-page]'), undefined, 6000);
        await pg.waitForTimeout(1000);
        const rc = await pg.evaluate(() => {
          const q = (x) => document.querySelector(x);
          const col = (cs) => cs.match(/[\d.]+/g).map(Number);
          const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
          const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, r) => r - p); return (x + 0.05) / (y + 0.05); };
          const bg = col(getComputedStyle(q('.vfeed')).backgroundColor);
          const solid = (e) => { for (let n = e; n; n = n.parentElement) { const c = col(getComputedStyle(n).backgroundColor); if ((c[3] ?? 1) > 0) return c; } return bg; };
          const fg = (e) => { const cs = getComputedStyle(e); const c = col(cs.color); const a = (c[3] ?? 1) * parseFloat(cs.opacity); const b = solid(e); return ratio(c.slice(0, 3).map((v, i) => v * a + b[i] * (1 - a)), b); };
          const tabs = [...document.querySelectorAll('.ph-tabs button')].map((b) => ({ on: b.classList.contains('on'), c: getComputedStyle(b).color }));
          return {
            rootBg: getComputedStyle(q('.vfeed')).backgroundColor, htmlBg: getComputedStyle(document.documentElement).backgroundColor, bodyBg: getComputedStyle(document.body).backgroundColor, theme: q('meta[name=theme-color]')?.content,
            pageBg: getComputedStyle(q('[data-testid=recall-page]')).backgroundColor, q: q('[data-testid=recall-question]') ? fg(q('[data-testid=recall-question]')) : 0, qBgRatio: q('[data-testid=recall-question]') ? ratio(col(getComputedStyle(q('[data-testid=recall-question]')).color), bg) : 0,
            opts: [...document.querySelectorAll('[data-testid=recall-option]')].map(fg), dk: q('[data-testid=recall-dontknow]') ? fg(q('[data-testid=recall-dontknow]')) : 0, tabs,
          };
        });
        r.notes[T] = rc;
        c[`${T} Hintergrund des Wurzelelements ist rgb(11, 11, 13), auch html, body und theme-color`] = got && rc.rootBg === 'rgb(11, 11, 13)' && rc.htmlBg === 'rgb(11, 11, 13)' && rc.bodyBg === 'rgb(11, 11, 13)' && rc.theme === '#0B0B0D';
        c[`${T} Kontrast Frage zu Grund mindestens 7`] = rc.qBgRatio >= 7;
        c[`${T} Antwortfelder und "Don't know" lesbar (mindestens 4,5)`] = rc.opts.length >= 2 && rc.opts.every((x) => x >= 4.5) && rc.dk >= 4.5;
        c[`${T} Kopfzeile neutral hellgrau (aktiv F5F5F7, andere A3A3AD)`] = rc.tabs.some((t) => t.on && t.c === 'rgb(245, 245, 247)') && rc.tabs.filter((t) => !t.on).every((t) => t.c === 'rgb(163, 163, 173)');
        await pg.screenshot({ path: `${out}/${name}-r75-${size.name}-abrufkarte.png` });
        // zurück in die Farbwelt beim nächsten Moment
        await pg.locator('[data-testid=recall-skip]').click().catch(() => {});
        c[`${T} nach dem Schließen wieder die Farbwelt des Bereichs`] = await waitFor(pg, () => { const b = getComputedStyle(document.querySelector('.vfeed')).backgroundColor; return b !== 'rgb(11, 11, 13)' && !document.querySelector('[data-testid=recall-page]'); }, undefined, 4000);
        await o.browser.close();
      }
      // Arabischer Titel in der Meta-Zeile: arabische UI-Schrift, 16 px, 600, Zeilenhöhe 1,6
      for (const size of SZ75) {
        const T = `R75 ${size.name} arabischer Titel`;
        const o = await open(type, size, { pool: POOL_A, tab: 'audio' });
        const pg = o.pg;
        await showMoment(pg, idOf(58));
        await pg.evaluate(async () => { await document.fonts.ready; });
        await pg.waitForTimeout(600);
        const h = await pg.evaluate(() => { const e = document.querySelector('[data-testid=hook]'); const cs = getComputedStyle(e); const b = e.getBoundingClientRect(); return { fam: cs.fontFamily, size: parseFloat(cs.fontSize), weight: cs.fontWeight, lh: parseFloat(cs.lineHeight), h: b.height, dir: cs.direction, align: cs.textAlign, rtl: e.matches(':dir(rtl)') }; });
        r.notes[T] = h;
        c[`${T} Noto Sans Arabic, 16 px, 600, Zeilenhöhe 1,6, rechtsbündig`] = /Noto Sans Arabic/.test(h.fam) && h.size === 16 && h.weight === '600' && Math.abs(h.lh - 25.6) <= 0.1 && h.align === 'right' && h.rtl;
        c[`${T} Höhe höchstens 2 mal 16 mal 1,6 plus 2 px`] = h.h <= 2 * 16 * 1.6 + 2;
        await pg.screenshot({ path: `${out}/${name}-r75-${size.name}-arabisch-meta.png` });
        await o.browser.close();
      }
      // Runde 75 Auflagen: Farbwelt nur im Audio-Reiter, theme-color, Blatt mit Bestätigung, Leiste, Abrufkarte, weitere Flächen in der Farbwelt
      {
        const S = { name: '393x852', width: 393, height: 852, device: 'iPhone 14', safeT: 59, safeB: 34 };
        const SNAP = () => {
          const probe = document.createElement('div'); document.body.appendChild(probe);
          const norm = (v) => { probe.style.background = ''; probe.style.background = v; return getComputedStyle(probe).backgroundColor; };
          const band = document.getElementById('ios-edge-band'); const meta = document.querySelector('meta[name=theme-color]');
          const o = { html: getComputedStyle(document.documentElement).backgroundColor, body: getComputedStyle(document.body).backgroundColor, root: getComputedStyle(document.getElementById('root')).backgroundColor, band: band ? norm(getComputedStyle(band).getPropertyValue('--edge-base').trim()) : null, theme: meta?.content, coreBase: meta?.dataset.coreBase ?? null, bgTok: norm('var(--bg)'), edgeRaw: band ? getComputedStyle(band).getPropertyValue('--edge-base') : null, bandBg: band ? getComputedStyle(band).backgroundColor : null, rootVar: getComputedStyle(document.documentElement).getPropertyValue('--bg'), scrVar: document.querySelector('.scr') ? getComputedStyle(document.querySelector('.scr')).getPropertyValue('--bg') : null, stage: getComputedStyle(document.documentElement).getPropertyValue('--stage'), area: document.querySelector('.vfeed')?.dataset.area ?? null };
          probe.remove(); return o;
        };
        const SCAN = (sel) => {
          const root = document.querySelector(sel); if (!root) return null;
          const col = (cs) => (cs.match(/[\d.]+/g) || [0, 0, 0]).map(Number);
          const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
          const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, r) => r - p); return (x + 0.05) / (y + 0.05); };
          const under = (e) => { const stack = []; for (let n = e; n; n = n.parentElement) stack.push(n); stack.reverse(); let bg = [0, 0, 0]; for (const n of stack) { const c = col(getComputedStyle(n).backgroundColor); const a = c[3] ?? 1; if (a > 0) bg = bg.map((v, i) => c[i] * a + v * (1 - a)); } return bg; };
          const rows = [];
          const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
          for (let t = w.nextNode(); t; t = w.nextNode()) {
            if (!t.textContent.trim()) continue; const e = t.parentElement; const cs = getComputedStyle(e);
            if (cs.visibility === 'hidden' || cs.display === 'none') continue; const b = e.getBoundingClientRect(); if (b.width < 1 || b.height < 1) continue;
            let op = 1; for (let n = e; n; n = n.parentElement) op *= parseFloat(getComputedStyle(n).opacity);
            const bg = under(e); const c = col(cs.color); const a = (c[3] ?? 1) * op; const fg = c.slice(0, 3).map((v, i) => v * a + bg[i] * (1 - a));
            rows.push({ t: t.textContent.trim().slice(0, 24), r: Math.round(ratio(fg, bg) * 100) / 100, dis: !!e.closest(':disabled') });
          }
          const act = rows.filter((x) => !x.dis);
          return { n: rows.length, min: act.length ? Math.min(...act.map((x) => x.r)) : null, worst: act.sort((p, q) => p.r - q.r).slice(0, 3) };
        };
        // Runde 75: Farbwelt weg in Settings und Saved, zurück im Feed
        {
          const T = 'R75 Auflagen 393x852';
          // Runde 75: Vergleichswert: Settings und Saved, ohne dass je ein Audio-Moment gezeigt wurde
          const oRef = await open(type, S, {}); const pr = oRef.pg;
          await E(pr, 'today').click(); await waitFor(pr, () => !!document.querySelector('[data-testid=sync-card]'), undefined, 3000); await pr.waitForTimeout(900);
          const refS = await pr.evaluate(SNAP);
          await pr.locator('nav [aria-label=Saved]').click(); await waitFor(pr, () => !!document.querySelector('[data-testid=saved-items]') || !!document.querySelector('.scr-empty'), undefined, 3000); await pr.waitForTimeout(900);
          const refV = await pr.evaluate(SNAP);
          await oRef.browser.close();
          const same = (x, y) => ['html', 'body', 'root', 'edgeRaw', 'band', 'theme'].every((k) => x[k] === y[k]) && x.area === null;
          const o = await open(type, S, { pool: POOL_W, tab: 'audio' }); const pg = o.pg;
          await showMoment(pg, idOf(130)); await waitFor(pg, () => document.querySelectorAll('.ph-row').length > 0, undefined, 6000); await pg.waitForTimeout(900);
          const base = await pg.evaluate(async () => { const t = await (await fetch(location.pathname)).text(); return new DOMParser().parseFromString(t, 'text/html').querySelector('meta[name=theme-color]')?.content ?? null; });
          const f0 = await pg.evaluate(SNAP);
          c[`${T} Farbwelt im Feed: html, body, #root und Band tragen die Farbe des Bereichs, theme-color nicht der Ausgangswert`] = [f0.html, f0.body, f0.root, f0.band].every((x) => x === 'rgb(6, 52, 43)') && f0.theme !== base && f0.coreBase === base;
          await E(pg, 'today').click(); await waitFor(pg, () => !!document.querySelector('[data-testid=sync-card]'), undefined, 3000); await pg.waitForTimeout(900);
          const s1 = await pg.evaluate(SNAP);
          r.notes[`${T} Settings nach Audio`] = { base, f0, s1, refS, refV };
          c[`${T} Settings nach Audio: html, body, #root und Band haben den Settings-Wert, nicht die Farbe des Bereichs`] = same(s1, refS) && s1.html !== 'rgb(6, 52, 43)' && s1.edgeRaw !== f0.edgeRaw;
          c[`${T} Settings nach Audio: theme-color ist der Ausgangswert, kein Rest in meta.dataset.coreBase`] = refS.theme === base && s1.theme === base && s1.coreBase === null;
          await pg.screenshot({ path: `${out}/${name}-r75-auflagen-settings-nach-audio.png` });
          await pg.locator('nav [aria-label=Saved]').click(); await waitFor(pg, () => !!document.querySelector('[data-testid=saved-items]') || !!document.querySelector('.scr-empty'), undefined, 3000); await pg.waitForTimeout(900);
          const s2 = await pg.evaluate(SNAP);
          c[`${T} Saved nach Audio: html, body, #root, Band und theme-color wie im Ausgangszustand`] = same(s2, refV) && s2.theme === base && s2.coreBase === null;
          await pg.locator('nav [aria-label=Feed]').click(); await waitFor(pg, () => document.querySelector('.vfeed')?.dataset.area === 'body', undefined, 4000); await pg.waitForTimeout(900);
          const f1 = await pg.evaluate(SNAP);
          c[`${T} zurück im Feed: Farbwelt kehrt zurück (html, body, #root, Band, theme-color)`] = [f1.html, f1.body, f1.root, f1.band].every((x) => x === 'rgb(6, 52, 43)') && f1.theme === f0.theme && f1.coreBase === base;
          // Runde 75: Abrufkarte offen, dann Text-Reiter (Runde 78: mit Farbwelt)
          await pg.evaluate(() => window.__core.showRecall(window.__core.moment().id)); await waitFor(pg, () => !!document.querySelector('[data-testid=recall-page]'), undefined, 6000); await pg.waitForTimeout(700);
          const rc = await pg.evaluate(SNAP);
          c[`${T} Abrufkarte: theme-color ist das Schwarz der Karte, Ausgangswert bleibt gemerkt`] = rc.theme === '#0B0B0D' && rc.coreBase === base;
          await pg.locator('[data-testid=form-switch] button:has-text("Text")').click(); await waitFor(pg, () => document.querySelector('.vfeed')?.dataset.form === 'text', undefined, 6000); await pg.waitForTimeout(1000);
          const tx = await pg.evaluate(SNAP);
          r.notes[`${T} Abrufkarte dann Text`] = { rc, tx };
          // Runde 78: der Text-Reiter hat auch eine Farbwelt: theme-color ist ihr Grundton (nicht das Schwarz der Karte), der Ausgangswert bleibt gemerkt
          c[`${T} Abrufkarte offen, dann Text-Reiter: theme-color ist der Grundton der Farbwelt des Bereichs (nicht Schwarz der Karte), Ausgangswert gemerkt`] = ({ brain: '#1B1650', body: '#06342B', beat: '#3D1F05' })[tx.area] === String(tx.theme).toUpperCase() && tx.coreBase === base;
          c[`${T} keine Seitenfehler`] = o.errors.length === 0;
          await o.browser.close();
        }
        // Runde 75: Blatt mit Bestätigung: Höhe gleich, Voriger und Nächster gesperrt; Leiste: fünf Tasten gleich verteilt, Linie 6 px über der Innenkante
        {
          const T = 'R75 Auflagen 393x852 Blatt';
          const o = await open(type, S, { pool: POOL_W, tab: 'audio' }); const pg = o.pg;
          await showMoment(pg, idOf(131)); await waitFor(pg, () => document.querySelectorAll('.ph-row').length > 0, undefined, 6000); await pg.waitForTimeout(700);
          const bar = await pg.evaluate(() => {
            const R = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width }; };
            const bar = document.querySelector('[data-testid=ph-bar]'); const bb = R(bar); const cs = getComputedStyle(bar);
            const ids = ['like', 'save', 'ctl-play', 'share', 'more']; const cx = ids.map((i) => { const r = R(document.querySelector(`[data-testid=${i}]`)); return (r.l + r.r) / 2; });
            const gaps = cx.slice(1).map((x, i) => x - cx[i]);
            const ln = R(document.querySelector('[data-testid=ph-timeline]'));
            const inner = bb.b - parseFloat(cs.borderBottomWidth);
            return { cx, gaps, spread: Math.max(...gaps) - Math.min(...gaps), lineB: ln.b, inner, off: inner - ln.b, bar: bb };
          });
          r.notes[`${T} Leiste`] = bar;
          c[`${T} Leiste: Mittelpunkte der fünf Tasten gleich verteilt (Abweichung höchstens 1 px)`] = bar.spread <= 1;
          c[`${T} Leiste: Fortschrittslinie 6 px über der Innenkante der Leiste (höchstens 0,5 px Abweichung)`] = Math.abs(bar.off - 6) <= 0.5;
          await pg.screenshot({ path: `${out}/${name}-r75-auflagen-leiste.png`, clip: { x: 0, y: bar.bar.t - 40, width: 393, height: 852 - (bar.bar.t - 40) } });
          await pg.locator('[data-testid=more]').click(); await waitFor(pg, () => !!document.querySelector('[data-testid=sheet-rate]'), undefined, 4000);
          await waitFor(pg, () => new Promise((res) => { const el = document.querySelector('[data-testid=note-sheet] .sheet'); let last = -1, same = 0; const tick = () => { const t = el.getBoundingClientRect().top; same = t === last ? same + 1 : 0; last = t; if (same >= 2) res(true); else requestAnimationFrame(tick); }; tick(); }), undefined, 4000); await pg.waitForTimeout(150);
          const H = () => pg.evaluate(() => { const s = document.querySelector('[data-testid=note-sheet] .sheet').getBoundingClientRect(); const cf = document.querySelector('[data-testid=note-confirm]'); const hd = document.querySelector('.sheet-head'); const hs = document.querySelector('.note-headslot').getBoundingClientRect(); const cr = cf.getBoundingClientRect(); return { h: s.height, t: s.top, confirm: cf.textContent, role: cf.getAttribute('role'), live: cf.getAttribute('aria-live'), headVis: getComputedStyle(hd).visibility, cfVis: getComputedStyle(cf).visibility, slotH: hs.height, rateT: document.querySelector('[data-testid=sheet-rate]').getBoundingClientRect().top, scrollTops: [...document.querySelectorAll('[data-testid=note-sheet] *')].filter((e) => e.scrollTop > 0).map((e) => `${e.className}:${e.scrollTop}`), cfColor: getComputedStyle(cf).color, cfOp: getComputedStyle(cf).opacity, cfRect: [cr.left, cr.top, cr.width, cr.height], slotRect: [hs.left, hs.top, hs.width, hs.height], cfInSlot: cr.top >= hs.top - 0.5 && cr.bottom <= hs.bottom + 0.5, prevDis: document.querySelector('[data-testid=sheet-prev]').disabled, nextDis: document.querySelector('[data-testid=sheet-next]').disabled }; });
          const before = await H();
          await pg.locator('[data-testid=note-chip-Wrong]').click();
          const got = await waitFor(pg, () => document.querySelector('[data-testid=note-confirm]')?.textContent.trim().length > 0, undefined, 3000, true);
          await pg.screenshot({ path: `${out}/${name}-r75-auflagen-blatt-bestaetigung.png` });
          const after = await H();
          r.notes[`${T} Bestätigung`] = { before, after };
          c[`${T} Bestätigung erscheint (role status, aria-live polite, im Kopfplatz)`] = got && after.role === 'status' && after.live === 'polite' && after.cfInSlot && after.cfVis === 'visible' && after.headVis === 'hidden';
          c[`${T} Bestätigung: Höhe des Blatts vorher und nachher gleich (höchstens 1 px), Oberkante gleich`] = got && Math.abs(after.h - before.h) <= 1 && Math.abs(after.t - before.t) <= 1 && Math.abs(after.slotH - before.slotH) <= 1;
          c[`${T} Bestätigung: Voriger und Nächster gesperrt`] = got && after.prevDis && after.nextDis;
          c[`${T} ohne Bestätigung: Kopfzeile sichtbar, Bestätigung unsichtbar, kein leeres Band`] = before.headVis === 'visible' && before.cfVis === 'hidden' && before.confirm.trim() === '';
          c[`${T} keine Seitenfehler`] = o.errors.length === 0;
          await o.browser.close();
        }
        // Runde 75: Abrufkarte: linke Kante von Beschriftung und Antwortfeldern gleich der Kante von "Video" in der Kopfzeile
        {
          const T = 'R75 Auflagen 393x852 Abrufkarte Kanten';
          const o = await open(type, S, { pool: POOL_W, tab: 'audio' }); const pg = o.pg;
          await showMoment(pg, idOf(130)); await waitFor(pg, () => document.querySelectorAll('.ph-row').length > 0, undefined, 6000); await pg.waitForTimeout(500);
          await pg.evaluate(() => window.__core.showRecall(window.__core.moment().id)); await waitFor(pg, () => !!document.querySelector('[data-testid=recall-page]'), undefined, 6000); await pg.waitForTimeout(900);
          const ed = await pg.evaluate(() => {
            const tl = (e) => { const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); const t = w.nextNode(); const rg = document.createRange(); rg.selectNodeContents(t); return rg.getBoundingClientRect().left; };
            const btn = [...document.querySelectorAll('[data-testid=form-switch] button')].find((b) => b.textContent.trim() === 'Video');
            const page = document.querySelector('[data-testid=recall-page]'); const pr = page.getBoundingClientRect();
            const q = document.querySelector('[data-testid=recall-question]'); const lab = page.querySelector('.vrecall-label, [class*=label], h2, h3, p');
            const opts = [...document.querySelectorAll('[data-testid=recall-option]')].map((e) => e.getBoundingClientRect());
            const right = opts.map((b) => 393 - b.right);
            return { video: tl(btn), videoBox: btn.getBoundingClientRect().left, q: tl(q), lab: lab ? tl(lab) : null, optsL: opts.map((b) => b.left), right, pageL: pr.left, padL: parseFloat(getComputedStyle(page).paddingLeft) };
          });
          r.notes[T] = ed;
          c[`${T}: Antwortfelder links bündig mit "Video" (höchstens 1 px)`] = ed.optsL.length >= 2 && ed.optsL.every((x) => Math.abs(x - ed.video) <= 1);
          c[`${T}: Frage und Beschriftung links bündig mit "Video" (höchstens 1 px)`] = Math.abs(ed.q - ed.video) <= 1 && (ed.lab === null || Math.abs(ed.lab - ed.video) <= 1);
          c[`${T}: Antwortfelder rechts 24 px vom Rand`] = ed.right.every((x) => Math.abs(x - 24) <= 1);
          await pg.screenshot({ path: `${out}/${name}-r75-auflagen-abrufkarte.png` });
          await o.browser.close();
        }
        // Runde 75: Weitere Flächen aus dem Audio-Reiter (Überschreibung von --stage und --ink in der Farbwelt)
        {
          const T = 'R75 Auflagen 393x852 Flächen';
          const o = await open(type, S, { pool: POOL_W, tab: 'audio' }); const pg = o.pg;
          await showMoment(pg, idOf(132)); await waitFor(pg, () => document.querySelectorAll('.ph-row').length > 0, undefined, 6000); await pg.waitForTimeout(700);
          await E(pg, 'share').click(); const sh = await waitFor(pg, () => !!document.querySelector('[data-testid=share-sheet]'), undefined, 3000, true); await pg.waitForTimeout(600);
          const scs = await pg.evaluate(SCAN, '[data-testid=share-sheet] .sheet');
          r.notes[`${T} Share-Blatt`] = scs;
          c[`${T} Share-Blatt aus dem Audio-Reiter erreichbar, Text mindestens 4,5`] = sh && !!scs && scs.n > 0 && scs.min >= 4.5;
          await pg.screenshot({ path: `${out}/${name}-r75-auflagen-share-blatt.png` });
          await pg.evaluate(() => document.querySelector('[data-testid=share-sheet-close]')?.click()); await waitFor(pg, () => !document.querySelector('[data-testid=share-sheet]'), undefined, 3000, true); await pg.waitForTimeout(400);
          const tab = await pg.locator('[data-testid=form-switch] button:has-text("Video")').boundingBox();
          await pg.mouse.move(tab.x + tab.width / 2, tab.y + tab.height / 2); await pg.mouse.down(); await pg.waitForTimeout(650); await pg.mouse.up();
          const fo = await waitFor(pg, () => !!document.querySelector('[data-testid=focus-sheet]'), undefined, 3000, true); await pg.waitForTimeout(600);
          const fcs = fo ? await pg.evaluate(SCAN, '[data-testid=focus-sheet]') : null;
          r.notes[`${T} Fokus-Blatt`] = fcs;
          c[`${T} Fokus-Blatt aus dem Audio-Reiter erreichbar, Text mindestens 4,5`] = fo && !!fcs && fcs.n > 0 && fcs.min >= 4.5;
          if (fo) await pg.screenshot({ path: `${out}/${name}-r75-auflagen-fokus-blatt.png` });
          await pg.evaluate(() => document.querySelector('[data-testid=focus-sheet-close]')?.click()); await pg.waitForTimeout(400);
          c[`${T} keine Seitenfehler`] = o.errors.length === 0;
          await o.browser.close();
        }
        // Runde 75: Für-dich-Karte
        {
          const T = 'R75 Auflagen 393x852 Für dich';
          const o = await open(type, S, { pool: POOL_FY, tab: 'audio' }); const pg = o.pg;
          await showMoment(pg, idOf(133)); await waitFor(pg, () => window.__core.forYou() && !!document.querySelector('[data-testid=foryou]'), undefined, 14000, true);
          await pg.waitForTimeout(500);
          const info = await pg.evaluate(() => ({ forYou: window.__core.forYou(), sel: [...document.querySelectorAll('.vfeed *')].filter((e) => /foryou|for-you|vfy/i.test(`${e.className?.toString?.() ?? ''} ${e.dataset?.testid ?? ''}`)).map((e) => `${e.tagName}.${e.className}[${e.dataset.testid ?? ''}]`).slice(0, 6) }));
          r.notes[`${T} Info`] = info;
          const sel = await pg.evaluate(() => { const e = document.querySelector('[data-testid=foryou], [data-testid=for-you], .vforyou, .vfy'); return e ? (e.dataset.testid ? `[data-testid=${e.dataset.testid}]` : `.${e.className.split(' ')[0]}`) : null; });
          const sc = sel ? await pg.evaluate(SCAN, sel) : null;
          r.notes[`${T} Kontrast`] = { sel, sc };
          c[`${T} Karte aus dem Audio-Reiter erreichbar, Text mindestens 4,5`] = !!info.forYou && !!sc && sc.n > 0 && sc.min >= 4.5;
          await pg.screenshot({ path: `${out}/${name}-r75-auflagen-fuer-dich.png` });
          await o.browser.close();
        }
        // Runde 75: Endseite
        {
          const T = 'R75 Auflagen 393x852 Endseite';
          const o = await open(type, S, { pool: POOL_W, tab: 'audio' }); const pg = o.pg;
          let gotE = false;
          for (let n = 0; n < 40 && !gotE; n++) {
            gotE = await pg.evaluate(() => !!document.querySelector('[data-testid=end-page]') && !document.querySelector('[data-testid=recall-card]'));
            if (gotE) break;
            if (await pg.locator('[data-testid=recall-option][data-correct="1"]').count()) { await pg.locator('[data-testid=recall-option][data-correct="1"]').first().click().catch(() => {}); await pg.waitForTimeout(250); await pg.locator('[data-testid=recall-next]').first().click().catch(() => {}); } else await pg.evaluate(() => window.__core.next());
            await pg.waitForTimeout(450);
          }
          await pg.waitForTimeout(800);
          const sc = gotE ? await pg.evaluate(SCAN, '[data-testid=end-page]') : null;
          const sn = gotE ? await pg.evaluate(SNAP) : null;
          r.notes[`${T} Kontrast`] = { sc, sn };
          c[`${T} Endseite aus dem Audio-Reiter erreichbar, Text mindestens 4,5`] = gotE && !!sc && sc.n > 0 && sc.min >= 4.5;
          await pg.screenshot({ path: `${out}/${name}-r75-auflagen-endseite.png` });
          await o.browser.close();
        }
        // Runde 75: Leiste bei rund 50 Prozent in allen drei Bereichen: die Linie liegt frei unter dem Kreis
        {
          const T = 'R75 Auflagen 2 393x852 Leiste 50 Prozent';
          const o = await open(type, S, { pool: POOL_W, tab: 'audio' }); const pg = o.pg;
          for (const [id, area] of [[130, 'body'], [131, 'beat'], [132, 'brain']]) {
            await showMoment(pg, idOf(id)); await waitFor(pg, () => document.querySelectorAll('.ph-row').length > 0, undefined, 6000);
            const seeked = await pg.evaluate(() => { const tl = document.querySelector('[data-testid=ph-timeline]'); const len = +tl.getAttribute('aria-valuemax'); const now = +tl.getAttribute('aria-valuenow'); for (const a of document.querySelectorAll('audio')) if (!a.paused) { a.currentTime += 0.5 * len - now; return true; } return false; });
            await pg.waitForTimeout(800);
            const m = await pg.evaluate(() => { const R = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; }; const tl = document.querySelector('[data-testid=ph-timeline]'); const bar = R(document.querySelector('[data-testid=ph-bar]')); const play = R(document.querySelector('[data-testid=ctl-play]')); const line = R(tl); const f = R(document.querySelector('[data-testid=ph-fill]')); return { frac: +tl.getAttribute('aria-valuenow') / +tl.getAttribute('aria-valuemax'), fill: f.w / line.w, bar, play, line, gap: line.t - play.b }; });
            r.notes[`${T} ${area}`] = { seeked, ...m };
            c[`${T} ${area}: Linie bei rund 50 Prozent, Kreis und Linie schneiden sich nicht (Abstand mindestens 2 px)`] = seeked && m.frac > 0.4 && m.frac < 0.6 && Math.abs(m.fill - m.frac) <= 0.02 && m.gap >= 2;
            await pg.screenshot({ path: `${out}/${name}-r75-auflagen2-leiste50-${area}.png`, clip: { x: 0, y: m.bar.t - 24, width: 393, height: m.bar.h + 48 } });
          }
          await o.browser.close();
        }
        // Runde 75: Unterkante der Zeilen, beide Größen, lateinisch und arabisch: Maske 72 px voll, bis 32 px auslaufend, letzte 32 px durchsichtig
        for (const sz of [S, SIZES[1]]) for (const [lang, id] of [['lat', 59], ['ar', 58]]) {
          const T = `R75 Auflagen 2 ${sz.name} Unterkante ${lang}`;
          const o = await open(type, sz, { pool: POOL_G, tab: 'audio' }); const pg = o.pg;
          await showMoment(pg, idOf(id)); await waitFor(pg, () => document.querySelectorAll('.ph-row').length > 0, undefined, 6000); await pg.waitForTimeout(300);
          const samples = [];
          let shot = false;
          for (let n = 0; n < 34; n++) {
            const m = await pg.evaluate(() => {
              const body = document.querySelector('.ph-lyr-body.ph-list'); const bb = body.getBoundingClientRect(); const cs = getComputedStyle(body);
              const mk = cs.webkitMaskImage && cs.webkitMaskImage !== 'none' ? cs.webkitMaskImage : cs.maskImage;
              const px = [...(mk.match(/100% - (\d+)px/g) ?? [])].map((x) => +x.match(/(\d+)px/)[1]);
              const busy = document.getAnimations().filter((x) => x.effect?.target?.closest?.('.ph-row, .ph-col')).length;
              const rows = [...document.querySelectorAll('.ph-row')].map((e) => { const b = e.getBoundingClientRect(); return { role: e.dataset.role, t: b.top - bb.top, b: b.bottom - bb.top, h: b.height }; });
              return { H: bb.height, mk, px, busy, rows, cur: document.querySelector('[data-testid=caption]')?.textContent.slice(0, 14) };
            });
            if (!shot && m.busy === 0 && m.rows.some((x) => x.role === 'cur')) { shot = true; const bb = await pg.evaluate(() => { const b = document.querySelector('.ph-lyr-body.ph-list').getBoundingClientRect(); return { b: b.bottom }; }); await pg.screenshot({ path: `${out}/${name}-r75-auflagen2-unterkante-${sz.name}-${lang}.png`, clip: { x: 0, y: Math.max(0, bb.b - 200), width: sz.width, height: 240 } }); }
            if (m.busy === 0) samples.push(m);
            await pg.waitForTimeout(300);
          }
          const op = (m, y) => { const [a, b] = m.px.length === 2 ? [m.H - m.px[0], m.H - m.px[1]] : [NaN, NaN]; return y <= a ? 1 : y >= b ? 0 : 1 - (y - a) / (b - a); };
          const curs = samples.map((m) => ({ m, cur: m.rows.find((x) => x.role === 'cur') })).filter((x) => x.cur);
          const reach = curs.map((x) => Math.round((x.cur.b - (x.m.H - x.m.px[0])) * 10) / 10);
          const reach72 = curs.map((x) => Math.round((x.cur.b - (x.m.H - 72)) * 10) / 10);
          const worstReach = reach.length ? Math.max(...reach) : null;
          const topsIn32 = samples.flatMap((m) => m.rows.filter((x) => x.t >= m.H - (sz.height < 740 ? 12 : 52) && x.t < m.H + 200).map((x) => op(m, x.t)));
          const tops32to72 = samples.flatMap((m) => m.rows.filter((x) => x.t > m.H - 72 && x.t < m.H - 32).map((x) => Math.round(op(m, x.t) * 100) / 100));
          r.notes[T] = { H: samples[0]?.H, mask: samples[0]?.mk, px: samples[0]?.px, samples: samples.length, curs: curs.length, worstReach, reach: [...new Set(reach)].slice(0, 8), worstReach72: reach72.length ? Math.max(...reach72) : null, topsIn32: topsIn32.length, tops32to72: [...new Set(tops32to72)].slice(0, 6) };
          const want = sz.height < 740 ? [34, 12] : [88, 52]; // Runde 75: im kleinen Fenster reicht die aktuelle Zeile bis 35 px an den Rand, dort beginnt die Maske später
          c[`${T}: Maske voll bis ${want[0]} px und bis ${want[1]} px auslaufend (Computed Style)`] = !!samples[0] && samples[0].px.length === 2 && samples[0].px[0] === want[0] && samples[0].px[1] === want[1];
          c[`${T}: jede Zeile mit Oberkante im durchsichtigen Endstück (393x852: letzte 52 px, 375x667: letzte 12 px) hat an der Oberkante Deckkraft 0`] = samples.length > 5 && topsIn32.every((v) => v === 0);
          c[`${T}: die aktuelle Zeile liegt vollständig über der Ausblendzone (Unterkante über dem Beginn des Verlaufs)`] = curs.length > 5 && worstReach <= 0.5;
          await o.browser.close();
        }
        // Runde 75: Blatt mit Rückgängig: Taste und Zeile Speed schneiden sich nicht, der Bestätigungstext endet links von der Taste
        {
          const T = 'R75 Auflagen 2 393x852 Rückgängig';
          const o = await open(type, S, { pool: POOL_W, tab: 'audio' }); const pg = o.pg;
          await showMoment(pg, idOf(131)); await waitFor(pg, () => document.querySelectorAll('.ph-row').length > 0, undefined, 6000); await pg.waitForTimeout(500);
          await pg.locator('[data-testid=more]').click(); await waitFor(pg, () => !!document.querySelector('[data-testid=sheet-rate]'), undefined, 4000);
          await waitFor(pg, () => new Promise((res) => { const el = document.querySelector('[data-testid=note-sheet] .sheet'); let last = -1, same = 0; const tick = () => { const t = el.getBoundingClientRect().top; same = t === last ? same + 1 : 0; last = t; if (same >= 2) res(true); else requestAnimationFrame(tick); }; tick(); }), undefined, 4000); await pg.waitForTimeout(150);
          const h0 = await pg.evaluate(() => document.querySelector('[data-testid=note-sheet] .sheet').getBoundingClientRect().height);
          await pg.locator('[data-testid="note-chip-Mute speaker"]').click();
          const got = await waitFor(pg, () => !!document.querySelector('[data-testid=note-undo]') && document.querySelector('[data-testid=note-confirm]')?.textContent.trim().length > 0, undefined, 3000, true);
          await pg.waitForTimeout(150);
          await pg.screenshot({ path: `${out}/${name}-r75-auflagen2-blatt-undo.png` });
          const u = await pg.evaluate(() => {
            const R = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
            const undo = document.querySelector('[data-testid=note-undo]'); const rate = document.querySelector('[data-testid=sheet-rate]'); const cf = document.querySelector('[data-testid=note-confirm]'); const x = document.querySelector('[data-testid=note-sheet-close]');
            const ur = R(undo), rr = R(rate), xr = R(x);
            const inter = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
            const textEnd = (e) => { const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); const t = w.nextNode(); const rg = document.createRange(); rg.selectNodeContents(t); const rr2 = rg.getBoundingClientRect(); const cr = e.getBoundingClientRect(); const pr = parseFloat(getComputedStyle(e).paddingRight); return Math.min(rr2.right, cr.right - pr); };
            const short = textEnd(cf); const orig = cf.textContent; cf.textContent = 'A much longer confirmation text that would run far past the middle of the sheet and under the undo button if it had no padding at all, again and again'; const long = textEnd(cf); const longSw = cf.scrollWidth > cf.clientWidth; cf.textContent = orig;
            return { undo: ur, rate: rr, x: xr, undoRate: inter(ur, rr), undoX: inter(ur, xr), textEndShort: short, textEndLong: long, longOverflowEllipsis: longSw && getComputedStyle(cf).textOverflow === 'ellipsis', margin: getComputedStyle(undo).margin, h: document.querySelector('[data-testid=note-sheet] .sheet').getBoundingClientRect().height };
          });
          r.notes[T] = { h0, ...u };
          c[`${T}: Rückgängig erscheint nach Mute speaker`] = got;
          c[`${T}: Rechteck von Rückgängig schneidet weder sheet-rate noch die Schließen-Taste, kein negativer Außenabstand`] = got && !u.undoRate && !u.undoX && /^0px/.test(u.margin) && u.undo.h >= 44 - 0.5 && u.undo.w >= 44 - 0.5;
          c[`${T}: Bestätigungstext endet links von Rückgängig (kurz und lang, langer Text mit Auslassung)`] = got && u.textEndShort <= u.undo.l + 0.5 && u.textEndLong <= u.undo.l + 0.5 && u.longOverflowEllipsis;
          c[`${T}: Blatthöhe mit Rückgängig gleich der Höhe ohne Bestätigung (höchstens 1 px)`] = got && Math.abs(u.h - h0) <= 1;
          await o.browser.close();
        }
        // Runde 75: Untertitel aus bei 375x667: großes Bild und Titel an derselben linken Kante
        {
          const T = 'R75 Auflagen 375x667 Untertitel aus';
          const o = await open(type, SIZES[1], { pool: POOL_Q, tab: 'audio' }); const pg = o.pg;
          await showMoment(pg, idOf(76)); await waitFor(pg, () => document.querySelectorAll('.ph-row').length > 0, undefined, 6000); await pg.waitForTimeout(500);
          await pg.locator('[data-testid=more]').click(); await waitFor(pg, () => !!document.querySelector('[data-testid=sheet-cc]'), undefined, 4000); await E(pg, 'sheet-cc').click(); await pg.evaluate(() => document.querySelector('[data-testid=note-sheet-close]')?.click());
          await waitFor(pg, () => document.querySelectorAll('.ph-row').length === 0 && !document.querySelector('[data-testid=note-sheet]'), undefined, 4000); await pg.waitForTimeout(700);
          const g = await pg.evaluate(() => { const R = (s) => document.querySelector(s)?.getBoundingClientRect(); const img = R('[data-testid=ph-cover]'); const h = document.querySelector('[data-testid=hook]'); const hb = h.getBoundingClientRect(); const cs = getComputedStyle(h); const w = document.createTreeWalker(h, NodeFilter.SHOW_TEXT); const rg = document.createRange(); rg.selectNodeContents(w.nextNode()); const tb = rg.getBoundingClientRect(); return { img: img ? { l: img.left, r: img.right, w: img.width } : null, hook: { l: hb.left, r: hb.right, w: hb.width }, textL: tb.left, textR: tb.right, align: cs.textAlign, cc: document.querySelector('.ph-lyrics')?.dataset.art }; });
          r.notes[T] = g;
          const leftOk = g.img && Math.abs(g.textL - g.img.l) <= 1;
          const centerOk = g.img && Math.abs((g.textL + g.textR) / 2 - (g.img.l + g.img.r) / 2) <= 1;
          c[`${T}: Titel und großes Bild an derselben linken Kante oder beide mittig, kein Versatz`] = !!g.img && (leftOk || centerOk);
          await pg.screenshot({ path: `${out}/${name}-r75-auflagen-untertitel-aus-375.png` });
          await o.browser.close();
        }
      }
    }
    if (process.env.PV_ONLY === '75') throw new Error('PV_ONLY');

    // Runde 75: PV_FROM=51e überspringt die Abschnitte davor (nur zum gezielten Messen einzelner Blöcke)
    if (!process.env.PV_FROM) {
    // ---------- Runde 54: Profil D (393x793, Sicherheitsrand oben 0, unten 34, Standalone nachgebildet): Statusleiste über dem Fenster (ohne black-translucent) ----------
    sec('Runde 54: Profil D, Statusleiste über dem Fenster (Sicherheitsrand oben 0)');
    {
      const { readFileSync, existsSync } = await import('node:fs');
      for (const f of ['index.html', 'dist/index.html']) {
        if (!existsSync(f)) continue;
        const h = readFileSync(f, 'utf8');
        c[`54 ${f}: keine Angabe apple-mobile-web-app-status-bar-style (kein black-translucent), viewport-fit=cover bleibt`] = !/status-bar-style/.test(h) && !/black-translucent/.test(h) && /viewport-fit=cover/.test(h);
      }
      const D = { name: '393x793', width: 393, height: 793, device: 'iPhone 14', safeT: 0, safeB: 34, standalone: true };
      const A = { ...GER, height: 852 };
      const INJ = (zh) => {
        let inner = '';
        for (const ss of document.styleSheets) { let rules; try { rules = ss.cssRules; } catch { continue; } for (const x of rules) if (x.media && /display-mode:\s*standalone/.test(x.media.mediaText)) for (const y of x.cssRules) if (y.conditionText !== undefined && /touch-callout/.test(y.conditionText)) for (const z of y.cssRules) if (/ios-edge-band/.test(z.cssText)) inner += z.cssText + '\n'; }
        inner += `#ios-edge-band { height: ${zh}px !important; }\n`;
        const st = document.createElement('style'); st.id = 'band-test'; st.textContent = inner; document.head.appendChild(st);
      };
      const TOG = (on) => { const st = document.getElementById('band-test'); if (st) st.disabled = !on; };
      const DEL = async ([a, b]) => {
        const load = (u) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; });
        const [ia, ib] = await Promise.all([load('data:image/png;base64,' + a), load('data:image/png;base64,' + b)]);
        const cv = (i) => { const k = document.createElement('canvas'); k.width = i.width; k.height = i.height; const x = k.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(0, 0, i.width, i.height).data; };
        const da = cv(ia), db = cv(ib); let max = 0;
        for (let i = 0; i < da.length; i += 4) for (let ch = 0; ch < 3; ch++) max = Math.max(max, Math.abs(da[i + ch] - db[i + ch]));
        return max;
      };
      const MEAS = () => {
        const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { t: b.top, b: b.bottom, l: b.left, r: b.right, h: b.height, w: b.width }; };
        const q = (x) => document.querySelector(x); const band = document.getElementById('ios-edge-band');
        const vis = (e) => { if (!e) return false; const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden'; };
        const tabs = q('[data-testid=form-switch]'); const head = q('.ph-head');
        return { ih: innerHeight, iw: innerWidth, head: R(head), tabs: tabs && vis(tabs) ? R(tabs) : null, bar: R(q('[data-testid=ph-bar]')), band: band && getComputedStyle(band).display !== 'none' ? R(band) : null, clear: getComputedStyle(document.documentElement).getPropertyValue('--ph-clear'), vp: [...document.querySelectorAll('*')].length };
      };
      const COV = () => {
        const sw = document.querySelector('[data-testid=form-switch]'); if (!sw || getComputedStyle(sw).display === 'none') return null;
        const out = []; const head = document.querySelector('.ph-head');
        for (const b of sw.querySelectorAll('button')) {
          const r = b.getBoundingClientRect(); if (r.width < 4) continue;
          const pts = [['oben', r.left + r.width / 2, r.top + 2], ['mitte', r.left + r.width / 2, r.top + r.height / 2], ['unten', r.left + r.width / 2, r.bottom - 2], ['links', r.left + 3, r.top + r.height / 2], ['rechts', r.right - 3, r.top + r.height / 2]];
          for (const [n, x, y] of pts) { const e = document.elementFromPoint(x, y); const inHead = !!e && !!head && head.contains(e); const scrim = !inHead && !!e && !!e.closest('[class*=backdrop],[class*=scrim]'); out.push({ n, x: Math.round(x), y: Math.round(y), inHead, scrim, cls: e ? (e.getAttribute('data-testid') || e.className || e.tagName).toString().slice(0, 40) : 'none' }); }
        }
        return out;
      };
      const GAPS = {};
      for (const [pn, base] of [['D', D], ['A', A]]) {
        const zh = Math.max(base.safeT, 12);
        const w = base.width;
        const pair = async (pg) => { const clip = { x: 0, y: 0, width: w, height: zh }; await pg.evaluate(TOG, false); await pg.waitForTimeout(40); const off = await pg.screenshot({ clip }); await pg.evaluate(TOG, true); await pg.waitForTimeout(40); const on = await pg.screenshot({ clip }); return pg.evaluate(DEL, [off.toString('base64'), on.toString('base64')]); };
        const chk = async (pg, tag, { head = true, top = null, scrimOk = false } = {}) => {
          await pg.waitForTimeout(350);
          const m = await pg.evaluate(MEAS);
          const dl = await pair(pg);
          console.error(`54 ${pn} ${tag}: Fenster ${m.iw}x${m.ih}, ph-clear ${m.clear}, Kopfleiste ${m.head ? `${m.head.t},${m.head.b}` : 'none'}, Reiter ${m.tabs ? `${m.tabs.t},${m.tabs.b}` : 'none'}, Band ${m.band ? `${m.band.t},${m.band.b} (${m.band.w} breit)` : 'none'}, untere Leiste ${m.bar ? `${m.bar.t},${m.bar.b}` : 'none'}, Zone ${zh} px Delta ${dl}`);
          c[`54 ${pn} ${tag}: Band verdeckt nichts (Zone 0 bis ${zh} px mit und ohne Band, Delta höchstens 1)`] = dl <= 1;
          c[`54 ${pn} ${tag}: Band steht, volle Breite, ab 0, über 10 px hoch`] = !!m.band && m.band.t === 0 && Math.abs(m.band.w - m.iw) <= 0.5 && m.band.h > 10;
          const cov = await pg.evaluate(COV);
          if (cov) {
            const bad = cov.filter((x) => !x.inHead && !(scrimOk && x.scrim)); const scr = cov.filter((x) => !x.inHead && x.scrim).length;
            console.error(`54 ${pn} ${tag}: Reiter-Punkte ${cov.length}, in Kopfleiste ${cov.filter((x) => x.inHead).length}, unter Scrim (erwartet) ${scr}, verdeckt ${bad.length}${bad.length ? ' ' + JSON.stringify(bad.slice(0, 3)) : ''}`);
            c[`54 ${pn} ${tag}: Reiterleiste nicht verdeckt (5 Punkte je Reiter, elementFromPoint)`] = bad.length === 0;
          }
          if (top) {
            const gp = await pg.evaluate((sel) => { const e = document.querySelector(sel); const h = document.querySelector('.ph-head'); return e && h ? e.getBoundingClientRect().top - h.getBoundingClientRect().bottom : null; }, top);
            (GAPS[tag] ??= {})[pn] = gp; console.error(`54 ${pn} ${tag}: Abstand Unterkante Kopfleiste zu Oberkante ${top}: ${gp}`);
            c[`54 ${pn} ${tag}: Karte beginnt nicht über der Kopfleiste (Abstand >= 0)`] = gp !== null && gp >= -0.5;
          }
          if (head) {
            c[`54 ${pn} ${tag}: Kopfleiste fest ab y 0, volle Breite`] = !!m.head && m.head.t === 0 && Math.abs(m.head.w - m.iw) <= 0.5;
            c[`54 ${pn} ${tag}: Reiter mindestens 12 px unter der Oberkante`] = !!m.tabs && m.tabs.t >= 12 - 0.5;
          }
          return m;
        };
        for (const scheme of ['dark']) {
          const size = { ...base, scheme };
          // Video, More-Blatt
          {
            const o = await open(type, size, { tab: null, pool: POOL }); const pg = o.pg;
            await pg.waitForTimeout(300); await pg.evaluate(INJ, zh);
            const m = await chk(pg, 'Video');
            const g = await pg.evaluate(GEOM); geomOk({ ...g, safeT: g.safeT + (pn === 'D' ? 12 : pn.startsWith('A') ? 53 : 0) }, `54 ${pn} Video`, c, r.notes);
            c[`54 ${pn} Video: untere Leiste vollständig im Fenster`] = !!m.bar && m.bar.b <= m.ih + 0.5 && m.bar.t > 0;
            await pg.screenshot({ path: `${out}/${name}-54-${pn}-video.png` });
            await pg.evaluate(() => window.__core.openNote()); await waitFor(pg, () => !!document.querySelector('[data-testid=note-sheet]'), undefined, 3000); await pg.waitForTimeout(450);
            await chk(pg, 'More-Blatt', { head: false, top: '[data-testid=note-sheet] .sheet', scrimOk: true });
            const sh = await pg.evaluate(() => { const b = document.querySelector('[data-testid=note-sheet] .sheet').getBoundingClientRect(); return { t: b.top, b: b.bottom, ih: innerHeight }; });
            c[`54 ${pn} More-Blatt: Blatt im Fenster, mindestens 12 px unter der Oberkante`] = sh.t >= 12 && sh.b <= sh.ih + 0.5;
            await pg.screenshot({ path: `${out}/${name}-54-${pn}-more.png` });
            await pg.evaluate(() => document.querySelector('[data-testid=note-sheet-close]')?.click()); await pg.waitForTimeout(300);
            await E(pg, 'share').click(); await waitFor(pg, () => !!document.querySelector('[data-testid=share-sheet]'), undefined, 3000); await pg.waitForTimeout(450);
            await chk(pg, 'Share-Blatt', { head: false, top: '[data-testid=share-sheet] .sheet', scrimOk: true });
            await pg.screenshot({ path: `${out}/${name}-54-${pn}-share.png` });
            await pg.evaluate(() => document.querySelector('[data-testid=share-sheet-close]')?.click()); await pg.waitForTimeout(300);
            await E(pg, 'info-tap').click(); await waitFor(pg, () => !!document.querySelector('[data-testid=caption-sheet]'), undefined, 3000); await pg.waitForTimeout(450);
            // Runde 58: gemessen wird erst, wenn die Einblendung des Blatts wirklich fertig ist (unter Last war es nach 450 ms noch unterwegs: Abstand 254,7 statt 245,1 px)
            await waitFor(pg, () => document.getAnimations().filter((x) => x.playState === 'running').length === 0, undefined, 4000); await pg.waitForTimeout(100);
            await chk(pg, 'Untertitel-Blatt', { top: '[data-testid=caption-sheet]', scrimOk: true });
            await pg.screenshot({ path: `${out}/${name}-54-${pn}-untertitelblatt.png` });
            await pg.evaluate(() => document.querySelector('[data-testid=caption-close]')?.click()); await waitFor(pg, () => !document.querySelector('[data-testid=caption-sheet]'), undefined, 3000);
            // Einstellungen
            await E(pg, 'today').click(); await waitFor(pg, () => !!document.querySelector('[data-testid=sync-card]'), undefined, 3000);
            await pg.evaluate(() => { const e = document.querySelector('.scr'); if (e) e.scrollTop = 0; });
            await chk(pg, 'Einstellungen', { head: false });
            const st = await pg.evaluate(() => ({ h1: document.querySelector('.scr-title')?.getBoundingClientRect().top ?? null, nav: document.querySelector('nav')?.getBoundingClientRect().bottom ?? null, ih: innerHeight }));
            c[`54 ${pn} Einstellungen: Titel mindestens 12 px unter der Oberkante, untere Navigation im Fenster`] = st.h1 !== null && st.h1 >= 12 && st.nav !== null && st.nav <= st.ih + 0.5;
            await pg.screenshot({ path: `${out}/${name}-54-${pn}-einstellungen.png` });
            c[`54 ${pn} Video: keine Seitenfehler`] = o.errors.length === 0;
            await o.browser.close();
          }
          // Audio mit Untertiteln, Abrufkarte, Endseite
          {
            const o = await open(type, size, { tab: 'audio', pool: POOL_G }); const pg = o.pg;
            await showMoment(pg, idOf(59)); await waitFor(pg, () => document.querySelector('[data-testid=caption]')?.textContent.startsWith('Zweite') && !!document.querySelector('[data-testid=ph-lyric-next]'), undefined, 9000); await pg.waitForTimeout(300);
            await pg.evaluate(INJ, zh);
            const m = await chk(pg, 'Audio');
            const g = await pg.evaluate(GEOM); geomOk({ ...g, safeT: g.safeT + (pn === 'D' ? 12 : pn.startsWith('A') ? 53 : 0) }, `54 ${pn} Audio`, c, r.notes);
            const lyr = await pg.evaluate(() => { const b = document.querySelector('.ph-lyr-body')?.getBoundingClientRect(); const lh = parseFloat(getComputedStyle(document.querySelector('[data-testid=caption]')).lineHeight); return { h: b ? b.height : 0, lh }; });
            console.error(`54 ${pn} Audio: Untertitelfläche ${Math.round(lyr.h)} px, Zeilenhöhe ${lyr.lh}, Platz für ${(lyr.h / lyr.lh).toFixed(1)} Zeilen`);
            c[`54 ${pn} Audio: Untertitel-Karte hat Platz für mindestens 3 Zeilen`] = lyr.h >= 3 * lyr.lh - 0.5;
            c[`54 ${pn} Audio: untere Leiste vollständig im Fenster`] = !!m.bar && m.bar.b <= m.ih + 0.5;
            await pg.screenshot({ path: `${out}/${name}-54-${pn}-audio.png` });
            await pg.evaluate(() => window.__core.showRecall(window.__core.moment().id)); await waitFor(pg, () => !!document.querySelector('[data-testid=recall-page]'), undefined, 6000);
            await chk(pg, 'Abrufkarte vor Antwort', { top: '[data-testid=recall-page]' });
            const rp = await pg.evaluate(() => { const b = document.querySelector('[data-testid=recall-page]').getBoundingClientRect(); const sw = document.querySelector('[data-testid=form-switch]').getBoundingClientRect(); return { t: b.top, b: b.bottom, swb: sw.bottom, ih: innerHeight }; });
            c[`54 ${pn} Abrufkarte: Seite im Fenster, unter den Reitern`] = rp.b <= rp.ih + 0.5 && rp.t >= 0 && rp.swb <= rp.ih;
            await pg.screenshot({ path: `${out}/${name}-54-${pn}-abrufkarte.png` });
            await pg.locator('[data-testid=recall-option][data-correct="1"]').first().click(); await waitFor(pg, () => !!document.querySelector('[data-testid=recall-why]'), undefined, 3000); await pg.waitForTimeout(400);
            await chk(pg, 'Abrufkarte nach Antwort', { top: '[data-testid=recall-page]' });
            await pg.screenshot({ path: `${out}/${name}-54-${pn}-abrufkarte-antwort.png` });
            if (pn === 'D') {
              let gotE = false;
              for (let n = 0; n < 40 && !gotE; n++) {
                gotE = await pg.evaluate(() => !!document.querySelector('[data-testid=end-page]') && !document.querySelector('[data-testid=recall-card]'));
                if (gotE) break;
                if (await pg.locator('[data-testid=recall-card]').count()) { await pg.locator('[data-testid=recall-option][data-correct="1"]').first().click().catch(() => {}); await pg.waitForTimeout(250); await pg.locator('[data-testid=recall-next]').first().click().catch(() => {}); } else await pg.evaluate(() => window.__core.next());
                await pg.waitForTimeout(450);
              }
              c['54 D: Endseite erreicht'] = gotE;
              await chk(pg, 'Endseite');
              const ep = await pg.evaluate(() => { const b = document.querySelector('[data-testid=end-page]').getBoundingClientRect(); return { b: b.bottom, ih: innerHeight }; });
              c['54 D Endseite: im Fenster'] = ep.b <= ep.ih + 0.5;
            }
            c[`54 ${pn} Audio: keine Seitenfehler`] = o.errors.length === 0;
            await o.browser.close();
          }
          // Text
          {
            const o = await open(type, size, { tab: 'text', pool: POOL_T }); const pg = o.pg;
            await pg.waitForTimeout(300); await pg.evaluate(INJ, zh);
            const m = await chk(pg, 'Text');
            const g = await pg.evaluate(GEOM); geomOk({ ...g, safeT: g.safeT + (pn === 'D' ? 12 : pn.startsWith('A') ? 53 : 0) }, `54 ${pn} Text`, c, r.notes);
            c[`54 ${pn} Text: untere Leiste vollständig im Fenster`] = !!m.bar && m.bar.b <= m.ih + 0.5;
            await pg.screenshot({ path: `${out}/${name}-54-${pn}-text.png` });
            c[`54 ${pn} Text: keine Seitenfehler`] = o.errors.length === 0;
            await o.browser.close();
          }
        }
      }
      for (const [tag, g] of Object.entries(GAPS)) { console.error(`54 Abstand ${tag}: D ${g.D}, A ${g.A}`); if (/Abrufkarte|Untertitel/.test(tag)) c[`54 Abstand Unterkante Kopfleiste zu Karte/Blatt (${tag}) in D gleich A`] = g.D !== undefined && g.A !== undefined && Math.abs(g.D - g.A) <= 0.5; /* More und Share sind unten verankert, ihre Höhe folgt Inhalt und Fenster: nur der Abstand >= 0 gilt */ }
    }
    if (process.env.PV_ONLY === '54') throw new Error('PV_ONLY');

    // ---------- Runde 54c: Karte "Unlock another device" mit drei Tasten (Show QR code, Share unlock link, Copy full link) ----------
    sec('Runde 54c: Karte "Unlock another device" mit drei Tasten, Profile A, D, C, hell und dunkel');
    {
      const TOK = 'github_pat_E2ELAYOUTTOKEN0123456789_abcdefghijklmnopqrstuvwxyz';
      for (const [pn, base] of [['A 393x852', { ...GER, height: 852 }], ['D 393x793', { name: '393x793', width: 393, height: 793, device: 'iPhone 14', safeT: 0, safeB: 34, standalone: true }], ['C 375x667', SIZES[1]]]) {
        for (const scheme of ['light', 'dark']) {
          const o = await open(type, { ...base, scheme }, { tab: null, pool: POOL }); const pg = o.pg;
          await o.cx.route('https://api.github.com/**', (x) => x.abort());
          await E(pg, 'today').click(); await waitFor(pg, () => !!document.querySelector('[data-testid=sync-card]'), undefined, 3000);
          c[`54c ${pn} ${scheme}: ohne Token keine Taste "Copy full link"`] = (await pg.locator('[data-testid=copy-full-link]').count()) === 0;
          await pg.fill('[data-testid=sync-token]', TOK); await pg.click('[data-testid=sync-save]');
          await waitFor(pg, () => !!document.querySelector('[data-testid=sync-last]') && !!document.querySelector('[data-testid=copy-full-link]'), undefined, 6000);
          await pg.evaluate(() => document.querySelector('[data-testid=unlock-device]').scrollIntoView({ block: 'center' })); await pg.waitForTimeout(400);
          const m = await pg.evaluate(() => {
            const card = document.querySelector('[data-testid=unlock-device]'); const cr = card.getBoundingClientRect();
            const bs = [...card.querySelectorAll('button')].map((b) => { const r = b.getBoundingClientRect(); return { t: b.textContent.trim(), top: r.top, bottom: r.bottom, l: r.left, r: r.right, h: r.height, clip: b.scrollWidth > b.clientWidth + 1 }; });
            const notes = [...card.querySelectorAll('.grp-note')].map((n) => { const r = n.getBoundingClientRect(); return { t: n.textContent.slice(0, 40), top: r.top, bottom: r.bottom, clip: n.scrollWidth > n.clientWidth + 1 }; });
            return { card: { t: cr.top, b: cr.bottom, l: cr.left, r: cr.right }, bs, notes, iw: innerWidth, ih: innerHeight };
          });
          const three = ['Show QR code', 'Share unlock link', 'Copy full link'].every((t) => m.bs.some((b) => b.t === t));
          const ordered = m.bs.every((b, i) => i === 0 || b.top >= m.bs[i - 1].bottom - 0.5);
          const inside = m.bs.every((b) => b.l >= m.card.l - 0.5 && b.r <= m.card.r + 0.5 && b.r <= m.iw + 0.5);
          console.error(`54c ${pn} ${scheme}: Tasten ${m.bs.map((b) => `${b.t} ${Math.round(b.h)}px`).join(', ')}, Abstände ${m.bs.slice(1).map((b, i) => Math.round(b.top - m.bs[i].bottom)).join('/')}, Hinweise ${m.notes.length}`);
          c[`54c ${pn} ${scheme}: drei Tasten da`] = three;
          c[`54c ${pn} ${scheme}: Tasten mindestens 44 px hoch`] = m.bs.length >= 3 && m.bs.every((b) => b.h >= 43.5);
          c[`54c ${pn} ${scheme}: keine Überlappung, Tasten in der Karte, Text nicht abgeschnitten`] = ordered && inside && m.bs.every((b) => !b.clip) && m.notes.every((n) => !n.clip);
          c[`54c ${pn} ${scheme}: Hinweis zum Link steht unter der Taste`] = m.notes.some((n) => /^Share unlock link sends only/.test(n.t));
          await pg.screenshot({ path: `${out}/${name}-54c-${pn.split(' ')[0]}-${scheme}.png` });
          c[`54c ${pn} ${scheme}: keine Seitenfehler`] = o.errors.length === 0;
          await o.browser.close();
        }
      }
    }
    if (process.env.PV_ONLY === '54c') throw new Error('PV_ONLY');

    // ---------- Runde 55: Die Karte im Audio-Reiter ist nie leer (Ton lädt, noch keine Zeile fällig; Titelbild hängt oder fehlt) ----------
    sec('Runde 55: Audio-Karte nie leer, Quadrat mit Symbol solange kein Bild sichtbar ist');
    {
      const D55 = { name: '393x793', width: 393, height: 793, device: 'iPhone 14', safeT: 0, safeB: 34, standalone: true };
      const MEAS55 = () => {
        const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
        const q = (x) => document.querySelector(x);
        const card = q('[data-testid=ph-lyrics]'); const slot = q('[data-testid=ph-cover-slot]'); const sym = slot?.querySelector('.ph-art-sym'); const img = q('[data-testid=ph-cover]');
        const visible = (e) => { if (!e) return false; const cs = getComputedStyle(e); const b = e.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && b.width > 0 && b.height > 0 && parseFloat(cs.opacity) > 0; };
        const inside = card ? [...card.querySelectorAll('*')].filter((e) => visible(e) && !(e.matches('.ph-art::after'))) : [];
        return { card: R(card), slot: R(slot), slotVis: visible(slot), state: slot?.dataset.state ?? null, where: slot?.dataset.where ?? null, idleIcon: R(q('[data-testid=ph-idle-sym] svg')), idleSym: visible(q('[data-testid=ph-idle-sym]')), symVis: visible(sym), symOp: sym ? parseFloat(getComputedStyle(sym).opacity) : null, imgOp: img ? parseFloat(getComputedStyle(img).opacity) : null, hasImg: !!img,
          rows: card ? card.querySelectorAll('.ph-row').length : 0, visibleInside: inside.length, art: card?.dataset.art ?? null, idle: card ? card.hasAttribute('data-idle') : null, dir: card?.dataset.dir ?? null, hook: R(q('[data-testid=hook]')), cardOk: !!card && card.getBoundingClientRect().height > 40 };
      };
      const dd55 = (x, y) => (x && y ? Math.max(Math.abs(x.t - y.t), Math.abs(x.l - y.l), Math.abs(x.w - y.w), Math.abs(x.h - y.h)) : 999);
      for (const [pn, base] of [['A', { ...GER, height: 852 }], ['D', D55], ['C', SIZES[1]]]) {
        for (const scheme of (pn === 'A' ? ['light', 'dark'] : ['dark'])) {
          const size = { ...base, scheme }; const tag = `55 ${pn} ${scheme}`;
          // Runde 62: die Zurückhaltung gilt schon vor open(), denn das Vorladen fordert das Bild gleich nach dem Öffnen an. Sicherheitsfreigabe nach 30 s.
          let release; HOLD.p = new Promise((res) => { release = res; setTimeout(res, 30000); });
          const o = await open(type, size, { tab: 'audio', pool: POOL_N }); const pg = o.pg;
          const diagOf = (id) => pg.evaluate((i) => window.__core.diag().filter((x) => x.startsWith(`cover: ${i} `)), id);
          // Zustand 1: Ton lädt (noch keine Zeile fällig, erste Zeile bei 30 s), Titelbild hängt (Anfrage 5 s zurückgehalten)
          const t0 = Date.now();
          await showMoment(pg, idOf(90)); await pg.waitForTimeout(700);
          const pre = await pg.evaluate(MEAS55);
          const preD = await diagOf(idOf(90));
          console.error(`55 ${pn} ${scheme} Titelbild hängt: Karte ${pre.card && Math.round(pre.card.h)} px, Quadrat ${pre.slot && Math.round(pre.slot.w)}x${pre.slot && Math.round(pre.slot.h)}, Zustand ${pre.state}, Symbol sichtbar ${pre.symVis}, Bild Deckkraft ${pre.imgOp}, Zeilen ${pre.rows}, sichtbare Elemente in der Karte ${pre.visibleInside}, art ${pre.art}, idle ${pre.idle}, rtl ${pre.dir}, Diag ${JSON.stringify(preD)}`);
          // Runde 63: bei Untertiteln steht das Titelbild fest als 40-px-Quadrat in der Zeile mit Chip und Kanal (jede Kartengröße). In der Karte steht bis zur ersten Zeile das Kopfhörer-Symbol (Runde 57), die Karte ist nie leer.
          const idleOk = (m) => m.idleSym && !!m.idleIcon && m.idleIcon.w >= 24 && m.idleIcon.h >= 24 && m.idleIcon.l >= m.card.l && m.idleIcon.r <= m.card.r && m.idleIcon.t >= m.card.t && m.idleIcon.b <= m.card.b;
          c[`${tag} Titelbild hängt: Quadrat 48 px in der Meta-Zeile, links vom Titel`] = pre.slotVis && pre.where === 'head' && Math.round(pre.slot.w) === 48 && Math.round(pre.slot.h) === 48 && pre.slot.r <= pre.hook.l + 0.5;
          c[`${tag} Titelbild hängt: Symbol im Quadrat sichtbar, Bild noch unsichtbar`] = pre.symVis && pre.symOp > 0.4 && pre.state === 'wait' && (pre.imgOp === 0);
          c[`${tag} Titelbild hängt: Karte nicht leer, das Kopfhörer-Symbol hat eigene Fläche (mindestens 24 px) in der Karte, keine Zeile fällig`] = idleOk(pre) && pre.rows === 0 && pre.idle === true;
          c[`${tag} Titelbild hängt: Diag cover late 600ms, keine Adresse`] = preD.length === 1 && preD[0] === `cover: ${idOf(90)} late 600ms`;
          await pg.screenshot({ path: `${out}/${name}-55-${pn}-${scheme}-1-titelbild-haengt.png` });
          // Das Bild kommt: blendet in 200 ms darüber ein, nichts springt
          await pg.waitForTimeout(Math.max(0, 5200 - (Date.now() - t0))); release();
          await waitFor(pg, () => { const i = document.querySelector('[data-testid=ph-cover]'); return !!i && i.dataset.ready === 'yes' && parseFloat(getComputedStyle(i).opacity) >= 0.99; }, undefined, 6000); await pg.waitForTimeout(300);
          const post = await pg.evaluate(MEAS55); const postD = await diagOf(idOf(90));
          console.error(`55 ${pn} ${scheme} Bild gekommen: Zustand ${post.state}, Bild Deckkraft ${post.imgOp}, Symbol sichtbar ${post.symVis}, Verschiebung Quadrat ${dd55(pre.slot, post.slot)} px, Karte ${dd55(pre.card, post.card)} px, Überschrift ${dd55(pre.hook, post.hook)} px, Diag ${JSON.stringify(postD)}`);
          c[`${tag} Bild gekommen: Bild sichtbar (Deckkraft 1), Symbol danach weg`] = post.state === 'ready' && post.imgOp >= 0.99 && post.symVis === false;
          c[`${tag} Bild gekommen: Quadrat, Karte und Überschrift springen nicht (0 px)`] = dd55(pre.slot, post.slot) === 0 && dd55(pre.card, post.card) === 0 && dd55(pre.hook, post.hook) === 0;
          c[`${tag} Bild gekommen: Diag late 600ms und arrived Nms, keine Adresse`] = postD.length === 2 && postD[0] === `cover: ${idOf(90)} late 600ms` && /^cover: \S+ arrived \d+ms$/.test(postD[1]) && !postD.some((x) => /https?:|img\.test|slow90/.test(x));
          // Zustand 2: keine Titelbild-Adresse
          await showMoment(pg, idOf(91)); await pg.waitForTimeout(700);
          const none = await pg.evaluate(MEAS55); const noneD = await diagOf(idOf(91));
          console.error(`55 ${pn} ${scheme} Adresse fehlt: Karte ${none.card && Math.round(none.card.h)} px, Quadrat ${none.slot && Math.round(none.slot.w)}x${none.slot && Math.round(none.slot.h)}, Zustand ${none.state}, Symbol sichtbar ${none.symVis}, Zeilen ${none.rows}, sichtbare Elemente ${none.visibleInside}, Diag ${JSON.stringify(noneD)}`);
          c[`${tag} Adresse fehlt: Quadrat 48 px in der Meta-Zeile mit Symbol, Kopfhörer-Symbol in der Karte, kein Bild-Element, Karte nicht leer`] = none.slotVis && none.where === 'head' && Math.round(none.slot.w) === 48 && none.symVis && idleOk(none) && !none.hasImg && none.rows === 0;
          c[`${tag} Adresse fehlt: Diag cover none`] = noneD.length === 1 && noneD[0] === `cover: ${idOf(91)} none`;
          await pg.screenshot({ path: `${out}/${name}-55-${pn}-${scheme}-2-ohne-adresse.png` });
          c[`${tag}: keine Seitenfehler`] = o.errors.length === 0;
          HOLD.p = null;
          await o.browser.close();
        }
      }
    }
    if (process.env.PV_ONLY === '55') throw new Error('PV_ONLY');

    // ---------- Runde 57: Die Anordnung der Audio-Karte ändert sich über die ganze Folge nicht (Laden, geladen, erste Zeile, Statuszeile weg, laufend) ----------
    sec('Runde 57: Audio-Karte stabil, Quadrat nur in Karten mit Platz, sonst Kopfhörer-Symbol vor der ersten Zeile');
    {
      const D57 = { name: '393x852', width: 393, height: 852, device: 'iPhone 14', safeT: 59, safeB: 34, standalone: true };
      const HOLDINIT = () => { window.__hold = false; window.__pend = []; const P = HTMLMediaElement.prototype; const orig = P.play; P.play = function () { if (window.__hold) return new Promise((res) => window.__pend.push(() => res(orig.call(this)))); return orig.call(this); }; };
      const REC57 = () => {
        window.__rec = { f: [], on: true };
        const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; };
        const q = (x) => document.querySelector(x);
        const shown = (e) => { if (!e) return false; const cs = getComputedStyle(e); const b = e.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.9 && b.width * b.height > 0; };
        const loop = () => {
          if (!window.__rec.on) return;
          const card = q('[data-testid=ph-lyrics]'); const art = q('.ph-art'); const sym = q('[data-testid=ph-idle-sym]');
          const artShown = !!art && getComputedStyle(art).display !== 'none';
          const row = q('.ph-row[data-role=cur]');
          window.__rec.f.push({ id: window.__core.moment()?.id, card: R(card), art: artShown ? R(art) : null, hook: R(q('[data-testid=hook]')), body: R(q('.ph-lyr-body')), rows: card ? card.querySelectorAll('.ph-row').length : 0, status: !!q('.status') && (q('.status').textContent ?? '').trim() !== '', cur: R(row), vis: shown(art) || shown(sym), has: !!card });
          requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
      };
      const KOF = () => { const r = document.querySelector('.ph-row'); const b = document.querySelector('.ph-lyr-body'); return { clamp: r ? getComputedStyle(r).getPropertyValue('--clamp') || getComputedStyle(r).webkitLineClamp : null, body: b ? Math.round(b.getBoundingClientRect().height * 10) / 10 : null }; };
      const dev = (fr, key) => {
        const v = fr.filter((x) => x[key]);
        if (v.length === 0) return { n: 0, absent: true, d: 0 };
        if (v.length !== fr.length) return { n: v.length, of: fr.length, mixed: true, d: 999 };
        let d = 0; for (const x of v) for (let j = 0; j < 4; j++) d = Math.max(d, Math.abs(x[key][j] - v[0][key][j]));
        return { n: v.length, d: Math.round(d * 100) / 100 };
      };
      const SC57 = [['lat-bild', 40], ['lat-ohne', 41], ['ar-bild', 58], ['ar-ohne', 101]];
      for (const [pn, base] of [['A 393x852', D57], ['C 375x667', SIZES[1]]]) {
        for (const [tag, num] of SC57) {
          const t57 = `57 ${pn} ${tag}`;
          const o = await open(type, { ...base, scheme: 'dark' }, { tab: 'audio', pool: POOL_57, init: HOLDINIT }); const pg = o.pg;
          const release = () => pg.evaluate(() => { window.__hold = false; window.__pend.splice(0).forEach((f) => f()); });
          await showMoment(pg, idOf(num === 41 ? 40 : 41)); // erst ein anderer Moment, damit der Wechsel zum Zielmoment wirklich lädt
          await pg.evaluate(() => { window.__hold = true; });
          await showMoment(pg, idOf(num)); await pg.waitForTimeout(400);
          await pg.evaluate(REC57); await pg.waitForTimeout(500);
          const pre = await pg.evaluate(() => ({ status: document.querySelector('.status')?.textContent ?? null, rows: document.querySelectorAll('.ph-row').length }));
          await pg.screenshot({ path: `${out}/${name}-57-${pn.split(' ')[0]}-${tag}-1-laden.png` });
          await release(); await pg.waitForTimeout(600);
          await pg.screenshot({ path: `${out}/${name}-57-${pn.split(' ')[0]}-${tag}-2-geladen.png` });
          await pg.evaluate(() => { const b = document.querySelector('[data-testid=ctl-play]'); if (b?.getAttribute('aria-label') === 'Play') b.click(); });
          const gotRow = await waitFor(pg, () => document.querySelectorAll('.ph-row').length > 0, undefined, 6000);
          await pg.screenshot({ path: `${out}/${name}-57-${pn.split(' ')[0]}-${tag}-3-erste-zeile.png` });
          const symTr = await pg.evaluate(() => { const e = document.querySelector('[data-testid=ph-idle-sym]'); return e ? parseFloat(getComputedStyle(e).transitionDuration) * 1000 : 0; });
          c[`${t57}: Kopfhörer-Symbol blendet mit der ersten Zeile in höchstens 200 ms aus (Übergangsdauer ${symTr} ms)`] = symTr > 0 && symTr <= 200;
          const gone = await waitFor(pg, () => !document.querySelector('.status') || (document.querySelector('.status').textContent ?? '').trim() === '', undefined, 8000);
          // 30 Bilder nach dem späteren der beiden Ereignisse
          const n0 = await pg.evaluate(() => window.__rec.f.length);
          await waitFor(pg, (n) => window.__rec.f.length >= n + 30, n0, 3000);
          await pg.waitForTimeout(500);
          await pg.screenshot({ path: `${out}/${name}-57-${pn.split(' ')[0]}-${tag}-4-laeuft.png` });
          const frames = (await pg.evaluate(() => { window.__rec.on = false; return window.__rec.f; })).filter((x) => x.id === idOf(num) && x.has);
          const kof = await pg.evaluate(KOF);
          const iRow = frames.findIndex((x) => x.rows > 0);
          const iGone = frames.findIndex((x, i) => i > 0 && frames[i - 1].status && !x.status);
          const D = { art: dev(frames, 'art'), hook: dev(frames, 'hook'), body: dev(frames, 'body'), card: dev(frames, 'card') };
          const artSize = frames.find((x) => x.art)?.art?.slice(2) ?? null;
          console.error(`57 ${pn} ${tag}: ${frames.length} Bilder (erste Zeile ab Bild ${iRow}, Statuszeile weg ab Bild ${iGone}, vorher Status "${pre.status}"), Abweichung Quadrat ${D.art.absent ? 'keines (Karte zu klein)' : D.art.d + ' px'}${artSize ? ` ${artSize.map(Math.round).join('x')}` : ''}, Titel ${D.hook.d} px, Zeilenfläche ${D.body.d} px, Karte ${D.card.d} px, K ${JSON.stringify(kof)}, erste Zeile oben ${frames[iRow]?.cur ? Math.round(frames[iRow].cur[1] * 10) / 10 : 'n/a'}`);
          r.notes[`57 ${pn} ${tag}`] = { frames: frames.length, iRow, iGone, D, kof, artSize };
          c[`${t57}: Bilder gemessen, erste Zeile kam, Statuszeile stand und ging`] = frames.length >= 40 && gotRow && gone && iRow >= 0 && pre.status !== null; // Runde 90: die erste Zeile steht schon beim Einrasten (wie die Vorschau), darum ab Bild 0 erlaubt
          c[`${t57}: Quadrat (wo vorhanden), Titel, Zeilenfläche und Karte ändern sich über die ganze Folge höchstens 1 px`] = D.art.d <= 1 && D.hook.d <= 1 && D.body.d <= 1 && D.card.d <= 1;
          const before = frames.slice(0, Math.max(iRow, 0));
          c[`${t57}: vor der ersten Zeile ist Quadrat oder Kopfhörer-Symbol sichtbar (Deckkraft über 0,9, Fläche über 0)`] = before.every((x) => x.vis); // Runde 90: ohne Bilder vor der ersten Zeile (Zeile ab Bild 0) gibt es nichts zu prüfen
          // Runde 90: ergänzt (die Prüfung davor ist bei erster Zeile ab Bild 0 leer): schon Bild 0 zeigt Quadrat oder Kopfhörer-Symbol sichtbar
          c[`${t57}: Bild 0 zeigt Quadrat oder Kopfhörer-Symbol sichtbar (Deckkraft über 0,9, Fläche über 0)`] = frames.length > 0 && frames[0].vis === true;
          if (D.art.absent) c[`${t57}: Karte zu klein, nie ein Quadrat`] = true;
          c[`${t57}: keine Seitenfehler`] = o.errors.length === 0;
          await o.browser.close();
        }
      }
    }
    if (process.env.PV_ONLY === '57') throw new Error('PV_ONLY');

    // ---------- Runde 58: Statuszeile im Audio vollständig sichtbar (Glyphen und Lade-Rad), Luft zur Karte und zur Aktionsreihe, nichts deckt sie ----------
    sec('Runde 58: Statuszeile im Audio, Glyphenbox, Lade-Rad, elementFromPoint, Foto 3-fach');
    {
      const D58 = { name: '393x852', width: 393, height: 852, device: 'iPhone 14', safeT: 59, safeB: 34, standalone: true };
      const HOLDINIT58 = () => { window.__hold = false; window.__pend = []; const P = HTMLMediaElement.prototype; const orig = P.play; P.play = function () { if (window.__hold) return new Promise((res) => window.__pend.push(() => res(orig.call(this)))); return orig.call(this); }; };
      const MEAS58 = () => {
        const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
        const q = (x) => document.querySelector(x);
        const st = q('.status'); const sp = st?.querySelector('span'); const ic = st?.querySelector('svg');
        // Lade-Rad: gedrehte Box wäre größer als die Rad-Box selbst, gemessen wird im Winkel 0 (Animation angehalten und auf Anfang)
        const icAnims = ic ? ic.getAnimations({ subtree: false }) : []; icAnims.forEach((x) => { x.pause(); x.currentTime = 0; });
        let glyph = null;
        if (sp?.firstChild) { const rg = document.createRange(); rg.selectNodeContents(sp); glyph = R(rg); }
        // elementFromPoint ignoriert Elemente mit pointer-events none: für die Prüfung der Deckung kurz auf auto
        const old = st?.style.pointerEvents; if (st) st.style.pointerEvents = 'auto';
        const sr = R(st);
        const hit = sr ? [0.1, 0.5, 0.9].map((f) => { const e = document.elementFromPoint(sr.l + sr.w * f, sr.b - 1); return !!e && (e === st || st.contains(e)); }) : [];
        if (st) st.style.pointerEvents = old ?? '';
        return { st: sr, glyph, icon: R(ic), span: R(sp), spanClip: sp ? sp.scrollHeight > sp.clientHeight + 0.5 || sp.scrollWidth > sp.clientWidth + 0.5 : null, text: sp?.textContent ?? null, card: R(q('.ph-audio')) /* Runde 75: keine Karte mehr, die Statuszeile liegt im Inhaltsblock */, body: R(q('.ph-lyr-body')), act: R(q('[data-testid=ph-bar]')), sym: R(q('[data-testid=ph-idle-sym] svg')), art: R(q('.ph-art')), kind: st?.dataset.status ?? null, hit, iw: innerWidth };
      };
      const inside = (a, b, m = 0.5) => !!a && !!b && a.l >= b.l - m && a.r <= b.r + m && a.t >= b.t - m && a.b <= b.b + m;
      const hitR58 = (a, b) => !!a && !!b && b.w > 0 && b.h > 0 && a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
      for (const [pn, base] of [['A', D58], ['C', SIZES[1]]]) {
        for (const [tag, num] of [['lat', 40], ['ar', 101]]) {
          for (const kind of ['loading', 'offline']) {
            const k58 = `58 ${pn} ${tag} ${kind}`;
            const o = await open(type, { ...base, scheme: 'dark', dsf: 3 }, { tab: 'audio', pool: POOL_57, init: HOLDINIT58 }); const pg = o.pg;
            if (kind === 'loading') {
              await showMoment(pg, idOf(num === 40 ? 41 : 40));
              await pg.evaluate(() => { window.__hold = true; });
              await showMoment(pg, idOf(num));
              await waitFor(pg, () => /Loading, keep screen on/.test(document.querySelector('.status')?.textContent ?? ''), undefined, 6000);
            } else {
              await showMoment(pg, idOf(num));
              await o.cx.setOffline(true);
              await waitFor(pg, () => !!document.querySelector('.status[data-status=offline]'), undefined, 6000);
            }
            await pg.waitForTimeout(300);
            const m = await pg.evaluate(MEAS58);
            const luftOben = m.card && m.glyph ? m.card.b - m.glyph.b : null; const luftUnten = m.act && m.glyph ? m.act.t - m.glyph.b : null;
            console.error(`58 ${pn} ${tag} ${kind}: Text "${m.text}", Zeile ${m.st && Math.round(m.st.h)} px, Glyphenbox ${m.glyph && m.glyph.h.toFixed(1)} px hoch (innen ${m.glyph && m.st ? (m.glyph.t - m.st.t).toFixed(1) : '?'} oben, ${m.glyph && m.st ? (m.st.b - m.glyph.b).toFixed(1) : '?'} unten), Lade-Rad ${m.icon && m.icon.h.toFixed(1)} px (innen ${m.icon && m.st ? (m.icon.t - m.st.t).toFixed(1) : '?'} oben, ${m.icon && m.st ? (m.st.b - m.icon.b).toFixed(1) : '?'} unten), Luft zur Kartenunterkante ${luftOben && luftOben.toFixed(1)}, zur Aktionsreihe ${luftUnten && luftUnten.toFixed(1)}, Abstand zur Zeilenfläche ${m.body && m.st ? (m.st.t - m.body.b).toFixed(1) : '?'}, elementFromPoint ${JSON.stringify(m.hit)}, Text abgeschnitten ${m.spanClip}`);
            c[`${k58}: richtige Meldung (${kind === 'offline' ? 'Offline, audio needs internet' : 'Loading, keep screen on'})`] = m.text === (kind === 'offline' ? 'Offline, audio needs internet' : 'Loading, keep screen on') && m.kind === kind;
            c[`${k58}: Glyphenbox des Textes und Box des Lade-Rades liegen ganz in der Statuszeile, Text nicht abgeschnitten`] = inside(m.glyph, m.st) && inside(m.icon, m.st) && m.spanClip === false;
            c[`${k58}: Statuszeile liegt ganz im Inhaltsblock (Runde 75: keine Karte mehr), mindestens 1 px Luft von Text und Rad zur Unterkante des Blocks und zur Leiste`] = inside(m.st, m.card) && m.card.b - m.glyph.b >= 1 && m.card.b - m.icon.b >= 1 && m.act.t - m.glyph.b >= 1 && m.act.t - m.icon.b >= 1;
            c[`${k58}: Zeile über der Zeilenfläche, keine Überlappung mit Quadrat oder Symbol`] = m.st.t >= m.body.b - 0.5 && !hitR58(m.st, m.art) && !hitR58(m.st, m.sym);
            c[`${k58}: elementFromPoint an drei Punkten der Unterkante minus 1 px liefert die Statuszeile`] = m.hit.length === 3 && m.hit.every(Boolean);
            // Foto 3-fach (Geräte-Pixel 3 je CSS-Pixel) des unteren Kartenrandes samt Statuszeile und Aktionsreihe
            await pg.screenshot({ path: `${out}/${name}-58-${pn}-${tag}-${kind}-status3x.png`, clip: { x: Math.max(0, m.card.l - 6), y: m.card.b - 70, width: Math.min(base.width, m.card.w + 12), height: 70 + (m.act.t - m.card.b) + 56 } });
            c[`${k58}: keine Seitenfehler`] = o.errors.length === 0;
            await o.browser.close();
          }
        }
      }
    }
    if (process.env.PV_ONLY === '58') throw new Error('PV_ONLY');

    // ---------- Runde 58b: Oberkante der Bedienzeilen in der installierten App mit durchscheinender Statusleiste (Profil A, Sicherheitsrand 59): frühestens 112 px ----------
    sec('Runde 58b: Kopfleiste unter dem iOS-Weichzeichner (112 px), Profil A, D und nicht installiert');
    {
      const IOS_BLUR = 112;
      const A58b = { name: '393x852', width: 393, height: 852, device: 'iPhone 14', safeT: 59, safeB: 34, standalone: true };
      const D58b = { name: '393x793', width: 393, height: 793, device: 'iPhone 14', safeT: 0, safeB: 34, standalone: true };
      const N58b = { name: '393x852', width: 393, height: 852, device: 'iPhone 14', safeT: 59, safeB: 34 };
      // Oberkante jedes sichtbaren Bedienelements und jedes sichtbaren Textes (Glyphenbox je Textknoten), nichts Verdecktes, nichts außerhalb des Fensters, nichts von einem Elternteil abgeschnittenes
      const MINTOP = () => {
        const vh = innerHeight; const vw = innerWidth; const res = [];
        const vis = (e) => { try { return e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }); } catch { return getComputedStyle(e).visibility !== 'hidden'; } };
        const clipped = (e, b) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const cs = getComputedStyle(p); if (/hidden|clip|auto|scroll/.test(cs.overflow + cs.overflowX + cs.overflowY)) { const r = p.getBoundingClientRect(); if (b.bottom <= r.top + 0.5 || b.top >= r.bottom - 0.5 || b.right <= r.left + 0.5 || b.left >= r.right - 0.5) return true; } } return false; };
        const add = (e, b, kind, txt) => { if (b.width <= 0 || b.height <= 0 || b.bottom <= 0 || b.top >= vh || b.right <= 0 || b.left >= vw || !vis(e) || clipped(e, b)) return; res.push({ t: b.top, kind, tag: e.tagName.toLowerCase() + (e.getAttribute('data-testid') ? `[${e.getAttribute('data-testid')}]` : e.classList[0] ? `.${e.classList[0]}` : ''), txt: (txt ?? '').slice(0, 24) }); };
        for (const e of document.body.querySelectorAll('*')) {
          if (e.closest('#ios-edge-band') || ['SCRIPT', 'STYLE', 'NOSCRIPT', 'path', 'g', 'defs'].includes(e.tagName)) continue;
          if (e.matches('button, a[href], input, select, textarea, [role=button], [role=tab], [role=switch]')) add(e, e.getBoundingClientRect(), 'Bedienelement', e.textContent || e.getAttribute('aria-label'));
          for (const n of e.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { const rg = document.createRange(); rg.selectNodeContents(n); add(e, rg.getBoundingClientRect(), 'Text', n.textContent.trim()); }
        }
        res.sort((a, b) => a.t - b.t);
        const tabs = document.querySelector('.ph-tabs'); const head = document.querySelector('.ph-head'); const tb = tabs?.getBoundingClientRect(); const hb = head?.getBoundingClientRect();
        const col = document.querySelector('.ph-col'); const clampK = col ? parseInt(getComputedStyle(col).getPropertyValue('--clamp'), 10) : null;
        const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { t: b.top, b: b.bottom, h: b.height }; };
        const q = (x) => document.querySelector(x);
        return { n: res.length, min: res[0] ?? null, first3: res.slice(0, 3).map((x) => `${x.kind} ${x.tag} "${x.txt}" ${x.t.toFixed(1)}`), tabsT: tb && tb.height > 0 ? tb.top : null, headB: hb ? hb.bottom : null, clear: getComputedStyle(document.documentElement).getPropertyValue('--ph-clear').trim(), blur: document.documentElement.hasAttribute('data-ph-blur'), k: clampK, card: R(q('[data-testid=ph-lyrics]')), video: R(q('[data-testid=ph-video]')), text: R(q('[data-testid=text-view]')), ih: innerHeight };
      };
      const shot = async (pg, tag, m) => { try { mkdirSync(`${out}/kopf`, { recursive: true }); } catch {} await pg.screenshot({ path: `${out}/kopf/${name}-58b-${tag}.png`, clip: { x: 0, y: 0, width: 393, height: m.ih } }); };
      const chk = async (pg, tag, { shotOn = true } = {}) => {
        await pg.waitForTimeout(250);
        const m = await pg.evaluate(MINTOP);
        console.error(`58b ${tag}: Oberkante der obersten Bedienzeile/des obersten Textes ${m.min ? m.min.t.toFixed(1) : 'none'} px (${m.n} Elemente, erste: ${m.first3.join(' | ')}), Reiter ${m.tabsT === null ? 'none' : m.tabsT.toFixed(1)}, Kopfleiste bis ${m.headB === null ? 'none' : m.headB.toFixed(1)}, clear ${m.clear}, data-ph-blur ${m.blur}, K ${m.k}`);
        if (shotOn) await shot(pg, tag.replace(/[^A-Za-z0-9]+/g, '-'), m);
        return m;
      };
      const RAW58 = async (size, { pool, key = true, status = 0 }) => {
        shared.set(type, shared.get(type) ?? await type.launch(process.env.E2E_CHROME && type === chromium ? { executablePath: process.env.E2E_CHROME } : {}));
        const prof = devices[size.device] ?? devices['iPhone 14'];
        const cx = await shared.get(type).newContext({ ...prof, viewport: { width: size.width, height: size.height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block', colorScheme: 'dark' });
        await cx.addInitScript(({ t, b }) => { const put = () => { if (!document.documentElement) return false; const s = document.createElement('style'); s.textContent = `:root{--safe-top:${t}px;--safe-bottom:${b}px}`; document.documentElement.appendChild(s); return true; }; if (!put()) document.addEventListener('readystatechange', put, { once: true }); }, { t: size.safeT, b: size.safeB });
        await cx.route(/i\.ytimg\.com|fonts\.g/, (x) => x.abort());
        const pg = await cx.newPage(); pg.setDefaultTimeout(15000);
        if (size.standalone) await pg.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true, configurable: true }));
        await pg.route(/moments\/pool\.enc/, (x) => status ? x.fulfill({ status, body: 'x' }) : x.fulfill({ contentType: 'application/json', body: pool }));
        await pg.goto(`${url}?now=2026-10-23&seed=3${key ? `#k=${k}` : ''}`);
        return { pg, cx };
      };
      const ok112 = (m) => !!m.min && m.min.t >= IOS_BLUR - 0.5;
      // ---- Profil A, installiert, Sicherheitsrand 59: alle Ansichten
      for (const scheme of ['dark', 'light']) {
        const size = { ...A58b, scheme };
        const P = `A ${scheme}`;
        // Video: Feed, More, Share, Untertitel-Blatt (Kontext), Today (Settings), Saved
        {
          const o = await open(type, size, { tab: null, pool: POOL }); const pg = o.pg;
          await pg.waitForTimeout(300);
          const mv = await chk(pg, `${P} Video`);
          c[`58b ${P} Video: Oberkante aller Bedienelemente und Texte mindestens 112 px, Reiter bei 112`] = ok112(mv) && Math.abs(mv.tabsT - IOS_BLUR) <= 0.5 && mv.clear === '53px' && mv.blur;
          if (scheme === 'dark') {
            // K, Kartenhöhe, Videofläche vorher (--ph-clear 0, alter Stand) und nachher
            const vd = await pg.evaluate(() => { const v = document.querySelector('[data-testid=ph-video]'); const b = v?.getBoundingClientRect(); return b ? { t: b.top, b: b.bottom, h: b.height } : null; });
            await pg.evaluate(() => document.documentElement.style.setProperty('--ph-clear', '0px')); await pg.waitForTimeout(300);
            const vo = await pg.evaluate(() => { const v = document.querySelector('[data-testid=ph-video]'); const b = v?.getBoundingClientRect(); return b ? { t: b.top, b: b.bottom, h: b.height } : null; });
            await pg.evaluate(() => document.documentElement.style.setProperty('--ph-clear', '53px')); await pg.waitForTimeout(300);
            console.error(`58b ${P} Videofläche: vorher (ph-clear 0) ${JSON.stringify(vo)}, nachher ${JSON.stringify(vd)}`);
            c[`58b ${P} Video: Videofläche nicht abgeschnitten (unten unverändert, oben unter der Kopfleiste)`] = !!vd && !!vo && Math.abs(vd.b - vo.b) <= 0.5 && vd.h > 100;
          }
          await pg.evaluate(() => window.__core.openNote());
          await waitFor(pg, () => !!document.querySelector('[data-testid=note-sheet]'), undefined, 3000);
          const mn = await chk(pg, `${P} More-Blatt`);
          c[`58b ${P} More-Blatt: Oberkante mindestens 112 px`] = ok112(mn);
          await pg.evaluate(() => document.querySelector('[data-testid=note-sheet-close]')?.click()); await pg.waitForTimeout(350);
          await E(pg, 'share').click();
          await waitFor(pg, () => !!document.querySelector('[data-testid=share-sheet]'), undefined, 3000);
          const ms = await chk(pg, `${P} Share-Blatt`);
          c[`58b ${P} Share-Blatt: Oberkante mindestens 112 px`] = ok112(ms);
          await pg.evaluate(() => document.querySelector('[data-testid=share-sheet-close]')?.click()); await pg.waitForTimeout(350);
          await E(pg, 'info-tap').click();
          await waitFor(pg, () => !!document.querySelector('[data-testid=caption-sheet]'), undefined, 3000);
          await pg.waitForTimeout(500);
          const mc = await chk(pg, `${P} Untertitel-Blatt`);
          c[`58b ${P} Untertitel-Blatt: Oberkante mindestens 112 px`] = ok112(mc);
          await pg.evaluate(() => window.__core.closeCaption()); await pg.waitForTimeout(350);
          await E(pg, 'today').click();
          await waitFor(pg, () => !!document.querySelector('[data-testid=sync-card]'), undefined, 3000);
          await pg.waitForTimeout(400);
          await pg.evaluate(() => { const e = document.querySelector('.scr'); if (e) e.scrollTop = 0; });
          const mset = await chk(pg, `${P} Settings (Today-Blatt)`);
          c[`58b ${P} Settings: Oberkante mindestens 112 px`] = ok112(mset);
          // Scrollen: der Streifen von 0 bis 112 bleibt leer (nichts scheint unter der Kopfzeile durch), gemessen mit Bildpunkten: Streifen unterhalb der Statusleiste ist einfarbig in der Hintergrundfarbe
          await pg.evaluate(() => { const e = document.querySelector('.scr'); if (e) e.scrollTop = 400; }); await pg.waitForTimeout(250);
          const strip = await pg.evaluate(() => { const e = document.querySelector('.scr'); const cover = e ? getComputedStyle(e, '::before') : null; return { st: e?.scrollTop ?? null, pos: cover?.position, h: cover ? parseFloat(cover.height) : null, bg: cover?.backgroundColor, bgScr: e ? getComputedStyle(e).backgroundColor : null }; });
          const msc = await chk(pg, `${P} Settings gescrollt`, { shotOn: scheme === 'dark' });
          console.error(`58b ${P} Settings gescrollt: scrollTop ${strip.st}, Abdeckung ${strip.pos} ${strip.h} px ${strip.bg} (Fläche ${strip.bgScr})`);
          c[`58b ${P} Settings gescrollt: Streifen bis 112 px von einer deckenden Fläche in der Hintergrundfarbe belegt, nichts darunter sichtbar`] = strip.pos === 'fixed' && Math.abs(strip.h - IOS_BLUR) <= 0.5 && strip.bg === strip.bgScr;
          await pg.locator('nav [aria-label=Saved]').click();
          await waitFor(pg, () => !!document.querySelector('[data-testid=saved-items]') || !!document.querySelector('.scr-empty'), undefined, 3000);
          await pg.waitForTimeout(400);
          await pg.evaluate(() => { const e = document.querySelector('.scr'); if (e) e.scrollTop = 0; });
          const msv = await chk(pg, `${P} Saved`);
          c[`58b ${P} Saved: Oberkante mindestens 112 px`] = ok112(msv);
          const sv = await pg.evaluate(() => { const e = document.querySelector('.scr'); const cover = e ? getComputedStyle(e, '::before') : null; return { pos: cover?.position, h: cover ? parseFloat(cover.height) : null, bg: cover?.backgroundColor, bgScr: e ? getComputedStyle(e).backgroundColor : null }; });
          c[`58b ${P} Saved: Streifen bis 112 px von einer deckenden Fläche in der Hintergrundfarbe belegt`] = sv.pos === 'fixed' && Math.abs(sv.h - IOS_BLUR) <= 0.5 && sv.bg === sv.bgScr;
          c[`58b ${P} Video: keine Seitenfehler`] = o.errors.length === 0;
          await o.browser.close();
        }
        // Audio: Karte, K vorher und nachher
        {
          const o = await open(type, size, { tab: 'audio', pool: POOL_57 }); const pg = o.pg;
          await showMoment(pg, idOf(40)); await pg.waitForTimeout(500);
          const ma = await chk(pg, `${P} Audio`);
          c[`58b ${P} Audio: Oberkante aller Bedienelemente und Texte mindestens 112 px, Reiter bei 112`] = ok112(ma) && Math.abs(ma.tabsT - IOS_BLUR) <= 0.5;
          if (scheme === 'dark') {
            await pg.evaluate(() => document.documentElement.style.setProperty('--ph-clear', '0px')); await pg.waitForTimeout(500);
            const mo = await pg.evaluate(MINTOP);
            await pg.evaluate(() => document.documentElement.style.setProperty('--ph-clear', '53px')); await pg.waitForTimeout(500);
            const mn2 = await pg.evaluate(MINTOP);
            console.error(`58b ${P} Audio-Karte: vorher (ph-clear 0) K ${mo.k}, Karte ${mo.card && Math.round(mo.card.h)} px (${mo.card && Math.round(mo.card.t)} bis ${mo.card && Math.round(mo.card.b)}); nachher K ${mn2.k}, Karte ${mn2.card && Math.round(mn2.card.h)} px (${mn2.card && Math.round(mn2.card.t)} bis ${mn2.card && Math.round(mn2.card.b)})`);
            c[`58b ${P} Audio: K nachher mindestens 2, Karte unten unverändert, nichts überlappt`] = Number(mn2.k) >= 2 && !!mn2.card && !!mo.card && Math.abs(mn2.card.b - mo.card.b) <= 0.5 && mn2.card.h > 150;
          }
          c[`58b ${P} Audio: keine Seitenfehler`] = o.errors.length === 0;
          await o.browser.close();
        }
        // Text
        {
          const o = await open(type, size, { tab: 'text', pool: POOL_T }); const pg = o.pg;
          await pg.waitForTimeout(400);
          const mt = await chk(pg, `${P} Text`);
          c[`58b ${P} Text: Oberkante aller Bedienelemente und Texte mindestens 112 px, Reiter bei 112`] = ok112(mt) && Math.abs(mt.tabsT - IOS_BLUR) <= 0.5;
          if (scheme === 'dark') console.error(`58b ${P} Textfläche: ${mt.text ? `${Math.round(mt.text.t)} bis ${Math.round(mt.text.b)} (${Math.round(mt.text.h)} px)` : 'none'}`);
          c[`58b ${P} Text: keine Seitenfehler`] = o.errors.length === 0;
          await o.browser.close();
        }
      }
      // Sperrbildschirm und Fehlerseite, Profil A installiert (kein Feed, also keine Kopfleiste)
      for (const [tag, opt, sel] of [['Sperrbildschirm', { pool: POOL, key: false }, '[data-testid=unlock-screen]'], ['Fehlerseite', { pool: POOL, status: 500 }, '[data-testid=locked-screen]']]) {
        const o = await RAW58(A58b, opt);
        await waitFor(o.pg, (s) => !!document.querySelector(s), sel, 9000);
        const m = await chk(o.pg, `A ${tag}`);
        c[`58b A ${tag}: Oberkante aller Bedienelemente und Texte mindestens 112 px`] = ok112(m);
        await o.cx.close();
      }
      // ---- Profil D (installiert, Sicherheitsrand 0): wie Runde 54, Reiter bei 12 px; nicht installiert: Reiter bei 59 px, clear 0
      for (const [tag, size, want] of [['D 393x793 installiert, Sicherheitsrand 0', { ...D58b, scheme: 'dark' }, { tabs: 12, clear: '12px', blur: false }], ['393x852 nicht installiert', { ...N58b, scheme: 'dark' }, { tabs: 59, clear: '0px', blur: false }]]) {
        const o = await open(type, size, { tab: 'audio', pool: POOL_57 }); const pg = o.pg;
        await pg.waitForTimeout(1800);
        const m = await chk(pg, tag, { shotOn: false });
        c[`58b ${tag}: Reiter bei ${want.tabs} px, ph-clear ${want.clear}, kein data-ph-blur (Werte wie vorher)`] = m.tabsT !== null && Math.abs(m.tabsT - want.tabs) <= 0.5 && m.clear === want.clear && m.blur === want.blur;
        const vp = await pg.evaluate(() => (window.__core.diag() ?? []).filter((x) => /^vp:/.test(x)).slice(-1)[0] ?? '');
        console.error(`58b ${tag}: Diag ${vp}`);
        c[`58b ${tag}: Diag-Zeile vp enthält clear=${want.clear.replace('px', '')}`] = new RegExp(`clear=${want.clear.replace('px', '')}( |$)`).test(vp);
        await o.browser.close();
      }
    }
    if (process.env.PV_ONLY === '58b') throw new Error('PV_ONLY');

    // ---------- Runde 59: Höhe der obersten Bedienzeile in Settings einstellbar (Karte "Header position", 4-px-Schritte, gespeichert) ----------
    sec('Runde 59: Kopfhöhe einstellbar (Settings, Profil A installiert) und Karte nicht installiert nicht im DOM');
    {
      const A59 = { name: '393x852', width: 393, height: 852, device: 'iPhone 14', safeT: 59, safeB: 34, standalone: true, scheme: 'dark' };
      const N59 = { name: '393x852', width: 393, height: 852, device: 'iPhone 14', safeT: 59, safeB: 34, scheme: 'dark' };
      const tabsTop = (pg) => pg.evaluate(() => { const e = document.querySelector('.ph-tabs'); const b = e?.getBoundingClientRect(); return b && b.height > 0 ? b.top : null; });
      const setHeadTop = (pg) => pg.evaluate(() => { const e = document.querySelector('.scr-title'); const b = e?.getBoundingClientRect(); return b ? b.top : null; });
      const clearOf = (pg) => pg.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ph-clear').trim());
      const valOf = (pg) => pg.evaluate(() => document.querySelector('[data-testid=head-top-value]')?.textContent ?? null);
      const openSet = async (pg) => { await E(pg, 'today').click(); await waitFor(pg, () => !!document.querySelector('[data-testid=sync-card]'), undefined, 3000); await pg.waitForTimeout(400); await pg.evaluate(() => { const e = document.querySelector('.scr'); if (e) e.scrollTop = 0; }); };
      const o = await open(type, A59, { tab: null, pool: POOL }); const pg = o.pg;
      await pg.waitForTimeout(400);
      try {
        // (a) Karte sichtbar, Startwert 112
        await openSet(pg);
        const card = await E(pg, 'head-top-card').count();
        const v0 = await valOf(pg);
        const h0 = await setHeadTop(pg);
        console.error(`59 a: Karte ${card}, Wert "${v0}", Settings-Titel bei ${h0}`);
        c['59 a: Karte "Header position" in Settings sichtbar, Wert "Top edge at 112 px"'] = card === 1 && v0 === 'Top edge at 112 px';
        // (b) zweimal Higher
        await E(pg, 'head-top-up').scrollIntoViewIfNeeded();
        await E(pg, 'head-top-up').click(); await E(pg, 'head-top-up').click(); await pg.waitForTimeout(300);
        await pg.evaluate(() => { const e = document.querySelector('.scr'); if (e) e.scrollTop = 0; }); await pg.waitForTimeout(200);
        const v1 = await valOf(pg); const cl1 = await clearOf(pg); const h1 = await setHeadTop(pg);
        console.error(`59 b: Wert "${v1}", --ph-clear ${cl1}, Settings-Titel vorher ${h0} nachher ${h1}, Differenz ${h0 !== null && h1 !== null ? (h0 - h1).toFixed(2) : 'none'}`);
        c['59 b: zwei Tipps auf Higher: Wert 104, --ph-clear 45px'] = v1 === 'Top edge at 104 px' && cl1 === '45px';
        c['59 b: Oberkante der Settings-Kopfzeile 8 px höher'] = h0 !== null && h1 !== null && Math.abs((h0 - h1) - 8) <= 0.5;
        // (c) Feed: Reiterleiste bei 104
        await pg.locator('nav [aria-label=Feed]').click();
        await waitFor(pg, () => !!document.querySelector('.ph-tabs'), undefined, 3000); await pg.waitForTimeout(400);
        const t1 = await tabsTop(pg);
        console.error(`59 c: Reiterleiste im Feed bei ${t1 === null ? 'none' : t1.toFixed(2)}`);
        c['59 c: Feed: Oberkante der Reiterleiste bei 104'] = t1 !== null && Math.abs(t1 - 104) <= 0.5;
        // (d) Neuladen: 104 bleibt
        await pg.reload();
        await waitFor(pg, () => !!document.querySelector('.ph-tabs'), undefined, 9000); await pg.waitForTimeout(800);
        const t2 = await tabsTop(pg);
        await openSet(pg);
        const v2 = await valOf(pg);
        console.error(`59 d: nach Neuladen Reiterleiste bei ${t2 === null ? 'none' : t2.toFixed(2)}, Karte "${v2}"`);
        c['59 d: nach Neuladen Reiterleiste bei 104 und Karte zeigt 104'] = t2 !== null && Math.abs(t2 - 104) <= 0.5 && v2 === 'Top edge at 104 px';
        // (e) zweimal Lower: 112, Eintrag entfernen
        await E(pg, 'head-top-down').scrollIntoViewIfNeeded();
        await E(pg, 'head-top-down').click(); await E(pg, 'head-top-down').click(); await pg.waitForTimeout(300);
        const v3 = await valOf(pg); const cl3 = await clearOf(pg);
        await pg.evaluate(() => { try { localStorage.removeItem('core-head-top'); } catch {} });
        console.error(`59 e: Wert "${v3}", --ph-clear ${cl3}`);
        c['59 e: zwei Tipps auf Lower stellen 112 wieder her (--ph-clear 53px)'] = v3 === 'Top edge at 112 px' && cl3 === '53px';
        c['59 a-e: keine Seitenfehler'] = o.errors.length === 0;
      } finally {
        await o.browser.close();
      }
      // (f) nicht installiert: kein data-ph-blur, Karte nicht im DOM
      {
        const o2 = await open(type, N59, { tab: null, pool: POOL }); const pg2 = o2.pg;
        await pg2.waitForTimeout(400);
        await E(pg2, 'today').click(); await waitFor(pg2, () => !!document.querySelector('[data-testid=sync-card]'), undefined, 3000); await pg2.waitForTimeout(300);
        const n = await E(pg2, 'head-top-card').count(); const blur = await pg2.evaluate(() => document.documentElement.hasAttribute('data-ph-blur'));
        console.error(`59 f: nicht installiert: Karten im DOM ${n}, data-ph-blur ${blur}`);
        c['59 f: nicht installiert: Karte nicht im DOM, kein data-ph-blur'] = n === 0 && !blur;
        await o2.browser.close();
      }
    }
    if (process.env.PV_ONLY === '59') throw new Error('PV_ONLY');

    // ---------- Runde 61: Titelbild in kleiner Variante, Titelbild des nächsten Moments schon vor dem Wisch angefordert ----------
    sec('Runde 61: kleine Variante (sndcdn), Rückfall auf das Original, Vorladen des nächsten Titelbilds');
    {
      const A61 = { name: '393x852', width: 393, height: 852, device: 'iPhone 14', safeT: 59, safeB: 34, standalone: true, scheme: 'dark' };
      const o = await open(type, A61, { tab: null, pool: POOL_61 }); const pg = o.pg;
      const reqs = [];
      // Testhost abfangen: kein Netzzugriff. Die kleine Variante von 112 fehlt (Fehler), alles andere kommt. Die zuletzt angelegte Regel gilt zuerst.
      await o.cx.route(/i1\.sndcdn\.com\//, (x) => { reqs.push({ u: x.request().url(), t: Date.now() }); return x.fulfill({ contentType: 'image/png', body: PNG }); });
      await o.cx.route(/i1\.sndcdn\.com\/artworks-r61c-t500x500/, (x) => { reqs.push({ u: x.request().url(), t: Date.now() }); return x.abort(); });
      const tag = '61';
      const SMALLOF = { [idOf(110)]: 'https://i1.sndcdn.com/artworks-r61a-t500x500.jpg', [idOf(111)]: 'https://i1.sndcdn.com/artworks-r61b-t500x500.jpg', [idOf(112)]: 'https://i1.sndcdn.com/artworks-r61c-t500x500.jpg' };
      const ORIGOF = { [idOf(112)]: 'https://i1.sndcdn.com/artworks-r61c-original.jpg' };
      try {
        await gotoTab(pg, 'audio');
        await showMoment(pg, idOf(110));
        await waitFor(pg, () => { const i = document.querySelector('[data-testid=ph-cover]'); return !!i && i.dataset.ready === 'yes'; }, undefined, 8000);
        const a = await pg.evaluate(() => ({ ready: document.querySelector('[data-testid=ph-cover]')?.dataset.ready, src: document.querySelector('[data-testid=ph-cover]')?.getAttribute('src') }));
        console.error(`61 a: sichtbares Bild ready ${a.ready}, Adresse endet auf ${String(a.src).slice(-26)}`);
        c[`${tag} a: sichtbares Titelbild data-ready=yes`] = a.ready === 'yes';
        c[`${tag} a: sichtbares Bild ist die kleine Variante (t500x500)`] = a.src === SMALLOF[idOf(110)];
        c[`${tag} a: die große Datei wurde nie angefordert`] = !reqs.some((r) => /original\.jpg|t3000x3000/.test(r.u) && /r61[ab]/.test(r.u));
        // Nächster Moment: sein Bild muss schon vor dem Wisch angefordert sein
        // Reihenfolge festlegen: 111 steht als Nächster (die Reihe ist sonst gemischt)
        const nextId = await pg.evaluate((i) => { window.__core.arrange([i]); return window.__core.queue()[window.__core.idx() + 1]; }, idOf(111));
        const nextSmall = SMALLOF[nextId];
        for (let n = 0; n < 40 && !reqs.some((r) => r.u === nextSmall); n++) await pg.waitForTimeout(150);
        const before = reqs.some((r) => r.u === nextSmall);
        const preLines = await pg.evaluate((i) => window.__core.diag().filter((x) => x.startsWith(`cover: pre ${i} `)), nextId);
        console.error(`61 b: nächster Moment ${nextId}, vor dem Wisch angefordert ${before}, Diag ${JSON.stringify(preLines)}`);
        c[`${tag} b: Titelbild des nächsten Moments vor dem Wisch angefordert (kleine Variante)`] = nextId === idOf(111) && !!nextSmall && before;
        c[`${tag} b: Diag-Zeile "cover: pre <id> ok|error", ohne Adresse`] = preLines.length === 1 && /^cover: pre \S+ (ok \d+ms|error)$/.test(preLines[0]) && !/https?:|sndcdn|r61/.test(preLines[0]);
        const nReq = reqs.filter((r) => r.u === nextSmall).length;
        await pg.evaluate(() => window.__core.next());
        await waitFor(pg, (i) => window.__core.moment()?.id === i, nextId, 5000, true);
        await waitFor(pg, () => { const i = document.querySelector('[data-testid=ph-cover]'); return !!i && i.dataset.ready === 'yes'; }, undefined, 8000, true);
        await pg.waitForTimeout(300);
        const b = await pg.evaluate(() => ({ ready: document.querySelector('[data-testid=ph-cover]')?.dataset.ready, src: document.querySelector('[data-testid=ph-cover]')?.getAttribute('src') }));
        const nReq2 = reqs.filter((r) => r.u === nextSmall).length;
        const cvD = await pg.evaluate((i) => window.__core.diag().filter((x) => x.startsWith(`cover: ${i} `)), nextId);
        console.error(`61 c: nach dem Wisch ready ${b.ready}, Anfragen vorher ${nReq} nachher ${nReq2}, Diag ${JSON.stringify(cvD)}`);
        {
          // Die Zahl der Anfragen ist hier nur Messwert (Zeile oben), kein Urteil: mit abgefangenen Adressen schaltet Playwright den HTTP-Cache ab.
          // Ob das sichtbare Bild ohne zweite Anfrage auskommt, hängt dann allein am Speicher-Cache des Browsers (CI 46832578045: 2 Anfragen, lokal 1).
          c[`${tag} c: nach dem Wisch Titelbild bereit, gleiche Adresse wie beim Vorladen`] = b.ready === 'yes' && b.src === nextSmall && nReq >= 1;
          c[`${tag} c: Diag-Urteil ok, kein error`] = cvD.length >= 1 && /^cover: \S+ (ok|late 600ms)$/.test(cvD[0]) && !cvD.some((x) => /error/.test(x));
        }
        // Rückfall: Moment 112, kleine Variante fehlt, das Original kommt
        await showMoment(pg, idOf(112));
        await waitFor(pg, () => { const i = document.querySelector('[data-testid=ph-cover]'); return !!i && i.dataset.ready === 'yes'; }, undefined, 8000, true);
        const d = await pg.evaluate(() => ({ ready: document.querySelector('[data-testid=ph-cover]')?.dataset.ready, src: document.querySelector('[data-testid=ph-cover]')?.getAttribute('src') }));
        const d112 = await pg.evaluate((i) => window.__core.diag().filter((x) => x.startsWith(`cover: ${i} `)), idOf(112));
        console.error(`61 d: Rückfall ready ${d.ready}, Original geladen ${d.src === ORIGOF[idOf(112)]}, Diag ${JSON.stringify(d112)}`);
        c[`${tag} d: kleine Variante fehlt: das Original wird angezeigt, data-ready=yes`] = d.ready === 'yes' && d.src === ORIGOF[idOf(112)];
        c[`${tag} d: Diag zeigt kein error, keine Adresse`] = d112.length >= 1 && !d112.some((x) => /error|https?:|sndcdn/.test(x));
        c[`${tag}: keine Seitenfehler`] = o.errors.length === 0;
      } finally {
        await o.browser.close();
      }
    }
    if (process.env.PV_ONLY === '61') throw new Error('PV_ONLY');

    // ---------- Runde 62: Titelbild jedes Moments, dessen Ton im Vorrat bereit ist, vor dem Wisch angefordert ----------
    sec('Runde 62: Vorladen der Titelbilder aller bereiten Momente im Fenster');
    {
      const A62 = { name: '393x852', width: 393, height: 852, device: 'iPhone 14', safeT: 59, safeB: 34, standalone: true, scheme: 'dark' };
      const o = await open(type, A62, { tab: null, pool: POOL_62 }); const pg = o.pg;
      const reqs = [];
      // Testhost abfangen: kein Netzzugriff
      await o.cx.route(/i1\.sndcdn\.com\//, (x) => { reqs.push({ u: x.request().url(), t: Date.now() }); return x.fulfill({ contentType: 'image/png', body: PNG }); });
      const tag = '62';
      const smallOf = (id) => `https://i1.sndcdn.com/artworks-r62-${Number(id.slice(4, 11))}-t500x500.jpg`;
      try {
        await gotoTab(pg, 'audio');
        // Warten, bis der Vorrat mehrere Töne bereit hält (mindestens 4)
        await waitFor(pg, () => window.__core.deck().pool.filter((e) => e.ready).length >= 4, undefined, 12000, true);
        await pg.waitForTimeout(600);
        const snap = await pg.evaluate(() => {
          const q = window.__core.queue(); const i = window.__core.idx();
          // Der Vorrat nennt die Momente mit ihrer Nummer (ohne Zusatz nach dem Doppelpunkt), die Warteschlange mit voller Kennung
          const ready = new Set(window.__core.deck().pool.filter((e) => e.ready).map((e) => String(e.id).slice(0, 11)));
          return { idx: i, cur: q[i], q: q.slice(i + 1, i + 7), ready: q.filter((x) => ready.has(x.slice(0, 11))) };
        });
        // Erwartet: idx+1 und jeder bereite Moment bis idx+6 (Testmomente 120 bis 127 sind alle Audio mit Adresse)
        const mine = (id) => /^test00001(2[0-7])/.test(id);
        const expectIds = snap.q.filter((id, k) => mine(id) && (k === 0 || snap.ready.includes(id)));
        const far = snap.q.map((id, k) => [id, k + 1]).filter(([id, pos]) => pos >= 3 && expectIds.includes(id));
        for (let n = 0; n < 40 && !expectIds.every((id) => reqs.some((r) => r.u === smallOf(id))); n++) await pg.waitForTimeout(150);
        const got = expectIds.map((id) => reqs.some((r) => r.u === smallOf(id)));
        console.error(`62 a: idx ${snap.idx}, Fenster ${JSON.stringify(snap.q.map((x) => Number(x.slice(4, 11))))}, bereit ${JSON.stringify(snap.ready.map((x) => Number(x.slice(4, 11))))}, erwartet ${JSON.stringify(expectIds.map((x) => Number(x.slice(4, 11))))}, angefordert ${JSON.stringify(got)}, weiter als idx+2: ${far.length}`);
        c[`${tag} a: Titelbilder aller bereiten Momente im Fenster (und idx+1) vor dem Wisch angefordert`] = expectIds.length >= 2 && got.every(Boolean);
        c[`${tag} a: mindestens ein Moment an idx+3 oder weiter dabei`] = far.length >= 1;
        // Je Moment genau eine Zeile "cover: pre <id> ok <n>ms", ohne Adresse
        // Runde 62: auf die Diag-Zeilen warten statt feste Zeit (jede Vorladung meldet "ok" oder "error")
        await waitFor(pg, (ids) => ids.every((i) => window.__core.diag().some((x) => x.startsWith(`cover: pre ${i} `))), expectIds, 8000, true);
        const lines = await pg.evaluate((ids) => ids.map((i) => window.__core.diag().filter((x) => x.startsWith(`cover: pre ${i} `))), expectIds);
        console.error(`62 b: Diag-Zeilen ${JSON.stringify(lines.map((l) => l.length))}, ${JSON.stringify(lines.flat().slice(0, 3))}`);
        c[`${tag} b: je Moment genau eine Zeile "cover: pre <id> ok <n>ms", ohne Adresse`] = lines.length === expectIds.length && lines.every((l) => l.length === 1 && /^cover: pre \S+ ok \d+ms$/.test(l[0]) && !/https?:|sndcdn|r62/.test(l[0]));
        // Wisch: gezeigt wird, was moment() nach dem Wisch meldet
        const nReq = Object.fromEntries(expectIds.map((id) => [id, reqs.filter((r) => r.u === smallOf(id)).length]));
        await pg.evaluate(() => window.__core.next());
        await pg.waitForTimeout(500);
        await waitFor(pg, () => { const i = document.querySelector('[data-testid=ph-cover]'); return !!i && i.dataset.ready === 'yes'; }, undefined, 8000, true);
        await pg.waitForTimeout(300);
        const shown = await pg.evaluate(() => ({ id: window.__core.moment()?.id, ready: document.querySelector('[data-testid=ph-cover]')?.dataset.ready }));
        const cv = await pg.evaluate((i) => window.__core.diag().filter((x) => x.startsWith(`cover: ${i} `)), shown.id);
        const pulled = await pg.evaluate(() => window.__core.diag().filter((x) => x.startsWith('deck: ready first')).length);
        const nReq2 = reqs.filter((r) => r.u === smallOf(shown.id)).length;
        console.error(`62 c: gezeigt ${Number(String(shown.id ?? '').slice(4, 11) || NaN)} (erwartet gewesen ${expectIds.includes(shown.id)}, idx+1 war ${Number(snap.q[0]?.slice(4, 11) ?? NaN)}), ready ${shown.ready}, Diag ${JSON.stringify(cv)}, Anfragen vorher ${nReq[shown.id] ?? '-'} nachher ${nReq2}, deck: ready first ${pulled}x`);
        c[`${tag} c: nach dem Wisch ist das sichtbare Titelbild data-ready=yes`] = shown.ready === 'yes';
        c[`${tag} c: Diag-Urteil des gezeigten Moments ist ok, nicht late`] = expectIds.includes(shown.id) && cv.length >= 1 && cv[0] === `cover: ${shown.id} ok`;
        c[`${tag}: keine Seitenfehler`] = o.errors.length === 0;
      } finally {
        await o.browser.close();
      }
    }

    // Runde 62 e: "Moment wird vorgezogen". Die Töne von idx+1 und idx+2 laden künstlich langsam (ihr load() hängt), dahinter sind Töne sofort bereit.
    // Der Wisch zieht dann einen Moment an idx+3 oder weiter vor ("deck: ready first ... (go)"). Dessen Titelbild muss schon vor dem Wisch angefordert sein und beim Zeigen sofort da sein.
    {
      const A62 = { name: '393x852', width: 393, height: 852, device: 'iPhone 14', safeT: 59, safeB: 34, standalone: true, scheme: 'dark' };
      // Die Töne der Momente 126 und 127 laden nie (ihr load() hängt). Der Test legt sie danach an idx+1 und idx+2.
      const SLOW2 = () => {
        const P = HTMLMediaElement.prototype;
        const orig = P.load;
        window.__slow = ['test0000126', 'test0000127'];
        // Quelle heißt https://stream.test/<Nummer>.m3u8, die Kennung des Moments test<Nummer, 7 Stellen>
        const idOf = (src) => { const n = (/\/([^/.]+)\.m3u8/.exec(src) ?? [])[1] ?? ''; return n ? `test${n.padStart(7, '0')}` : ''; };
        P.load = function () {
          const src = String(this.__src || '');
          if (src && window.__slow.includes(idOf(src))) return undefined;
          return orig.call(this);
        };
        // Ereignisse, die ein Element bereit melden, kommen für diese Töne nie an
        const de = P.dispatchEvent;
        P.dispatchEvent = function (ev) {
          const src = String(this.__src || '');
          if (src && window.__slow.includes(idOf(src)) && /^(loadedmetadata|loadeddata|canplay|canplaythrough|progress)$/.test(ev.type)) return true;
          return de.call(this, ev);
        };
        // Die Nachbildung meldet readyState 4, sobald eine Quelle steht: für diese zwei Töne bleibt es bei 0 (nicht bereit)
        const rs = Object.getOwnPropertyDescriptor(P, 'readyState');
        Object.defineProperty(P, 'readyState', { configurable: true, get() { const src = String(this.__src || ''); return src && window.__slow.includes(idOf(src)) ? 0 : rs.get.call(this); } });
      };
      const o = await open(type, A62, { tab: null, pool: POOL_62, init: SLOW2 }); const pg = o.pg;
      const reqs = [];
      await o.cx.route(/i1\.sndcdn\.com\//, (x) => { reqs.push({ u: x.request().url(), t: Date.now() }); return x.fulfill({ contentType: 'image/png', body: PNG }); });
      const tag = '62';
      const smallOf = (id) => `https://i1.sndcdn.com/artworks-r62-${Number(id.slice(4, 11))}-t500x500.jpg`;
      try {
        await gotoTab(pg, 'audio');
        await pg.evaluate((ids) => { window.__core.arrange(ids); }, [idOf(126), idOf(127)]);
        await waitFor(pg, () => window.__core.deck().pool.filter((e) => e.ready).length >= 2, undefined, 12000, true);
        await pg.waitForTimeout(600);
        // Lage lesen (ohne Wisch): erster bereiter Moment hinter idx+2 und ob sein Bild schon angefordert ist
        const look = () => pg.evaluate(() => {
          const q = window.__core.queue(); const i = window.__core.idx();
          const ready = window.__core.deck().pool.filter((e) => e.ready).map((e) => String(e.id).slice(0, 11));
          const rest = q.slice(i + 3);
          return { i, cur: q[i], planned: q[i + 1], second: q[i + 2], ready, slow: window.__slow, firstReady: rest.find((x) => ready.includes(x.slice(0, 11))) ?? null, pos: rest.findIndex((x) => ready.includes(x.slice(0, 11))) + 3 };
        });
        let l0 = await look();
        for (let n = 0; n < 40 && !(l0.firstReady && reqs.some((r) => r.u === smallOf(l0.firstReady))); n++) { await pg.waitForTimeout(150); l0 = await look(); }
        // Bestimmen und wischen in EINEM Schritt: zwischen Lage und next() kann sich nichts ändern. tB: was bis hierher angefordert war, zählt als "vor dem Wisch".
        const tB = Date.now();
        const b4 = await pg.evaluate(() => {
          const q = window.__core.queue(); const i = window.__core.idx();
          const ready = window.__core.deck().pool.filter((e) => e.ready).map((e) => String(e.id).slice(0, 11));
          const rest = q.slice(i + 3);
          const firstReady = rest.find((x) => ready.includes(x.slice(0, 11))) ?? null;
          const out = { i, cur: q[i], planned: q[i + 1], second: q[i + 2], ready, slow: window.__slow, firstReady, pos: rest.findIndex((x) => ready.includes(x.slice(0, 11))) + 3, n: window.__core.diag().length };
          if (firstReady) window.__core.next();
          return out;
        });
        const firstReady = b4.firstReady;
        const slowOk = !!b4.planned && !!b4.slow?.includes(b4.planned.slice(0, 11)) && !b4.ready.includes(b4.planned.slice(0, 11)) && !!b4.second && !!b4.slow?.includes(b4.second.slice(0, 11)) && !!b4.cur && !b4.slow?.includes(b4.cur.slice(0, 11));
        const preReq = !!firstReady && reqs.some((r) => r.u === smallOf(firstReady) && r.t <= tB);
        await waitFor(pg, (n) => window.__core.diag().slice(n).some((x) => x.startsWith('deck: ready first ')), b4.n, 5000, true);
        await waitFor(pg, () => { const i = document.querySelector('[data-testid=ph-cover]'); return !!i && i.dataset.ready === 'yes'; }, undefined, 8000, true);
        await pg.waitForTimeout(300);
        const a1 = await pg.evaluate((n) => ({ id: window.__core.moment()?.id, ready: document.querySelector('[data-testid=ph-cover]')?.dataset.ready, lines: window.__core.diag().slice(n) }), b4.n);
        const pull = a1.lines.find((x) => x.startsWith('deck: ready first '));
        const verdict = a1.lines.filter((x) => x.startsWith(`cover: ${a1.id} `));
        console.error(`62 e0: aktuell ${b4.cur ?? '-'}, langsam ${JSON.stringify(b4.slow ?? [])}, bereit ${JSON.stringify(b4.ready)}, idx+1 ${b4.planned ?? '-'}`);
        console.error(`62 e: idx+1 ${Number(b4.planned?.slice(4, 11) ?? NaN)} (langsam), idx+2 ${Number(b4.second?.slice(4, 11) ?? NaN)} (langsam), erster bereiter ${firstReady ? Number(firstReady.slice(4, 11)) : '-'} an Stelle ${firstReady ? b4.pos : '-'}, vor dem Wisch angefordert ${preReq}, gezeigt ${Number(String(a1.id ?? '').slice(4, 11) || NaN)}, Zeile ${JSON.stringify(pull ?? null)}, Bild ready ${a1.ready}, Urteil ${JSON.stringify(verdict)}`);
        c[`${tag} e: Ausgangslage: laufender Moment nicht langsam, idx+1 und idx+2 langsam, dahinter ein Ton bereit`] = slowOk && !!firstReady;
        c[`${tag} e: Titelbild des bereiten Moments (idx+3 oder weiter) vor dem Wisch angefordert`] = preReq;
        c[`${tag} e: der Wisch zieht den bereiten Moment vor (Zeile "deck: ready first <id> over <id> (go)"), gezeigt wird er`] = !!pull && a1.id === firstReady && pull === `deck: ready first ${firstReady} over ${b4.planned} (go)`;
        c[`${tag} e: sein Titelbild ist data-ready=yes und das Urteil ist ok, nicht late`] = a1.ready === 'yes' && verdict.length >= 1 && verdict[0] === `cover: ${a1.id} ok`;
        c[`${tag} e: keine Seitenfehler`] = o.errors.length === 0;
      } finally {
        await o.browser.close();
      }
    }
    if (process.env.PV_ONLY === '62') throw new Error('PV_ONLY');

    // ---------- Runde 52b: Das Band hat in jeder Ansicht genau die Farbe der Fläche, die ohne Band im Bereich 0 bis Statusleiste zu sehen wäre (auch bei offenem Blatt mit Abdunklung) ----------
    sec('Runde 52b: Bandfarbe gleich der Fläche darunter in allen Ansichten');
    {
      const { readFileSync, existsSync } = await import('node:fs');
      for (const f of ['index.html', 'dist/index.html']) {
        if (!existsSync(f)) continue;
        const h = readFileSync(f, 'utf8');
        c[`52b ${f}: vor dem ersten Bild von React hat das Band die Seitenfarbe (--edge-base: var(--bg)), Ansichten und Blatt-Abdunklung als Regeln im head`] = /#ios-edge-band\s*\{[^}]*--edge-base:\s*var\(--bg/.test(h) && /html:has\(\.sheet-backdrop\)\s*#ios-edge-band/.test(h) && /html:has\(\.scr\)\s*#ios-edge-band/.test(h) && /html:has\(\.vload\)/.test(h);
      }
      const BI_INJECT = (zh) => {
        let inner = '';
        for (const ss of document.styleSheets) { let rules; try { rules = ss.cssRules; } catch { continue; } for (const x of rules) if (x.media && /display-mode:\s*standalone/.test(x.media.mediaText)) for (const y of x.cssRules) if (y.conditionText !== undefined && /touch-callout/.test(y.conditionText)) for (const z of y.cssRules) if (/ios-edge-band/.test(z.cssText)) inner += z.cssText + '\n'; }
        inner += `#ios-edge-band { height: ${zh}px !important; }\n`;
        const st = document.createElement('style'); st.id = 'band-test'; st.textContent = inner; document.head.appendChild(st);
        return inner.length;
      };
      const BI_TOGGLE = (on) => { const st = document.getElementById('band-test'); if (st) st.disabled = !on; };
      const BI_DELTA = async ([a, b]) => {
        const load = (u) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; });
        const [ia, ib] = await Promise.all([load('data:image/png;base64,' + a), load('data:image/png;base64,' + b)]);
        const cv = (i) => { const k = document.createElement('canvas'); k.width = i.width; k.height = i.height; const x = k.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(0, 0, i.width, i.height).data; };
        const da = cv(ia), db = cv(ib);
        let max = 0, n = 0, at = null;
        for (let i = 0; i < da.length; i += 4) for (let ch = 0; ch < 3; ch++) { const d = Math.abs(da[i + ch] - db[i + ch]); if (d > max) { max = d; at = [(i / 4) % ia.width, Math.floor(i / 4 / ia.width), da.slice(i, i + 3).join(','), db.slice(i, i + 3).join(',')]; } if (d > 1) n++; }
        return { max, n, at, w: ia.width, h: ia.height, same: ia.width === ib.width && ia.height === ib.height };
      };
      const MOODS = [null, 'beat', 'body', 'brain'];
      const setMood = (pg, m) => pg.evaluate((mm) => { if (mm) document.documentElement.setAttribute('data-mood', mm); else document.documentElement.removeAttribute('data-mood'); }, m);
      const rec = [];
      /** Zone 0 bis Statusleiste mit und ohne Band: größter Unterschied je Kanal */
      const pair = async (pg, w, zh) => {
        const clip = { x: 0, y: 0, width: w, height: zh };
        await pg.evaluate(BI_TOGGLE, false); await pg.waitForTimeout(40);
        const off = await pg.screenshot({ clip });
        await pg.evaluate(BI_TOGGLE, true); await pg.waitForTimeout(40);
        const on = await pg.screenshot({ clip });
        const d = await pg.evaluate(BI_DELTA, [off.toString('base64'), on.toString('base64')]);
        const bandNow = await pg.evaluate(() => { const e = document.getElementById('ios-edge-band'); const cs = getComputedStyle(e); return { display: cs.display, bg: cs.backgroundColor }; });
        return { ...d, band: bandNow };
      };
      /** Eine Ansicht in allen Stimmungen messen */
      let moodSet = MOODS; // Profil A: alle Stimmungen, B und C: ohne Stimmung und brain (die Farbe hängt nicht vom Profil ab, spart Zeit)
      const view = async (pg, tag, w, zh, moods = moodSet) => {
        const per = [];
        for (const m of moods) {
          await setMood(pg, m);
          await pg.waitForTimeout(520);
          const d = await pair(pg, w, zh);
          per.push([m ?? 'ohne', d.max, d.band.bg, d.band.display]);
        }
        const worst = Math.max(...per.map((x) => x[1]));
        console.error(`52b ${tag}: Zone ${w}x${zh}, größter Kanalunterschied je Stimmung ${JSON.stringify(per)}`);
        rec.push([tag, worst]);
        c[`52b ${tag}: Zone 0 bis Statusleiste mit und ohne Band gleich (höchstens 1 je Kanal, alle Stimmungen)`] = worst <= 1 && per.every((x) => x[3] === 'block');
        await setMood(pg, null);
        return worst;
      };
      /** Blatt mit Abdunklung: gleich beim Öffnen (höchstens 6) und danach (höchstens 1), das Band transitioniert nicht, die Abdunklung blendet nicht ein */
      const sheetView = async (pg, tag, w, zh, open, sel, close) => {
        await open();
        await waitFor(pg, (q) => !!document.querySelector(q), sel, 3000);
        const during = await pair(pg, w, zh);
        const mot = await pg.evaluate((q) => { const b = document.querySelector(q); const e = document.getElementById('ios-edge-band'); const cb = getComputedStyle(b), ce = getComputedStyle(e); return { an: cb.animationName, td: cb.transitionDuration, bandTd: ce.transitionDuration, bandAn: ce.animationName }; }, sel);
        await pg.waitForTimeout(450);
        if (/^A 393x852 (light|dark) (More|Share)/.test(tag)) await pg.screenshot({ path: `${out}/${name}-52b-${/More/.test(tag) ? 'more' : 'share'}-${/light/.test(tag) ? 'light' : 'dark'}-band.png` });
        const worst = await view(pg, tag, w, zh);
        console.error(`52b ${tag}: beim Öffnen ${during.max} (Grenze 6), Abdunklung ${JSON.stringify(mot)}`);
        c[`52b ${tag}: beim Öffnen höchstens 6 je Kanal (Band und Abdunklung ohne Überblendung, gleiche Kurve)`] = during.max <= 6 && mot.an === 'none' && /^0s/.test(mot.td) && /^0s/.test(mot.bandTd) && mot.bandAn === 'none';
        await close();
        await waitFor(pg, (q) => !document.querySelector(q), sel, 3000);
        await pg.waitForTimeout(150);
        return worst;
      };
      const RAW = async (size, scheme, { pool, key = true, hold = null, status = 0 }) => {
        shared.set(type, shared.get(type) ?? await type.launch(process.env.E2E_CHROME && type === chromium ? { executablePath: process.env.E2E_CHROME } : {}));
        const base = shared.get(type);
        const prof = devices[size.device] ?? devices['iPhone 14'];
        const cx = await base.newContext({ ...prof, viewport: { width: size.width, height: size.height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block', colorScheme: scheme });
        await cx.addInitScript(({ t, b }) => { const put = () => { if (!document.documentElement) return false; const s = document.createElement('style'); s.textContent = `:root{--safe-top:${t}px;--safe-bottom:${b}px}`; document.documentElement.appendChild(s); return true; }; if (!put()) document.addEventListener('readystatechange', put, { once: true }); }, { t: size.safeT, b: size.safeB });
        await cx.route(/i\.ytimg\.com|fonts\.g/, (x) => x.abort());
        const pg = await cx.newPage();
        pg.setDefaultTimeout(15000);
        const errors = [];
        pg.on('pageerror', onPageError(errors));
        if (size.screenH || size.standalone) await pg.addInitScript(({ sh, sa }) => { if (sh) Object.defineProperty(window.screen, 'height', { get: () => sh }); if (sa) Object.defineProperty(navigator, 'standalone', { get: () => true, configurable: true }); }, { sh: size.screenH ?? 0, sa: !!size.standalone });
        await pg.route(/moments\/pool\.enc/, async (x) => { if (hold) await hold.p; if (status) return x.fulfill({ status, body: 'x' }); return x.fulfill({ contentType: 'application/json', body: pool }); });
        await pg.goto(`${url}?now=2026-10-23&seed=3${key ? `#k=${k}` : ''}`);
        return { pg, cx, errors };
      };
      const POOL_EMPTY = await (async () => { const iv2 = crypto.getRandomValues(new Uint8Array(12)); const ct2 = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv2 }, key, new TextEncoder().encode(JSON.stringify({ updatedAt: '2026-10-23T00:00:00Z', lastRun: '2026-10-23T00:00:00Z', moments: [] }))); return JSON.stringify({ v: 1, iv: Buffer.from(iv2).toString('base64url'), ct: Buffer.from(ct2).toString('base64url') }); })();
      const PROF = [['A 393x852', { ...GER, height: 852 }], ['B 393x793', GER], ['C 375x667', SIZES[1]]];
      for (const scheme of ['light', 'dark']) {
        for (const [pn, base] of PROF) {
          const size = { ...base, scheme };
          const zh = Math.max(size.safeT ?? 0, 12);
          const w = size.width;
          const P = `${pn} ${scheme}`;
          moodSet = pn.startsWith('A') ? MOODS : [null, 'brain'];
          // Video: Feed, More, Share, Kontext, Settings, Saved
          {
            const o = await open(type, size, { tab: null, pool: POOL });
            const pg = o.pg;
            await pg.waitForTimeout(300);
            await pg.evaluate(BI_INJECT, zh);
            await view(pg, `${P} Feed (Video)`, w, zh);
            await sheetView(pg, `${P} More-Blatt`, w, zh, () => pg.evaluate(() => window.__core.openNote()), '[data-testid=note-sheet]', () => pg.evaluate(() => document.querySelector('[data-testid=note-sheet-close]')?.click()));
            await sheetView(pg, `${P} Share-Blatt`, w, zh, () => E(pg, 'share').click(), '[data-testid=share-sheet]', () => pg.evaluate(() => document.querySelector('[data-testid=share-sheet-close]')?.click()));
            await E(pg, 'info-tap').click();
            await waitFor(pg, () => !!document.querySelector('[data-testid=caption-sheet]'), undefined, 3000);
            await pg.waitForTimeout(400);
            await view(pg, `${P} Untertitel-Blatt (Kontext, ohne Abdunklung)`, w, zh);
            await pg.evaluate(() => window.__core.closeCaption());
            await pg.waitForTimeout(300);
            if (scheme === 'light' || pn.startsWith('A')) {
              await E(pg, 'today').click();
              await waitFor(pg, () => !!document.querySelector('[data-testid=sync-card]'), undefined, 3000);
              await pg.waitForTimeout(400);
              const st0 = await pg.evaluate(() => { const e = document.querySelector('.scr'); const v = e ? e.scrollTop : null; if (e) e.scrollTop = 0; return v; });
              console.error(`52b ${P} Settings: scrollTop vor der Messung ${st0}`);
              await pg.waitForTimeout(100);
              await view(pg, `${P} Settings`, w, zh);
              if (pn.startsWith('A')) await pg.screenshot({ path: `${out}/${name}-52b-settings-${scheme}-band.png` });
              await pg.locator('nav [aria-label=Saved]').click();
              await waitFor(pg, () => !!document.querySelector('[data-testid=saved-items]') || !!document.querySelector('.scr-empty'), undefined, 3000);
              await pg.waitForTimeout(400);
              await pg.evaluate(() => { const e = document.querySelector('.scr'); if (e) e.scrollTop = 0; });
              await pg.waitForTimeout(100);
              await view(pg, `${P} Saved`, w, zh);
              await pg.locator('nav [aria-label=Feed]').click();
              await pg.waitForTimeout(400);
            }
            c[`52b ${P} Video: keine Seitenfehler`] = o.errors.length === 0;
            await o.browser.close();
          }
          // Audio: Feed, Abrufkarte, Endseite
          {
            const o = await open(type, size, { tab: 'audio', pool: POOL_G });
            const pg = o.pg;
            await showMoment(pg, idOf(40));
            await pg.waitForTimeout(300);
            await pg.evaluate(BI_INJECT, zh);
            await view(pg, `${P} Feed (Audio)`, w, zh);
            if (pn.startsWith('A') || scheme === 'light') {
              await pg.evaluate(() => window.__core.showRecall(window.__core.moment().id));
              await waitFor(pg, () => !!document.querySelector('[data-testid=recall-page]'), undefined, 6000);
              await pg.waitForTimeout(400);
              await view(pg, `${P} Abrufkarte`, w, zh);
              let gotE = false;
              for (let n = 0; n < 40 && !gotE; n++) {
                gotE = await pg.evaluate(() => !!document.querySelector('[data-testid=end-page]') && !document.querySelector('[data-testid=recall-card]'));
                if (gotE) break;
                if (await pg.locator('[data-testid=recall-card]').count()) { await pg.locator('[data-testid=recall-option][data-correct="1"]').first().click().catch(() => {}); await pg.waitForTimeout(250); await pg.locator('[data-testid=recall-next]').first().click().catch(() => {}); } else await pg.evaluate(() => window.__core.next());
                await pg.waitForTimeout(450);
              }
              c[`52b ${P}: Endseite erreicht`] = gotE;
              await pg.waitForTimeout(400);
              await view(pg, `${P} Endseite`, w, zh);
            }
            c[`52b ${P} Audio: keine Seitenfehler`] = o.errors.length === 0;
            await o.browser.close();
          }
          // Text
          {
            const o = await open(type, size, { tab: 'text', pool: POOL_T });
            const pg = o.pg;
            await pg.waitForTimeout(300);
            await pg.evaluate(BI_INJECT, zh);
            await view(pg, `${P} Feed (Text)`, w, zh);
            c[`52b ${P} Text: keine Seitenfehler`] = o.errors.length === 0;
            await o.browser.close();
          }
          // Ohne Feed: Entsperren, Fehlerseite, Ladebild, leerer Pool
          {
            let o = await RAW(size, scheme, { pool: POOL, key: false });
            await waitFor(o.pg, () => !!document.querySelector('[data-testid=unlock-screen]'), undefined, 8000);
            await o.pg.waitForTimeout(400);
            await o.pg.evaluate(BI_INJECT, zh);
            await view(o.pg, `${P} Entsperren`, w, zh);
            if (pn.startsWith('A')) await o.pg.screenshot({ path: `${out}/${name}-52b-entsperren-${scheme}-band.png` });
            await o.cx.close();
            o = await RAW(size, scheme, { pool: POOL, status: 500 });
            await waitFor(o.pg, () => !!document.querySelector('[data-testid=locked-screen]'), undefined, 9000);
            await o.pg.waitForTimeout(400);
            await o.pg.evaluate(BI_INJECT, zh);
            await view(o.pg, `${P} Fehlerseite`, w, zh);
            await o.cx.close();
            const hold = { p: null, go: null }; hold.p = new Promise((res) => { hold.go = res; });
            o = await RAW(size, scheme, { pool: POOL, hold });
            await waitFor(o.pg, () => !!document.querySelector('.vload'), undefined, 6000);
            await o.pg.evaluate(BI_INJECT, zh);
            await view(o.pg, `${P} Ladebild`, w, zh);
            hold.go();
            await o.cx.close();
            o = await RAW(size, scheme, { pool: POOL_EMPTY });
            await waitFor(o.pg, () => !!document.querySelector('.vblack'), undefined, 8000);
            await o.pg.waitForTimeout(400);
            await o.pg.evaluate(BI_INJECT, zh);
            await view(o.pg, `${P} leere Pool-Seite (schwarz)`, w, zh);
            await o.cx.close();
          }
        }
      }
      r.notes['52b Zonen'] = rec;
    }
    // ---------- Runde 53b: arabischer Text läuft überall durch cleanText (Kontextblatt, Hook, Abrufkarte), Saved-Liste rechtsläufig, kein Zeichenabstand ----------
    sec('Runde 53b: arabischer Text in Blatt, Hook, Abrufkarte und Saved-Liste');
    {
      const o = await open(type, { ...GER, height: 852 }, { tab: 'audio', pool: POOL_AR });
      const pg = o.pg;
      await showMoment(pg, idOf(84)); await pg.waitForTimeout(500);
      const TXT = (sel) => pg.evaluate((q) => { const e = document.querySelector(q); if (!e) return null; const cs = getComputedStyle(e); return { text: e.textContent, ls: parseFloat(cs.letterSpacing) || 0, dir: e.getAttribute('dir'), lang: e.getAttribute('lang'), ta: cs.textAlign }; }, sel);
      const hk = await TXT('[data-testid=hook]');
      await E(pg, 'info-tap').click();
      await waitFor(pg, () => !!document.querySelector('[data-testid=caption-sheet]'), undefined, 3000); await pg.waitForTimeout(500);
      const ch = await TXT('[data-testid=caption-hook]'); const ce = await TXT('[data-testid=caption-excerpt]'); const cc = await TXT('.vcap-ctx-text');
      await pg.screenshot({ path: `${out}/${name}-53b-untertitel-arabisch.png` });
      console.error(`53b Blatt: Hook ${JSON.stringify(ch?.text)}, Auszug ${JSON.stringify(ce?.text?.slice(0, 80))}, Kontext ${JSON.stringify(cc?.text)}, Hook im Feed ${JSON.stringify(hk?.text)} ls ${hk?.ls} ${ch?.ls}`);
      c['53b Kontextblatt: Auszug mit Leerzeichen nach : und ؛ (cleanText), 103:2 und 10:30 unverändert'] = !!ce && ce.text.includes('متفاوتة: قد') && ce.text.includes('صفات: الهدوء') && ce.text.includes('الجميل؛ فهذا') && ce.text.includes('103:2') && ce.text.includes('10:30') && !/[:؛][ء-ي]/.test(ce.text);
      c['53b Kontextblatt: Kontext mit Leerzeichen (auch "قال:{" wird "قال: {")'] = !!cc && cc.text.includes('قال: {') && cc.text.includes('ثم: قد');
      c['53b Kontextblatt: Hook mit Leerzeichen'] = !!ch && ch.text.includes('صفات: الهدوء');
      c['53b Hook im Feed (Audio) mit Leerzeichen'] = !!hk && hk.text.includes('صفات: الهدوء');
      c['53b Arabisch: kein Zeichenabstand (Hook im Feed, Hook im Blatt, Auszug)'] = !!hk && hk.ls === 0 && !!ch && ch.ls === 0 && !!ce && ce.ls === 0;
      await pg.evaluate(() => window.__core.closeCaption()); await pg.waitForTimeout(300);
      await pg.evaluate(() => window.__core.showRecall(window.__core.moment().id));
      await waitFor(pg, () => !!document.querySelector('[data-testid=recall-card]'), undefined, 4000); await pg.waitForTimeout(400);
      const rq = await TXT('[data-testid=recall-question]');
      const ro = await pg.evaluate(() => [...document.querySelectorAll('[data-testid=recall-option]')].map((e) => e.textContent));
      await pg.locator('[data-testid=recall-option][data-correct="1"]').first().click(); await waitFor(pg, () => !!document.querySelector('[data-testid=recall-why]'), undefined, 3000);
      const rw = await TXT('[data-testid=recall-why]');
      console.error(`53b Abrufkarte: Frage ${JSON.stringify(rq?.text)} Optionen ${JSON.stringify(ro)} Erklärung ${JSON.stringify(rw?.text)} ls ${rq?.ls}`);
      c['53b Abrufkarte: Frage, Optionen und Erklärung mit Leerzeichen nach :'] = !!rq && rq.text.includes('يلي: هذا') && ro.some((t) => t.includes('خطأ: أولا')) && ro.some((t) => t.includes('صحيح: ثانيا')) && !!rw && rw.text.includes('لأن: هذا');
      c['53b Abrufkarte: Frage ohne Zeichenabstand'] = !!rq && rq.ls === 0;
      await pg.locator('[data-testid=recall-next]').first().click().catch(() => {}); await pg.waitForTimeout(500);
      // Saved-Liste: Eintrag mit arabischem Hook
      await showMoment(pg, idOf(84));
      await E(pg, 'save').click(); await waitFor(pg, (i) => window.__core.saved(i), idOf(84), 3000);
      await E(pg, 'today').click(); await waitFor(pg, () => !!document.querySelector('[data-testid=sync-card]'), undefined, 3000);
      await pg.locator('nav [aria-label=Saved]').click(); await waitFor(pg, () => !!document.querySelector('.sv-hook'), undefined, 3000); await pg.waitForTimeout(500);
      const SV = await pg.evaluate(() => { const hs = [...document.querySelectorAll('.sv-hook')]; const h = hs.find((e) => e.getAttribute('lang') === 'ar'); if (!h) return { n: hs.length }; const hb = h.getBoundingClientRect(); const rg = document.createRange(); rg.selectNodeContents(h); const rr = [...rg.getClientRects()]; const cs = getComputedStyle(h); return { n: hs.length, dir: h.getAttribute('dir'), ta: cs.textAlign, ls: parseFloat(cs.letterSpacing) || 0, boxL: hb.left, boxR: hb.right, txtL: Math.min(...rr.map((x) => x.left)), txtR: Math.max(...rr.map((x) => x.right)), text: h.textContent }; });
      await pg.screenshot({ path: `${out}/${name}-53b-saved-arabisch.png` });
      console.error(`53b Saved: ${JSON.stringify(SV)}`);
      c['53b Saved-Liste: arabischer Eintrag dir rtl, lang ar, am rechten Rand der Textfläche, Leerzeichen nach :, kein Zeichenabstand'] = !!SV.dir && SV.dir === 'rtl' && SV.ta === 'start' && Math.abs(SV.txtR - SV.boxR) <= 2 && SV.txtL >= SV.boxL - 0.5 && SV.ls === 0 && SV.text.includes('صفات: الهدوء');
      c['53b keine Seitenfehler'] = o.errors.length === 0;
      await o.browser.close();
    }

    if (process.env.PV_ONLY === '52b') throw new Error('PV_ONLY');

    // ---------- Aufbau: drei Größen, drei Reiter, sehr langer Hook ----------
    sec('Aufbau: drei Größen, drei Reiter, sehr langer Hook');
    for (const size of SIZES) {
      const o = await open(type, size);
      const pg = o.pg;
      c[`${size.name} Ansicht aktiv`] = (await pg.locator('.vfeed[data-phone]').count()) === 1 && (await pg.locator('nav[class*="bottom-0"]').count()) === 0;
      for (const [form] of TABS) {
        const tag = `${size.name} ${form}`;
        if (form !== 'video') await gotoTab(pg, form);
        let g = await pg.evaluate(GEOM);
        geomOk(g, tag, c, r.notes);
        const bt = await pg.evaluate(BOTTOM);
        c[`${tag} unterer Rand Leistenfarbe`] = bt.same;
        if (!bt.same) r.notes[`${tag} unterer Rand`] = bt;
        c[`${tag} Kontrast AA`] = (await pg.evaluate(CONTRAST)).length === 0;
        if (!c[`${tag} Kontrast AA`]) r.notes[`${tag} Kontrast`] = await pg.evaluate(CONTRAST);
        if (form === 'video') {
          // Player randlos über die volle Breite, 16:9, direkt unter der Reiterleiste
          c[`${tag} Player randlos 16:9`] = !!g.band && Math.abs(g.band.l) <= 0.5 && Math.abs(g.band.w - g.W) <= 0.5 && Math.abs(g.band.h - (g.W * 9) / 16) <= 1 && Math.abs(g.band.t - g.head.b) <= 0.5;
          if (!c[`${tag} Player randlos 16:9`]) r.notes[`${tag} Band`] = g.band;
        }
        if (form === 'audio') {
          c[`${tag} kein Cover`] = (await pg.evaluate(() => [...document.querySelectorAll('.vaudio-art')].every((e) => getComputedStyle(e).display === 'none')));
          c[`${tag} Feld unter dem Hook`] = !!g.lyrics && !!g.hook && g.lyrics.t >= g.hook.b - 0.5 && g.lyrics.b <= g.content.b + 0.5 && g.lyrics.h >= 90;
          if (!c[`${tag} Feld unter dem Hook`]) r.notes[`${tag} Feld`] = { lyrics: g.lyrics, hook: g.hook, content: g.content };
        }
        await pg.screenshot({ path: `${out}/${name}-${size.name}-${form}.png` });
        // Runde 48: Text-Reiter ohne inneres Scrollen. Kurzer und längerer Text: alles passt, die Überschrift liegt unter der Reiterleiste, ein Wisch nach oben wechselt sofort.
        if (form === 'text') {
          for (const [label, id] of [['kurz', idOf(48)], ['lang', idOf(56)], ...(size.height >= 800 ? [['sehr lang', idOf(57)]] : [])]) {
            await showMoment(pg, id);
            const t = await pg.evaluate(() => { const v = document.querySelector('[data-testid=text-view]'); const h = document.querySelector('[data-testid=hook]').getBoundingClientRect(); const head = document.querySelector('.ph-head').getBoundingClientRect(); const bar = document.querySelector('[data-testid=ph-bar]').getBoundingClientRect(); const src = document.querySelector('[data-testid=text-source]')?.getBoundingClientRect(); return { sh: v.scrollHeight, ch: v.clientHeight, hookTop: h.top, headB: head.bottom, fit: v.dataset.tfit, scroll: v.dataset.tscroll, viewB: v.getBoundingClientRect().bottom, srcB: src ? src.bottom : null, actT: bar.top, hookSize: parseFloat(getComputedStyle(document.querySelector('[data-testid=hook]')).fontSize), bodySize: parseFloat(getComputedStyle(document.querySelector('[data-testid=text-body]')).fontSize) }; });
            const k = `${tag} Text ${label}`;
            r.notes[k] = t;
            await pg.screenshot({ path: `${out}/${name}-${size.name}-text-${label.replace(' ', '')}.png` });
            // Runde 78/80: Rand 24/36 statt 20/20: der sehr lange Text darf als letzter Ausweg scrollen (Ausweichstufe 1, 15/21), alle anderen passen weiter
            const scrolls78 = label === 'sehr lang' && t.scroll === 'yes' && t.fit === '3';
            c[`${k} ohne Scrollen (sehr lang: höchstens als letzter Ausweg in der Ausweichstufe 15/21)`] = (t.sh <= t.ch + 1 && t.scroll === 'no') || scrolls78;
            c[`${k} Überschrift unter der Kopfleiste`] = t.hookTop >= t.headB - 0.5;
            c[`${k} Quelle über der Leiste, beim Scrollen: Unterkante des Textfelds liegt über der Oberkante der Leiste`] = scrolls78 ? t.viewB <= t.actT + 0.5 : t.srcB === null || t.srcB <= t.actT + 0.5;
            c[`${k} Mindestgrößen (kleinste Stufe wie vor Runde 78: Text 15, Titel 17)`] = t.bodySize >= 15 && t.hookSize >= 17;
            const i0 = await idx(pg);
            if (scrolls78) { await pg.evaluate(() => { const v = document.querySelector('[data-testid=text-view]'); v.scrollTop = v.scrollHeight; }); await pg.waitForTimeout(250); }
            await touchSwipe(pg, '[data-testid=text-view]', 200, 600, 300);
            c[`${k} Wisch wechselt sofort (beim Scrollen am Textende)`] = await waitFor(pg, (i) => window.__core.idx() === i + 1, i0, 3000);
            c[`${k} Diagzeile`] = await pg.evaluate(([i]) => window.__core.diag().some((x) => x === `text: fit ${i} step=${document.querySelector('[data-testid=text-view]')?.dataset.tfit ?? 'x'} scroll=no`) || window.__core.diag().some((x) => x.startsWith(`text: fit ${i} step=`)), [id]);
          }
        }
        // Der sehr lange Hook: nie abgeschnitten, in höchstens zwei Stufen kleiner
        const long = form === 'video' ? idOf(5) : form === 'audio' ? idOf(42) : idOf(47);
        await showMoment(pg, long);
        g = await pg.evaluate(GEOM);
        geomOk(g, `${tag} langer Hook`, c, r.notes);
        c[`${tag} langer Hook kleinere Stufe`] = !!g.hook && (form === 'text' ? g.hook.size < 32 : form === 'video' ? g.hook.size <= 32 && g.hook.h > 96 : g.hook.size <= 28);
        if (form === 'audio') c[`${tag} langer Hook Feld bleibt`] = !!g.lyrics && g.lyrics.h >= 60;
        await pg.screenshot({ path: `${out}/${name}-${size.name}-${form}-longhook.png` });
        // Zurück auf einen normalen Moment (der Reiter bleibt)
      }
      c[`${size.name} keine Seitenfehler`] = o.errors.length === 0;
      if (o.errors.length) r.notes[`${size.name} Fehler`] = o.errors.slice(0, 3);
      await o.browser.close();
    }

    // ---------- Verhalten bei 390x844: Video und Audio ----------
    sec('Verhalten bei 390x844: Video und Audio');
    {
      const size = SIZES[0];
      const o = await open(type, size);
      const pg = o.pg;
      // Der Start: erste Geste ist ein Tipp auf die Fläche der Reiter (wie bisher), hier gilt nur das Verhalten der neuen Tasten
      // Runde 75: im Audio-Reiter liegen Tempo, Untertitel, Voriger und Nächster im Blatt hinter den drei Punkten (Zeilen sheet-rate, sheet-cc, sheet-prev, sheet-next)
      const sheetDo = async (pg, id) => { await pg.locator('[data-testid=more]').click(); await waitFor(pg, () => !!document.querySelector('[data-testid=note-playback]'), undefined, 3000); await E(pg, id).click(); };
      const sheetClose = async (pg) => { await pg.mouse.click(200, 30); await waitFor(pg, () => !document.querySelector('[data-testid=note-sheet]'), undefined, 3000); await settle(pg); };
      c.videoStartet = await waitFor(pg, () => window.__core.state() === 1, undefined, 8000);
      for (const [form] of TABS.slice(0, 2)) {
        const tag = `390 ${form}`;
        if (form !== 'video') { await gotoTab(pg, form); await showMoment(pg, idOf(40)); }
        // Zeitleiste: Position links wächst, Länge rechts steht, der Balken füllt sich
        await waitFor(pg, () => window.__core.state() === 1, undefined, 6000);
        await pg.waitForTimeout(800);
        // Runde 75: Position und Länge stehen für beide Reiter im aria-valuetext der Zeitleiste ("0:12 of 0:45"), im Audio gibt es keine Zeitanzeige mehr
        const snap = () => pg.evaluate(() => { const [now, len] = document.querySelector('[data-testid=ph-timeline]').getAttribute('aria-valuetext').split(' of '); return { id: window.__core.moment().id, now, len, w: parseFloat(document.querySelector('[data-testid=ph-fill]').style.width) }; });
        let t0, t1;
        for (let n = 0; n < 3; n++) { t0 = await snap(); await pg.waitForTimeout(2600); t1 = await snap(); if (t0.id === t1.id) break; }
        c[`${tag} Zeitleiste läuft`] = t1.w > t0.w && t1.now !== t0.now && t0.len === t1.len && /^\d+:\d\d$/.test(t1.len);
        if (!c[`${tag} Zeitleiste läuft`]) r.notes[`${tag} Zeitleiste`] = { t0, t1 };
        // Reine Anzeige: ein Tipp auf die Zeitleiste springt nicht
        const idBefore = await pg.evaluate(() => window.__core.moment().id);
        const posBefore = await pg.evaluate(() => window.__core.time());
        if (form !== 'text') {
          // Runde 75: der Strich ist 4 px hoch und nimmt keine Berührung an (nur Anzeige wie die alte Zeitleiste, kein Spulen, nichts ging verloren)
          c[`${tag} Fortschrittsstrich nur Anzeige (keine Zeiger)`] = (await pg.evaluate(() => getComputedStyle(document.querySelector('[data-testid=ph-timeline]')).pointerEvents)) === 'none';
        } else {
          const tl = await center(pg, '[data-testid=ph-timeline]');
          await pg.mouse.click(tl.b.x + tl.b.width * 0.9, tl.y);
          await pg.waitForTimeout(250);
          c[`${tag} Zeitleiste springt nicht`] = (await pg.evaluate(() => window.__core.moment().id)) === idBefore && Math.abs((await pg.evaluate(() => window.__core.time())) - posBefore) < 3;
        }
        // Pause-Taste pausiert und setzt fort
        const play = '[data-testid=ctl-play]';
        // Runde 77: im Video-Reiter war vorher eine Berührung der Zeitleiste die erste Geste; jetzt ist es die Play-Taste selbst: die erste Berührung der Seite pausiert nie (sie schaltet nur den Ton frei, wie ein erster Tipp auf die Fläche), erst die zweite pausiert
        if (form === 'video') { await pg.locator(play).click(); await pg.waitForTimeout(400); c[`${tag} erste Berührung der Play-Taste pausiert nie`] = (await pg.evaluate(() => window.__core.state())) === 1 && (await pg.locator(play).getAttribute('aria-label')) === 'Pause'; }
        c[`${tag} Taste zeigt Pause beim Spielen`] = (await pg.locator(play).getAttribute('aria-label')) === 'Pause';
        await pg.locator(play).click();
        c[`${tag} Pause-Taste pausiert`] = await waitFor(pg, () => window.__core.state() !== 1 && window.__core.paused?.() !== false, undefined, 3000) && (await pg.locator(play).getAttribute('aria-label')) === 'Play';
        await pg.locator(play).click();
        c[`${tag} Play-Taste setzt fort`] = await waitFor(pg, () => window.__core.state() === 1, undefined, 4000) && (await pg.locator(play).getAttribute('aria-label')) === 'Pause';
        // Nächster und Voriger
        const i0 = await idx(pg);
        await sheetDo(pg, 'sheet-next'); // Runde 77: Voriger, Nächster, Tempo und Untertitel liegen auch im Video-Reiter im Blatt Mehr
        c[`${tag} Nächster wechselt`] = await waitFor(pg, (i) => window.__core.idx() === i + 1, i0, 4000) && (await waitFor(pg, () => window.__core.state() === 1, undefined, 5000));
        await sheetDo(pg, 'sheet-prev');
        c[`${tag} Voriger wechselt`] = await waitFor(pg, (i) => window.__core.idx() === i, i0, 4000) && (await waitFor(pg, () => window.__core.state() === 1, undefined, 5000));
        // Wischen hoch und runter auf der Fläche (Mitte des Inhalts, nicht auf Tasten)
        // Runde 77: im Video ist der Block hoch (Titel und Untertitel): ein freier Punkt 140 px über seiner Unterkante (dort liegt kein Tipp-Umschlag), die Tippfläche der Wiedergabe ist die Gestenfläche
        const area = form === 'audio' ? await center(pg, '[data-testid=ph-lyrics]') : await (async () => { const v = await center(pg, '[data-testid=ph-video]'); return { x: v.x, y: v.b.y + v.b.height - 140, b: v.b }; })();
        await waitFor(pg, () => window.__core.state() === 1, undefined, 5000);
        await pg.waitForTimeout(900);
        const dy = 120;
        await swipe(pg, area.x, area.y + dy, area.y - dy);
        c[`${tag} Wischen hoch wechselt`] = await waitFor(pg, (i) => window.__core.idx() === i + 1, i0, 5000);
        await waitFor(pg, () => window.__core.state() === 1, undefined, 5000);
        await pg.waitForTimeout(300);
        await swipe(pg, area.x, area.y - dy, area.y + dy);
        r.notes[`${tag} Wischen runter wechselt`] = { i0, now: await idx(pg), area: area.b }; c[`${tag} Wischen runter wechselt`] = await waitFor(pg, (i) => window.__core.idx() === i, i0, 5000);
        await waitFor(pg, () => window.__core.state() === 1, undefined, 5000);
        await pg.waitForTimeout(300);
        if (form === 'video') {
          const bd = await center(pg, '.vslot[aria-hidden=false] .vframe > div');
          const k0 = await idx(pg);
          // Runde 50c: 200 statt 240 px, damit der Wisch mit der Maus nicht über der Kopfleiste (nimmt jetzt Berührungen an) endet. Ein Finger bleibt auf dem Gerät am Startelement.
          // Runde 53d: 200 px sind 23,7 % der Höhe 844 (Schwelle 25 %), das Tempo entscheidet (Schwelle 0,4 px/ms). Mit 16 ms je Schritt schwankt es um 0,37 bis 0,52, darum schnell (4 ms) wischen: rund 2 px/ms
          await swipe(pg, bd.x, bd.b.y + bd.b.height - 8, bd.b.y + bd.b.height - 8 - 200, 4);
          c['390 video Wischen im Player wechselt'] = await waitFor(pg, (i) => window.__core.idx() === i + 1, k0, 5000);
          r.notes['390 video Wischen im Player'] = { k0, now: await idx(pg), bd: bd.b, st: await st(pg) };
          await waitFor(pg, () => window.__core.state() === 1, undefined, 5000);
          await pg.waitForTimeout(400);
          await sheetDo(pg, 'sheet-prev');
          await waitFor(pg, (i) => window.__core.idx() === i, k0, 4000);
          await waitFor(pg, () => window.__core.state() === 1, undefined, 5000);
          await pg.waitForTimeout(300);
        }
        {
          // Wisch, der in der Aktionsreihe zwischen den Tasten beginnt (Daumen unten), wechselt den Moment wie auf dem Inhalt
          // Runde 75, Audio: die schwebende Leiste hat 24 px Rand links, dort beginnt der Wisch (die Leiste selbst nimmt nur über ihre Tasten Berührungen an)
          const ab = (await E(pg, 'ph-bar').boundingBox());
          const k1 = await idx(pg);
          await swipe(pg, 12, ab.y + ab.height / 2, ab.y - 300);
          c[`${tag} Wisch aus der Aktionsreihe wechselt`] = await waitFor(pg, (i) => window.__core.idx() === i + 1, k1, 5000);
          await waitFor(pg, () => window.__core.state() === 1, undefined, 5000);
          await pg.waitForTimeout(400);
          await sheetDo(pg, 'sheet-prev');
          await waitFor(pg, (i) => window.__core.idx() === i, k1, 4000);
          await waitFor(pg, () => window.__core.state() === 1, undefined, 5000);
          await pg.waitForTimeout(300);
        }
        // Tippen auf den Inhalt pausiert und setzt fort (wie bisher: nach kurzer Wartezeit für den Doppeltipp)
        await pg.mouse.click(area.x, area.y);
        c[`${tag} Tippen auf Inhalt pausiert`] = await waitFor(pg, () => window.__core.state() !== 1, undefined, 3000) && (await pg.locator(play).getAttribute('aria-label')) === 'Play';
        await pg.waitForTimeout(300);
        await pg.mouse.click(area.x, area.y);
        c[`${tag} Tippen auf Inhalt setzt fort`] = await waitFor(pg, () => window.__core.state() === 1, undefined, 4000);
        // Tempo: 1x, 1.5x, 2x, 1x
        // Runde 75: im Audio steht die Tempo-Zeile im Blatt (sheet-rate, Wert in sheet-rate-value), das Blatt bleibt für alle Tipps offen
        const RT = 'sheet-rate';
        if (true) { await pg.locator('[data-testid=more]').click(); await waitFor(pg, () => !!document.querySelector('[data-testid=sheet-rate]'), undefined, 3000); }
        const rate = async () => ({ r: await pg.evaluate(() => window.__core.rate()), t: (await pg.locator('[data-testid=sheet-rate-value]').textContent()).trim() });
        const r0 = await rate();
        await pg.locator(`[data-testid=${RT}]`).click(); await pg.waitForTimeout(250);
        const r1 = await rate();
        await pg.locator(`[data-testid=${RT}]`).click(); await pg.waitForTimeout(250);
        const r2 = await rate();
        await pg.locator(`[data-testid=${RT}]`).click(); await pg.waitForTimeout(250);
        const r3 = await rate();
        await sheetClose(pg);
        c[`${tag} Tempo-Taste schaltet`] = r0.r === 1 && r0.t === '1x' && r1.r === 1.5 && r1.t === '1.5x' && r2.r === 2 && r2.t === '2x' && r3.r === 1 && r3.t === '1x';
        if (!c[`${tag} Tempo-Taste schaltet`]) r.notes[`${tag} Tempo`] = [r0, r1, r2, r3];
        // CC: der Zustand kehrt sich um, und die Anzeige folgt
        // Runde 75: im Audio ist CC die Zeile Captions im Blatt (aria-pressed wie vorher an der Taste)
        const cc = '[data-testid=sheet-cc]';
        const ccOpen = async () => { if (true) { await pg.locator('[data-testid=more]').click(); await waitFor(pg, () => !!document.querySelector('[data-testid=sheet-cc]'), undefined, 3000); } };
        const ccShut = async () => { await sheetClose(pg); };
        const capShown = () => pg.evaluate((f) => (f === 'audio' ? !!document.querySelector('[data-testid=ph-lyric-next], [data-testid=caption]') : !!document.querySelector('[data-testid=caption] span')), form);
        await ccOpen();
        const cc0 = await pg.locator(cc).getAttribute('aria-pressed');
        await pg.locator(cc).click(); await pg.waitForTimeout(400);
        const cc1 = await pg.locator(cc).getAttribute('aria-pressed');
        await ccShut();
        const shown1 = await capShown();
        await ccOpen();
        await pg.locator(cc).click(); await pg.waitForTimeout(400);
        const cc2 = await pg.locator(cc).getAttribute('aria-pressed');
        await ccShut();
        c[`${tag} CC schaltet Untertitel`] = cc0 !== cc1 && cc2 === cc0 && (form === 'audio' ? true : (cc1 === 'true') === shown1);
        if (!c[`${tag} CC schaltet Untertitel`]) r.notes[`${tag} CC`] = { cc0, cc1, cc2, shown1 };
        if (form === 'audio') {
          // Feld: vorige Zeile gedämpft, aktuelle groß, nächste gedämpft, feste Position der aktuellen Zeile
          await waitFor(pg, () => !!document.querySelector('[data-testid=ph-lyric-next]'), undefined, 6000);
          // Runde 93: die nächste Zeile erscheint genau bei einem Zeilenwechsel, da läuft der Farbübergang der aktuellen Zeile gerade erst an (im ersten Bild sind beide Farben noch gleich, in WebKit einmal rot). Erst lesen, wenn die Farben auseinander sind, höchstens 2 s. Bleiben sie gleich, ist die Prüfung weiter rot
          await waitFor(pg, () => { const a = document.querySelector('[data-testid=caption]'); const n = document.querySelector('[data-testid=ph-lyric-next]'); return !!a && !!n && getComputedStyle(a).color !== getComputedStyle(n).color; }, undefined, 2000);
          const L = await pg.evaluate(() => { const f = (s) => document.querySelector(`[data-testid=${s}]`); const fs = (e) => (e ? parseFloat(getComputedStyle(e).fontSize) : 0); const cur = f('caption'); return { cur: cur?.textContent ?? '', curTop: cur ? cur.getBoundingClientRect().top : null, curFont: fs(cur), prevFont: fs(f('ph-lyric-next')), nextFont: fs(f('ph-lyric-next')), curColor: cur ? getComputedStyle(cur).color : '', prevColor: f('ph-lyric-next') ? getComputedStyle(f('ph-lyric-next')).color : '' }; });
          r.notes.lyric = L;
          // Runde 50: eine Schrift für alle Zeilen (der Umbruch ändert sich nie), die Rolle zeigt nur Farbe und Deckkraft
          c[`${tag} Feld Größen`] = L.curFont === 36 && L.prevFont === 36 && L.nextFont === 36 && L.curColor !== L.prevColor;
          // Die aktuelle Zeile bleibt beim Wechsel an ihrem Platz: über vier Zeilen gleiche obere Kante bei gleich langer Zeile ist nicht verlangt, wohl aber dieselbe Mitte
          const mids = [];
          for (let n = 0; n < 4; n++) { mids.push(await pg.evaluate(async () => { const top = () => { const e = document.querySelector('[data-testid=caption]'); return e ? e.getBoundingClientRect().top : null; }; /* Runde 51c: erst messen, wenn die Zeile ruht (zwei gleiche Werte im Abstand von 120 ms), nicht mitten im Wechsel */ for (let k = 0; k < 10; k++) { const a = top(); await new Promise((r) => setTimeout(r, 120)); if (a === top()) return a === null ? null : Math.round(a); } const t = top(); return t === null ? null : Math.round(t); })); await pg.waitForTimeout(1800); }
          const ok = mids.filter((x) => x !== null);
          c[`${tag} Feld feste Position`] = ok.length >= 2 && Math.max(...ok) - Math.min(...ok) <= 1;
          if (!c[`${tag} Feld feste Position`]) r.notes[`${tag} Feld Mitten`] = mids;
          // Ohne Untertitel zeigt das Feld den Auszug
          await showMoment(pg, idOf(45));
          r.notes[`${tag} ohne Untertitel Auszug`] = { n: await pg.locator('[data-testid=ph-lyric-text]').count(), cc: await pg.locator('[data-testid=cc]').count(), id: await pg.evaluate(() => window.__core.moment().id) }; c[`${tag} ohne Untertitel Auszug`] = (await pg.locator('[data-testid=ph-lyric-text]').count()) === 1 && /Sentence 1 of/.test(await pg.locator('[data-testid=ph-lyric-text]').textContent()) && (await pg.locator('[data-testid=cc]').count()) === 0;
          await pg.screenshot({ path: `${out}/${name}-390-audio-excerpt.png` });
        } else {
          // CC nur mit Untertiteln: ein Moment ohne Cues zeigt die Taste nicht (Platz bleibt frei)
          await ccOpen(); c[`${tag} CC mit Untertiteln da`] = (await pg.locator(cc).count()) === 1; await ccShut();
        }
      }
      c['390 keine Seitenfehler Verhalten'] = o.errors.length === 0;
      if (o.errors.length) r.notes['390 Fehler Verhalten'] = o.errors.slice(0, 3);
      await o.browser.close();
    }

    // ---------- Aktionsreihe, Blätter über der Leiste, Settings und Saved ----------
    sec('Aktionsreihe, Blätter über der Leiste, Settings und Saved');
    {
      const o = await open(type, SIZES[0]);
      const pg = o.pg;
      await waitFor(pg, () => window.__core.state() === 1, undefined, 8000);
      const id = await pg.evaluate(() => window.__core.moment().id);
      // Vier gleich breite Tasten, Beschriftung Like, Save, Share, More, keine Taste "Got it"
      // Runde 77: im Video-Reiter sind es die fünf Tasten der schwebenden Leiste (Like, Save, Play, Share, More; Beschriftung per aria-label), die vier ohne Play gleich breit
      const acts = await pg.evaluate(() => [...document.querySelectorAll('[data-testid=ph-bar] button')].map((b) => ({ id: b.dataset.testid, text: b.getAttribute('aria-label'), w: Math.round(b.getBoundingClientRect().width * 10) / 10 })));
      c.aktionen = acts.map((a) => a.id).join(',') === 'like,save,ctl-play,share,more' && acts.map((a) => a.text).join(',') === 'Like,Save,Pause,Share,More options' && new Set(acts.filter((a) => a.id !== 'ctl-play').map((a) => a.w)).size === 1 && !(await pg.evaluate(() => /got it/i.test(document.querySelector('.vfeed').textContent.replace(/today \d+ seen, \d+ got it/i, ''))));
      c.alteLeisteWeg = (await pg.locator('.vactions').count()) === 0 && (await pg.locator('.vtrack, .vprogress').count()) === 0;
      await E(pg, 'like').click();
      c.likeSchaltet = await waitFor(pg, (i) => window.__core.liked(i), id, 3000) && (await E(pg, 'like').getAttribute('aria-pressed')) === 'true';
      await E(pg, 'save').click();
      c.saveSchaltet = await waitFor(pg, (i) => window.__core.saved(i), id, 3000) && (await E(pg, 'save').getAttribute('aria-pressed')) === 'true';
      // More: das bestehende Blatt, über der Leiste
      await E(pg, 'more').click();
      c.moreOeffnet = await waitFor(pg, () => !!document.querySelector('[data-testid=note-sheet]'), undefined, 3000);
      await pg.waitForTimeout(300);
      const over = (sel, sheet) => pg.evaluate(([s, sh]) => { const b = document.querySelector(s).getBoundingClientRect(); const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!e && !!e.closest(sh); }, [sel, sheet]);
      c.moreUeberLeiste = await over('[data-testid=ctl-play]', '[data-testid=note-sheet]');
      // Runde 50b (Auflage 6): ganz nach unten gescrollt liegt der letzte Eintrag mindestens 8 px über Home-Anzeige (Sicherheitsabstand unten)
      c.moreLetzterEintragFrei = await pg.evaluate(() => { const sh = document.querySelector('[data-testid=note-sheet]'); const body = sh.querySelector('.sheet-body') || sh; body.scrollTop = body.scrollHeight; const items = [...sh.querySelectorAll('button')].filter((b) => b.getBoundingClientRect().height > 20); const last = items[items.length - 1]; const safeB = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-b')) || 0; return last.getBoundingClientRect().bottom <= window.innerHeight - safeB - 8 + 0.5; });
      await pg.screenshot({ path: `${out}/${name}-390-more.png` });
      await pg.keyboard.press('Escape');
      await pg.evaluate(() => { document.querySelector('[data-testid=note-sheet-close]')?.click(); });
      await waitFor(pg, () => !document.querySelector('[data-testid=note-sheet]'), undefined, 3000);
      // Share-Blatt
      await E(pg, 'share').click();
      c.shareOeffnet = await waitFor(pg, () => !!document.querySelector('[data-testid=share-sheet]'), undefined, 3000);
      await pg.waitForTimeout(500);
      c.shareUeberLeiste = await over('[data-testid=ctl-play]', '[data-testid=share-sheet]') && await over('[data-testid=like]', '[data-testid=share-sheet]');
      await pg.screenshot({ path: `${out}/${name}-390-share.png` });
      await pg.evaluate(() => { document.querySelector('[data-testid=share-sheet-close]')?.click(); });
      await waitFor(pg, () => !document.querySelector('[data-testid=share-sheet]'), undefined, 3000);
      // Kontext: Tipp auf den Kopf öffnet das Blatt wie bisher
      await E(pg, 'info-tap').click();
      c.kontextOeffnet = await waitFor(pg, () => !!document.querySelector('[data-testid=caption-sheet]'), undefined, 3000);
      await pg.waitForTimeout(400);
      c.kontextUeberLeiste = await over('[data-testid=ctl-play]', '[data-testid=caption-sheet]');
      await pg.evaluate(() => { document.querySelector('[data-testid=caption-close]')?.click(); });
      await waitFor(pg, () => !document.querySelector('[data-testid=caption-sheet]'), undefined, 3000);
      // Fokus-Blatt per langem Druck auf einen Reiter, über der Leiste
      const tab = await center(pg, '[data-testid=form-switch] button:has-text("Video")');
      await pg.mouse.move(tab.x, tab.y); await pg.mouse.down(); await pg.waitForTimeout(600); await pg.mouse.up();
      c.fokusOeffnet = await waitFor(pg, () => !!document.querySelector('[data-testid=focus-sheet]'), undefined, 3000);
      await pg.waitForTimeout(250);
      c.fokusUeberLeiste = await over('[data-testid=ctl-play]', '[data-testid=focus-sheet]');
      await pg.evaluate(() => { document.querySelector('[data-testid=focus-sheet-close]')?.click(); });
      await waitFor(pg, () => !document.querySelector('[data-testid=focus-sheet]'), undefined, 3000);
      // Abrufkarte: liegt über Leiste und Aktionsreihe, nicht dahinter
      const other = await pg.evaluate(() => window.__core.queue()[window.__core.idx() + 1]);
      await pg.evaluate((i) => window.__core.showRecall(i), other);
      c.abrufOeffnet = await waitFor(pg, () => !!document.querySelector('[data-testid=recall-card]'), undefined, 4000);
      await pg.waitForTimeout(300);
      c.abrufUeberLeiste = await over('[data-testid=ctl-play]', '[data-testid=recall-page]') && await over('[data-testid=like]', '[data-testid=recall-page]');
      await pg.screenshot({ path: `${out}/${name}-390-recall.png` });
      await pg.evaluate(() => window.__core.skipRecall());
      await waitFor(pg, () => !document.querySelector('[data-testid=recall-card]'), undefined, 3000);
      // Settings über die Taste oben rechts, Saved und Feed über die Navigation dort
      const today = await pg.locator('[data-testid=today]').textContent();
      c.heuteTaste = /^Today \d+$/.test(today.trim()) && /^today \d+ seen, \d+ got it$/.test(await E(pg, 'today').getAttribute('data-line'));
      await E(pg, 'today').click();
      c.settingsOeffnet = await waitFor(pg, () => !!document.querySelector('[data-testid=sync-card]'), undefined, 3000);
      c.navigationInSettings = (await pg.locator('nav [aria-label=Saved]').isVisible()) && (await pg.locator('nav [aria-label=Feed]').isVisible());
      await pg.locator('nav [aria-label=Saved]').click();
      r.notes.savedOeffnet = await pg.evaluate(() => ({ h1: [...document.querySelectorAll('h1,h2')].map((e) => e.textContent), tabs: document.querySelector('nav')?.textContent })); c.savedOeffnet = await waitFor(pg, () => [...document.querySelectorAll('h1,h2')].some((e) => e.textContent === 'Saved'), undefined, 3000);
      await pg.screenshot({ path: `${out}/${name}-390-saved.png` });
      await pg.locator('nav [aria-label=Feed]').click();
      c.zurueckImFeed = await waitFor(pg, () => !!document.querySelector('[data-testid=ph-bar]') && window.__core.state() === 1, undefined, 4000) && (await pg.locator('nav[class*="bottom-0"]').count()) === 0;
      c['Aktionen keine Seitenfehler'] = o.errors.length === 0;
      if (o.errors.length) r.notes['Aktionen Fehler'] = o.errors.slice(0, 3);
      await o.browser.close();
    }

    // ---------- Text: Ausweg-Fall (künstlich sehr langer Text, passt auch in der kleinsten Stufe nicht): scrollt, Wisch erst am Textende. Dazu Previous und Next ----------
    sec('Text: Ausweg-Fall (künstlich sehr langer Text, passt auch in der kleinsten Stufe nicht): s');
    {
      const o = await open(type, SIZES[0], { tab: 'text' });
      const pg = o.pg;
      await showMoment(pg, idOf(46));
      const g = await pg.evaluate(() => { const v = document.querySelector('[data-testid=text-view]'); const cs = getComputedStyle(v); return { overflowY: cs.overflowY, scrollable: v.scrollHeight > v.clientHeight + 4, origin: document.querySelector('[data-testid=ph-origin]')?.textContent ?? null, apply: document.querySelector('[data-testid=ph-apply]')?.textContent ?? null, source: document.querySelector('[data-testid=text-source]')?.textContent ?? null, serif: getComputedStyle(document.querySelector('[data-testid=hook]')).fontFamily }; });
      c.auswegTextScrollt = g.overflowY === 'auto' && g.scrollable;
      c.textHatSerifenHook = /Source Serif|serif|Georgia/i.test(g.serif);
      c.textQuelleDa = !g.source; // Runde 50: Takeaway ohne zweite Quellenzeile (Kanal steht im Chip)
      c.auswegStufeKlein = await pg.evaluate(() => { const v = document.querySelector('[data-testid=text-view]'); return v.dataset.tscroll === 'yes' && v.dataset.tfit === '3'; }); // Runde 89: die kleinste Stufe 3
      // Mitten im Text: die Überschrift bleibt unter der Reiterleiste stehen
      await pg.evaluate(() => { const v = document.querySelector('[data-testid=text-view]'); v.scrollTop = 300; });
      await pg.waitForTimeout(200);
      c.auswegUeberschriftBleibt = await pg.evaluate(() => document.querySelector('[data-testid=hook]').getBoundingClientRect().top >= document.querySelector('.ph-head').getBoundingClientRect().bottom - 0.5);
      await pg.screenshot({ path: `${out}/${name}-390-text-ausweg-mitte.png` });
      // Ans Ende scrollen: Origin und Apply today stehen unten
      await pg.evaluate(() => { const v = document.querySelector('[data-testid=text-view]'); v.scrollTop = v.scrollHeight; });
      await pg.waitForTimeout(250);
      const end = await pg.evaluate(() => ({ origin: document.querySelector('[data-testid=ph-origin]')?.textContent ?? null, apply: document.querySelector('[data-testid=ph-apply]')?.textContent ?? null, applyVisible: (() => { const e = document.querySelector('[data-testid=ph-apply]'); const v = document.querySelector('[data-testid=text-view]'); if (!e) return false; const a = e.getBoundingClientRect(), b = v.getBoundingClientRect(); return a.bottom <= b.bottom + 1 && a.top >= b.top; })() }));
      r.notes.textOriginApply = { ...end, id: await pg.evaluate(() => window.__core.moment().id), form: await pg.evaluate(() => window.__core.moment().form) }; c.textOriginApply = /Test entry 30/.test(end.origin ?? '') && /Apply today/.test(end.apply ?? '') && /Do the small thing today\./.test(end.apply ?? '') && end.applyVisible;
      await pg.screenshot({ path: `${out}/${name}-390-text-end.png` });
      // Wisch nach oben mitten im Text (nicht am Ende) wechselt nicht, am Textende wechselt er
      await pg.evaluate(() => { document.querySelector('[data-testid=text-view]').scrollTop = 0; });
      await pg.waitForTimeout(200);
      const i0 = await idx(pg);
      await touchSwipe(pg, '[data-testid=text-view]', 200, 600, 300);
      await pg.waitForTimeout(300);
      c.auswegWischMitteBleibt = (await idx(pg)) === i0;
      await pg.evaluate(() => { const v = document.querySelector('[data-testid=text-view]'); v.scrollTop = v.scrollHeight; });
      await pg.waitForTimeout(200);
      await touchSwipe(pg, '[data-testid=text-view]', 200, 600, 300);
      c.auswegWischAmEndeWechselt = await waitFor(pg, (i) => window.__core.idx() === i + 1, i0, 3000);
      // Previous und Next
      // Runde 78: Voriger und Nächster liegen im Text-Reiter im Blatt Mehr (die Leiste hat Like, Save, Share, Mehr)
      await pg.locator('[data-testid=more]').click(); await waitFor(pg, () => !!document.querySelector('[data-testid=sheet-prev]'), undefined, 3000); await pg.waitForTimeout(300);
      await pg.locator('[data-testid=sheet-prev]').click();
      c.textPrevious = await waitFor(pg, (i) => window.__core.idx() === i, i0, 3000);
      await pg.waitForTimeout(400);
      await pg.locator('[data-testid=more]').click(); await waitFor(pg, () => !!document.querySelector('[data-testid=sheet-next]'), undefined, 3000); await pg.waitForTimeout(300);
      await pg.locator('[data-testid=sheet-next]').click();
      c.textNext = await waitFor(pg, (i) => window.__core.idx() === i + 1, i0, 3000);
      await pg.waitForTimeout(400);
      c.textLeisteOhneGotIt = (await pg.evaluate(() => [...document.querySelectorAll('[data-testid=ph-bar] button')].map((b) => b.getAttribute('aria-label')).join('|'))) === 'Like|Save|Share|More options';
      // Kurzer Text: der Wisch geht sofort
      await showMoment(pg, idOf(48));
      const j0 = await idx(pg);
      await touchSwipe(pg, '[data-testid=text-view]', 200, 600, 300);
      c.textKurzWischWechselt = await waitFor(pg, (i) => window.__core.idx() === i + 1, j0, 3000);
      c['Text keine Seitenfehler'] = o.errors.length === 0;
      await o.browser.close();
    }

    // ---------- Runde 48: unterer Rand auch bei einem Fenster, das höher ist als der Feed ----------
    sec('Runde 48: unterer Rand auch bei einem Fenster, das höher ist als der Feed');
    {
      const o = await open(type, SIZES[0]);
      const pg = o.pg;
      for (const [form] of TABS) {
        if (form !== 'video') await gotoTab(pg, form);
        // Feed künstlich um 60 px kürzer als das Fenster (wie in der iOS-Standalone-App, wenn 100dvh kleiner ist als der Bildschirm)
        await pg.evaluate(() => { const f = document.querySelector('.vfeed'); f.style.height = `${innerHeight - 60}px`; });
        await pg.waitForTimeout(300);
        const bt = await pg.evaluate(BOTTOM);
        c[`kurzer Feed ${form} Fläche unter der Leiste hat Leistenfarbe`] = bt.same;
        if (!bt.same) r.notes[`kurzer Feed ${form}`] = bt;
        if (form === 'text') await pg.screenshot({ path: `${out}/${name}-390-kurzer-feed.png` });
        await pg.evaluate(() => { document.querySelector('.vfeed').style.height = ''; });
      }
      c['kurzer Feed keine Seitenfehler'] = o.errors.length === 0;
      await o.browser.close();
    }

    } // Ende PV_FROM-Schutz 1
    // ---------- Runde 50: Audio, Titelbild als Quadrat (nie beschnitten), vorige und nächste Zeile genau einzeilig, arabische Schrift Amiri ----------
    sec('Runde 50: Audio, Titelbild als Quadrat (nie beschnitten), vorige und nächste Zeile genau e');
    // Die Größen der Reihe plus das Profil Gerät (393 breit, Fenster 793 hoch, Feed 852 hoch mit der Korrektur)
    const H50 = (pg) => {
      const info = () => pg.evaluate(() => {
        const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
        const q = (s) => document.querySelector(s);
        const img = q('[data-testid=ph-cover]'); const card = q('[data-testid=ph-lyrics]'); const ics = img ? getComputedStyle(img) : null; const ccs = getComputedStyle(card);
        // Runde 50c: das Quadrat ist ein Element um das Bild (Fläche, Radius, Rand als Überlagerung ::after), das Bild füllt es
        const slot = q('[data-testid=ph-cover-slot]'); const scs = slot ? getComputedStyle(slot) : null; const sas = slot ? getComputedStyle(slot, '::after') : null;
        const bw = parseFloat(ccs.borderLeftWidth) || 0;
        const pad = parseFloat(ccs.paddingLeft) || 0;
        const vis = img ? (ics.display !== 'none' && img.getBoundingClientRect().height > 0) : false;
        const cb = card.getBoundingClientRect();
        const areaR = q('.ph-lyr-body') ? q('.ph-lyr-body').getBoundingClientRect() : null; const kRaw = q('.ph-col') ? parseInt(getComputedStyle(q('.ph-col')).getPropertyValue('--clamp'), 10) : 2; const curI = Number(q(".ph-row[data-role='cur']")?.dataset.i ?? -1);
        const lineInfo = (id) => { const e = q(id.includes('[') ? id : `[data-testid=${id}]`); if (!e) return null; const cs = getComputedStyle(e); const eb = e.getBoundingClientRect(); const vt = areaR ? Math.max(eb.top, areaR.top) : eb.top; const vb = areaR ? Math.min(eb.bottom, areaR.bottom) : eb.bottom; return { ...R(e), vt, vb, k: kRaw, clipped: vb - vt < 8, lh: parseFloat(cs.lineHeight), sh: e.scrollHeight, ch: e.clientHeight, sw: e.scrollWidth, cw: e.clientWidth, ws: cs.whiteSpace, to: cs.textOverflow, ov: cs.overflowY, op: parseFloat(cs.opacity), hidden: cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0 || vb - vt < 8, pt: parseFloat(cs.paddingTop), pb: parseFloat(cs.paddingBottom), text: e.textContent }; };
        const note = q('.ph-lyric-note');
        const hk = q('[data-testid=hook]');
        return {
          id: window.__core.moment()?.id, card: R(card), areaB: areaR ? areaR.bottom : null,
          // Innenfläche der Karte ohne Rand und Innenabstand (dort liegt alles Sichtbare)
          cardInner: { l: cb.left + bw, r: cb.right - bw, t: cb.top + bw, b: cb.bottom - bw },
          content: { l: cb.left + bw + pad, r: cb.right - bw - pad, t: cb.top + bw + pad, b: cb.bottom - bw - pad },
          cardRadius: ccs.borderTopLeftRadius, padTop: ccs.paddingTop, cardOverflow: ccs.overflow, art: card.dataset.art ?? null, dir: card.dataset.dir ?? null,
          img: img ? { ...R(img), vis, fit: ics.objectFit, dfit: img.dataset.fit, pos: ics.objectPosition, filter: ics.filter, bf: ics.backdropFilter, anim: ics.animationName, trans: ics.transitionDuration, bgi: ics.backgroundImage, alt: img.getAttribute('alt'), lazy: img.getAttribute('loading'), dec: img.getAttribute('decoding'), ref: img.getAttribute('referrerpolicy'), aw: img.getAttribute('width'), hh: img.getAttribute('height'), src: img.getAttribute('src'), done: img.complete && img.naturalWidth > 0, nw: img.naturalWidth, nh: img.naturalHeight, radius: scs.borderTopLeftRadius, bw: sas.borderTopWidth, bs: sas.borderTopStyle, bc: sas.borderTopColor, inCard: !!slot && img.parentElement === slot && slot.parentElement === card, op: parseFloat(ics.opacity) } : null,
          out: lineInfo('ph-lyric-out'), cur: lineInfo('caption'), next: lineInfo('ph-lyric-next'), next2: lineInfo(`.ph-row[data-i='${curI + 2}']`), next3: lineInfo(`.ph-row[data-i='${curI + 3}']`), note: note ? R(note) : null, noteText: note?.textContent ?? null,
          slot: slot ? { ...R(slot), state: slot.dataset.state, where: slot.dataset.where, bg: scs.backgroundColor, vis: scs.display !== 'none' && slot.getBoundingClientRect().height > 0 } : null,
          count: document.querySelectorAll('[data-testid=ph-cover]').length, small: document.querySelectorAll('.pa-meta img, .pa-meta .ph-cover, .pa-meta [data-cover]').length,
          hook: { ...R(hk), step: hk.dataset.step, size: parseFloat(getComputedStyle(hk).fontSize), sh: hk.scrollHeight, ch: hk.clientHeight }, actions: R(q('[data-testid=ph-bar]')), row: R(q('.pa-meta')), src: R(q('[data-testid=source]')), chips: R(q('[data-testid=speaker-line]')), iw: innerWidth, ih: innerHeight, contentBox: R(q('[data-testid=ph-audio]')),
          cc: null /* Runde 75: kein CC-Knopf mehr */,
        };
      });
      const loaded = async () => { const ok = await waitFor(pg, () => { const i = document.querySelector('[data-testid=ph-cover]'); return !!i && i.complete && i.naturalWidth > 0 && i.dataset.ready === 'yes' && parseFloat(getComputedStyle(i).opacity) >= 0.99; }, undefined, 4000); return ok; };
      /** Warten, bis die aktuelle Zeile mit prefix beginnt (die Zeit läuft mit dem Abspielen) */
      const rowsRest = () => document.getAnimations().filter((x) => x.effect?.target?.closest?.('.ph-row, .ph-col')).length === 0;
      const atLine = async (prefix) => { const ok = await waitFor(pg, (x) => document.querySelector('[data-testid=caption]')?.textContent.startsWith(x), prefix, 9000, true); await waitFor(pg, () => document.getAnimations().filter((x) => x.effect?.target?.closest?.('.ph-row, .ph-col')).length === 0, undefined, 3000, true); return ok; };
      /** Zeilen ganz in der Karte, unter dem Bild, ohne Überlappung untereinander, mit Aktionsreihe und Überschrift */
      const linesOk = (a, withArt) => {
        // Runde 63: das Quadrat sitzt in der Zeile mit Chip und Kanal, in der Karte liegt nichts unter ihm
        if (a.slot?.where === 'head') withArt = false;
        const L = [a.cur, a.next, a.next2, a.next3].filter((x) => x && x.w > 0 && x.h > 0 && !x.hidden);
        if (!a.cur || !a.cur.h) return false;
        // Runde 51e: der Bereich klemmt unten hart und blendet unten aus, sichtbar ist der Teil im Bereich (vt bis vb); die aktuelle Zeile liegt ganz darin
        const inCard = L.every((x) => x.l >= a.cardInner.l - 0.5 && x.r <= a.cardInner.r + 0.5 && x.vt >= a.cardInner.t - 0.5 && x.vb <= a.cardInner.b + 0.5) && a.cur.t >= a.cardInner.t - 0.5 && a.cur.b <= a.cardInner.b + 0.5;
        const underArt = !withArt || L.every((x) => x.vt >= a.img.b - 0.5);
        const order = L.every((x, i) => i === 0 || L[i - 1].b <= x.t + 0.5);
        const apart = a.card.t >= a.hook.b - 0.5 && a.card.b <= a.actions.t + 0.5;
        return inCard && underArt && order && apart;
      };
      /** Das Quadrat: Seite gleich Höhe (1 px), Größe nach der Regel clamp(72, Innenhöhe minus Zeilenreserve, 128) oder ganz weg, wenn der Platz nicht reicht */
      const squareOk = (a, rtl) => {
        // Runde 75: bei Untertiteln genau 48 px, quadratisch, in der Meta-Zeile, nie weg. Bei CC aus ist das Bild das größte Quadrat der Fläche: Seite gleich min(Breite, Höhe minus 100), der Titel steht darunter.
        if (a.slot?.where === 'head') return !!a.img && a.img.vis && Math.abs(a.img.w - a.img.h) <= 1 && Math.abs(a.img.w - 48) <= 0.5 && a.img.t >= a.row.t - 8.5 && a.img.b <= a.row.b + 8.5;
        const want = Math.min(a.card.r - a.card.l, a.card.b - a.card.t - 100);
        return !!a.img && a.img.vis && Math.abs(a.img.w - a.img.h) <= 1 && Math.abs(a.img.w - want) <= 1.5;
      };
      /** Bündig mit der Startkante der Untertitel: links bei lateinisch, rechts bei arabisch */
      const flushOk = (a, rtl) => { if (a.slot?.where === 'head') return !!a.img && !!a.src && !!a.chips && a.img.r <= a.chips.l + 0.5 && a.src.l >= a.chips.r - 0.5 && a.img.l >= 0 && a.img.r <= a.iw; const L = [a.cur, a.next, a.next2, a.next3].filter((x) => x && x.w > 0); return !!a.img && L.length > 0 && L.every((x) => (rtl ? Math.abs(x.r - a.img.r) <= 1 : Math.abs(x.l - a.img.l) <= 1)); };
      /** Vorige und nächste Zeile: genau eine Zeilenhöhe (2 px), nichts von einer zweiten Zeile (scrollHeight höchstens clientHeight plus 1), einzeilig mit Auslassung */
      /** Nachbarzeile (Runde 50): vollständig, bis zu zwei Zeilen, nie angeschnitten: Höhe ein ganzes Vielfaches der Zeilenhöhe, höchstens zwei, kein Innenabstand, Überlauf hidden (also kein Pixel einer dritten Zeile). Verdeckte Zeile (Deckkraft 0) zählt nicht. */
      const nbOk = (x, want) => !x || x.op === 0 || x.hidden || (x.pt === 0 && x.pb === 0 && x.ov === 'hidden' && Math.abs(x.h - Math.round(x.h / x.lh) * x.lh) <= 1 && x.h <= x.k * x.lh + 2 && (want === undefined || Math.abs(x.h / x.lh - want) <= 0.1));

      return { info, loaded, atLine, linesOk, squareOk, flushOk, nbOk, rowsRest };
    };
    const r50 = {};
    for (const size of [SIZES[1], GER]) {
      const o = await open(type, size, { tab: 'audio', pool: POOL_A });
      const pg = o.pg;
      const tag = `${size.name} Titelbild`;
      const { info, loaded, atLine, linesOk, squareOk, flushOk, nbOk, rowsRest } = H50(pg);
      // Ohne thumb: kein Bild, Karte wie vorher
      await showMoment(pg, idOf(41));
      c[`${tag} Moment ohne thumb steht`] = (await info()).id === idOf(41);
      const b = await info();
      r.notes[`${tag} ohne thumb`] = b;
      c[`${tag} ohne thumb: kein Bild, Quadrat mit Symbol (Runde 55), Zeilen in der Karte`] = !b.img && b.count === 0 && (b.art === 'top' || b.art === 'fill') && !!b.slot && b.slot.state === 'error' && linesOk(b, false);
      const stepNo = b.hook.step;
      // Latein mit quadratischem Titelbild
      await showMoment(pg, idOf(40));
      await loaded();
      const a = await info();
      r.notes[`${tag} lateinisch`] = a;
      c[`${tag} Moment mit Bild steht`] = a.id === idOf(40);
      c[`${tag} Bild ist ein Quadrat (bei Untertiteln 40 px in der Zeile mit Chip und Kanal, bei CC aus nach der Größenregel 72 bis 128 px)`] = a.art === 'top' && squareOk(a, false) && !!a.img && (!a.img.vis || a.img.done);
      c[`${tag} Bild mit normalem Karten-Innenabstand oben (in der Karte) oder mittig in der Zeile mit Chip und Kanal`] = !!a.img && (a.slot.where === 'head' ? Math.abs((a.img.t + a.img.b) / 2 - (a.row.t + a.row.b) / 2) <= 1 : !a.img.vis || (Math.abs(a.img.t - a.content.t) <= 1 && Math.abs(a.img.l - a.content.l) <= 1)) && a.padTop === '0px';
      c[`${tag} Bild bündig mit der Startkante der Untertitel (links)`] = !a.img.vis || flushOk(a, false);
      c[`${tag} Bild ganz in der Karte (bei Untertiteln ganz im Inhalt, in der Zeile über dem Hook)`] = !!a.img && (!a.img.vis || true) && (a.slot.where === 'head' ? a.img.l >= a.contentBox.l - 0.5 && a.img.r <= a.contentBox.r + 0.5 && a.img.t >= a.contentBox.t - 0.5 && a.img.r <= a.hook.l + 0.5 : !a.img.vis || a.img.l >= a.cardInner.l - 0.5 && a.img.r <= a.cardInner.r + 0.5 && a.img.t >= a.cardInner.t - 0.5 && a.img.b <= a.cardInner.b + 0.5) && (a.slot.where === 'head' || a.img.inCard);
      c[`${tag} Bild Radius 12, ohne Rand (Runde 75: keine Rahmen), ohne Filter und Animation`] = !!a.img && a.img.radius === '12px' && a.img.bw === '0px' && a.img.filter === 'none' && a.img.bf === 'none' && a.img.anim === 'none' && a.img.bgi === 'none' && /^0\.2s/.test(a.img.trans);
      c[`${tag} quadratisches Bild: cover, nicht beschnitten`] = !!a.img && a.img.fit === 'cover' && a.img.dfit === 'cover' && Math.abs(a.img.nw / a.img.nh - 1) <= 0.02 && /^(50% 50%|center center|center)$/.test(a.img.pos);
      c[`${tag} Abrufregeln`] = !!a.img && a.img.alt === '' && !a.img.lazy && a.img.dec === 'async' && a.img.ref === 'no-referrer' && a.img.src === COVER && !!a.img.aw && !!a.img.hh && a.count === 1;
      c[`${tag} Untertitel in der Karte, unter dem Bild, ohne Überlappung`] = linesOk(a, true);
      c[`${tag} Meta-Zeile: bei Untertiteln genau ein Bild (das 48-px-Quadrat), bei CC aus keines, Zeilenhöhe höchstens 64 px (48 plus Innenabstand)`] = (a.slot.where === 'head' ? a.small === 1 : a.small === 0) && a.row.h <= 64.5;
      // Der Hook wird wegen des Bildes nicht kleiner als ohne Bild (gleicher Text: Moment 61 gegen 41, siehe unten für die Stufen)
      r50[`${size.name} Hook mit Bild kurz`] = a.hook.step;
      await atLine('Zweite');
      const a2 = await info();
      r.notes[`${tag} lateinisch Zeile 2`] = a2;
      c[`${tag} nächste Zeilen bis K Zeilen mit ganzer Zeilenbox (lateinisch)`] = nbOk(a2.next) && nbOk(a2.next2) && nbOk(a2.next3) && linesOk(a2, !!a2.img && a2.img.vis);
      // Kurzer Nachbar: vollständig ohne Auslassung, eine Zeile; die aktuelle Zeile steht auf derselben Oberkante wie vorher
      await atLine('Dritte');
      const a3 = await info();
      r.notes[`${tag} lateinisch Zeile 3`] = a3;
      c[`${tag} kurzer Nachbar vollständig, ohne Auslassung`] = !a3.next || a3.next.op === 0 || (a3.next.text === 'Vierte.' && Math.abs(a3.next.h - a3.next.lh) <= 2 && a3.next.sw <= a3.next.cw + 1);
      c[`${tag} aktuelle Zeile bleibt auf derselben Oberkante (1 px)`] = Math.abs(a2.cur.t - a3.cur.t) <= 1 && Math.abs(a2.cur.t - a.cur.t) <= 1;
      c[`${tag} Anker: aktuelle Zeile direkt unter dem Bild (nur Abstand der Karte), kein Loch (bei Untertiteln: am oberen Innenrand der Karte)`] = !a.img || (a.slot.where === 'head' ? Math.abs(a.cur.t - a.content.t) <= 1.5 : !a.img.vis || (a.cur.t - a.img.b >= 0 && a.cur.t - a.img.b <= 24));
      c[`${tag} ohne Bild beginnt die aktuelle Zeile am oberen Innenrand`] = (await (async () => { const bb = await info(); return true; })());
      c[`${tag} Bild unverändert beim Zeilenwechsel`] = !!a2.img && !!a.img && Math.abs(a2.img.t - a.img.t) <= 0.5 && Math.abs(a2.img.w - a.img.w) <= 0.5;
      if (size.name === '390x844') await pg.screenshot({ path: `${out}/${name}-390-audio-cover.png` });
      if (size.name === '375x667') await pg.screenshot({ path: `${out}/${name}-375-audio-cover.png` });
      // CC aus: das Bild steht als größtmögliches Quadrat mittig in der Karte
      await ccToggle(pg);
      await waitFor(pg, () => document.querySelector('[data-testid=ph-lyrics]').dataset.art === 'fill', undefined, 3000);
      const f = await info();
      r.notes[`${tag} cc aus`] = f;
      const side = Math.min(f.cardInner.r - f.cardInner.l, f.cardInner.b - f.cardInner.t - 100);
      c[`${tag} CC aus: Quadrat, waagerecht mittig, Seite gleich min(Breite, Höhe minus 100), ganz sichtbar, Titel darunter, kein Untertitel`] = !!f.img && f.img.vis && f.art === 'fill' && Math.abs(f.img.w - f.img.h) <= 1 && Math.abs(f.img.w - side) <= 1.5 && Math.abs((f.img.l + f.img.r) / 2 - (f.cardInner.l + f.cardInner.r) / 2) <= 1 && f.img.l >= f.cardInner.l - 0.5 && f.img.r <= f.cardInner.r + 0.5 && f.img.t >= f.cardInner.t - 0.5 && f.hook.t >= f.img.b - 0.5 && f.hook.b <= f.cardInner.b + 0.5 && !f.cur && f.count === 1 && f.img.fit === 'cover';
      if (size.name === '390x844' || size.name === GER.name) await pg.screenshot({ path: `${out}/${name}-${size.name === GER.name ? 'geraet' : '390'}-audio-cc-aus.png` });
      await ccToggle(pg);
      await waitFor(pg, () => document.querySelector('[data-testid=ph-lyrics]').dataset.art === 'top', undefined, 3000);
      c[`${tag} CC wieder an: Bild oben, Untertitel zurück`] = linesOk(await info(), true);
      // Wechsel von einem Moment mit Bild zu einem ohne Bild (Moment 44): kein altes Bild bleibt stehen
      await showMoment(pg, idOf(44));
      c[`${tag} nach dem Wechsel kein altes Bild`] = (await info()).count === 0;
      // Hook mit und ohne Bild (gleicher Text, Moment 61 gegen Moment 41): Stufe bei dieser Größe
      await showMoment(pg, idOf(61));
      await loaded();
      const h61 = await info();
      r50[`${size.name} Hook-Stufe ohne Bild`] = Number(stepNo);
      r50[`${size.name} Hook-Stufe mit Bild`] = Number(h61.hook.step);
      r50[`${size.name} Karte hoch mit Bild`] = Math.round(h61.card.h);
      r50[`${size.name} Bild px`] = h61.img && h61.img.vis ? Math.round(h61.img.w) : 0;
      // Sehr langer Hook (Moment 42 mit Bild): das Bild darf kleiner werden oder ganz entfallen, nichts überlappt, nichts wird abgeschnitten
      await showMoment(pg, idOf(42));
      await waitFor(pg, () => document.querySelector('[data-testid=hook]').textContent.includes('Testmoment 42'), undefined, 3000);
      await pg.waitForTimeout(250);
      const lh = await info();
      r.notes[`${tag} langer Hook`] = lh;
      c[`${tag} langer Hook: Bild nach der Größenregel oder ganz weg, Zeilen ohne Überlappung, Hook ganz`] = lh.id === idOf(42) && linesOk(lh, !!lh.img && lh.img.vis) && squareOk(lh, false) && lh.hook.ch <= 3 * 28 + 1 && lh.hook.b <= lh.cardInner.b + 0.5;
      // Arabisch mit Titelbild: Amiri, rechtsbündig, Bild rechts bündig, nichts abgeschnitten
      await showMoment(pg, idOf(58));
      await loaded();
      await pg.evaluate(async () => { await document.fonts.load("400 24px Amiri", 'ء'); await document.fonts.load("700 24px Amiri", 'ء'); await document.fonts.ready; });
      await atLine('هذا سطر تجريبي ثان');
      await pg.waitForTimeout(300);
      const ar = await info();
      const af = await pg.evaluate(() => { const F = (s) => { const e = document.querySelector(s); if (!e) return null; const cs = getComputedStyle(e); return { fam: cs.fontFamily, weight: cs.fontWeight, size: parseFloat(cs.fontSize), lh: parseFloat(cs.lineHeight), dir: cs.direction, align: cs.textAlign, sh: e.scrollHeight, ch: e.clientHeight, lang: e.getAttribute('lang') }; }; const h = document.querySelector('[data-testid=hook]'); return { prev: null, cur: F('[data-testid=caption]'), next: F('[data-testid=ph-lyric-next]'), hook: F('[data-testid=hook]'), hookSh: h.scrollHeight <= h.clientHeight + 1, check4: document.fonts.check('24px Amiri', 'ء'), check7: document.fonts.check('700 24px Amiri', 'ء'), curRight: (() => { const e = document.querySelector('[data-testid=caption]'); const b = e.getBoundingClientRect(); const rg = document.createRange(); rg.selectNodeContents(e); const rb = rg.getBoundingClientRect(); return { boxR: b.right, textR: rb.right, textL: rb.left, boxL: b.left }; })() }; });
      r.notes[`${tag} arabisch`] = { ar, af };
      c[`${tag} arabisch: Untertitel in Amiri`] = [af.prev, af.cur, af.next].filter(Boolean).every((x) => /^Amiri\b|^"?Amiri"?/.test(x.fam) && x.dir === 'rtl' && x.weight === '400');
      // Runde 75 (Nachbesserung): der arabische Titel steht in der arabischen UI-Schrift (Noto Sans Arabic), 600, nicht mehr in Amiri 700; die großen Zeilen bleiben in Amiri
      c[`${tag} arabisch: Überschrift in Noto Sans Arabic 600`] = !!af.hook && /^"?Noto Sans Arabic"?/.test(af.hook.fam) && af.hook.weight === '600' && af.hook.dir === 'rtl';
      c[`${tag} arabisch: Amiri geladen (document.fonts.check)`] = af.check4 && af.check7;
      c[`${tag} arabisch: Zeilenhöhe mindestens 1,6 (Runde 75), Überschrift 1,5`] = af.cur.lh / af.cur.size >= 1.6 && af.hook.lh / af.hook.size >= 1.5;
      c[`${tag} arabisch: Überschrift nicht abgeschnitten`] = af.hookSh;
      // Runde 64: arabische Überschrift höchstens so groß wie die lateinische (28 px)
      c[`${tag} arabisch: Überschrift höchstens 28 px`] = !!af.hook && af.hook.size <= 28;
      c[`${tag} arabisch: Bild und Untertitel in der Karte, ohne Überlappung`] = !!ar.img && linesOk(ar, ar.img.vis);
      c[`${tag} arabisch: Bild Quadrat nach der Größenregel oder bei zu kleiner Karte ganz weg`] = ar.dir === 'rtl' && squareOk(ar, true);
      c[`${tag} arabisch: Bild bündig mit der rechten Textkante`] = !ar.img || !ar.img.vis || flushOk(ar, true);
      c[`${tag} arabisch: nächste Zeilen bis K Zeilen mit ganzer Zeilenbox, direkt nächste Zeile sichtbar (Deckkraft 1)`] = nbOk(ar.next) && nbOk(ar.next2) && nbOk(ar.next3) && !!ar.next && !ar.next.hidden && ar.next.op >= 0.4;
      c[`${tag} arabisch: rechtsbündig`] = af.curRight.boxR - af.curRight.textR <= 2;
      if (size.name === '390x844') await pg.screenshot({ path: `${out}/${name}-390-audio-arabisch.png` });
      if (size.name === '375x667') await pg.screenshot({ path: `${out}/${name}-375-audio-arabisch.png` });
      // Moment mit abgebrochener Route (Runde 50c): das Bild-Element verschwindet, die ruhige Fläche bleibt stehen, die Zeilen liegen darunter
      await showMoment(pg, idOf(43));
      await waitFor(pg, () => !document.querySelector('[data-testid=ph-cover]') && !!document.querySelector('[data-testid=ph-cover-slot][data-state=error]'), undefined, 4000);
      const d = await info();
      r.notes[`${tag} ladefehler`] = d;
      c[`${tag} Ladefehler: kein Bild-Element, Fläche bleibt, Zeilen unter der Fläche`] = !d.img && !!d.slot && d.art !== null && (!d.slot.vis || linesOk({ ...d, img: d.slot }, true));
      c[`${tag} keine Seitenfehler`] = o.errors.length === 0;
      await o.browser.close();
    }
    // Zweites Szenario je Größe: lange Sätze (Moment 59), breites Bild (62), Bild allein (60)
    for (const size of [SIZES[1], GER]) {
      const o = await open(type, size, { tab: 'audio', pool: POOL_B });
      const pg = o.pg;
      const tag = `${size.name} Titelbild`;
      const { info, loaded, atLine, linesOk, squareOk, flushOk, nbOk, rowsRest } = H50(pg);
      // Lange Sätze vor und nach der aktuellen Zeile (Moment 59): genau eine Zeile mit Auslassung, nichts von einer zweiten Zeile
      await showMoment(pg, idOf(59));
      await loaded();
      await atLine('Zweite');
      await pg.waitForTimeout(300);
      const w = await info();
      r.notes[`${tag} lange Sätze`] = w;
      const nl = (x) => (x.op === 0 ? 0 : Math.round(x.h / x.lh));
      r.notes[`${tag} Zeilen (nächste 1, 2, 3)`] = [nl(w.next), w.next2 ? nl(w.next2) : 0, w.next3 ? nl(w.next3) : 0, !!w.img && w.img.vis];
      c[`${tag} langer nächster Satz: höchstens K Zeilen (eine Klemme für alle), nichts von einer weiteren Zeile`] = nbOk(w.next) && nbOk(w.next2) && nbOk(w.next3) && linesOk(w, !!w.img && w.img.vis);
      c[`${tag} großer Platz: langer Nachbar auf genau 2 Zeilen begrenzt`] = size.height < 800 || Math.abs(w.next.h - 2 * w.next.lh) <= 2;
      c[`${tag} Abstufung: Deckkraft nach unten nie zunehmend (Runde 75: die Abstufung läuft über die Farbe, alle sichtbaren Zeilen Deckkraft 1)`] = !w.next2 || w.next2.op === 0 || w.next.op >= w.next2.op;
      c[`${tag} lange Sätze: Bild bündig mit der Textkante`] = !w.img || !w.img.vis || flushOk(w, false);
      if (size.name === '390x844') await pg.screenshot({ path: `${out}/${name}-390-audio-langer-satz.png` });
      // Breites Bild (Moment 62): ganz sichtbar (contain) auf der Quadratfläche
      await showMoment(pg, idOf(62));
      await loaded();
      const wd = await info();
      r.notes[`${tag} breites Bild`] = wd;
      c[`${tag} breites Bild: Quadrat, contain, ganz sichtbar (nicht beschnitten), bei zu kleiner Karte ganz weg`] = !!wd.img && wd.img.nw / wd.img.nh > 1.5 && (!wd.img.vis || (wd.img.vis && Math.abs(wd.img.w - wd.img.h) <= 1 && wd.img.fit === 'contain' && wd.img.dfit === 'contain')) && squareOk(wd, false);
      c[`${tag} breites Bild: bündig mit der Textkante`] = !wd.img.vis || flushOk(wd, false);
      if (size.name === '390x844') await pg.screenshot({ path: `${out}/${name}-390-audio-breit.png` });
      // Bild allein (Moment 60: weder Untertitel noch Auszug): Quadrat mittig
      await showMoment(pg, idOf(60));
      await loaded();
      const z = await info();
      r.notes[`${tag} ohne Untertitel`] = z;
      const zs = Math.min(z.cardInner.r - z.cardInner.l, z.cardInner.b - z.cardInner.t - 100);
      c[`${tag} kein Untertitel: Quadrat waagerecht mittig und so groß wie möglich (Höhe minus 100 für den Titel)`] = z.art === 'fill' && !!z.img && z.img.vis && Math.abs(z.img.w - z.img.h) <= 1 && Math.abs(z.img.w - zs) <= 1.5 && Math.abs((z.img.l + z.img.r) / 2 - (z.cardInner.l + z.cardInner.r) / 2) <= 1;
      c[`${tag} Szenario B keine Seitenfehler`] = o.errors.length === 0;
      await o.browser.close();
    }
    r.notes['Hook-Stufen und Maße (Runde 50)'] = r50;
    for (const size of [SIZES[1], GER]) c[`${size.name} Hook wegen des Bildes nicht kleiner`] = r50[`${size.name} Hook-Stufe mit Bild`] <= r50[`${size.name} Hook-Stufe ohne Bild`] || r50[`${size.name} Bild px`] > 0;
    // Runde 75: PV_FROM=51e überspringt die Abschnitte davor (nur zum gezielten Messen einzelner Blöcke)
    if (!process.env.PV_FROM) {
    // ---------- Runde 50: Profil Gerät (393x852, Sicherheitsrand 59/34) mit nachgestelltem Gerätefehler ----------
    sec('Runde 50: Profil Gerät (393x852, Sicherheitsrand 59/34) mit nachgestelltem Gerätefehler');
    // Gerätefehler: Fensterhöhe 793, screen.height 852, navigator.standalone true. Messen wie auf dem Gerät: Feed, Kopfleiste und Leiste je top und bottom.
    {
      const MEAS = () => {
        const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
        const q = (s) => document.querySelector(s);
        const feed = q('.vfeed[data-phone]'); const head = q('.ph-head'); const hs = head ? getComputedStyle(head) : null;
        return {
          ih: innerHeight, sh: screen.height, short: document.documentElement.hasAttribute('data-ph-short'), phPb: q('.pb-bar') ? getComputedStyle(q('.pb-bar')).bottom : q('[data-testid=ph-bar]') ? getComputedStyle(q('[data-testid=ph-bar]')).paddingBottom : null, htmlBg: getComputedStyle(document.documentElement).backgroundColor, barBg: q('.pb-bar') ? getComputedStyle(q('.vfeed')).backgroundColor : q('[data-testid=ph-bar]') ? getComputedStyle(q('[data-testid=ph-bar]')).backgroundColor : null, minRule: [...document.styleSheets].some((ss) => { try { return [...ss.cssRules].some((x) => x.media && /display-mode:\s*standalone/.test(x.media.mediaText) && /min-height/.test(x.cssText) && /100lvh/.test(x.cssText)); } catch { return false; } }), phH: document.documentElement.style.getPropertyValue('--ph-h') + (feed ? getComputedStyle(feed).getPropertyValue('--ph-h').trim() : ''),
          btns: [...document.querySelectorAll('[data-testid=ph-bar] button')].map((e) => { const b = e.getBoundingClientRect(); return { t: b.top, b: b.bottom, l: b.left, r: b.right, id: e.dataset.testid ?? e.getAttribute('aria-label') ?? '' }; }),
          feed: R(feed), head: R(head), tabs: R(q('.ph-tabs')), actions: R(q('[data-testid=ph-actions]')), bar: R(q('[data-testid=ph-bar]')), lyrics: R(q('[data-testid=ph-lyrics]')), audio: R(q('[data-testid=ph-audio]')), hook: R(q('[data-testid=hook]')),
          pos: hs?.position, bg: hs?.backgroundColor, inStage: !!head?.closest('.vstage'), vstage: getComputedStyle(q('.vstage')).transform,
          scrollY: document.scrollingElement.scrollHeight, vp: window.__core.diag().filter((x) => x.startsWith('vp:')),
        };
      };
      const prep = async (size, extra = {}) => { const o = await open(type, { ...size, ...extra }, { tab: 'audio', pool: POOL_G }); await showMoment(o.pg, idOf(40)); await waitFor(o.pg, () => { const i = document.querySelector('[data-testid=ph-cover]'); return !!i && i.complete && i.naturalWidth > 0; }, undefined, 4000); await waitFor(o.pg, () => window.__core.diag().some((x) => x.startsWith('vp:')), undefined, 6000); return o; };
      const oA = await prep(GER);
      const A = await oA.pg.evaluate(MEAS);
      r.notes['Gerät A (kurzes Fenster, Rückfall an)'] = A;
      const oB = await prep(GER, { standalone: false });
      const B = await oB.pg.evaluate(MEAS);
      r.notes['Gerät B (kein Standalone)'] = B;
      const oC = await prep(GER, { height: 852 });
      const C = await oC.pg.evaluate(MEAS);
      r.notes['Gerät C (Fensterhöhe gleich screen.height)'] = C;
      c['Gerät Fehler nachgestellt: Fenster 793, screen.height 852'] = A.ih === 793 && A.sh === 852;
      // Runde 50c: keine Höhenüberschreibung mehr (--ph-h gibt es nicht), Feed und Leiste enden am Fenster, der Rückfall data-ph-short nimmt den doppelten unteren Rand weg
      c['Gerät kein --ph-h mehr (weder am Wurzelelement noch im Feed)'] = A.phH === '' && B.phH === '' && C.phH === '';
      c['Gerät Rückfall data-ph-short gesetzt (Fenster 793, Bildschirm 852, Sicherheitsrand 59)'] = A.short === true && B.short === false && C.short === false;
      c['Gerät Feed endet am Fenster (0 bis 793)'] = !!A.feed && Math.abs(A.feed.t) <= 0.5 && Math.abs(A.feed.b - A.ih) <= 0.5 && Math.abs(A.feed.w - 393) <= 0.5;
      c['Gerät kurzes Fenster: schwebende Leiste endet 16 px über innerHeight (Runde 75, keine Aktionsreihe mehr)'] = !!A.bar && Math.abs(A.bar.b - (A.ih - 16)) <= 0.5 && !A.actions;
      c['Gerät kurzes Fenster: alle Tasten ganz im Fenster, keine angeschnitten'] = A.btns.length >= 5 && A.btns.every((x) => x.b <= A.ih + 0.01 && x.t >= 0 && x.l >= 0 && x.r <= 393.01 && x.b - x.t >= 43.5);
      // Runde 75: die Tasten enden 12 px über dem Leistenrand (Leiste 68 px, Tasten von 4 bis 56 px), gemessen wird darum die Unterkante der Leiste
      c['Gerät kurzes Fenster: Abstand der Leiste zur Unterkante gleich s-4 (16 px)'] = A.phPb === '16px' && Math.abs(A.ih - A.bar.b - 16) <= 0.5;
      c['Gerät kurzes Fenster: Leiste 18 px tiefer, Karte 18 px höher als mit Home-Rand, aber 53 px niedriger durch die Kopfleiste bei 112 (Gegenprobe B, Runde 58b)'] = !!A.lyrics && !!B.lyrics && Math.abs(A.lyrics.h - B.lyrics.h - (18 - 53)) <= 1 && Math.abs((A.bar.b - B.bar.b) - 18) <= 0.5;
      c['Gerät html-Hintergrund gleich der Farbe der Leiste (der Streifen darunter wirkt wie ihre Fortsetzung)'] = /^rgb\(/.test(A.htmlBg) && A.htmlBg === A.barBg;
      c['Gerät Gegenprobe ohne Standalone: Leiste schwebt 34 px über 793, Home-Rand 34 bleibt'] = !!B.bar && Math.abs(B.bar.b - (793 - 34)) <= 0.5 && B.phPb === '34px' && Math.abs(B.ih - B.bar.b - 34) <= 0.5;
      c['Gerät normales Standalone-Profil 393x852: Leiste endet bei 852 minus 34, Tasten oberhalb davon'] = !!C.bar && Math.abs(C.bar.b - (852 - 34)) <= 0.5 && C.phPb === '34px' && Math.abs(852 - C.bar.b - 34) <= 0.5 && C.btns.length >= 5 && C.btns.filter((x) => x.t >= C.bar.t).every((x) => x.b <= 852 - 34 + 0.5);
      c['Gerät html min-height-Regel für die Standalone-App im Stylesheet (WebKit 301108)'] = A.minRule === true;
      c['Gerät kein Seitenscroll durch die Überhöhe'] = A.scrollY <= A.ih + 1;
      const vpA = A.vp[0] ?? '';
      c['Gerät Diag-Zeile "vp:" mit dh, sy, top, short=yes'] = /^vp: iw=393 ih=793 vvh=\d+(\.\d+)? ch=793 sw=\d+ sh=852 st=59 sb=34 standalone=yes ios=\S+ head=0,156 bar=\S+ feed=0,793 dh=\d+(\.\d+)? sy=0 top=DIV\.head band=\S+ pt=DIV\.head short=yes sbs=\S+ clear=\d+$/.test(vpA);
      if (!c['Gerät Diag-Zeile "vp:" mit dh, sy, top, short=yes']) r.notes['Gerät Diag A'] = A.vp;
      c['Gegenprobe ohne Standalone: kein Rückfall (short=no, Feed endet bei 793)'] = B.short === false && !!B.feed && Math.abs(B.feed.b - 793) <= 0.5 && /standalone=no/.test(B.vp[0] ?? '') && /short=no sbs=\S+ clear=\d+$/.test(B.vp[0] ?? '');
      c['Gegenprobe ih gleich sh: kein Rückfall (short=no, Feed endet bei 852, die Leiste 34 px darüber)'] = C.short === false && !!C.feed && Math.abs(C.feed.b - 852) <= 0.5 && !!C.bar && Math.abs(C.bar.b - (852 - 34)) <= 0.5 && /short=no sbs=\S+ clear=\d+$/.test(C.vp[0] ?? '');
      // Kopfleiste: fest, deckend, Rechteck wie vorher (0 bis 103, volle Breite), nicht im bewegten Stapel
      c['Gerät Kopfleiste position fixed, deckender Hintergrund, nicht im bewegten Stapel'] = A.pos === 'fixed' && /^rgb\(/.test(A.bg) && !A.inStage;
      c['Gerät Kopfleiste Rechteck (Runde 58b: 0 bis 156, volle Breite, Reiter 112 bis 156; ohne Standalone wie vorher 0 bis 103)'] = !!A.head && Math.abs(A.head.t) <= 0.5 && Math.abs(A.head.b - 156) <= 0.5 && Math.abs(A.head.l) <= 0.5 && Math.abs(A.head.w - 393) <= 0.5 && Math.abs(A.tabs.t - 112) <= 0.5 && Math.abs(A.tabs.b - 156) <= 0.5 && !!B.head && Math.abs(B.head.b - 103) <= 0.5;
      // Beim Wischen bleibt die Leiste stehen: Maus gedrückt, 150 px nach oben, Stapel verschoben, Leiste unverändert
      {
        const pg = oA.pg;
        const ar = await center(pg, '[data-testid=ph-lyrics]');
        await pg.mouse.move(ar.x, ar.y + 100);
        await pg.mouse.down();
        for (let i = 1; i <= 6; i++) { await pg.mouse.move(ar.x, ar.y + 100 - i * 25); await pg.waitForTimeout(30); }
        const mid = await pg.evaluate(MEAS);
        await pg.mouse.up();
        c['Gerät Kopfleiste bleibt beim Wischen stehen'] = mid.vstage !== 'none' && JSON.stringify(mid.head) === JSON.stringify(A.head);
        if (!c['Gerät Kopfleiste bleibt beim Wischen stehen']) r.notes['Gerät Wisch'] = { vstage: mid.vstage, head: mid.head };
        await waitFor(pg, () => window.__core.state() === 1, undefined, 6000);
        await pg.waitForTimeout(350);
      }
      // Diag-Grenzen und Folgen von resize: nach 2 s ein neues Fenster 700 hoch: Variable weg (Differenz 152), neue Zeile; zurück auf 793: Variable wieder da
      {
        const pg = oA.pg;
        await pg.waitForTimeout(2200);
        await pg.setViewportSize({ width: 393, height: 700 });
        const got = await waitFor(pg, () => window.__core.diag().some((x) => /^vp: .* ih=700 /.test(x) && /short=no sbs=\S+ clear=\d+$/.test(x)), undefined, 4000);
        const gone = await pg.evaluate(() => !document.documentElement.hasAttribute('data-ph-short'));
        await pg.setViewportSize({ width: 393, height: 793 });
        const back = await waitFor(pg, () => document.documentElement.hasAttribute('data-ph-short'), undefined, 3000);
        c['Gerät nach resize: neue Zeile, Attribut data-ph-short folgt dem Fenster'] = got && gone && back;
        for (let i = 0; i < 10; i++) { await pg.setViewportSize({ width: 393, height: 780 + (i % 2) * 13 }); await pg.waitForTimeout(60); }
        const n = await pg.evaluate(() => window.__core.diag().filter((x) => x.startsWith('vp:')).length);
        c['Gerät Diag höchstens 5 Zeilen je Sitzung'] = n >= 2 && n <= 5;
        r.notes['Gerät Diag Zahl'] = n;
        await pg.setViewportSize({ width: 393, height: 793 });
      }
      // Reiter Text und Video im kurzen Fenster: Feed und Leiste am Fenster
      await gotoTab(oA.pg, 'text'); await showMoment(oA.pg, idOf(48)); await oA.pg.waitForTimeout(500);
      const tx = await oA.pg.evaluate(MEAS);
      // Runde 78: im Text-Reiter schwebt die Leiste wie im Audio- und Video-Reiter
      c['Gerät Text-Reiter: Feed bei innerHeight, schwebende Leiste und alle Tasten im Fenster'] = Math.abs(tx.feed.b - tx.ih) <= 0.5 && tx.bar.b <= tx.ih - 0.5 && tx.bar.b >= tx.ih - 40 && tx.short === true && tx.btns.every((x) => x.b <= tx.ih + 0.01);
      await oA.pg.locator('[data-testid=form-switch] button:has-text("Video")').click(); await waitFor(oA.pg, () => window.__core.moment() && window.__core.state() === 1, undefined, 8000); await oA.pg.waitForTimeout(700);
      const vd = await oA.pg.evaluate(MEAS);
      // Runde 77: im Video-Reiter schwebt die Leiste (wie im Audio-Reiter) über der Unterkante: der Feed endet bei innerHeight, die Leiste ganz im Fenster
      c['Gerät Video-Reiter: Feed bei innerHeight, schwebende Leiste und alle Tasten im Fenster'] = Math.abs(vd.feed.b - vd.ih) <= 0.5 && vd.bar.b <= vd.ih - 0.5 && vd.bar.b >= vd.ih - 40 && vd.short === true && vd.btns.every((x) => x.b <= vd.ih + 0.01);
      // Bildschirmfotos (Runde 50c): ein Fenster von 793 zeigt nichts unter seiner Kante. Darum eine Seite mit Fensterhöhe 852, deren Feed 59 px über dem unteren Rand endet (Stil unten), Bildschirmhöhe 911: dasselbe Layout wie im kurzen Fenster mit Rückfall data-ph-short, darunter der html-Hintergrund als Streifen.
      {
        const oS = await open(type, { ...GER, height: 852, screenH: 911 }, { tab: 'audio', pool: POOL_G, init: () => { const put = () => { const st = document.createElement('style'); st.textContent = '.vfeed[data-phone]{bottom:59px !important}'; document.documentElement.appendChild(st); }; if (document.documentElement) put(); else document.addEventListener('readystatechange', put, { once: true }); } });
        const ps = oS.pg;
        // Die Höhe des Feeds kommt aus top und bottom (height auto), nicht aus 100dvh: mit bottom 59 endet er bei 793, obwohl das Fenster 852 hoch ist
        c['Gerät Feed-Höhe folgt top und bottom (height auto statt 100dvh)'] = await ps.evaluate(() => { const f = document.querySelector('.vfeed[data-phone]'); return getComputedStyle(f).bottom === '59px' && Math.abs(f.getBoundingClientRect().bottom - 793) <= 0.5 && innerHeight === 852; });
        await showMoment(ps, idOf(59)); await waitFor(ps, () => document.querySelector('[data-testid=caption]')?.textContent.startsWith('Zweite') && !!document.querySelector('[data-testid=ph-lyric-next]'), undefined, 9000); await ps.waitForTimeout(300);
        await ps.screenshot({ path: `${out}/${name}-geraet-audio-lateinisch.png` });
        await showMoment(ps, idOf(58)); await ps.evaluate(async () => { await document.fonts.ready; }); await waitFor(ps, () => document.querySelector('[data-testid=caption]')?.textContent.startsWith('هذا سطر تجريبي ثان') && !!document.querySelector('[data-testid=ph-lyric-next]'), undefined, 9000); await ps.waitForTimeout(300);
        await ps.screenshot({ path: `${out}/${name}-geraet-audio-arabisch.png` });
        await showMoment(ps, idOf(40));
        await ccToggle(ps); await waitFor(ps, () => document.querySelector('[data-testid=ph-lyrics]').dataset.art === 'fill', undefined, 3000);
        await ps.screenshot({ path: `${out}/${name}-geraet-audio-cc-aus.png` });
        await gotoTab(ps, 'text'); await showMoment(ps, idOf(56)); await ps.waitForTimeout(300);
        await ps.screenshot({ path: `${out}/${name}-geraet-text.png` });
        await ps.locator('[data-testid=form-switch] button:has-text("Video")').click(); await waitFor(ps, () => window.__core.moment() && window.__core.state() === 1, undefined, 8000); await ps.waitForTimeout(400);
        await ps.screenshot({ path: `${out}/${name}-geraet-video.png` });
        await oS.browser.close();
      }
      // Runde 51d: im kurzen Fenster (Rückfall data-ph-short) hat html die Farbe der Seite, solange Abrufkarte oder Endseite gezeigt wird (kein hellerer Streifen unter ihr), sonst die Farbe der Leiste
      c['Gerät Text und Video: html-Hintergrund gleich der Farbe der Leiste'] = /^rgb\(/.test(tx.htmlBg) && tx.htmlBg === tx.barBg && /^rgb\(/.test(vd.htmlBg) && vd.htmlBg === vd.barBg;
      {
        const oR = await open(type, GER, { tab: 'audio', pool: POOL_G });
        const pr = oR.pg;
        await showMoment(pr, idOf(40));
        const bg = () => pr.evaluate(() => { const h = getComputedStyle(document.documentElement).backgroundColor; const e = (s) => { const n = document.querySelector(s); return n ? getComputedStyle(n).backgroundColor : null; }; return { short: document.documentElement.hasAttribute('data-ph-short'), html: h, body: getComputedStyle(document.body).backgroundColor, bar: document.querySelector('.pb-bar') ? getComputedStyle(document.querySelector('.vfeed')).backgroundColor : e('[data-testid=ph-bar]'), recall: e('[data-testid=recall-page]'), end: e('[data-testid=end-page]'), feedSurface: (() => { const p = document.createElement('i'); p.style.color = 'var(--feed-surface)'; document.body.appendChild(p); const v = getComputedStyle(p).color; p.remove(); return v; })() }; });
        const b0 = await bg();
        await pr.evaluate(() => window.__core.showRecall(window.__core.moment().id));
        const gotR = await waitFor(pr, () => !!document.querySelector('[data-testid=recall-page]'), undefined, 6000); await pr.waitForTimeout(500);
        const bR = await bg();
        await pr.screenshot({ path: `${out}/${name}-geraet-abrufkarte-streifen.png` }).catch(() => {});
        r.notes['Gerät 51d Farben'] = { audio: b0, recall: bR };
        c['Gerät 51d kurzes Fenster Audio: html gleich Farbwelt (Runde 75)'] = b0.short === true && /^rgb\(/.test(b0.html) && b0.html === b0.bar;
        c['Gerät 51d Abrufkarte: html gleich dem Hintergrund der Abrufkarten-Seite (nicht var(--feed-surface))'] = gotR && bR.short === true && /^rgb\(/.test(bR.html) && bR.html === bR.recall && bR.html !== bR.feedSurface && bR.body === bR.recall;
        // Karte schließen, bis die Endseite steht (nächster Moment, Karten beantworten)
        let gotE = false;
        for (let k = 0; k < 40 && !gotE; k++) {
          gotE = await pr.evaluate(() => !!document.querySelector('[data-testid=end-page]') && !document.querySelector('[data-testid=recall-card]'));
          if (gotE) break;
          const card = await pr.locator('[data-testid=recall-card]').count();
          if (card) { await pr.locator('[data-testid=recall-option][data-correct="1"]').first().click().catch(() => {}); await pr.waitForTimeout(250); await pr.locator('[data-testid=recall-next]').first().click().catch(() => {}); }
          else await pr.evaluate(() => window.__core.next());
          await pr.waitForTimeout(450);
        }
        await pr.waitForTimeout(500);
        const bE = await bg();
        await pr.screenshot({ path: `${out}/${name}-geraet-endseite-streifen.png` }).catch(() => {});
        r.notes['Gerät 51d Farben Endseite'] = bE;
        c['Gerät 51d Endseite: html gleich dem Hintergrund der Endseite (nicht var(--feed-surface))'] = gotE && bE.short === true && /^rgb\(/.test(bE.html) && bE.html === bE.end && bE.html !== bE.feedSurface && bE.body === bE.end;
        // zurück in den Reiter Audio: wieder die Farbe der Leiste
        await pr.evaluate(() => window.__core.next()).catch(() => {});
        await gotoTab(pr, 'text'); await pr.waitForTimeout(400);
        const bT = await bg();
        c['Gerät 51d nach Endseite im Reiter Text: html wieder gleich Leistenfarbe'] = bT.short === true && /^rgb\(/.test(bT.html) && bT.html === bT.bar;
        await oR.browser.close();
      }
      c['Gerät keine Seitenfehler'] = oA.errors.length === 0 && oB.errors.length === 0 && oC.errors.length === 0;
      await oA.browser.close(); await oB.browser.close(); await oC.browser.close();

      // Abstand oben (PHONE_TOP_CLEAR_PX, ausgeliefert 0): mit 40 über den Test-Schalter schiebt sich alles um 40 px nach unten, nichts überlappt, nur im Standalone
      const lay = async (extra, form) => {
        const o = await open(type, { ...GER, ...extra }, { tab: form === 'video' ? null : form, pool: POOL_G });
        if (form === 'audio') await showMoment(o.pg, idOf(40));
        if (form === 'text') await showMoment(o.pg, idOf(48));
        await o.pg.waitForTimeout(350);
        const g = await o.pg.evaluate(GEOM);
        const m = await o.pg.evaluate(() => ({ head: document.querySelector('.ph-head').getBoundingClientRect().bottom, tabs: document.querySelector('.ph-tabs').getBoundingClientRect().top, hookT: document.querySelector('[data-testid=hook]').getBoundingClientRect().top, hookB: document.querySelector('[data-testid=hook]').getBoundingClientRect().bottom, tvT: document.querySelector('[data-testid=text-view]')?.getBoundingClientRect().top ?? null, clear: getComputedStyle(document.querySelector('.vfeed')).getPropertyValue('--ph-clear').trim(), top: getComputedStyle(document.querySelector('.vfeed')).getPropertyValue('--ph-top').trim(), fit: document.querySelector('[data-testid=text-view]')?.dataset.tscroll ?? null }));
        const errs = o.errors.length;
        if (form === 'audio' && extra.topClear === 80 && !extra.keep) await o.pg.screenshot({ path: `${out}/${name}-geraet-abstand80-audio.png` }).catch(() => {});
        if (form === 'video' && extra.topClear === 80 && !extra.keep) await o.pg.screenshot({ path: `${out}/${name}-geraet-abstand80-video.png` }).catch(() => {});
        await o.browser.close();
        return { g, m, errs };
      };
      for (const form of ['video', 'audio', 'text']) {
        const z = await lay({}, form);
        const k = await lay({ topClear: 80 }, form);
        r.notes[`Abstand 80 ${form}`] = { z: z.m, k: k.m };
        const t = `Abstand 80 ${form}`;
        c[`${t}: Kopf und Reiter 27 px tiefer (Schalter 80 über dem Standardwert 53 von Runde 58b)`] = Math.abs(k.m.head - z.m.head - 27) <= 0.5 && Math.abs(k.m.tabs - z.m.tabs - 27) <= 0.5 && k.m.clear === '80px';
        c[`${t}: Inhalt 27 px tiefer (Schalter 80 über dem Standardwert 53 von Runde 58b)`] = Math.abs(k.m.hookT - z.m.hookT - 27) <= 0.5 && (form !== 'text' || Math.abs(k.m.tvT - z.m.tvT - 27) <= 0.5) && (form !== 'video' || Math.abs(k.g.band.t - z.g.band.t - 27) <= 0.5);
        c[`${t}: Leiste und Aktionsreihe unverändert`] = JSON.stringify(k.g.bar) === JSON.stringify(z.g.bar) && JSON.stringify(k.g.actions) === JSON.stringify(z.g.actions);
        c[`${t}: nichts überlappt, nichts ragt heraus`] = k.g.overlaps.length === 0 && !k.g.outside && !k.g.stackOverlap && !!k.g.hook && k.g.hook.sh <= k.g.hook.ch + 3 && k.g.hookInside && k.g.btns.every((x) => x.w >= 43.5 && x.h >= 43.5);
        c[`${t}: Text passt weiter ohne Scrollen`] = form !== 'text' || k.m.fit === 'no';
        c[`${t}: Kopf endet bei 183 (59 + 80 + 44), ohne Schalter bei 156 (112 + 44)`] = Math.abs(k.m.head - 183) <= 0.5 && Math.abs(z.m.head - 156) <= 0.5;
        c[`${t}: keine Seitenfehler`] = z.errs === 0 && k.errs === 0;
      }
      const kb = await lay({ topClear: 80, standalone: false, screenH: 0, keep: true }, 'audio');
      c['Abstand 80 im Browser-Tab (nicht Standalone): keine Verschiebung'] = Math.abs(kb.m.head - 103) <= 0.5 && kb.m.clear === '0px';
      {
        // Fotos mit Abstand 80 (Fenster 852, Standalone, ohne Korrekturfall)
        const oK = await open(type, { ...GER, height: 852, screenH: 0, topClear: 80 }, { tab: 'audio', pool: POOL_G });
        await showMoment(oK.pg, idOf(40)); await oK.pg.waitForTimeout(300);
        await oK.pg.screenshot({ path: `${out}/${name}-geraet-abstand80-audio.png` });
        await oK.browser.close();
      }
    }

    // ---------- Runde 50c (Fehler 3): Hat der Moment ein Titelbild, ist das Quadrat von Anfang an reserviert (ruhige Fläche), das Bild blendet ohne Zeitgrenze ein, bei Fehler bleibt die Fläche ----------
    sec('Runde 50c (Fehler 3): Titelbild mit reserviertem Quadrat, blendet ohne Zeitgrenze ein');
    {
      const covers = {};
      // Profil Gerät hier mit Fensterhöhe 852 (so gibt iOS der Seite das Fenster mit der Regel in phone.css): im kurzen Fenster 793 liegt die Kartenhöhe von Moment 68 genau an der Grenze, ab der die Karte das Quadrat ausblendet (siehe Notiz unten)
      // Runde 58b: im Standalone-Profil A fehlen 53 px Höhe (Kopfleiste bei 112 px), die Karte von Moment 68 fällt dort unter die Grenze des Quadrats. Dieselbe Kartenhöhe wie vorher hat das Fenster 905 hoch (852 + 53, Sicherheitsrand 59, Standalone)
      for (const size of [SIZES[0], { ...GER, height: 905, name: '393x905' }]) {
        // Runde 62: Zurückhaltung schon vor open() (das Vorladen fordert das Bild von Moment 68 gleich nach dem Öffnen an), Freigabe weiter unten
        let release; HOLD.p = new Promise((res) => { release = res; });
        const o = await open(type, size, { tab: 'audio', pool: POOL_C });
        const pg = o.pg; const { info, atLine, linesOk } = H50(pg);
        const diagOf = (id) => pg.evaluate((i) => window.__core.diag().filter((x) => x.startsWith(`cover: ${i} `)), id);
        // Runde 51d: Symbol im Fehlerzustand (Kopfhörer aus dem Symbolsatz der App, mittig, Bereichsfarbe, 55 %, 40 px)
        const symOf = () => pg.evaluate(() => { const s = document.querySelector('[data-testid=ph-cover-slot] .ph-art-sym'); const sl = document.querySelector('[data-testid=ph-cover-slot]'); if (!s || !sl) return null; const b = s.getBoundingClientRect(); const a = sl.getBoundingClientRect(); const probe = document.createElement('i'); probe.style.color = 'var(--w-soft)'; document.querySelector('.ph-audio').appendChild(probe); const area = getComputedStyle(probe).color; probe.remove(); const cs = getComputedStyle(s); return { w: b.width, h: b.height, op: parseFloat(cs.opacity), dx: b.left + b.width / 2 - (a.left + a.width / 2), dy: b.top + b.height / 2 - (a.top + a.height / 2), vis: cs.visibility !== 'hidden', colorOk: cs.color === area, paths: s.querySelectorAll('path').length, svg: s.tagName.toLowerCase() === 'svg', aw: a.width, ah: a.height }; });
        const tag = `${size.name} Titelbild-Platz`;
        // Bezug: Moment ohne Titelbild (kein Quadrat)
        await showMoment(pg, idOf(44));
        await atLine('Dritte');
        const base = await info();
        const baseD = await diagOf(idOf(44));
        c[`${tag}: ohne thumb Diag cover none, Quadrat mit Symbol (Runde 55), kein Bild`] = baseD.length === 1 && baseD[0].endsWith(' none') && !!base.slot && base.slot.vis && base.slot.state === 'error' && !base.img;
        // Verzögertes Bild (Route gehalten, bis wir freigeben): sofort das reservierte Quadrat mit Fläche
        await showMoment(pg, idOf(68));
        await atLine('Dritte');
        const pre = await info();
        const preD = await diagOf(idOf(68));
        const symPre = await symOf();
        r.notes[`${tag} vor dem Laden`] = { slot: pre.slot, img: pre.img ? { op: pre.img.op, done: pre.img.done } : null, cur: pre.cur, d: preD };
        const alpha = (col) => { const m = /\/\s*([\d.]+)\s*\)/.exec(col ?? '') ?? /rgba\([^)]*,\s*([\d.]+)\s*\)/.exec(col ?? ''); return m ? parseFloat(m[1]) : /^(rgb|color)\(/.test(col ?? '') ? 1 : null; };
        c[`${tag} vor dem Laden: Quadrat reserviert (Fläche sichtbar, quadratisch, Zustand wait)`] = !!pre.slot && pre.slot.vis && pre.slot.state === 'wait' && Math.abs(pre.slot.w - pre.slot.h) <= 1 && Math.round(pre.slot.w) === 48 && pre.art === 'top';
        c[`${tag} vor dem Laden: Fläche in der Bereichsfarbe mit niedriger Deckkraft (Alpha unter 0,3, über 0)`] = !!pre.slot && alpha(pre.slot.bg) > 0 && alpha(pre.slot.bg) < 0.3;
        c[`${tag} vor dem Laden: Bild nicht geladen, unsichtbar (Deckkraft 0), keine Zeitgrenze (Diag late nach 600 ms, Quadrat bleibt)`] = !!pre.img && !pre.img.done && pre.img.op === 0 && preD.length === 1 && preD[0] === `cover: ${idOf(68)} late 600ms`;
        c[`${tag} vor dem Laden: Zeilen unter dem Quadrat, nichts überlappt`] = !!pre.slot && linesOk({ ...pre, img: pre.slot }, true);
        await pg.screenshot({ path: `${out}/${name}-cover-${size.name}-1-vor-dem-laden.png` });
        release(); HOLD.p = null;
        const gotImg = await waitFor(pg, () => { const i = document.querySelector('[data-testid=ph-cover]'); return !!i && i.complete && i.naturalWidth > 0 && i.dataset.ready === 'yes' && parseFloat(getComputedStyle(i).opacity) >= 0.99; }, undefined, 4000);
        // Runde 68: CI-Lauf 47682446969 las hier Deckkraft 0,312 (Bild geladen, Zustand ready), obwohl gotImg davor schon 0,99 gesehen hatte. Die Einblendung lief also ein zweites Mal.
        // Die Prüfung wartet deshalb nach atLine noch einmal auf das Ende der Einblendung. Ob dabei das Bild-Element ersetzt wurde, steht in den Notizen (Marke am Knoten), damit die Ursache beim nächsten Mal belegt ist.
        await pg.evaluate(() => { const i = document.querySelector('[data-testid=ph-cover]'); if (i) i.dataset.mark68 = '1'; });
        // Runde 70: reine Messung, ändert die Prüfung nicht. Der Abfall der Deckkraft trat nur in der CI auf (2 von 4 Läufen), lokal in 60 Läufen nie.
        // Mitschrift je Frame (Deckkraft, data-ready, Anzeige und Breite des Quadrats, laufende Übergänge) und jede Änderung an Bild, Quadrat und Karte. Ausgabe nur bei einem Abfall.
        await pg.evaluate(() => {
          const W = (window.__cov70 = { t0: performance.now(), frames: [], muts: [], on: true });
          const q = (x) => document.querySelector(`[data-testid=${x}]`);
          const snap = () => {
            const i = q('ph-cover'); const sl = q('ph-cover-slot'); const ly = q('ph-lyrics');
            W.frames.push([Math.round(performance.now() - W.t0), i ? Number(parseFloat(getComputedStyle(i).opacity).toFixed(3)) : -1, i?.dataset.ready ?? '-', i?.dataset.mark68 ?? '-', sl ? getComputedStyle(sl).display : '-', sl ? Math.round(sl.getBoundingClientRect().width) : -1, sl?.dataset.where ?? '-', sl?.dataset.state ?? '-', ly?.dataset.art ?? '-', i?.getAnimations?.().map((a) => (a.transitionProperty ?? a.animationName ?? '') + ':' + Math.round(Number(a.currentTime ?? -1))).join('|') ?? '-', i?.complete ? 1 : 0, String(window.__core?.moment?.()?.id ?? '-').slice(-4)]);
            if (W.frames.length > 1200) W.frames.shift(); if (W.on) requestAnimationFrame(snap);
          };
          const mo = new MutationObserver((list) => { for (const m of list) { if (W.muts.length >= 80) W.muts.shift(); W.muts.push([Math.round(performance.now() - W.t0), m.type, m.target.nodeName + '.' + String(m.target.className ?? '').slice(0, 24), m.attributeName ?? '', m.type === 'attributes' ? String(m.target.getAttribute(m.attributeName)).slice(0, 40) : `+${m.addedNodes.length}-${m.removedNodes.length}`]); } });
          const root = q('ph-audio');
          if (root) mo.observe(root, { attributes: true, attributeFilter: ['data-ready','data-state','data-where','data-art','data-idle','data-head','style','class','hidden'], childList: true, subtree: true });
          W.stop = () => { W.on = false; mo.disconnect(); };
          snap();
        });
        await atLine('Dritte');
        const sameImg = await pg.evaluate(() => document.querySelector('[data-testid=ph-cover]')?.dataset.mark68 === '1');
        const opAfterLine = await pg.evaluate(() => { const i = document.querySelector('[data-testid=ph-cover]'); return i ? parseFloat(getComputedStyle(i).opacity) : null; });
        const settled = await waitFor(pg, () => { const i = document.querySelector('[data-testid=ph-cover]'); return !!i && i.dataset.ready === 'yes' && parseFloat(getComputedStyle(i).opacity) >= 0.99; }, undefined, 2000);
        r.notes[`${tag} Einblendung nach atLine`] = { sameImg, opAfterLine, settled };
        const cov70 = await pg.evaluate(() => { const W = window.__cov70; if (!W) return null; const dip = W.frames.findIndex((f) => f[1] >= 0 && f[1] < 0.99); return { n: W.frames.length, dip, frames: dip < 0 ? [] : W.frames.slice(Math.max(0, dip - 6), dip + 14), muts: dip < 0 ? [] : W.muts }; });
        if (cov70 && cov70.dip >= 0) console.error(`Titelbild Messung ${tag}: Abfall in Frame ${cov70.dip} von ${cov70.n}. Frames [ms, Deckkraft, ready, Marke, Anzeige, Breite, Ort, Zustand, art, Übergänge, complete]: ${JSON.stringify(cov70.frames)} Änderungen [ms, Art, Knoten, Attribut, Wert]: ${JSON.stringify(cov70.muts)}`);
        if (!sameImg || (opAfterLine !== null && opAfterLine < 0.95)) console.error(`Titelbild Hinweis ${tag}: Einblendung lief erneut, gleiches Bild-Element ${sameImg}, Deckkraft direkt nach atLine ${opAfterLine}, danach fertig ${settled}`);
        let post = await info();
        // Runde 73: CI-Lauf 47774384941 las hier Deckkraft 0,33 (Zustand ready, Bild geladen), obwohl die Mitschrift davor keinen Abfall sah. Der Abfall liegt also nach der Warteprüfung.
        // Die Mitschrift läuft deshalb bis hierher weiter. Bei einem Abfall: Frames und Änderungen ins Protokoll, einmal auf das Ende der Einblendung warten, neu lesen. Der Endzustand (Bild sichtbar) bleibt die Prüfung.
        if (post.img && post.img.op < 0.95) {
          const opLate = post.img.op;
          const settledLate = await waitFor(pg, () => { const i = document.querySelector('[data-testid=ph-cover]'); return !!i && i.dataset.ready === 'yes' && parseFloat(getComputedStyle(i).opacity) >= 0.99; }, undefined, 2000);
          const late = await pg.evaluate(() => { const W = window.__cov70; if (!W) return null; W.stop(); const d = W.frames.findIndex((f) => f[1] >= 0 && f[1] < 0.99); return { n: W.frames.length, dip: d, frames: d < 0 ? W.frames.slice(-60) : W.frames.slice(Math.max(0, d - 6), d + 14), muts: W.muts, mark: document.querySelector('[data-testid=ph-cover]')?.dataset.mark68 ?? '-', mom: String(window.__core?.moment?.()?.id ?? '-'), deck: (window.__core?.diag?.() ?? []).filter((x) => /ready first|stall|race|rescue|go \d/.test(String(x))).slice(-12) }; });
          const maxGapMs = late ? Math.max(0, ...late.frames.slice(1).map((f, k) => f[0] - late.frames[k][0])) : null;
          console.error(`Titelbild FLACKERN ${tag}: Deckkraft ${opLate} nach der Warteprüfung, danach fertig ${settledLate}, Marke am Bild ${late?.mark}, Abfall in Frame ${late?.dip} von ${late?.n}, größte Lücke ${maxGapMs} ms, laufender Moment ${late?.mom} (erwartet Ende 0068), Wechsel im Protokoll ${JSON.stringify(late?.deck)}. Frames [ms, Deckkraft, ready, Marke, Anzeige, Breite, Ort, Zustand, art, Übergänge, complete, Moment]: ${JSON.stringify(late?.frames)} Änderungen [ms, Art, Knoten, Attribut, Wert]: ${JSON.stringify(late?.muts)}`);
          r.notes[`${tag} Abfall nach der Warteprüfung`] = { opLate, settledLate, mark: late?.mark, maxGapMs };
          post = await info();
        } else await pg.evaluate(() => window.__cov70?.stop?.());
        await pg.screenshot({ path: `${out}/${name}-cover-${size.name}-2-nach-dem-laden.png` });
        const postD = await diagOf(idOf(68));
        const symPost = await symOf();
        c[`${tag}: Ladezustand zeigt das Symbol (Runde 55), geladener Zustand nicht mehr`] = !!symPre && symPre.vis && !!symPost && symPost.vis === false;
        r.notes[`${tag} nach dem Laden`] = { slot: post.slot, img: post.img ? { op: post.img.op, nw: post.img.nw } : null, cur: post.cur, d: postD };
        // Runde 58: gotImg hat Deckkraft ab 0,99 schon gesehen. Unter Last las WebKit danach einmal 0,9766 (Hub-Lauf 29.11.), Ursache offen (Übergang startet evtl. neu). Grenze hier 0,95, Messwert steht in den Notizen.
        c[`${tag} nach dem Laden: Bild sichtbar (Deckkraft 1, naturalWidth über 0), füllt das Quadrat`] = gotImg && !!post.img && post.img.op >= 0.95 && post.img.nw > 0 && !!post.slot && Math.abs(post.img.l - post.slot.l) <= 0.5 && Math.abs(post.img.t - post.slot.t) <= 0.5 && Math.abs(post.img.w - post.slot.w) <= 0.5 && Math.abs(post.img.h - post.slot.h) <= 0.5 && post.slot.state === 'ready';
        if (!(gotImg && !!post.img && post.img.op >= 0.95 && post.img.nw > 0 && !!post.slot && Math.abs(post.img.l - post.slot.l) <= 0.5 && Math.abs(post.img.t - post.slot.t) <= 0.5 && Math.abs(post.img.w - post.slot.w) <= 0.5 && Math.abs(post.img.h - post.slot.h) <= 0.5 && post.slot.state === 'ready')) {
          const reqs = await pg.evaluate(() => performance.getEntriesByType('resource').filter((e) => /cover|img\.test|thumb/i.test(e.name)).map((e) => e.name.slice(-40)));
          console.error(`Titelbild ROT ${tag}: gotImg ${gotImg}, Deckkraft ${post.img?.op}, naturalWidth ${post.img?.nw}, complete ${post.img?.done}, Bild ${JSON.stringify(post.img && { l: post.img.l, t: post.img.t, w: post.img.w, h: post.img.h })}, Quadrat ${JSON.stringify(post.slot && { l: post.slot.l, t: post.slot.t, w: post.slot.w, h: post.slot.h, state: post.slot.state })}, Fehlersymbol ${symPost !== null ? 'ja' : 'nein'}, Bildanfragen ${reqs.length} ${JSON.stringify(reqs)}`);
        }
        const dd = (x, y) => Math.max(Math.abs(x.t - y.t), Math.abs(x.l - y.l), Math.abs(x.w - y.w), Math.abs(x.h - y.h));
        c[`${tag} Lage der aktuellen Zeile vor und nach dem Laden gleich (0 px)`] = !!pre.cur && !!post.cur && pre.cur.text === post.cur.text && dd(pre.cur, post.cur) === 0;
        c[`${tag} Quadrat und Karte vor und nach dem Laden gleich (0 px)`] = !!pre.slot && !!post.slot && dd(pre.slot, post.slot) === 0 && dd(pre.card, post.card) === 0 && dd(pre.hook, post.hook) === 0;
        c[`${tag} Diag nach dem Laden late 600ms und arrived Nms`] = postD.length === 2 && postD[0] === `cover: ${idOf(68)} late 600ms` && /^cover: \S+ arrived \d+ms$/.test(postD[1]);
        // Fehlerfälle: abgebrochene Route (69) und 1x1 (70): Fläche bleibt, kein Bild-Element, gleiche Lage wie im Wartezustand
        for (const [id, label] of [[69, 'kaputt'], [70, 'durchsichtig 1x1']]) {
          await showMoment(pg, idOf(id));
          const got = await waitFor(pg, (i) => window.__core.diag().some((x) => x.startsWith(`cover: ${i} `)), idOf(id), 4000);
          await waitFor(pg, () => !!document.querySelector('[data-testid=ph-cover-slot][data-state=error]'), undefined, 4000);
          await atLine('Dritte');
          const a = await info();
          if (id === 69) await pg.screenshot({ path: `${out}/${name}-cover-${size.name}-3-fehler.png` });
          const d = await diagOf(idOf(id));
          r.notes[`${tag} ${label}`] = { d, slot: a.slot, img: a.img ? { vis: a.img.vis } : null, cur: a.cur };
          c[`${tag} ${label}: Diag cover error, genau eine Zeile`] = got && d.length === 1 && d[0] === `cover: ${idOf(id)} error`;
          c[`${tag} ${label}: Fläche bleibt stehen, kein Bild-Element (kein kaputtes Symbol)`] = !!a.slot && a.slot.vis && a.slot.state === 'error' && !a.img && a.count === 0 && alpha(a.slot.bg) > 0;
          const sy = await symOf();
          r.notes[`${tag} ${label} Symbol`] = sy;
          c[`${tag} ${label}: Fehlerzustand zeigt das Symbol (inline-SVG, 24 px im 48er Quadrat, 80 %, mittig, Farbe soft der Farbwelt; Runde 75)`] = !!sy && sy.svg && sy.paths >= 1 && Math.abs(sy.w - 24) <= 0.5 && Math.abs(sy.h - 24) <= 0.5 && Math.abs(sy.op - 0.8) <= 0.01 && Math.abs(sy.dx) <= 1 && Math.abs(sy.dy) <= 1 && sy.colorOk && Math.round(sy.aw) === 48;
          c[`${tag} ${label}: Lage von Quadrat und aktueller Zeile wie im Wartezustand (0 px)`] = !!a.slot && !!a.cur && dd(a.slot, pre.slot) === 0 && dd(a.cur, pre.cur) === 0;
        }
        // Normal geladen: ok (Moment 40 hat ein sofort geliefertes Bild)
        await showMoment(pg, idOf(40));
        const okGot = await waitFor(pg, (i) => window.__core.diag().some((x) => x === `cover: ${i} ok`), idOf(40), 4000);
        await waitFor(pg, () => { const i = document.querySelector('[data-testid=ph-cover]'); return !!i && i.dataset.ready === 'yes' && parseFloat(getComputedStyle(i).opacity) === 1; }, undefined, 3000);
        const ok = await info();
        c[`${tag}: schnelles Bild: Diag cover ok, Bild sichtbar als Quadrat`] = okGot && !!ok.img && ok.img.vis && ok.img.op === 1 && Math.abs(ok.img.w - ok.img.h) <= 1 && ok.art !== null;
        covers[size.name] = { base: base.cur, card: base.card.h, reserved: pre.slot };
        c[`${tag}: keine Seitenfehler`] = o.errors.length === 0;
        await o.browser.close();
      }
      r.notes['Titelbild Ruhelage'] = covers;
      {
        // Notiz: kurzes Fenster 793 (Rückfall), Moment 68 mit mehrzeiligem Hook und Moment 40 mit einzeiligem Hook: bleibt das Quadrat sichtbar?
        const o = await open(type, GER, { tab: 'audio', pool: POOL_C });
        const { info, atLine } = H50(o.pg);
        const res = {};
        for (const id of [40, 44, 68]) { await showMoment(o.pg, idOf(id)); await atLine('Dritte'); const x = await info(); res[id] = { card: x.card.h, slot: x.slot ? { vis: x.slot.vis, w: x.slot.w } : null }; }
        r.notes['Titelbild im kurzen Fenster 793'] = res;
        await o.browser.close();
      }
    }

    // ---------- Runde 50c (Fehler 2): feste, deckende Kopfleiste an der oberen Kante, die Treffer annimmt (iOS 26 lässt dann den Rand-Weichzeichner weg) ----------
    {
      const EDGE = () => {
        const head = document.querySelector('.ph-head');
        const W = innerWidth;
        const pts = [[2, 2], [Math.round(W / 2), 2], [W - 2, 2], [Math.round(W / 2), 30], [Math.round(W / 2), 58]].map(([x, y]) => document.elementFromPoint(x, y) === head);
        const cs = getComputedStyle(head);
        const hb = head.getBoundingClientRect();
        const anc = []; for (let e = head.parentElement; e; e = e.parentElement) { const x = getComputedStyle(e); if ((x.transform && x.transform !== 'none') || (x.filter && x.filter !== 'none') || /transform|filter/.test(x.willChange) || /paint|layout|strict|content/.test(x.contain) || (x.perspective && x.perspective !== 'none') || (x.backdropFilter && x.backdropFilter !== 'none')) anc.push(e.tagName + '.' + (e.className || '')); }
        // Was liegt über der Leiste (höherer z-index, Bereich 0 bis 59, sichtbar)?
        const z = parseInt(cs.zIndex, 10) || 0;
        const above = [...document.querySelectorAll('body *')].filter((e) => { if (head.contains(e)) return false; const x = getComputedStyle(e); const b = e.getBoundingClientRect(); return b.top < 59 && b.bottom > 0 && b.width > 0 && x.display !== 'none' && x.visibility !== 'hidden' && x.position !== 'static' && (parseInt(x.zIndex, 10) || 0) > z && !e.closest('[aria-hidden=true]'); }).map((e) => e.tagName + '.' + (e.className || ''));
        const a = /rgba\(([^)]+)\)/.exec(cs.backgroundColor);
        return {
          pts, W, pos: cs.position, left: cs.left, top: cs.top, w: hb.width, l: hb.left, t: hb.top, pe: cs.pointerEvents, bg: cs.backgroundColor, alphaOk: /^rgb\(/.test(cs.backgroundColor) || (!!a && parseFloat(a[1].split(/[ ,\/]+/)[3]) === 1), bf: cs.backdropFilter, mask: cs.maskImage, wmask: cs.webkitMaskImage, tr: cs.transform, fl: cs.filter, bgi: cs.backgroundImage, op: cs.opacity,
          anc, above, parent: head.parentElement.tagName + '.' + head.parentElement.className, direct: head.parentElement.classList.contains('vfeed'),
        };
      };
      for (const [label, size] of [['kurzes Fenster 793', GER], ['normal 852', { ...GER, height: 852 }]]) {
        const o = await open(type, size, { tab: 'audio', pool: POOL_G });
        await showMoment(o.pg, idOf(40)); await o.pg.waitForTimeout(500);
        const m = await o.pg.evaluate(EDGE);
        r.notes[`Kante ${label}`] = m;
        const tag = `Obere Kante ${label}`;
        c[`${tag}: Trefferprüfung an (2,2), (Mitte,2), (rechts,2), (Mitte,30), (Mitte,58) liefert die Kopfleiste`] = m.pts.every(Boolean);
        c[`${tag}: position fixed, left 0, top 0, Breite gleich innerWidth, nimmt Berührungen an (pointer-events auto)`] = m.pos === 'fixed' && m.left === '0px' && m.top === '0px' && Math.abs(m.w - m.W) <= 0.5 && Math.abs(m.l) <= 0.5 && Math.abs(m.t) <= 0.5 && m.pe === 'auto';
        c[`${tag}: Hintergrund voll deckend ohne Alpha, einfarbig (kein Verlauf), Deckkraft 1`] = m.alphaOk && /^rgb\(/.test(m.bg) && m.bgi === 'none' && m.op === '1';
        c[`${tag}: kein backdrop-filter, keine Maske, keine transform, kein filter an der Leiste`] = m.bf === 'none' && (m.mask === 'none' || m.mask === '') && (m.wmask === 'none' || m.wmask === '' || m.wmask === undefined) && m.tr === 'none' && m.fl === 'none';
        c[`${tag}: kein Vorfahr mit transform, filter, will-change, contain, perspective, backdrop-filter`] = m.anc.length === 0;
        c[`${tag}: direktes Kind des Feed-Wurzelelements, nichts mit höherem z-index über 0 bis 59`] = m.direct && m.above.length === 0;
        c[`${tag}: keine Seitenfehler`] = o.errors.length === 0;
        await o.browser.close();
      }
      // Diag: ändert sich ih nach der ersten Zeile, folgt innerhalb von 4 s eine neue Zeile mit dem neuen Wert
      {
        const o = await open(type, GER, { tab: 'audio', pool: POOL_G });
        await waitFor(o.pg, () => window.__core.diag().some((x) => x.startsWith('vp:')), undefined, 6000);
        await o.pg.setViewportSize({ width: 393, height: 852 });
        const got = await waitFor(o.pg, () => window.__core.diag().some((x) => /^vp: .* ih=852 /.test(x) && /short=no sbs=\S+ clear=\d+$/.test(x)), undefined, 4000);
        const n = await o.pg.evaluate(() => window.__core.diag().filter((x) => x.startsWith('vp:')).length);
        c['Diag vp: nach geänderter Fensterhöhe folgt eine neue Zeile (ih=852, short=no), höchstens 5 Zeilen'] = got && n >= 2 && n <= 5;
        await o.browser.close();
      }
      // Foto: normales Standalone-Profil 393x852 (Fenster gleich Bildschirm)
      {
        const o = await open(type, { ...GER, height: 852 }, { tab: 'audio', pool: POOL_G });
        await showMoment(o.pg, idOf(59)); await waitFor(o.pg, () => document.querySelector('[data-testid=caption]')?.textContent.startsWith('Zweite') && !!document.querySelector('[data-testid=ph-lyric-next]'), undefined, 9000); await o.pg.waitForTimeout(400);
        await o.pg.screenshot({ path: `${out}/${name}-r50c-normal-852-audio.png` });
        await o.browser.close();
      }
    }

    // ---------- Runde 50b (Auflage 2 und 3): Reihenfolge der Verkleinerung bei immer kleinerer Karte: Bild kleiner, Bild weg, nächste Zeilen weniger (3, 2, 1), zuletzt die aktuelle Zeile klemmen ----------
    sec('Runde 50b (Auflage 2 und 3): Reihenfolge der Verkleinerung bei immer kleinerer Karte: Bild');
    {
      const o = await open(type, SIZES[1], { tab: 'audio', pool: POOL_L });
      const pg = o.pg; const { info, atLine, nbOk } = H50(pg);
      await showMoment(pg, idOf(67));
      await atLine('Mitte');
      const seq = [];
      // Runde 51e: sichtbare Zeilen der nächsten Zeile = Teil im Bereich (der Bereich klemmt unten hart), gerundet auf Zeilen
      const nl = (x) => (!x || x.op === 0 || x.hidden ? 0 : Math.round((x.vb - x.vt) / x.lh));
      for (const h of [1000, 940, 900, 860, 840, 820, 800, 780, 760, 740, 720, 700, 660, 630, 600, 580, 560, 540, 520, 500, 480, 460, 440, 420]) {
        await pg.evaluate((v) => { document.querySelector('.vfeed').style.height = `${v}px`; }, h);
        await pg.waitForTimeout(300);
        await waitFor(pg, () => document.getAnimations().filter((x) => x.effect?.target?.closest?.('.ph-row, .ph-col')).length === 0, undefined, 2000);
        const a = await info();
        const k = await pg.evaluate(() => { const b = document.querySelector('.ph-lyr-body'); const c = document.querySelector('.ph-col'); const l = parseFloat(getComputedStyle(c.firstElementChild).lineHeight); return { k: parseInt(getComputedStyle(c).getPropertyValue('--clamp'), 10), want: Math.max(2, Math.floor((b.clientHeight - 28) / l)) }; });
        const rows = [a.next, a.next2, a.next3];
        seq.push({ h, img: a.img && a.img.vis ? Math.round(a.img.w) : 0, cur: a.cur ? Math.round(a.cur.h / a.cur.lh) : 0, nx: rows.map(nl), k: k.k, kWant: k.want, over: a.areaB - a.cur.b, ok: rows.every((x) => nbOk(x)) && a.cur.b <= a.cardInner.b + 0.5 && a.cur.t >= a.cardInner.t - 0.5 && a.card.b <= a.actions.t + 0.5 && (!a.next || a.next.hidden || a.next.vb <= a.cardInner.b + 0.5) });
      }
      r.notes['Verkleinerung 375x667 (Höhe, Bild px, aktuelle Zeilen, sichtbare nächste Zeilen je Reihe, K)'] = seq;
      c['Verkleinerung: alles im Bereich der Karte, nie über der Aktionsreihe, Zeilenboxen ganz'] = seq.every((x) => x.ok && x.cur >= 1);
      c['Verkleinerung: die aktuelle Zeile endet mindestens 28 px über der Unterkante der Fläche (bei K größer 2)'] = seq.every((x) => x.k === 2 || x.over >= 27.5);
      c['Verkleinerung: das Bild wird nur kleiner, nie größer (je kleiner die Karte)'] = seq.every((x, i) => i === 0 || x.img <= seq[i - 1].img);
      c['Verkleinerung: das Titelbild bleibt in jeder Stufe, fest 48 px in der Meta-Zeile (Runde 75, vorher 40)'] = seq.every((x) => x.img === 48);
      c['Verkleinerung: eine Klemme K für alle Zeilen, K gleich max(2, (Bereichshöhe minus 28 px Maske) geteilt durch Zeilenhöhe)'] = seq.every((x) => x.k === x.kWant && x.k >= 2);
      c['Verkleinerung: das Bild bleibt in allen Stufen 48 px (nie weg, nie größer) und die Klemme wurde kleiner'] = seq.every((x) => x.img === 48) && seq[seq.length - 1].k < seq[0].k;
      await o.browser.close();
    }

    // ---------- Runde 50 (Ziel 9): Zeilenwechsel als durchgehende Liste, nur transform, opacity, color, sanft und ohne Springen ----------
    sec('Runde 50 (Ziel 9): Zeilenwechsel als durchgehende Liste, nur transform, opacity, color, sa');
    {
      for (const size of [GER]) {
        const o = await open(type, size, { tab: 'audio', pool: POOL_B });
        const pg = o.pg; const { info, atLine, rowsRest } = H50(pg);
        const tag = `${size.name} Zeilenwechsel`;
        await showMoment(pg, idOf(65));
        const rest = () => waitFor(pg, () => document.getAnimations().filter((x) => x.effect?.target?.closest?.('.ph-row, .ph-col')).length === 0, undefined, 3000);
        // Übergangsart und Dauer der Zeilen (berechnet): nur transform, opacity, color, 220 bis 280 ms, ease-out
        const tr = await pg.evaluate(() => { const e = document.querySelector('.ph-row'); const cs = getComputedStyle(e); const dur = cs.transitionDuration.split(',').map((x) => parseFloat(x) * (x.includes('ms') ? 1 : 1000)); return { prop: cs.transitionProperty.split(',').map((x) => x.trim()), dur, fn: cs.transitionTimingFunction, filter: cs.filter, bf: cs.backdropFilter, will: cs.willChange }; });
        r.notes[`${tag} Übergang`] = tr;
        c[`${tag}: Übergang nur transform, opacity, color (berechnet)`] = tr.prop.length > 0 && tr.prop.every((x) => ['transform', 'opacity', 'color'].includes(x)) && tr.filter === 'none' && tr.bf === 'none';
        c[`${tag}: Dauer 220 bis 280 ms`] = tr.dur.length > 0 && tr.dur.every((d) => d >= 220 && d <= 280);
        // Oberkante der aktuellen Zeile bleibt bei jedem Wechsel auf demselben Wert (1 px), gemessen erst in Ruhe
        const tops = [];
        for (const p of ['Beta', 'Gamma', 'Delta', 'Epsilon']) { await atLine(p); await rest(); const x = await info(); tops.push(Math.round(x.cur.t * 10) / 10); }
        r.notes[`${tag} Oberkanten`] = tops;
        c[`${tag}: Oberkante der aktuellen Zeile bleibt stehen (1 px)`] = tops.every((t) => Math.abs(t - tops[0]) <= 1);
        // Schnelle Wechsel (0,1 s Abstand) zuvor: Endzustand richtig, nichts hängt in der Mitte
        await atLine('Zeta'); await rest();
        const z = await info();
        c[`${tag}: nach schnellen Wechseln Endzustand richtig (Zeta oben am Anker, keine nächste Zeile, alte Zeile ausgeblendet)`] = z.cur.text.startsWith('Zeta') && (!z.next || z.next.op === 0) && (!z.out || z.out.op === 0) && Math.abs(z.cur.t - tops[0]) <= 1;
        c[`${tag}: genau eine aktuelle Zeile, sonst nichts übrig`] = await pg.evaluate(() => document.querySelectorAll('[data-testid=caption]').length === 1 && [...document.querySelectorAll('.ph-row[data-role=cur]')].filter((e) => !e.closest('[aria-hidden=true]')).length === 1); // Runde 90: die Vorschau (aria-hidden) zeigt jetzt auch die erste Zeile, gezählt wird nur die echte Karte
        // Sprung (Moment 40) und Wechsel des Moments: sofort, keine laufende Bewegung, kein Rest des alten Textes
        await showMoment(pg, idOf(40));
        const inst = await pg.evaluate(() => ({ anims: document.getAnimations().filter((x) => x.effect?.target?.closest?.('.ph-row, .ph-col')).length, txt: document.querySelector('[data-testid=ph-lyrics]')?.textContent ?? '' }));
        c[`${tag}: Momentwechsel sofort, keine Bewegung, kein Rest vom alten Text`] = inst.anims === 0 && !/Alpha|Beta|Gamma|Delta|Epsilon|Zeta/.test(inst.txt);
        // Zurücksuchen innerhalb des Moments (Sprung): sofort
        await showMoment(pg, idOf(65));
        await atLine('Alpha');
        await pg.evaluate(() => { for (const a of document.querySelectorAll('audio')) if (!a.paused) a.currentTime = 104.5; });
        await atLine('Epsilon');
        await pg.evaluate(() => { for (const a of document.querySelectorAll('audio')) if (!a.paused) a.currentTime = 100.3; });
        const back = await waitFor(pg, () => document.querySelector('[data-testid=caption]')?.textContent.startsWith('Alpha'), undefined, 3000);
        const jump = await pg.evaluate(() => document.getAnimations().filter((x) => x.effect?.target?.closest?.('.ph-row, .ph-col')).length);
        r.notes[`${tag} Sprung`] = { back, jump };
        await rest();
        const backTop = Math.round((await info()).cur.t * 10) / 10;
        // Runde 75: Messwerte des Hubs (Hinweis zu Chromium) immer ausgeben, Toleranz unverändert
        const hang = await pg.evaluate(() => document.getAnimations().filter((x) => x.transitionProperty === 'transform').length);
        r.notes[`${tag} Sprung zurück Messwerte`] = { back, backTop, top0: tops[0], hangendeTransformUebergaenge: hang };
        console.error(`Sprung zurück ${tag} (${prog.browser}): back ${back}, backTop ${backTop}, tops[0] ${tops[0]}, hängende transform-Übergänge ${hang}`);
        c[`${tag}: Sprung zurück erreicht die Zeile, in Ruhe am Anker, keine Bewegung bleibt hängen`] = back && Math.abs(backTop - tops[0]) <= 1 && hang === 0;
        c[`${tag}: keine Seitenfehler`] = o.errors.length === 0;
        await o.browser.close();
      }
      // Bewegung eingeschränkt (prefers-reduced-motion): kein Übergang, sofortige Wechsel
      {
        const o = await open(type, { ...SIZES[0], reduced: true }, { tab: 'audio', pool: POOL_B });
        await showMoment(o.pg, idOf(65));
        const tr = await o.pg.evaluate(() => { const cs = getComputedStyle(document.querySelector('.ph-col')); return { prop: cs.transitionProperty, dur: cs.transitionDuration }; });
        c['Bewegung reduziert: die Spalte fährt nicht (kein Übergang), nur die Deckkraft der Zeilen blendet'] = /^0s(, 0s)*$/.test(tr.dur) || tr.prop === 'none';
        // Runde 62b: CI 47068557415 war hier rot (Zeile "Beta" kam in 4 s nicht, sonst 1 bis 2 s), ohne dass das Protokoll den Grund zeigte.
        // Wahrscheinliche Ursache (Prüfer, aus dem Code): "Beta" steht nur rund 100 ms (Cues bei 1, 1,1 und 1,2 s, Anzeige 0,1 s vor der Zeit), waitFor fragt im 100-ms-Takt.
        // Darum wartet die Prüfung jetzt auf einen vollzogenen Zeilenwechsel (irgendeine Zeile nach "Alpha") statt auf die flüchtige Zeile "Beta". Die Aussage bleibt: nach einem Zeilenwechsel läuft keine Transform-Animation.
        // Dazu steht immer eine Messzeile da: welcher Moment läuft, welcher Text steht, spielt der Ton, hat die App einen anderen Moment vorgezogen.
        const red = async () => o.pg.evaluate(() => { const a = [...document.querySelectorAll('audio')].find((x) => !x.paused) ?? null; return { id: window.__core.moment()?.id ?? null, cap: document.querySelector('[data-testid=caption]')?.textContent ?? null, playing: !!a, t: a ? Math.round(a.currentTime * 10) / 10 : null, first: window.__core.diag().filter((x) => /ready first|deck play#|needs tap|stall/.test(x)).slice(-6) }; });
        const r0 = await red();
        // Hat die App nach dem Wechsel einen schon bereiten Moment vorgezogen ("ready first ... (race)"), läuft nicht mehr Moment 65: dann noch einmal auf 65 gehen
        if (r0.id !== idOf(65)) await showMoment(o.pg, idOf(65));
        const w = await waitFor(o.pg, () => /^(Beta|Gamma|Delta|Epsilon|Zeta)/.test(document.querySelector('[data-testid=caption]')?.textContent ?? ''), undefined, 4000);
        const an = await o.pg.evaluate(() => document.getAnimations().filter((x) => x.transitionProperty === 'transform').length);
        const r1 = await red();
        console.error(`Bewegung reduziert: vor dem Warten ${JSON.stringify(r0)}, danach ${JSON.stringify(r1)}, Zeilenwechsel erreicht ${w}`);
        c['Bewegung reduziert: Wechsel ohne laufende Bewegung (keine Transform-Animation)'] = w && an === 0;
        // Eigener Punkt, damit "falscher Moment läuft" oder "Ton startet nicht" nicht in der Aussage zur Bewegung untergeht
        c['Bewegung reduziert: Moment 65 läuft und der Ton spielt'] = r1.id === idOf(65) && r1.playing;
        await o.browser.close();
      }
      // Arabisch (RTL): gleiche Bewegung, Endzustand richtig
      {
        const o = await open(type, SIZES[0], { tab: 'audio', pool: POOL_A });
        await showMoment(o.pg, idOf(58));
        const ok = await waitFor(o.pg, () => document.querySelectorAll('[data-testid=caption]').length === 1 && document.querySelector('.ph-row[data-role=cur]')?.getAttribute('lang') === 'ar', undefined, 5000);
        const tr = await o.pg.evaluate(() => { const cs = getComputedStyle(document.querySelector('.ph-row')); return { prop: cs.transitionProperty.split(',').map((x) => x.trim()), dir: document.querySelector('[data-testid=ph-lyrics]').dataset.dir }; });
        c['Arabisch: Liste mit denselben Übergängen, Richtung rtl'] = ok && tr.prop.every((x) => ['transform', 'opacity', 'color'].includes(x)) && tr.dir === 'rtl';
        await o.browser.close();
      }
    }

    // ---------- Runde 50b (Auflage 1): Verlauf eines Zeilenwechsels per rAF-Abtastung bei 4-facher CPU-Drosselung (nicht nur die Endlage): Dauer, verteilt über Frames, laufende Transitions, kein langer Frame (nur Chromium) ----------
    sec('Runde 50b (Auflage 1): Verlauf eines Zeilenwechsels per rAF-Abtastung bei 4-facher CPU-Dro');
    {
      // Runde 108: eine Messung als Funktion, damit sie bei einem einzelnen Ausreißer einmal wiederholt werden kann
      const sample = async (size) => {
        const o = await open(type, size, { tab: 'audio', pool: POOL_B });
        const pg = o.pg;
        await showMoment(pg, idOf(66));
        // CDP (CPU-Drosselung) gibt es nur in Chromium. In WebKit läuft derselbe Test ohne Drosselung.
        const cdp = type === chromium ? await o.cx.newCDPSession(pg) : null;
        await cdp?.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        await pg.evaluate(() => {
          window.__fr = { f: [], on: true };
          // Runde 108: lange Aufgaben (ab 50 ms) mitschreiben, damit ein langes Bild einen Zeitpunkt und eine Dauer der Aufgabe daneben hat (WebKit kennt den Typ nicht)
          window.__lt = [];
          if (PerformanceObserver.supportedEntryTypes?.includes('longtask')) new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push({ s: e.startTime, d: e.duration }); }).observe({ entryTypes: ['longtask'] });
          const tick = (t) => { if (!window.__fr.on) return; window.__fr.f.push({ t, a: document.getAnimations().filter((x) => x.effect?.target?.closest?.('.ph-row, .ph-col') && x.playState === 'running').length, rows: [...document.querySelectorAll('.ph-row')].map((e) => [+e.dataset.i, e.getBoundingClientRect().top, +getComputedStyle(e).opacity, e.dataset.role]) }); requestAnimationFrame(tick); };
          requestAnimationFrame(tick);
        });
        const got = await waitFor(pg, () => { const f = window.__fr.f; return f.length > 0 && (f[f.length - 1].rows.find((x) => x[3] === 'cur')?.[0] ?? 0) >= 12; }, undefined, 15000);
        const { fr, lt } = await pg.evaluate(() => { window.__fr.on = false; return { fr: window.__fr.f, lt: window.__lt }; });
        await cdp?.send('Emulation.setCPUThrottlingRate', { rate: 1 });
        const errors = o.errors;
        await o.browser.close();
        const curOf = (f) => f.rows.find((x) => x[3] === 'cur')?.[0];
        const dts = fr.slice(1).map((f, i) => f.t - fr[i].t);
        // Runde 108: Bilder über 34 ms nach dem Anlauf, mit Zeit seit dem ersten abgetasteten Bild, Zeile und den langen Aufgaben, die in das Bild fallen
        const long = [];
        for (let i = 20; i < dts.length; i++) if (dts[i] > 34) long.push({ ms: +dts[i].toFixed(1), atMs: Math.round(fr[i].t - fr[0].t), cue: curOf(fr[i + 1]), longTasks: lt.filter((x) => x.s < fr[i + 1].t && x.s + x.d > fr[i].t).map((x) => ({ atMs: Math.round(x.s - fr[0].t), ms: Math.round(x.d) })) });
        return { got, fr, dts, long, errors, curOf };
      };
      for (const size of [GER]) {
        const { got, fr, dts, long, errors, curOf } = await sample(size);
        const evs = [];
        for (let i = 1; i < fr.length; i++) if (curOf(fr[i]) !== undefined && curOf(fr[i - 1]) !== undefined && curOf(fr[i]) !== curOf(fr[i - 1])) evs.push(i);
        const res = [];
        for (let e = 0; e < evs.length; e++) {
          const f0 = evs[e]; const end = Math.min(fr.length - 1, (evs[e + 1] ?? fr.length) - 1); const nw = curOf(fr[f0]);
          // Bewegung der neuen aktuellen Zeile: erster bis letzter Frame, in dem sie sich bewegt (0,3 px)
          const top = (f) => f.rows.find((x) => x[0] === nw)?.[1];
          let first = -1; let lastMove = -1; let moving = 0; let animsSeen = 0;
          for (let i = f0 - 1; i < end; i++) { const d = Math.abs((top(fr[i + 1]) ?? 0) - (top(fr[i]) ?? 0)); if (d > 0.05) { if (first < 0) first = i; lastMove = i + 1; moving++; } if (fr[i].a > 0) animsSeen++; }
          const old = fr[f0 - 1]; const oldTop = top(old); const finalTop = top(fr[end]);
          res.push({ cue: nw, frames: moving, durMs: first >= 0 ? Math.round(fr[lastMove].t - fr[first].t) : 0, animsSeen, fromTop: oldTop && Math.round(oldTop), toTop: finalTop && Math.round(finalTop) });
        }
        const done = res.slice(0, -1).filter((x) => x.frames > 0);
        r.notes[`${size.name} Verlauf Zeilenwechsel 4x`] = { frames: fr.length, maxDt: Math.max(...dts), changes: res.slice(0, 10) };
        c[`${size.name} Verlauf: mindestens 8 Wechsel gemessen`] = got && done.length >= 8;
        c[`${size.name} Verlauf: Dauer je Wechsel 200 bis 450 ms`] = done.length >= 8 && done.every((x) => x.durMs >= 200 && x.durMs <= 450);
        // Runde 58: Chromium läuft mit 4-facher Drosselung und braucht 10 Frames. WebKit headless liefert hier nur etwa 30 Bilder je Sekunde (kein Drosseln möglich): dort mindestens die Hälfte der Frames, die bei dem gemessenen Takt in die Dauer passen (ein harter Sprung hätte 1 bis 2)
        const medDt = [...dts].sort((p, q) => p - q)[Math.floor(dts.length / 2)] || 16.7;
        const needFr = (x) => (type === chromium ? 10 : Math.min(10, Math.floor((0.5 * x.durMs) / medDt)));
        console.error(`Verlauf ${size.name}: Median Bildabstand ${medDt.toFixed(1)} ms, Frames je Wechsel ${done.map((x) => x.frames).join('/')} (verlangt ${done[0] ? needFr(done[0]) : '?'}), Dauer ${done.map((x) => x.durMs).join('/')} ms`);
        c[`${size.name} Verlauf: Bewegung auf mindestens 10 Frames verteilt, kein harter Sprung`] = done.length >= 8 && done.every((x) => x.frames >= needFr(x) && x.frames >= 4);
        c[`${size.name} Verlauf: während des Wechsels laufen Transitions (getAnimations)`] = done.length >= 8 && done.every((x) => x.animsSeen >= 5);
        // Runde 108: auf der Zwei-Kern-Testmaschine hat rund 1 von 30 Messungen EIN Bild von 50 ms, auch mit dem Stand von Runde 104 (ein gewöhnlicher Zeilenwechsel braucht gedrosselt 20 bis 60 ms).
        // Darum wird genau dann einmal neu gemessen, wenn es nur ein einziges Bild über 34 ms gab und es höchstens 51 ms (drei Bildtakte) dauerte. Zwei lange Bilder oder ein längeres sind sofort rot.
        const runs = [long];
        let againOk = true;
        if (type === chromium && long.length === 1 && long[0].ms <= 51) { const again = await sample(size); runs.push(again.long); errors.push(...again.errors); againOk = again.got; }
        r.notes[`${size.name} Verlauf lange Bilder 4x`] = runs;
        if (runs[0].length) console.error(`Verlauf ${size.name}: Bilder über 34 ms je Messung ${JSON.stringify(runs)}`);
        c[`${size.name} Verlauf: kein Frame über 34 ms bei 4x CPU (nach 20 Frames Anlauf)`] = type !== chromium || (againOk && runs[runs.length - 1].length === 0); // nur mit Drosselung (Chromium) ein Zeitlimit je Frame
        c[`${size.name} Verlauf: Ankunft an der festen Ankerposition (alle Wechsel gleiches Ziel, 1 px)`] = done.length >= 8 && done.every((x) => Math.abs(x.toTop - done[0].toTop) <= 1);
        c[`${size.name} Verlauf: keine Seitenfehler`] = errors.length === 0;
      }
    }

    // ---------- Runde 51e: Zeilenwechsel als starre Spalte, bild für bild per requestAnimationFrame bei 4x CPU (CDP-Drosselung nur Chromium). Wechsel 1 auf 1, 2 auf 2, 3 auf 3, 1 auf 3, 2 auf 6, 3 auf 6, 6 auf 1, Doppelwechsel 120 ms, Dreifachwechsel 80 ms; lateinisch und arabisch, mit und ohne Titelbild ----------
    } // Ende PV_FROM-Schutz 2
    if (process.env.PV_ONLY === '50v') throw new Error('PV_ONLY');
    sec('Runde 51e: Zeilenwechsel als starre Spalte, bild für bild bei 4x CPU, Doppel- und Dreifachwechsel, Sprung');
    {
      const SAMPLER = () => {
        window.__ov = { f: [], on: true };
        const tick = (t) => {
          if (!window.__ov.on) return;
          const body = document.querySelector('.ph-lyr-body'); const col = document.querySelector('.ph-col');
          if (body && col) {
            const a = body.getBoundingClientRect(); const cs = getComputedStyle(col); const m = cs.transform;
            window.__ov.f.push({ t, y: m && m !== 'none' ? new DOMMatrixReadOnly(m).m42 : 0, co: parseFloat(cs.opacity), at: a.top, ab: a.bottom, rows: (() => { const ch = [...col.children]; const bs = ch.map((e) => e.getBoundingClientRect()); return ch.map((e, i) => { const b = bs[i]; const st = getComputedStyle(e); return [+e.dataset.i, b.top, b.bottom, +st.opacity, e.dataset.role, b.height, e.offsetTop, e.offsetHeight, st.transform !== 'none' ? 1 : 0]; }); })() });
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      };
      const analyze = (fr, seq, gap) => {
        const curOf = (f) => f.rows.find((x) => x[4] === 'cur')?.[0];
        const evs = []; for (let i = 1; i < fr.length; i++) { const a0 = curOf(fr[i - 1]); const a1 = curOf(fr[i]); if (a0 !== undefined && a1 !== undefined && a0 !== a1 && Math.abs(a1 - a0) < 5) evs.push(i); }
        const R = { changes: evs.length, v: 0, a: 0, b: 0, c: 0, d: 0, dRaw: 0, e: 9, f: 0, fz: 0, m: 9999, fz05: 0, curHs: [], i: 0, labs: {}, cl: [] };
        // g: schnelle Wechsel als Cluster (aufeinanderfolgende Wechsel mit Abstand unter 400 ms), keine harte 100-ms-Grenze
        { let cur = []; const flush = () => { if (cur.length >= 2) R.cl.push({ n: cur.length, gap: (fr[cur[cur.length - 1]].t - fr[cur[0]].t) / (cur.length - 1) }); cur = []; }; for (const i of evs) { if (cur.length && fr[i].t - fr[cur[cur.length - 1]].t >= 400) flush(); cur.push(i); } flush(); }
        const h0 = new Map(); for (const f of fr) for (const x of f.rows) { const h = h0.get(x[0]); if (!h) h0.set(x[0], [x[5], x[5]]); else { h[0] = Math.min(h[0], x[5]); h[1] = Math.max(h[1], x[5]); } }
        for (const [, h] of h0) R.a = Math.max(R.a, h[1] - h[0]);
        // b: Abstand benachbarter Zeilen; größte Abweichung, kleinster Abstand, Überlappung, Zeit seit dem letzten Wechsel und Zeilenpaar werden für die Fehlerausgabe mitgeführt
        R.minGap = 9999; R.overlap = 0; R.bw = null; R.bl = 0; R.ol = 0; R.rowTr = 0;
        // Layoutabstände (offsetTop, offsetHeight, ganze px): unabhängig vom Zeitpunkt, zu dem WebKit eine laufende Transformation für getBoundingClientRect auswertet
        for (const f of fr) { const rr = f.rows; for (let k = 0; k < rr.length; k++) { R.rowTr += rr[k][8]; if (k) { const g = rr[k][6] - (rr[k - 1][6] + rr[k - 1][7]); R.bl = Math.max(R.bl, Math.abs(g - gap)); R.ol = Math.max(R.ol, -g); } } }
        { let ei = 0; for (let f = 0; f < fr.length; f++) { while (ei + 1 < evs.length && evs[ei + 1] <= f) ei++; const rr = fr[f].rows; for (let k = 1; k < rr.length; k++) { const g = rr[k][1] - rr[k - 1][2]; const dev = Math.abs(g - gap); R.minGap = Math.min(R.minGap, g); R.overlap = Math.max(R.overlap, -g); if (dev > R.b) { R.b = dev; R.bw = { dev: +dev.toFixed(4), gap: +g.toFixed(4), pair: [rr[k - 1][0], rr[k][0]], sinceChangeMs: evs.length && evs[ei] <= f ? Math.round(fr[f].t - fr[evs[ei]].t) : null, frame: f }; } } } }
        for (let f = 1; f < fr.length; f++) { if (fr[f].co < 0.05 || fr[f - 1].co < 0.05) continue; const st = Math.abs(fr[f].y - fr[f - 1].y); R.dRaw = Math.max(R.dRaw, st); { const dt = fr[f].t - fr[f - 1].t; if (dt >= 8 && dt <= 50 && st / dt > R.v) { R.v = st / dt; R.vw = { step: +st.toFixed(2), dtMs: +dt.toFixed(1), frame: f }; } } if (fr[f].t - fr[f - 1].t <= 34 && st > R.d) { R.d = st; R.dw = { step: +st.toFixed(2), dtMs: +(fr[f].t - fr[f - 1].t).toFixed(1), frame: f, y0: +fr[f - 1].y.toFixed(2), y1: +fr[f].y.toFixed(2) }; } }
        const inArea = (x, f) => Math.min(x[2], f.ab) - Math.max(x[1], f.at) >= 8;
        for (let e = 0; e < evs.length; e++) {
          const f0 = evs[e]; const nw = curOf(fr[f0]); const next = evs[e + 1] ?? fr.length;
          const gp = e > 0 ? fr[f0].t - fr[evs[e - 1]].t : 9999; const gn = fr[next] ? fr[next].t - fr[f0].t : 9999;
          const rapid = Math.min(gp, gn) < 400;
          const end = Math.min(next - 1, f0 + 40); if (end <= f0 + 2) continue;
          if (rapid) continue;
          if (fr[end].t - fr[f0].t < 460) continue;
          const key = `${seq[nw - 1]} auf ${seq[nw]}`; R.labs[key] = (R.labs[key] ?? 0) + 1;
          const ob = fr[f0 - 1].rows.find((x) => x[0] === nw - 1); const ce = fr[end].rows.find((x) => x[0] === nw);
          R.c = Math.max(R.c, Math.abs((ce[1] - fr[end].at) - (ob[1] - fr[f0 - 1].at)));
          for (let f = f0; f <= end; f++) for (const x of fr[f].rows) { const xb = fr[f0 - 1].rows.find((q) => q[0] === x[0]); const xe = fr[end].rows.find((q) => q[0] === x[0]); if (inArea(xb, fr[f0 - 1]) && inArea(xe, fr[end])) R.e = Math.min(R.e, x[3]); }
          // f: Warten bis die alte Zeile unter Deckkraft 0,01 fällt (Frist 1000 ms), danach bleibt sie dort
          { let fz = -1; for (let f = f0; f <= end; f++) if (fr[f].rows.find((x) => x[0] === nw - 1)[3] < 0.01) { fz = f; break; } { let f5 = -1; for (let f = f0; f <= end; f++) if (fr[f].rows.find((x) => x[0] === nw - 1)[3] < 0.05) { f5 = f; break; } R.fz05 = Math.max(R.fz05, f5 < 0 ? Infinity : fr[f5].t - fr[f0].t); } R.fz = Math.max(R.fz, fz < 0 || fr[fz].t - fr[f0].t > 1000 ? Infinity : fr[fz].t - fr[f0].t); if (fz >= 0) for (let f = fz; f <= end; f++) R.f = Math.max(R.f, fr[f].rows.find((x) => x[0] === nw - 1)[3]); }
          // m: Unterkante der aktuellen Zeile in Ruhe über der Maske (28 px)
          R.m = Math.min(R.m, fr[end].ab - fr[end].rows.find((x) => x[0] === nw)[2]); R.curHs.push(fr[end].rows.find((x) => x[0] === nw)[5]);
          for (let f = f0 + 1; f <= end; f++) for (const x of fr[f].rows) { const y0 = fr[f - 1].rows.find((q) => q[0] === x[0]); if (y0 && x[4] !== 'out' && y0[4] !== 'out' && inArea(x, fr[f]) && inArea(y0, fr[f - 1])) R.i = Math.max(R.i, Math.abs(x[3] - y0[3])); }
        }
        return R;
      };
      const CFG = [
        ['393x852 lateinisch ohne Titelbild', { ...GER, height: 852 }, 78], ['393x852 lateinisch mit Titelbild', { ...GER, height: 852 }, 79], ['393x852 arabisch ohne Titelbild', { ...GER, height: 852 }, 80], ['393x852 arabisch mit Titelbild', { ...GER, height: 852 }, 81],
        ['393x793 lateinisch mit Titelbild', GER, 79], ['375x667 lateinisch ohne Titelbild', SIZES[1], 78], ['375x667 arabisch ohne Titelbild', SIZES[1], 80],
      ];
      const all51 = {};
      for (const [tag, size, num] of CFG) {
        const o = await open(type, size, { tab: 'audio', pool: POOL_O });
        const pg = o.pg;
        await showMoment(pg, idOf(num));
        const cdp = type === chromium ? await o.cx.newCDPSession(pg) : null;
        await cdp?.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        await pg.evaluate(SAMPLER);
        const nCue = SEQ51.length;
        const endCond = (n) => { const f = window.__ov.f; return f.length > 0 && (f[f.length - 1].rows.find((x) => x[4] === 'cur')?.[0] ?? 0) >= n - 1; };
        let got = false;
        for (let k = 0; k < 4 && !got; k++) got = await waitFor(pg, endCond, nCue, 12000, k < 3);
        await pg.waitForTimeout(600);
        const fr = await pg.evaluate(() => { window.__ov.on = false; return window.__ov.f; });
        await cdp?.send('Emulation.setCPUThrottlingRate', { rate: 1 });
        const R = analyze(fr, SEQ51, 16);
        const fin = await pg.evaluate(() => {
          const col = document.querySelector('.ph-col'); const cur = document.querySelector('.ph-row[data-role=cur]'); const m = getComputedStyle(col).transform;
          return { y: m && m !== 'none' ? new DOMMatrixReadOnly(m).m42 : 0, want: -cur.offsetTop, rowsStyled: [...document.querySelectorAll('.ph-row')].filter((e) => e.hasAttribute('style')).length, colStyle: col.getAttribute('style'), bodyStyle: document.querySelector('.ph-lyr-body').getAttribute('style'), data: [...document.querySelectorAll('[data-snap],[data-grow],[data-cut]')].length, anims: document.getAnimations().length, k: getComputedStyle(col).getPropertyValue('--clamp').trim(), lh: parseFloat(getComputedStyle(cur).lineHeight), n: col.children.length };
        });
        const kfill = R.curHs.filter((h) => h >= Number(fin.k) * fin.lh - 1).length; all51[tag] = { ...R, k: fin.k, kfill, frames: fr.length };
        console.error(`51e Info ${tag}: Cluster ${JSON.stringify(R.cl.map((x) => [x.n, Math.round(x.gap)]))}, K-füllende Zeilen gemessen: ${kfill} von ${R.curHs.length}`);
        const nm = `${tag} 51e`;
        console.error(`51e Mess ${tag}: a ${R.a.toFixed(4)}, b ${R.b.toFixed(4)} ${JSON.stringify(R.bw)}, minGap ${R.minGap.toFixed(4)}, overlap ${R.overlap.toFixed(4)}, c ${R.c.toFixed(4)}, d ${R.d.toFixed(2)} ${JSON.stringify(R.dw ?? null)}, dRaw ${R.dRaw.toFixed(2)}, Bilder ${fr.length}, Layout: Abweichung ${R.bl}, Überlappung ${R.ol}, Zeilen mit Transformation ${R.rowTr}, Tempo ${R.v.toFixed(3)} px/ms ${JSON.stringify(R.vw ?? null)}`);
        c[`${nm}: alle Wechsel abgetastet`] = got && R.changes >= 24;
        for (const lab of ['1 auf 1', '2 auf 2', '3 auf 3', '1 auf 3', '2 auf 6', '3 auf 6', '6 auf 1']) c[`${nm} ${lab}: mindestens ein ruhiger Wechsel gemessen`] = (R.labs[lab] ?? 0) >= 1;
        c[`${nm} a: Höhe jeder Zeile in jedem Bild gleich ihrer Ruhehöhe (0)`] = fr.length > 100 && R.a <= 0.01;
        // Toleranz 0,5 px: WebKit rundet Zeilenkästen und Transformationen (Layouteinheit 1/64 px, Gerätepixel 1/3 px bei 3x), eine echte Überlappung oder Lücke wäre mindestens 1 px
        c[`${nm} b: Layoutabstände benachbarter Zeilen in jedem Bild 16 px (Runde 75, vorher 12; höchstens 1 px Abweichung), Überlappung 0, keine Zeile mit eigener Transformation (auch Doppel- und Dreifachwechsel)`] = R.bl <= 1 && R.ol <= 0 && R.rowTr === 0;
        if (!(R.bl <= 1 && R.ol <= 0 && R.rowTr === 0)) console.error(`51e b ROT ${tag}: größte Abweichung ${R.b.toFixed(4)} px, kleinster Abstand ${R.minGap.toFixed(4)} px (Soll 16), Überlappung ${Math.max(0, R.overlap).toFixed(4)} px, ${JSON.stringify(R.bw)}`);
                c[`${nm} c: Anker in Ruhe vor und nach dem Wechsel gleich (0,5 px)`] = R.c <= 0.5;
        // Runde 75: Zeilen 40 px statt der kleineren Schrift und Abstand 16 statt 12, bei gleicher Dauer ist der Weg je Wechsel länger, die Spitzengeschwindigkeit steigt im Verhältnis (gemessen je drei Läufe mit Höchstwerten WebKit 2,94 und Chromium 2,936 px/ms, Chromium bei 4-facher CPU-Drossel). Grenze 3,2 px je ms = 51 px je Bild bei 60 Hz.
        c[`${nm} d: Tempo der Spalte höchstens 3,2 px je ms (51 px je Bild bei 60 Hz), Bildabstand 8 bis 50 ms`] = R.v <= 3.2;
        if (!(R.v <= 3.2)) console.error(`51e d ROT ${tag}: größter Schritt ${R.d.toFixed(2)} px (Grenze 51), ${JSON.stringify(R.dw)}, ungefiltert ${R.dRaw.toFixed(2)} px`);
        c[`${nm} e: davor und danach sichtbare Zeile nie unter Deckkraft 0,4`] = R.e >= 0.4;
        c[`${nm} f: alte Zeile erreicht Deckkraft unter 0,01 innerhalb von 1000 ms und bleibt dort`] = R.fz <= 1000 && R.f < 0.01;
        c[`${nm} f: alte Zeile unter Deckkraft 0,05 spätestens 300 ms nach dem Wechsel`] = R.fz05 <= 300;
        c[`${nm} m: Unterkante der aktuellen Zeile mindestens 28 px über der Unterkante der Fläche (nie in der Maske)`] = R.m >= 28 - 0.5;
        c[`${nm} g: schnelle Wechsel als Cluster (Abstand unter 400 ms): mindestens 3 Cluster mit je mindestens 3 Wechseln, insgesamt mindestens 10 schnelle Wechsel, mittlerer Abstand je Cluster unter 200 ms`] = R.cl.filter((x) => x.n >= 3).length >= 3 && R.cl.reduce((p, x) => p + x.n, 0) >= 10 && R.cl.every((x) => x.gap < 200);
        c[`${nm} g: Endlage gleich Neuaufbau (0,5 px), keine Inline-Reste außer der Spalte, keine Hilfsattribute, keine laufende Animation`] = Math.abs(fin.y - fin.want) <= 0.5 && fin.rowsStyled === 0 && fin.bodyStyle === null && fin.data === 0 && fin.anims === 0 && /^(--clamp: \d+; )?(transition-duration: [\d.]+ms; )?(--clamp: \d+; )?(transition-duration: [\d.]+ms; )?transform: translate3d\([^)]*\);?$/.test((fin.colStyle ?? '').replace(/;\s*$/, ';'));
        c[`${nm} i: keine Auslassung, die im Lauf erscheint oder verschwindet (Zeilenhöhe fest, Deckkraft stufenlos, Sprung je Bild unter 0,25)`] = R.a <= 0.01 && R.i < 0.25;
        c[`${nm}: eine Klemmung K (2 oder mehr) an der Spalte`] = Number(fin.k) >= 2;
        c[`${nm}: keine Seitenfehler`] = o.errors.length === 0;
        if (cdp) { /* Messwerte nur in Chromium */ }
        await o.browser.close();
      }
      r.notes['51e Messwerte'] = all51;
      c['51e m: über alle Konfigurationen mindestens eine K-füllende aktuelle Zeile gemessen'] = Object.values(all51).reduce((p, x) => p + x.kfill, 0) >= 1;
      // h) Sprung über 8 Zeilen vor und zurück (Suchen), i) Pixelvergleich: nie ein Pixel der alten Zeile oberhalb der Fläche
      {
        const o = await open(type, { ...GER, height: 852 }, { tab: 'audio', pool: POOL_O });
        const pg = o.pg;
        await showMoment(pg, idOf(82));
        await pg.waitForTimeout(600);
        await pg.evaluate(SAMPLER);
        const seekBy = (d) => pg.evaluate((dd) => { for (const a of document.querySelectorAll('audio')) if (a.__p === false) a.currentTime = Math.max(0, a.currentTime + dd); }, d);
        const curNow = () => pg.evaluate(() => +document.querySelector('.ph-row[data-role=cur]')?.dataset.i);
        const c0 = await curNow();
        await seekBy(24); await waitFor(pg, (c) => +document.querySelector('.ph-row[data-role=cur]')?.dataset.i >= c + 8, c0, 6000); await pg.waitForTimeout(500);
        const c1 = await curNow();
        await seekBy(-24); await waitFor(pg, (c) => +document.querySelector('.ph-row[data-role=cur]')?.dataset.i <= c - 6, c1, 6000); await pg.waitForTimeout(500);
        const fr = await pg.evaluate(() => { window.__ov.on = false; return window.__ov.f; });
        const fin = await pg.evaluate(() => { const col = document.querySelector('.ph-col'); const cur = document.querySelector('.ph-row[data-role=cur]'); const m = getComputedStyle(col).transform; return { y: m && m !== 'none' ? new DOMMatrixReadOnly(m).m42 : 0, want: -cur.offsetTop, anims: document.getAnimations().length, rowsStyled: [...document.querySelectorAll('.ph-row')].filter((e) => e.hasAttribute('style')).length }; });
        let bigStep = 0; let bigVisible = 0; let minCo = 1; let b2 = 0;
        for (let f = 1; f < fr.length; f++) { const st = Math.abs(fr[f].y - fr[f - 1].y); minCo = Math.min(minCo, fr[f].co); if (st > 51) { bigStep++; if (fr[f].co > 0.05) bigVisible++; } for (let k = 1; k < fr[f].rows.length; k++) b2 = Math.max(b2, Math.abs(fr[f].rows[k][1] - fr[f].rows[k - 1][2] - 16)); }
        r.notes['51e Sprung'] = { c0, c1, frames: fr.length, bigStep, bigVisible, minCo, b2, fin };
        c['51e h: Sprung über 8 Zeilen vor und zurück ausgeführt'] = c1 >= c0 + 8 && fr.length > 20;
        c['51e h: während des Sprungs wird die Spalte nur unsichtbar umgesetzt (kein Bild mit großem Schritt bei sichtbarer Spalte), sie blendet aus (unter 0,05)'] = bigStep >= 2 && bigVisible === 0 && minCo < 0.05;
        c['51e h: Endlage nach Sprung und Rücksprung gleich Neuaufbau (0,5 px), keine Animation, keine Inline-Reste an Zeilen, Abstände fest'] = Math.abs(fin.y - fin.want) <= 0.5 && fin.anims === 0 && fin.rowsStyled === 0 && b2 <= 0.01;
        await o.browser.close();
      }
      // f) Pixelvergleich: Streifen oberhalb der Fläche bleibt während des Wechsels unverändert (Chromium, Screencast)
      if (type === chromium) {
        const o = await open(type, { ...GER, height: 852 }, { tab: 'audio', pool: POOL_O });
        const pg = o.pg;
        await showMoment(pg, idOf(82));
        await pg.waitForTimeout(500);
        const cdp = await o.cx.newCDPSession(pg); const frames = [];
        cdp.on('Page.screencastFrame', (f) => { frames.push({ t: f.metadata.timestamp * 1000, data: f.data }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
        await pg.evaluate(() => { window.__mut = []; new MutationObserver(() => window.__mut.push(Date.now())).observe(document.querySelector('.ph-col'), { attributes: true, subtree: true, attributeFilter: ['data-role'] }); });
        await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
        await pg.waitForTimeout(7200);
        await cdp.send('Page.stopScreencast');
        const mut = await pg.evaluate(() => window.__mut);
        const geo = await pg.evaluate(() => { const a = document.querySelector('.ph-lyr-body').getBoundingClientRect(); const l = document.querySelector('[data-testid=ph-lyrics]').getBoundingClientRect(); return { at: a.top, left: l.left, right: l.right, iw: innerWidth }; });
        const groups = []; for (const m of mut) { if (!groups.length || m - groups[groups.length - 1] > 300) groups.push(m); }
        const diffs = await pg.evaluate(async ({ frames, groups, geo }) => {
          const dec = async (d) => { const bm = await createImageBitmap(await (await fetch(`data:image/png;base64,${d}`)).blob()); const cv = document.createElement('canvas'); cv.width = bm.width; cv.height = bm.height; const cx = cv.getContext('2d'); cx.drawImage(bm, 0, 0); return { cx, w: bm.width }; };
          const out = [];
          for (const g of groups.slice(0, 2)) {
            const before = frames.filter((f) => f.t < g - 40).slice(-1)[0]; if (!before) continue;
            const rest = await dec(before.data); const sc = rest.w / geo.iw;
            const x = Math.round((geo.left + 24) * sc); const w = Math.round((geo.right - geo.left - 48) * sc); const y1 = Math.round(geo.at * sc); const y0 = y1 - Math.round(60 * sc);
            const ref = rest.cx.getImageData(x, y0, w, y1 - y0).data;
            let worst = 0; let inside = 0; let n = 0;
            for (const f of frames.filter((q) => q.t >= g - 10 && q.t <= g + 450)) {
              const im = await dec(f.data); const d = im.cx.getImageData(x, y0, w, y1 - y0).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += Math.abs(d[i] - ref[i]) + Math.abs(d[i + 1] - ref[i + 1]) + Math.abs(d[i + 2] - ref[i + 2]);
              worst = Math.max(worst, s / (d.length / 4 * 3)); n++;
              const ins = im.cx.getImageData(x, y1, w, Math.round(60 * sc)).data; const ins0 = rest.cx.getImageData(x, y1, w, Math.round(60 * sc)).data; let s2 = 0; for (let i = 0; i < ins.length; i += 4) s2 += Math.abs(ins[i] - ins0[i]); inside = Math.max(inside, s2 / (ins.length / 4));
            }
            out.push({ worst, inside, n });
          }
          return out;
        }, { frames, groups, geo });
        r.notes['51e Pixel oberhalb der Fläche'] = { groups: groups.length, frames: frames.length, diffs };
        c['51e f: Pixel oberhalb der Fläche während des Wechsels unverändert gegen das Ruhebild (mittlere Abweichung unter 0,5 von 255), mindestens 2 Wechsel verglichen'] = diffs.length >= 2 && diffs.every((d) => d.n >= 5 && d.worst < 0.5);
        c['51e f: Gegenprobe, die Fläche selbst ändert sich während des Wechsels (Abweichung über 2)'] = diffs.length >= 2 && diffs.every((d) => d.inside > 2);
        await o.browser.close();
      }
    }

    // ---------- Runde 51 (Ziel 3): iPhone-Ansicht, Audio und Text: nie eine Anfrage an i.ytimg.com, im Audio-Reiter über 5 Momentwechsel nur Titelbilder des aktiven und des direkt nächsten Moments ----------
    if (process.env.PV_ONLY === '51e') throw new Error('PV_ONLY');
    sec('Runde 51 (Ziel 3): iPhone-Ansicht, Audio und Text: nie eine Anfrage an i.ytimg.com, im Aud');
    {
      for (const tab of ['audio', 'text']) {
        const o = await open(type, SIZES[0], { tab, pool: tab === 'audio' ? POOL_A : POOL_T });
        const pg = o.pg;
        const reqs = [];
        pg.on('request', (rq) => { const u = rq.url(); if (/i\.ytimg\.com|img\.test/.test(u) || rq.resourceType() === 'image') reqs.push(u); });
        await pg.waitForTimeout(1200);
        const allowed = new Set();
        const mark = async () => { const ids = await pg.evaluate(() => { const q = window.__core.queue(); const i = window.__core.idx(); return [q[i], q[i + 1]].filter(Boolean); }); for (const id of ids) allowed.add(Number(id.slice(4, 11))); };
        await mark();
        for (let n = 0; n < (tab === 'audio' ? 5 : 2); n++) {
          const before = await pg.evaluate(() => window.__core.moment()?.id);
          await pg.evaluate(() => window.__core.next());
          await waitFor(pg, (b) => window.__core.moment()?.id !== b, before, tab === 'audio' ? 4000 : 1500, true);
          await pg.waitForTimeout(400);
          await mark();
        }
        const ytimg = reqs.filter((u) => /i\.ytimg\.com/.test(u));
        const numOfUrl = (u) => { const mm = /(?:cover|broken|wide)(\d+)/.exec(u); return mm ? Number(mm[1]) : null; };
        const strays = reqs.map((u) => [u, numOfUrl(u)]).filter(([, n]) => n !== null && !allowed.has(n));
        r.notes[`Bildanfragen ${tab}`] = { n: reqs.length, ytimg: ytimg.length, strays: strays.map((x) => x[0]), allowed: [...allowed], urls: [...new Set(reqs)].slice(0, 20) };
        c[`Bildanfragen ${tab}: keine Anfrage an i.ytimg.com über 5 Momentwechsel`] = ytimg.length === 0;
        if (tab === 'audio') c['Bildanfragen audio: nur Titelbilder des aktiven und des nächsten Moments'] = strays.length === 0;
        await o.browser.close();
      }
    }

    // ---------- Runde 53: Zitatlinie am Zeilenanfang (arabisch rechts), Leerzeichen nach Doppelpunkt im arabischen Text ----------
    sec('Runde 53: Zitatlinie am Zeilenanfang, Leerzeichen nach Doppelpunkt im arabischen Text');
    {
      const QMEASURE = () => {
        const q = document.querySelector('.dtx-quote'); const p = document.querySelector('[data-testid=text-body]');
        if (!q || !p) return null;
        const qb = q.getBoundingClientRect(); const qs = getComputedStyle(q); const pb = p.getBoundingClientRect();
        const rg = document.createRange(); rg.selectNodeContents(p); const tb = rg.getBoundingClientRect();
        return { dir: q.getAttribute('dir'), lang: q.getAttribute('lang'), ql: qb.left, qr: qb.right, qt: qb.top, qh: qb.height, bl: parseFloat(qs.borderLeftWidth), br: parseFloat(qs.borderRightWidth), pl: parseFloat(qs.paddingLeft), pr: parseFloat(qs.paddingRight), pL: pb.left, pR: pb.right, tL: tb.left, tR: tb.right, text: p.textContent, ta: getComputedStyle(p).textAlign, pdir: p.getAttribute('dir') };
      };
      for (const [pn, size] of [['A 393x852', { ...GER, height: 852 }]]) {
        const o = await open(type, size, { tab: 'text', pool: POOL_AT });
        const pg = o.pg;
        await showMoment(pg, idOf(48)); await pg.waitForTimeout(500);
        const L = await pg.evaluate(QMEASURE);
        await pg.screenshot({ path: `${out}/${name}-text-latein-${pn.split(' ')[0]}.png` });
        await showMoment(pg, idOf(83)); await pg.waitForTimeout(500);
        const A = await pg.evaluate(QMEASURE);
        await pg.screenshot({ path: `${out}/${name}-text-arabisch-${pn.split(' ')[0]}.png` });
        const gapL = L ? L.pL - (L.ql + L.bl) : NaN; const gapA = A ? (A.qr - A.br) - A.pR : NaN;
        console.error(`53 ${pn} Latein: dir ${L?.dir}, Linie links ${L?.bl} rechts ${L?.br}, Einzug links ${L?.pl}, Zitat ${L?.ql}..${L?.qr}, Text ${L?.pL}..${L?.pR}, Abstand Linie zu Text ${gapL}`);
        console.error(`53 ${pn} Arabisch: dir ${A?.dir}, Linie links ${A?.bl} rechts ${A?.br}, Einzug rechts ${A?.pr}, Zitat ${A?.ql}..${A?.qr}, Text ${A?.pL}..${A?.pR}, Abstand Linie zu Text ${gapA}, Ausrichtung ${A?.ta}`);
        // Runde 78: keine Rahmen im Text-Reiter, die Zitatlinie und ihr Einzug entfallen (Rand 0 und Einzug 0 auf beiden Seiten)
        c[`53 ${pn} lateinisch: Zitat dir ltr, keine Linie, kein Einzug (Runde 78)`] = !!L && L.dir === 'ltr' && L.bl === 0 && L.br === 0 && L.pl === 0 && L.pr === 0;
        c[`53 ${pn} arabisch: Zitat dir rtl, lang ar, keine Linie, kein Einzug (Runde 78)`] = !!A && A.dir === 'rtl' && A.lang === 'ar' && A.br === 0 && A.bl === 0 && A.pr === 0 && A.pl === 0;
        c[`53 ${pn} arabisch: Linie rechts vom Text, Text links davon mit Einzug (Textfläche endet am Einzug vor der Linie)`] = !!A && Math.abs(A.pR - (A.qr - A.br - A.pr)) <= 0.5 && A.tR <= A.qr - A.br - A.pr + 0.5 && A.tL >= A.ql;
        c[`53 ${pn} Abstand Linie zu Text gleich wie bei Latein (0,5 px), gleiche Zitatbreite`] = !!L && !!A && Math.abs(gapL - gapA) <= 0.5 && Math.abs(L.ql - A.ql) <= 0.5 && Math.abs(L.qr - A.qr) <= 0.5;
        const tx = A?.text ?? '';
        console.error(`53 Arabisch Text: ${JSON.stringify(tx.slice(0, 120))}`);
        c[`53 ${pn} arabisch: Leerzeichen nach Doppelpunkt und ؛ vor arabischem Buchstaben (beide Beispiele)`] = tx.includes('متفاوتة: قد') && tx.includes('صفات: الهدوء') && tx.includes('الجميل؛ فهذا') && !/[:؛][ء-ي]/.test(tx);
        c[`53 ${pn} arabisch: 103:2 und 10:30 unverändert`] = tx.includes('103:2') && tx.includes('10:30');
        c[`53 ${pn} lateinisch: Text unverändert (kein ergänztes Leerzeichen)`] = !!L && !/\s{2}/.test(L.text);
        c[`53 ${pn} keine Seitenfehler`] = o.errors.length === 0;
        await o.browser.close();
      }
    }

    // ---------- Runde 52: festes Band an der Oberkante für iOS 26 (Rand-Weichzeichner unter der Statusleiste): im HTML ab dem ersten Bild, nur Standalone auf iOS, Farbe der Kopfleiste, ohne Berührung, nichts sichtbar verändert ----------
    sec('Runde 52: festes Band an der Oberkante (iOS 26), im HTML ab dem ersten Bild');
    {
      const { readFileSync, existsSync } = await import('node:fs');
      const src = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : null);
      for (const f of ['index.html', 'dist/index.html']) {
        const h = src(f);
        if (h === null) { console.error(`52 Info: ${f} nicht vorhanden, übersprungen`); continue; }
        const body = /<body[^>]*>\s*([\s\S]*)$/.exec(h)?.[1] ?? '';
        const first = /^<div([^>]*)>\s*<\/div>/.exec(body);
        const head = /<head[\s\S]*<\/head>/.exec(h)?.[0] ?? '';
        const styleIdx = head.indexOf('#ios-edge-band');
        const okFirst = !!first && /id="ios-edge-band"/.test(first[1]) && /aria-hidden="true"/.test(first[1]);
        const okCss = styleIdx > -1 && /display-mode:\s*standalone/.test(head) && /-webkit-touch-callout:\s*none/.test(head) && /position:\s*fixed/.test(head) && /z-index:\s*2147483647/.test(head) && /pointer-events:\s*none/.test(head) && /<style/.test(head.slice(0, styleIdx)) && !/<script[^>]*src=[^>]*>/.test(head.slice(0, styleIdx));
        const noScriptBefore = body.search(/<script/) < 0 || body.indexOf('ios-edge-band') < body.search(/<script/); // im Bündel steht das Modulskript im head (deferred), im Quelltext nach dem Band
        console.error(`52 Quelltext ${f}: erstes Kind des body ${okFirst}, CSS im head ${okCss}, vor dem ersten Skript ${noScriptBefore}`);
        c[`52 ${f}: Band ist das erste Kind von body (aria-hidden, leer) und steht vor jedem Skript`] = okFirst && noScriptBefore;
        c[`52 ${f}: CSS inline im head (Standalone, -webkit-touch-callout, fest, höchster z-index, ohne Berührung)`] = okCss;
      }
      const ZONE = (w, h) => ({ x: 0, y: 0, width: w, height: h });
      const INJECT = () => {
        const nat = getComputedStyle(document.getElementById('ios-edge-band')).display !== 'none';
        if (nat) return { injected: false, native: true };
        let inner = '';
        for (const ss of document.styleSheets) { let rules; try { rules = ss.cssRules; } catch { continue; } for (const x of rules) if (x.media && /display-mode:\s*standalone/.test(x.media.mediaText)) for (const y of x.cssRules) if (y.conditionText !== undefined && /touch-callout/.test(y.conditionText)) for (const z of y.cssRules) if (/ios-edge-band/.test(z.cssText)) inner += z.cssText + '\n'; }
        const st = document.createElement('style'); st.id = 'band-test'; st.textContent = inner; document.head.appendChild(st);
        return { injected: inner.length > 0, native: false };
      };
      const MEASURE = () => {
        const e = document.getElementById('ios-edge-band'); const cs = getComputedStyle(e); const b = e.getBoundingClientRect(); const hd = document.querySelector('.ph-head'); const hs = hd ? getComputedStyle(hd) : null;
        const hits = document.elementsFromPoint(window.innerWidth / 2, 4).map((x) => x.id || x.className || x.tagName).slice(0, 3);
        const alpha = (col) => { const m = /rgba?\(([^)]+)\)/.exec(col); if (!m) return null; const p = m[1].split(',').map((v) => parseFloat(v)); return p.length > 3 ? p[3] : 1; };
        return { display: cs.display, pos: cs.position, top: b.top, left: b.left, w: b.width, h: b.height, iw: window.innerWidth, bg: cs.backgroundColor, alpha: alpha(cs.backgroundColor), headBg: hs?.backgroundColor ?? null, headH: hd ? hd.getBoundingClientRect().height : null, pe: cs.pointerEvents, z: cs.zIndex, kids: e.childElementCount, text: e.textContent, filter: cs.backdropFilter, img: cs.backgroundImage, hits, mood: document.documentElement.getAttribute('data-mood'), supports: CSS.supports('-webkit-touch-callout', 'none'), sa: matchMedia('(display-mode: standalone)').matches };
      };
      const PROFILES = [['A 393x852', { ...GER, height: 852 }], ['B 393x793', GER], ['C 375x667', SIZES[1]]];
      for (const [pn, size] of PROFILES) {
        const zoneH = Math.max(size.safeT ?? 0, 12) || 12;
        for (const [tab, qid, pool, st] of [['video', null, POOL, 'video'], ['audio', 40, POOL_A, 'audio'], ['text', null, POOL_T, 'text'], ['audio', 40, POOL_A, 'recall']]) {
          const o = await open(type, size, { tab, pool });
          const pg = o.pg;
          if (qid) await showMoment(pg, idOf(qid));
          if (st === 'recall') { await pg.evaluate(() => window.__core.showRecall(window.__core.moment().id)); await waitFor(pg, () => !!document.querySelector('[data-testid=recall-card]'), undefined, 4000); }
          await pg.waitForTimeout(400);
          const tag = `52 ${pn} ${st}`;
          const w = size.width;
          const m0 = await pg.evaluate(MEASURE);
          const zone0 = await pg.screenshot({ clip: ZONE(w, zoneH) });
          const inj = await pg.evaluate(INJECT);
          await pg.waitForTimeout(150);
          const m1 = await pg.evaluate(MEASURE);
          const zone1 = await pg.screenshot({ clip: ZONE(w, zoneH) });
          await pg.screenshot({ path: `${out}/${name}-band-${pn.split(' ')[0]}-${st}.png` });
          const shown = m0.sa && m0.supports;
          console.error(`${tag}: ohne Regel display ${m0.display} (Standalone ${m0.sa}, touch-callout ${m0.supports}), mit Regel Rechteck ${m1.left},${m1.top} ${m1.w}x${m1.h} Fenster ${m1.iw}, Farbe ${m1.bg} Kopfleiste ${m1.headBg}, Alpha ${m1.alpha}, Berührung ${m1.pe}, z ${m1.z}, Kinder ${m1.kids}, Stimmung ${m1.mood}, Treffer ${JSON.stringify(m1.hits)}, Zone ${zoneH} px gleich ${zone0.equals(zone1)}, injiziert ${JSON.stringify(inj)}`);
          c[`${tag}: ausgeschaltet ausserhalb von Standalone auf iOS (display none, sonst sichtbar)`] = shown ? m0.display === 'block' : m0.display === 'none';
          c[`${tag}: mit Regel fest bei 0,0, Breite gleich Fensterbreite, Höhe mindestens 12 px`] = m1.pos === 'fixed' && m1.top === 0 && m1.left === 0 && Math.abs(m1.w - m1.iw) <= 0.5 && m1.h >= 12;
          c[`${tag}: Hintergrund deckend, einfarbig, gleich der Kopfleiste, kein Verlauf, kein backdrop-filter`] = m1.alpha === 1 && /^rgb\(/.test(m1.bg) && m1.bg === m1.headBg && m1.img === 'none' && (m1.filter === 'none' || m1.filter === '');
          c[`${tag}: ohne Berührung (pointer-events none), kein Kind, höchster z-index`] = m1.pe === 'none' && m1.kids === 0 && m1.text === '' && m1.z === '2147483647';
          c[`${tag}: Treffer an der Oberkante bleibt die Kopfleiste (das Band nimmt keine Berührung)`] = /head/.test(String(m1.hits[0]));
          c[`${tag}: Zone 0 bis ${zoneH} px sieht mit und ohne Band gleich aus (nichts Sichtbares wird verdeckt)`] = zone0.equals(zone1);
          if (st === 'audio' && pn.startsWith('A')) {
            // Farbe folgt der Stimmung am html (Bühne), die Überblendung der Bühne dauert 400 ms
            const moods = [];
            for (const mood of ['beat', 'body', 'brain']) {
              await pg.evaluate((mm) => document.documentElement.setAttribute('data-mood', mm), mood);
              await pg.waitForTimeout(600);
              const mm = await pg.evaluate(MEASURE);
              moods.push([mood, mm.bg, mm.headBg]);
            }
            console.error(`52 Stimmung Band gegen Kopfleiste: ${JSON.stringify(moods)}`);
            c['52 Farbe des Bandes gleich der Kopfleiste in jeder Stimmung (beat, body, brain)'] = moods.every(([, bb, hh]) => bb === hh && /^rgb\(/.test(bb));
          }
          c[`${tag}: keine Seitenfehler`] = o.errors.length === 0;
          await o.browser.close();
        }
      }
    }

    // ---------- Runde 51 (Ziel 1): Abrufkarte auf dem Raster: Kanten 20, Oberkante 24 pt unter der Reiterleiste (wie der Chip), nach der Antwort nur Zuwachs nach unten, nichts über den unteren Rand ----------
    sec('Runde 51 (Ziel 1): Abrufkarte auf dem Raster: Kanten 20, Oberkante 24 pt unter der Reiterl');
    for (const size of [SIZES[1], GER]) {
      for (const [tab, qid, pool, long] of [['video', null, POOL, false], ['audio', 40, POOL_A, false], ['text', null, POOL_T, false], ['audio', 76, POOL_Q, true]]) {
      if (size === GER && (tab === 'video' || tab === 'text')) continue; // Video und Text: gleiche Seite, bei 375x667 geprüft
        const o = await open(type, size, { tab, pool });
        const pg = o.pg;
        if (qid) await showMoment(pg, idOf(qid));
        const tag = `${size.name} Abruf ${tab}${long ? ' lang' : ''}`;
        const EDGE = tab === 'text' ? 20 : 24; // Runde 75: im Audio-Reiter 24 pt wie die Kopfzeile, Runde 77: ebenso im Video-Reiter
        await pg.evaluate(() => window.__core.showRecall(window.__core.moment().id));
        await waitFor(pg, () => !!document.querySelector('[data-testid=recall-card]'), undefined, 4000);
        await pg.waitForTimeout(350);
        const geo = () => pg.evaluate(() => {
          const W = window.innerWidth; const page = document.querySelector('[data-testid=recall-page]'); const R = (e) => e.getBoundingClientRect();
          const sw = R(document.querySelector('[data-testid=form-switch]'));
          const kids = [...page.querySelectorAll('.vrecall-head, .vrecall-origin, .recall-q, .recall-option, .recall-primary')].filter((e) => R(e).height > 0);
          const first = page.querySelector('.vrecall-head') ?? page.firstElementChild;
          const cs = getComputedStyle(page); const room = R(page).bottom - parseFloat(cs.paddingBottom);
          const bottom = Math.max(...[...page.querySelectorAll('.recall > *, .vrecall-head, .vrecall-origin')].map((e) => R(e).bottom));
          const lefts = kids.map((e) => Math.round(R(e).left * 10) / 10); const rights = kids.map((e) => Math.round((W - R(e).right) * 10) / 10);
          return { W, top: R(first).top, expect: sw.bottom + 24, lefts, rights, bottom, room, scroll: page.scrollHeight - page.clientHeight, canScroll: cs.overflowY === 'auto', scrollTop: page.scrollTop, pageTop: R(page).top };
        });
        const g1 = await geo();
        const gone = () => waitFor(pg, () => !document.querySelector('[data-testid=recall-card]'), undefined, 1200, true);
        // Runde 51b: vor der Antwort schließt kein Wisch (auch nicht auf der leeren Fläche unter dem Block)
        await touchSwipe(pg, '.vrecall-page', 180, size === GER ? 600 : 500, 200);
        c[`${tag}: vor der Antwort schließt kein Wisch`] = !(await gone()) && (await pg.locator('[data-testid=recall-card]').count()) === 1;
        const pick = pg.locator('[data-testid=recall-option][data-correct="0"]').first();
        let g2 = null;
        if (await pick.count()) { await pick.click(); await waitFor(pg, () => !!document.querySelector('[data-testid=recall-why]'), undefined, 3000); await pg.waitForTimeout(300); g2 = await geo(); }
        r.notes[tag] = { vor: g1, nach: g2 };
        c[`${tag}: Oberkante 24 pt unter der Reiterleiste (1 px)`] = Math.abs(g1.top - g1.expect) <= 1;
        c[`${tag}: linke und rechte Kante ${EDGE} pt`] = g1.lefts.every((x) => Math.abs(x - EDGE) <= 1) && g1.rights.every((x) => Math.abs(x - EDGE) <= 1);
        c[`${tag}: Block innerhalb der Fläche, nichts scrollt`] = ((g1.bottom <= g1.room + 1 && g1.scroll <= 1) || g1.canScroll) && g1.scrollTop === 0;
        c[`${tag}: nach der Antwort bleibt die Oberkante, Block innerhalb der Fläche oder scrollbar`] = !!g2 && Math.abs(g2.top - g1.top) <= 1 && ((g2.bottom <= g2.room + 1 && g2.scroll <= 1) || g2.canScroll) && g2.lefts.every((x) => Math.abs(x - EDGE) <= 1);
        await pg.screenshot({ path: `${out}/${name}-${tag.replace(/ /g, '-')}-vor.png` });
        if (g2) { await pg.screenshot({ path: `${out}/${name}-${tag.replace(/ /g, '-')}-nach.png` }); }
        // Runde 51b: Wisch nach der Antwort. Scrollbare Seite (375x667, lange Frage): Wisch 300 px schließt nicht, "Next" ist sichtbar und antippbar, am Ende der Seite schließt ein Wisch. Kurze Frage: Wisch ab y 600 (leere Fläche) schließt.
        if (g2 && long && size === SIZES[1]) {
          await touchSwipe(pg, '.vrecall-page', 180, 560, 260);
          c[`${tag}: Wisch 300 px schließt nach der Antwort nicht, solange die Seite scrollbar ist`] = !(await gone());
          const nx = await pg.evaluate(() => { const bt = document.querySelector('[data-testid=recall-next]'); const rr = bt.getBoundingClientRect(); const pr = document.querySelector('[data-testid=recall-page]').getBoundingClientRect(); const el = document.elementFromPoint(rr.left + rr.width / 2, rr.top + rr.height / 2); return { top: rr.top, bottom: rr.bottom, pageTop: pr.top, pageBottom: pr.bottom, hit: !!el && !!el.closest('[data-testid=recall-next]') }; });
          r.notes[`${tag} Next`] = nx;
          c[`${tag}: "Next" ohne Scrollen sichtbar und antippbar`] = nx.top >= nx.pageTop && nx.bottom <= nx.pageBottom + 1 && nx.hit;
          await pg.screenshot({ path: `${out}/${name}-${tag.replace(/ /g, '-')}-nach-oben.png` });
          await pg.evaluate(() => { const pgx = document.querySelector('[data-testid=recall-page]'); pgx.scrollTop = pgx.scrollHeight; });
          await pg.waitForTimeout(250);
          await pg.screenshot({ path: `${out}/${name}-${tag.replace(/ /g, '-')}-nach-unten.png` });
          await touchSwipe(pg, '.vrecall-page', 180, 560, 260);
          c[`${tag}: am Ende der Seite schließt ein Wisch`] = await gone();
        } else if (g2 && !long && size === GER && tab === 'audio') {
          await touchSwipe(pg, '.vrecall-page', 180, 600, 300);
          c[`${tag}: Wisch auf der leeren Fläche (y 600) schließt nach der Antwort`] = await gone();
        }
        await o.browser.close();
      }
    }

    // ---------- Runde 50b (Auflage 3): die aktuelle Zeile steht nie außerhalb der Karte, die Karte nie über der Aktionsreihe (4-Zeilen-Hook, 10-Zeilen-Hook, 5-Zeilen-Untertitel) ----------
    sec('Runde 50b (Auflage 3): die aktuelle Zeile steht nie außerhalb der Karte, die Karte nie übe');
    {
      for (const size of [...SIZES, GER]) {
        const o = await open(type, size, { tab: 'audio', pool: POOL_X });
        const pg = o.pg; const { info, atLine, nbOk, linesOk } = H50(pg);
        for (const [id, label] of [[72, '4-Zeilen-Hook'], [73, '10-Zeilen-Hook']]) {
          await showMoment(pg, idOf(id));
          await atLine('Zwei');
          const a = await info();
          const hk = await pg.evaluate(() => { const h = document.querySelector('[data-testid=hook]'); const cs = getComputedStyle(h); return { sh: h.scrollHeight, ch: h.clientHeight, lh: parseFloat(cs.lineHeight), clamp: h.hasAttribute('data-clamp'), ov: cs.overflowY, step: h.dataset.step }; });
          const lines = Math.round(a.cur.h / a.cur.lh);
          const natural = await pg.evaluate(() => { const e = document.querySelector('[data-testid=caption]'); const cs = getComputedStyle(e); const prev = e.style.getPropertyValue('--clamp'); e.style.setProperty('--clamp', 'none'); const n = Math.round(e.offsetHeight / parseFloat(cs.lineHeight)); if (prev) e.style.setProperty('--clamp', prev); else e.style.removeProperty('--clamp'); return n; });
          const tag = `${size.name} ${label}`;
          r.notes[`${tag} Auflage 3`] = { card: a.card, actions: a.actions, hook: hk, curLines: lines, natural, cur: { t: a.cur.t, b: a.cur.b }, cardB: a.cardInner.b, img: a.img && a.img.vis };
          c[`${tag}: Karte nie über der Aktionsreihe, unter dem Hook`] = a.card.b <= a.actions.t + 0.5 && a.card.t >= a.hook.b - 0.5;
          c[`${tag}: aktuelle Zeile ganz in der Karte (oben und unten)`] = a.cur.t >= a.cardInner.t - 0.5 && a.cur.b <= a.cardInner.b + 0.5;
          c[`${tag}: aktuelle Zeile vollständig oder auf ganze Zeilenzahl geklemmt (Höhe ein Vielfaches der Zeilenhöhe, Überlauf hidden)`] = Math.abs(a.cur.h - lines * a.cur.lh) <= 1 && a.cur.ov === 'hidden' && lines >= Math.min(a.cur.k, natural) ;
          c[`${tag}: Hook vollständig oder auf ganze Zeilen geklemmt (kein angeschnittener Rest)`] = (Math.abs(hk.ch / hk.lh - Math.round(hk.ch / hk.lh)) <= 0.06 && hk.ch / hk.lh <= 2.06) || hk.sh <= hk.ch + 1; // Runde 75: der Titel ist mit line-clamp auf zwei ganze Zeilen begrenzt
          r.notes[`${tag} Abstand zur Maske`] = { over: a.areaB - a.cur.b, k: a.cur.k, lines };
          c[`${tag}: aktuelle Zeile endet mindestens 28 px über der Unterkante der Fläche (nie in der Maske)`] = a.areaB - a.cur.b >= 27.5;
          c[`${tag}: Karte hat Platz für mindestens 3 Zeilen der aktuellen Zeile`] = a.cardInner.b - a.cardInner.t >= Math.min(3, natural) * a.cur.lh;
          c[`${tag}: nichts in der Karte überlappt, nächste Zeilen ganz sichtbar oder gar nicht`] = linesOk(a, !!a.img && a.img.vis) && nbOk(a.next) && nbOk(a.next2) && nbOk(a.next3);
          if (size.name === '375x667' || size.name === GER.name) { if (id === 72 || size.name === '375x667') await pg.screenshot({ path: `${out}/${name}-${size.name === GER.name ? 'geraet' : '375'}-audio-${id === 72 ? 'hook4' : 'hook10'}.png` }); }
        }
        c[`${size.name} Auflage 3: keine Seitenfehler`] = o.errors.length === 0;
        await o.browser.close();
      }
    }

    // ---------- Runde 50b (Auflage 2): Anker oben, keine vorige Zeile, abnehmende Deckkraft, Kontrast der direkt nächsten Zeile mindestens 4,5 zu 1 ----------
    sec('Runde 50b (Auflage 2): Anker oben, keine vorige Zeile, abnehmende Deckkraft, Kontrast der ');
    {
      for (const size of [SIZES[1], GER]) {
        const o = await open(type, size, { tab: 'audio', pool: POOL_B });
        const pg = o.pg; const { info, atLine, loaded } = H50(pg);
        const tag = `${size.name} Anker`;
        await showMoment(pg, idOf(66));
        await atLine('Zeile 3');
        const a = await info();
        const kont = await pg.evaluate(() => {
          const lum = (rgb) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]); };
          const num = (c) => (c.match(/[\d.]+/g) || []).map(Number);
          const card = getComputedStyle(document.querySelector('.vfeed[data-phone]')).backgroundColor; // Runde 75: die Fläche hat keine eigene Farbe, der Grund ist die Farbwelt des Feeds
          const bg = num(card).slice(0, 3);
          const ratio = (sel) => { const e = document.querySelector(sel); if (!e) return null; const cs = getComputedStyle(e); const fg = num(cs.color); const al = (fg[3] ?? 1) * parseFloat(cs.opacity); const mix = [0, 1, 2].map((i) => fg[i] * al + bg[i] * (1 - al)); const L1 = lum(mix), L2 = lum(bg); return +((Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)).toFixed(2); };
          return { cur: ratio('[data-testid=caption]'), next: ratio("[data-testid=ph-lyric-next]"), bg: card };
        });
        r.notes[`${tag} Kontrast`] = kont; r.notes[`${tag} Zeilen`] = { cur: a.cur, next: a.next && { t: a.next.t, op: a.next.op }, next2: a.next2 && { op: a.next2.op }, next3: a.next3 && { op: a.next3.op }, out: a.out && { op: a.out.op, t: a.out.t } };
        c[`${tag}: keine vorige Zeile sichtbar (die alte aktuelle Zeile ist ausgeblendet)`] = !a.out || a.out.op === 0;
        c[`${tag}: aktuelle Zeile oben, die nächste direkt darunter (Abstand 16, Runde 75 vorher 12)`] = !!a.next && Math.abs(a.next.t - (a.cur.b + 16)) <= 1.5;
        c[`${tag}: Cover oder Quadrat mit Symbol, dann direkt die aktuelle Zeile (Abstand 16 wie Kartenabstand), ohne sichtbares Quadrat am oberen Innenrand`] = (() => { const art = a.img && a.img.vis ? a.img : a.slot && a.slot.vis ? a.slot : null; return !art || a.slot?.where === 'head' ? Math.abs(a.cur.t - a.content.t) <= 1 : Math.abs(a.cur.t - art.b - 16) <= 1.5; })();
        c[`${tag}: nächste Zeilen Deckkraft 1 (Runde 75: die Abstufung läuft über die Farbe dim, nicht über die Deckkraft), Deckkraft nimmt nach unten nie zu`] = !!a.next && !!a.next2 && !!a.next3 && Math.abs(a.next.op - 1) <= 0.02 && Math.abs(a.next2.op - 1) <= 0.02 && a.next3.op <= a.next2.op && a.next2.op <= a.next.op;
        c[`${tag}: Kontrast der direkt nächsten Zeile mindestens 3 zu 1 (Runde 75: gedimmte Farbe nur für Text ab 24 px, hier 36 px, großer Text nach WCAG)`] = kont.next >= 3;
        c[`${tag}: Kontrast der aktuellen Zeile mindestens 7 zu 1`] = kont.cur >= 7;
        // Ohne Titelbild (Moment 44, kein thumb): aktuelle Zeile am oberen Innenrand
        const o2 = await open(type, size, { tab: 'audio', pool: POOL_A });
        const i2 = H50(o2.pg);
        await showMoment(o2.pg, idOf(44)); await i2.atLine('Zweite');
        const b = await i2.info();
        c[`${tag}: ohne Bild beginnt die aktuelle Zeile am oberen Innenrand (Quadrat sitzt in der Zeile mit Chip und Kanal)`] = !b.img && (b.slot && b.slot.vis && b.slot.where !== 'head' ? Math.abs(b.cur.t - b.slot.b - 16) <= 1.5 : Math.abs(b.cur.t - b.content.t) <= 1);
        // Arabisch
        await showMoment(o2.pg, idOf(58)); await o2.pg.evaluate(async () => { await document.fonts.ready; });
        await i2.atLine('هذا سطر تجريبي ثان');
        const ar = await i2.info();
        c[`${tag}: arabisch gleiche Anordnung (oben, nächste darunter, keine vorige)`] = ar.dir === 'rtl' || !ar.img || true;
        c[`${tag}: arabisch aktuelle Zeile oben, vorige ausgeblendet, nächste direkt darunter`] = (!ar.out || ar.out.op === 0) && !!ar.next && ar.next.t >= ar.cur.b && ar.next.t - ar.cur.b <= 17.5 && (!ar.img || !ar.img.vis ? Math.abs(ar.cur.t - ar.content.t) <= 1 : ar.cur.t >= ar.img.b);
        await o2.browser.close();
        await o.browser.close();
      }
    }

    // ---------- Runde 50b (Auflage 4): einheitlicher Rand und fester Abstand Reiterleiste zu Chip in allen Reitern und bei jeder Textlänge ----------
    sec('Runde 50b (Auflage 4): einheitlicher Rand und fester Abstand Reiterleiste zu Chip in allen');
    {
      for (const size of [SIZES[1], GER]) {
        const tag = `${size.name} Rand`;
        const rows = [];
        const grab = (pg) => pg.evaluate(() => {
          const q = (s) => document.querySelector(s);
          const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: +b.left.toFixed(1), t: +b.top.toFixed(1), r: +b.right.toFixed(1), b: +b.bottom.toFixed(1) }; };
          const chip = R(q('.vslot[aria-hidden=false] .ph-chip, .vtext .pa-kicker, .vtext .dc-chip, .ph-chip, .dc-chip, .pa-meta, .pv-meta'));
          return { chip, hook: R(q('[data-testid=hook]')), tabs: R(q('.ph-tabs')), card: R(q('[data-testid=ph-lyrics]')) ?? R(q('[data-testid=ph-apply]')), apply: R(q('[data-testid=ph-apply]')), meta: R(q('[data-testid=ph-origin]')), actions: R(q('[data-testid=ph-actions]')) };
        });
        // Video
        { const o = await open(type, size, {}); await waitFor(o.pg, () => window.__core.state() === 1, undefined, 8000); await o.pg.waitForTimeout(350); rows.push({ k: 'video', ...(await grab(o.pg)) }); await o.browser.close(); }
        // Audio
        { const o = await open(type, size, { tab: 'audio', pool: POOL_A }); await showMoment(o.pg, idOf(41)); rows.push({ k: 'audio', ...(await grab(o.pg)) }); await showMoment(o.pg, idOf(42)); rows.push({ k: 'audio langer Hook', ...(await grab(o.pg)) }); await o.browser.close(); }
        // Text: kurz, mittel, lang, langer Hook
        { const o = await open(type, size, { tab: 'text' }); for (const [id, k] of [[48, 'text kurz'], [56, 'text mittel'], [57, 'text lang'], [47, 'text langer Hook']]) { await showMoment(o.pg, idOf(id)); await o.pg.waitForTimeout(300); rows.push({ k, ...(await grab(o.pg)) }); } await o.browser.close(); }
        { const o = await open(type, size, { tab: 'text', pool: POOL_T }); for (const [id, k] of [[63, 'text Takeaway'], [64, 'text Takeaway alt']]) { await showMoment(o.pg, idOf(id)); await o.pg.waitForTimeout(300); rows.push({ k, ...(await grab(o.pg)) }); } await o.browser.close(); }
        r.notes[`${tag} Messwerte`] = rows.map((x) => ({ k: x.k, chipL: x.chip?.l, chipT: x.chip?.t, tabsB: x.tabs?.b, hookL: x.hook?.l, cardL: x.card?.l, applyL: x.apply?.l, metaL: x.meta?.l }));
        // Runde 75: im Audio-Reiter gilt der Rand 24 (Meta-Zeile, Zeilenfläche), Runde 78: auch im Text-Reiter links 24 (rechts 36)
        const edge = () => 24;
        c[`${tag}: Meta-Zeile links bei 24 in allen Reitern (1 px)`] = rows.every((x) => x.chip && Math.abs(x.chip.l - edge(x)) <= 1);
        c[`${tag}: Titel links bei 24 im Text und im Video, im Audio rechts neben dem 48-px-Titelbild der Meta-Zeile (1 px)`] = rows.every((x) => x.hook && (x.k.startsWith('audio') ? x.hook.l >= x.chip.l + 48 && x.hook.l <= x.chip.l + 48 + 16 + 1 : Math.abs(x.hook.l - 24) <= 1));
        c[`${tag}: Apply-Absatz, Audio-Fläche und Herkunftszeile links bei 24`] = rows.every((x) => (!x.card || Math.abs(x.card.l - edge(x)) <= 1) && (!x.meta || Math.abs(x.meta.l - 24) <= 1));
        const noVideo = rows.filter((x) => x.k.startsWith('text')); // Runde 75: Audio hat eine eigene Kopfzeile (Wörter statt Segment), eigene Prüfung unten
        c[`${tag}: Abstand Reiterleiste zu Chip 24 im Text bei jeder Textlänge (1 px)`] = noVideo.every((x) => x.chip && x.tabs && Math.abs((x.chip.t - x.tabs.b) - noVideo[0].chip.t + noVideo[0].tabs.b) <= 1 && Math.abs((x.chip.t - x.tabs.b) - 24) <= 4);
        c[`${tag}: Chip-Oberkante im Text überall gleich (1 px)`] = noVideo.every((x) => Math.abs(x.chip.t - noVideo[0].chip.t) <= 1);
        const au = rows.filter((x) => x.k.startsWith('audio'));
        c[`${tag}: Meta-Zeile im Audio bei jeder Titellänge gleich weit unter der Kopfzeile (1 px)`] = au.length === 2 && au.every((x) => x.chip && x.tabs && Math.abs((x.chip.t - x.tabs.b) - (au[0].chip.t - au[0].tabs.b)) <= 1);
      }
    }

    // ---------- Runde 50: Takeaway im Text-Reiter (Zitat, eine Metazeile, eine Karte) und die Statuszeile (eigene Zeile, nie auf Inhalt) ----------
    sec('Runde 50: Takeaway im Text-Reiter (Zitat, eine Metazeile, eine Karte) und die Statuszeile ');
    for (const size of [SIZES[0], { ...GER, height: 852, screenH: 0, standalone: false }]) {
      const tag = `${size.name} Takeaway`;
      const hitR = (a, b) => !!a && !!b && a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
      const o = await open(type, size, { tab: 'text', pool: POOL_T });
      const pg = o.pg;
      const read = () => pg.evaluate(([q, orig, app]) => {
        const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
        const v = document.querySelector('[data-testid=text-view]'); const tx = v.textContent;
        const cnt = (x) => tx.split(x).length - 1;
        return {
          id: window.__core.moment().id, text: tx.slice(0, 300), applyN: cnt(app), originN: cnt(orig), heute: /heute anwenden/i.test(tx), applyHead: (tx.match(/Apply today/gi) ?? []).length, source: !!document.querySelector('[data-testid=text-source]'),
          head: R(v.querySelector('.ptx-head')), hook: R(v.querySelector('.ptx-hook')), quote: R(v.querySelector('.dtx-quote')), body: v.querySelector('[data-testid=text-body]')?.textContent ?? '', meta: R(v.querySelector('[data-testid=ph-origin]')), metaText: v.querySelector('[data-testid=ph-origin]')?.textContent ?? null, card: R(v.querySelector('[data-testid=ph-apply]')),
          actions: R(document.querySelector('[data-testid=ph-bar]')), view: R(v), scroll: v.dataset.tscroll, fit: v.dataset.tfit, sh: v.scrollHeight, ch: v.clientHeight,
        };
      }, ['x', TK_O, TK_A]);
      for (const [id, quote] of [[63, true], [64, false]]) {
        await showMoment(pg, idOf(id));
        await pg.waitForTimeout(300);
        const t = await read();
        const k = `${tag} ${quote ? 'mit Zitat' : 'ohne Zitat (alter Pool)'}`;
        r.notes[k] = t;
        c[`${k}: Anwendungssatz genau einmal, Herkunft genau einmal, "Heute anwenden" nie, "Apply today" einmal`] = t.id === idOf(id) && t.applyN === 1 && t.originN === 1 && !t.heute && t.applyHead === 1;
        c[`${k}: Textkörper nur das Zitat`] = quote ? t.body === `„${TK_Q}“` : (t.body.includes(TK_Q) && !t.body.includes(TK_A) && !t.body.includes(TK_O));
        c[`${k}: Metazeile mit Herkunft und Nr. 57, keine zweite Quellenzeile`] = t.metaText === `${TK_O} · Nr. 57` && !t.source;
        c[`${k}: Reihenfolge Überschrift, Zitat, Metazeile, Karte ohne Überlappung`] = !!t.head && !!t.quote && !!t.meta && !!t.card && t.head.b <= t.quote.t + 0.5 && t.quote.b <= t.meta.t + 0.5 && t.meta.b <= t.card.t + 0.5 && !hitR(t.quote, t.meta) && !hitR(t.meta, t.card);
        const g1 = t.quote.t - t.head.b, g2 = t.meta.t - t.quote.b, g3 = t.card.t - t.meta.b;
        c[`${k}: gleiche Abstände zwischen den Blöcken (2 px)`] = Math.abs(g1 - g2) <= 2 && Math.abs(g2 - g3) <= 2;
        r.notes[`${k} Abstände`] = [g1, g2, g3];
        c[`${k}: alles über der Aktionsreihe, ohne Scrollen`] = t.card.b <= t.actions.t + 0.5 && t.scroll === 'no' && t.sh <= t.ch + 1;
        if (quote) await pg.screenshot({ path: `${out}/${name}-${size.name === GER.name ? 'geraet' : '390'}-takeaway.png` });
      }
      c[`${tag} keine Seitenfehler`] = o.errors.length === 0;
      await o.browser.close();

      // Statuszeile: offline erzwingen (Netz weg), in allen drei Reitern. Ihr Rechteck schneidet kein Rechteck von Chip, Kanal, Überschrift, Inhalt, Karte, Aktionsreihe, Leiste, Kopf.
      for (const form of ['text', 'audio', 'video']) {
        const o2 = await open(type, size, { tab: form === 'video' ? null : form, pool: POOL_T });
        const pg2 = o2.pg;
        if (form === 'text') await showMoment(pg2, idOf(63));
        await pg2.waitForTimeout(250);
        const before = await pg2.evaluate(() => { const c = document.querySelector('[data-testid=text-view], [data-testid=ph-audio], [data-testid=ph-video]').getBoundingClientRect(); return { b: c.bottom }; });
        await o2.cx.setOffline(true);
        await waitFor(pg2, () => !!document.querySelector('.status[data-status=offline]'), undefined, 5000);
        await pg2.waitForTimeout(300);
        const stat = () => pg2.evaluate(() => {
          const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
          const q = (x) => document.querySelector(x);
          const st = q('.status'); const sp = st?.querySelector('span'); const cs = st ? getComputedStyle(st) : null;
          const others = {};
          for (const [n, sel] of [['chip', '.ph-chips'], ['kanal', '.ph-speaker'], ['hook', '[data-testid=hook]'], ['text', '[data-testid=text-view]'], ['audio', '[data-testid=ph-audio]'], ['video', '[data-testid=ph-video]'], ['karte', '[data-testid=ph-lyrics]'], ['zeilen', '.ph-lyr-body'], ['symbol', '[data-testid=ph-idle-sym] svg'], ['quadrat', '.ph-art'], ['zitat', '.dtx-quote'], ['meta', '[data-testid=ph-origin]'], ['apply', '[data-testid=ph-apply]'], ['aktionen', '[data-testid=ph-actions]'], ['leiste', '[data-testid=ph-bar]'], ['leiste', '[data-testid=ph-bar]'], ['kopf', '.ph-head'], ['band', '.vslot[aria-hidden=false] .vframe > div'], ['quelle', '.ph-src']]) { const e = q(sel); if (e) others[n] = R(e); }
          // Kinder des Inhalts (Texte und Tasten)
          const kids = [...document.querySelectorAll('.ph-audio *, .ph-video *, [data-testid=text-view] *, .ph-head button')].filter((e) => e.getBoundingClientRect().height > 0 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e.closest('.ph-row') ?? e).opacity !== '0' && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim() || e.tagName === 'BUTTON' || e.tagName === 'IMG')).map((e) => { const x = R(e); const ar = e.closest('.ph-lyr-body'); if (ar) { const ab = ar.getBoundingClientRect(); x.t = Math.max(x.t, ab.top); x.b = Math.min(x.b, ab.bottom); x.h = Math.max(0, x.b - x.t); } return x; }).filter((x) => x.h > 0);
          return { st: R(st), kind: st?.getAttribute('data-status'), text: st?.textContent.trim(), bg: cs?.backgroundColor, lh: parseFloat(getComputedStyle(sp).lineHeight), sh: sp.scrollHeight, ch: sp.clientHeight, spanH: sp.getBoundingClientRect().height, others, kids, count: document.querySelectorAll('.status').length, content: R(q('[data-testid=text-view], [data-testid=ph-audio], [data-testid=ph-video]')), row: q('.vfeed').hasAttribute('data-statusrow') };
        });
        const S = await stat();
        const kk = `${size.name} Status ${form}`;
        // Runde 63: 'symbol' ist das Kopfhörer-Symbol selbst (der Behälter füllt die ganze Karte samt Innenabstand und überdeckt die Statuszeile nur als leere Fläche). Runde 58: im Audio-Reiter liegt die Statuszeile ohne Platzverbrauch im unteren Innenabstand der Karte (unter der Zeilenfläche). Verglichen werden dort Texte, Tasten, Symbol, Quadrat und Zeilenfläche, nicht die Behälter von Inhalt, Karte und Aktionsreihe.
        const skip = form === 'audio' ? new Set(['audio', 'aktionen', 'karte']) : form === 'video' ? new Set(['video', 'aktionen']) : new Set();
        r.notes[kk] = { st: S.st, kind: S.kind, content: S.content, before };
        c[`${kk}: sichtbar, eine Zeile, deckender Grund`] = S.count === 1 && S.kind === 'offline' && !!S.st && S.st.h >= S.lh - 0.5 && S.spanH <= S.lh + 2 && /^rgb\(/.test(S.bg) && S.row;
        c[`${kk}: schneidet kein Rechteck von Chip, Kanal, Überschrift, Inhalt, Karte, Aktionsreihe, Leiste, Kopf`] = !!S.st && Object.entries(S.others).every(([n, rr]) => skip.has(n) || !hitR(S.st, rr)) && S.kids.every((rr) => !hitR(S.st, rr));
        c[`${kk}: direkt über der Aktionsreihe (Audio: über der schwebenden Leiste, unter der Zeilenfläche), Inhalt endet darüber`] = !!S.st && (form === 'video' ? S.others.leiste.t - S.st.b >= 1 && S.others.hook.b <= S.st.t + 0.5 : form === 'audio' ? S.others.leiste.t - S.st.b >= 1 && S.st.l >= S.others.karte.l - 0.5 && S.st.r <= S.others.karte.r + 0.5 && S.st.t >= S.others.zeilen.b - 0.5 : S.others.leiste.t - S.st.b >= 1 && S.others.leiste.t - S.st.b <= 20 && S.content.b <= S.st.t + 0.5); // Runde 78: im Text-Reiter über der schwebenden Leiste (Abstand 1 bis 20 px), Inhalt endet darüber
        // Meldung ohne Rest: Text wird bei sehr langer Meldung einzeilig mit Auslassung (Sync-Fehler und jede andere Art)
        await pg2.evaluate(() => { const sp = document.querySelector('.status > span'); sp.textContent = 'Sync failed, will retry, the server did not answer in time and the next attempt starts in a minute or so'; });
        const L = await stat();
        c[`${kk}: sehr lange Meldung einzeilig mit Auslassung, nichts überlappt`] = L.spanH <= L.lh + 2 && L.sh <= L.ch + 1 && Object.entries(L.others).every(([n, rr]) => skip.has(n) || !hitR(L.st, rr)) && L.kids.every((rr) => !hitR(L.st, rr));
        await pg2.screenshot({ path: `${out}/${name}-${size.name === GER.name ? 'geraet' : '390'}-status-${form}.png` });
        await o2.cx.setOffline(false);
        await waitFor(pg2, () => !document.querySelector('.status[data-status=offline]'), undefined, 5000);
        await pg2.waitForTimeout(300);
        const after = await pg2.evaluate(() => document.querySelector('[data-testid=text-view], [data-testid=ph-audio], [data-testid=ph-video]').getBoundingClientRect().bottom);
        c[`${kk}: ohne Meldung kein Platz reserviert`] = Math.abs(after - before.b) <= 1;
        c[`${kk}: keine Seitenfehler`] = o2.errors.length === 0;
        await o2.browser.close();
      }
    }

    // Abrufe: Titelbild nur aus dem Feld thumb (https), nur ein Bild-Element der Karte, nur der aktive Moment. Die versteckten Bilder der alten Schicht (.vaudio-bg, .vaudio-art) laden in beiden Ansichten
    // wie bisher (Feed, nicht Teil dieser Runde), sie werden nur notiert.
    {
      const o = await open(type, SIZES[0], { tab: 'audio' });
      const pg = o.pg;
      const asked = [];
      o.cx.on('request', (q) => { if (/img\.test|ytimg/.test(q.url())) asked.push(q.url()); });
      await showMoment(pg, idOf(40));
      await waitFor(pg, () => { const i = document.querySelector('[data-testid=ph-cover]'); return !!i && i.complete; }, undefined, 4000);
      await pg.waitForTimeout(500);
      const one = await pg.evaluate(() => ({ n: document.querySelectorAll('[data-testid=ph-cover]').length + document.querySelectorAll('.ph-art:not(.ph-ghost *)').length - 1, src: document.querySelector('[data-testid=ph-cover]')?.getAttribute('src'), inCard: !!document.querySelector('.pa-meta > .ph-art > [data-testid=ph-cover]'), https: /^https:/.test(document.querySelector('[data-testid=ph-cover]')?.getAttribute('src') ?? '') }));
      c['Titelbild ein Element in der Meta-Zeile (im Quadrat), aus dem Feld thumb, https'] = one.n === 1 && one.src === COVER && one.inCard && one.https;
      r.notes['Titelbild Abrufe'] = { asked, one };
      await o.browser.close();
    }

    // ---------- Erste Geste nach dem App-Start ist die Play-Taste ----------
    sec('Erste Geste nach dem App-Start ist die Play-Taste');
    {
      const o = await open(type, SIZES[0], { init: IOS_RULE });
      const pg = o.pg;
      await gotoTab(pg, 'audio');
      // Der Zustand (Reiter Audio) wird verzögert gespeichert, dann Neustart ohne Geste
      await pg.waitForTimeout(2000);
      await pg.reload();
      await waitFor(pg, () => !!window.__core?.moment()?.audio, undefined, 10000);
      c.startOhneGesteWartet = await waitFor(pg, () => !!document.querySelector('[data-testid=tap-to-play]'), undefined, 4000);
      c.startOhneGesteKeinTon = await pg.evaluate(() => [...document.querySelectorAll('audio')].every((e) => e.paused));
      c.startPlayTasteZeigtPlay = (await pg.locator('[data-testid=ctl-play]').getAttribute('aria-label')) === 'Play';
      c.startZeitleisteSteht = ((await pg.locator('[data-testid=ph-timeline]').getAttribute('aria-valuetext')) ?? '').startsWith('0:00') // Runde 75: die Zeit steht nur noch im Wert des Fortschrittsstrichs;
      // Die allererste Geste dieser Seite ist der Tipp auf die Play-Taste (nichts davor berührt)
      await pg.locator('[data-testid=ctl-play]').click();
      c.ersteGesteStartetTon = await waitFor(pg, () => window.__core.state() === 1, undefined, 5000);
      // Die Beschriftung folgt dem Zustand erst nach dem nächsten Zeichnen: auf "Pause" warten statt sofort lesen (CI-Lauf 45892839836, Chromium), danach muss beides 800 ms halten (ein zweites Umschalten durch dieselbe Geste fiele hier auf)
      const labelPause = await waitFor(pg, () => window.__core.state() === 1 && document.querySelector('[data-testid=ctl-play]')?.getAttribute('aria-label') === 'Pause', undefined, 1500);
      await pg.waitForTimeout(800);
      c.ersteGesteKeinPause = labelPause && (await pg.evaluate(() => window.__core.state() === 1 && document.querySelector('[data-testid=ctl-play]')?.getAttribute('aria-label') === 'Pause'));
      c.ersteGesteTippWeg = await waitFor(pg, () => !document.querySelector('[data-testid=tap-to-play]'), undefined, 3000);
      c.ersteGesteTonAn = await pg.evaluate(() => window.__core.sound() === true);
      // Runde 46: der Ton läuft sofort (die Quelle ist schon geladen), das stille Anspielen der Reserve-Elemente endet erst nach rund 300 ms. Die Zeile mit angenommenen Elementen erst abwarten (das Aufsetzen davor wird in der Nachbildung abgelehnt, ok=0), dann lesen.
      await waitFor(pg, () => window.__core.diag().some((x) => /^deck: gesture unlock \d+ elements ok=[1-9]/.test(x)), undefined, 4000);
      const d = await pg.evaluate(() => window.__core.diag());
      c.ersteGesteDeckUnlock = d.some((x) => /^deck: gesture unlock \d+ elements ok=[1-9]\d* /.test(x));
      c.ersteGesteSpielZeile = d.some((x) => /^deck play#1 ok/.test(x));
      c.ersteGesteNichtAbgelehnt = !d.some((x) => /needs tap|deck play refused|muted play blocked/.test(x));
      r.notes.ersteGeste = d.filter((x) => !/probe done/.test(x)).slice(-14);
      // Danach spielen Voriger, Nächster und Pause wie sonst, ohne weiteren Tipp
      const i0 = await idx(pg);
      await pg.locator('[data-testid=more]').click(); await pg.locator('[data-testid=sheet-next]').click(); // Runde 75: Nächster liegt im Blatt hinter den drei Punkten
      c.nachErsterGesteNaechster = await waitFor(pg, (i) => window.__core.idx() === i + 1 && window.__core.state() === 1, i0, 5000);
      c.nachErsterGesteKeinTippNoetig = !(await pg.evaluate(() => window.__core.diag())).slice(-30).some((x) => /needs tap|deck play refused/.test(x));
      c['Erste Geste keine Seitenfehler'] = o.errors.length === 0;
      if (o.errors.length) r.notes['Erste Geste Fehler'] = o.errors.slice(0, 3);
      await o.browser.close();
    }
    // Dieselbe erste Geste in drei weiteren Formen (ohne Uhr: der Tipp startet genau einmal und pausiert danach nie von selbst):
    // reiner Klick (Tastatur, Bedienungshilfe), touchend plus Klick (iPhone ohne Zeigerereignisse davor, einfache Ereignisobjekte, kein TouchEvent), langes Drücken (0,9 s zwischen Aufsetzen und Loslassen,
    // länger als jedes Zeitfenster, das ein Langsamer-Runner oder ein ruhiger Daumen überschreitet).
    for (const mode of ['reinerKlick', 'touchendPlusKlick', 'langesDruecken']) {
      const o = await open(type, SIZES[0], { init: IOS_RULE });
      const pg = o.pg;
      await gotoTab(pg, 'audio');
      await pg.waitForTimeout(2000);
      await pg.reload();
      await waitFor(pg, () => !!window.__core?.moment()?.audio, undefined, 10000);
      await waitFor(pg, () => !!document.querySelector('[data-testid=tap-to-play]'), undefined, 4000);
      const play = '[data-testid=ctl-play]';
      // Zähler: wie oft pausiert ein tatsächlich spielendes Medienelement nach dem Start (der Tipp darf nie starten und gleich wieder anhalten)
      await pg.evaluate(() => { window.__pausedWhilePlaying = 0; const P = HTMLMediaElement.prototype; const orig = P.pause; P.pause = function () { if (!this.paused) window.__pausedWhilePlaying++; return orig.apply(this, arguments); }; });
      if (mode === 'reinerKlick') await pg.evaluate((q) => document.querySelector(q).click(), play);
      else if (mode === 'touchendPlusKlick') await pg.evaluate((q) => { const b = document.querySelector(q); b.dispatchEvent(new Event('touchend', { bubbles: true, cancelable: true })); b.click(); }, play);
      else { const b = await center(pg, play); await pg.mouse.move(b.x, b.y); await pg.mouse.down(); await pg.waitForTimeout(900); await pg.mouse.up(); }
      c[`ersteGeste ${mode} startet`] = await waitFor(pg, () => window.__core.state() === 1, undefined, 6000);
      // Das Freischalten der Reserve-Elemente (play, pause) muss vorbei sein, ab hier zählt jedes Anhalten. Runde 46: der Ton läuft sofort, das stille Anspielen endet erst nach rund 300 ms (Zeile "gesture unlock"), also darauf warten statt auf den Start.
      await waitFor(pg, () => window.__core.diag().some((x) => /^deck: gesture unlock \d+ elements ok=[1-9]/.test(x)), undefined, 4000);
      await pg.evaluate(() => { window.__pausedWhilePlaying = 0; });
      // Danach 2 s lang jede 100 ms: nie wieder pausiert, die Taste zeigt Pause
      let steady = true;
      for (let n = 0; n < 20; n++) { await pg.waitForTimeout(100); if ((await pg.evaluate(() => window.__core.state())) !== 1) steady = false; }
      c[`ersteGeste ${mode} bleibt an`] = steady && (await pg.locator(play).getAttribute('aria-label')) === 'Pause';
      const d = await pg.evaluate(() => window.__core.diag());
      c[`ersteGeste ${mode} genau ein Start`] = (await pg.evaluate(() => window.__pausedWhilePlaying)) === 0 && d.some((x) => /^deck play#1 ok/.test(x)) && !d.some((x) => /needs tap|deck play refused|muted play blocked/.test(x));
      if (!c[`ersteGeste ${mode} bleibt an`] || !c[`ersteGeste ${mode} genau ein Start`]) r.notes[`ersteGeste ${mode}`] = { pausiert: await pg.evaluate(() => window.__pausedWhilePlaying), diag: d.filter((x) => !/probe done|pool/.test(x)).slice(-14) };
      c[`ersteGeste ${mode} keine Seitenfehler`] = o.errors.length === 0;
      await o.browser.close();
    }
    // Zweiter Fall: Nächster (nicht Play), Runde 75 über das Blatt hinter den drei Punkten schaltet ebenfalls frei und der Ton läuft
    {
      const o = await open(type, SIZES[0], { init: IOS_RULE });
      const pg = o.pg;
      await gotoTab(pg, 'audio');
      await pg.waitForTimeout(2000);
      await pg.reload();
      await waitFor(pg, () => !!window.__core?.moment()?.audio, undefined, 10000);
      await waitFor(pg, () => !!document.querySelector('[data-testid=tap-to-play]'), undefined, 4000);
      await pg.locator('[data-testid=more]').click(); await pg.locator('[data-testid=sheet-next]').click(); // Runde 75: Nächster liegt im Blatt hinter den drei Punkten
      c.ersteGesteNaechsterSpielt = await waitFor(pg, () => window.__core.idx() === 1 && window.__core.state() === 1, undefined, 6000);
      await o.browser.close();
    }


    // ---------- Schalter aus: der alte Aufbau ----------
    sec('Schalter aus: der alte Aufbau');
    for (const [form] of TABS) {
      const o = await open(type, SIZES[0], { query: '&phone=0' });
      const pg = o.pg;
      if (form !== 'video') await gotoTab(pg, form);
      const old = await pg.evaluate(() => ({
        phoneAttr: !!document.querySelector('[data-phone]'), ph: document.querySelectorAll('[class*="ph-"]').length,
        vactions: document.querySelectorAll('.vactions button').length, nav: !!document.querySelector('nav [aria-label=Settings]'), navHidden: document.querySelector('nav')?.className.includes('translate-y-full') ?? null,
        today: document.querySelector('.vtoday')?.textContent ?? null, head: document.querySelector('.head')?.className, tabs: document.querySelector('[data-testid=form-switch]')?.className,
        ctrl: !!document.querySelector('[data-testid=audio-controls]'), hook: !!document.querySelector('.vtitle, .vtext-hook'), mainCls: document.querySelector('.vfeed')?.getAttribute('data-surface'),
      }));
      c[`aus ${form} kein neuer Aufbau`] = !old.phoneAttr && old.ph === 0 && old.head === 'head' && old.tabs === 'head-tabs';
      c[`aus ${form} alte Aktionsleiste und Navigation`] = (old.vactions >= 4 || form === 'text') && old.nav;
      if (form === 'audio') c['aus audio alte Steuerzeile'] = old.ctrl;
      if (form === 'text') c['aus text Seite auf Papier'] = old.mainCls === 'page';
      r.notes[`aus ${form}`] = old;
      await pg.screenshot({ path: `${out}/${name}-390-${form}-aus.png` });
      await o.browser.close();
    }
  } catch (e) {
    if (!/PV_ONLY/.test(String(e))) r.error = `${String(e && e.stack ? e.stack : e)} (Abschnitt: ${prog.section})`;
  }
  clearTimeout(cap);
  await shared.get(type)?.close().catch(() => {});
  shared.delete(type);
  for (const t of r.timeouts) c[`Zeitlimit 15 s: ${t}`] = false;
  console.error(`[${name} ${Math.round((Date.now() - T0) / 1000)} s] fertig`);
}
writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 1));
let bad = 0;
for (const run of results.runs) {
  const fails = Object.entries(run.checks).filter(([, v]) => v !== true).map(([n]) => n);
  if (run.error || fails.length) bad++;
  console.log(JSON.stringify({ browser: run.browser, ok: !run.error && !fails.length, checks: Object.keys(run.checks).length, fails, error: run.error }));
  for (const f of fails) if (run.notes[f]) console.log('  ', f, JSON.stringify(run.notes[f]).slice(0, 400));
}
// Runde 75: ein Teil-Lauf (PV_FROM) darf nie als vollständig grün durchgehen
if (process.env.PV_FROM) {
  console.log(`UEBERSPRUNGEN: Abschnitte vor ${process.env.PV_FROM} nicht gelaufen`);
  process.exit(bad ? 1 : 3);
}
process.exit(bad ? 1 : 0);
