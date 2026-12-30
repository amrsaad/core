// E2E Runde 65: Start im Video-Reiter, drei Prüfungen auf sichtbaren und hörbaren Zustand (nur nachgebaute Quellen, kein echtes Netz).
// Pool: HLS-Momente (Form video). Der erste aktive Moment (Hänger folgt dem tatsächlich ersten, nicht einer festen Nummer) liefert nie ein Bild, die anderen sind nach 1,5 s bereit (nachgebauter Nachbar mit Ladezeit).
// Z2 (Vorladen und Wechsel): der erste Nachbar lädt nach 1 s statt nach 3 s. Runde 84: der per Reiter erreichte Moment ohne erstes Bild wird nicht ersetzt, nach 12 s steht die Tippfläche.
// Z3 (Ton nach dem automatischen Wechsel): das <video> des Nachbarn spielt laut. Der Nachbau lehnt play() mit Ton auf einem Element ab, das nie in einer Geste gespielt hat
//    (iOS-Regel, die Geste gilt wie in WebKit für Zeitgeber unter 1 s nach dem Ereignis). Ohne Freischalten in der Geste: "refused NotAllowedError", "muted-retry", Element stumm.
//    Mit: Zeile "video: unlock N elements ok=N", kein muted-retry, Element nicht stumm.
// Z1 (Ambient): die Zeichnung des unscharfen Hintergrunds dauert auf dem Haupt-Thread unter 50 ms (drawImage-Aufrufe gemessen, Zeile "ui: ambient draw N ms on main thread"),
//    und der Hintergrund ist sichtbar, sobald das Video läuft (rotes Vorschaubild färbt die Bühne neben der Karte).
// Aufruf: node tests/e2e/videostart.mjs <url> <ausgabeordner>   (vorher npm run build, dann vite preview). E2E_BROWSERS=webkit,chromium
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { webcrypto as crypto } from 'node:crypto';
import { chromium, devices, webkit } from 'playwright';
import { onPageError } from './pageerrors.mjs';

const [url = 'http://127.0.0.1:4173/core/', out = 'pipeline/out/e2e-videostart'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const FAKE = readFileSync(new URL('./fakeyt.js', import.meta.url), 'utf8');
const raw = crypto.getRandomValues(new Uint8Array(32));
const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
const b64u = (u8) => Buffer.from(u8).toString('base64url');
const mk = (i) => ({ id: `ted-${i}:100`, videoId: `ted-${i}`, start: 0, end: 30, channel: `TED ${i}`, videoTitle: 'Talk', area: ['brain', 'body', 'beat'][i % 3], topic: ['augen', 'retina', 'linse'][i % 3], hook: `Hook ${i}`, kind: 'regel', createdAt: '2026-10-20T00:00:00Z', form: 'video', hls: `https://stream.test/${i}.m3u8`, thumb: 'https://img.test/red.svg' });
const iv = crypto.getRandomValues(new Uint8Array(12));
const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify({ updatedAt: '2026-10-23T00:00:00Z', lastRun: '2026-10-23T00:00:00Z', moments: Array.from({ length: 16 }, (_, i) => mk(i)) })));
const POOL = JSON.stringify({ v: 1, iv: b64u(iv), ct: b64u(ct) });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Vorschaubild 640x360 rot: der Hintergrund hinter der Karte wird rötlich, wenn Ambient gezeichnet ist
const RED = '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#ff2a2a"/></svg>';
const NEIGHBOR_READY_MS = 1500;

const results = { at: new Date().toISOString(), runs: [] };
const targets = (process.env.E2E_BROWSERS ?? 'webkit,chromium').split(',');
// Zwei Ansichten: Handy (Standard, Hintergrund ausgeblendet) und klassisch (&phone=0, Hintergrund sichtbar)
const VIEWS = [{ id: 'phone', qs: '' }, { id: 'classic', qs: '&phone=0' }];

