// E2E Runde 63 (Nachbesserung), angepasst in Runde 75: bei eingeschalteten Untertiteln steht das Titelbild fest als 48-px-Quadrat (Radius 12) in der Meta-Zeile (Bild, Bereich und Kanal, Titel, Öffnen-Symbol).
// Runde 75: der Titel ist auf zwei Zeilen begrenzt (Auslassung), Untertitel an und aus schaltet das Blatt hinter den drei Punkten (kein CC-Knopf mehr), ohne Untertitel steht das große Titelbild mit dem Titel darunter.
// Profile 393x852 (Standalone, Kopfleiste 112 px) und 375x667. Je lateinisch und arabisch: Hook 1, 2 und 4 Zeilen mit Bild, ohne thumb, Ladefehler, dazu Leerlauf (erster Cue bei 6 s) und CC aus.
// Geprüft wird: genau 48 px, in der Meta-Zeile links vom Öffnen-Symbol, keine Überschneidung mit Chip, Kanalname, Öffnen-Symbol und Hook, ganz im Fenster, echte Sichtbarkeit (Deckkraft der Ahnen, kein Beschnitt,
// Pixel der Fläche nicht einfarbig), Stelle ruhig beim Laden und beim Zeilenwechsel (0 px), Karte nie leer, Diagnose "cover:" je Moment genau ein Urteil und höchstens eine arrived-Zeile (auch bei CC aus und an
// und bei Fensterhöhe 852 auf 800 und zurück). Nur erfundene Testdaten.
// Aufruf: node tests/e2e/coverslot.mjs <url> <ausgabeordner>   (vorher npm run build, dann vite preview). E2E_BROWSERS=chromium,webkit
import { mkdirSync, writeFileSync } from 'node:fs';
import { webcrypto as crypto } from 'node:crypto';
import { deflateSync as zlibSync } from 'node:zlib';
import { chromium, devices, webkit } from 'playwright';
import { readFileSync } from 'node:fs';
import { onPageError } from './pageerrors.mjs';

