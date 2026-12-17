// Runde 90, Teil C: Ebenen (Compositor). Layer-Baum über CDP LayerTree vor dem Aufsetzen, während des Haltens (data-moving) und nach dem Einrasten, mit Größe in Bildschirmpixeln
// (Fläche relativ zum Fenster) und Gründen für die Ebene. Dazu Raster-Zeit in den ersten 150 ms nach dem Aufsetzen (Tracing, RasterTask) und eine Liste teurer Effekte an bewegten Teilen (computed style).
// Aufruf: E2E_CHROME=<chrome> node tests/e2e/r90-layers.mjs <ausgabe.json>
import { writeFileSync } from 'node:fs';
import * as L from './r90-lib.mjs';

const out = process.argv[2] ?? 'pipeline/out/r90-layers.json';
const { browser, pg, cdp } = await L.launch();
await cdp.send('DOM.enable');
await cdp.send('LayerTree.enable');
let tree = [];
cdp.on('LayerTree.layerTreeDidChange', (e) => { if (e.layers) tree = e.layers; });
const winArea = L.W * L.H;
const snapLayers = async () => {
  await pg.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await L.sleep(250);
  const layers = [];
  for (const l of tree) {
    let reasons = [];
    try { reasons = (await cdp.send('LayerTree.compositingReasons', { layerId: l.layerId })).compositingReasonIds ?? []; } catch {}
    let node = '';
    if (l.backendNodeId) { try { const d = await cdp.send('DOM.describeNode', { backendNodeId: l.backendNodeId }); const n = d.node; node = `${n.localName}${n.attributes ? '.' + (n.attributes[n.attributes.indexOf('class') + 1] ?? '').split(' ').join('.') : ''}`; } catch {} }
    layers.push({ w: Math.round(l.width), h: Math.round(l.height), areaPct: Math.round(((l.width * l.height) / winArea) * 100), draws: !!l.drawsContent, paint: l.paintCount, reasons, node });
  }
  return layers;
};
const effects = () => pg.evaluate(() => {
  const roots = ['.vstage', '.vui'].map((s) => document.querySelector(s)).filter(Boolean);
  const res = [];
  for (const r of roots) for (const el of [r, ...r.querySelectorAll('*')]) {
    const cs = getComputedStyle(el);
    const rc = el.getBoundingClientRect();
    const f = [];
    if (cs.backdropFilter && cs.backdropFilter !== 'none') f.push('backdrop-filter');
    if (cs.filter && cs.filter !== 'none') f.push('filter');
    if (cs.boxShadow && cs.boxShadow !== 'none') f.push('box-shadow');
    if (cs.mixBlendMode && cs.mixBlendMode !== 'normal') f.push('mix-blend-mode');
    if ((cs.maskImage && cs.maskImage !== 'none') || (cs.webkitMaskImage && cs.webkitMaskImage !== 'none')) f.push('mask-image');
    if (+cs.opacity < 1 && rc.width * rc.height > 150 * 150) f.push(`opacity ${cs.opacity}`);
    if (/gradient/.test(cs.backgroundImage) && rc.width * rc.height > 150 * 150) f.push('großer Verlauf');
    if (cs.willChange !== 'auto') f.push(`will-change ${cs.willChange}`);
    if (f.length) res.push({ el: `${el.tagName.toLowerCase()}.${(el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean).join('.')}`, f: f.join(', '), px: `${Math.round(rc.width)}x${Math.round(rc.height)}` });
  }
  return res;
});

const result = {};
for (const tab of ['video', 'audio', 'text']) {
  await L.gotoTab(pg, tab);
  await L.touchSwipe(cdp, L.FAST); await L.sleep(1200); await L.waitIdle(pg);
  const r = { idle: await snapLayers() };
  // Raster beim Aufsetzen: Tracing ab 50 ms vor dem Aufsetzen bis 400 ms danach
  const ev = [];
  const h = (p) => ev.push(...p.value);
  cdp.on('Tracing.dataCollected', h);
  const done = new Promise((res) => cdp.once('Tracing.tracingComplete', res));
  await cdp.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline,cc,blink.user_timing', transferMode: 'ReportEvents' });
  await pg.evaluate(() => { document.addEventListener('pointerdown', () => performance.mark('r90-down'), { capture: true, once: true }); });
  const hold = await L.touchHold(cdp, { y0: L.H * 0.8, frac: 0.3, ms: 300 });
  await L.sleep(250);
  await cdp.send('Tracing.end'); await done; cdp.off('Tracing.dataCollected', h);
  const down = ev.find((e) => e.name === 'r90-down')?.ts;
  const sel = (a, b) => ev.filter((e) => e.ph === 'X' && e.ts >= down + a && e.ts < down + b);
  const rast = (a, b) => { const t = sel(a, b).filter((e) => e.name === 'RasterTask'); return { n: t.length, ms: Math.round(t.reduce((s, e) => s + e.dur, 0) / 100) / 10 }; };
  r.rasterAfterDown = { '0-50ms': rast(0, 50e3), '50-150ms': rast(50e3, 150e3), '150-400ms': rast(150e3, 400e3) };
  r.rasterBeforeDown = (() => { const t = ev.filter((e) => e.ph === 'X' && e.name === 'RasterTask' && e.ts < down); return { n: t.length, ms: Math.round(t.reduce((s, e) => s + e.dur, 0) / 100) / 10 }; })();
  r.moving = await snapLayers();
  r.effectsMoving = await effects();
  await hold.release();
  await L.waitIdle(pg, 5000);
  await L.sleep(600);
  r.after = await snapLayers();
  result[tab] = r;
  const sum = (a) => ({ n: a.length, large: a.filter((l) => l.areaPct >= 20).length, areaPctSum: a.reduce((s, l) => s + l.areaPct, 0) });
  console.log(tab, 'idle', JSON.stringify(sum(r.idle)), 'moving', JSON.stringify(sum(r.moving)), 'after', JSON.stringify(sum(r.after)), 'raster', JSON.stringify(r.rasterAfterDown), 'vor Aufsetzen', JSON.stringify(r.rasterBeforeDown));
}
writeFileSync(out, JSON.stringify(result, null, 1));
await browser.close();
