// Runde 90, Teil B (Funktionen): CPU-Profil (CDP Profiler, 200 µs) über mehrere Wische mit 4x Drosselung, aufgeteilt nach den Phasen Ziehen, Schlussbewegung, Einrasten.
// Die Funktionen werden über die Sourcemap des unminifizierten Baus (vite build --minify false --sourcemap) auf Datei und Zeile in src/ abgebildet. Eigenzeit je Funktion (ms über alle Wische).
// Aufruf: E2E_CHROME=<chrome> node tests/e2e/r90-prof.mjs <ausgabe.json> [dist-ordner]   Umgebung: TABS=audio,video,text  SWIPES=8  THROTTLE=4
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as L from './r90-lib.mjs';

const require = createRequire(import.meta.url);
const { SourceMapConsumer } = require('source-map-js');
const out = process.argv[2] ?? 'pipeline/out/r90-prof.json';
const dist = process.argv[3] ?? 'dist/assets';
const TABS = (process.env.TABS ?? 'audio,video,text').split(',');
const SWIPES = Number(process.env.SWIPES ?? 8);
const THROTTLE = Number(process.env.THROTTLE ?? 4);

const maps = new Map();
for (const f of readdirSync(dist).filter((x) => x.endsWith('.js.map'))) maps.set(f.replace('.map', ''), new SourceMapConsumer(JSON.parse(readFileSync(`${dist}/${f}`, 'utf8'))));
const orig = (url, line, col) => {
  const name = url.split('/').pop();
  const c = maps.get(name);
  if (!c) return null;
  const p = c.originalPositionFor({ line: line + 1, column: col });
  return p.source ? `${p.source.replace(/^(\.\.\/)+/, '')}:${p.line}` : null;
};

const INIT = `(() => {
  window.__mk = []; const mk = (n) => window.__mk.push([n, performance.now()]);
  document.addEventListener('pointerdown', () => mk('down'), true);
  document.addEventListener('pointerup', () => mk('up'), true);
  let last = -1; const loop = () => { const i = window.__core?.idx?.(); if (i !== undefined && last !== -1 && i !== last) mk('idx'); if (i !== undefined) last = i; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
})();`;

const res = {};
const { browser, pg, cdp } = await L.launch({ throttle: THROTTLE, init: INIT });
await cdp.send('Profiler.enable');
await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
for (const tab of TABS) {
  await L.gotoTab(pg, tab);
  for (let i = 0; i < 3; i++) { await L.touchSwipe(cdp, L.FAST); await L.sleep(1200); }
  await L.waitIdle(pg);
  await pg.evaluate(() => { window.__mk.length = 0; });
  await cdp.send('Profiler.start');
  const t0 = await pg.evaluate(() => performance.now());
  for (let i = 0; i < SWIPES; i++) { await L.touchSwipe(cdp, i % 2 ? L.FAST : L.SLOW); await L.sleep(1300); }
  const { profile } = await cdp.send('Profiler.stop');
  const mk = await pg.evaluate(() => window.__mk.slice());
  // Zeitachse: Probe-Zeit t0 (ms) entspricht ungefähr profile.startTime
  const off = t0 * 1000 - profile.startTime;
  const swipes = [];
  for (let i = 0; i < mk.length; i++) if (mk[i][0] === 'down') { const u = mk.slice(i).find((x) => x[0] === 'up'); const ix = mk.slice(i).find((x) => x[0] === 'idx'); if (u && ix) swipes.push([mk[i][1], u[1], ix[1]]); }
  const phaseOf = (ms) => { for (const [d, u, ix] of swipes) { if (ms >= d && ms < u) return 'drag'; if (ms >= u && ms < ix) return 'glide'; if (ms >= ix && ms < ix + 500) return 'settle'; } return null; };
  const nodes = new Map(profile.nodes.map((n) => [n.id, n]));
  const parent = new Map();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const label = (cf) => `${cf.functionName || '(anonymous)'} ${(cf.url ? orig(cf.url, cf.lineNumber, cf.columnNumber) : null) ?? (cf.url ? cf.url.split('/').pop() + ':' + (cf.lineNumber + 1) : '(native)')}`;
  const self = { drag: new Map(), glide: new Map(), settle: new Map() };
  let t = profile.startTime;
  profile.samples.forEach((id, k) => {
    const dt = profile.timeDeltas[k] / 1000;
    t += profile.timeDeltas[k];
    const ph = phaseOf((t + off) / 1000);
    if (!ph) return;
    const cf = nodes.get(id).callFrame;
    if (cf.functionName === '(idle)' || cf.functionName === '(program)') return;
    const loc = cf.url ? orig(cf.url, cf.lineNumber, cf.columnNumber) : null;
    let key = `${cf.functionName || '(anonymous)'} ${loc ?? (cf.url ? cf.url.split('/').pop() + ':' + (cf.lineNumber + 1) : '(native)')}`;
    if (!cf.url) { // native: der aufrufende Code mit Datei und Zeile (erste JS-Funktion mit URL darüber)
      let pid = parent.get(id), g = 0;
      while (pid && g++ < 6 && !nodes.get(pid).callFrame.url) pid = parent.get(pid);
      if (pid) key += ' <- ' + label(nodes.get(pid).callFrame);
    }
    self[ph].set(key, (self[ph].get(key) ?? 0) + dt);
  });
  res[tab] = { swipes: swipes.length };
  for (const ph of Object.keys(self)) res[tab][ph] = [...self[ph].entries()].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => [k, Math.round(v * 10) / 10]);
  console.log(tab, swipes.length, 'Wische');
  for (const ph of ['drag', 'glide', 'settle']) console.log(' ', ph, JSON.stringify(res[tab][ph].slice(0, 6)));
}
writeFileSync(out, JSON.stringify(res, null, 1));
await browser.close();
