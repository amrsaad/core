// Runde 90, Teil A: Bildfolge eines Wisches (CDP-Screencast, jedes Compositor-Bild) plus Takt-Protokoll aus der Seite (rAF) für Text, Audio und Video.
// Aufruf: E2E_CHROME=<chrome> node tests/e2e/r90-frames.mjs <ausgabeordner>   (Server: vite preview auf Port 4291, R90_URL überschreibt)
// Schreibt je Szenario <name>-NNN.jpg, <name>.json (Zeitstempel je Bild, Takt-Zeilen, Marken).
import { mkdirSync, writeFileSync } from 'node:fs';
import * as L from './r90-lib.mjs';

const out = process.argv[2] ?? 'pipeline/out/r90-frames';
mkdirSync(out, { recursive: true });
const THROTTLE = Number(process.env.THROTTLE ?? 1);
const SCN = [['text', L.SLOW, 'slow'], ['audio', L.SLOW, 'slow'], ['video', L.SLOW, 'slow'], ['text', L.FAST, 'fast'], ['audio', L.FAST, 'fast'], ['video', L.FAST, 'fast']];
const { browser, pg, cdp, errors } = await L.launch({ throttle: THROTTLE });
for (const [tab, prof, sp] of SCN) {
  await L.gotoTab(pg, tab);
  // erst zwei Wische zum Aufwärmen, dann Messwisch
  for (let i = 0; i < 2; i++) { await L.touchSwipe(cdp, L.FAST); await L.sleep(900); }
  await L.waitIdle(pg);
  const name = `${tab}-${sp}`;
  const frames = [];
  const onFrame = async (f) => { frames.push({ ts: f.metadata.timestamp * 1000, data: f.data }); try { await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }); } catch {} };
  cdp.on('Page.screencastFrame', onFrame);
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 80, maxWidth: L.W, maxHeight: L.H, everyNthFrame: 1 });
  await L.sleep(300);
  const before = await pg.evaluate(() => ({ idx: window.__core.idx(), id: window.__core.moment()?.id }));
  await pg.evaluate(() => window.__pStart());
  const { tDown, tUp } = await L.touchSwipe(cdp, prof);
  await L.sleep(1000);
  const r = await pg.evaluate(() => window.__pStop());
  await cdp.send('Page.stopScreencast');
  cdp.off('Page.screencastFrame', onFrame);
  const after = await pg.evaluate(() => ({ idx: window.__core.idx(), id: window.__core.moment()?.id }));
  frames.forEach((f, i) => writeFileSync(`${out}/${name}-${String(i).padStart(3, '0')}.jpg`, Buffer.from(f.data, 'base64')));
  writeFileSync(`${out}/${name}.json`, JSON.stringify({ name, before, after, tDown, tUp, e0: r.e0, frameTs: frames.map((f) => Math.round((f.ts - r.e0) * 10) / 10), rows: r.rows, lt: r.lt }, null, 1));
  console.log(name, 'frames', frames.length, 'rows', r.rows.length, before.id, '->', after.id, 'up@', tUp - r.e0 | 0, 'longtasks', JSON.stringify(r.lt));
}
console.log('errors', errors);
await browser.close();
