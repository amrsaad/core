// E2E Runde 84, Teil 1: ein vom Nutzer angesteuerter Video-Moment, der noch kein erstes Bild hat, wird nicht automatisch übersprungen (nur nachgebaute Quellen, kein echtes Netz).
// A: Wisch zu einem YouTube-Moment, dessen Player 8 s lang kein Bild liefert: bleibt, Zeile "video: no skip while loading", kein Wechsel, spielt danach.
// B: derselbe Moment, aber automatisch erreicht (der vorige läuft zu Ende): der Wechsel auf einen bereiten Stream-Nachbarn geschieht weiter (nach 3 s im guten Netz), keine Zeile "no skip".
// C: Reiterwechsel (Tipp auf Video) mit hängendem YouTube-Moment: bleibt, spielt danach.
// D: 30 s ohne Bild nach einem Wisch: nach 12 s Tippfläche und Zeile "video: waiting for tap ... (slow start)", kein Wechsel, kein Skip.
// E: iPhone-Profil, gutes Netz: automatisches Weiterschalten auf einen YouTube-Moment ohne Geste, die frühe Tippfläche kommt innerhalb von 6 s (Prüferauflage A1). Hinweis: ohne bereiten Stream-Nachbarn (hier der Fall) wirkt die Wartebedingung nicht, die Bedingung selbst sichert ein Quelltext-Test in tests/round84-switch.test.ts.
// F: der allererste Moment nach App-Start gilt als vom Nutzer angesteuert (Herkunft tab), kein Wechsel nach 3 s.
// Zeitgrenzen mit mehr als doppelter Reserve, Regeln statt Zeilengenauigkeit.
// Aufruf: node tests/e2e/loadhold.mjs <url> <ausgabeordner>   (vorher npm run build, dann vite preview)
import { mkdirSync, writeFileSync } from 'node:fs';
import { arrange, cur, diag, hlsM, launch, makePool, openPage, sleep, swipeUp, tapTab, waitFor, ytM } from './ytlib.mjs';

