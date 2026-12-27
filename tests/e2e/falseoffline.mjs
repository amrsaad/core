// E2E Runde 99: der Browser meldet dauerhaft "offline" (navigator.onLine === false), das Netz geht aber (iPhone, 27.12.2026: 5G und
// "Offline, reading works", zwei Tage kein Sync). Die App prüft mit ping.txt nach, überstimmt den Browser und gleicht ab. Fällt das Netz dann
// wirklich weg, sagt sie nach der nächsten Prüfung (2 Minuten) und ihrer Bestätigung (Runde 100) wieder offline. Echter Service Worker: die App läuft wie in
// offlinestart.mjs über einen Durchreicher vor <url>, der die ping.txt Anfragen am Server zählt (eine Antwort aus dem Worker käme dort nie an).
// Nur Chromium. Aufruf: node tests/e2e/falseoffline.mjs <url> <ausgabeordner>   (vorher npm run build, dann vite preview)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { webcrypto as crypto } from 'node:crypto';
import { createServer, request as httpRequest } from 'node:http';
import { chromium, devices } from 'playwright';
import { onPageError } from './pageerrors.mjs';

const [target = 'http://127.0.0.1:4173/core/', out = 'pipeline/out/e2e-falseoffline'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const FAKE = readFileSync(new URL('./fakeyt.js', import.meta.url), 'utf8');
const TOKEN = 'github_pat_E2ETESTTOKEN0123456789_abcdefghijklmnopqrstuvwxyz';

let down = false;
const pings = { up: 0, down: 0 };
const upstream = new URL(target);
const proxy = createServer((req, res) => {
  if (req.url.includes('/ping.txt')) pings[down ? 'down' : 'up']++;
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
const seal = async (text) => {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv, ct: new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text))) };
};
const moments = Array.from({ length: 8 }, (_, i) => ({ id: `fo${i}:1`, videoId: `fotest${String(i).padStart(5, '0')}`, thumb: `${url}apple-touch-icon.png`, start: 1, end: 60, channel: 'Test', videoTitle: 'Test', area: 'brain', topic: 'augen', hook: `False offline ${i}`, kind: 'regel', createdAt: '2026-10-20T00:00:00Z', cues: [[0, `Line ${i}`]], form: 'text', author: `Author ${i}`, ref: `Ref ${i}`, sourceUrl: `https://example.org/s/${i}`, license: 'CC BY 4.0', excerpt: `Short passage number ${i} that fits on one screen.` }));
const pool = await seal(JSON.stringify({ updatedAt: '2026-10-23T00:00:00Z', lastRun: null, moments }));
mkdirSync('dist/moments', { recursive: true });
writeFileSync('dist/moments/pool.enc', JSON.stringify({ v: 1, iv: b64u(pool.iv), ct: b64u(pool.ct) }));
// Token wie vault.encryptToken: base64url(iv + ct)
const tok = await seal(TOKEN);
const link = `${url}?now=2026-10-22&seed=3&uploadgap=0#k=${b64u(raw)}&t=${b64u(Buffer.concat([tok.iv, tok.ct]))}`;

/** Nachgebaute GitHub API wie in sync.mjs, hier nur Lesen und Schreiben einer Datei. Ohne Netz bricht sie selbst ab. */
const api = { gets: 0, puts: 0, file: null };
const github = async (route, request) => {
  if (down) return route.abort('internetdisconnected');
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, accept, content-type, x-github-api-version', 'access-control-allow-methods': '*' };
  const json = (status, body) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  if ((await request.allHeaders()).authorization !== `Bearer ${TOKEN}`) return json(401, {});
  if (request.method() === 'GET') {
    api.gets++;
    if (!api.file || !new URL(request.url()).pathname.endsWith('core-state.enc')) return json(404, {});
    return json(200, { sha: api.file.sha, size: api.file.text.length, encoding: 'base64', content: Buffer.from(api.file.text).toString('base64') });
  }
  const body = JSON.parse(request.postData());
  if ((api.file?.sha ?? undefined) !== body.sha) return json(409, {});
  api.file = { text: Buffer.from(body.content, 'base64').toString('utf8'), sha: `sha${++api.puts}` };
  return json(200, { content: { sha: api.file.sha } });
};

const waitFor = (page, fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout }).then(() => true).catch(() => false);
const offlineLine = () => !!document.querySelector('.status[data-status=offline]');
const noOfflineLine = () => !document.querySelector('.status[data-status=offline]');
const diagLines = async (page) => {
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await page.waitForTimeout(600);
  return page.evaluate(() => new Promise((res) => { const r = indexedDB.open('core'); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('state'); g.onsuccess = () => { r.result.close(); res((g.result?.diag ?? []).map((e) => e.l)); }; g.onerror = () => res([]); }; r.onerror = () => res([]); }));
};

