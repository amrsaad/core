// E2E Offline Stufe 1: Kaltstart ohne Netz mit echtem Service Worker. Erster Start online (der Worker übernimmt erst danach, die App legt
// pool.enc selbst im Cache "moments" ab), dann Netz weg, neue Seite: der Text-Reiter liest, wischt, merkt Gelesenes und sagt, dass er offline ist.
// setOffline trifft in Playwright die Abrufe des Workers nicht. Darum läuft die App über einen kleinen Durchreicher vor <url>: "Netz weg"
// kappt dort jede Verbindung (für Seite und Worker), setOffline meldet es zusätzlich der Seite (navigator.onLine, offline-Ereignis).
// Nur Chromium: WebKit unter Playwright stellt den Service Worker nicht verlässlich nach.
// Aufruf: node tests/e2e/offlinestart.mjs <url> <ausgabeordner>   (vorher npm run build, dann vite preview)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { webcrypto as crypto } from 'node:crypto';
import { createServer, request as httpRequest } from 'node:http';
import { chromium, devices } from 'playwright';
import { onPageError } from './pageerrors.mjs';

const [target = 'http://127.0.0.1:4173/core/', out = 'pipeline/out/e2e-offlinestart'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const FAKE = readFileSync(new URL('./fakeyt.js', import.meta.url), 'utf8');

let down = false;
const upstream = new URL(target);
const proxy = createServer((req, res) => {
  if (down) return req.socket.destroy();
  const q = httpRequest({ hostname: upstream.hostname, port: upstream.port, path: req.url, method: req.method, headers: { ...req.headers, host: upstream.host } }, (a) => {
    res.writeHead(a.statusCode, a.headers);
    a.pipe(res);
  });
  q.on('error', () => req.socket.destroy());
  req.pipe(q);
});
await new Promise((ok) => proxy.listen(0, '127.0.0.1', ok));
const url = `http://127.0.0.1:${proxy.address().port}${upstream.pathname}`;

const raw = crypto.getRandomValues(new Uint8Array(32));
const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
const b64u = (u8) => Buffer.from(u8).toString('base64url');
const mk = (i, extra) => ({ id: `os${i}:1`, videoId: `ostest${String(i).padStart(5, '0')}`, thumb: `${url}apple-touch-icon.png`, start: 1, end: 60, channel: `Kanal ${i % 4}`, videoTitle: 'Test', area: 'brain', topic: ['augen', 'retina', 'linse'][i % 3], hook: `Offline ${i}`, kind: 'regel', createdAt: '2026-10-20T00:00:00Z', cues: [[0, `Line ${i}`]], ...extra });
const moments = [
  ...Array.from({ length: 10 }, (_, i) => mk(i, { form: 'text', author: `Author ${i}`, ref: `Ref ${i}`, sourceUrl: `https://example.org/s/${i}`, license: 'CC BY 4.0', excerpt: `Short passage number ${i} that fits on one screen. Two sentences are enough.` })),
  ...Array.from({ length: 4 }, (_, i) => mk(20 + i, { hls: `https://stream.test/v${i}.m3u8` })),
  ...Array.from({ length: 4 }, (_, i) => mk(30 + i, { audio: true, hls: `https://stream.test/a${i}.mp3` })),
];
const iv = crypto.getRandomValues(new Uint8Array(12));
const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify({ updatedAt: '2026-10-23T00:00:00Z', lastRun: null, moments })));
mkdirSync('dist/moments', { recursive: true });
writeFileSync('dist/moments/pool.enc', JSON.stringify({ v: 1, iv: b64u(iv), ct: b64u(ct) }));
const k = b64u(raw);

