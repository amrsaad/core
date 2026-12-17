// Runde 90, Teil B: Hauptthread-Arbeit je Phase eines Wisches (Ziehen, Schlussbewegung, Einrasten) mit CPU-Drosselung. CDP-Tracing (Timeline-Kategorien) plus Marken aus der Seite:
// r90-down (pointerdown), r90-up (pointerup), r90-idx (Index der Feed-Liste hat gewechselt, gelesen im Bildtakt), r90-commit (React-Commit über den DevTools-Haken).
// Phasen: drag = down bis up, glide = up bis idx, settle = idx bis 500 ms danach. Text hat keine Schlussbewegung (Wechsel im Loslassen), dort ist glide leer.
// Aufruf: E2E_CHROME=<chrome> node tests/e2e/r90-trace.mjs <ausgabe.json>    Umgebung: THROTTLES=4,6  SWIPES=6  TABS=text,audio,video
import { writeFileSync } from 'node:fs';
import * as L from './r90-lib.mjs';

const out = process.argv[2] ?? 'pipeline/out/r90-trace.json';
const THROTTLES = (process.env.THROTTLES ?? '4,6').split(',').map(Number);
const SWIPES = Number(process.env.SWIPES ?? 6);
const TABS = (process.env.TABS ?? 'text,audio,video').split(',');
const SPEEDS = { slow: L.SLOW, fast: L.FAST };

const INIT = `(() => {
  window.__r = { commits: 0 }; window.__mk = []; const mk = (n) => { performance.mark(n); window.__mk.push([n, performance.now()]); };
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { supportsFiber: true, renderers: new Map(), inject(r) { this.renderers.set(1, r); return 1; }, checkDCE() {}, onCommitFiberUnmount() {}, onScheduleFiberRoot() {}, onCommitFiberRoot() { window.__r.commits++; mk('r90-commit'); }, onPostCommitFiberRoot() {} };
  document.addEventListener('pointerdown', () => mk('r90-down'), true);
  document.addEventListener('pointerup', () => mk('r90-up'), true);
  let last = -1; const loop = () => { const i = window.__core?.idx?.(); if (i !== undefined && last !== -1 && i !== last) mk('r90-idx'); if (i !== undefined) last = i; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  // rAF-Abstände für verlorene Bilder (Takt der Seite, nicht des Bildschirms)
  window.__raf = []; let lt = 0; const lp = (t) => { if (lt) window.__raf.push([t, t - lt]); lt = t; requestAnimationFrame(lp); }; requestAnimationFrame(lp);
})();`;

const CATS = ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.frame', 'blink.user_timing', 'cc', 'viz', 'gpu', 'toplevel', 'v8'].join(',');
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const sum = (a) => a.reduce((x, y) => x + y, 0);

async function traceOne(cdp, pg, run) {
  const events = [];
  const h = (p) => events.push(...p.value);
  cdp.on('Tracing.dataCollected', h);
  const done = new Promise((res) => cdp.once('Tracing.tracingComplete', res));
  await cdp.send('Tracing.start', { categories: CATS, transferMode: 'ReportEvents' });
  await run();
  await cdp.send('Tracing.end');
  await done;
  cdp.off('Tracing.dataCollected', h);
  return events;
}

function analyze(events) {
  // Haupt-Thread des Renderers: Thread "CrRendererMain" mit den meisten Ereignissen
  const names = new Map();
  for (const e of events) if (e.ph === 'M' && e.name === 'thread_name') names.set(`${e.pid}:${e.tid}`, e.args.name);
  const cnt = new Map();
  for (const e of events) { const k = `${e.pid}:${e.tid}`; if (names.get(k) === 'CrRendererMain') cnt.set(k, (cnt.get(k) ?? 0) + 1); }
  const main = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const mine = events.filter((e) => `${e.pid}:${e.tid}` === main);
  const marks = (n) => mine.filter((e) => e.name === n && (e.ph === 'R' || e.ph === 'I' || e.ph === 'i' || e.ph === 'n')).map((e) => e.ts).sort((a, b) => a - b);
  const downs = marks('r90-down'), ups = marks('r90-up'), idxs = marks('r90-idx'), commits = marks('r90-commit');
  const swipes = [];
  for (const d of downs) {
    const up = ups.find((u) => u > d);
    if (!up) continue;
    const ix = idxs.find((i) => i > d);
    if (!ix) continue; // Wisch ohne Wechsel zählt nicht
    swipes.push({ d, up, ix, end: ix + 500000 });
  }
  const phases = (s) => [['drag', s.d, s.up], ['glide', s.up, s.ix], ['settle', s.ix, s.end]];
  const rend = mine.filter((e) => e.ph === 'X');
  const res = [];
  for (const s of swipes) {
    const r = {};
    for (const [p, a, b] of phases(s)) {
      const inP = (e) => e.ts >= a && e.ts < b;
      const tasks = rend.filter((e) => e.name === 'RunTask' && inP(e));
      const by = (n) => rend.filter((e) => e.name === n && inP(e));
      const dur = (l) => Math.round(sum(l.map((e) => e.dur)) / 100) / 10;
      r[p] = {
        ms: Math.round((b - a) / 100) / 10,
        longestTaskMs: Math.round(Math.max(0, ...tasks.map((e) => e.dur)) / 100) / 10,
        busyMs: dur(tasks),
        commits: commits.filter((t) => t >= a && t < b).length,
        layouts: by('Layout').length, layoutMs: dur(by('Layout')),
        styles: by('UpdateLayoutTree').length, styleMs: dur(by('UpdateLayoutTree')),
        paints: by('Paint').length, paintMs: dur(by('Paint')),
        prepaintMs: dur(by('PrePaint')),
        layerizeMs: dur(by('Layerize')),
        commitMs: dur(by('Commit')),
        scriptMs: dur(rend.filter((e) => ['FunctionCall', 'EvaluateScript', 'v8.run', 'EventDispatch', 'TimerFire', 'FireAnimationFrame', 'RunMicrotasks', 'v8.callFunction'].includes(e.name) && inP(e) && e.name !== 'EventDispatch')),
        gc: dur(rend.filter((e) => /GC/.test(e.name) && inP(e))),
      };
      // Raster auf den Raster-Threads (Chrome_ChildIOThread / CompositorTileWorker)
      const rast = events.filter((e) => e.ph === 'X' && /RasterTask|ImageDecodeTask|GPUTask/.test(e.name) && e.ts >= a && e.ts < b);
      r[p].rasterMs = Math.round(sum(rast.filter((e) => e.name === 'RasterTask').map((e) => e.dur)) / 100) / 10;
      r[p].rasterTasks = rast.filter((e) => e.name === 'RasterTask').length;
      r[p].decodeMs = Math.round(sum(rast.filter((e) => e.name === 'ImageDecodeTask').map((e) => e.dur)) / 100) / 10;
    }
    res.push(r);
  }
  return { n: res.length, swipes: res };
}

