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
for (const tab of ['audio', 'video']) {
  await L.gotoTab(pg, tab);
  result[tab] = [];
  for (let rep = 0; rep < 4; rep++) {
    const hold = await L.touchHold(cdp, { y0: L.H * 0.86, frac: 0.7, ms: 500 });
    const ghost = await pg.evaluate(SNAP, ".ph-ghost[data-dir=next] > div");
    await pg.screenshot({ path: `${out}/${tab}-${rep}-ghost.png`, scale: 'css' });
    const gid = await pg.evaluate(() => document.querySelector('.ph-ghost[data-dir=next] .ph-hook, .ph-ghost[data-dir=next] .pv-hook')?.textContent?.slice(0, 20));
    await hold.release();
    await L.waitIdle(pg, 5000);
    await L.sleep(1500);
    const real = await pg.evaluate(SNAP, ".vui > .ph-audio, .vui > .ph-video");
    await pg.screenshot({ path: `${out}/${tab}-${rep}-real.png`, scale: 'css' });
    const rid = await pg.evaluate(() => document.querySelector('.vui > .ph-audio .ph-hook, .vui > .ph-video .pv-hook')?.textContent?.slice(0, 20));
    result[tab].push({ rep, ghostTop: ghost?.top, realTop: real?.top, ghostHook: gid, realHook: rid, sameMoment: gid === rid, diffs: ghost && real ? diff(ghost, real) : 'no snapshot', nGhost: ghost?.rows.length, nReal: real?.rows.length });
    await L.sleep(500);
  }
}
writeFileSync(`${out}/ghost-diff.json`, JSON.stringify(result, null, 1));
for (const [tab, reps] of Object.entries(result)) for (const r of reps) console.log(tab, r.rep, 'sameMoment', r.sameMoment, JSON.stringify(r.ghostHook), JSON.stringify(r.realHook), 'elems', r.nGhost, r.nReal, 'diffs', Array.isArray(r.diffs) ? r.diffs.length : r.diffs);
console.log('errors', errors);
await browser.close();
