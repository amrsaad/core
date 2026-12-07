// E2E Querformat am Handy (Runde 68): Video-Reiter bei 852x393 und 844x390 (iPhone 15 Pro und 14, Dynamic Island links bzw. rechts), WebKit und Chromium.
// Ursache des Fehlers: ab 768 px Breite gilt der Handy-Aufbau (data-phone) nicht mehr, im Querformat greift der Tablet-Aufbau mit Karte unter der Kopfzeile, Leiste mit Beschriftung und Zähler.
// Das Desktop-Layout (ab 1181 px) greift hier nicht. Die Regeln in src/components/landscape.css gelten nur bei Querformat mit höchstens 500 px Höhe und höchstens 1180 px Breite.
// A1 Video füllt die Fensterhöhe, 16:9, mittig. A2 Leiste ganz im Fenster, innerhalb der sicheren Zone rechts, Tippflächen mindestens 44 px, ohne Beschriftung.
// A3 Zähler weg, Reiter sichtbar. A4 Überschrift höchstens zwei Zeilen, endet vor der Leiste, Untertitel liegt über der Überschrift. A5 keine Überlappung der Bedienelemente, kein Scrollen,
// Drehen (Hochformat, Querformat, Hochformat, Querformat) ohne Neuaufbau des Players und ohne Unterbrechung. A6 Audio und Text ohne Überlappung. A7 Abrufkarte und Endseite bedienbar.
// Aufruf: node tests/e2e/landscape.mjs <url> <ausgabeordner>   Browser: E2E_BROWSERS=webkit,chromium, E2E_CHROME=/pfad/zu/chrome. Exit 1 bei einem roten Befund, eine JSON-Zeile je Browser.
// Nur frei erfundene Testtexte, keine echten Medien.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { webcrypto as crypto } from 'node:crypto';
import { chromium, webkit, devices } from 'playwright';
import { onPageError } from './pageerrors.mjs';

const [url = 'http://127.0.0.1:4296/core/', out = 'pipeline/out/e2e-landscape'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const FAKE = readFileSync(new URL('./fakeyt.js', import.meta.url), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Sicherheitsrand im Querformat: Dynamic Island links (852x393) oder rechts (844x390), Home-Balken unten. Hochformat wie beim iPhone 14/15 (59 oben, 34 unten).
const PROFILES = [
  { name: '852x393', w: 852, h: 393, l: 59, r: 0, b: 21, device: 'iPhone 15 Pro' },
  { name: '844x390', w: 844, h: 390, l: 0, r: 59, b: 21, device: 'iPhone 14' },
];
const ARCAP = 'هَذَا نَصٌّ تَجْرِيبِيٌّ عَنِ الْقِرَاءَةِ وَالْعِلْمِ فِي يَوْمٍ مُشْمِسٍ وَهَادِئٍ';
const EX = Array.from({ length: 30 }, (_, i) => `Sentence ${i + 1} of the checked excerpt, long enough to wrap over several lines in the reading column.`).join('\n');
const LONGHOOK = 'A very long test hook that keeps going over several lines so that the two line limit in landscape has to cut it somewhere after the second line of text';
const mk = (i, area, extra = {}) => ({
  id: `test${String(i).padStart(7, '0')}:100`, videoId: `test${String(i).padStart(7, '0')}`, start: 100, end: 160 + (i % 3) * 20,
  channel: `Channel ${area} (Dr. Test ${i % 4})`, videoTitle: `Test video ${i}`, area, topic: 'augen', hook: i % 4 === 2 ? LONGHOOK : `Test moment ${i} ${area}`, kind: 'regel',
  createdAt: '2026-10-20T00:00:00Z', cues: [[0, 'Caption one, a marketing message'], [2, 'Caption two']], excerpt: EX,
  context: `Context sentence one for moment ${i}. Context sentence two names a term.`,
  recall: { question: `What follows from moment ${i}?`, options: [`Wrong A ${i}`, `Right ${i}`, `Wrong B ${i}`], correct: 1, why: `Because ${i} says so.` }, ...extra,
});
async function pool() {
  const moments = [
    ...Array.from({ length: 12 }, (_, i) => mk(i, 'beat', i % 2 ? { cues: [[0, ARCAP], [20, 'two']] } : {})),
    ...Array.from({ length: 4 }, (_, i) => mk(40 + i, 'brain', { form: 'audio', audio: true, hls: `https://stream.test/${40 + i}.m3u8` })),
    ...Array.from({ length: 6 }, (_, i) => mk(60 + i, 'body', { form: 'text', videoId: `texto${String(60 + i).padStart(5, '0')}`, author: `Author ${i}`, ref: `Ref ${i}`, sourceUrl: `https://example.org/s/${i}`, license: 'CC BY 4.0', ...(i >= 3 ? { excerpt: 'Short passage that fits the first step. Two sentences are enough.' } : {}) })),
  ];
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify({ updatedAt: '2026-10-23T00:00:00Z', lastRun: '2026-10-23T00:00:00Z', moments })));
  return { body: JSON.stringify({ v: 1, iv: Buffer.from(iv).toString('base64url'), ct: Buffer.from(ct).toString('base64url') }), k: Buffer.from(raw).toString('base64url') };
}

