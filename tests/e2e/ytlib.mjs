// Runde 84: gemeinsame Hilfen für ytdeck.mjs und loadhold.mjs (erfundene Testmomente, Seite im iPhone-Profil mit dem Nachbau fakeyt.js, Wisch- und Warte-Hilfen).
import { readFileSync } from 'node:fs';
import { webcrypto as crypto } from 'node:crypto';
import { chromium, devices } from 'playwright';
import { onPageError } from './pageerrors.mjs';

export const FAKE = readFileSync(new URL('./fakeyt.js', import.meta.url), 'utf8');
const FAKE_MEDIA = FAKE.slice(FAKE.indexOf('// Eigene Streams'));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pad = (i, n) => String(i).padStart(n, '0');
const base = { channel: 'Kanal', videoTitle: 'Testvideo', area: 'beat', topic: 'augen', kind: 'regel', createdAt: '2026-10-20T00:00:00Z' };
/** YouTube-Moment (elf Zeichen lange Kennung, erfunden). len: Länge des Ausschnitts in Sekunden */
export const ytM = (i, len = 60) => ({ ...base, id: `vd${pad(i, 9)}:100`, videoId: `vd${pad(i, 9)}`, start: 100, end: 100 + len, hook: `Testmoment YouTube ${i}, ein Satz` });
/** Eigener Stream (HLS) im Video-Reiter */
export const hlsM = (i, len = 60) => ({ ...base, id: `hv-${i}:100`, videoId: `hv-${i}`, start: 0, end: len, hook: `Testmoment Stream ${i}, ein Satz`, form: 'video', hls: `https://stream.test/${i}.m3u8`, thumb: 'https://img.test/white.svg' });
export const audM = (i) => ({ ...base, id: `au-${i}:100`, videoId: `au-${i}`, start: 0, end: 60, hook: `Testmoment Audio ${i}, ein Satz`, form: 'audio', audio: true, hls: `https://stream.test/${i}.m3u8`, area: 'brain' });
export const txtM = (i) => ({ ...base, id: `tx-${i}:100`, videoId: `texto${pad(i, 5)}`, start: 100, end: 160, hook: `Testmoment Text ${i}, ein Satz`, form: 'text', excerpt: 'Kurzer erfundener Textabschnitt fuer den Test. Zwei Saetze genuegen.', area: 'body', author: 'Autor', ref: 'Ref', license: 'CC BY 4.0', sourceUrl: 'https://example.org/s' });

export async function makePool(moments) {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify({ updatedAt: '2026-10-23T00:00:00Z', lastRun: '2026-10-23T00:00:00Z', moments })));
  return { pool: JSON.stringify({ v: 1, iv: Buffer.from(iv).toString('base64url'), ct: Buffer.from(ct).toString('base64url') }), k: Buffer.from(raw).toString('base64url') };
}

const WHITE = '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#ffffff"/></svg>';
// iOS-Regel für play() der Stream-Elemente (wie phoneview.mjs und audiotab.mjs): angenommen nur in pointerup, touchend, click oder keydown ohne Bewegung des Fingers
export const IOS_RULE = () => {
  const ALLOWED = ['pointerup', 'touchend', 'click', 'keydown'];
  window.__ev = 'none'; window.__moved = false; window.__refused = 0;
  for (const t of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click', 'keydown']) {
    window.addEventListener(t, (e) => { if (e.type === 'pointerdown') window.__moved = false; window.__ev = e.type; setTimeout(() => { window.__ev = 'none'; }, 0); }, { capture: true, passive: true });
  }
  window.addEventListener('pointermove', (e) => { if (e.buttons) window.__moved = true; }, { capture: true, passive: true });
  const P = HTMLMediaElement.prototype;
  const orig = P.play;
  P.play = function () {
    const ok = this.__played || (ALLOWED.includes(window.__ev) && !window.__moved);
    if (!ok) { window.__refused++; return Promise.reject(new DOMException('play() needs a user gesture', 'NotAllowedError')); }
    return orig.call(this).then(() => { this.__played = true; });
  };
};

