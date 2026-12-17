// Runde 90, Teil A (Fortsetzung): Vergleich Vorschau (.ph-ghost) gegen echte Karte. Der Finger hält den Zug bei 70 Prozent der Höhe an (Vorschau steht still im Bild), dann Loslassen.
// Je Element der Karte (Blatt-Elemente und Bilder) werden Lage (relativ zur Karte), Schriftgröße, Zeilenzahl, Farbe, Deckkraft und Text gemessen, vorher an der Vorschau, nachher an der echten Karte.
// Ausgabe: JSON mit Abweichungen, dazu Bildpaare (Vorschau-Ausschnitt, echte Karte).
// Aufruf: E2E_CHROME=<chrome> node tests/e2e/r90-ghost.mjs <ausgabeordner>
import { mkdirSync, writeFileSync } from 'node:fs';
import * as L from './r90-lib.mjs';

const out = process.argv[2] ?? 'pipeline/out/r90-ghost';
mkdirSync(out, { recursive: true });
const { browser, pg, cdp, errors } = await L.launch();

const SNAP = (rootSel) => {
  const root = document.querySelector(rootSel);
  if (!root) return null;
  const rr = root.getBoundingClientRect();
  const seen = new Map();
  const rows = [];
  for (const el of root.querySelectorAll('*')) {
    const leaf = el.children.length === 0 || ['IMG', 'CANVAS', 'svg'].includes(el.tagName);
    if (!leaf) continue;
    const cls = (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean).join('.');
    const key = `${el.tagName.toLowerCase()}.${cls}`;
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const lh = parseFloat(cs.lineHeight) || 0;
    rows.push({ k: `${key}#${n}`, x: Math.round(r.left - rr.left), y: Math.round(r.top - rr.top), w: Math.round(r.width), h: Math.round(r.height), fs: cs.fontSize, lines: lh && r.height && el.textContent ? Math.round(r.height / lh) : null, col: cs.color, bg: cs.backgroundColor, op: cs.opacity, vis: cs.visibility, txt: (el.textContent ?? '').slice(0, 40), src: el.tagName === 'IMG' ? (el.currentSrc || el.src).slice(-24) : undefined, loaded: el.tagName === 'IMG' ? el.complete && el.naturalWidth > 0 : undefined });
  }
  return { top: Math.round(rr.top), h: Math.round(rr.height), rows };
};
const diff = (a, b) => {
  const mb = new Map(b.rows.map((r) => [r.k, r]));
  const res = [];
  for (const r of a.rows) {
    const s = mb.get(r.k);
    if (!s) { res.push({ k: r.k, only: 'ghost', txt: r.txt }); continue; }
    const d = {};
    for (const f of ['x', 'y', 'w', 'h', 'fs', 'lines', 'col', 'bg', 'op', 'vis', 'txt', 'loaded']) if (String(r[f]) !== String(s[f])) d[f] = [r[f], s[f]];
    if (Object.keys(d).length) res.push({ k: r.k, ...d });
    mb.delete(r.k);
  }
  for (const [k, r] of mb) res.push({ k, only: 'real', txt: r.txt });
  return res;
};