const results = { at: new Date().toISOString(), runs: [] };
let cur;
const fail = (name, detail) => { cur.checks[name] = false; cur.failures.push(`${name}: ${detail}`); };
const ok = (name) => { if (!(name in cur.checks)) cur.checks[name] = true; };
const eq = (name, cond, detail) => { if (cond) ok(name); else fail(name, typeof detail === 'function' ? detail() : detail); };

/** Messung im Seitenkontext: alle sichtbaren Bedienelemente und Textblöcke des Video-Reiters */
const measure = () => {
  const R = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const shown = (e) => { if (!e) return false; const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0 && r.width > 0 && r.height > 0; };
  const slot = document.querySelector('.vslot[aria-hidden="false"]');
  const player = slot?.querySelector('.vframe > div');
  const out = { W: innerWidth, H: innerHeight, desk: !!document.querySelector('.desk'), mqDesktop: matchMedia('(min-width: 1181px)').matches, mqLandscape: matchMedia('(orientation: landscape) and (max-height: 500px)').matches, phone: document.querySelector('.vfeed')?.hasAttribute('data-phone') ?? null };
  out.scrollH = document.scrollingElement.scrollHeight; out.scrollW = document.scrollingElement.scrollWidth;
  const feed = document.querySelector('.vfeed');
  out.feedScroll = feed ? feed.scrollTop + feed.scrollLeft : 0;
  out.player = R(player);
  out.today = shown(document.querySelector('.vtoday'));
  out.tabs = [...document.querySelectorAll('.head-tabs button')].filter(shown).map((e) => ({ name: e.textContent.trim(), ...R(e) }));
  out.rate = shown(document.querySelector('.head-rate')) ? R(document.querySelector('.head-rate')) : null;
  const bar = document.querySelector('.vactions');
  out.bar = bar && shown(bar) ? R(bar) : null;
  out.btns = bar ? [...bar.querySelectorAll('button')].filter(shown).map((e) => ({ id: e.getAttribute('data-testid'), ...R(e) })) : [];
  out.labels = bar ? [...bar.querySelectorAll('.vlabel')].filter(shown).length : 0;
  const info = document.querySelector('.vinfo');
  out.info = info && shown(info) ? R(info) : null;
  const title = document.querySelector('.vtitle');
  if (title && shown(title)) { const cs = getComputedStyle(title); out.title = { ...R(title), lh: parseFloat(cs.lineHeight), text: title.textContent.length }; }
  const caps = [...document.querySelectorAll('.vcaption span')].filter((e) => shown(e) && !e.closest('[aria-hidden="true"]') && (e.textContent ?? '').trim());
  out.cap = caps.length ? R(caps[0]) : null;
  const src = document.querySelector('.vsource');
  out.source = src && shown(src) ? R(src) : null;
  out.vtrack = shown(document.querySelector('.vtrack')) ? R(document.querySelector('.vtrack')) : null;
  out.hook = document.querySelector('.vtitle')?.textContent ?? '';
  out.moment = window.__core?.moment()?.id ?? null;
  out.state = window.__core?.state?.() ?? null;
  out.time = window.__core?.time?.() ?? 0;
  out.rateVal = window.__core?.rate?.() ?? null;
  out.loads = (window.__ytlog ?? []).filter((x) => /^(load|cue) /.test(x)).length;
  out.tagged = player ? player.__tag ?? null : null;
  return out;
};