const r = { at: new Date().toISOString(), checks: {}, notes: {} };
const c = r.checks;
let browser;
try {
  browser = await chromium.launch(process.env.E2E_CHROME ? { executablePath: process.env.E2E_CHROME } : {});
  const ctx = await browser.newContext({ ...devices['iPhone 15'] });
  await ctx.addInitScript(() => { Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }); });
  await ctx.route('https://www.youtube.com/iframe_api', (x) => x.fulfill({ contentType: 'text/javascript', body: FAKE }));
  await ctx.route(/i\.ytimg\.com|fonts\.g|youtube-nocookie\.com|youtube\.com\/(s|embed)\//, (x) => x.abort());
  await ctx.route('https://api.github.com/**', github);
  const errors = [];
  const page = await ctx.newPage();
  page.on('pageerror', onPageError(errors));

  // 1. Erster Start: der Browser sagt offline, das Netz geht
  await page.goto(link);
  // Der Pool hat nur Text-Momente, die Statuszeile steht im Feed des Text-Reiters
  const toText = async () => {
    await page.locator('[data-testid=form-switch] button:has-text("Text")').click();
    return waitFor(page, () => !!window.__core?.moment() && !!document.querySelector('[data-testid=text-view]'));
  };
  c.start = await toText();
  c.browserSaysOffline = await page.evaluate(() => navigator.onLine === false);
  c.statusGoes = await waitFor(page, noOfflineLine, undefined, 6000);
  c.probeReachedServer = pings.up > 0;
  // Der Sync bleibt nicht in der Offline-Pause: er ruft von selbst bei GitHub ab (ohne Sync now)
  for (let i = 0; i < 100 && api.gets === 0; i++) await page.waitForTimeout(200);
  c.gitHubReached = api.gets > 0;
  c.syncNoError = await waitFor(page, () => !!window.__sync?.status().hasToken && !window.__sync.status().error);

  // 2. Neu laden, jetzt mit kontrollierendem Service Worker: die Probe geht trotzdem bis zum Server
  c.workerControls = await waitFor(page, () => !!navigator.serviceWorker.controller, undefined, 20000);
  const before = pings.up;
  const getsBefore = api.gets;
  await page.goto(`${url}?now=2026-10-22&seed=3&uploadgap=0`);
  c.controlledStart = (await toText()) && (await page.evaluate(() => !!navigator.serviceWorker.controller));
  c.controlledStatusGoes = await waitFor(page, noOfflineLine, undefined, 6000);
  c.controlledProbeReachedServer = pings.up > before;
  for (let i = 0; i < 100 && api.gets === getsBefore; i++) await page.waitForTimeout(200);
  c.controlledGitHubReached = api.gets > getsBefore;
  c.pingNotCached = await page.evaluate(async () => {
    for (const n of await caches.keys()) if ((await (await caches.open(n)).keys()).some((q) => q.url.includes('ping.txt'))) return false;
    return true;
  });
  const up = await diagLines(page);
  r.notes.diagUp = up.filter((l) => l.startsWith('net: '));
  c.diagOverruled = up.includes('net: browser offline') && up.includes('net: probe ok, treating as online');
  await page.screenshot({ path: `${out}/chromium-1-overruled.png` });

  // 3. Netz wirklich weg (ohne jedes Ereignis): höchstens 120 s bis zur Prüfung, 4 s Limit, 5 s bis zur zweiten Probe, 4 s Limit (133 s), dazu 27 s Reserve
  down = true;
  const t0 = Date.now();
  c.offlineAgain = await waitFor(page, offlineLine, undefined, 160_000);
  r.notes.offlineAfterS = Math.round((Date.now() - t0) / 1000);
  c.probeTriedWhileDown = pings.down > 0;
  c.pingFailsWhileDown = await page.evaluate(() => fetch('/core/ping.txt?check', { cache: 'no-store' }).then(() => false, () => true));
  const gone = await diagLines(page);
  c.diagConfirmed = gone.indexOf('net: probe missed, retrying') >= 0 && gone.indexOf('net: probe missed, retrying') < gone.lastIndexOf('net: probe failed');
  c.diagFailed = gone.includes('net: probe failed');
  await page.screenshot({ path: `${out}/chromium-2-offline.png` });

  // 4. Netz wieder da: die Staffelung (5 s zuerst) findet es von selbst
  down = false;
  c.onlineAgain = await waitFor(page, noOfflineLine, undefined, 40_000);
  c.noPageErrors = errors.length === 0;
  r.notes.pings = pings;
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
