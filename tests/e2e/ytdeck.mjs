// E2E Runde 84, Teil 2: YouTube-Deck (?yt=deck) mit dem Nachbau fakeyt.js, nur nachgebaute Quellen.
// 1: genau ein YouTube-Element im Dokument, dasselbe Element nach Video, Audio, Text, Video (Merkmal vom Test gesetzt).
// 2: kalt im Audio-Reiter, Wisch nach Video, Tippfläche, Tipp: spielt mit Ton, Zeilen "ytd: unlock tap", "ytd: unlock ok", "ytd: first playing".
// 3: danach Wisch nach Audio und zurück: spielt ohne Tippfläche und ohne Tipp, Zeile "ytd: tab back ... unlocked=1".
// 4: senkrechte Wische YouTube zu YouTube, YouTube zu Stream und zurück: jeder Moment spielt, keiner wird übersprungen, das Deck liegt deckungsgleich (1 px) auf der Videofläche,
//    ist bei Stream-Momenten und in anderen Reitern nicht sichtbar und fängt keine Tipps ab.
// 5: das Standbild bleibt sichtbar, bis der Player spielt: in keinem Bild (rAF) fehlt beides, solange ein YouTube-Moment aktuell ist und keine Tippfläche steht (Regel mit Reserve, siehe GAPS_OK: höchstens 2 Lücken in Folge und höchstens 1 Prozent der Bilder).
// 6: ohne Parameter (Modus slots): kein Deck-Element, keine Zeile "ytd:", YouTube spielt in den Slots wie bisher.
// Aufruf: node tests/e2e/ytdeck.mjs <url> <ausgabeordner>   (vorher npm run build, dann vite preview)
import { mkdirSync, writeFileSync } from 'node:fs';
import { arrange, audM, cur, diag, hlsM, launch, makePool, openPage, sleep, swipeUp, tapTab, touchSwipe, txtM, waitFor, ytM } from './ytlib.mjs';