const hit = (a, b, tol = 0.5) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > tol && Math.min(a.b, b.b) - Math.max(a.t, b.t) > tol;
const inWin = (r, W, H) => r.l >= -0.5 && r.t >= -0.5 && r.r <= W + 0.5 && r.b <= H + 0.5;

async function open(type, launched, prof, p) {
  const base = devices[prof.device] ?? devices['iPhone 14'];
  const common = { viewport: { width: prof.h, height: prof.w }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' };
  const cx = type === webkit ? await launched.newContext({ ...base, ...common }) : await launched.newContext({ ...common, userAgent: base.userAgent });
  // Sicherheitsrand folgt der Ausrichtung wie auf dem Gerät: Hochformat 59 oben, 34 unten, Querformat Insel links oder rechts, 21 unten
  await cx.addInitScript(({ l, r, b }) => {
    const put = () => { if (!document.documentElement) return false; const st = document.createElement('style'); st.textContent = `@media (orientation: portrait){:root{--safe-top:59px;--safe-bottom:34px;--safe-left:0px;--safe-right:0px}}@media (orientation: landscape){:root{--safe-top:0px;--safe-bottom:${b}px;--safe-left:${l}px;--safe-right:${r}px}}`; document.documentElement.appendChild(st); return true; };
    if (!put()) document.addEventListener('readystatechange', put, { once: true });
  }, { l: prof.l, r: prof.r, b: prof.b });
  await cx.route('https://www.youtube.com/iframe_api', (x) => x.fulfill({ contentType: 'text/javascript', body: FAKE }));
  await cx.route(/i\.ytimg\.com|fonts\.g/, (x) => x.abort());
  await cx.route('https://stream.test/**', (x) => x.fulfill({ contentType: 'application/vnd.apple.mpegurl', body: '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:10\n#EXT-X-MEDIA-SEQUENCE:0\n' }));
  const pg = await cx.newPage();
  const errors = [];
  pg.on('pageerror', onPageError(errors));
  await pg.addInitScript(() => { window.__ytSlow = true; });
  await pg.route(/moments\/pool\.enc/, (x) => x.fulfill({ contentType: 'application/json', body: p.body }));
  await pg.goto(`${url}?now=2026-10-23&seed=3#k=${p.k}`);
  try { await pg.waitForFunction(() => !!window.__core?.moment(), null, { timeout: 8000 }); } catch { fail(`laden ${prof.name}`, 'Feed lädt nicht'); }
  await pg.waitForTimeout(700);
  return { cx, pg, errors };
}

const rot = async (pg, w, h) => { await pg.setViewportSize({ width: w, height: h }); await pg.waitForTimeout(500); };
const longPress = async (pg, W, H) => { await pg.mouse.move(W / 2, H / 2); await pg.mouse.down(); await sleep(700); await pg.mouse.up(); await pg.waitForTimeout(300); };
const goVideo = async (pg) => { await pg.locator('[data-testid=form-switch] button:has-text("Video")').first().click({ timeout: 2500 }).catch(() => {}); await pg.waitForTimeout(600); };

async function runProfile(type, launched, prof, tag) {
  const { cx, pg, errors } = await open(type, launched, prof, await pool());
  // Die Abdeckfläche über dem YouTube-Titelbereich liegt nur kurz nach dem Start: Bilder erst danach, damit sie den Dauerzustand zeigen
  const shot = async (n) => { await pg.waitForFunction(() => [...document.querySelectorAll('[data-testid=vcover]')].every((c) => c.style.visibility !== 'visible'), null, { timeout: 5000 }).catch(() => {}); await pg.screenshot({ path: `${out}/${n}-${tag}-${prof.name}.png` }); };
  const P = { w: prof.h, h: prof.w }; // Hochformat
  const L = { w: prof.w, h: prof.h }; // Querformat
  const lab = (s) => `${s} ${tag} ${prof.name}`;

  // Hochformat vorher (der Handy-Aufbau darunter bleibt wie er ist)
  await pg.waitForFunction(() => window.__core.state() === 1, null, { timeout: 6000 }).catch(() => {});
  await pg.evaluate(() => { const p = document.querySelector('.vslot[aria-hidden="false"] .vframe > div'); if (p) p.__tag = 'p1'; });
  const p0 = await pg.evaluate(measure);
  await shot('0-hochformat');

  // Querformat: Tempo 2x einschalten, damit die Tempo-Pille mitgeprüft wird (zweimal lang drücken)
  await rot(pg, L.w, L.h);
  await longPress(pg, L.w, L.h); await longPress(pg, L.w, L.h);
  await pg.waitForTimeout(400);
  let m = await pg.evaluate(measure);
  const base = { loads: m.loads, moment: m.moment };
  eq(lab('Desktop-Layout greift nicht'), !m.desk && !m.mqDesktop && m.phone === false, () => `desk ${m.desk}, min-width 1181 ${m.mqDesktop}, data-phone ${m.phone}`);
  eq(lab('Abfrage Querformat greift'), m.mqLandscape, 'Media-Query trifft nicht');
  eq(lab('Tempo 2x steht'), m.rateVal === 2 && !!m.rate, () => `rate ${m.rateVal}`);
  await shot('1-video');

  // A1
  const pl = m.player;
  eq(lab('A1 Video Höhe gleich Fensterhöhe'), !!pl && Math.abs(pl.t) <= 1 && Math.abs(pl.h - m.H) <= 1, () => JSON.stringify(pl));
  eq(lab('A1 Video 16:9'), !!pl && Math.abs(pl.w - (m.H * 16) / 9) <= 1.5, () => `Breite ${pl && pl.w}, erwartet ${(m.H * 16) / 9}`);
  eq(lab('A1 Video waagrecht mittig'), !!pl && Math.abs((pl.l + pl.r) / 2 - m.W / 2) <= 1, () => `Mitte ${pl && (pl.l + pl.r) / 2}, Fenster ${m.W / 2}`);
  // A2
  eq(lab('A2 Leiste vollständig da'), m.btns.length >= 4, () => `${m.btns.length} Knöpfe`);
  eq(lab('A2 Leiste im Fenster'), !!m.bar && m.bar.t >= -0.5 && m.bar.b <= m.H - prof.b + 0.5 && m.bar.l >= prof.l - 0.5 && m.bar.r <= m.W - prof.r + 0.5, () => JSON.stringify({ bar: m.bar, safe: [prof.l, prof.r, prof.b] }));
  eq(lab('A2 Tippflächen mindestens 44 px'), m.btns.length > 0 && m.btns.every((b) => b.w >= 43.5 && b.h >= 43.5), () => m.btns.map((b) => `${b.id} ${Math.round(b.w)}x${Math.round(b.h)}`).join(', '));
  eq(lab('A2 keine Beschriftung'), m.labels === 0, () => `${m.labels} Beschriftungen sichtbar`);
  // A3
  eq(lab('A3 Zähler ausgeblendet'), !m.today, 'today sichtbar');
  eq(lab('A3 Reiter sichtbar'), m.tabs.length === 3 && m.tabs.every((t) => inWin(t, m.W, m.H)), () => JSON.stringify(m.tabs.map((t) => t.name)));
  // A4
  eq(lab('A4 Überschrift höchstens 2 Zeilen'), !!m.title && m.title.h / m.title.lh <= 2.05, () => JSON.stringify(m.title));
  eq(lab('A4 Überschrift links ab sicherer Zone'), !!m.info && m.info.l >= prof.l + 15.5, () => `info ${m.info && m.info.l}, sicher ${prof.l}`);
  eq(lab('A4 Überschrift endet vor der Leiste'), !!m.info && !!m.bar && m.info.r <= m.bar.l - 0.5, () => `info bis ${m.info && m.info.r}, Leiste ab ${m.bar && m.bar.l}`);
  eq(lab('A4 Überschrift im Fenster'), !!m.info && m.info.b <= m.H - prof.b + 0.5, () => JSON.stringify(m.info));
  // A5 (Ruhezustand)
  const overlapCheck = (mm, nm) => {
    const items = [...mm.tabs.map((t) => [`Reiter ${t.name}`, t]), ...(mm.rate ? [['Tempo', mm.rate]] : []), ...mm.btns.map((b) => [`Knopf ${b.id}`, b]), ...(mm.info ? [['Überschrift', mm.info]] : []), ...(mm.cap ? [['Untertitel', mm.cap]] : [])];
    const bad = [];
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) if (hit(items[i][1], items[j][1])) bad.push(`${items[i][0]} x ${items[j][0]}`);
    const out2 = items.filter(([, r]) => !inWin(r, mm.W, mm.H)).map(([n]) => n);
    eq(`${nm} A5 keine Überlappung`, bad.length === 0, () => bad.join(' | '));
    eq(`${nm} A5 nichts außerhalb`, out2.length === 0, () => out2.join(', '));
    eq(`${nm} A5 kein Scrollen`, mm.scrollH <= mm.H + 1 && mm.scrollW <= mm.W + 1 && mm.feedScroll === 0, () => `scroll ${mm.scrollW}x${mm.scrollH}, Fenster ${mm.W}x${mm.H}, Feed ${mm.feedScroll}`);
  };
  overlapCheck(m, lab('Video'));

  // Moment mit zweizeiliger Überschrift und mit Untertitel suchen (Wischen), jeweils prüfen
  let sawCap = false, sawLong = false;
  for (let i = 0; i < 11 && !(sawCap && sawLong); i++) {
    await pg.evaluate(() => window.__core.next()); await pg.waitForTimeout(700);
    const q = await pg.evaluate(measure);
    if (q.cap && !sawCap) {
      sawCap = true;
      eq(lab('A4 Untertitel über der Überschrift'), !!q.info && q.cap.b <= q.info.t + 0.5, () => `Untertitel bis ${q.cap.b}, Überschrift ab ${q.info && q.info.t}`);
      eq(lab('A4 Untertitel endet vor der Leiste'), !!q.bar && q.cap.r <= q.bar.l - 0.5, () => `Untertitel bis ${q.cap.r}, Leiste ab ${q.bar && q.bar.l}`);
      eq(lab('A4 Untertitel links ab sicherer Zone'), q.cap.l >= prof.l + 15.5, () => `Untertitel ab ${q.cap.l}`);
      eq(lab('A4 Untertitel unter dem Reiter'), q.tabs.every((t) => q.cap.t >= t.b - 0.5), () => `Untertitel ab ${q.cap.t}, Reiter bis ${Math.max(...q.tabs.map((t) => t.b))}`);
      overlapCheck(q, lab('Video mit Untertitel'));
      await shot('2-video-untertitel');
    }
    if (q.title && q.title.text > 100 && !sawLong) {
      sawLong = true;
      eq(lab('A4 lange Überschrift auf 2 Zeilen gekürzt'), q.title.h / q.title.lh <= 2.05, () => JSON.stringify(q.title));
      overlapCheck(q, lab('Video lange Überschrift'));
      await shot('3-video-lange-ueberschrift');
    }
  }
  eq(lab('Untertitel gesehen'), sawCap, 'kein Moment mit Untertitel');
  eq(lab('lange Überschrift gesehen'), sawLong, 'kein Moment mit langer Überschrift');
  // zurück zum Ausgangsmoment für den Drehtest ist unnötig: der Test tagt das Player-Element des aktuellen Moments neu
  await pg.waitForFunction(() => window.__core.state() === 1, null, { timeout: 6000 }).catch(() => {});
  await pg.evaluate(() => { const p = document.querySelector('.vslot[aria-hidden="false"] .vframe > div'); if (p) p.__tag = 'p2'; });
  const pb = await pg.evaluate(measure);
  await rot(pg, P.w, P.h);
  const portrait = await pg.evaluate(measure);

  // Drehen: Hochformat, Querformat, Hochformat, Querformat. Dasselbe Player-Element, Wiedergabe läuft weiter, kein neuer Ladebefehl
  const a0 = await pg.evaluate(measure);
  let tMax = a0.time;
  for (let k = 0; k < 2; k++) {
    await rot(pg, L.w, L.h);
    const x = await pg.evaluate(measure);
    eq(lab(`A5 Drehen ${k + 1} Querformat dasselbe Player-Element`), x.tagged === 'p2', () => `tag ${x.tagged}`);
    await rot(pg, P.w, P.h);
    const y = await pg.evaluate(measure);
    eq(lab(`A5 Drehen ${k + 1} Hochformat dasselbe Player-Element`), y.tagged === 'p2', () => `tag ${y.tagged}`);
    eq(lab(`A5 Drehen ${k + 1} kein neuer Ladebefehl`), y.loads === a0.loads && y.moment === a0.moment, () => `Ladebefehle ${a0.loads} nach ${y.loads}, Moment ${a0.moment} nach ${y.moment}`);
    tMax = Math.max(tMax, y.time);
  }
  await pg.waitForTimeout(600);
  const z = await pg.evaluate(measure);
  eq(lab('A5 Wiedergabe läuft nach dem Drehen'), z.state === 1 && z.time > a0.time, () => `state ${z.state}, Zeit ${a0.time} nach ${z.time}`);
  eq(lab('A5 Hochformat-Maße wie vorher'), !!portrait.player && !!z.player && ['l', 't', 'w', 'h'].every((k) => Math.abs(portrait.player[k] - z.player[k]) <= 0.5) && ['l', 't', 'w', 'h'].every((k) => Math.abs((portrait.bar ?? { [k]: 0 })[k] - ((z.bar ?? { [k]: 0 })[k])) <= 0.5) && portrait.phone === z.phone, () => JSON.stringify({ vorher: portrait.player, nachher: z.player, bar: [portrait.bar, z.bar] }));
  eq(lab('Hochformat ohne Querformat-Regeln'), !portrait.mqLandscape && portrait.phone === true && p0.phone === true && Math.abs(p0.player.w - portrait.player.w) <= 0.5, () => JSON.stringify({ p0: p0.player, portrait: portrait.player }));
  await shot('4-hochformat-nach-drehen');
  await rot(pg, L.w, L.h);

  // A6: Audio und Text
  for (const [form, label] of [['audio', 'Audio'], ['text', 'Text']]) {
    try { await pg.locator(`[data-testid=form-switch] button:has-text("${label}")`).first().click({ timeout: 2500 }); } catch { fail(lab(`A6 ${form} öffnen`), 'Reiter nicht erreichbar'); continue; }
    await pg.waitForTimeout(900);
    const r = await pg.evaluate(() => {
      const shown = (e) => { const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0 && r.width > 0 && r.height > 0; };
      const W = innerWidth, H = innerHeight;
      const blocks = [];
      for (const el of document.querySelectorAll('body *')) {
        if (el.closest('.vslot') || el.closest('[aria-hidden="true"]') || el.closest('nav') || !shown(el)) continue;
        const texts = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());
        const isBtn = el.matches('.vactions button, .head-tabs button, .head-rate, .vaudio-art');
        if (!texts.length && !isBtn) continue;
        let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
        if (isBtn) { const q = el.getBoundingClientRect(); l = q.left; t = q.top; r = q.right; b = q.bottom; }
        else for (const n of texts) { const g = document.createRange(); g.selectNodeContents(n); for (const q of g.getClientRects()) { if (q.width < 1 || q.height < 1) continue; l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom); } }
        if (!isFinite(l)) continue;
        const box = el.getBoundingClientRect(); const cs = getComputedStyle(el);
        if (cs.overflow !== 'visible' || cs.webkitLineClamp !== 'none') { t = Math.max(t, box.top); b = Math.min(b, box.bottom); l = Math.max(l, box.left); r = Math.min(r, box.right); }
        if (r - l < 1 || b - t < 1) continue;
        blocks.push({ el, l, t, r, b, name: `${el.tagName}.${String(el.className).slice(0, 24)}` });
      }
      const over = [];
      for (let i = 0; i < blocks.length; i++) for (let j = i + 1; j < blocks.length; j++) {
        const a = blocks[i], c = blocks[j];
        if (a.el.contains(c.el) || c.el.contains(a.el)) continue;
        if (Math.min(a.r, c.r) - Math.max(a.l, c.l) > 1 && Math.min(a.b, c.b) - Math.max(a.t, c.t) > 1) over.push(`${a.name} x ${c.name}`);
      }
      const cut = blocks.filter((b) => b.l < -1 || b.t < -1 || b.r > W + 1 || b.b > H + 1).map((b) => `${b.name} ${Math.round(b.l)},${Math.round(b.t)},${Math.round(b.r)},${Math.round(b.b)}`);
      const bar = document.querySelector('.vactions');
      const br = bar?.getBoundingClientRect();
      const body = document.querySelector('[data-testid=text-body]');
      return { over, cut, scrollH: document.scrollingElement.scrollHeight, H, W, bar: br ? { t: br.top, b: br.bottom, l: br.left, r: br.right } : null, bodyOverflow: body ? body.scrollHeight > body.clientHeight + 1 : false, nBlocks: blocks.length };
    });
    await shot(`5-${form}`);
    eq(lab(`A6 ${form} Messung hat Blöcke`), r.nBlocks >= 5, () => `${r.nBlocks} Blöcke`);
    eq(lab(`A6 ${form} keine Überlappung`), r.over.length === 0, () => r.over.slice(0, 5).join(' | '));
    eq(lab(`A6 ${form} nichts abgeschnitten`), r.cut.length === 0 && !r.bodyOverflow, () => r.cut.slice(0, 5).join(' | ') + (r.bodyOverflow ? ' Textkörper läuft über' : ''));
    eq(lab(`A6 ${form} Leiste im Fenster`), !!r.bar && r.bar.t >= -0.5 && r.bar.b <= r.H + 0.5 && r.bar.l >= -0.5 && r.bar.r <= r.W + 0.5, () => JSON.stringify(r.bar));
    eq(lab(`A6 ${form} kein Scrollen`), r.scrollH <= r.H + 1, () => `${r.scrollH} > ${r.H}`);
    // Runde 71: Symbol der Play-Taste hebt sich in beiden Farbschemata von der Taste ab (Kontrast ab 4,5). Vorher war es im hellen Schema hell auf hell.
    if (form === 'audio') {
      for (const scheme of ['light', 'dark']) {
        await pg.emulateMedia({ colorScheme: scheme }); await pg.waitForTimeout(450);
        const k = await pg.evaluate(() => {
          const b = document.querySelector('[data-testid=ctl-play]'); const sv = b?.querySelector('svg');
          if (!b || !sv) return null;
          const rgb = (x) => (x.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
          const lum = (c) => { const [r, g, bl] = c.map((v) => { const u = v / 255; return u <= 0.03928 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
          const fg = getComputedStyle(sv).color; const bg = getComputedStyle(b).backgroundColor;
          const a = lum(rgb(fg)); const c = lum(rgb(bg));
          return { fg, bg, ratio: (Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05) };
        });
        eq(lab(`A6 audio Play-Taste Kontrast ${scheme}`), !!k && k.ratio >= 4.5, () => JSON.stringify(k));
      }
      await pg.emulateMedia({ colorScheme: null });
    }
  }

  // A7: Abrufkarte (im Video-Reiter) und Endseite
  await goVideo(pg);
  await pg.evaluate(() => window.__core.showRecall(window.__core.moment().id)); await pg.waitForTimeout(700);
  const rc = async () => pg.evaluate(() => {
    const W = innerWidth, H = innerHeight;
    const btns = [...document.querySelectorAll('[data-testid=recall-page] button')].map((e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { id: e.getAttribute('data-testid'), t: r.top, b: r.bottom, l: r.left, r: r.right, vis: cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 }; });
    const page = document.querySelector('[data-testid=recall-page]');
    return { has: !!document.querySelector('[data-testid=recall-card]'), btns, W, H, scroll: page ? page.scrollHeight - page.clientHeight : 0 };
  });
  let c1 = await rc();
  await shot('6-abrufkarte');
  eq(lab('A7 Abrufkarte da'), c1.has, 'Abrufkarte nicht gefunden');
  eq(lab('A7 Abrufkarte Knöpfe sichtbar'), c1.btns.length >= 4 && c1.btns.every((b) => b.vis && b.t >= -0.5 && b.b <= c1.H - prof.b + 0.5 && b.l >= prof.l - 0.5 && b.r <= c1.W - prof.r + 0.5), () => JSON.stringify(c1.btns.map((b) => [b.id, Math.round(b.t), Math.round(b.b)])));
  eq(lab('A7 Abrufkarte ohne verdeckten Inhalt'), c1.scroll <= 1, () => `Inhalt ${c1.scroll} px höher als die Seite`);
  await pg.locator('[data-testid=recall-option]').nth(1).click({ timeout: 2500 }).catch(() => fail(lab('A7 Antwort tippbar'), 'Option nicht erreichbar'));
  await pg.waitForTimeout(700);
  c1 = await rc();
  await shot('7-abrufkarte-antwort');
  const next = c1.btns.find((b) => b.id === 'recall-next');
  // "Next" ganz im Fenster und mindestens 12 px über der Unterkante (die Höhe der Home-Anzeige liegt darunter, die Karte reicht nach der Antwort etwas in den unteren Sicherheitsrand)
  eq(lab('A7 Next nach der Antwort erreichbar'), !!next && next.vis && next.b <= c1.H - 12 && next.t >= 0, () => JSON.stringify(next));
  await pg.locator('[data-testid=recall-next]').click({ timeout: 2500 }).catch(() => fail(lab('A7 Next tippbar'), 'nicht erreichbar'));
  await pg.waitForTimeout(500);
  // Endseite: bis ans Ende der Warteschlange blättern
  for (let i = 0; i < 40; i++) {
    if (await pg.locator('[data-testid=end-page]').count()) break;
    if (await pg.locator('[data-testid=recall-page]').count()) await pg.evaluate(() => window.__core.skipRecall());
    await pg.evaluate(() => window.__core.next()); await pg.waitForTimeout(150);
  }
  await pg.waitForTimeout(600);
  const en = await pg.evaluate(() => {
    const e = document.querySelector('[data-testid=end-page]');
    const btns = [...document.querySelectorAll('.vend-btn')].map((x) => { const r = x.getBoundingClientRect(); return { t: r.top, b: r.bottom, l: r.left, r: r.right, w: r.width, h: r.height, txt: x.textContent.trim().slice(0, 14) }; });
    const q = e?.getBoundingClientRect();
    return { has: !!e, btns, W: innerWidth, H: innerHeight, box: q ? { t: q.top, b: q.bottom } : null, scroll: e ? e.scrollHeight - e.clientHeight : 0 };
  });
  await shot('8-endseite');
  eq(lab('A7 Endseite da'), en.has, 'Endseite nicht erreicht');
  eq(lab('A7 Endseite Knöpfe sichtbar'), en.btns.length >= 2 && en.btns.every((b) => b.t >= -0.5 && b.b <= en.H - prof.b + 0.5 && b.l >= prof.l - 0.5 && b.r <= en.W - prof.r + 0.5), () => JSON.stringify(en.btns.map((b) => [b.txt, Math.round(b.t), Math.round(b.b)])));
  eq(lab('A7 Endseite ohne verdeckten Inhalt'), en.scroll <= 1, () => `${en.scroll} px`);

  eq(lab('keine Seitenfehler'), errors.length === 0, () => errors.slice(0, 2).join(' | '));
  await cx.close();
}

const targets = (process.env.E2E_BROWSERS ?? 'webkit,chromium').split(',');
for (const tag of targets) {
  const type = tag === 'webkit' ? webkit : chromium;
  cur = { browser: tag, checks: {}, failures: [] };
  let launched;
  try {
    launched = await type.launch(process.env.E2E_CHROME && type === chromium ? { executablePath: process.env.E2E_CHROME } : {});
    for (const prof of PROFILES) await runProfile(type, launched, prof, tag);
  } catch (e) {
    fail(`Lauf ${tag}`, String(e).slice(0, 300));
  } finally {
    await launched?.close().catch(() => {});
  }
  cur.green = Object.values(cur.checks).filter(Boolean).length;
  cur.red = cur.failures.length;
  results.runs.push(cur);
  console.log(JSON.stringify({ browser: tag, green: cur.green, red: cur.red, failures: cur.failures }));
}
writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 2));
process.exit(results.runs.some((r) => r.red > 0) ? 1 : 0);
