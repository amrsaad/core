// Runde 90, Messaufgabe Kartenwechsel: gemeinsame Teile der r90-Skripte (Testpool, Browser, Touch-Wisch über CDP, Messfühler in der Seite).
// Nur eigene Testmomente (frei erfundene Texte), kein Netz außer dem lokalen Server. Nicht neben anderen e2e-Läufen oder vitest starten.
import { readFileSync } from 'node:fs';
import { webcrypto as crypto } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { chromium, devices } from 'playwright';

export const W = 440, H = 956, DSF = 3;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const URL_BASE = process.env.R90_URL ?? 'http://127.0.0.1:4291/core/';
const FAKE = readFileSync(new URL('./fakeyt.js', import.meta.url), 'utf8');
const FAKE_MEDIA = FAKE.slice(FAKE.indexOf('// Eigene Streams'));

const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let r = 0xffffffff; for (const x of b) r = t[(r ^ x) & 255] ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const cr = Buffer.alloc(4); cr.writeUInt32BE(crc(td)); return Buffer.concat([len, td, cr]); };
const mkPng = (w, h, seed) => {
  const rows = [];
  for (let y = 0; y < h; y++) { const row = Buffer.alloc(1 + w * 3); for (let x = 0; x < w; x++) { const g = (x % 16 < 2 || y % 16 < 2) ? 120 : 0; row[1 + x * 3] = Math.min(255, 40 + seed * 20 + x + g); row[2 + x * 3] = Math.min(255, 90 + y + g); row[3 + x * 3] = Math.min(255, 200 - x + g); } rows.push(row); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
};

const CUES = [[0, 'Erste Zeile des Untertitels, etwas länger als eine Zeile auf dem Handy.'], [2, 'Zweite Zeile, kurz.'], [4, 'Dritte Zeile mit einem Satz, der ebenfalls umbricht.'], [7, 'Vierte.']];
const SENT = (n, sep = ' ') => Array.from({ length: n }, (_, i) => `Sentence ${i + 1} of the checked excerpt, long enough to wrap over several lines in the reading column.`).join(sep);
const AREAS = ['beat', 'brain', 'body'];
const mk = (i, extra = {}) => ({
  id: `test${String(i).padStart(7, '0')}:100`, videoId: `test${String(i).padStart(7, '0')}`, start: 100, end: 400, channel: `Kanal ${AREAS[i % 3]} (Dr. Test ${i % 4})`, videoTitle: `Testvideo ${i}`,
  area: AREAS[i % 3], topic: 'augen', hook: `Testmoment ${i} ${AREAS[i % 3]}, ein Satz mit etwas mehr Text damit der Umbruch sichtbar wird`, kind: 'regel', createdAt: '2026-10-20T00:00:00Z', cues: CUES, excerpt: SENT(6, '\n'),
  recall: { question: `What follows from moment ${i}?`, options: [`Wrong A ${i}`, `Right ${i}`, `Wrong B ${i}`], correct: 1, why: `Because ${i} says so.` }, ...extra,
});
// Video 200 bis 217, Audio 220 bis 237 (mit Titelbild), Text 240 bis 257 (unterschiedlich lang, kurz bis scrollend). Bereiche wechseln je Moment (beat, brain, body): jeder Wechsel ist ein Farbweltwechsel.
export const MOMENTS = [
  ...Array.from({ length: 18 }, (_, k) => mk(200 + k)),
  ...Array.from({ length: 18 }, (_, k) => mk(220 + k, { form: 'audio', audio: true, hls: `https://stream.test/${220 + k}.m3u8`, thumb: `https://img.test/cover${220 + k}.png` })),
  ...Array.from({ length: 18 }, (_, k) => mk(240 + k, { form: 'text', videoId: `texto${String(240 + k).padStart(5, '0')}`, author: `Author ${k}`, ref: `Ref ${k}`, sourceUrl: `https://example.org/s/${k}`, license: 'CC BY 4.0', excerpt: SENT([2, 5, 12, 4, 30, 8][k % 6], '\n') })),
];

export async function poolBody() {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify({ updatedAt: '2026-10-23T00:00:00Z', lastRun: '2026-10-23T00:00:00Z', moments: MOMENTS })));
  return { body: JSON.stringify({ v: 1, iv: Buffer.from(iv).toString('base64url'), ct: Buffer.from(ct).toString('base64url') }), k: Buffer.from(raw).toString('base64url') };
}