async function scenario(type, name, view) {
  const r = { browser: name, view: view.id, checks: {}, notes: {} };
  results.runs.push(r);
  const c = r.checks;
  let browser;
  try {
    browser = await type.launch(process.env.E2E_CHROME && type === chromium ? { executablePath: process.env.E2E_CHROME } : process.env.E2E_WEBKIT && type === webkit ? { executablePath: process.env.E2E_WEBKIT } : {});
    const ctx = await browser.newContext({ ...devices['iPhone 15'], viewport: { width: 393, height: 852 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
    await ctx.route('https://www.youtube.com/iframe_api', (x) => x.fulfill({ contentType: 'text/javascript', body: FAKE }));
    await ctx.route(/fonts\.g/, (x) => x.abort());
    await ctx.route('https://img.test/**', (x) => x.fulfill({ contentType: 'image/svg+xml', body: RED }));
    await ctx.route('https://stream.test/**', (x) => x.abort());
    const page = await ctx.newPage();
    // Der Nachbau der Medien-Elemente (fakeyt.js) gilt von der ersten Zeile an: ein Start ohne YouTube-API (Stream-Moment) legt seine Elemente vor dem Laden der API an
    await page.addInitScript(FAKE);
    await page.addInitScript((readyMs) => {
      window.__ytStep = 0.1;
      // Geste wie in WebKit: eine Aktivierung (pointerup, touchend, click, keydown) gilt für Zeitgeber unter 1 s danach
      window.__lastAct = -1e9;
      for (const t of ['pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(t, () => { window.__lastAct = performance.now(); }, true);
      // Zeitmessung der Zeichnung des Hintergrunds auf dem Haupt-Thread
      window.__draws = [];
      const D = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (...a) {
        const t0 = performance.now();
        const res = D.apply(this, a);
        if (this.canvas.className === 'vambient' || this.canvas.width === 96) window.__draws.push(performance.now() - t0);
        return res;
      };
      const P = HTMLMediaElement.prototype;
      const num = (el) => Number((/(\d+)\.m3u8/.exec(el.__src || '') || [])[1] ?? -1);
      const L = P.load;
      P.load = function () {
        L.call(this);
        this.__rs = 0;
        const n = num(this);
        if (n < 0) return; // Stille zum Freischalten oder leeres Element
        // Der Hänger trifft den ersten Stream, den der Video-Reiter lädt (der aktive Moment), nicht eine feste Nummer: die Reihenfolge der Warteschlange ist nicht fest
        if (window.__vidOn && window.__hangN === undefined) window.__hangN = n;
        if (n !== window.__hangN) setTimeout(() => { this.__rs = 4; this.dispatchEvent(new Event('canplay')); }, readyMs);
        else setTimeout(() => { this.__rs = 1; }, 25);
      };
      const Pl = P.play;
      P.play = function () {
        // iOS-Regel: Ton ohne Geste nur auf einem Element, das schon in einer Geste gespielt hat
        const gest = window.__ytInGesture() || performance.now() - window.__lastAct < 1000;
        if (gest) this.__unlocked = true;
        if (!this.muted && !this.__unlocked) { (window.__refused ??= []).push(this.__src || ''); return Promise.reject(new DOMException('play() needs a user gesture (nachgebaut)', 'NotAllowedError')); }
        return num(this) === window.__hangN ? new Promise(() => {}) : Pl.call(this);
      };
      Object.defineProperty(P, 'readyState', { configurable: true, get() { return this.__rs ?? 0; } });
      // Runde 87: realistische buffered-Werte zur Attrappe. Mit readyState 3 oder mehr liegt der Clip ganz im Puffer, sonst nichts (das Start-Gate liest buffered).
      Object.defineProperty(P, 'buffered', { configurable: true, get() { const on = (this.__rs ?? 0) >= 3; return { length: on ? 1 : 0, start: () => 0, end: () => (on ? 600 : 0) }; } });
    }, NEIGHBOR_READY_MS);
    const errors = [];
    page.on('pageerror', onPageError(errors));
    await page.route(/moments\/pool\.enc/, (x) => x.fulfill({ contentType: 'application/json', body: POOL }));
    await page.goto(`${url}?now=2026-10-22&seed=3${view.qs}#k=${b64u(raw)}`);
    await page.waitForSelector('[data-testid=form-switch]');
    const diag = async () => page.evaluate(() => window.__core.diag());
    // Reiterwechsel wie am Gerät: erst Audio, dann Video (der Video-Feed baut seine Player in der Geste des Tipps)
    await page.click('[data-testid=form-switch] >> text=Audio');
    await sleep(1500);
    await page.evaluate(() => { window.__vidOn = true; });
    await page.click('[data-testid=form-switch] >> text=Video');
    const tTab = Date.now();
    // Beobachten: wann erscheint die Zeile "neighbor preload start" (20 s lang)
    // Runde 84: der Moment ist per Reiterwechsel (Nutzer) erreicht. Er wird nicht ersetzt: kein "video: switch", Zeile "no skip while loading ... via=tab", nach 12 s die Tippfläche.
    // Der frühere Wechsel nach 2,5 bis 3,5 s gilt nur noch für Momente ohne Nutzer (e2e loadhold, Fall B). Z3 (Ton des Nachbarn) prüft hier der Sprung auf den bereiten Nachbarn danach.
    let preloadAt = null;
    let tapAt = null;
    while (Date.now() - tTab < 20_000) {
      await sleep(100);
      const d0 = await diag();
      if (preloadAt === null && d0.some((l) => /video: neighbor preload start ted-\d+:\d+ \(deadline/.test(l))) preloadAt = Date.now() - tTab;
      if (tapAt === null && d0.some((l) => /video: waiting for tap ted-\d+:\d+ \(slow start\)/.test(l))) tapAt = Date.now() - tTab;
    }
    const d1 = await diag();
    const hung = await page.evaluate(() => window.__hangN);
    r.notes.hungN = hung;
    r.notes.preloadStartMs = preloadAt;
    r.notes.tapAtMs = tapAt;
    c.hungStart = hung !== undefined && (await page.evaluate(() => window.__core.moment().id)) === `ted-${hung}:100`;
    c.noSwitchWhileLoading = !d1.some((l) => /video: switch ted-\d+:\d+ -> /.test(l)) && d1.some((l) => /^video: no skip while loading ted-\d+:\d+ via=tab waited=\d+( rs=\d ns=\d host=\S+)?$/.test(l));
    c.tapSurfaceAfter12s = tapAt !== null && tapAt >= 11_000 && tapAt <= 18_000;
    c.preloadWithin2200 = preloadAt !== null && preloadAt <= 2200;
    // Z3: der Sprung auf den bereiten Nachbarn: sein <video> spielt laut (freigeschaltet im Tipp auf den Reiter), kein abgelehntes play(), kein muted-retry
    await page.evaluate(() => window.__core.next());
    await sleep(2500);
    const d = await diag();
    r.notes.diag = d.filter((l) => /video: (switch|no ready|neighbor|unlock|no skip|waiting)|hls play|hls load|ui: ambient|first-frame/.test(l)).slice(-40);
    const snd = await page.evaluate(() => ({ playing: [...document.querySelectorAll('video')].filter((v) => v.paused === false).map((v) => ({ muted: v.muted })), refused: window.__refused ?? [] }));
    r.notes.sound = snd;
    c.neighborPlaysLoud = snd.playing.length === 1 && snd.playing[0].muted === false;
    c.noRefusedPlay = !d.some((l) => /hls play#\d+ refused/.test(l)) && !snd.refused.some((u) => !new RegExp(`/${hung}\\.m3u8$`).test(u));
    c.noMutedRetry = !d.some((l) => /muted-retry/.test(l));
    const un = d.find((l) => /^video: unlock \d+ elements/.test(l));
    const m = /unlock (\d+) elements ok=(\d+) rejected=0 timeout=0 skipped=\d+ after \d+ ms$/.exec(un ?? '');
    c.unlockLineAllOk = !!m && Number(m[1]) > 0 && m[1] === m[2];
    // Z1: Zeichnung des Hintergrunds
    const draws = await page.evaluate(() => window.__draws);
    r.notes.drawCount = draws.length;
    r.notes.drawMaxMs = Math.round(Math.max(0, ...draws) * 10) / 10;
    const lines = d.filter((l) => /^ui: ambient draw [\d.]+ ms on main thread, load \d+ ms$/.test(l));
    r.notes.drawLines = lines.slice(0, 6);
    if (view.id === 'phone') {
      // Die Fläche ist ausgeblendet: kein Laden, keine Zeichnung, eine Zeile in der Diag
      c.ambientNotDrawnWhenHidden = draws.length === 0 && lines.length === 0 && d.filter((l) => /^ui: ambient skipped, surface hidden/.test(l)).length === 1;
    } else {
      c.drawUnder50 = draws.length > 0 && Math.max(...draws) < 50;
      c.drawLine = lines.length > 0 && lines.every((l) => Number(/draw ([\d.]+) ms/.exec(l)[1]) < 50);
      const shot = await page.screenshot({ clip: { x: 2, y: 600, width: 4, height: 4 } });
      const rgb = await page.evaluate(async (b64) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const cv = document.createElement('canvas');
        cv.width = img.width;
        cv.height = img.height;
        const g = cv.getContext('2d');
        g.drawImage(img, 0, 0);
        return Array.from(g.getImageData(1, 1, 1, 1).data.slice(0, 3));
      }, shot.toString('base64'));
      r.notes.stagePixel = rgb;
      // rotes Bild, gedeckelt auf 96 und mit Deckkraft: Rot hebt sich vom Blau ab
      c.ambientVisible = rgb[0] - rgb[2] >= 8;
    }
    await page.screenshot({ path: `${out}/screen-${name}-${view.id}.png` });
    c.noErrors = errors.length === 0;
    if (errors.length) r.notes.errors = errors.slice(0, 3);
  } catch (e) {
    r.error = String(e);
  } finally {
    await browser?.close();
  }
}
// Runde 65 (2. Nachbesserung): jede Ausgabe geht synchron nach stdout (writeSync), kein process.exit mit offenem Puffer, und jede Ausnahme oder rote Prüfung steht mit Messwerten im Protokoll.
import { writeSync } from 'node:fs';
const say = (t) => { try { writeSync(1, t + '\n'); } catch { /* stdout zu */ } };
process.on('uncaughtException', (e) => { say(`videostart: Ausnahme ${e && e.stack ? e.stack : e}`); process.exitCode = 1; });
process.on('unhandledRejection', (e) => { say(`videostart: unbehandelte Ablehnung ${e && e.stack ? e.stack : e}`); process.exitCode = 1; });
say(`videostart: Start ${url} Browser ${targets.join(',')} Ausgabe ${out}`);
try {
  for (const [name, type] of [['webkit', webkit], ['chromium', chromium]].filter(([n]) => targets.includes(n))) for (const view of VIEWS) await scenario(type, name, view);
} catch (e) {
  say(`videostart: Ausnahme im Ablauf ${e && e.stack ? e.stack : e}`);
  results.runs.push({ browser: '?', view: '?', checks: {}, notes: {}, error: String(e) });
}
writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 1));
const bad = results.runs.flatMap((r) => [...(r.error ? [`${r.browser}/${r.view}: ${r.error}`] : []), ...Object.entries(r.checks).filter(([, v]) => v !== true).map(([n]) => `${r.browser}/${r.view}: ${n}`)]);
for (const r of results.runs) {
  const red = Object.entries(r.checks).filter(([, v]) => v !== true);
  say(`${r.browser}/${r.view}: ${r.error ? 'FEHLER ' + r.error : red.length ? 'ROT ' + red.map(([n, v]) => `${n}=${v}`).join(', ') : 'grün'}`);
  if (red.length || r.error) say(`  Messwerte ${JSON.stringify({ ...r.notes, diag: (r.notes.diag ?? []).slice(-40) })}`);
}
say(JSON.stringify({ ok: !bad.length, bad, runs: results.runs.map((r) => ({ browser: r.browser, view: r.view, notes: r.notes })) }, null, 1));
process.exitCode = bad.length ? 1 : 0;