function frames(raf, events) {
  return raf;
}

const results = [];
for (const th of THROTTLES) {
  const { browser, pg, cdp, errors } = await L.launch({ throttle: th, init: INIT });
  for (const tab of TABS) {
    await L.gotoTab(pg, tab);
    for (const [sp, prof] of Object.entries(SPEEDS)) {
      for (let i = 0; i < 3; i++) { await L.touchSwipe(cdp, L.FAST); await L.sleep(1200); }
      await L.waitIdle(pg);
      const raf = [];
      const mks = [];
      const events = await traceOne(cdp, pg, async () => {
        for (let i = 0; i < SWIPES; i++) {
          await pg.evaluate(() => { window.__raf.length = 0; window.__mk.length = 0; });
          await L.touchSwipe(cdp, prof);
          await L.sleep(1400);
          raf.push(await pg.evaluate(() => window.__raf.slice()));
          mks.push(await pg.evaluate(() => window.__mk.slice()));
        }
      });
      const a = analyze(events);
      // verlorene Bilder aus den rAF-Abständen der Seite (60 Hz Takt), je Phase nach den Seitenmarken
      const FR = 1000 / 60;
      const lostIn = (r, a, b) => r.reduce((x, [t, d]) => (t >= a && t < b && d < 1000 ? x + Math.max(0, Math.round(d / FR) - 1) : x), 0);
      const longIn = (r, a, b) => Math.round(Math.max(0, ...r.filter(([t, d]) => t >= a && t < b && d < 1000).map(([, d]) => d)));
      const per = raf.map((r, i) => {
        const m = mks[i];
        const d = m.find((x) => x[0] === 'r90-down')?.[1], u = m.find((x) => x[0] === 'r90-up')?.[1], ix = m.find((x) => x[0] === 'r90-idx')?.[1];
        if (d === undefined || u === undefined || ix === undefined) return null;
        return { dragLost: lostIn(r, d, u), glideLost: lostIn(r, u, ix), settleLost: lostIn(r, ix, ix + 500), dragLong: longIn(r, d, u), glideLong: longIn(r, u, ix), settleLong: longIn(r, ix, ix + 500) };
      }).filter(Boolean);
      const lost = per.map((x) => x.dragLost + x.glideLost + x.settleLost);
      const longest = per.map((x) => Math.max(x.dragLong, x.glideLong, x.settleLong));
      results.push({ throttle: th, tab, speed: sp, nSwipes: a.n, framesPerSwipe: per, swipes: a.swipes });
      const med = (p, f) => median(a.swipes.map((s) => s[p][f]));
      console.log(`x${th} ${tab} ${sp}: ${a.n} Wische | längste Aufgabe ms drag/glide/settle ${med('drag', 'longestTaskMs')}/${med('glide', 'longestTaskMs')}/${med('settle', 'longestTaskMs')} | commits ${med('drag', 'commits')}/${med('glide', 'commits')}/${med('settle', 'commits')} | layouts ${med('drag', 'layouts')}/${med('glide', 'layouts')}/${med('settle', 'layouts')} | styles ${med('drag', 'styles')}/${med('glide', 'styles')}/${med('settle', 'styles')} | verlorene Bilder drag/glide/settle ${median(per.map((x) => x.dragLost))}/${median(per.map((x) => x.glideLost))}/${median(per.map((x) => x.settleLost))} | längstes Bild ${median(per.map((x) => x.dragLong))}/${median(per.map((x) => x.glideLong))}/${median(per.map((x) => x.settleLong))} ms`);
    }
  }
  if (errors.length) console.log('errors', errors);
  await browser.close();
}
writeFileSync(out, JSON.stringify(results, null, 1));
