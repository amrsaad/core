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
  // Runde 90: Tempo des Fingers (80 ms vor dem Loslassen) gegen das Tempo der Bühne im ersten und zweiten Bild der Schlussbewegung (Zeilen des rAF-Takts, Lage der Bühne)
  const rows = r.rows.filter((x) => x.stage !== null);
  const up = tUp - r.e0;
  const yAt = (t) => { for (let i = 1; i < rows.length; i++) if (rows[i].t >= t) { const a = rows[i - 1], b = rows[i]; return a.stage + ((b.stage - a.stage) * (t - a.t)) / Math.max(1e-6, b.t - a.t); } return rows.at(-1)?.stage ?? 0; };
  const vF = (yAt(up) - yAt(up - 80)) / 80;
  const post = rows.filter((x) => x.t >= up);
  // Bildabstand fest 1000/60 (Takt der Seite, die Zeitstempel der rAF-Zeilen schwanken um die Hälfte eines Bildes)
  const spd = (i) => (post[i + 1] ? (post[i + 1].stage - post[i].stage) / (1000 / 60) : NaN);
  const movedIdx = post.findIndex((x, i) => i > 0 && Math.abs(x.stage - post[i - 1].stage) > 0.5);
  const v1 = movedIdx > 0 ? spd(movedIdx - 1) : NaN, v2 = movedIdx > 0 ? spd(movedIdx) : NaN;
  const v12 = movedIdx > 0 ? (spd(movedIdx - 1) + spd(movedIdx)) / 2 : NaN;
  const ratio = (a) => (vF ? Math.round((a / vF) * 100) / 100 : NaN);
  console.log(name, `TEMPO finger ${Math.round(vF * 100) / 100} px/ms, erstes Bild ${Math.round(v1 * 100) / 100} (Verhältnis ${ratio(v1)}), zweites ${Math.round(v2 * 100) / 100} (Verhältnis ${ratio(v2)}), Mittel der ersten zwei Bilder Verhältnis ${ratio(v12)}, Endlage ${rows.at(-1)?.stage}`);
  console.log(name, 'frames', frames.length, 'rows', r.rows.length, before.id, '->', after.id, 'up@', tUp - r.e0 | 0, 'longtasks', JSON.stringify(r.lt));
}
console.log('errors', errors);
await browser.close();