// Donnerstag, damit kein Wochenrückblick dazwischenkommt
const APP = url + '?now=2026-10-22&seed=3';
const waitFor = (page, fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout }).then(() => true).catch(() => false);
const readState = (page) => page.evaluate(() => new Promise((res) => { const r = indexedDB.open('core'); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('state'); g.onsuccess = () => { r.result.close(); res(g.result ?? null); }; g.onerror = () => res(null); }; r.onerror = () => res(null); }));
const poolCached = (page) => page.evaluate(async () => !!(await (await caches.open('moments')).match(new URL('/core/moments/pool.enc', location.origin).href, { ignoreVary: true })));
/** Wisch per Touch-Ereignissen wie in phoneview.mjs (der Text-Reiter hört auf onTouchStart und onTouchEnd) */
const touchSwipe = (page, sel, x, y0, y1) => page.evaluate(([q, px, a, b]) => {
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
const tab = (page, label) => page.locator(`[data-testid=form-switch] button:has-text("${label}")`).click();
const statusText = (page) => page.evaluate(() => document.querySelector('.status[data-status=offline]')?.textContent?.trim() ?? null);

const r = { at: new Date().toISOString(), checks: {}, notes: {} };
const c = r.checks;
let browser;
try {
  browser = await chromium.launch(process.env.E2E_CHROME ? { executablePath: process.env.E2E_CHROME } : {});
  const ctx = await browser.newContext({ ...devices['iPhone 15'] });
  await ctx.route('https://www.youtube.com/iframe_api', (x) => x.fulfill({ contentType: 'text/javascript', body: FAKE }));
  await ctx.route(/i\.ytimg\.com|fonts\.g|youtube-nocookie\.com|youtube\.com\/(s|embed)\//, (x) => x.abort());
  const errors = [];

  // 1. Erster Start mit Netz
  let page = await ctx.newPage();
  page.on('pageerror', onPageError(errors));
  await page.goto(`${APP}#k=${k}`);
  c.firstStart = await waitFor(page, () => !!window.__core?.moment());
  c.workerControls = await waitFor(page, () => !!navigator.serviceWorker.controller, undefined, 20000);
  c.poolCached = await waitFor(page, async () => !!(await (await caches.open('moments')).match(new URL('/core/moments/pool.enc', location.origin).href, { ignoreVary: true })), undefined, 15000);
  await tab(page, 'Text');
  c.textTabOnline = await waitFor(page, () => !!document.querySelector('[data-testid=text-view]'));
  c.noOfflineLineOnline = (await statusText(page)) === null;
  await page.waitForTimeout(800);
  await page.close();

  // 2. Netz weg, Kaltstart in einer neuen Seite
  down = true;
  await ctx.setOffline(true);
  // Gegenprobe: auch der Worker hat kein Netz, sonst käme der Pool vom Server und der Test sagte nichts
  const workers = ctx.serviceWorkers();
  c.workerIsOffline = workers.length > 0 && (await workers[0].evaluate(() => fetch('/core/moments/pool.enc?probe', { cache: 'no-store' }).then(() => false, () => true)));
  page = await ctx.newPage();
  page.on('pageerror', onPageError(errors));
  await page.goto(APP);
  c.offlineStart = await waitFor(page, () => !!window.__core?.moment() && !!document.querySelector('[data-testid=text-view]'));
  c.offlineControlled = await page.evaluate(() => !!navigator.serviceWorker.controller && !navigator.onLine);
  c.offlinePoolCached = await poolCached(page);
  const first = await page.evaluate(() => window.__core.moment().id);
  const n = Number(first.slice(2, first.indexOf(':')));
  c.cardShowsText = await waitFor(page, (t) => (document.querySelector('[data-testid=text-view]')?.textContent ?? '').includes(t), `Short passage number ${n} `);
  c.statusReading = await waitFor(page, () => document.querySelector('.status[data-status=offline]')?.textContent?.trim() === 'Offline, reading works');
  await page.screenshot({ path: `${out}/chromium-1-offline-text.png` });
  // Runde 99: die App prüft bei "offline" nach (sofort, dann nach 5 s). Die Probe scheitert am Netz, die Zeile bleibt.
  await page.waitForTimeout(7000);
  c.statusStays = (await statusText(page)) === 'Offline, reading works';

  // 3. Wisch zur nächsten Karte, diese lesen
  await touchSwipe(page, '[data-testid=text-view]', 200, 600, 200);
  c.swipeToNext = await waitFor(page, (id) => !!window.__core.moment() && window.__core.moment().id !== id, first, 8000);
  const second = await page.evaluate(() => window.__core.moment().id);
  const n2 = Number(second.slice(2, second.indexOf(':')));
  c.nextShowsText = await waitFor(page, (t) => (document.querySelector('[data-testid=text-view]')?.textContent ?? '').includes(t), `Short passage number ${n2} `);
  r.notes.cards = [first, second];
  c.markedRead = false;
  for (let i = 0; i < 30 && !c.markedRead; i++) {
    await page.waitForTimeout(500);
    c.markedRead = !!(await readState(page))?.momentSeen?.[second];
  }

  // 4. Die anderen Reiter sagen, was nicht geht
  await tab(page, 'Audio');
  c.statusAudio = await waitFor(page, () => document.querySelector('.status[data-status=offline]')?.textContent?.trim() === 'Offline, audio needs internet');
  await page.screenshot({ path: `${out}/chromium-2-offline-audio.png` });
  await tab(page, 'Video');
  c.statusVideo = await waitFor(page, () => document.querySelector('.status[data-status=offline]')?.textContent?.trim() === 'Offline, videos need internet');
  await page.screenshot({ path: `${out}/chromium-3-offline-video.png` });
  await tab(page, 'Text');
  await page.waitForTimeout(600);

  // 5. Netz zurück, Diagnosezeilen aus dem gespeicherten Stand (die Sitzung wird beim Verlassen hineingefaltet)
  down = false;
  await ctx.setOffline(false);
  c.statusGoes = await waitFor(page, () => !document.querySelector('.status[data-status=offline]'));
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await page.waitForTimeout(600);
  const lines = ((await readState(page))?.diag ?? []).map((e) => e.l);
  r.notes.diag = lines.filter((l) => /^(sw|offline):/.test(l));
  const has = (re) => lines.some((l) => re.test(l));
  c.diagFirstStart = has(/^sw: controlled no$/) && has(/^sw: pool cached (yes|no)/);
  c.diagProbe = has(/^net: probe failed$/) && !has(/^net: probe ok/);
  c.diagOfflineStart = has(/^sw: controlled yes$/) && has(/^offline: start from cache$/) && has(/^sw: pool cached yes/);
  c.noPageErrors = errors.length === 0;
  r.notes.errors = errors.slice(0, 5);
} catch (e) {
  c.crashed = String(e).slice(0, 300);
} finally {
  await browser?.close();
  proxy.closeAllConnections();
  proxy.close();
}
writeFileSync(`${out}/results.json`, JSON.stringify(r, null, 1));
const failed = Object.entries(c).filter(([, v]) => v !== true).map(([kk, v]) => (v === false ? kk : `${kk}=${v}`));
console.log(JSON.stringify(r.notes));
console.log(failed.length ? `FAIL ${failed.join(', ')}` : `ALL GREEN (${Object.keys(c).length} checks)`);
process.exit(failed.length ? 1 : 0);
