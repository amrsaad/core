// E2E Runde 63: Titelbild im Audio steht auch bei eingeschalteten Untertiteln und langem Hook (Gerät 393x852, Standalone, Kopfleiste 112 px).
// Je ein Fall lateinisch mit 4 Zeilen Hook, arabisch mit 2 Zeilen Hook, lateinisch mit 1 Zeile, ohne thumb (Symbol) und mit Ladefehler (Symbol an derselben Stelle).
// Geprüft wird: ph-cover-slot sichtbar, mindestens 40 px, ganz im Fenster, keine Überschneidung mit Hook, Chip-Zeile und sichtbaren Untertitelzeilen, mindestens 2 Untertitelzeilen sichtbar,
// Stelle bleibt beim Wechsel der Untertitelzeile und beim Laden des Bildes unverändert. Nur erfundene Testdaten.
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
const HOOK4 = 'Testmoment 200 brain, ein Satz mit mehr Text, damit der Titel genau vier Zeilen hat';
const HOOK1 = 'Testmoment 202, kurz';
const HOOK_AR2 = 'هذا عنوان تجريبي طويل قليلا للحظة الاختبار';
const mk = (i, extra) => ({
  id: `test${String(i).padStart(7, '0')}:100`, videoId: `test${String(i).padStart(7, '0')}`, start: 100, end: 160, channel: `Kanal ${i}`, videoTitle: `Testvideo ${i}`, area: 'brain', topic: 'augen', hook: HOOK4, kind: 'regel',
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
// 200: lateinisch, Hook 4 Zeilen, Bild (kommt nach 1,2 s). 201: arabisch, Hook 2 Zeilen, Bild. 202: lateinisch, 1 Zeile Hook. 203: ohne thumb. 204: Bild fehlt (Ladefehler). 205: arabisch, Hook 4 Zeilen.
const HOOK_AR4 = 'هذا عنوان تجريبي طويل قليلا للحظة الاختبار ويمتد على عدة أسطر في الهاتف المحمول حتى يصل إلى أربعة أسطر كاملة في الشاشة الصغيرة';
const MS = [
  mk(200, { thumb: 'https://img.test/slow200.png' }),
  mk(201, { hook: HOOK_AR2, cues: CUES_AR, thumb: 'https://img.test/cover201.png' }),
  mk(202, { hook: HOOK1, thumb: 'https://img.test/cover202.png' }),
  mk(203, {}),
  mk(204, { thumb: 'https://img.test/broken204.png' }),
  mk(205, { hook: HOOK_AR4, cues: CUES_AR, thumb: 'https://img.test/cover205.png' }),
];
const raw = crypto.getRandomValues(new Uint8Array(32));
const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
const poolOf = async (list) => {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify({ updatedAt: '2026-10-23T00:00:00Z', lastRun: '2026-10-23T00:00:00Z', moments: list })));
  return JSON.stringify({ v: 1, iv: Buffer.from(iv).toString('base64url'), ct: Buffer.from(ct).toString('base64url') });
};
const k = Buffer.from(raw).toString('base64url');
const idOf = (i) => `test${String(i).padStart(7, '0')}:100`;
const DEVICE = { width: 393, height: 852, device: 'iPhone 14', safeT: 59, safeB: 34 };
const waitFor = async (page, fn, arg, timeout = 6000) => { try { await page.waitForFunction(fn, arg, { timeout, polling: 100 }); return true; } catch { return false; } };
const shared = new Map();