/** Seite im iPhone-Profil (393x852). query: z.B. '&yt=deck'. step: Videosekunden je 100 ms im Nachbau (0.1 = Echtzeit). */
export async function openPage(browser, { pool, k, url, query = '', step = 0.1, iosYt = true, iosRule = true, init = null }) {
  const cx = await browser.newContext({ ...devices['iPhone 14'], viewport: { width: 393, height: 852 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  await cx.route('https://www.youtube.com/iframe_api', (x) => x.fulfill({ contentType: 'text/javascript', body: FAKE }));
  await cx.route(/i\.ytimg\.com|fonts\.g/, (x) => x.abort());
  await cx.route('https://img.test/**', (x) => x.fulfill({ contentType: 'image/svg+xml', body: WHITE }));
  await cx.route('https://stream.test/**', (x) => x.fulfill({ contentType: 'application/vnd.apple.mpegurl', body: '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:10\n#EXT-X-MEDIA-SEQUENCE:0\n' }));
  const pg = await cx.newPage();
  pg.setDefaultTimeout(15000);
  const errors = [];
  pg.on('pageerror', onPageError(errors));
  await pg.addInitScript((a) => { window.__ytStep = a.step; if (a.iosYt) window.__ytIos = true; }, { step, iosYt });
  await pg.addInitScript(FAKE_MEDIA);
  // Stream-Elemente: mit Quelle sofort bereit (readyState 4), wie phoneview.mjs
  await pg.addInitScript(() => { Object.defineProperty(HTMLMediaElement.prototype, 'readyState', { configurable: true, get() { return this.__src ? 4 : 0; } }); });
  if (iosRule) await pg.addInitScript(IOS_RULE);
  if (init) await pg.addInitScript(init);
  await pg.route(/moments\/pool\.enc/, (x) => x.fulfill({ contentType: 'application/json', body: pool }));
  await pg.goto(`${url}?now=2026-10-23&seed=3${query}#k=${k}`);
  await waitFor(pg, () => !!window.__core?.moment(), undefined, 12000);
  await settle(pg);
  return { cx, pg, errors };
}

export const waitFor = async (page, fn, arg, timeout = 8000) => {
  try { await page.waitForFunction(fn, arg, { timeout, polling: 100 }); return true; } catch { return false; }
};
export const settle = async (pg) => { await pg.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await pg.waitForTimeout(150); };
export const diag = (pg) => pg.evaluate(() => window.__core.diag());
export const TABS = { video: 'Video', audio: 'Audio', text: 'Text' };
/** Reiter per Tipp auf die Taste */
export async function tapTab(pg, form) {
  await pg.locator(`[data-testid=form-switch] button:has-text("${TABS[form]}")`).click();
  await settle(pg);
}
/** Waagerechter Wisch mit Touch-Ereignissen (Chromium: über CDP), von x0 nach x1 */
export async function touchSwipe(cx, pg, x0, x1, y) {
  const cdp = await cx.newCDPSession(pg);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] });
  for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * i) / 8, y }] }); await pg.waitForTimeout(16); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}
/** Senkrechter Wisch nach oben (nächster Moment) mit der Maus, wie phoneview.mjs */
export async function swipeUp(pg) {
  await pg.mouse.move(200, 620);
  await pg.mouse.down();
  for (let i = 1; i <= 8; i++) { await pg.mouse.move(200, 620 - i * 55); await pg.waitForTimeout(16); }
  await pg.mouse.up();
}
export const cur = (pg) => pg.evaluate(() => window.__core.moment()?.id ?? null);
/** Einen Moment als nächsten legen (ohne ihn zu zeigen) */
export const arrange = (pg, ids) => pg.evaluate((a) => { window.__core.arrange(a); return window.__core.queue().slice(window.__core.idx() + 1, window.__core.idx() + 1 + a.length); }, ids);
/** Geht per goTo zu einem Moment, der als nächster steht, wie ein Tipp auf Weiter (kein Wisch) */
export async function showMoment(pg, id) {
  if ((await cur(pg)) === id) return;
  for (let t = 0; t < 6; t++) {
    const went = await pg.evaluate((i) => { window.__core.arrange([i]); if (window.__core.queue()[window.__core.idx() + 1] !== i) return false; window.__core.next(); return true; }, id);
    if (went && (await waitFor(pg, (i) => window.__core.moment()?.id === i, id, 3000))) break;
    await pg.waitForTimeout(300);
  }
  await pg.waitForTimeout(400);
}
export const launch = () => chromium.launch(process.env.E2E_CHROME ? { executablePath: process.env.E2E_CHROME } : {});