const waitFor = async (page, fn, arg, timeout = 9000) => { try { await page.waitForFunction(fn, arg, { timeout, polling: 50 }); return true; } catch { return false; } };
export { waitFor };

// Messfühler: ein rAF-Takt schreibt je Bild Position von Bühne und Ebene, Zustand data-moving, Zahl der Elemente, Ghost-Lage
export const PROBE = `(() => {
  const P = (window.__p = { on: false, rows: [], t0: 0, mut: [], lt: [], marks: [] });
  const feed = () => document.querySelector('.vfeed');
  const y = (el) => { if (!el) return null; const m = getComputedStyle(el).transform; if (!m || m === 'none') return 0; return Math.round(new DOMMatrixReadOnly(m).m42 * 10) / 10; };
  const loop = (t) => {
    if (P.on) {
      const f = feed();
      const st = document.querySelector('.vstage'), ui = document.querySelector('.vui');
      const gh = [...document.querySelectorAll('.ph-ghost')].map((g) => { const r = g.getBoundingClientRect(); return { d: g.dataset.dir, top: Math.round(r.top), vis: getComputedStyle(g).visibility }; });
      const tv = document.querySelector('[data-testid=text-view]');
      P.rows.push({ t: Math.round((t - P.t0) * 10) / 10, stage: y(st), ui: y(ui), moving: !!f?.hasAttribute('data-moving'), area: f?.dataset.area ?? null, gh, tx: tv ? tv.textContent.length : null, idx: window.__core?.idx() });
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  try { new PerformanceObserver((l) => { if (P.on) for (const e of l.getEntries()) P.lt.push({ at: Math.round(e.startTime - P.t0), d: Math.round(e.duration) }); }).observe({ entryTypes: ['longtask'] }); } catch {}
  window.__pStart = () => { P.rows = []; P.lt = []; P.marks = []; P.t0 = performance.now(); P.e0 = performance.timeOrigin + P.t0; P.on = true; };
  window.__pStop = () => { P.on = false; return { rows: P.rows, lt: P.lt, marks: P.marks, e0: P.e0 }; };
  window.__pMark = (n) => P.marks.push([n, Math.round((performance.now() - P.t0) * 10) / 10]);
})();`;