async function open(type, pool, release) {
  shared.set(type, shared.get(type) ?? await type.launch(process.env.E2E_CHROME && type === chromium ? { executablePath: process.env.E2E_CHROME } : {}));
  const prof = devices[DEVICE.device];
  const cx = await shared.get(type).newContext({ ...prof, viewport: { width: DEVICE.width, height: DEVICE.height }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  await cx.addInitScript(({ t, b }) => {
    const put = () => { if (!document.documentElement) return false; const s = document.createElement('style'); s.textContent = `:root{--safe-top:${t}px;--safe-bottom:${b}px}`; document.documentElement.appendChild(s); return true; };
    if (!put()) document.addEventListener('readystatechange', put, { once: true });
  }, { t: DEVICE.safeT, b: DEVICE.safeB });
  await cx.route('https://www.youtube.com/iframe_api', (x) => x.fulfill({ contentType: 'text/javascript', body: FAKE }));
  await cx.route(/i\.ytimg\.com|fonts\.g/, (x) => x.abort());
  await cx.route(/img\.test\/cover/, (x) => x.fulfill({ contentType: 'image/png', body: PNG }));
  await cx.route(/img\.test\/slow/, async (x) => { await release; await x.fulfill({ contentType: 'image/png', body: PNG }); });
  await cx.route(/img\.test\/broken/, (x) => x.abort());
  await cx.route('https://stream.test/**', (x) => x.fulfill({ contentType: 'application/vnd.apple.mpegurl', body: '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:10\n#EXT-X-MEDIA-SEQUENCE:0\n' }));
  const pg = await cx.newPage();
  const errors = [];
  pg.on('pageerror', onPageError(errors));
  // Gerätefehler wie in der installierten App: screen.height 852, Standalone
  await pg.addInitScript(() => { Object.defineProperty(window.screen, 'height', { get: () => 852 }); Object.defineProperty(navigator, 'standalone', { get: () => true, configurable: true }); });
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
/** Messung: Stelle des Titelbilds, Hook, Chip-Zeile, sichtbare Untertitelzeilen (Rolle cur und next, soweit nicht von der Karte oder der Maske abgeschnitten) */
const MEAS = () => {
  const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
  const q = (s) => document.querySelector(s);
  const card = q('[data-testid=ph-lyrics]');
  const slot = q('[data-testid=ph-cover-slot]');
  const cs = slot ? getComputedStyle(slot) : null;
  const slotVis = !!slot && cs.display !== 'none' && cs.visibility !== 'hidden' && slot.getBoundingClientRect().width > 0;
  const cr = R(card);
  const MASK = 28;
  const rows = [...document.querySelectorAll('.ph-row')].map((e) => ({ role: e.dataset.role, ...R(e) }))
    .filter((r) => r.role === 'cur' || r.role === 'next').map((r) => ({ ...r, vis: Math.min(r.b, cr.b - 1 - 20 - MASK) - r.t }));
  const lineH = parseFloat(getComputedStyle(document.querySelector('.ph-row') ?? document.body).lineHeight) || 30;
  const img = q('[data-testid=ph-cover]');
  return {
    slot: R(slot), slotVis, card: cr, hook: R(q('[data-testid=hook]')), chips: R(q('[data-testid=speaker-line]')), rows, lineH, iw: innerWidth, ih: innerHeight,
    dir: card?.dataset.dir ?? null, art: card?.dataset.art ?? null, where: slot?.parentElement?.className ?? null,
    state: slot?.dataset.state ?? null, symVis: slot ? (() => { const s = slot.querySelector('.ph-art-sym'); if (!s) return false; const c = getComputedStyle(s); return c.visibility !== 'hidden' && c.display !== 'none' && s.getBoundingClientRect().width > 0; })() : false,
    imgOp: img ? parseFloat(getComputedStyle(img).opacity) : null, hookClamp: q('[data-testid=hook]')?.hasAttribute('data-clamp') ?? false, hookStep: q('[data-testid=hook]')?.dataset.step ?? null,
    hookLines: (() => { const h = q('[data-testid=hook]'); if (!h) return 0; const lh = parseFloat(getComputedStyle(h).lineHeight) || 1; return Math.round(h.getBoundingClientRect().height / lh); })(),
  };
};
const hit = (a, b) => !!a && !!b && a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
const same = (a, b) => !!a && !!b && ['t', 'l', 'w', 'h'].every((x) => Math.abs(a[x] - b[x]) < 0.5);

const targets = (process.env.E2E_BROWSERS ?? 'webkit,chromium').split(',');
const results = { at: new Date().toISOString(), runs: [] };
let failed = false;
for (const [name, type] of [['webkit', webkit], ['chromium', chromium]].filter(([n]) => targets.includes(n))) {
  const c = {}; const notes = {};
  results.runs.push({ browser: name, checks: c, notes });
  let release; const held = new Promise((res) => { release = res; setTimeout(res, 20000); });
  const o = await open(type, await poolOf(MS), held);
  const { pg } = o;
  // Fälle: Name, Moment, ohne Bild
  const cases = [
    ['lat4', 200, false], ['ar2', 201, false], ['lat1', 202, false], ['ar4', 205, false], ['kein-thumb', 203, true], ['ladefehler', 204, true],
  ];
  const slotAt = {};
  const HOOK_LINES = { lat4: 4, ar2: 2, lat1: 1, ar4: 4, 'kein-thumb': 4, ladefehler: 4 };
  for (const [tag, n, noImg] of cases) {
    await showMoment(pg, idOf(n));
    if (n === 200) {
      // Bild hängt (zurückgehalten): Stelle messen, dann Bild kommen lassen
      await pg.waitForTimeout(500);
    } else {
      await waitFor(pg, (want) => { const s = document.querySelector('[data-testid=ph-cover-slot]'); return !!s && (want ? s.dataset.state === 'error' : s.dataset.state === 'ready'); }, noImg, 6000);
    }
    await waitFor(pg, () => document.querySelectorAll('.ph-row').length > 0, undefined, 6000);
    await pg.waitForTimeout(300);
    const a = await pg.evaluate(MEAS);
    const fullT = `${name} ${tag}`;
    notes[tag] = { slot: a.slot && [Math.round(a.slot.w), Math.round(a.slot.t), Math.round(a.slot.l)], where: a.where, hookLines: a.hookLines, hookStep: a.hookStep, hookClamp: a.hookClamp, card: a.card && Math.round(a.card.h), rowsVisible: a.rows.map((r) => Math.round(r.vis)), dir: a.dir };
    console.error(`${fullT}: ${JSON.stringify(notes[tag])}`);
    c[`${fullT}: Titelbild-Stelle sichtbar`] = a.slotVis && a.slot.w > 0;
    c[`${fullT}: mindestens 40 px Kantenlänge, quadratisch`] = a.slotVis && a.slot.w >= 40 && Math.abs(a.slot.w - a.slot.h) <= 1;
    c[`${fullT}: ganz im Fenster`] = a.slotVis && a.slot.l >= 0 && a.slot.t >= 0 && a.slot.r <= a.iw && a.slot.b <= a.ih;
    c[`${fullT}: keine Überschneidung mit Hook und Chip-Zeile`] = a.slotVis && !hit(a.slot, a.hook) && !hit(a.slot, a.chips);
    c[`${fullT}: keine Überschneidung mit den Untertitelzeilen`] = a.slotVis && a.rows.every((r) => !hit(a.slot, r));
    c[`${fullT}: Untertitel an, mindestens 2 Zeilen sichtbar`] = a.art === 'top' && a.rows.length >= 2 && a.rows.reduce((s, r) => s + Math.max(0, r.vis), 0) >= 2 * a.lineH - 1;
    c[`${fullT}: Hook ohne Klemmung (alle Zeilen da), erwartete Zeilenzahl ${HOOK_LINES[tag]}`] = !a.hookClamp && a.hookLines === HOOK_LINES[tag];
    // Stelle je Fall: 56 px in der Karte, nur beim arabischen Hook mit 4 Zeilen (Karte 203 px, zu knapp für Quadrat plus zwei Zeilen von 46 px) 40 px in der Zeile mit Chip und Kanal
    const inHead = tag === 'ar4';
    c[`${fullT}: ${inHead ? '40 px in der Zeile mit Chip und Kanal' : '56 px in der Kopfzeile der Karte'}`] = a.slotVis && (inHead ? a.where === 'ph-chiprow' && Math.round(a.slot.w) === 40 : a.where === 'ph-lyrics' && Math.round(a.slot.w) === 56);
    if (a.dir === 'rtl') c[`${fullT}: Stelle am Anfang der Leserichtung (rechts)`] = a.slotVis && a.card.r - a.slot.r < a.slot.l - a.card.l;
    else c[`${fullT}: Stelle am Anfang der Leserichtung (links)`] = a.slotVis && a.slot.l - a.card.l < a.card.r - a.slot.r;
    if (noImg) c[`${fullT}: Kopfhörer-Symbol sichtbar, kein Bild`] = a.symVis && !a.imgOp;
    else if (n !== 200) c[`${fullT}: Bild sichtbar (Deckkraft 1), Symbol weg`] = a.state === 'ready' && a.imgOp >= 0.99 && !a.symVis;
    slotAt[tag] = a;
    await pg.screenshot({ path: `${out}/${name}-${tag}.png` });
    if (n === 200) {
      c[`${fullT} hängt: Symbol sichtbar, Bild noch nicht`] = a.symVis && !a.imgOp;
      release();
      await waitFor(pg, () => { const i = document.querySelector('[data-testid=ph-cover]'); return !!i && i.dataset.ready === 'yes' && parseFloat(getComputedStyle(i).opacity) >= 0.99; }, undefined, 8000);
      await pg.waitForTimeout(300);
      const b = await pg.evaluate(MEAS);
      await pg.screenshot({ path: `${out}/${name}-${tag}-bild.png` });
      c[`${fullT}: Bild kam, Stelle, Hook und Karte springen nicht`] = same(a.slot, b.slot) && same(a.card, b.card) && same(a.hook, b.hook) && b.imgOp >= 0.99;
      // Zeilenwechsel: die Zeilen laufen mit der Zeit (Cues bei 0, 2, 4 und 7 s), alle 400 ms messen, die Stelle bleibt
      const seen = new Set(); let moved = 0;
      for (let i = 0; i < 24; i++) {
        const l = await pg.evaluate(MEAS);
        seen.add(await pg.evaluate(() => document.querySelector('.ph-row[data-role=cur]')?.dataset.i ?? ''));
        if (!same(l.slot, b.slot) || !same(l.hook, b.hook) || !same(l.card, b.card)) moved++;
        await pg.waitForTimeout(400);
      }
      notes.linesSeen = [...seen];
      c[`${fullT}: Zeilenwechsel (mindestens 2 Zeilen gesehen), die Stelle bleibt (0 px)`] = seen.size >= 2 && moved === 0;
    }
  }
  c[`${name}: keine Seitenfehler`] = o.errors.length === 0;
  if (o.errors.length) notes.errors = o.errors;
  await o.cx.close();
  const fails = Object.entries(c).filter(([, v]) => v !== true).map(([n]) => n);
  if (fails.length) failed = true;
  console.log(JSON.stringify({ browser: name, ok: fails.length === 0, checks: Object.keys(c).length, fails }));
}
for (const b of shared.values()) await b.close();
writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 1));
process.exit(failed ? 1 : 0);