const [url = 'http://127.0.0.1:4173/core/', out = 'pipeline/out/e2e-coverslot'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const FAKE = readFileSync(new URL('./fakeyt.js', import.meta.url), 'utf8');
const FAKE_MEDIA = FAKE.slice(FAKE.indexOf('// Eigene Streams'));

const EN = 'Dieser Untertitel ist absichtlich lang, damit er auf dem Handy über mehr als zwei Zeilen umbricht und die Zeilenfläche füllt.';
const AR = 'هذا سطر تجريبي طويل جدا يمتد على عدة أسطر في الهاتف المحمول لأن الجملة لا تنتهي بسرعة ولا بد أن تلتف.';
const CUES = [[0, EN], [2, 'Zweite Zeile, kurz.'], [4, EN], [7, 'Vierte.']];
const CUES_AR = [[0, AR], [2, 'هذا سطر تجريبي ثان قصير.'], [4, AR], [7, 'الرابع.']];
const CUES_AR_LATE = [[6, AR], [8, 'هذا سطر تجريبي ثان قصير.'], [10, AR]];
const LONGCH = 'Kanal mit einem sehr langen Namen, der nie in die Zeile passt und gekürzt werden muss';
const HOOK = {
  lat1: 'Testmoment, kurz',
  lat2: 'Testmoment mit etwas Text und zwei Zeilen',
  lat4: 'Testmoment 200 brain, ein Satz mit mehr Text, damit der Titel genau vier Zeilen hat',
  ar1: 'عنوان تجريبي',
  ar2: 'هذا عنوان تجريبي طويل قليلا للحظة الاختبار',
  ar4: 'هذا عنوان تجريبي طويل قليلا للحظة الاختبار ويمتد على عدة أسطر في الهاتف المحمول حتى يصل إلى أربعة أسطر كاملة في الشاشة الصغيرة',
};
const mk = (i, extra) => ({
  id: `test${String(i).padStart(7, '0')}:100`, videoId: `test${String(i).padStart(7, '0')}`, start: 100, end: 160, channel: `Kanal ${i}`, videoTitle: `Testvideo ${i}`, area: 'brain', topic: 'augen', hook: HOOK.lat4, kind: 'regel',
  createdAt: '2026-10-20T00:00:00Z', cues: CUES, excerpt: 'Auszug.', form: 'audio', audio: true, hls: `https://stream.test/${i}.m3u8`,
  recall: { question: `What follows from moment ${i}?`, options: ['A', 'B', 'C'], correct: 1, why: 'Because.' }, ...extra,
});
const mkPng = (W, H) => {
  const rows = [];
  for (let y = 0; y < H; y++) { const row = Buffer.alloc(1 + W * 3); for (let x = 0; x < W; x++) { const g = (x % 16 < 2 || y % 16 < 2) ? 235 : 0; row[1 + x * 3] = Math.min(255, 40 + x * 2 + g); row[2 + x * 3] = Math.min(255, 90 + y * 2 + g); row[3 + x * 3] = Math.min(255, 160 - x + g); } rows.push(row); }
  const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let r = 0xffffffff; for (const x of b) r = t[(r ^ x) & 255] ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const cr = Buffer.alloc(4); cr.writeUInt32BE(crc(td)); return Buffer.concat([len, td, cr]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlibSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
};
const PNG = mkPng(96, 96);
// Fälle: Name, Moment, Sprache, Hook-Länge, Bild (cover: sofort, slow: zurückgehalten, none: ohne thumb, broken: Ladefehler), erwartete Hook-Zeilen bei 393x852
const CASES = [
  ['lat4', 200, 'lat', 'lat4', 'slow', 4], ['lat2', 206, 'lat', 'lat2', 'cover', 2], ['lat1', 202, 'lat', 'lat1', 'cover', 1],
  ['ar4', 205, 'ar', 'ar4', 'cover', 4], ['ar2', 201, 'ar', 'ar2', 'cover', 2], ['ar1', 207, 'ar', 'ar1', 'cover', 1],
  ['lat-ohne-thumb', 203, 'lat', 'lat4', 'none', 4], ['ar-ohne-thumb', 208, 'ar', 'ar2', 'none', 2],
  ['lat-ladefehler', 204, 'lat', 'lat2', 'broken', 2], ['ar-ladefehler', 209, 'ar', 'ar2', 'broken', 2],
];
const MS = CASES.map(([, n, lang, hk, img]) => mk(n, { hook: HOOK[hk], ...(lang === 'ar' ? { cues: CUES_AR } : {}), ...(n === 200 || n === 205 ? { channel: LONGCH } : {}),
  ...(img === 'none' ? {} : { thumb: `https://img.test/${img === 'slow' ? 'slow' : img === 'broken' ? 'broken' : 'cover'}${n}.png` }) }));
// Leerlauf: arabisch, Hook 4 Zeilen, erster Cue bei 6 s, Bild sofort
// Diagnose: 212 Bild sofort, 211 Bild nach 900 ms (Urteil late, dann arrived), beide vorher nie gezeigt
MS.push(mk(212, { hook: HOOK.lat2, thumb: 'https://img.test/cover212.png' }), mk(211, { hook: HOOK.lat2, thumb: 'https://img.test/late211.png' }));
MS.push(mk(210, { hook: HOOK.ar4, cues: CUES_AR_LATE, thumb: 'https://img.test/cover210.png' }));
const raw = crypto.getRandomValues(new Uint8Array(32));
const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
const poolOf = async (list) => {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify({ updatedAt: '2026-10-23T00:00:00Z', lastRun: '2026-10-23T00:00:00Z', moments: list })));
  return JSON.stringify({ v: 1, iv: Buffer.from(iv).toString('base64url'), ct: Buffer.from(ct).toString('base64url') });
};
const k = Buffer.from(raw).toString('base64url');
const idOf = (i) => `test${String(i).padStart(7, '0')}:100`;
const PROFILES = [
  { name: '393x852', width: 393, height: 852, device: 'iPhone 14', safeT: 59, safeB: 34, standalone: true },
  { name: '375x667', width: 375, height: 667, device: 'iPhone SE', safeT: 20, safeB: 0 },
];
const waitFor = async (page, fn, arg, timeout = 6000) => { try { await page.waitForFunction(fn, arg, { timeout, polling: 100 }); return true; } catch { return false; } };
const shared = new Map();
/** Hält die Antwort auf img.test/late an, bis HOLD.p erfüllt ist (Bild kommt gezielt nach dem Urteil late) */
const HOLD = { p: Promise.resolve() };