const result = {};
// Pixelvergleich zweier Ausschnitte (Vorschau gegen echte Karte): Anteil der Pixel, die sich um mehr als 24 je Kanal unterscheiden
const PIX = async ([a, b]) => {
  const load = (d) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = `data:image/png;base64,${d}`; });
  const [ia, ib] = await Promise.all([load(a), load(b)]);
  const px = (i) => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(0, 0, i.width, i.height).data; };
  const da = px(ia), db = px(ib);
  let n = 0;
  const total = da.length / 4;
  for (let k = 0; k < da.length; k += 4) if (Math.abs(da[k] - db[k]) > 24 || Math.abs(da[k + 1] - db[k + 1]) > 24 || Math.abs(da[k + 2] - db[k + 2]) > 24) n++;
  return { w: ia.width === ib.width, diffPct: Math.round((n / total) * 10000) / 100 };
};
const TABS = (process.env.TABS ?? 'audio,video,text').split(',');
const SEL = { audio: [".ph-ghost[data-dir=next] > div", '.vui > .ph-audio'], video: [".ph-ghost[data-dir=next] > div", '.vui > .ph-video'], text: ['.vtext-page[data-pos=next] > .vtext', '[data-testid=text-view]'] };
for (const tab of TABS) {
  await L.gotoTab(pg, tab);
  result[tab] = [];
  for (let rep = 0; rep < 4; rep++) {
    const hold = await L.touchHold(cdp, { y0: 822, frac: 669 / L.H, ms: 500 });
    const ghost = await pg.evaluate(SNAP, SEL[tab][0]);
    const gRect = await pg.evaluate((sel) => { const r = document.querySelector(sel)?.getBoundingClientRect(); return r ? { x: r.left, y: r.top, width: r.width, height: r.height } : null; }, SEL[tab][0]);
    const gClip = gRect ? { x: Math.max(0, gRect.x), y: Math.max(0, gRect.y), width: Math.min(gRect.width, L.W), height: Math.min(gRect.height, 860 - Math.max(0, gRect.y)) } : null;
    const gShot = gClip && gClip.height > 40 ? (await pg.screenshot({ clip: gClip, scale: 'css' })).toString('base64') : null;
    await pg.screenshot({ path: `${out}/${tab}-${rep}-ghost.png`, scale: 'css' });
    const gid = await pg.evaluate(() => document.querySelector('.ph-ghost[data-dir=next] .ph-hook, .ph-ghost[data-dir=next] .pv-hook, .vtext-page[data-pos=next] .ptx-hook')?.textContent?.slice(0, 20));
    await hold.release();
    await L.waitIdle(pg, 5000);
    await L.sleep(1500);
    const real = await pg.evaluate(SNAP, SEL[tab][1]);
    const rTop = gClip ? await pg.evaluate((sel) => document.querySelector(sel).getBoundingClientRect().top, SEL[tab][1]) : 0;
    const rShot = gClip && gShot ? (await pg.screenshot({ clip: { x: gClip.x, y: rTop, width: gClip.width, height: gClip.height }, scale: 'css' })).toString('base64') : null;
    if (gShot && rShot) { writeFileSync(`${out}/${tab}-${rep}-clip-ghost.png`, Buffer.from(gShot, 'base64')); writeFileSync(`${out}/${tab}-${rep}-clip-real.png`, Buffer.from(rShot, 'base64')); }
    const pix = gShot && rShot ? await pg.evaluate(PIX, [gShot, rShot]) : null;
    await pg.screenshot({ path: `${out}/${tab}-${rep}-real.png`, scale: 'css' });
    const rid = await pg.evaluate(() => (document.querySelector('.vui > .ph-audio .ph-hook, .vui > .ph-video .pv-hook') ?? document.querySelector('[data-testid=text-view] .ptx-hook'))?.textContent?.slice(0, 20));
    result[tab].push({ rep, ghostTop: ghost?.top, realTop: real?.top, ghostHook: gid, realHook: rid, sameMoment: gid === rid, pix, diffs: ghost && real ? diff(ghost, real) : 'no snapshot', nGhost: ghost?.rows.length, nReal: real?.rows.length });
    await L.sleep(500);
  }
}
writeFileSync(`${out}/ghost-diff.json`, JSON.stringify(result, null, 1));
for (const [tab, reps] of Object.entries(result)) for (const r of reps) console.log(tab, r.rep, 'sameMoment', r.sameMoment, JSON.stringify(r.ghostHook), JSON.stringify(r.realHook), 'elems', r.nGhost, r.nReal, 'diffs', Array.isArray(r.diffs) ? r.diffs.length : r.diffs, 'pixel', JSON.stringify(r.pix));
console.log('errors', errors);
await browser.close();