export async function launch({ throttle = 1, init } = {}) {
  const browser = await chromium.launch({ executablePath: process.env.E2E_CHROME, args: ['--autoplay-policy=no-user-gesture-required'] });
  const prof = devices['iPhone 15 Pro Max'];
  const cx = await browser.newContext({ userAgent: prof.userAgent, viewport: { width: W, height: H }, deviceScaleFactor: DSF, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const { body, k } = await poolBody();
  await cx.route('https://www.youtube.com/iframe_api', (x) => x.fulfill({ contentType: 'text/javascript', body: FAKE }));
  await cx.route(/fonts\.g/, (x) => x.abort());
  await cx.route(/i\.ytimg\.com\/vi\/test(\d+)/, (x) => x.fulfill({ contentType: 'image/png', body: mkPng(160, 90, Number(/test(\d+)/.exec(x.request().url())[1]) % 9) }));
  await cx.route(/img\.test\/cover(\d+)/, (x) => x.fulfill({ contentType: 'image/png', body: mkPng(96, 96, Number(/cover(\d+)/.exec(x.request().url())[1]) % 7) }));
  await cx.route('https://stream.test/**', (x) => x.fulfill({ contentType: 'application/vnd.apple.mpegurl', body: '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:10\n#EXT-X-MEDIA-SEQUENCE:0\n' }));
  const pg = await cx.newPage();
  pg.setDefaultTimeout(15000);
  const errors = [];
  pg.on('pageerror', (e) => errors.push(String(e)));
  await pg.addInitScript(() => { window.__ytSlow = true; });
  await pg.addInitScript(FAKE_MEDIA);
  await pg.addInitScript(() => { Object.defineProperty(HTMLMediaElement.prototype, 'readyState', { configurable: true, get() { return this.__src ? 4 : 0; } }); });
  await pg.addInitScript(PROBE);
  if (init) await pg.addInitScript(init);
  await pg.route(/moments\/pool\.enc/, (x) => x.fulfill({ contentType: 'application/json', body }));
  const cdp = await cx.newCDPSession(pg);
  if (throttle > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  await pg.goto(`${URL_BASE}?now=2026-10-23&seed=3#k=${k}`);
  await waitFor(pg, () => !!window.__core?.moment());
  // R90_CSS: nur für Gegenversuche (zum Beispiel Übergang der Farbwelt aus), ändert nichts am Produktcode
  if (process.env.R90_CSS) await pg.addStyleTag({ content: process.env.R90_CSS });
  await pg.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await sleep(300);
  return { browser, cx, pg, cdp, errors };
}

export async function gotoTab(pg, form) {
  const label = { video: 'Video', audio: 'Audio', text: 'Text' }[form];
  await pg.locator(`[data-testid=form-switch] button:has-text("${label}")`).click();
  await waitFor(pg, (f) => window.__core.moment() && (f === 'text' ? !!document.querySelector('[data-testid=text-view]') : window.__core.state() === 1), form, 8000);
  await pg.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await sleep(500);
}

// Echter Touch-Wisch über CDP: Schritte alle stepMs (Befehle werden zeitgesteuert abgeschickt, ohne auf die Bestätigung des Vorgängers zu warten, sonst dehnt der Bildtakt den Wisch).
// dir 'next' = Finger nach oben. frac = Anteil der Höhe, ms = Dauer des Ziehens. Gibt die Epoch-Zeiten von Aufsetzen und Loslassen zurück.
export async function touchSwipe(cdp, { x = W / 2, y0 = H * 0.8, frac = 0.6, ms = 400, dir = 'next', stepMs = 8, hold = 0 } = {}) {
  const sign = dir === 'next' ? -1 : 1;
  const y1 = y0 + sign * H * frac;
  const n = Math.max(2, Math.round(ms / stepMs));
  const send = (type, yy) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: yy, id: 1 }] }).catch(() => {});
  const pend = [];
  const tDown = Date.now();
  pend.push(send('touchStart', y0));
  for (let i = 1; i <= n; i++) {
    const wait = tDown + i * stepMs - Date.now();
    if (wait > 0) await sleep(wait);
    pend.push(send('touchMove', y0 + ((y1 - y0) * i) / n));
  }
  if (hold) await sleep(hold);
  const tUp = Date.now();
  pend.push(send('touchEnd'));
  await Promise.all(pend);
  return { tDown, tUp };
}
// Zug halten: Finger auf, in n Schritten bis frac, bleibt stehen. release() lässt los (vorher kurz ruhen lassen, damit das Tempo beim Loslassen 0 ist).
export async function touchHold(cdp, { x = W / 2, y0 = H * 0.9, frac = 0.5, ms = 600, dir = 'next', stepMs = 8 } = {}) {
  const sign = dir === 'next' ? -1 : 1;
  const y1 = y0 + sign * H * frac;
  const n = Math.max(2, Math.round(ms / stepMs));
  const send = (type, yy) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: yy, id: 1 }] }).catch(() => {});
  const t0 = Date.now();
  await send('touchStart', y0);
  for (let i = 1; i <= n; i++) {
    const wait = t0 + i * stepMs - Date.now();
    if (wait > 0) await sleep(wait);
    send('touchMove', y0 + ((y1 - y0) * i) / n);
  }
  await sleep(150);
  return { release: () => send('touchEnd'), y: y1 };
}
export const SLOW = { frac: 0.6, ms: 400 };
export const FAST = { frac: 0.25, ms: 120 };

export const waitIdle = (pg, timeout = 4000) => waitFor(pg, () => !document.querySelector('.vfeed[data-moving]'), undefined, timeout);