async function open(type, size, pool, release) {
  shared.set(type, shared.get(type) ?? await type.launch(process.env.E2E_CHROME && type === chromium ? { executablePath: process.env.E2E_CHROME } : {}));
  const prof = devices[size.device];
  const cx = await shared.get(type).newContext({ ...prof, viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  await cx.addInitScript(({ t, b }) => {
    const put = () => { if (!document.documentElement) return false; const s = document.createElement('style'); s.textContent = `:root{--safe-top:${t}px;--safe-bottom:${b}px}`; document.documentElement.appendChild(s); return true; };
    if (!put()) document.addEventListener('readystatechange', put, { once: true });
  }, { t: size.safeT, b: size.safeB });
  await cx.route('https://www.youtube.com/iframe_api', (x) => x.fulfill({ contentType: 'text/javascript', body: FAKE }));
  await cx.route(/i\.ytimg\.com|fonts\.g/, (x) => x.abort());
  await cx.route(/img\.test\/cover/, (x) => x.fulfill({ contentType: 'image/png', body: PNG }));
  await cx.route(/img\.test\/slow/, async (x) => { await release; await x.fulfill({ contentType: 'image/png', body: PNG }); });
  await cx.route(/img\.test\/late/, async (x) => { await HOLD.p; await x.fulfill({ contentType: 'image/png', body: PNG }); });
  await cx.route(/img\.test\/broken/, (x) => x.abort());
  await cx.route('https://stream.test/**', (x) => x.fulfill({ contentType: 'application/vnd.apple.mpegurl', body: '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:10\n#EXT-X-MEDIA-SEQUENCE:0\n' }));
  const pg = await cx.newPage();
  const errors = [];
  pg.on('pageerror', onPageError(errors));
  if (size.standalone) await pg.addInitScript(() => { Object.defineProperty(window.screen, 'height', { get: () => 852 }); Object.defineProperty(navigator, 'standalone', { get: () => true, configurable: true }); });
  await pg.addInitScript(() => { window.__ytSlow = true; });
  await pg.addInitScript(FAKE_MEDIA);
  await pg.addInitScript(() => { Object.defineProperty(HTMLMediaElement.prototype, 'readyState', { configurable: true, get() { return this.__src ? 4 : 0; } }); });
  await pg.route(/moments\/pool\.enc/, (x) => x.fulfill({ contentType: 'application/json', body: pool }));
  await pg.goto(`${url}?now=2026-10-23&seed=3#k=${k}`);
  await waitFor(pg, () => !!window.__core?.moment(), undefined, 9000);
  await settle(pg);
  await pg.locator('[data-testid=form-switch] button:has-text("Audio")').click();
  await waitFor(pg, () => window.__core.moment() && window.__core.state() === 1, undefined, 8000);
  await settle(pg);
  return { pg, cx, errors };
}
const settle = async (pg) => { await pg.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await pg.waitForTimeout(150); };
async function showMoment(pg, id) {
  if ((await pg.evaluate(() => window.__core.moment()?.id)) === id) return;
  for (let t = 0; t < 4; t++) {
    for (let n = 0; n < 10; n++) {
      const went = await pg.evaluate((i) => { window.__core.arrange([i]); if (window.__core.queue()[window.__core.idx() + 1] !== i) return false; window.__core.next(); return true; }, id);
      if (went) break;
      await pg.waitForTimeout(300);
    }
    if (await waitFor(pg, (i) => window.__core.moment()?.id === i, id, 3000)) break;
  }
  await pg.waitForTimeout(400);
}
/** Messung der Stelle des Titelbilds, der Chip-Zeile, des Öffnen-Symbols, des Hooks und der sichtbaren Untertitelzeilen. Dazu die Sichtbarkeit: Deckkraft des Quadrats und aller Ahnen, Beschnitt durch einen Ahnen mit overflow. */
const MEAS = () => {
  const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
  const q = (s) => document.querySelector(s);
  const card = q('[data-testid=ph-lyrics]');
  const slot = q('[data-testid=ph-cover-slot]');
  const cs = slot ? getComputedStyle(slot) : null;
  const slotVis = !!slot && cs.display !== 'none' && cs.visibility !== 'hidden' && slot.getBoundingClientRect().width > 0;
  const cr = R(card);
  const sr = R(slot);
  // Deckkraft-Kette und Beschnitt
  let chain = 1; let clipped = false;
  for (let e = slot; e && e !== document.documentElement; e = e.parentElement) {
    const c = getComputedStyle(e);
    chain *= parseFloat(c.opacity);
    if (e !== slot && sr && (c.overflowX !== 'visible' || c.overflowY !== 'visible')) {
      const b = e.getBoundingClientRect();
      if (sr.l < b.left - 0.5 || sr.r > b.right + 0.5 || sr.t < b.top - 0.5 || sr.b > b.bottom + 0.5) clipped = true;
    }
    if (c.visibility === 'hidden' || c.display === 'none') chain = 0;
  }
  const MASK = 28;
  const rows = [...document.querySelectorAll('.ph-row')].map((e) => ({ role: e.dataset.role, ...R(e) }))
    .filter((r) => r.role === 'cur' || r.role === 'next').map((r) => ({ ...r, vis: Math.min(r.b, cr.b - MASK) - r.t }));
  const lineH = parseFloat(getComputedStyle(document.querySelector('.ph-row') ?? document.body).lineHeight) || 30;
  const img = q('[data-testid=ph-cover]');
  const idleIcon = R(q('[data-testid=ph-idle-sym] svg'));
  const idleSym = (() => { const e = q('[data-testid=ph-idle-sym]'); if (!e) return false; const c = getComputedStyle(e); return c.display !== 'none' && parseFloat(c.opacity) > 0.9; })();
  const h = q('[data-testid=hook]');
  const speaker = q('.ph-speaker');
  return {
    slot: sr, slotVis, chain, clipped, card: cr, hook: R(h), chips: R(q('[data-testid=speaker-line]')), speaker: R(speaker), speakerTrunc: !!speaker && speaker.scrollWidth > speaker.clientWidth + 0.5, src: R(q('[data-testid=source]')), row: R(q('.pa-meta')),
    rows, lineH, iw: innerWidth, ih: innerHeight, dir: card?.dataset.dir ?? null, art: card?.dataset.art ?? null, where: slot?.dataset.where ?? null, parent: slot?.parentElement?.className ?? null,
    state: slot?.dataset.state ?? null, symVis: slot ? (() => { const s = slot.querySelector('.ph-art-sym'); if (!s) return false; const c = getComputedStyle(s); return c.visibility !== 'hidden' && c.display !== 'none' && s.getBoundingClientRect().width > 0; })() : false,
    imgOp: img ? parseFloat(getComputedStyle(img).opacity) : null, hasImg: !!img, idleIcon, idleSym, idle: card ? card.hasAttribute('data-idle') : null,
    hookClamp: h?.hasAttribute('data-clamp') ?? false, hookInMeta: !!h?.closest('.pa-meta'), hookStep: h?.dataset.step ?? null, hookLines: (() => { if (!h) return 0; const lh = parseFloat(getComputedStyle(h).lineHeight) || 1; return Math.round(h.getBoundingClientRect().height / lh); })(),
  };
};
/** Runde 75: Untertitel an oder aus über das Blatt hinter den drei Punkten (Zeile Captions), danach das Blatt schließen */
async function toggleCC(pg) {
  await pg.locator('[data-testid=more]').click();
  await pg.locator('[data-testid=sheet-cc]').click();
  await pg.waitForTimeout(150);
  await pg.mouse.click(200, 30);
  await waitFor(pg, () => !document.querySelector('[data-testid=note-sheet]'), undefined, 3000);
  await settle(pg);
}
const ccOn = async (pg) => { await pg.locator('[data-testid=more]').click(); const v = (await pg.locator('[data-testid=sheet-cc]').getAttribute('aria-pressed')) === 'true'; await pg.mouse.click(200, 30); await waitFor(pg, () => !document.querySelector('[data-testid=note-sheet]'), undefined, 3000); return v; };
const hit = (a, b) => !!a && !!b && a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
const same = (a, b) => !!a && !!b && ['t', 'l', 'w', 'h'].every((x) => Math.abs(a[x] - b[x]) < 0.5);
/** Pixel der Quadratfläche aus dem Bildschirmausschnitt: Anzahl verschiedener Farben (einfarbig = 1) */
async function colors(pg, r) {
  const buf = await pg.screenshot({ clip: { x: Math.max(0, r.l + 4), y: Math.max(0, r.t + 4), width: Math.max(1, r.w - 8), height: Math.max(1, r.h - 8) } });
  return pg.evaluate(async (b64) => {
    const im = new Image(); im.src = `data:image/png;base64,${b64}`; await im.decode();
    const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height; const cx = cv.getContext('2d'); cx.drawImage(im, 0, 0);
    const d = cx.getImageData(0, 0, im.width, im.height).data; const set = new Set();
    for (let i = 0; i < d.length; i += 4) set.add(`${d[i] >> 3},${d[i + 1] >> 3},${d[i + 2] >> 3}`);
    return set.size;
  }, buf.toString('base64'));
}
const diagOf = (pg, id) => pg.evaluate((i) => window.__core.diag().filter((x) => x.startsWith(`cover: ${i} `)), id);

const targets = (process.env.E2E_BROWSERS ?? 'webkit,chromium').split(',');
const results = { at: new Date().toISOString(), runs: [] };
let failed = false;
for (const [name, type] of [['webkit', webkit], ['chromium', chromium]].filter(([n]) => targets.includes(n))) {
  const c = {}; const notes = {};
  results.runs.push({ browser: name, checks: c, notes });
  for (const size of PROFILES) {
    const P = `${name} ${size.name}`;
    let release; const held = new Promise((res) => { release = res; setTimeout(res, 20000); });
    const o = await open(type, size, await poolOf(MS), held);
    const { pg } = o;
    const big = size.name === '393x852';
    for (const [tag, n, lang, , img, wantLines] of CASES) {
      await showMoment(pg, idOf(n));
      if (img === 'slow') await pg.waitForTimeout(500);
      else await waitFor(pg, (w) => { const s = document.querySelector('[data-testid=ph-cover-slot]'); return !!s && (w === 'cover' ? s.dataset.state === 'ready' : s.dataset.state === 'error'); }, img, 6000);
      await waitFor(pg, () => document.querySelectorAll('.ph-row').length > 0, undefined, 6000);
      await pg.waitForTimeout(300);
      const a = await pg.evaluate(MEAS);
      const T = `${P} ${tag}`;
      notes[`${size.name} ${tag}`] = { slot: a.slot && [Math.round(a.slot.w), Math.round(a.slot.t), Math.round(a.slot.l)], where: a.parent, hookLines: a.hookLines, hookStep: a.hookStep, hookClamp: a.hookClamp, card: a.card && Math.round(a.card.h), trunc: a.speakerTrunc };
      console.error(`${T}: ${JSON.stringify(notes[`${size.name} ${tag}`])}`);
      c[`${T}: Quadrat sichtbar, genau 48 px, quadratisch`] = a.slotVis && Math.abs(a.slot.w - 48) <= 0.5 && Math.abs(a.slot.h - 48) <= 0.5;
      c[`${T}: Quadrat in der Meta-Zeile (nicht in der Zeilenfläche)`] = a.where === 'head' && a.parent === 'pa-meta' && a.art === 'top';
      c[`${T}: vor dem Öffnen-Symbol (links davon), mittig in der Zeile`] = a.slotVis && !!a.src && a.slot.r <= a.src.l + 0.5 && Math.abs((a.slot.t + a.slot.b) / 2 - (a.row.t + a.row.b) / 2) <= 1;
      c[`${T}: keine Überschneidung mit Chip, Kanalname, Öffnen-Symbol und Hook`] = a.slotVis && !hit(a.slot, a.chips) && !hit(a.slot, a.speaker) && !hit(a.slot, a.src) && !hit(a.slot, a.hook);
      c[`${T}: ganz im Fenster`] = a.slotVis && a.slot.l >= 0 && a.slot.t >= 0 && a.slot.r <= a.iw && a.slot.b <= a.ih;
      c[`${T}: keine Überschneidung mit den Untertitelzeilen und der Karte`] = a.slotVis && a.rows.every((r) => !hit(a.slot, r)) && !hit(a.slot, a.card);
      c[`${T}: echte Sichtbarkeit (Deckkraft der Ahnen 1, kein Beschnitt)`] = a.chain >= 0.99 && !a.clipped;
// Runde 75: der Kanalname steht rechts neben dem Quadrat (Text-Spalte) und endet vor dem Quellsymbol. Er wird nur gekürzt, wenn er nicht passt (bei 393 passt er).
      if (n === 200 || n === 205) c[`${T}: langer Kanalname bleibt neben dem Quadrat und vor dem Quellsymbol (Auslassung nur wenn nötig)`] = a.speaker.l >= a.slot.r - 0.5 && a.speaker.r <= a.src.l + 0.5 && (size.width > 380 || a.speakerTrunc);
      if (big) c[`${T}: Titel höchstens zwei Zeilen (Auslassung), ${Math.min(2, wantLines)} Zeilen`] = a.hookLines === Math.min(2, wantLines);
      c[`${T}: Untertitel an, die Karte hat ihre Fläche (Zeilen da, oberster Rand der Karte frei)`] = a.rows.length >= 2 && a.card.h > 80;
      if (big) c[`${T}: mindestens 2 Untertitelzeilen sichtbar`] = a.rows.reduce((s, r) => s + Math.max(0, r.vis), 0) >= 2 * a.lineH - 1;
      if (img === 'none' || img === 'broken') c[`${T}: Kopfhörer-Symbol sichtbar, kein Bild`] = a.symVis && !a.imgOp && (await colors(pg, a.slot)) > 1;
      else if (img === 'cover') {
        c[`${T}: Bild sichtbar (Deckkraft 1), Symbol weg`] = a.state === 'ready' && a.imgOp >= 0.99 && !a.symVis;
        const nc = await colors(pg, a.slot);
        c[`${T}: Pixel der Quadratfläche nicht einfarbig (${nc} Farben)`] = nc > 20;
      }
      await pg.screenshot({ path: `${out}/${name}-${size.name}-${tag}.png` });
      // Zeilenwechsel (Cues bei 0, 2, 4 und 7 s): die Stelle bleibt, die Karte bleibt
      const seen = new Set(); let moved = 0;
      for (let i = 0; i < 12; i++) {
        const l = await pg.evaluate(MEAS);
        seen.add(await pg.evaluate(() => document.querySelector('.ph-row[data-role=cur]')?.dataset.i ?? ''));
        if (!same(l.slot, a.slot) || !same(l.hook, a.hook) || !same(l.card, a.card)) moved++;
        await pg.waitForTimeout(400);
      }
      c[`${T}: Zeilenwechsel, Quadrat, Hook und Karte bleiben (0 px)`] = moved === 0;
      if (img === 'slow') {
        c[`${T} hängt: Symbol sichtbar, Bild noch nicht`] = a.symVis && !a.imgOp;
        release();
        await waitFor(pg, () => { const i = document.querySelector('[data-testid=ph-cover]'); return !!i && i.dataset.ready === 'yes' && parseFloat(getComputedStyle(i).opacity) >= 0.99; }, undefined, 8000);
        await pg.waitForTimeout(300);
        const b = await pg.evaluate(MEAS);
        await pg.screenshot({ path: `${out}/${name}-${size.name}-${tag}-bild.png` });
        c[`${T}: Bild kam, Stelle, Hook und Karte springen nicht (0 px)`] = same(a.slot, b.slot) && same(a.card, b.card) && same(a.hook, b.hook) && b.imgOp >= 0.99;
        const nc = await colors(pg, b.slot);
        c[`${T}: Bild kam, Pixel der Quadratfläche nicht einfarbig (${nc} Farben)`] = nc > 20;
      }
    }
    // Leerlauf: arabisch, Hook 4 Zeilen, erster Cue bei 6 s. Karte nie leer (Kopfhörer-Symbol mit eigener Fläche), Quadrat steht, erste Zeile ändert die Stelle nicht
    {
      await showMoment(pg, idOf(210));
      await waitFor(pg, () => document.querySelector('[data-testid=ph-cover-slot]')?.dataset.state === 'ready', undefined, 6000);
      await pg.waitForTimeout(300);
      const a = await pg.evaluate(MEAS);
      const T = `${P} Leerlauf`;
      await pg.screenshot({ path: `${out}/${name}-${size.name}-leerlauf.png` });
      if (a.rows.length === 0) {
        c[`${T}: Karte nie leer, Kopfhörer-Symbol in der Karte mit eigener Fläche (mindestens 24 px), keine Zeile fällig`] = a.idle === true && a.idleSym && !!a.idleIcon && a.idleIcon.w >= 24 && a.idleIcon.l >= a.card.l && a.idleIcon.r <= a.card.r && a.idleIcon.t >= a.card.t && a.idleIcon.b <= a.card.b;
        c[`${T}: Quadrat 48 px in der Meta-Zeile, Bild sichtbar`] = a.where === 'head' && Math.abs(a.slot.w - 48) <= 0.5 && a.imgOp >= 0.99;
        const got = await waitFor(pg, () => document.querySelectorAll('.ph-row').length > 0, undefined, 12000);
        await pg.waitForTimeout(500);
        const b = await pg.evaluate(MEAS);
        c[`${T}: erste Zeile kam, Quadrat, Hook und Karte bleiben (0 px), Symbol weg`] = got && same(a.slot, b.slot) && same(a.hook, b.hook) && same(a.card, b.card) && !b.idleSym;
      } else notes[`${size.name} leerlauf`] = 'Zeile schon fällig, Leerlauf nicht messbar';
    }
    // CC aus: Verhalten wie vor Runde 63 (großes Quadrat mittig mit thumb, ohne thumb die Größenregel 72 bis 128 px in der Karte)
    for (const [tag, n] of [['cc-aus-mit-thumb', 202], ['cc-aus-ohne-thumb', 203]]) {
      await showMoment(pg, idOf(n));
      await waitFor(pg, () => document.querySelectorAll('.ph-row').length > 0, undefined, 6000);
      const on = await ccOn(pg);
      if (on) await toggleCC(pg);
      await settle(pg); await pg.waitForTimeout(500);
      const a = await pg.evaluate(MEAS);
      const T = `${P} ${tag}`;
      await pg.screenshot({ path: `${out}/${name}-${size.name}-${tag}.png` });
      if (n === 202) {
        const side = Math.min(a.card.w, a.card.h - 100);
        c[`${T}: großes Quadrat mittig in der Fläche (data-art fill, so groß wie möglich, 100 px Reserve für den Titel darunter)`] = a.art === 'fill' && a.where === 'card' && Math.abs(a.slot.w - side) <= 1.5 && Math.abs((a.slot.l + a.slot.r) / 2 - (a.card.l + a.card.r) / 2) <= 1 && a.slot.l >= a.card.l && a.slot.r <= a.card.r;
        c[`${T}: Titel unter dem Titelbild, nicht in der Meta-Zeile, ganz im Fenster`] = !!a.hook && a.hook.t >= a.slot.b - 0.5 && !hit(a.hook, a.slot) && a.hook.b <= a.ih && a.hookInMeta === false;
      } else {
        const rtl = a.dir === 'rtl';
        const want = Math.min(128, a.card.h - (rtl ? 212 : 148));
        c[`${T}: Quadrat in der Karte nach der alten Größenregel (72 bis 128 px) oder ganz weg`] = a.art === 'top' && a.where === 'card' && (want < 72 ? !a.slotVis : a.slotVis && Math.abs(a.slot.w - Math.max(72, want)) <= 1.5);
      }
      const cnt = await pg.evaluate(() => document.querySelectorAll('.pa-meta img').length);
      c[`${T}: kein Bild in der Meta-Zeile`] = cnt === 0;
      await toggleCC(pg);
    }
    c[`${P}: keine Seitenfehler`] = o.errors.length === 0;
    if (o.errors.length) notes.errors = o.errors;
    await o.cx.close();
    // Eigener Kontext mit wenigen Audio-Momenten (viele mischen den Stapel, ein Moment kann dann zweimal angezeigt werden), das späte Bild von 211 ist schon vor dem Öffnen angehalten
    let go; HOLD.p = new Promise((res) => { go = res; setTimeout(res, 20000); });
    const o2 = await open(type, size, await poolOf(MS.filter((m) => [211, 212, 202].includes(Number(m.id.slice(4, 11))))), held);
    const pg2 = o2.pg;
    // Diagnose (B2): CC aus und an, Fensterhöhe 852 auf 800 und zurück, je Moment genau ein Urteil und höchstens eine arrived-Zeile
    for (const n of [212, 211]) {
      await showMoment(pg2, idOf(n));
      if (n === 211) { await pg2.waitForTimeout(1100); go(); }
      await waitFor(pg2, () => document.querySelector('[data-testid=ph-cover-slot]')?.dataset.state === 'ready', undefined, 8000);
      await pg2.waitForTimeout(300);
      const before = await pg2.evaluate(MEAS);
      const d0 = (await diagOf(pg2, idOf(n))).length;
      await toggleCC(pg2);
      await toggleCC(pg2);
      const d1 = (await diagOf(pg2, idOf(n))).length;
      notes[`${size.name} diag ${n} Zeilen nach Urteil, nach CC, nach Fenster`] = [d0, d1];
      await pg2.setViewportSize({ width: size.width, height: 800 }); await settle(pg2); await pg2.waitForTimeout(400);
      await pg2.setViewportSize({ width: size.width, height: size.height }); await settle(pg2); await pg2.waitForTimeout(400);
      const d = await diagOf(pg2, idOf(n));
      const after = await pg2.evaluate(MEAS);
      notes[`${size.name} diag ${n}`] = d;
      c[`${P} Diagnose Moment ${n} nach CC aus und an und Fensterhöhe: genau ein Urteil`] = d.filter((x) => /^cover: \S+ (ok|late 600ms|error|none)$/.test(x)).length === 1;
      c[`${P} Diagnose Moment ${n}: höchstens eine arrived-Zeile, nur nach "late"`] = d.filter((x) => / arrived \d+ms$/.test(x)).length <= 1 && (!d.some((x) => / arrived /.test(x)) || d.some((x) => x.endsWith(' late 600ms')));
      if (n === 211) c[`${P} Diagnose Moment ${n}: Bild kam spät, Urteil late und genau eine arrived-Zeile`] = d.length === 2 && d[0].endsWith(' late 600ms') && / arrived \d+ms$/.test(d[1]);
      c[`${P} Diagnose Moment ${n}: keine Adresse in den Zeilen`] = !d.some((x) => /https?:|img\.test/.test(x));
      c[`${P} Moment ${n} nach CC aus und an und Fensterhöhe: Quadrat wieder 48 px an derselben Stelle`] = same(before.slot, after.slot) && after.where === 'head' && after.imgOp >= 0.99;
    }
    c[`${P}: keine Seitenfehler (Diagnose-Kontext)`] = o2.errors.length === 0;
    await o2.cx.close();
  }
  const fails = Object.entries(c).filter(([, v]) => v !== true).map(([n]) => n);
  if (fails.length) failed = true;
  console.log(JSON.stringify({ browser: name, ok: fails.length === 0, checks: Object.keys(c).length, fails }));
}
for (const b of shared.values()) await b.close();
writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 1));
process.exit(failed ? 1 : 0);