const [url = 'http://127.0.0.1:4173/core/', out = 'pipeline/out/e2e-ytdeck'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const results = { at: new Date().toISOString(), checks: {}, notes: {} };
const c = results.checks;
const extra = [...Array.from({ length: 4 }, (_, i) => audM(i)), ...Array.from({ length: 3 }, (_, i) => txtM(i))];
const ytPool = [...Array.from({ length: 6 }, (_, i) => ytM(i)), ...extra];
const mixPool = [...Array.from({ length: 4 }, (_, i) => ytM(i)), ...Array.from({ length: 4 }, (_, i) => hlsM(i)), ...extra];
const DECK = '[data-testid=yt-deck]';
// Lücken (weder Standbild noch Deck sichtbar): Regel mit Reserve für langsame Läufer: höchstens 2 Messpunkte in Folge und insgesamt höchstens 1 Prozent der Bilder
const GAPS_OK = (x) => x.r <= 2 && x.g <= x.f * 0.01;

/** Deck-Zustand und Fläche des aktuellen Slots (Rechtecke im Fenster) */
const geo = (pg) => pg.evaluate((sel) => {
  const d = document.querySelector(sel);
  if (!d) return null;
  const r = d.getBoundingClientRect();
  const cs = getComputedStyle(d);
  const host = document.querySelector('.vslot[aria-hidden="false"] .vframe > div');
  const hr = host ? host.getBoundingClientRect() : null;
  const px = hr ? document.elementFromPoint(hr.left + hr.width / 2, hr.top + hr.height / 2) : null;
  return { vis: cs.visibility, pe: cs.pointerEvents, box: { x: r.left, y: r.top, w: r.width, h: r.height }, host: hr ? { x: hr.left, y: hr.top, w: hr.width, h: hr.height } : null, hit: px ? !!px.closest(sel) : null, radius: parseFloat(cs.borderTopLeftRadius) || 0, hostRadius: host ? parseFloat(getComputedStyle(host).borderTopLeftRadius) || 0 : null };
}, DECK);
const close = (a, b, tol = 1) => !!a && !!b && ['x', 'y', 'w', 'h'].every((k) => Math.abs(a[k] - b[k]) <= tol);
/** Bild für Bild: fehlen Standbild und Deck zugleich, während ein YouTube-Moment aktuell ist? (kein Messpunkt, sondern jeder Frame) */
const SAMPLER = () => {
  window.__gaps = 0; window.__run = 0; window.__maxRun = 0; window.__frames = 0; window.__tapSeen = false; window.__gapInfo = [];
  const loop = () => {
    window.__frames++;
    const m = window.__core?.moment?.();
    if (document.querySelector('[data-testid=tap-to-play]') && m && !m.audio) window.__tapSeen = true;
    if (m && /^vd/.test(m.videoId) && !document.querySelector('[data-testid=tap-to-play]') && document.querySelector('.vslot[aria-hidden="false"]')) {
      const slot = document.querySelector('.vslot[aria-hidden="false"]');
      const poster = slot && slot.querySelector('.vposter');
      const posterVis = !!poster && getComputedStyle(poster).visibility !== 'hidden';
      const d = document.querySelector('[data-testid=yt-deck]');
      const deckVis = !!d && getComputedStyle(d).visibility === 'visible';
      // spielend ohne Deck (Slot-IFrame, Modus slots) zählt als sichtbar über das Attribut data-live am Slot
      const slotLive = !!slot && slot.hasAttribute('data-live') && !d;
      if (!posterVis && !deckVis && !slotLive) { window.__gaps++; window.__run++; if (window.__run > window.__maxRun) window.__maxRun = window.__run; if (window.__gapInfo.length < 8) window.__gapInfo.push({ id: m.id, st: window.__core.state(), live: !!slot && slot.hasAttribute('data-live'), poster: !!poster, posterVis, deckVis, ytmove: !!slot && slot.hasAttribute('data-ytmove'), hold: !!slot && slot.hasAttribute('data-hold'), ids: [...document.querySelectorAll('.vslot')].map((x) => x.getAttribute('aria-hidden') + (x.hasAttribute('data-live') ? 'L' : '')).join(','), f: window.__frames, dk: window.__ytdeck ? window.__ytdeck() : null }); }
      else window.__run = 0;
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
};
let browser;
try {
  browser = await launch();
  const yt = await makePool(ytPool);
  const mix = await makePool(mixPool);

  // ---------- 1, 2, 3, 5: kalt im Audio-Reiter, Wisch, Tipp, Reiterwechsel ----------
  {
    const { cx, pg, errors } = await openPage(browser, { ...yt, url, query: '&yt=deck' });
    await tapTab(pg, 'audio');
    await sleep(1200);
    await pg.reload();
    await waitFor(pg, () => !!window.__core?.moment() && window.__core.moment().audio === true, undefined, 12000);
    await sleep(800);
    await pg.evaluate(SAMPLER);
    const el0 = await pg.evaluate((sel) => { const d = document.querySelector(sel); const f = d && d.firstElementChild; if (!f) return null; f.__mark = 'deck-1'; return { n: document.querySelectorAll(sel).length, players: [...document.querySelectorAll('div')].filter((x) => x.__player).length }; }, DECK);
    c['1 im Audio-Reiter (kalt) steht schon genau ein Deck mit einem YouTube-Element'] = !!el0 && el0.n === 1 && el0.players === 1;
    const d0 = await diag(pg);
    c['1 Zeilen "ytd: mode deck" und "ytd: iframe ready after"'] = d0.some((l) => l === 'ytd: mode deck') && d0.some((l) => /^ytd: iframe ready after \d+ ms$/.test(l));
    const n0 = d0.length;
    await touchSwipe(cx, pg, 100, 320, 420);
    c['2 Wisch: Video-Reiter steht mit einem YouTube-Moment'] = await waitFor(pg, () => { const m = window.__core.moment(); return !!m && m.audio !== true && /^vd/.test(m.videoId); }, undefined, 8000);
    c['2 Tippfläche steht (Deck noch nicht freigegeben)'] = await waitFor(pg, () => !!document.querySelector('[data-testid=tap-to-play]'), undefined, 4000);
    const m0 = await cur(pg);
    c['2 vor dem Tipp spielt nichts'] = (await pg.evaluate(() => window.__core.state())) !== 1;
    await pg.mouse.click(196, 300);
    c['2 Tipp: der YouTube-Moment spielt'] = await waitFor(pg, () => window.__core.state() === 1, undefined, 8000);
    c['2 Tipp: Tippfläche weg'] = await waitFor(pg, () => !document.querySelector('[data-testid=tap-to-play]'), undefined, 3000);
    c['2 Tipp: mit Ton (nicht stumm)'] = await pg.evaluate(() => { const s = window.__core.slotInfo().find((x) => x.mid === window.__core.moment().id); return !!s && s.muted === false; });
    const d2 = (await diag(pg)).slice(n0);
    c['2 Zeile "ytd: unlock tap <id> gestureAge=<ms>"'] = d2.some((l) => /^ytd: unlock tap vd\d+ gestureAge=\d+$/.test(l));
    c['2 Zeile "ytd: unlock ok after <ms> ms"'] = d2.some((l) => /^ytd: unlock ok after \d+ ms$/.test(l));
    c['2 Zeile "ytd: first playing <id> after <ms> ms muted=0"'] = d2.some((l) => /^ytd: first playing vd\d+ after \d+ ms muted=0$/.test(l));
    c['2 Zeile "ytd: load <id> via=... unlocked=... cued=..."'] = d2.some((l) => /^ytd: load vd\d+ via=\w+ gestureAge=(\d+|n\/a) unlocked=[01] cued=[01]$/.test(l));
    results.notes.tap = d2.filter((l) => /^ytd:|waiting for tap|yt: play in gesture|self-pause/.test(l));
    // 3: Wisch nach Audio und zurück
    await sleep(600);
    const n1 = (await diag(pg)).length;
    await touchSwipe(cx, pg, 320, 100, 420);
    c['3 Wisch nach Audio: Audio-Reiter steht'] = await waitFor(pg, () => window.__core.moment()?.audio === true, undefined, 6000);
    const gAud = await geo(pg);
    c['4 Audio-Reiter: Deck nicht sichtbar, ohne Zeiger'] = !!gAud && gAud.vis === 'hidden' && gAud.pe === 'none';
    await pg.evaluate(() => { window.__tapSeen = false; });
    await sleep(1000);
    await touchSwipe(cx, pg, 100, 320, 420);
    c['3 Wisch zurück nach Video: YouTube-Moment spielt'] = await waitFor(pg, () => { const m = window.__core.moment(); return !!m && /^vd/.test(m.videoId) && window.__core.state() === 1; }, undefined, 10000);
    c['3 ohne Tippfläche und ohne Tipp'] = !(await pg.evaluate(() => window.__tapSeen)) && !(await pg.evaluate(() => !!document.querySelector('[data-testid=tap-to-play]')));
    const d3 = (await diag(pg)).slice(n1);
    c['3 Zeile "ytd: tab back <id> unlocked=1"'] = d3.some((l) => /^ytd: tab back vd\d+ unlocked=1$/.test(l));
    c['3 Zeile "ytd: summary" beim Verlassen des Video-Reiters'] = d3.some((l) => /^ytd: summary n=\d+ auto_ok=\d+ swipe_ok=\d+ tab_ok=\d+ taps_needed=\d+ slow=\d+ skipped=\d+/.test(l));
    results.notes.back = d3.filter((l) => /^ytd:|waiting for tap|self-pause/.test(l));
    // 1: Identität über Video, Audio, Text, Video
    await tapTab(pg, 'audio');
    await sleep(500);
    await tapTab(pg, 'text');
    await waitFor(pg, () => !!document.querySelector('[data-testid=text-view]'), undefined, 6000);
    const gTxt = await geo(pg);
    c['4 Text-Reiter: Deck nicht sichtbar, ohne Zeiger'] = !!gTxt && gTxt.vis === 'hidden' && gTxt.pe === 'none';
    await tapTab(pg, 'video');
    await waitFor(pg, () => window.__core.moment()?.audio !== true && window.__core.moment()?.form !== 'text', undefined, 6000);
    const el1 = await pg.evaluate((sel) => { const d = document.querySelector(sel); const f = d && d.firstElementChild; return { n: document.querySelectorAll(sel).length, mark: f ? f.__mark ?? null : null, players: [...document.querySelectorAll('div')].filter((x) => x.__player).length }; }, DECK);
    c['1 nach Video, Audio, Text, Video: dasselbe Element (Merkmal), genau ein Deck, genau ein Player'] = el1.n === 1 && el1.mark === 'deck-1' && el1.players === 1;
    c['5 Standbild bleibt bis der Player spielt: Standbild oder Deck in jedem Bild (höchstens 2 Lücken in Folge, höchstens 1 Prozent)'] = GAPS_OK(await pg.evaluate(() => ({ g: window.__gaps, r: window.__maxRun, f: window.__frames })));
    results.notes.frames = await pg.evaluate(() => ({ frames: window.__frames, gaps: window.__gaps, info: window.__gapInfo }));
    c['1 bis 3, 5: keine Seitenfehler'] = errors.length === 0;
    await cx.close();
  }

  // ---------- 4: senkrechte Wische, Deckung und Sichtbarkeit ----------
  {
    const { cx, pg, errors } = await openPage(browser, { ...mix, url, query: '&yt=deck', iosYt: false, iosRule: false });
    await pg.evaluate(SAMPLER);
    await tapTab(pg, 'audio');
    await sleep(500);
    await tapTab(pg, 'video');
    await waitFor(pg, () => window.__core.state() === 1, undefined, 10000);
    const Y = (i) => ytM(i).id, H = (i) => hlsM(i).id;
    const goal = async (id, via) => {
      if (via === 'next') {
        const q = await arrange(pg, [id]);
        if (q[0] !== id) return false;
        await swipeUp(pg);
      } else {
        // zurück: Wisch nach unten
        await pg.mouse.move(200, 300); await pg.mouse.down();
        for (let i = 1; i <= 8; i++) { await pg.mouse.move(200, 300 + i * 55); await pg.waitForTimeout(16); }
        await pg.mouse.up();
      }
      return waitFor(pg, (i) => window.__core.moment()?.id === i, id, 6000);
    };
    const settledPlaying = async (id) => (await waitFor(pg, (i) => window.__core.moment()?.id === i && window.__core.state() === 1, id, 12000));
    const stepOk = async (name, id, isYt) => {
      const ok = await settledPlaying(id);
      await sleep(600);
      const g = await geo(pg);
      if (isYt) {
        c[`4 ${name}: spielt, Deck sichtbar und deckungsgleich mit der Videofläche (1 px)`] = ok && !!g && g.vis === 'visible' && close(g.box, g.host, 1);
        c[`4 ${name}: Eckenradius des Decks gleich dem der Videofläche (A5)`] = !!g && g.hostRadius !== null && Math.abs(g.radius - g.hostRadius) <= 0.5;
        results.notes.radius = { deck: g?.radius, host: g?.hostRadius };
        c[`4 ${name}: das Deck fängt keine Tipps (Zeiger none, Treffer geht durch)`] = !!g && g.pe === 'none' && g.hit === false;
      } else {
        c[`4 ${name}: Stream spielt, Deck nicht sichtbar`] = ok && !!g && g.vis === 'hidden';
      }
    };
    await pg.evaluate(([a, b, c1, d1]) => { window.__core.arrange([a, b, c1, d1]); window.__core.next(); }, [Y(0), Y(1), H(0), Y(2)]);
    await stepOk('Start Y0', Y(0), true);
    const nAll = (await diag(pg)).length;
    c['4 Y0 zu Y1 (Wisch)'] = await goal(Y(1), 'next');
    await stepOk('Y1', Y(1), true);
    c['4 Y1 zu H0 (Wisch)'] = await goal(H(0), 'next');
    await stepOk('H0', H(0), false);
    c['4 H0 zu Y2 (Wisch)'] = await goal(Y(2), 'next');
    await stepOk('Y2', Y(2), true);
    c['4 Y2 zurück zu H0 (Wisch nach unten)'] = await goal(H(0), 'prev');
    await stepOk('H0 zurück', H(0), false);
    c['4 H0 zurück zu Y1 (Wisch nach unten)'] = await goal(Y(1), 'prev');
    await stepOk('Y1 zurück', Y(1), true);
    const d = (await diag(pg)).slice(nAll);
    c['4 kein Moment wurde übersprungen ("skipped (not seen)", "video: switch")'] = !d.some((l) => /^skipped \(not seen\)|^video: switch |^skip:/.test(l));
    c['4 Zeile "ytd: hls after yt <id> ok"'] = d.some((l) => /^ytd: hls after yt hv-\d+:\d+ ok$/.test(l));
    c['5 (Mischpool) Standbild bleibt bis der Player spielt: höchstens 2 Lücken in Folge und 1 Prozent'] = GAPS_OK(await pg.evaluate(() => ({ g: window.__gaps, r: window.__maxRun, f: window.__frames })));
    results.notes.mix = { lines: d.filter((l) => /^ytd:/.test(l)), gaps: await pg.evaluate(() => ({ gaps: window.__gaps, frames: window.__frames, info: window.__gapInfo })) };
    c['4 keine Seitenfehler'] = errors.length === 0;
    await cx.close();
  }

  // ---------- 6: Modus slots (ohne Parameter) ----------
  {
    const { cx, pg, errors } = await openPage(browser, { ...mix, url, query: '', iosYt: false, iosRule: false });
    await tapTab(pg, 'audio');
    await sleep(500);
    await tapTab(pg, 'video');
    await pg.evaluate(([a, b]) => { window.__core.arrange([a, b]); window.__core.next(); }, [ytM(0).id, hlsM(0).id]);
    await waitFor(pg, (i) => window.__core.moment()?.id === i && window.__core.state() === 1, ytM(0).id, 10000);
    await sleep(800);
    const info = await pg.evaluate((sel) => ({ deck: document.querySelectorAll(sel).length, players: [...document.querySelectorAll('div')].filter((x) => x.__player).length, inSlots: [...document.querySelectorAll('.vframe div')].filter((x) => x.__player).length, ls: localStorage.getItem('core.yt') }), DECK);
    const dd = await diag(pg);
    c['6 Modus slots: kein Deck-Element im Dokument'] = info.deck === 0;
    c['6 Modus slots: die YouTube-Elemente stehen in den Slots (mehr als eines, alle in .vframe)'] = info.players >= 1 && info.players === info.inSlots;
    c['6 Modus slots: keine Zeile "ytd:", kein gemerkter Schalter'] = !dd.some((l) => l.startsWith('ytd:')) && info.ls === null;
    c['6 Modus slots: der YouTube-Moment spielt'] = (await pg.evaluate(() => window.__core.state())) === 1;
    results.notes.slots = info;
    c['6 keine Seitenfehler'] = errors.length === 0;
    await cx.close();
  }
} catch (e) {
  results.error = String(e && e.stack ? e.stack : e);
} finally {
  await browser?.close();
}
writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 1));
const fails = Object.entries(results.checks).filter(([, v]) => v !== true).map(([n]) => n);
console.log(JSON.stringify({ ok: !results.error && !fails.length, checks: Object.keys(results.checks).length, fails, error: results.error, notes: results.notes }, null, 1));
process.exit(results.error || fails.length ? 1 : 0);