const [url = 'http://127.0.0.1:4173/core/', out = 'pipeline/out/e2e-loadhold'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const results = { at: new Date().toISOString(), checks: {}, notes: {} };
const c = results.checks;
const mixed = [...Array.from({ length: 6 }, (_, i) => ytM(i, i === 0 ? 4 : 60)), ...Array.from({ length: 6 }, (_, i) => hlsM(i))];
const ytOnly = Array.from({ length: 8 }, (_, i) => ytM(i + 20));
let browser;
const lineHas = (d, re, id) => d.filter((l) => re.test(l) && (!id || l.includes(id)));
try {
  browser = await launch();
  const mixedPool = await makePool(mixed);
  const ytPool = await makePool(ytOnly);
  const A = ytM(1).id, B = ytM(2).id, H1 = hlsM(1).id, H2 = hlsM(2).id, S = ytM(0, 4).id;

  // ---------- A: Wisch ----------
  {
    const { cx, pg, errors } = await openPage(browser, { ...mixedPool, url, iosYt: false, iosRule: false });
    await tapTab(pg, 'audio');
    await sleep(500);
    await tapTab(pg, 'video');
    await waitFor(pg, () => window.__core.state() === 1, undefined, 10000);
    // A als aktuellen Moment, B als nächsten, dahinter bereite Stream-Momente
    await pg.evaluate(([a, b, h1, h2]) => { window.__core.arrange([a, b, h1, h2]); window.__core.next(); }, [A, B, H1, H2]);
    await waitFor(pg, (id) => window.__core.moment()?.id === id && window.__core.state() === 1, A, 8000);
    await pg.evaluate((b) => { window.__ytDelay = { [b.split(':')[0]]: 10000 }; }, B);
    await sleep(1500);
    c['A Vorbedingung: B ist der nächste Moment'] = (await pg.evaluate(() => window.__core.queue()[window.__core.idx() + 1])) === B;
    const n0 = (await diag(pg)).length;
    const t0 = Date.now();
    await swipeUp(pg);
    c['A Wisch: B ist aktuell'] = await waitFor(pg, (id) => window.__core.moment()?.id === id, B, 10000);
    await sleep(5000);
    const dMid = (await diag(pg)).slice(n0);
    c['A nach 5 s: B noch aktuell (kein Wechsel)'] = (await cur(pg)) === B;
    c['A nach 5 s: Zeile "no skip while loading B via=swipe" genau einmal'] = lineHas(dMid, /^video: no skip while loading .* via=swipe waited=\d+( rs=\d ns=\d host=\S+)?$/, B).length === 1;
    c['A nach 5 s: kein "video: switch", kein "skipped (not seen)" für B'] = !dMid.some((l) => /^video: switch /.test(l) || (/^skipped \(not seen\)/.test(l) && l.includes(B)));
    c['A: B spielt danach (Zustand 1) und ist noch aktuell'] = (await waitFor(pg, () => window.__core.state() === 1, undefined, 12000)) && (await cur(pg)) === B;
    const dEnd = (await diag(pg)).slice(n0);
    results.notes.A = { ms: Date.now() - t0, lines: dEnd.filter((l) => /no skip|switch|skip|waiting for tap|net poor/.test(l)) };
    c['A: kein Wechsel und kein Skip im ganzen Ablauf'] = !dEnd.some((l) => /^video: switch /.test(l) || (/^skipped \(not seen\)/.test(l) && l.includes(B)));
    c['A: keine Seitenfehler'] = errors.length === 0;
    await cx.close();
  }

  // ---------- B: automatisch erreicht ----------
  {
    const { cx, pg, errors } = await openPage(browser, { ...mixedPool, url, iosYt: false, iosRule: false });
    await tapTab(pg, 'audio');
    await sleep(500);
    await tapTab(pg, 'video');
    await waitFor(pg, () => window.__core.state() === 1, undefined, 10000);
    await pg.evaluate((b) => { window.__ytDelay = { [b.split(':')[0]]: 12000 }; }, B);
    // S (4 s lang) spielt zu Ende, danach folgt B von selbst
    await pg.evaluate(([s, b, h1, h2]) => { window.__core.arrange([s, b, h1, h2]); window.__core.next(); }, [S, B, H1, H2]);
    c['B Vorbedingung: S ist aktuell'] = await waitFor(pg, (id) => window.__core.moment()?.id === id, S, 10000);
    const n0 = (await diag(pg)).length;
    c['B: B kommt von selbst an die Reihe'] = await waitFor(pg, (id) => window.__core.moment()?.id === id, B, 15000);
    const tB = Date.now();
    c['B: nach dem Ladehänger wechselt die App auf einen bereiten Stream-Moment'] = await waitFor(pg, (id) => window.__core.moment()?.id !== id, B, 14000);
    // der Wechsel muss ankommen: für den angesteuerten Moment steht danach die Zeile "video: switch ok <id> ..." im Protokoll (Muster wie in videoswitch.mjs)
    const to = /^video: switch \S+ -> (\S+) after /.exec((await diag(pg)).slice(n0).find((l) => l.startsWith(`video: switch ${B} -> `)) ?? '')?.[1];
    const arrived = to ? await waitFor(pg, (t) => window.__core.diag().some((l) => l.startsWith(`video: switch ok ${t} `)), to, 10000) : false;
    const d = (await diag(pg)).slice(n0);
    const sw = d.find((l) => l.startsWith(`video: switch ${B} -> `));
    const ms = Number(/after (\d+) ms/.exec(sw ?? '')?.[1] ?? 0);
    results.notes.B = { ms, waitedLocal: Date.now() - tB, lines: d.filter((l) => /no skip|switch|skip|net poor/.test(l)) };
    c['B: Zeile "video: switch B -> ..." mit mindestens 2,5 s ohne Bild'] = !!sw && ms >= 2500;
    c['B: nach dem Wechsel steht "video: switch ok <Ziel> first frame" für den angesteuerten Moment'] = arrived && d.some((l) => !!to && l.startsWith(`video: switch ok ${to} first frame `));
    c['B: keine Zeile "no skip while loading" für B'] = !d.some((l) => l.startsWith('video: no skip while loading') && l.includes(B));
    c['B: keine Seitenfehler'] = errors.length === 0;
    await cx.close();
  }

  // ---------- C: Reiterwechsel ----------
  {
    const { cx, pg, errors } = await openPage(browser, { ...ytPool, url, iosYt: false, iosRule: false, init: () => { window.__ytStartDelay = 10000; } });
    await tapTab(pg, 'audio');
    await sleep(800);
    const n0 = (await diag(pg)).length;
    await tapTab(pg, 'video');
    const first = await waitFor(pg, () => !!window.__core.moment() && window.__core.moment().audio !== true, undefined, 10000) && (await cur(pg));
    await sleep(5000);
    const d = (await diag(pg)).slice(n0);
    c['C nach 5 s: derselbe Moment noch aktuell'] = (await cur(pg)) === first;
    c['C: Zeile "no skip while loading ... via=tab"'] = d.some((l) => /^video: no skip while loading .* via=tab waited=\d+( rs=\d ns=\d host=\S+)?$/.test(l));
    c['C: kein Skip'] = !d.some((l) => /^video: switch |^skipped \(not seen\)/.test(l));
    c['C: spielt danach'] = (await waitFor(pg, () => window.__core.state() === 1, undefined, 12000)) && (await cur(pg)) === first;
    c['C: keine Seitenfehler'] = errors.length === 0;
    await cx.close();
  }

  // ---------- D: 30 s ohne Bild nach Wisch ----------
  {
    const { cx, pg, errors } = await openPage(browser, { ...mixedPool, url, iosYt: false, iosRule: false });
    await tapTab(pg, 'audio');
    await sleep(500);
    await tapTab(pg, 'video');
    await waitFor(pg, () => window.__core.state() === 1, undefined, 10000);
    await pg.evaluate(([a, b, h1, h2]) => { window.__core.arrange([a, b, h1, h2]); window.__core.next(); }, [A, B, H1, H2]);
    await waitFor(pg, (id) => window.__core.moment()?.id === id && window.__core.state() === 1, A, 8000);
    await pg.evaluate((b) => { window.__ytDelay = { [b.split(':')[0]]: 40000 }; }, B);
    await sleep(1500);
    const n0 = (await diag(pg)).length;
    const t0 = Date.now();
    await swipeUp(pg);
    c['D Wisch: B ist aktuell'] = await waitFor(pg, (id) => window.__core.moment()?.id === id, B, 10000);
    c['D: Tippfläche erscheint nach spätestens 25 s'] = await waitFor(pg, () => !!document.querySelector('[data-testid=tap-to-play]'), undefined, 25000);
    const tapAt = Date.now() - t0;
    const d = (await diag(pg)).slice(n0);
    results.notes.D = { tapAtMs: tapAt, lines: d.filter((l) => /no skip|switch|skip|waiting for tap|tap to play|no start/.test(l)) };
    c['D: Tippfläche nicht vor 5 s (sie ersetzt keinen frühen Wechsel)'] = tapAt >= 5000;
    c['D: derselbe Moment, kein Wechsel, kein Skip'] = (await cur(pg)) === B && !d.some((l) => /^video: switch |^skipped \(not seen\)|^skip:/.test(l));
    c['D: Zeile "waiting for tap (slow start)" oder die Tippfläche des Startwächters'] = d.some((l) => new RegExp(`^video: waiting for tap ${B.replace(/[:]/g, '\\:')} \\(slow start\\)$`).test(l)) || d.some((l) => /^yt: (no start|tap to play)/.test(l));
    c['D: keine Seitenfehler'] = errors.length === 0;
    await cx.close();
  }

  // ---------- E: gutes Netz, iPhone-Profil, automatisches Weiterschalten auf einen YouTube-Moment ohne Geste ----------
  // A1 (Prüfer): die frühe Tippfläche aus Runde 72 darf nicht auf den Wechsel im schwachen Netz warten. Im guten Netz kommt sie wie vor Runde 84, Grenze grosszügig 6 s ab Ankunft.
  {
    const { cx, pg, errors } = await openPage(browser, { ...mixedPool, url, iosYt: true, iosRule: true });
    await tapTab(pg, 'audio');
    await sleep(500);
    await tapTab(pg, 'video');
    await waitFor(pg, () => !!window.__core.moment(), undefined, 10000);
    await pg.evaluate((a) => { window.__core.arrange(a); window.__core.next(); }, [S, B, H1, H2]);
    c['E Vorbedingung: S ist aktuell'] = await waitFor(pg, (id) => window.__core.moment()?.id === id, S, 10000);
    // S startet ohne Geste und hält sich selbst an (iOS-Regel): Tippfläche abwarten und tippen, danach läuft S 4 s und B folgt von selbst
    await waitFor(pg, () => !!document.querySelector('[data-testid=tap-to-play]'), undefined, 8000);
    await pg.touchscreen.tap(196, 400);
    await waitFor(pg, () => window.__core.state() === 1, undefined, 5000);
    const n0 = (await diag(pg)).length;
    c['E: B kommt von selbst an die Reihe'] = await waitFor(pg, (id) => window.__core.moment()?.id === id, B, 15000);
    const tB = Date.now();
    c['E: die Tippfläche steht innerhalb von 6 s nach der Ankunft von B'] = await waitFor(pg, () => !!document.querySelector('[data-testid=tap-to-play]'), undefined, 6000);
    const ms = Date.now() - tB;
    const d = (await diag(pg)).slice(n0);
    results.notes.E = { tapMs: ms, lines: d.filter((l) => /needs tap|waiting for tap|tap to play|no start|switch|no skip/.test(l)) };
    c['E: kein Wechsel im guten Netz vor der Tippfläche'] = !d.some((l) => /^video: switch /.test(l));
    c['E: keine Seitenfehler'] = errors.length === 0;
    await cx.close();
  }

  // ---------- F: der allererste Moment nach App-Start ist ein Nutzer-Moment (H2) ----------
  {
    const { cx, pg, errors } = await openPage(browser, { ...ytPool, url, iosYt: false, iosRule: false, init: () => { window.__ytStartDelay = 10000; } });
    const first = await waitFor(pg, () => !!window.__core.moment() && window.__core.moment().audio !== true, undefined, 10000) && (await cur(pg));
    await sleep(5000);
    const d = await diag(pg);
    c['F: der erste Moment nach dem Start bleibt (kein Wechsel nach 3 s)'] = (await cur(pg)) === first && !d.some((l) => /^video: switch /.test(l));
    c['F: Zeile "no skip while loading ... via=tab"'] = d.some((l) => /^video: no skip while loading .* via=tab waited=\d+( rs=\d ns=\d host=\S+)?$/.test(l));
    c['F: keine Seitenfehler'] = errors.length === 0;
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
