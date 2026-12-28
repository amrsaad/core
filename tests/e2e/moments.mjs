// E2E des Momente-Feeds mit nachgebauter YouTube-API (echte Wiedergabe ist im Runner nicht möglich, Fehler 150).
// Erzeugt einen eigenen Testschlüssel und einen verschlüsselten Testpool ohne persönliche Daten in dist/moments/pool.enc.
// Aufruf: node tests/e2e/moments.mjs <url> <ausgabeordner>   (vorher npm run build, dann vite preview)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { webcrypto as crypto } from 'node:crypto';
import { chromium, devices, webkit } from 'playwright';
import { onPageError } from './pageerrors.mjs';
import { navTo } from './phonenav.mjs';
import { seedLog } from './recallseed.mjs';

const [url = 'http://127.0.0.1:4173/core/', out = 'pipeline/out/e2e-moments'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const FAKE = readFileSync(new URL('./fakeyt.js', import.meta.url), 'utf8');

// Testpool: der erste Moment des Tages ist Beat (mit und ohne forYou), danach wechseln die Bereiche (Mischung pro Moment, Issue 24)
const AR = [[0, 'الجو جميل اليوم وأنا أحب أن أمشي ثم أقرأ كتابا'], [2, 'ثم نعود إلى البيت قبل المساء']];
const mk = (i, area, topic, forYou) => ({ id: `test${String(i).padStart(7, '0')}:${100}`, videoId: `test${String(i).padStart(7, '0')}`, start: 100, end: 160 + (i % 3) * 20, channel: `Kanal ${area} ${i % 4}`, videoTitle: 'Testvideo', area, topic, hook: `Testmoment ${i} ${area}`, forYou, kind: 'regel', createdAt: '2026-10-20T00:00:00Z', cues: [[0, 'Untertitel eins, If Apple were like everyone else, a marketing message'] , [2, 'Untertitel zwei']] });
const EX = Array.from({ length: 14 }, (_, i) => `Sentence ${i + 1} of the checked excerpt, long enough to need scrolling on a phone screen.`).join('\n');
const moments = [];
// Beat: die Hälfte mit arabischen Untertiteln (Punkt 4: auto zeigt Arabisch, nicht Englisch)
for (let i = 0; i < 12; i++) moments.push({ ...mk(i, 'beat', 'islam', i % 2 === 0 ? 'Testzeile für dich' : undefined), ...(i % 2 === 1 ? { cues: AR } : {}) });
// Mehrere Themen: Not for me wirft ein ganzes Thema aus der Warteschlange, der Pool darf dadurch nicht vor der Endseite leerlaufen
for (let i = 12; i < 40; i++) moments.push(mk(i, 'brain', ['augen', 'retina', 'linse'][i % 3]));
for (let i = 40; i < 55; i++) moments.push(mk(i, 'body', ['kraft', 'schlaf'][i % 2]));
// Reserve: weitere Video-Momente, damit der Pool trotz Chips, Mute und Not for me nicht vor dem Ende der Prüfungen leerläuft
for (let i = 61; i < 91; i++) moments.push(mk(i, ['brain', 'body'][i % 2], ['augen', 'retina', 'kraft', 'schlaf'][i % 4]));
for (const m of moments) m.excerpt = EX;
// Kontext (Entscheidung 18): jeder fünfte Moment ohne Feld, damit auch "fehlt es, wird nichts angezeigt" geprüft wird
for (const [i, m] of moments.entries()) if (i % 5 !== 4) m.context = `Context sentence one for ${m.hook}. Context sentence two names a term.`;
// Abrufkarte: jeder Moment hat recall, die richtige Antwort wechselt (i % 3). Ungerade Nummern und Vielfache von 3 arabisch (rechtsläufig),
// damit in jeder Reihenfolge der Warteschlange beide Richtungen vorkommen (die Reihenfolge hängt von der Tiefe der Warteschlange ab).
for (const m of moments) {
  const i = Number(m.videoId.slice(4));
  const ar = i % 2 === 1 || i % 3 === 0;
  m.recall = ar
    ? { question: `ما الفكرة الأساسية في المقطع ${i}؟`, options: [`الجواب الصحيح ${i}`, `جواب خاطئ أ ${i}`, `جواب خاطئ ب ${i}`], correct: 0, why: `لأن هذا ما قيل في المقطع ${i}.` }
    : { question: `What follows from moment ${i}?`, options: [`Right ${i}`, `Wrong A ${i}`, `Wrong B ${i}`], correct: 0, why: `Because ${i} says so.` };
  // richtige Antwort an wechselnder Stelle der Liste
  const k = i % 3;
  const [right, ...wrong] = m.recall.options;
  const opts = [...wrong]; opts.splice(k, 0, right);
  m.recall.options = opts; m.recall.correct = k;
}
// Podcast-Momente (nur Ton) für den Audio-Filter
// Fallback ohne Feld form: audio true heißt audio. Die anderen fünf tragen das Feld.
for (const m of moments.slice(30, 35)) m.audio = true;
for (const m of moments.slice(35, 40)) Object.assign(m, { audio: true, form: 'audio' });
// Vertrag: Audio braucht einen eigenen Stream (hls). Das <video> wird in fakeyt.js nachgebaut.
for (const m of moments.slice(30, 40)) m.hls = `https://stream.test/${m.videoId}.m3u8`;
// Text-Momente: eigenes Feld form text, kein Player (die Video-ID dient nur dem Nachweis, dass nie geladen wird)
for (const m of moments.slice(40, 46)) Object.assign(m, { form: 'text', videoId: m.videoId.replace('test', 'texto') });
// Quellenzeile: gerade Nummern mit vorbehaltenen Rechten, ungerade CC BY (Aufgabe 6)
for (const [i, m] of moments.slice(40, 46).entries()) {
  Object.assign(m, {
    author: `Author ${i}`, ref: `Ref ${i}`, sourceUrl: `https://example.org/source/${i}`,
    license: i % 2 === 0 ? 'Alle Rechte vorbehalten, frei lesbar. Private Nutzung, Passagen mit Quellenangabe' : 'CC BY 4.0',
  });
}
// Gesehen bleibt gesehen: hinter dem letzten Moment steht die Endseite, es gibt kein Weiter. Darum genug Text-Momente für die Durchläufe unten.
for (let i = 55; i < 61; i++) {
  const m = mk(i, 'body', 'kraft');
  m.excerpt = EX;
  Object.assign(m, { form: 'text', videoId: m.videoId.replace('test', 'texto'), author: `Author ${i}`, ref: `Ref ${i}`, sourceUrl: `https://example.org/source/${i}`, license: i % 2 === 0 ? 'Alle Rechte vorbehalten, frei lesbar. Private Nutzung, Passagen mit Quellenangabe' : 'CC BY 4.0' });
  moments.push(m);
}
const raw = crypto.getRandomValues(new Uint8Array(32));
const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
const encPool = async (list) => {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify({ updatedAt: '2026-10-23T00:00:00Z', lastRun: '2026-10-23T00:00:00Z', moments: list })));
  return JSON.stringify({ v: 1, iv: Buffer.from(iv).toString('base64url'), ct: Buffer.from(ct).toString('base64url') });
};
mkdirSync('dist/moments', { recursive: true });
writeFileSync('dist/moments/pool.enc', await encPool(moments));
// Pool für Hook und Caption: lange Hooks, ungerade Nummern mit arabischem excerpt, keine Abrufkarten
const LONG = ' and the hook keeps going, because a real hook is a full sentence that must never be cut off with three dots at the end of the second line, not even when it needs more than three lines on a phone screen.';
const AREX = Array.from({ length: 6 }, (_, i) => `الجملة ${i + 1} من المقطع المفحوص، طويلة بما يكفي ليحتاج الشاشة إلى التمرير.`).join('\n');
const poolNoRecall = await encPool(moments.map(({ recall, ...m }) => ({ ...m, hook: m.hook + LONG, ...(Number(m.videoId.slice(4)) % 2 === 1 ? { excerpt: AREX } : {}) })));
// Pool mit einem einzigen Kanal und Thema: zwei Skips in Folge treffen sicher denselben Kanal
const poolSolo = await encPool(Array.from({ length: 10 }, (_, i) => ({ ...mk(200 + i, 'brain', 'augen'), channel: 'Kanal solo', excerpt: EX })));
const poolVideoOnly = await encPool(moments.filter((m) => !m.audio && m.form !== 'text'));
// Pool mit fehlerhaften Momenten (Vertrag): Text ohne excerpt, Podcast ohne hls, Video mit pod-ID.
// Dazu vier Momente mit gültiger ID, die YouTube mit Fehler 150 ablehnt (Nachbau, IDs errorvid...). Der Feed muss trotzdem laufen.
const badBase = { start: 100, end: 160, channel: 'Kanal bad', videoTitle: 'Testvideo', topic: 'augen', kind: 'regel', createdAt: '2026-10-20T00:00:00Z' };
const badMoments = [
  { ...badBase, id: 'txt-0000001x:100', videoId: 'txt-0000001x', area: 'beat', hook: 'Text ohne excerpt', form: 'text' },
  { ...badBase, id: 'pod-0000001x:100', videoId: 'pod-0000001x', area: 'brain', hook: 'Podcast ohne hls', form: 'audio', audio: true },
  { ...badBase, id: 'pod-0000002x:100', videoId: 'pod-0000002x', area: 'body', hook: 'Video mit pod-ID', form: 'video' },
];
const errMoments = Array.from({ length: 4 }, (_, i) => ({ ...badBase, id: `errorvid00${i}:100`, videoId: `errorvid00${i}`, area: ['beat', 'brain', 'body', 'brain'][i], hook: `Fehler 150 Nr. ${i}`, form: 'video' }));
// Genug gültige Momente, damit 12 Wischer den Pool nie erschöpfen (am Poolende gibt es kein Weiter mehr)
const goodVideo = [...moments.slice(0, 4), ...moments.slice(12, 16), ...moments.slice(46, 50), ...moments.slice(4, 8), ...moments.slice(16, 28), ...moments.slice(50, 55)].map(({ recall, ...m }) => m);
const poolBad = await encPool([...badMoments.slice(0, 1), ...errMoments.slice(0, 2), badMoments[1], ...goodVideo.slice(0, 6), badMoments[2], ...errMoments.slice(2), ...goodVideo.slice(6)]);
// Alle Beat-Momente werfen beim Anlegen des Players (Konstruktor wirft). Der Tag beginnt mit Beat, also trifft es die ersten drei Slots.
const throwMoments = Array.from({ length: 3 }, (_, i) => ({ ...badBase, id: `throwvid00${i}:100`, videoId: `throwvid00${i}`, area: 'beat', hook: `Konstruktor wirft Nr. ${i}`, form: 'video' }));
const poolThrow = await encPool([...throwMoments, ...goodVideo.filter((m) => m.area !== 'beat')]);
// Pool für den Reiterwechsel-Test (Issue 59, 56): Video-Momente mit eigenem Stream (das <video> je Slot), Podcasts und Text
const tabMoments = [
  ...Array.from({ length: 16 }, (_, i) => ({ ...mk(300 + i, ['beat', 'brain', 'body'][i % 3], 'augen'), hls: `https://stream.test/v${i}.m3u8`, form: 'video', excerpt: EX })),
  ...Array.from({ length: 6 }, (_, i) => ({ ...mk(330 + i, 'brain', 'retina'), videoId: `pod-tab${i}xx`, id: `pod-tab${i}xx:100`, audio: true, form: 'audio', hls: `https://stream.test/p${i}.mp3`, excerpt: EX })),
  ...Array.from({ length: 6 }, (_, i) => ({ ...mk(340 + i, 'body', 'kraft'), videoId: `txt-tab${i}xxx`, id: `txt-tab${i}xxx:100`, form: 'text', excerpt: EX, author: 'A', ref: 'R', sourceUrl: 'https://example.org/s', license: 'CC BY 4.0' })),
].map(({ recall, ...m }) => m);
const poolTabs = await encPool(tabMoments);
const k = Buffer.from(raw).toString('base64url');

const results = { at: new Date().toISOString(), runs: [] };
// Abrufkarte kommt nach je 10 gespielten Momenten (Runde 34). Wo der Test etwas anderes prüft, wird sie über den Knopf "Skip" ohne Wertung geschlossen.
// Beim ersten Mal dient eine spätere Karte dem Treffer-Test (richtig wählen, 7 Tage), siehe hitState.
const swipeUpCard = async (page) => {
  // Runde 23: Eine unbeantwortete Karte wechselt nie durch einen Wisch. Überspringen geht über den Knopf "Skip" (ohne Wertung), wie früher das Wegwischen.
  const btn = page.locator('[data-testid=recall-skip]');
  if (await btn.count()) {
    await btn.first().click();
    return 'button';
  }
  await page.evaluate(() => window.__core.skipRecall());
  return 'hook';
};
const hitState = { done: false, out: null, skipped: null, cards: [] };
const skipRecall = async (page, name = 'x', out = 'pipeline/out/e2e-moments') => {
  if (!(await page.$('[data-testid=recall-card]'))) return;
  const cd = await page.evaluate(() => ({ ar: /[\u0600-\u06FF]/.test(document.querySelector('[data-testid=recall-question]')?.textContent ?? ''), dir: document.querySelector('[data-testid=recall-card]')?.getAttribute('dir') }));
  if (cd.ar && !hitState.cards.some((x) => x.ar)) await page.screenshot({ path: `${out}/${name}-16-abruf-arabisch.png` });
  hitState.cards.push(cd);
  if (!hitState.done && globalThis.__firstCardDone) {
    hitState.done = true;
    const before = await page.evaluate(() => Object.keys(window.__core.recall().state).length);
    await page.click('[data-testid=recall-option][data-correct="1"]');
    const st = await page.evaluate(() => ({
      right: document.querySelector('[data-testid=recall-option][data-correct="1"]')?.dataset.state,
      others: [...document.querySelectorAll('[data-testid=recall-option][data-correct="0"]')].map((x) => x.dataset.state),
      why: document.querySelector('[data-testid=recall-why]')?.textContent ?? '',
      rs: Object.values(window.__core.recall().state),
      n: Object.keys(window.__core.recall().state).length,
    }));
    const last = st.rs.find((x) => x.results.length === 1 && x.results[0].got);
    hitState.out = {
      green: st.right === 'right' && st.others.every((x) => x === 'rest'),
      why: /^(Because \d+ says so\.|لأن هذا)/.test(st.why),
      due7: !!last && Math.round((last.due - last.results[0].at) / 86400000) === 7,
      grew: st.n === before + 1,
    };
    await page.screenshot({ path: `${out}/${name}-13-abruf-treffer.png` });
    await page.click('[data-testid=recall-next]');
  } else {
    // Runde 34: Skip wertet nicht (keine neuen Ergebnisse), die Karte ist aber erst morgen wieder fällig (Wiedervorlage mit due, ohne Ergebnis)
    const results = () => page.evaluate(() => Object.values(window.__core.recall().state).reduce((n, x) => n + x.results.length, 0));
    const before = await results();
    const t0 = Date.parse('2026-10-23');
    const how = await swipeUpCard(page);
    await page.waitForFunction(() => !document.querySelector('[data-testid=recall-card]'));
    const after = await results();
    const tomorrow = await page.evaluate((t) => Object.values(window.__core.recall().state).some((x) => x.results.length === 0 && x.due !== null && x.due - t >= 20 * 3_600_000), t0);
    if (hitState.skipped === null) hitState.skipped = { how, noRating: before === after && tomorrow };
  }
  await page.waitForFunction(() => !document.querySelector('[data-testid=recall-card]'));
};
// Der Feed läuft nach einem Wechsel noch kurz als Feder aus. Ein Finger, der dort aufsetzt, fängt die Seite (wie bei Instagram), darum warten die Gesten hier ab.
const settled = (page) => page.waitForFunction(() => !document.querySelector('.vfeed[data-moving]'), undefined, { timeout: 5000 }).catch(() => {});
// Wartet höchstens 20 s, kehrt aber sofort zurück, sobald die Bedingung gilt. Der lange Deckel fängt langsame CI-Läufe (WebKit unter Last) ab, ohne eine Prüfung zu lockern.
const waitFor = async (page, fn, arg, timeout = 20000) => {
  try { await page.waitForFunction(fn, arg, { timeout }); return true; } catch { return false; }
};

// Frischer Kontext (eigener Speicher, kein Gesehen, keine gemerkten Momente, keine Abrufstände aus den Abschnitten davor).
// Die Fehlerabschnitte nutzen dieselben Moment-IDs wie der Hauptpool. Im geteilten Kontext wären sie schon gesehen und der Feed am Poolende.
const freshPage = async (browser, url, k, poolBody, query, init) => {
  const cx = await browser.newContext({ ...devices['iPhone 15'], serviceWorkers: 'block' });
  await cx.route('https://www.youtube.com/iframe_api', (x) => x.fulfill({ contentType: 'text/javascript', body: FAKE }));
  await cx.route(/i\.ytimg\.com|fonts\.g/, (x) => x.abort());
  const pg = await cx.newPage();
  await pg.addInitScript(() => { window.__ytSlow = true; });
  if (init) await pg.addInitScript(init);
  await pg.route(/moments\/pool\.enc/, (x) => x.fulfill({ contentType: 'application/json', body: poolBody }));
  await pg.goto(`${url}${query}#k=${k}`);
  return { cx, pg };
};

const targets = (process.env.E2E_BROWSERS ?? 'webkit,chromium').split(',');
for (const [name, type] of [['webkit', webkit], ['chromium', chromium]].filter(([n]) => targets.includes(n))) {
  const r = { browser: name, checks: {} };
  results.runs.push(r);
  const c = r.checks;
  Object.assign(hitState, { done: false, out: null, skipped: null, cards: [] });
  globalThis.__firstCardDone = false;
  let browser;
  try {
    browser = await type.launch(process.env.E2E_CHROME && type === chromium ? { executablePath: process.env.E2E_CHROME } : {});
    // Service Worker aus: Anfragen über den SW kann Playwright nicht umleiten, dann käme das echte YouTube statt des Nachbaus (Fehler 150)
    const ctx = await browser.newContext({ ...devices['iPhone 15'], serviceWorkers: 'block' });
    await ctx.route('https://www.youtube.com/iframe_api', (x) => x.fulfill({ contentType: 'text/javascript', body: FAKE }));
    await ctx.route(/i\.ytimg\.com|fonts\.g/, (x) => x.abort());
    const page = await ctx.newPage();
    // Der Nachbau spielt 100-fach schnell: ein 60-s-Moment endet nach 0,6 s. Bis zum ersten Tipp läuft die Uhr in Echtzeit, sonst kippt der Tipp auf einem langsamen Runner in die Für-dich-Karte.
    await page.addInitScript(() => { window.__ytSlow = true; });
    const errors = [];
    page.on('pageerror', onPageError(errors));
    // Nur zum Suchen von Ursachen (E2E_DEBUG_SCROLL=1): wer scrollt den Feed? Protokoll in window.__scrollLog
    if (process.env.E2E_DEBUG_SCROLL) await page.addInitScript(() => {
      window.__scrollLog = [];
      const note = (what, el) => { if (window.__scrollLog.length < 40) window.__scrollLog.push({ t: Math.round(performance.now()), what, el: el ? `${el.tagName}.${String(el.className).slice(0, 30)}[${el.getAttribute?.('data-testid') ?? ''}]` : null, feed: document.querySelector('.vfeed')?.scrollTop, stack: new Error().stack.split('\n').slice(2, 5).join(' | ').slice(0, 300) }); };
      const si = Element.prototype.scrollIntoView; Element.prototype.scrollIntoView = function (...a) { note('scrollIntoView', this); return si.apply(this, a); };
      const fo = HTMLElement.prototype.focus; HTMLElement.prototype.focus = function (...a) { note('focus', this); return fo.apply(this, a); };
      document.addEventListener('scroll', (e) => { const f = document.querySelector('.vfeed'); if (f && f.scrollTop > 0) note('scroll', e.target); }, true);
    });

    // Runde 67: die erste Abrufkarte kommt nie von heute. Testzustand: 18 Brain-Video-Momente am Vortag ganz gesehen (Kandidaten), der erste Moment des Tages bleibt Beat.
    await seedLog(page, url, Array.from({ length: 18 }, (_, i) => ({ id: `test${String(12 + i).padStart(7, '0')}:100`, day: '2026-10-22', ended: true, watched: 60 })));
    // Ohne Schlüssel gesperrt
    await page.goto(url + '?now=2026-10-23');
    c.lockedWithoutKey = await waitFor(page, () => document.body.innerText.includes('This device is locked'));

    // Freischalten über #k=, Fragment wird entfernt
    await page.goto('about:blank');
    await page.goto(`${url}?now=2026-10-23&seed=3#k=${k}`);
    c.feedAfterDecrypt = await waitFor(page, () => !!window.__core?.moment());
    c.fragmentRemoved = !page.url().includes('#k=');
    // Schlüssel doppelt gesichert: Cache Storage hat ihn, und nach Löschen von IndexedDB schaltet die App sich selbst wieder frei
    c.keyInCache = await page.evaluate(async () => !!(await (await caches.open('core-key')).match(new URL('/core/__key', location.origin).href)));
    c.firstArea = await page.evaluate(() => window.__core.moment().area);
    c.firstPlaying = await waitFor(page, () => window.__core.state() === 1);
    // Kurzer Hook: Normalgröße, nicht gekürzt, keine drei Punkte
    const h0 = await page.evaluate(() => { const e = document.querySelector('[data-testid=hook]'); return { step: e.dataset.step, clipped: e.scrollHeight > e.clientHeight + (document.querySelector('.vfeed[data-phone]') ? 3 : 1) /* Runde 77: 36-px-Zeile in Space Grotesk, ohne die Schrift (Test sperrt Fonts) ist die Ersatzschrift bis zu 2 px höher */, ellipsis: getComputedStyle(e).textOverflow === 'ellipsis', clamp: getComputedStyle(e).webkitLineClamp, size: parseFloat(getComputedStyle(e).fontSize), text: e.textContent, phone: !!document.querySelector('.vfeed[data-phone]') }; });
    c.hookShortNormal = h0.step === '0' && !h0.clipped && h0.size === (h0.phone ? 32 : 22) && (h0.clamp === 'none' || h0.clamp === '' || h0.clamp === undefined);
    const capState = () => page.evaluate(() => {
      const m = window.__core.moment();
      const el = document.querySelector('[data-testid=caption] span');
      return { ar: /[\u0600-\u06FF]/.test(JSON.stringify(m.cues ?? [])), shown: !!el?.textContent, rtl: el?.getAttribute('dir') === 'rtl', size: el ? parseFloat(getComputedStyle(el).fontSize) : 0, align: el ? getComputedStyle(el).textAlign : '' };
    });
    const capLog = [];
    await page.screenshot({ path: `${out}/${name}-1-start.png` });

    // Ton aus: Status-Zeile unter den Reitern (Entscheidung 22E, Brief 06): 12 px mit Icon, grau, kein Symbol im Videoband, keine Pille mitten im Bild
    const vp = page.viewportSize();
    await waitFor(page, () => document.getAnimations().filter((a) => a instanceof CSSTransition).length === 0);
    const icon = await page.evaluate(() => {
      const el = document.querySelector('[data-testid=sound-off]');
      const tabs = document.querySelector('[data-testid=form-switch]');
      if (!el || !tabs) return null;
      const a = el.getBoundingClientRect(), t = tabs.getBoundingClientRect();
      return { h: a.height, text: el.textContent.trim(), under: a.top >= t.bottom - 1, left: a.left, font: parseFloat(getComputedStyle(el).fontSize), icon: !!el.querySelector('svg'), pillText: document.body.innerText.includes('Tap for sound') };
    });
    r.soundIcon = icon;
    c.soundIconShownWhileMuted = !!icon && /^Sound off/.test(icon.text) && icon.icon && icon.font === 12;
    c.soundIconBottomRightOfBand = !!icon && icon.under && icon.left >= 8 && icon.left <= 24;
    c.noSoundPill = !!icon && !icon.pillText && !(await page.$('.vhint'));
    await page.screenshot({ path: `${out}/${name}-1b-ton-aus-symbol.png` });
    // Tipp irgendwo: Ton an, Symbol verschwindet
    await page.mouse.click(vp.width / 2, vp.height / 2);
    c.soundOn = await waitFor(page, () => window.__ytlog.includes('unmute'));
    // Runde 34: eine Karte kommt nach 10 im Vordergrund gespielten Momenten (je mindestens 1 s echte Spielzeit). Der Zeitraffer läuft darum mit 2 s je 100 ms
    // (statt 10), sechs Momente sind vorgezählt: der vierte Moment dieses Laufs bringt die Karte.
    await page.evaluate(() => { window.__ytSlow = false; window.__ytStep = 2; window.__core.setRecallPlayed(6); });
    c.soundIconGoneAfterTap = await waitFor(page, () => !document.querySelector('[data-testid=sound-off]'));

    // 4 Momente durchlaufen: Für dich genau dann, wenn forYou gesetzt ist; Ende genau bei end
    const seen = [];
    for (let i = 0; i < 4; i++) {
      const m = await page.evaluate(() => ({ ...window.__core.moment(), idx: window.__core.idx() }));
      await page.waitForTimeout(250);
      const cs = await capState();
      capLog.push(cs);
      if (cs.ar && cs.shown && !capLog.slice(0, -1).some((x) => x.ar && x.shown)) await page.screenshot({ path: `${out}/${name}-6-arabisch.png` });
      await waitFor(page, (j) => window.__core.forYou() || window.__core.idx() !== j, m.idx, 15000);
      const fy = await page.evaluate(() => window.__core.forYou());
      const t = await page.evaluate(() => window.__core.time());
      if (fy) {
        if (!seen.some((x) => x.fy)) await page.screenshot({ path: `${out}/${name}-2-fuer-dich.png` });
        await page.click('[data-testid="foryou"]');
      }
      await waitFor(page, (j) => window.__core.idx() === j + 1, m.idx);
      seen.push({ id: m.id, has: !!m.forYou, fy, stoppedAtEnd: !fy || t <= m.end + 0.01 });
    }
    c.soundIconNeverBack = !(await page.$('[data-testid=sound-off]')) && (await page.evaluate(() => window.__core.sound()));
    c.forYouExactlyWhenSet = seen.every((x) => x.has === x.fy);
    c.sawBothKinds = seen.some((x) => x.has) && seen.some((x) => !x.has);
    c.stoppedAtEnd = seen.every((x) => x.stoppedAtEnd);
    c.autoNext = seen.length === 4;
    // Punkt 5: nach dem 10. gespielten Moment (sechs vorgezählt, vier gespielt) kommt die Abrufkarte, Player steht, Hook erst nach dem Versuch
    c.recallAfter10Played = await waitFor(page, () => !!document.querySelector('[data-testid=recall-card]'));
    // Der Wisch, der die Karte bringt, meldet sein erstes Bild erst nach dem Schließen der Karte: seine Latenz enthält die Zeit, die die Karte offen war (Punkt 1 zieht sie ab)
    const cardLatIdx = await page.evaluate(() => window.__core.latency().length);
    const cardT0 = Date.now();
    c.recallPlayerStopped = await waitFor(page, () => window.__core.state() !== 1);
    const card0 = await page.evaluate(() => {
      const card = document.querySelector('[data-testid=recall-card]');
      const opts = [...document.querySelectorAll('[data-testid=recall-option]')];
      const q = document.querySelector('[data-testid=recall-question]');
      const rect = (e) => e.getBoundingClientRect();
      return {
        n: opts.length,
        before: !!document.querySelector('[data-testid=recall-why]') || !!document.querySelector('[data-testid=recall-next]'),
        old: !!card?.querySelector('textarea') || /Got it|Missed|Show answer/.test(card?.textContent ?? ''),
        dir: card?.getAttribute('dir'),
        qar: /[\u0600-\u06FF]/.test(q?.textContent ?? ''),
        fullWidth: opts.every((o) => { const cs = getComputedStyle(card); return Math.abs(rect(o).width - (rect(card).width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight))) < 2; }),
        order: opts.map((o) => o.dataset.correct),
        cover: !!card?.querySelector('.recall-source img') || !!document.querySelector('.vfeed[data-phone]'), // Runde 51: iPhone-Ansicht lädt dort kein Bild (Quelle ist ausgeblendet)
        area: !!card?.querySelector('.recall-area')?.textContent,
        speaker: !!card?.querySelector('.recall-speaker')?.textContent,
        coverFirst: card?.firstElementChild?.className === 'recall-source',
        qBeforeOptions: !!(q && opts[0] && q.compareDocumentPosition(opts[0]) & Node.DOCUMENT_POSITION_FOLLOWING),
      };
    });
    r.card0 = card0;
    c.recallThreeFullWidthOptions = card0.n === 3 && card0.fullWidth;
    c.recallNothingBeforeChoice = !card0.before;
    c.recallOldControlsGone = !card0.old;
    c.recallLayout = card0.cover && card0.area && card0.speaker && card0.coverFirst && card0.qBeforeOptions;
    hitState.cards.push({ ar: card0.qar, dir: card0.dir });
    await page.screenshot({ path: `${out}/${name}-11-abruf-frage.png` });
    // Falsch wählen: gewählte rot, richtige grün, dritte neutral, dann Begründung und Next
    await page.click('[data-testid=recall-option][data-correct="0"]');
    await page.waitForTimeout(350); // Farbwechsel des Rahmens läuft über --dur-cut
    const wr = await page.evaluate(() => ({
      states: [...document.querySelectorAll('[data-testid=recall-option]')].map((o) => ({ c: o.dataset.correct, s: o.dataset.state })),
      col: [...document.querySelectorAll('[data-testid=recall-option]')].map((o) => getComputedStyle(o).borderColor),
      why: document.querySelector('[data-testid=recall-why]')?.textContent ?? '',
      next: document.querySelector('[data-testid=recall-next]')?.textContent,
      whyBelow: (() => { const o = [...document.querySelectorAll('[data-testid=recall-option]')].pop(); const w = document.querySelector('[data-testid=recall-why]'); const n = document.querySelector('[data-testid=recall-next]'); return !!(o && w && n && o.compareDocumentPosition(w) & 4 && w.compareDocumentPosition(n) & 4); })(),
    }));
    r.wrongChoice = wr;
    c.recallColors = wr.states.filter((x) => x.s === 'right').length === 1 && wr.states.filter((x) => x.s === 'wrong').length === 1 && wr.states.filter((x) => x.s === 'rest').length === 1 && wr.states.find((x) => x.s === 'right').c === '1' && wr.states.find((x) => x.s === 'wrong').c === '0' && new Set(wr.col).size === 3;
    c.recallWhyAndNext = /^(لأن هذا|Because \d+ says so\.)/.test(wr.why) && wr.next === 'Next' && wr.whyBelow;
    // Zweiter Tipp ändert nichts
    await page.click('[data-testid=recall-option][data-state=rest]', { force: true, timeout: 1500 }).catch(() => {});
    await page.screenshot({ path: `${out}/${name}-12-abruf-antwort.png` });
    await page.click('[data-testid=recall-next]');
    globalThis.__firstCardDone = true;
    c.recallClosed = await waitFor(page, () => !document.querySelector('[data-testid=recall-card]'));
    c.recallPlaysAgain = await waitFor(page, () => window.__core.state() === 1);
    const cardDwell = Date.now() - cardT0;
    const rs = await page.evaluate(() => Object.values(window.__core.recall().state));
    r.recall = rs;
    c.recallMissed2d = rs.length === 1 && rs[0].results.length === 1 && rs[0].results[0].got === false && Math.round((rs[0].due - rs[0].results[0].at) / 86400000) === 2;
    await page.evaluate(() => { window.__ytStep = undefined; });
    c.todayNoGotItForMiss = await waitFor(page, () => /, 0 got it$/.test((() => { const e = document.querySelector('[data-testid=today]'); return e?.dataset.line ?? e?.textContent ?? ''; })()));

    // Punkt 6: Tageszahl oben, zählt jeden gespielten Moment (Entscheidung 45: erst nach einer Sekunde Wiedergabe, nicht beim Ankommen), kein Stopp
    const todayTxt = await page.evaluate(() => (() => { const e = document.querySelector('[data-testid=today]'); return e?.dataset.line ?? e?.textContent ?? ''; })());
    r.today = todayTxt;
    c.todayCount = /^today ([3-9]|\d\d) seen, \d+ got it$/.test(todayTxt);
    // Punkt 4: auto heißt Englisch aus, Arabisch an, rechtsläufig, mindestens 20 px
    r.captions = capLog;
    c.captionsAutoRule = capLog.every((x) => x.shown === x.ar);
    c.captionsArabicRtl = capLog.filter((x) => x.ar).every((x) => x.rtl && x.align === 'right' && x.size >= 20);
    r.sequence = seen;

    // Wischen wechselt
    await settled(page);
    const before = await page.evaluate(() => window.__core.idx());
    await page.mouse.move(vp.width / 2, vp.height * 0.7);
    await page.mouse.down();
    for (let i = 1; i <= 5; i++) await page.mouse.move(vp.width / 2, vp.height * (0.7 - 0.09 * i));
    await page.mouse.up();
    c.swipeNext = await waitFor(page, (b) => window.__core.idx() === b + 1, before);
    // Zweite und dritte Karte (Treffer-Test und Wegwisch-Test, hitState): über den Test-Hook an den nächsten zwei Momenten der Schlange, damit der Zeitraffer
    // und die Latenzmessung unberührt bleiben. Der Abstand von 10 gespielten Momenten ist oben mit der ersten Karte und in recallqueue.mjs geprüft.
    for (let n = 1; n <= 2; n++) {
      const cardId = await page.evaluate((j) => window.__core.queue()[window.__core.idx() + j], n);
      r[`extraDbg${n}`] = { cardId, open: await page.evaluate(() => window.__core.recall().open), idx: await page.evaluate(() => window.__core.idx()), q: await page.evaluate(() => window.__core.queue().length) };
      c[`extraCard${n}Opens`] = !!cardId && (await page.evaluate((i) => window.__core.showRecall(i), cardId)) === true && (await waitFor(page, () => !!document.querySelector('[data-testid=recall-card]'), undefined, 4000));
      await skipRecall(page, name, out);
    }
    // Untertitel: das Menü gibt es nicht mehr, der Schalter steht in Settings. Immer an gilt auch für Englisch.
    await skipRecall(page, name, out);
    await page.keyboard.press(' ');
    await navTo(page, 'Settings');
    await page.selectOption('[data-testid=captions]', 'on');
    await navTo(page, 'Feed');
    await page.keyboard.press(' ');
    c.captionsSettingsOn = await waitFor(page, () => !!document.querySelector('[data-testid=caption] span')?.textContent);
    await page.screenshot({ path: `${out}/${name}-7-untertitel-an.png` });
    // Pfeiler 17: Halten für 2x ist weg. Langes Drücken schaltet 1.5x ein (Anzeige 1.5x), der Rest steht in tempo.mjs.
    await page.mouse.move(vp.width / 2, vp.height * 0.5);
    await page.mouse.down();
    await new Promise((x) => setTimeout(x, 800));
    await page.mouse.up();
    c.longPressRate15 = await waitFor(page, () => [...document.querySelectorAll('[data-testid=rate]')].some((s) => s.textContent === '1.5x'));
    c.noHoldFastBadge = !(await page.evaluate(() => [...document.querySelectorAll('span')].some((s) => s.textContent === '2x')));
    // Punkt 8: YouTube-Iframe füllt genau das 16:9-Band, ohne Zoom und ohne Beschnitt
    // Erst messen, wenn der Feed nicht mehr gleitet (sonst steht das erste Band noch versetzt)
    await waitFor(page, () => document.getAnimations().filter((a) => a instanceof CSSTransition).length === 0);
    r.band = await page.evaluate(() => {
      const band = document.querySelector('.vframe > div');
      const f = document.createElement('iframe');
      band.appendChild(f);
      const a = band.getBoundingClientRect(), b = f.getBoundingClientRect();
      f.remove();
      return { bw: a.width, bh: a.height, fw: b.width, fh: b.height, dx: b.left - a.left, dy: b.top - a.top, vw: innerWidth, phone: !!document.querySelector('.vfeed[data-phone]') };
    });
    c.embedNoZoom = Math.abs(r.band.fw - r.band.bw) < 1 && Math.abs(r.band.fh - r.band.bh) < 1 && Math.abs(r.band.dx) < 1 && Math.abs(r.band.dy) < 1;
    // Brief 06 (Board 03.11.): Karte mit 16 px Rand links und rechts, 16:9, höchstens 640 px (ersetzt die volle Breite von E3)
    c.embed16by9FullWidth = Math.abs(r.band.bw - (r.band.phone ? r.band.vw : Math.min(r.band.vw - 32, 640))) < 1 && Math.abs(r.band.bh - (r.band.bw * 9) / 16) < 1;

    // Pfeiler 17: Standard 1x, nach dem langen Drücken 1.5x, nie über 2x
    const rates = await page.evaluate(() => window.__ytlog.filter((x) => x.startsWith('rate ')).map((x) => Number(x.slice(5))));
    r.rates = [...new Set(rates)];
    c.speedDefault1 = rates.length === 0 || rates[0] === 1;
    c.speed15AfterLongPress = rates.includes(1.5);
    c.speedNeverAbove2 = rates.every((x) => x <= 2);

    // Punkt 3: Formwahl. Text hält den Player an, "gesehen" erst am Textende, Wahl bleibt gespeichert
    await skipRecall(page, name, out);
    await page.click('[data-testid=form-switch] >> text=Text');
    c.textView = await waitFor(page, () => !!document.querySelector('[data-testid=text-view]')?.textContent?.includes('Sentence 14'));
    c.textPaused = await waitFor(page, () => window.__core.state() !== 1);
    await page.keyboard.press('j');
    await page.waitForTimeout(300);
    await skipRecall(page, name, out);
    const tid = await page.evaluate(() => window.__core.moment().id);
    c.textNotSeenBeforeEnd = !(await page.evaluate((id) => window.__core.seen(id), tid));
    await page.screenshot({ path: `${out}/${name}-9-text.png` });
    // Handy (Brief 18, Issue 41): der Text passt auf einen Schirm, kein "Read more". Ist er am Satzende geschnitten (data-cut), öffnet ein Tipp auf den Text
    // das Blatt mit dem ganzen Text, am Ende des Blatts gilt er als gesehen. Desktop und alles, was ohne Kürzung passt: wie bisher am Ende des Texts.
    c.textNoReadMore = await page.evaluate(() => !document.querySelector('[data-testid=text-more]') && !/Read more/.test(document.querySelector('[data-testid=text-view]')?.textContent ?? ''));
    const cutInfo = await page.evaluate(() => {
      const b = document.querySelector('[data-testid=text-body]');
      if (!b) return null;
      const t = (b.textContent ?? '').trimEnd();
      return { cut: b.hasAttribute('data-cut'), clamp: b.hasAttribute('data-clamp'), sentenceEnd: /[.!?؟…]["'”’»)\]}]*$/.test(t), overflow: b.scrollHeight > b.clientHeight + 1, step: document.querySelector('.vtext-col')?.dataset.step };
    });
    r.textCut = cutInfo;
    c.textNoOverflow = !!cutInfo && !cutInfo.overflow;
    const more = cutInfo?.cut ? await page.$('[data-testid=text-body]') : null;
    if (more) {
      c.textCutAtSentenceEnd = cutInfo.sentenceEnd;
      c.textCutStepSmallest = cutInfo.step === '2';
      await more.tap();
      c.textTapOpensSheet = await waitFor(page, () => !!document.querySelector('[data-testid=caption-sheet]'), undefined, 3000);
      await page.waitForTimeout(300);
      c.textNotSeenInSheetTop = !(await page.evaluate((id) => window.__core.seen(id), tid));
      await page.evaluate(() => { const el = document.querySelector('[data-testid=caption-sheet]'); el.scrollTop = el.scrollHeight; el.dispatchEvent(new Event('scroll')); });
    } else {
      await page.evaluate(() => { const el = document.querySelector('[data-testid=text-view]'); el.scrollTop = el.scrollHeight; el.dispatchEvent(new Event('scroll')); });
    }
    c.textSeenAtEnd = await waitFor(page, (id) => window.__core.seen(id), tid);
    if (more) { await page.locator('[data-testid=caption-close]').click(); await page.waitForTimeout(300); }
    c.textStillPaused = await page.evaluate(() => window.__core.state() !== 1);
    await skipRecall(page, name, out);
    // Filter nach Feld form: Text zeigt nur Text-Momente, ohne Player
    c.textOnlyTextMoments = await page.evaluate(async () => {
      for (let i = 0; i < 5; i++) { if (window.__core.moment()?.form !== 'text') return false; window.__core.next(); await new Promise((r) => setTimeout(r, 40)); }
      return true;
    });
    c.textHookShown = await page.evaluate(() => { const m = window.__core.moment(); const t = document.querySelector('[data-testid=text-view]')?.textContent ?? ''; return t.includes(m.hook) && t.includes('Sentence 1 '); });
    // Aufgabe 6: Quellenzeile unter der Passage, antippbar, "Quoted from" nur bei vorbehaltenen Rechten
    const srcRows = await page.evaluate(async () => {
      const rows = [];
      for (let i = 0; i < 5; i++) {
        const m = window.__core.moment();
        const a = document.querySelector('[data-testid=text-view] [data-testid=text-source]');
        const body = document.querySelector('[data-testid=text-view] .vtext-body');
        rows.push({ license: m.license, author: m.author, ref: m.ref, url: m.sourceUrl, t: a?.textContent ?? null, href: a?.getAttribute('href') ?? null, target: a?.getAttribute('target') ?? null, below: !!(a && body && (body.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING)), h: a ? a.getBoundingClientRect().height : 0 });
        window.__core.next(); await new Promise((r) => setTimeout(r, 60));
      }
      return rows;
    });
    c.sourceLineAll = srcRows.length === 5 && srcRows.every((r) => r.t && r.below);
    c.sourceLineFields = srcRows.every((r) => r.t.includes(r.author) && r.t.includes(r.ref));
    c.sourceLineQuoted = srcRows.every((r) => (/Alle Rechte/.test(r.license) ? r.t.startsWith('Quoted from Author') && r.t.endsWith('All rights reserved') : r.t.startsWith('Author') && r.t.endsWith('CC BY 4.0')));
    c.sourceLineLink = srcRows.every((r) => r.href === r.url && r.target === '_blank' && r.h >= 20);
    for (let i = 0; i < 6 && (await page.$('[data-testid=recall-card]')); i++) { await page.evaluate(() => window.__core.skipRecall()); await page.waitForTimeout(250); }
    await page.context().route('https://example.org/**', (r) => r.abort());
    const popup = page.context().waitForEvent('page', { timeout: 4000 }).then(async (p) => { await p.waitForLoadState('commit').catch(() => {}); return p.url() || 'opened'; }, () => null);
    await page.click('[data-testid=text-view] [data-testid=text-source]');
    const popped = await popup;
    c.sourceLineOpens = popped !== null;
    await page.evaluate(() => { const el = document.querySelector('[data-testid=text-view]'); el.scrollTop = el.scrollHeight; });
    await page.screenshot({ path: `${out}/${name}-22-source-line.png` });
    c.textNeverLoadsPlayer = await page.evaluate(() => !window.__ytlog.some((x) => x.includes('texto')));
    await skipRecall(page, name, out);
    await page.click('[data-testid=form-switch] >> text=Audio');
    c.audioOnlyAudio = await waitFor(page, () => window.__core.moment()?.audio === true && !document.querySelector('[data-testid=text-view]'));
    c.audioPlays = await waitFor(page, () => window.__core.state() === 1);
    // Eigener Stream: jeder Startversuch steht mit Ergebnis im Protokoll (Metadaten, play, ok oder abgelehnt)
    await waitFor(page, () => window.__core.diag().some((l) => /deck loadedmetadata/.test(l)));
    const hlsDiag = await page.evaluate(() => window.__core.diag().filter((l) => /deck /.test(l)));
    r.hlsDiag = hlsDiag.slice(-6);
    // Runde 46: im Nachbau ist readyState immer 0, der Wettlauf (START_RACE) lässt den ersten bereiten Moment per Tausch (swap) spielen, der Startversuch heißt dann "swap" statt "start"
    c.hlsDiagPerAttempt = hlsDiag.some((l) => /deck loadedmetadata rs=\d muted=\w+/.test(l)) && hlsDiag.some((l) => /deck play#\d+ (start|swap) rs=\d muted=\w+/.test(l)) && hlsDiag.some((l) => /deck play#\d+ ok/.test(l));
    // Runde 51: in der iPhone-Ansicht zeigt PhoneAudio das Titelbild, die Fläche .vaudio trägt nur noch ein vorgeladenes Bild mit echtem thumb (nie i.ytimg.com)
    c.audioCoverShown = await waitFor(page, () => !!document.querySelector(document.querySelector('.vfeed[data-phone]') ? '.vslot[aria-hidden=false] .vaudio' : '.vslot[aria-hidden=false] .vaudio-art'));
    c.audioBigCaption = await waitFor(page, () => { const el = document.querySelector('[data-testid=caption] span'); return !!el?.textContent && parseFloat(getComputedStyle(el).fontSize) >= 22; });
    await page.screenshot({ path: `${out}/${name}-10-audio.png` });
    c.audioNeverVideo = await page.evaluate(async () => {
      for (let i = 0; i < 6; i++) { if (window.__core.moment()?.audio !== true) return false; window.__core.next(); await new Promise((r) => setTimeout(r, 40)); }
      return true;
    });
    await skipRecall(page, name, out);
    await page.click('[data-testid=form-switch] >> text=Video');
    c.videoBack = await waitFor(page, () => window.__core.state() === 1 && !document.querySelector('[data-testid=text-view]') && !window.__core.moment()?.audio);
    c.videoNeverAudio = await page.evaluate(async () => {
      for (let i = 0; i < 12; i++) { const mm = window.__core.moment(); if (mm?.audio || mm?.form === 'text') return false; window.__core.next(); await new Promise((r) => setTimeout(r, 40)); }
      return true;
    });

    // Aufgabe 3: Bedienung. Doppeltipp = More like this mit Herz an der Tippstelle, Save nur über die Spalte
    await skipRecall(page, name, out);
    // anhalten (der erste Leertaste-Druck schaltet nur den Ton ein), damit der Moment während der Prüfung nicht weiterläuft
    for (let i = 0; i < 3 && (await page.evaluate(() => window.__core.state())) === 1; i++) { await page.keyboard.press(' '); await page.waitForTimeout(300); }
    const op = await page.evaluate(() => ({ id: window.__core.moment().id }));
    c.pausedForCheck = (await page.evaluate(() => window.__core.state())) !== 1;
    const tapX = vp.width * 0.4, tapY = vp.height * 0.25;
    await page.mouse.dblclick(tapX, tapY);
    c.heartShown = await waitFor(page, () => !!document.querySelector('[data-testid=heart-burst]'));
    const hb = await page.evaluate(() => { const r = document.querySelector('[data-testid=heart-burst]')?.getBoundingClientRect(); return r ? { cx: r.left + r.width / 2, cy: r.top + r.height / 2 } : null; });
    c.heartAtTap = !!hb && Math.abs(hb.cx - tapX) < 24 && Math.abs(hb.cy - tapY) < 24;
    c.heartGoneAfter400 = await waitFor(page, () => !document.querySelector('[data-testid=heart-burst]'), undefined, 1500);
    c.doubleTapLikes = await page.evaluate((id) => window.__core.liked(id) && document.querySelector('[data-testid=like]').getAttribute('aria-pressed') === 'true', op.id);
    c.doubleTapDoesNotSave = await page.evaluate((id) => !window.__core.saved(id), op.id);
    await page.mouse.dblclick(tapX, tapY);
    await page.waitForTimeout(150);
    c.doubleTapKeepsLike = await page.evaluate((id) => window.__core.liked(id), op.id);
    await page.click('[data-testid=like]');
    c.likeButtonUndoes = await page.evaluate((id) => !window.__core.liked(id) && document.querySelector('[data-testid=like]').getAttribute('aria-pressed') === 'false', op.id);
    // Runde 80: sichtbare Füllung der Taste. Mit schwebender Leiste (Handy): die Mitte des Symbols ist im Farbton der Taste gezeichnet (gefüllt, nicht Umriss). Ohne Leiste (Spalte): die Farbe der Taste unterscheidet sich von der einer ungedrückten.
    const visibleFill = async (id) => {
      const geo = await page.evaluate((i) => { const k = document.querySelector(`[data-testid=${i}]`); const sv = k?.querySelector('svg'); if (!k || !sv) return null; const b = sv.getBoundingClientRect(); return { bar: !!document.querySelector('.pb-bar'), x: b.left + b.width / 2 - 1, y: b.top + b.height / 2 - 1, col: getComputedStyle(k).color, other: getComputedStyle(document.querySelector('[data-testid=share]') ?? k).color }; }, id);
      if (!geo) return false;
      if (!geo.bar) return geo.col !== geo.other;
      const b64 = (await page.screenshot({ clip: { x: geo.x, y: geo.y, width: 2, height: 2 } })).toString('base64');
      const px = await page.evaluate(async (d) => { const im = await createImageBitmap(await (await fetch(`data:image/png;base64,${d}`)).blob()); const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height; const cx = cv.getContext('2d'); cx.drawImage(im, 0, 0); const p = cx.getImageData(im.width >> 1, im.height >> 1, 1, 1).data; return [p[0], p[1], p[2]]; }, b64);
      const want = geo.col.match(/[\d.]+/g).map(Number).slice(0, 3);
      return want.every((v, i) => Math.abs(v - px[i]) <= 6);
    };
    await page.click('[data-testid=like]');
    c.likeButtonFills = await page.evaluate((id) => window.__core.liked(id), op.id);
    await page.waitForTimeout(500);
    // sichtbar gefüllt genau dann, wenn der Zustand gesetzt ist (so bleibt der Check auch dann aussagekräftig, wenn eine Vorstufe des Doppeltipps lokal nicht greift)
    c.likeButtonFillsVisible = (await visibleFill('like')) === (await page.evaluate((id) => window.__core.liked(id) && document.querySelector('[data-testid=like]').getAttribute('aria-pressed') === 'true', op.id));
    await page.click('[data-testid=save]');
    c.saveFills = await page.evaluate((id) => window.__core.saved(id) && document.querySelector('[data-testid=save]').getAttribute('aria-pressed') === 'true', op.id);
    await page.waitForTimeout(500);
    c.saveFillsVisible = (await visibleFill('save')) === (await page.evaluate((id) => window.__core.saved(id) && document.querySelector('[data-testid=save]').getAttribute('aria-pressed') === 'true', op.id));
    // Spalte: fünf Knöpfe (Brief 16: More öffnet das Blatt, der Wisch nach links gehört dem Reiterwechsel), Ziele mindestens 48 pt, Abstände, Beschriftung.
    // Issue 51: Abstand --s-2 (8 px) statt 16, damit die fünf Knöpfe nicht bis unter die Videokarte reichen
    const col = await page.evaluate(() => [...document.querySelectorAll('.vactions button, .pb-bar button')].filter((b) => b.dataset.testid !== 'ctl-play').map((b) => { const r = b.getBoundingClientRect(); return { id: b.dataset.testid, w: r.width, h: r.height, top: r.top, bottom: r.bottom, text: b.closest('.pb-bar') ? b.getAttribute('aria-label') : b.textContent, primary: b.dataset.primary }; }));
    // Runde 45: Handy-Ansicht: Aktionsreihe mit vier Tasten (Source ist dort ein kleines Symbol am Kopf), alle mindestens 44 pt. Runde 77: im Video-Reiter schwebt die Leiste (Like, Save, Play, Share, More; Beschriftung per aria-label), Titelgröße 32/28/24
    const phoneRow = await page.evaluate(() => !!document.querySelector('.vfeed[data-phone]'));
    c.columnOrder = col.map((x) => x.id).join() === (phoneRow ? 'like,save,share,more' : 'like,save,share,source,more');
    c.columnTargets48 = col.every((x) => x.w >= (phoneRow ? 44 : 48) && x.h >= (phoneRow ? 44 : 48));
    c.columnSpacing = phoneRow ? true : col.slice(1).every((x, i) => x.top - col[i].bottom >= 8);
    c.columnLabels = col.map((x) => x.text).join('|') === (phoneRow ? 'Like|Save|Share|More options' : 'Like|Save|Share|Source|More');
    // Entscheidung 54: jeder Knopf der Leiste ist ein Pflicht-Tippziel (data-primary). Die Daumenzone selbst prüft das Layout-Gate bei 390x844 und 430x932,
    // hier ist das Fenster nur 659 px hoch (Safari-Profil mit Leiste)
    c.columnPrimary = col.every((x) => x.primary === 'true');
    // Das "…"-Menü entfällt
    c.noOptionsButton = !(await page.$('[data-testid=options]')) && !(await page.$('[aria-label=Options]'));
    await page.screenshot({ path: `${out}/${name}-12-spalte.png` });

    // Tipp bis Füllung: im Test gemessen (App-Messung und unabhängige Messung), Ziel unter 100 ms
    const fills = [];
    for (let i = 0; i < 6; i++) {
      fills.push(await page.evaluate(() => new Promise((res) => {
        const b = document.querySelector('[data-testid=like]');
        const was = b.getAttribute('aria-pressed') === 'true';
        const t0 = performance.now();
        b.click();
        // React schreibt das Ergebnis eines Klicks spätestens am Ende des Ereignisses (Microtask) ins DOM
        queueMicrotask(() => {
          const changedNow = (b.getAttribute('aria-pressed') === 'true') !== was;
          requestAnimationFrame(() => requestAnimationFrame(() => res({ ms: performance.now() - t0, changedNow })));
        });
      })));
    }
    const med = (a) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) / 2)];
    r.tapToFill = { measured: med(fills.map((x) => x.ms)), recorded: null };
    c.fillImmediate = fills.every((x) => x.changedNow);
    c.fillUnder100 = r.tapToFill.measured < 100;
    await page.waitForTimeout(300);
    const rec = await page.evaluate(() => window.__core.tapMs().map((x) => x.ms));
    r.tapToFill.recorded = med(rec);
    c.tapRecorded = rec.length >= 6 && r.tapToFill.recorded < 100;

    // Rückmeldung in einer Ebene (27.10.2026, seit Brief 16 über den Knopf More statt per Wisch): ein Tipp auf einen Chip speichert lokal und geht weiter, kein Netzwerkaufruf
    const gh = [];
    page.on('request', (q) => { if (/github\.com/.test(q.url())) gh.push(q.url()); });
    await page.evaluate(() => { window.__opened = []; window.open = (u, t, f) => { window.__opened.push({ u, t, f }); return null; }; });
    const openSheet = async () => {
      // Im Zeitraffer kann der Moment unter dem Tipp enden (Abrufkarte, Wechsel): bis zu zwölfmal neu ansetzen
      let ok = false;
      for (let k = 0; k < 12 && !ok; k++) {
        await settled(page); await skipRecall(page, name, out);
        // Fing die Maus eine laufende Feder (im Zeitraffer wechselt der Feed ständig) und ging das Loslassen auf einer anderen Ebene verloren, bleibt der Griff offen: erst loslassen
        if (await page.evaluate(() => window.__core.motion().drag)) await page.mouse.up();
        await page.locator('[data-testid=more]').click({ timeout: 2000 }).catch(() => {});
        ok = await waitFor(page, () => !!document.querySelector('[data-testid=note-sheet]'), undefined, 1500);
      }
      if (!ok) await page.screenshot({ path: `${out}/${name}-openfail.png` }).catch(() => {});
      if (!ok) r.openDbg = await page.evaluate(() => ({ scrollLog: window.__scrollLog ?? null, stage: (() => { const st = document.querySelector('.vstage'); const f = document.querySelector('.vfeed'); return { stageTransform: st ? getComputedStyle(st).transform : null, stageInline: st?.getAttribute('style'), stageCls: st?.className, feedCls: f?.className, feedScroll: f ? [f.scrollTop, f.scrollLeft] : null, docScroll: document.scrollingElement?.scrollTop, anims: document.getAnimations().map((a) => `${a.constructor.name}:${a.playState}:${a.transitionProperty ?? a.animationName ?? ''}`).slice(0, 8), slots: [...document.querySelectorAll('.vslot')].map((x) => `${x.getAttribute('aria-hidden')}:${x.getAttribute('style')}`) }; })(), hit: (() => { const e = document.elementFromPoint(innerWidth * 0.8, innerHeight * 0.45); return e ? `${e.tagName}.${String(e.className).slice(0, 40)}[${e.getAttribute('data-testid') ?? ''}]` : null; })(), moving: !!document.querySelector('.vfeed[data-moving]'), card: !!document.querySelector('[data-testid=recall-card]'), motion: window.__core.motion(), vis: document.visibilityState, idx: window.__core.idx(), tr: document.querySelector('.vstage')?.style.transform, fy: window.__core.forYou(), recall: window.__core.recall().open }));
      return ok;
    };
    const notes = () => page.evaluate(() => window.__core.notes());
    const nm = await page.evaluate(() => window.__core.moment());
    const idxBefore = await page.evaluate(() => window.__core.idx());
    const likedBefore = await page.evaluate((id) => window.__core.liked(id), nm.id);
    c.moreButtonOpensNote = await openSheet();
    c.moreButtonStaysOnMoment = (await page.evaluate(() => window.__core.idx())) === idxBefore;
    const chipsSeen = await page.evaluate(() => [...document.querySelectorAll('[data-testid^=note-chip-]')].map((x) => x.textContent));
    // Sechs Rückmeldungs-Chips, dazu Source und Topic (Entscheidung 20)
    c.noteEightChips = chipsSeen.join() === 'Already known,Not for me,Weak,Wrong,Bad cut,Mute speaker,Source,Topic' && !chipsSeen.includes('Great') && !chipsSeen.includes('Boring');
    c.noteTextAndDone = !!(await page.$('[data-testid=note-text]')) && (await page.textContent('[data-testid=note-done]')) === 'Done';
    c.noteNoSendButton = !(await page.$('[data-testid=note-send]')) && !(await page.$('text=Send'));
    // Das Blatt fährt beim Öffnen ein (skaliert): erst messen, wenn die Chips ihre Endgröße haben, sonst misst der Test mitten in der Bewegung
    await waitFor(page, () => { const e = [...document.querySelectorAll('[data-testid^=note-chip-]')]; return e.length > 0 && e.every((x) => { const q = x.getBoundingClientRect(); return q.height >= 56 && q.width >= 120; }); }, undefined, 2000);
    const chipBox = await page.evaluate(() => [...document.querySelectorAll('[data-testid^=note-chip-]')].map((e) => { const q = e.getBoundingClientRect(); return { w: q.width, h: q.height }; }));
    c.noteChipsLarge = chipBox.every((x) => x.h >= 56 && x.w >= 120);
    c.noteSheetOneLevel = (await page.evaluate(() => document.querySelectorAll('[data-testid=note-sheet]').length)) === 1;
    await page.screenshot({ path: `${out}/${name}-20-note-leer.png` });
    await page.fill('[data-testid=note-text]', 'typed only to test the keyboard keys: jjj kkk');
    c.noteTypingDoesNotNavigate = (await page.evaluate(() => window.__core.idx())) === idxBefore;
    await page.fill('[data-testid=note-text]', '');
    // Tipp auf Weak (früher Boring): speichert sofort, Bestätigungszeile am Blatt, nach etwa 0,9 s Blatt zu und nächster Moment, kein Toast, kein Browser, Herz unverändert
    const wWeak0 = await page.evaluate(() => JSON.parse(JSON.stringify(window.__core.weights())));
    await page.click('[data-testid="note-chip-Weak"]');
    c.noteConfirmLine = await waitFor(page, (t) => document.querySelector('[data-testid=note-confirm]')?.textContent === t && !!document.querySelector('[data-testid=note-sheet]'), `Less ${nm.channel}`);
    const wWeak = await page.evaluate(() => JSON.parse(JSON.stringify(window.__core.weights())));
    c.noteChipsLockedWhileConfirm = await page.evaluate(() => [...document.querySelectorAll('[data-testid^=note-chip-]')].every((b) => b.disabled));
    await page.screenshot({ path: `${out}/${name}-23-note-bestaetigung.png` });
    c.noteSheetClosed = await waitFor(page, () => !document.querySelector('[data-testid=note-sheet]'));
    c.noteGoesToNext = await waitFor(page, (i) => window.__core.idx() === i + 1, idxBefore);
    const n1 = await notes();
    c.noteSavedLocally = n1.length === 1 && n1[0].id === nm.id && n1[0].chips.join() === 'Weak' && n1[0].hook === nm.hook && n1[0].tab === 'Video' && /^[0-9a-f]{7,12}$|^dev$/.test(n1[0].commit) && n1[0].sent === undefined;
    c.noteWeakWeakensChannel = Math.abs((wWeak.channel[nm.channel] ?? 1) - 0.9 * (wWeak0.channel[nm.channel] ?? 1)) < 0.001 && (wWeak.topic[nm.topic] ?? 1) === (wWeak0.topic[nm.topic] ?? 1);
    c.noteWeakNoToastNoHeart = !(await page.evaluate(() => !!document.querySelector('.flash'))) && (await page.evaluate((id) => window.__core.liked(id), nm.id)) === likedBefore;
    c.noteNothingOpened = (await page.evaluate(() => window.__opened)).length === 0 && gh.length === 0;
    // Nur Text, dann Done: speichert den Text ohne Chip, schließt, nächster Moment
    await openSheet();
    const nm2 = await page.evaluate(() => window.__core.moment());
    const idx2 = await page.evaluate(() => window.__core.idx());
    await page.fill('[data-testid=note-text]', 'The cut is two seconds late & the "hook" repeats.');
    await page.screenshot({ path: `${out}/${name}-21-note-text.png` });
    await page.click('[data-testid=note-done]');
    c.noteDoneClosesAndNext = await waitFor(page, (i) => !document.querySelector('[data-testid=note-sheet]') && window.__core.idx() >= i + 1, idx2);
    const n2 = await notes();
    c.noteTextSaved = n2.length === 2 && n2[1].id === nm2.id && n2[1].chips.length === 0 && n2[1].text === 'The cut is two seconds late & the "hook" repeats.';
    // Tipp neben das Blatt: schließt ohne Notiz, bleibt auf dem Moment. Done ohne Text: keine Notiz.
    await openSheet();
    const idx3 = await page.evaluate(() => window.__core.idx()); // Stand bei offenem Blatt: im Zeitraffer kann der Moment davor schon zu Ende gewesen sein
    await page.click('[data-testid=note-sheet]', { position: { x: 20, y: 20 } });
    c.noteOutsideCancels = await waitFor(page, () => !document.querySelector('[data-testid=note-sheet]')) && (await notes()).length === 2 && (await page.evaluate(() => window.__core.idx())) === idx3;
    await openSheet();
    await page.click('[data-testid=note-done]');
    await page.waitForTimeout(300);
    c.noteEmptyDoneNoNote = (await notes()).length === 2 && !(await page.$('[data-testid=note-sheet]'));
    // Brief 16: Wisch nach rechts im ersten Reiter (kein voriger) und kurzer Zug nach links tun nichts, kein Blatt, Reiter bleibt Video
    await settled(page); await skipRecall(page, name, out);
    const formNow = () => page.evaluate(() => document.querySelector('[data-testid=form-switch] [aria-checked="true"] .head-name')?.textContent?.trim().toLowerCase());
    await page.mouse.move(vp.width * 0.3, vp.height * 0.45);
    await page.mouse.down();
    for (let i = 1; i <= 6; i++) await page.mouse.move(vp.width * (0.3 + 0.08 * i), vp.height * 0.45 + i);
    await page.mouse.up();
    await page.waitForTimeout(250);
    c.rightSwipeAtFirstTabStays = (await formNow()) === 'video';
    await page.mouse.move(vp.width * 0.6, vp.height * 0.45);
    await page.mouse.down();
    for (let i = 1; i <= 6; i++) await page.mouse.move(vp.width * (0.6 - (0.08 / 6) * i), vp.height * 0.45 + i);
    await page.mouse.up();
    await page.waitForTimeout(250);
    c.shortLeftSwipeDoesNothing = !(await page.$('[data-testid=note-sheet]')) && (await formNow()) === 'video';
    c.noteNoNetwork = gh.length === 0;

    // Ask (Entscheidung 18): Knopf oberhalb der Chips, öffnet claude.ai/new mit Prompt, zählt wie More, setzt askedAt, schließt das Blatt, keine Notiz
    {
      await page.evaluate(() => { window.__opened = []; });
      // Echtzeit-Uhr: im Zeitraffer endet der Moment zwischen dem Tipp auf More und dem Tipp auf Ask, Ask hielte dann einen schon beendeten Moment an (Brief 16: More per Knopf ist schneller als der Wisch davor)
      await page.evaluate(() => { window.__ytSlow = true; });
      const okAsk = await openSheet();
      const notesBefore = (await notes()).length;
      c.askButtonAboveChips = okAsk && (await page.evaluate(() => {
        const b = document.querySelector('[data-testid=note-ask]');
        const chips = document.querySelector('.note-chips:not(.note-playback)');
        return !!b && !!chips && b.textContent.trim() === 'Ask' && !!(b.compareDocumentPosition(chips) & Node.DOCUMENT_POSITION_FOLLOWING) && b.getBoundingClientRect().bottom <= chips.getBoundingClientRect().top + 1;
      }));
      const wBefore = await page.evaluate(() => JSON.stringify(window.__core.weights()));
      await page.click('[data-testid=note-ask]');
      c.askOpensClaude = await waitFor(page, () => window.__opened.length === 1);
      const op = await page.evaluate(() => window.__opened);
      const decoded = op.length ? decodeURIComponent(op[0].u.slice('https://claude.ai/new?q='.length)) : '';
      const num = /\nHook: Testmoment (\d+) /.exec(decoded)?.[1];
      const askId = num ? `test${num.padStart(7, '0')}:100` : '';
      r.askPrompt = decoded;
      c.askUrlHasHook = op.length === 1 && op[0].u.startsWith('https://claude.ai/new?q=') && !!num && decoded.startsWith('Core moment from Kanal ') && decoded.endsWith('\n\nMy question: ') && decoded.length < 1500 && op[0].t === '_blank';
      c.askUrlEncoded = op.length === 1 && !/[\s"<>]/.test(op[0].u) && op[0].u.includes('%0A');
      c.askClosesSheet = await waitFor(page, () => !document.querySelector('[data-testid=note-sheet]'));
      c.askSetsAskedAt = !!askId && (await page.evaluate((id) => window.__core.asked(id), askId)) > 0;
      c.askLearns = (await page.evaluate(() => JSON.stringify(window.__core.weights()))) !== wBefore;
      c.askNoHeartNoNote = !!askId && !(await page.evaluate((id) => window.__core.liked(id), askId)) && (await notes()).length === notesBefore;
      await page.waitForTimeout(300);
      c.askPausesMoment = (await page.evaluate(() => window.__core.state())) !== 1;
      // Die spätere Prüfung noteStillNoNetwork erwartet, dass bis dahin kein Fenster geöffnet wurde
      await page.evaluate(() => { window.__opened = []; });
    }

    // Alle Chips: Bestätigungszeile am Blatt (kein Toast), dann weiter, als Notiz gespeichert. Gewichte nach Entscheidung 38 (kleinste Einheit: Moment, Folge, Kanal je Tipp).
    const shot = async (label, n) => { await page.screenshot({ path: `${out}/${name}-${n}-chip-${label.replace(/ /g, '-')}.png` }); };
    const wNow = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__core.weights())));
    const flow = async (label, line) => {
      const opened = await openSheet();
      // Moment erst lesen, wenn das Blatt offen ist (die Abrufkarte davor kann den Moment weiterschalten)
      // Solange das Blatt offen ist, läuft die Uhr in Echtzeit: im Zeitraffer endet der Moment zwischen Lesen und Tipp und sein Ende-Signal (1,1) verfälscht den Vorher-Nachher-Vergleich
      await page.evaluate(() => { window.__ytSlow = true; });
      const m = await page.evaluate(() => window.__core.moment());
      const idx = await page.evaluate(() => window.__core.idx());
      const n0 = (await notes()).length;
      const w0 = await wNow();
      await page.click(`[data-testid="note-chip-${label}"]`);
      const shown = await waitFor(page, (t) => document.querySelector('[data-testid=note-confirm]')?.textContent === t, typeof line === 'function' ? line(m) : line);
      // Gewichte, solange das Blatt mit der Bestätigung offen ist: nur die Wirkung des Chips, noch kein Signal des nächsten Moments
      const w = await wNow();
      const noToast = await page.evaluate(() => !document.querySelector('.flash'));
      await shot(label, 24);
      const advanced = await waitFor(page, (i) => !document.querySelector('[data-testid=note-sheet]') && window.__core.idx() > i, idx);
      await page.evaluate(() => { window.__ytSlow = false; });
      const saved = (await notes()).length === n0 + 1 && (await notes()).at(-1).chips.join() === label && (await notes()).at(-1).id === m.id;
      await page.waitForTimeout(1000);
      return { m, w0, ok: opened && shown && noToast && advanced && saved, w, until: w.until ?? {} };
    };
    // Known ("Already known"): Moment weg (abgelehnt, gesehen), keine Gewichte
    let f = await flow('Already known', 'Marked known');
    c.knownViaChip = f.ok;
    c.knownNoWeights = JSON.stringify({ ...f.w, until: undefined }) === JSON.stringify({ ...f.w0, until: undefined });
    c.knownMomentGone = await page.evaluate((id) => window.__core.rejected(id) && window.__core.seen(id), f.m.id);
    // Wrong: nur die Notiz, keine Gewichte
    f = await flow('Wrong', 'Noted');
    c.wrongViaChip = f.ok;
    c.wrongNoWeights = JSON.stringify({ ...f.w, until: undefined }) === JSON.stringify({ ...f.w0, until: undefined });
    // Weak: Kanal mal 0,9 je Tipp, Thema bleibt
    f = await flow('Weak', (m) => `Less ${m.channel}`);
    c.weakViaChip = f.ok;
    c.weakChannel09 = Math.abs((f.w.channel[f.m.channel] ?? 1) - 0.9 * (f.w0.channel[f.m.channel] ?? 1)) < 0.001 || (f.w.channel[f.m.channel] ?? 1) <= 0.5 + 0.001;
    c.weakTopicKept = Math.abs((f.w.topic[f.m.topic] ?? 1) - (f.w0.topic[f.m.topic] ?? 1)) < 0.001;
    // Not for me: dieser Moment weg, die Folge 0,3 für 30 Tage (Ablauf als Zeitstempel), Thema höchstens 0,9, Kanal und Bereich bleiben
    f = await flow('Not for me', 'Less from this episode for 30 days');
    c.notForMeViaChip = f.ok;
    c.notForMeMomentGone = await page.evaluate((id) => window.__core.rejected(id) && window.__core.seen(id), f.m.id);
    c.notForMeEpisode03 = Math.abs((f.w.episode?.[f.m.videoId] ?? 1) - 0.3) < 0.001;
    c.notForMeTopic09 = (f.w.topic[f.m.topic] ?? 1) <= 0.9 + 0.001 && (f.w.topic[f.m.topic] ?? 1) >= Math.min(0.9, f.w0.topic[f.m.topic] ?? 1) - 0.001;
    c.notForMeChannelKept = Math.abs((f.w.channel[f.m.channel] ?? 1) - (f.w0.channel[f.m.channel] ?? 1)) < 0.001;
    c.notForMeAreaKept = (f.w.area[f.m.area] ?? 1) >= (f.w0.area[f.m.area] ?? 1) - 0.001;
    const uE = f.until[`e:${f.m.videoId}`];
    c.notForMeExpiry30Days = !!uE && Math.abs((uE.at - Date.parse('2026-10-23T12:00:00')) / 86400000 - 30) < 1.5 && uE.back <= 1;
    // Mute speaker: Zeile "<Sprecher> muted", Kanal verschwindet aus der Warteschlange, kein Toast
    c.muteViaChip = await openSheet();
    const idxM = await page.evaluate(() => window.__core.idx());
    const mutedMoment = await page.evaluate(() => window.__core.moment());
    await page.click('[data-testid="note-chip-Mute speaker"]');
    c.muteLine = await waitFor(page, (t) => /^.+ muted, \d+ moments?$/.test(document.querySelector('[data-testid=note-confirm]')?.textContent ?? '') && document.querySelector('[data-testid=note-confirm]').textContent.startsWith(t), mutedMoment.channel);
    c.muteUndoChip = !!(await page.$('[data-testid=note-undo]'));
    c.mutedChannelNow = await page.evaluate((ch) => window.__core.muted(ch), mutedMoment.channel);
    c.muteNoToast = await page.evaluate(() => !document.querySelector('.flash'));
    // Die Zeile mit dem Undo-Chip steht 5 s, dann schließt das Blatt und der Feed geht weiter
    c.muteAdvanced = await waitFor(page, (i) => !document.querySelector('[data-testid=note-sheet]') && window.__core.idx() > i, idxM, 12000);
    c.muteSaved = (await notes()).at(-1).chips.join() === 'Mute speaker' && (await notes()).at(-1).id === mutedMoment.id;
    c.noteStillNoNetwork = gh.length === 0 && (await page.evaluate(() => window.__opened)).length === 0;
    r.notesCount = (await notes()).length;
    await page.waitForTimeout(1000);
    await skipRecall(page, name, out);

    // Endscreen-Schutz: über jedem Player, der nicht gerade abspielt (also auch nach ENDED), liegt das Vorschaubild
    let checksDone = 0, violations = 0, endedSeen = 0;
    const t0 = Date.now();
    while (Date.now() - t0 < 4000) {
      await skipRecall(page, name, out);
      const res = await page.evaluate(() => {
        const st = window.__core.slots();
        const dom = [...document.querySelectorAll('.vslot')];
        const qlen = window.__core.queue().length;
        // Ein Slot hinter dem Ende der Warteschlange (Pool aufgebraucht) hat keinen Moment und ist leer und verborgen
        return st.map((x, i) => ({ index: x.index, st: x.st, current: dom[i]?.getAttribute('aria-hidden') === 'false', poster: (() => { const p = dom[i]?.querySelector('.vposter'); return !!p && getComputedStyle(p).visibility !== 'hidden'; })() })).filter((x) => x.index < qlen);
      });
      for (const x of res) {
        checksDone++;
        if (x.st === 0) endedSeen++;
        if ((x.st !== 1 || !x.current) && !x.poster) violations++;
      }
      await page.waitForTimeout(40);
    }
    c.posterWheneverNotPlaying = violations === 0 && checksDone > 0;
    r.posterCheck = { checksDone, violations, endedSeen };
    // Alle Zustände (Auftrag Max 29.10.2026): ENDED, PAUSED, BUFFERING, CUED und UNSTARTED werden an jedem Slot erzwungen, auch an den
    // vorgeladenen Nachbarn. Das Vorschaubild muss sichtbar sein, ohne Zoom (16:9 in Bildschirmbreite) und über dem ganzen Bildbereich des IFrames.
    // Nur bei PLAYING des aktuellen Moments ist der IFrame sichtbar.
    await skipRecall(page, name, out);
    // Echtzeit statt Zeitraffer: im Zeitraffer endet der aktuelle Moment während der erzwungenen Zustände, der Feed blättert weiter und eine Abrufkarte
    // hält jedes PLAYING an (Brief 23: so gesehen in WebKit, cur:poster bei PLAYING). Ein frischer Moment, damit keiner kurz vor seinem Ende steht.
    await page.evaluate(() => { window.__ytSlow = true; window.__core.next(); });
    await page.waitForTimeout(600);
    await skipRecall(page, name, out);
    // Nur YouTube-Momente haben einen IFrame unter dem Vorschaubild: zu einer Stelle blättern, an der der aktuelle Moment und beide Nachbarn YouTube sind
    for (let k = 0; k < 40; k++) {
      // Keine Abrufkarte und keine For-you-Karte: über einer Karte hält der Feed jedes PLAYING an, die erzwungenen Zustände unten wären dann nicht aussagekräftig
      const ok = await page.evaluate(() => { const sl = [...document.querySelectorAll('.vslot')].filter((x) => x.querySelector('.vframe')); return !window.__core.forYou() && !document.querySelector('[data-testid=recall-card]') && sl.length >= 3 && sl.every((x) => !!x.querySelector('.vposter') && !x.querySelector('.vaudio')); });
      if (ok) break;
      await page.evaluate(() => window.__core.next());
      await page.waitForTimeout(500);
      await skipRecall(page, name, out);
    }
    await page.waitForTimeout(400);
    await skipRecall(page, name, out);
    const poster = (st) => page.evaluate(() => [...document.querySelectorAll('.vslot')].map((sl) => {
      const bw = document.querySelector('.vfeed[data-phone]') ? innerWidth : Math.min(innerWidth - 32, 640); // Runde 45: Handy-Ansicht, Player randlos über die volle Breite
      const p = sl.querySelector('.vposter'); const host = sl.querySelector('.vframe > div'); const pr = p?.getBoundingClientRect(); const hr = host?.getBoundingClientRect();
      const vis = !!p && getComputedStyle(p).visibility !== 'hidden' && getComputedStyle(p).display !== 'none' && +getComputedStyle(p).opacity > 0;
      return { rects: { p: pr && [pr.left, pr.top, pr.width, pr.height].map(Math.round), h: hr && [hr.left, hr.top, hr.width, hr.height].map(Math.round), iw: innerWidth }, current: sl.getAttribute('aria-hidden') === 'false', vis, live: sl.hasAttribute('data-live'), covers: !!pr && (!hr || (pr.left <= hr.left + 0.5 && pr.right >= hr.right - 0.5 && pr.top <= hr.top + 0.5 && pr.bottom >= hr.bottom - 0.5)), noZoom: !!pr && Math.abs(pr.width - bw) < 1.5 && Math.abs(pr.height - (bw * 9) / 16) < 1.5 };
    }));
    // ENDED am aktuellen Slot blättert weiter (finish), also wird er dort von der Schleife oben abgedeckt (endedSeen) und hier nur an den Nachbarn erzwungen
    const force = (st) => page.evaluate((s) => { for (const sl of document.querySelectorAll('.vslot')) if (s !== 0 || sl.getAttribute('aria-hidden') !== 'false') sl.querySelector('.vframe > div')?.firstChild?.__player?.__force(s); }, st);
    const posterRuns = {};
    r.posterState = await page.evaluate(() => ({ idx: window.__core.idx(), qlen: window.__core.queue().length, end: !!document.querySelector('.vend'), recall: !!document.querySelector('[data-testid=recall-card]'), forYou: !!window.__core.forYou(), text: !!document.querySelector('[data-testid=text-view]'), url: location.href, cls: document.querySelector('.vfeed')?.className }));
    r.posterDom = await page.evaluate(() => [...document.querySelectorAll('.vslot')].map((sl) => sl.outerHTML.slice(0, 700)));
    let posterBad = 0;
    for (const [label, st] of [['unstarted', -1], ['ended', 0], ['paused', 2], ['buffering', 3], ['cued', 5]]) {
      // Der soundGuard der App startet einen stehenden aktuellen Moment von selbst neu: trifft das genau in die 60 ms, noch einmal erzwingen
      let res = [];
      for (let k = 0; k < 8; k++) {
        await force(st);
        await page.waitForTimeout(k === 0 ? 60 : 150);
        res = await poster(st);
        if (res.every((x) => x.vis && x.covers && x.noZoom && !(x.live && st !== 1))) break;
      }
      if (st === 3) r.posterRects = res.map((x) => x.rects);
      posterRuns[label] = res.map((x) => `${x.current ? 'cur' : 'nb'}:${x.vis ? 'poster' : 'KEIN-POSTER'}${x.covers && x.noZoom ? '' : ':GEOMETRIE'}`);
      for (const x of res) if (!x.vis || !x.covers || !x.noZoom || (x.live && st !== 1)) posterBad++;
    }
    // PLAYING am aktuellen Slot: Poster weg, IFrame sichtbar. Nachbarn bleiben unter dem Poster.
    let playingRes = [];
    for (let k = 0; k < 8; k++) {
      await page.evaluate(() => { const sl = [...document.querySelectorAll('.vslot')].find((x) => x.getAttribute('aria-hidden') === 'false'); sl?.querySelector('.vframe > div')?.firstChild?.__player?.__force(1); });
      await page.waitForTimeout(k === 0 ? 60 : 150);
      playingRes = await poster(1);
      const cp = playingRes.find((x) => x.current);
      if (cp && !cp.vis && playingRes.filter((x) => !x.current).every((x) => x.vis)) break;
    }
    const curP = playingRes.find((x) => x.current);
    posterRuns.playing = playingRes.map((x) => `${x.current ? 'cur' : 'nb'}:${x.vis ? 'poster' : 'ohne-Poster'}`);
    c.posterAllStates = posterBad === 0 && !!curP && !curP.vis && playingRes.filter((x) => !x.current).every((x) => x.vis);
    r.posterAllStates = posterRuns;
    // Befehle, die das Spielen beenden, nehmen das Poster-Freigabe-Attribut sofort weg (kein Warten auf den Zustandswechsel des IFrames)
    const sync = await page.evaluate(() => {
      const sl = [...document.querySelectorAll('.vslot')].find((x) => x.getAttribute('aria-hidden') === 'false');
      const pl = sl?.querySelector('.vframe > div')?.firstChild?.__player;
      if (!sl || !pl) return null;
      const out = {};
      for (const k of ['pauseVideo', 'cueVideoById']) { // loadVideoById spielt im Nachbau sofort (PLAYING), also ist das Poster dort zu Recht weg
        pl.__force(1);
        out[k] = sl.hasAttribute('data-live');
        const had = out[k];
        if (k === 'pauseVideo') pl.pauseVideo(); else pl[k]({ videoId: 'syncvid0001', startSeconds: 0 });
        out[k] = { vorher: had, nachherSofort: sl.hasAttribute('data-live') };
      }
      return out;
    });
    c.posterDropsSynchronously = !!sync && Object.values(sync).every((x) => x.vorher === true && x.nachherSofort === false);
    r.posterSync = sync;
    await page.evaluate(() => { window.__ytSlow = false; });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${out}/${name}-3-nach-ende.png` });

    // Punkt 1: Wisch bis erstes Bild wird gemessen, gepufferte Momente unter 300 ms (Nachbau-Player, echte Werte nur auf dem Gerät)
    const lat = await page.evaluate(() => window.__core.latency());
    const buf = lat.map((x, i) => ({ ...x, ms: i === cardLatIdx ? Math.max(0, x.ms - cardDwell) : x.ms })).filter((x) => x.buffered).map((x) => x.ms).sort((a, b) => a - b);
    r.latency = { cardDwell, n: lat.length, buffered: buf.length, median: buf[Math.floor((buf.length - 1) / 2)] ?? null };
    c.latencyMeasured = lat.length >= 3 && buf.length >= 1;
    c.bufferedUnder300 = buf.length > 0 && r.latency.median < 300;
    c.latencyInDiag = (await page.evaluate(() => window.__core.diag())).some((x) => x.startsWith('first-frame'));
    // In den Einstellungen sichtbar
    await skipRecall(page, name, out);
    await page.keyboard.press(' ');
    await navTo(page, 'Settings');
    await page.locator('[data-testid=unlock-device]').scrollIntoViewIfNeeded();
    await page.click('text=Show QR code');
    c.unlockQr = await waitFor(page, () => !!document.querySelector('[data-testid=unlock-qr] svg'));
    c.keyBackupsBoth = await waitFor(page, () => /IndexedDB yes .* offline cache yes/.test(document.querySelector('[data-testid=key-backups]')?.textContent ?? ''));
    await page.screenshot({ path: `${out}/${name}-8-geraet-freischalten.png` });
    c.speedOptions = await page.evaluate(() => [...document.querySelectorAll('[data-testid=speed] option')].map((o) => o.value).join(',') === '1,1.5,2');
    c.tapInSettings = await waitFor(page, () => /Median \d+ ms/.test(document.querySelector('[data-testid=tap-reaction]')?.textContent ?? ''));
    c.latencyInSettings = await waitFor(page, () => /Preloaded: median \d+ ms/.test(document.querySelector('[data-testid=latency]')?.textContent ?? ''));
    await page.locator('[data-testid=latency]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${out}/${name}-5-einstellungen.png` });
    await navTo(page, 'Feed');

    // Simulierter Sonntag: kein Wochenrückblick mehr, Feed startet direkt.
    // Erste Seite schließen: zwei offene Tabs würden sich gegenseitig den gespeicherten Zustand überschreiben.
    await page.waitForTimeout(500);
    await page.close();
    const p2 = await ctx.newPage();
    await p2.goto(url + '?now=2026-10-25');
    // Alter Wochenrückblick abgeschafft (Max 01.11., fundament Ergänzung 12): sonntags kommt direkt der Feed, keine Liste zum Abhaken
    c.feedAfterReview = await waitFor(p2, () => !!window.__core?.moment());
    c.noWeeklyReview = !(await p2.$('[data-testid="weekly-review"]'));
    // Erstes Öffnen an einem neuen Tag mit ungesendeten Notizen (23.10.): Zeile "N notes, send?", ein Tipp öffnet ein einziges Issue mit allen Notizen
    const allNotes = await p2.evaluate(() => window.__core.notes());
    c.notesUnsentBefore = allNotes.length === r.notesCount && allNotes.every((x) => x.sent === undefined);
    c.promptLine = await waitFor(p2, (t) => document.querySelector('[data-testid=notes-prompt]')?.textContent === t, `${allNotes.length} notes, send?`);
    await p2.screenshot({ path: `${out}/${name}-22-notes-send.png` });
    // Issue 49 (Brief 18): die Zeile liegt im Video-Reiter nie über dem Bild, und als Tippziel in den unteren 65 Prozent (Entscheidung 54)
    r.promptPos = await p2.evaluate(() => {
      const n = document.querySelector('[data-testid=notes-prompt]');
      const card = document.querySelector('.vslot[aria-hidden=false] .vframe > div');
      if (!n) return null;
      const a = n.getBoundingClientRect();
      const b = card?.getBoundingClientRect();
      const overlap = !!b && Math.min(a.right, b.right) > Math.max(a.left, b.left) && Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top);
      return { form: document.querySelector('.vfeed')?.dataset.form, top: Math.round(a.top), H: innerHeight, card: !!b, overlap };
    });
    c.promptNotOverVideo = !!r.promptPos && r.promptPos.form === 'video' && r.promptPos.card && !r.promptPos.overlap;
    c.promptInThumbZone = !!r.promptPos && r.promptPos.top >= r.promptPos.H * 0.35;
    await p2.evaluate(() => { window.__opened = []; window.open = (u, t, f) => { window.__opened.push({ u, t, f }); return null; }; });
    await p2.click('[data-testid=notes-prompt]');
    const opN = await p2.evaluate(() => window.__opened);
    const uN = opN[0] ? new URL(opN[0].u) : null;
    c.promptOneIssue = opN.length === 1 && !!uN && uN.origin + uN.pathname === 'https://github.com/amrsaad/core-content/issues/new' && opN[0].t === '_blank' && uN.searchParams.get('labels') === 'feedback';
    const bodyN = uN?.searchParams.get('body') ?? '';
    r.notesIssueBody = bodyN;
    const lines = bodyN.split('\n');
    const momentsN = new Set(allNotes.map((x) => x.id));
    c.issueTable = lines[0] === '| Moment | Hook | Chips | Text | Tab | App |' && lines.length === 2 + momentsN.size;
    // Landet der Feed bei einem späteren Chip noch einmal auf demselben Moment (gesehen zählt erst am Ende), führt die App dessen Notiz zu einer Zeile zusammen: dann prüft die Zeile Chip und Text einzeln
    const distinctN = new Set([nm.id, nm2.id, mutedMoment.id]).size === 3;
    c.issueRowsHaveAllFields = [[nm, 'Weak', '-'], [nm2, '-', 'The cut is two seconds late & the "hook" repeats.'], [mutedMoment, 'Mute speaker', '-']].every(([m, chipsCell, textCell]) =>
      lines.some((l) => /\| ([0-9a-f]{7,12}|dev) \|$/.test(l) && (distinctN ? l.startsWith(`| ${m.id} | ${m.hook} | ${chipsCell} | ${textCell} | Video | `) : l.startsWith(`| ${m.id} | ${m.hook} | `) && (chipsCell === '-' || l.includes(chipsCell)) && (textCell === '-' || l.includes(textCell)) && l.includes('| Video | '))));
    c.issueTitleCount = (uN?.searchParams.get('title') ?? '') === `Core feedback 2026-10-25, ${momentsN.size} moments`;
    c.promptMarksSent = await waitFor(p2, () => window.__core.notes().every((x) => typeof x.sent === 'number') && !document.querySelector('[data-testid=notes-prompt]'));
    // Nach dem Senden: neue Notiz bleibt ungesendet, und am selben Tag kommt die Zeile nicht noch einmal
    // Langsame Uhr, sonst endet der Moment zwischen den beiden Messungen und sein Signal ändert die Gewichte (das Chip-Ergebnis wäre dann nicht gemeint)
    await p2.evaluate(() => { window.__ytSlow = true; window.__core.openNote(); });
    const wG0 = await p2.evaluate(() => JSON.stringify(window.__core.weights()));
    await p2.click('[data-testid="note-chip-Bad cut"]');
    // Bad cut lernt nichts: Zeile "Noted", Gewichte unverändert
    c.badCutNoted = await waitFor(p2, () => document.querySelector('[data-testid=note-confirm]')?.textContent === 'Noted');
    const wG1 = await p2.evaluate(() => JSON.stringify(window.__core.weights()));
    c.badCutLearnsNothing = wG1 === wG0;
    if (!c.badCutLearnsNothing) r.badCutWeights = { before: wG0.slice(0, 1500), after: wG1.slice(0, 1500) };
    // Zustand wird verzögert gespeichert (250 ms bis 1 s nach der Änderung, während eines Wischs später): warten, bis IndexedDB dieselben Notizen hält wie der Speicher.
    // Ein Schließen davor verliert die letzte Änderung (WebKit meldet pagehide beim Schließen nicht zuverlässig).
    for (let q = 0; q < 40; q++) {
      const same = await p2.evaluate(() => new Promise((res) => { const rq = indexedDB.open('core'); rq.onerror = () => res(false); rq.onsuccess = () => { try { const g = rq.result.transaction('kv').objectStore('kv').get('state'); g.onsuccess = () => res(JSON.stringify(g.result?.feedbackNotes ?? []) === JSON.stringify(window.__core.notes())); g.onerror = () => res(false); } catch { res(false); } }; }));
      if (same) break;
      await p2.waitForTimeout(250);
    }
    c.newNoteUnsent = await p2.evaluate(() => window.__core.notes().filter((x) => x.sent === undefined).length === 1);
    // Source und Topic (Entscheidung 20): Chip öffnet ein Textfeld, Add legt die Notiz mit Präfix an, Bestätigungszeile wie bei den anderen Chips,
    // der Feed bleibt auf dem Moment. Beim Senden geht zuerst das Sammel-Issue, danach je ein eigenes Issue mit Label source bzw. topic.
    // Langsame Uhr, damit der Moment nicht während der Prüfung endet. Eine offene Für-dich-Karte wird geschlossen, sie hindert das Blatt am Öffnen.
    await p2.evaluate(() => { window.__ytSlow = true; });
    for (let q = 0; q < 6; q++) {
      if (await p2.evaluate(() => !!window.__core.forYou())) await p2.click('[data-testid="foryou"]');
      if (await waitFor(p2, () => !window.__core.forYou() && !document.querySelector('[data-testid=note-sheet]'), undefined, 1500)) break;
    }
    // Ruhe abwarten: Stand und Für-dich-Karte 1,5 s unverändert, sonst läuft noch ein Übergang
    for (let q = 0; q < 8; q++) {
      const s0 = await p2.evaluate(() => `${window.__core.idx()}|${!!window.__core.forYou()}|${!!document.querySelector('[data-testid=note-sheet]')}`);
      await p2.waitForTimeout(1500);
      const s1 = await p2.evaluate(() => `${window.__core.idx()}|${!!window.__core.forYou()}|${!!document.querySelector('[data-testid=note-sheet]')}`);
      if (s0 === s1 && s1.endsWith('|false|false')) break;
      if (s1.includes('|true|')) await p2.click('[data-testid="foryou"]').catch(() => {});
    }
    const nS0 = await p2.evaluate(() => window.__core.notes().length);
    await p2.evaluate(() => window.__core.openNote());
    await waitFor(p2, () => !!document.querySelector('[data-testid=note-sheet]'));
    const idxS = await p2.evaluate(() => window.__core.idx()); // Stand bei offenem Blatt
    await p2.click('[data-testid="note-chip-Source"]');
    c.sourceInputOpens = await waitFor(p2, () => !!document.querySelector('[data-testid=note-input]') && !document.querySelector('[data-testid="note-chip-Weak"]'));
    c.sourceLabelAndHint = await p2.evaluate(() => document.querySelector('[data-testid=note-input-label]')?.textContent === 'Source: link or name' && document.querySelector('[data-testid=note-input]').placeholder === 'Link or name');
    c.sourceAddNeedsText = await p2.evaluate(() => document.querySelector('[data-testid=note-input-send]').disabled === true);
    await p2.fill('[data-testid=note-input]', 'https://example.org/eyes-podcast');
    await p2.screenshot({ path: `${out}/${name}-23-source-input.png` });
    await p2.click('[data-testid=note-input-send]');
    c.sourceConfirmLine = await waitFor(p2, () => document.querySelector('[data-testid=note-confirm]')?.textContent === 'Source noted' && !!document.querySelector('[data-testid=note-sheet]'));
    c.sourceSheetCloses = await waitFor(p2, () => !document.querySelector('[data-testid=note-sheet]'));
    c.sourceStaysOnMoment = (await p2.evaluate(() => window.__core.idx())) === idxS;
    const nSrc = await p2.evaluate(() => window.__core.notes());
    c.sourceNoteSaved = nSrc.length === nS0 + 1 && nSrc[nSrc.length - 1].text === 'source: https://example.org/eyes-podcast' && nSrc[nSrc.length - 1].chips.length === 0 && nSrc[nSrc.length - 1].sent === undefined;
    // Back kehrt zu den Chips zurück und speichert nichts
    await p2.evaluate(() => window.__core.openNote());
    await waitFor(p2, () => !!document.querySelector('[data-testid=note-sheet]'));
    await p2.click('[data-testid="note-chip-Topic"]');
    await waitFor(p2, () => !!document.querySelector('[data-testid=note-input]'));
    c.topicLabel = await p2.evaluate(() => document.querySelector('[data-testid=note-input-label]')?.textContent === 'Topic');
    await p2.fill('[data-testid=note-input]', 'draft that is never saved');
    await p2.click('[data-testid=note-input-back]');
    c.sourceBackShowsChips = await waitFor(p2, () => !document.querySelector('[data-testid=note-input]') && !!document.querySelector('[data-testid="note-chip-Weak"]')) && (await p2.evaluate(() => window.__core.notes().length)) === nS0 + 1;
    // Topic mit Enter
    await p2.click('[data-testid="note-chip-Topic"]');
    await waitFor(p2, () => !!document.querySelector('[data-testid=note-input]'));
    c.topicInputEmptyAfterBack = (await p2.inputValue('[data-testid=note-input]')) === '';
    await p2.fill('[data-testid=note-input]', 'IOL calculation after SMILE');
    await p2.press('[data-testid=note-input]', 'Enter');
    c.topicConfirmLine = await waitFor(p2, () => document.querySelector('[data-testid=note-confirm]')?.textContent === 'Topic noted');
    await waitFor(p2, () => !document.querySelector('[data-testid=note-sheet]'));
    const nTop = await p2.evaluate(() => window.__core.notes());
    c.topicNoteSaved = nTop.length === nS0 + 2 && nTop[nTop.length - 1].text === 'topic: IOL calculation after SMILE' && nTop[nTop.length - 1].chips.length === 0;
    // Senden: drei ungesendete Notizen (Bad cut, Source, Topic). Ein Tipp öffnet ein Issue, die Zeile bleibt, bis alles gesendet ist.
    await p2.evaluate(() => { window.__opened = []; });
    c.sendLineThree = await waitFor(p2, () => document.querySelector('[data-testid=notes-prompt]')?.textContent === '3 notes, send?');
    await p2.click('[data-testid=notes-prompt]');
    const o1 = await p2.evaluate(() => window.__opened);
    const q1 = o1[0] ? new URL(o1[0].u).searchParams : null;
    c.sendFirstIsFeedback = o1.length === 1 && q1?.get('labels') === 'feedback' && (q1.get('body') ?? '').includes('Bad cut') && !(q1.get('body') ?? '').includes('source:') && !(q1.get('body') ?? '').includes('topic:');
    c.sendLineStays = await waitFor(p2, () => document.querySelector('[data-testid=notes-prompt]')?.textContent === '2 notes, send?');
    await p2.click('[data-testid=notes-prompt]');
    const o2 = await p2.evaluate(() => window.__opened);
    const q2 = o2[1] ? new URL(o2[1].u).searchParams : null;
    c.sendSecondIsSource = o2.length === 2 && q2?.get('labels') === 'source' && q2.get('title') === 'source: https://example.org/eyes-podcast' && (q2.get('body') ?? '').startsWith('https://example.org/eyes-podcast\n\nHeard in: ') && o2[1].t === '_blank';
    c.sendLineOneLeft = await waitFor(p2, () => document.querySelector('[data-testid=notes-prompt]')?.textContent === '1 note, send?');
    c.sendSplitMarksSent = await p2.evaluate(() => { const n = window.__core.notes(); return n.filter((x) => x.sent === undefined).length === 1 && n.find((x) => x.sent === undefined).text === 'topic: IOL calculation after SMILE'; });
    // Der Zustand wird verzögert gespeichert: warten, bis IndexedDB dieselben Notizen hält wie der Speicher
    for (let q = 0; q < 40; q++) {
      const same = await p2.evaluate(() => new Promise((res) => { const rq = indexedDB.open('core'); rq.onerror = () => res(false); rq.onsuccess = () => { try { const g = rq.result.transaction('kv').objectStore('kv').get('state'); g.onsuccess = () => res(JSON.stringify(g.result?.feedbackNotes ?? []) === JSON.stringify(window.__core.notes())); g.onerror = () => res(false); } catch { res(false); } }; }));
      if (same) break;
      await p2.waitForTimeout(250);
    }
    const notesP2 = await p2.evaluate(() => JSON.stringify(window.__core.notes()));
    await p2.close();
    const p3 = await ctx.newPage();
    await p3.goto(url + '?now=2026-10-25');
    c.reviewOnlyOnce = await waitFor(p3, () => !!window.__core?.moment()) && !(await p3.$('[data-testid="weekly-review"]'));
    await p3.waitForTimeout(500);
    r.promptDbg = { prompt: !!(await p3.$('[data-testid=notes-prompt]')), notes: await p3.evaluate(() => JSON.stringify(window.__core.notes())) };
    // Am selben Tag kommt die Zeile nicht noch einmal, und der gespeicherte Stand der Notizen ist genau der von eben (landet die neue Chip-Notiz auf einem Moment mit gesendeter Notiz, wird sie dort zusammengeführt, darum kein fester Zähler)
    r.promptDbg.notesP2 = notesP2;
    c.promptOncePerDay = !r.promptDbg.prompt && r.promptDbg.notes === notesP2;
    // Nächster Sonntag: ohne Wochenrückblick (Ergänzung 12), Feed startet direkt
    await p3.close();
    const p5 = await ctx.newPage();
    // Echtzeit-Uhr: im Zeitraffer enden die Momente hinter den Einstellungen und ihre Signale verändern die Gewichte, die die Karte zeigt
    await p5.addInitScript(() => { window.__ytSlow = true; });
    await p5.goto(url + '?now=2026-11-01');
    c.skipWorks = await waitFor(p5, () => !!window.__core?.moment());
    c.noPrevPlan = !(await p5.$('[data-testid=prev-plan]'));
    // Karte "What Core learned" (App-Zeit 1.11.): Zeilen mit Gewicht und Pfeil, laufende Fristen, Reset mit Rückfrage
    await navTo(p5, 'Settings');
    await p5.locator('[data-testid=learned-card]').scrollIntoViewIfNeeded();
    const cardRows = async (pg) => pg.evaluate(() => ({
      empty: !!document.querySelector('[data-testid=learned-empty]'),
      lists: Object.fromEntries(['channel-up', 'channel-down', 'topic-up', 'topic-down'].map((id) => [id, [...document.querySelectorAll(`[data-testid=learned-${id}] [data-testid=learned-row]`)].map((r) => ({ text: r.textContent, w: Number(r.querySelector('[data-weight]').dataset.weight) }))])),
    }));
    const k1 = await cardRows(p5);
    c.cardShown = !!(await p5.$('[data-testid=learned-card]')) && /What Core learned/.test(await p5.textContent('[data-testid=learned-card]'));
    c.cardMax5 = Object.values(k1.lists).every((l) => l.length <= 5);
    c.cardArrows = Object.entries(k1.lists).every(([id, l]) => l.every((x) => (id.endsWith('up') ? x.w > 1 && x.text.includes('↑') : x.w < 1 && x.text.includes('↓') && /\d\.\d\d ↓/.test(x.text))));
    c.cardSortedDown = Object.entries(k1.lists).every(([id, l]) => l.every((x, i) => i === 0 || (id.endsWith('up') ? l[i - 1].w >= x.w : l[i - 1].w <= x.w)));
    c.cardHasLessRows = k1.lists['channel-down'].length > 0 && k1.lists['topic-down'].length > 0;
    // Entscheidung 38: Feedback sperrt kein Thema mehr. Die Karte zeigt kein Thema unter 0,5, auch nicht als Rest alter Gewichte (Migration hebt sie auf 0,8).
    c.cardTopicNeverBlocked = [...k1.lists['topic-up'], ...k1.lists['topic-down']].every((x) => x.w >= 0.5);
    // Gesperrt werden nur Folge (e:) und Unterthema (s:), mit Frist. Die Karte zeigt sie nicht, sie stehen in den Gewichten.
    const wCard = await p5.evaluate(() => JSON.parse(JSON.stringify(window.__core.weights())));
    const nowCard = Date.parse('2026-11-01T12:00:00');
    c.cardEpisodeBlocked = [['episode', 'e'], ['subtopic', 's']].some(([fam, pre]) => Object.entries(wCard[fam] ?? {}).some(([key, v]) => v < 0.5 && (wCard.until?.[`${pre}:${key}`]?.at ?? 0) > nowCard));
    await p5.screenshot({ path: `${out}/${name}-25-learned-card.png` });
    // Reset learning fragt nach. Abbrechen ändert nichts.
    await p5.click('[data-testid=reset-learning]');
    c.resetAsks = await waitFor(p5, () => !!document.querySelector('[data-testid=reset-ask]'));
    await p5.screenshot({ path: `${out}/${name}-26-reset-ask.png` });
    await p5.click('[data-testid=reset-cancel]');
    await waitFor(p5, () => !document.querySelector('[data-testid=reset-ask]'));
    c.resetCancelKeeps = !(await p5.$('[data-testid=reset-ask]')) && JSON.stringify(await cardRows(p5)) === JSON.stringify(k1);
    // Frist abgelaufen (App-Zeit 30 Tage später): das Thema ist wieder auf dem Gewicht davor, ohne dass etwas läuft.
    // Erste Seite zuerst schließen: zwei offene Tabs würden sich gegenseitig den gespeicherten Zustand überschreiben.
    await p5.waitForTimeout(500);
    await p5.close();
    const pCard = await ctx.newPage();
    await pCard.goto(url + '?now=2026-12-05');
    await waitFor(pCard, () => !!window.__core?.moment());
    await skipRecall(pCard, name, out);
    await navTo(pCard, 'Settings');
    await pCard.locator('[data-testid=learned-card]').scrollIntoViewIfNeeded();
    const k7 = await cardRows(pCard);
    c.cardExpiryLifted = !k7.lists['topic-down'].some((x) => x.w === 0.2) && !k7.lists['channel-down'].some((x) => x.w === 0.2) && !/until/.test(await pCard.textContent('[data-testid=learned-card]'));
    await pCard.screenshot({ path: `${out}/${name}-27-learned-nach-ablauf.png` });
    await pCard.click('[data-testid=reset-learning]');
    await pCard.click('[data-testid=reset-confirm]');
    c.resetEmpties = await waitFor(pCard, () => !!document.querySelector('[data-testid=learned-empty]'));
    c.resetClearsWeights = await pCard.evaluate(() => { const w = window.__core?.weights?.(); return !w || (Object.keys(w.area).length + Object.keys(w.channel).length + Object.keys(w.topic).length === 0 && !w.until); });
    await pCard.screenshot({ path: `${out}/${name}-28-learned-reset.png` });
    await pCard.waitForTimeout(800);
    await pCard.close();
    // Leerer Filter: eine Zeile statt leerem Feed, Schalter bleibt bedienbar
    // Eigener Kontext: im geteilten wären je nach Verlauf der Abschnitte davor schon fast alle Momente gesehen
    // Skip: Kanal und Thema mal 0,97 (Entscheidung 38). Alle Momente des Pools haben eigene Folgen, darum trifft der zweite Skip nur wieder mal 0,97.
    const fs = await freshPage(browser, url, k, poolSolo, '?now=2026-10-23');
    const ps = fs.pg;
    c.soloFeed = await waitFor(ps, () => !!window.__core?.moment());
    const skipNow = async () => {
      await skipRecall(ps, name, out);
      await ps.waitForTimeout(150);
      const i0 = await ps.evaluate(() => window.__core.idx());
      const w0 = await ps.evaluate(() => JSON.stringify(window.__core.weights()));
      await ps.evaluate(() => { window.__core.markStart(); window.__core.next(); });
      await waitFor(ps, (i) => window.__core.idx() > i, i0);
      // Runde 90b: idx() liest einen Ref (steht sofort), weights() den gerenderten Zustand (steht erst nach dem nächsten Render). Darum hier auf die geänderten Gewichte warten, die Werte selbst prüft der Test unverändert.
      await waitFor(ps, (b) => JSON.stringify(window.__core.weights()) !== b, w0, 2000);
      return ps.evaluate(() => ({ w: JSON.parse(JSON.stringify(window.__core.weights())), taps: JSON.parse(JSON.stringify(window.__core.taps())) }));
    };
    const s1 = await skipNow();
    r.soloFirstSkipDbg = JSON.stringify(s1.w).slice(0, 400);
    c.soloFirstSkip = Math.abs((s1.w.channel['Kanal solo'] ?? 1) - 0.97) < 0.001 && Math.abs((s1.w.topic.augen ?? 1) - 0.97) < 0.001 && !s1.w.until && Object.keys(s1.w.area).length === 0;
    const s2 = await skipNow();
    c.soloSecondSkipMild = Math.abs((s2.w.channel['Kanal solo'] ?? 1) - 0.97 * 0.97) < 0.001 && !s2.w.until && !s2.w.episode;
    c.soloSkipCounted = Object.keys(s2.taps).filter((x) => x.startsWith('k:')).length >= 1;
    await ps.screenshot({ path: `${out}/${name}-29-zweiter-skip.png` });
    await ps.waitForTimeout(800);
    await ps.close();
    await fs.cx.close();
    const f6 = await freshPage(browser, url, k, poolVideoOnly, '?now=2026-10-23');
    const p6 = f6.pg;
    c.p6Feed = await waitFor(p6, () => !!window.__core?.moment());
    await p6.click('[data-testid=form-switch] >> text=Audio');
    c.emptyAudioLine = await waitFor(p6, () => document.body.innerText.includes('No audio moments yet'));
    c.emptyKeepsSwitch = !!(await p6.$('[data-testid=form-switch]'));
    await p6.screenshot({ path: `${out}/${name}-14-filter-leer.png` });
    await p6.click('[data-testid=form-switch] >> text=Video');
    await p6.click('[data-testid=form-switch] >> text=Text');
    c.emptyTextLine = await waitFor(p6, () => document.body.innerText.includes('Text sources coming'));
    await p6.screenshot({ path: `${out}/${name}-15-text-leer.png` });
    await p6.click('[data-testid=form-switch] >> text=Video');
    c.emptyBackToVideo = await waitFor(p6, () => !!window.__core?.moment() && !document.body.innerText.includes('No audio moments yet'));
    if (!c.emptyBackToVideo) r.p6Text = (await p6.evaluate(() => document.body.innerText)).slice(0, 300);
    // Momente ohne recall bekommen keine Karte: fünf Wischer, nie eine Karte
    await p6.close();
    // Fehlerhafte Momente im Pool: der Feed läuft weiter, keine Fehlerseite, nur Überspringen
    const errors8 = [];
    const f8 = await freshPage(browser, url, k, poolBad, '?now=2026-10-23&seed=3');
    const p8 = f8.pg;
    p8.on('pageerror', onPageError(errors8));
    c.badFeedStarts = await waitFor(p8, () => !!window.__core?.moment());
    c.badFirstPlays = await waitFor(p8, () => window.__core.state() === 1 && !/^errorvid/.test(window.__core.moment().videoId));
    if (!c.badFirstPlays) r.badStartDiag = await p8.evaluate(() => ({ idx: window.__core.idx(), id: window.__core.moment()?.videoId, st: window.__core.state(), diag: window.__core.diag().slice(-40) }));
    const badWalk = [];
    for (let n = 0; n < 12; n++) {
      await p8.evaluate(() => window.__core.next());
      await p8.waitForTimeout(250);
      badWalk.push(await p8.evaluate(() => ({ idx: window.__core.idx(), id: window.__core.moment()?.videoId, card: !!document.querySelector('[data-testid=recall-card]'), end: /seen every moment/.test(document.body.innerText), err: /Moments need internet|Invalid video id/.test(document.body.innerText) })));
    }
    r.badWalk = badWalk;
    c.badNoErrorPage = badWalk.every((x) => x.id && !x.err);
    // Fehler 150 wurde ausgelöst und der Moment übersprungen: nach Ruhephase steht der Feed nie auf einem errorvid
    await p8.waitForTimeout(400);
    c.badErrorsHappened = (await p8.evaluate(() => window.__core.diag().some((x) => / error 150$/.test(x)) || window.__ytlog.some((x) => x.startsWith('load errorvid')))) === true;
    // Jeder Wischer rückt wirklich vor (Index steigt), und der Feed steht nie auf einem errorvid
    c.badNotStuckOnError = badWalk.every((x) => !/^errorvid/.test(x.id)) && badWalk.every((x, i) => i === 0 || x.idx > badWalk[i - 1].idx);
    // Nie ein Player für Text- oder Podcast-IDs ohne Stream
    c.badNeverLoaded = await p8.evaluate(() => !window.__ytlog.some((x) => /^(load|cue) (txt-|pod-)/.test(x)));
    c.badNeverShown = (await p8.evaluate(() => window.__core.diag().length)) >= 0 && badWalk.every((x) => !/^(txt|pod)-/.test(x.id));
    // Diagnose: drei aussortiert
    await navTo(p8, 'Settings');
    c.badSkippedLine = await waitFor(p8, () => document.querySelector('[data-testid=moments-skipped]')?.textContent === 'Moments skipped: 3');
    await p8.screenshot({ path: `${out}/${name}-20-moments-skipped.png` });
    c.badPageErrors = errors8.length === 0;
    await f8.cx.close();
    // Der Player-Konstruktor wirft für einen Moment: früher Fehlerseite, jetzt nur Überspringen
    const errors9 = [];
    const f9 = await freshPage(browser, url, k, poolThrow, '?now=2026-10-23&seed=3');
    const p9 = f9.pg;
    p9.on('pageerror', onPageError(errors9));
    c.throwFeedStarts = await waitFor(p9, () => !!window.__core?.moment());
    c.throwNoErrorPage = await p9.evaluate(() => !/Moments need internet|Invalid video id/.test(document.body.innerText));
    c.throwLogged = await waitFor(p9, () => window.__core.diag().some((x) => / player failed /.test(x)), undefined, 3000);
    c.throwPlaysAfterSkip = await waitFor(p9, () => window.__core.state() === 1 && !!document.querySelector('.vfeed'), undefined, 8000);
    for (let n = 0; n < 6; n++) { await p9.evaluate(() => window.__core.next()); await p9.waitForTimeout(250); }
    c.throwStillNoErrorPage = await p9.evaluate(() => !/Moments need internet|Invalid video id/.test(document.body.innerText) && !!window.__core.moment());
    c.throwPageErrors = errors9.length === 0;
    await f9.cx.close();
    const f7 = await freshPage(browser, url, k, poolNoRecall, '?now=2026-10-23&seed=3');
    const p7 = f7.pg;
    c.p7Feed = await waitFor(p7, () => !!window.__core?.moment());
    if (!c.p7Feed) r.p7Text = (await p7.evaluate(() => document.body.innerText)).slice(0, 300);
    let cardSeen = false;
    const capLogs = [];
    for (let n = 0; n < 5; n++) {
      const b = await p7.evaluate(() => window.__core.idx());
      // Hook lang: eine Stufe kleiner, nie gekürzt. Caption auf, Ton läuft weiter, zu.
      // Erst messen, wenn die Infozeile den Hook des neuen Moments zeigt (auf einem langsamen Runner folgt sie dem Wechsel einen Takt später)
      await waitFor(p7, () => document.querySelector('[data-testid=hook]')?.textContent === window.__core.moment().hook, undefined, 5000);
      const hk = await p7.evaluate(() => { const e = document.querySelector('[data-testid=hook]'); const m = window.__core.moment(); return { step: e.dataset.step, clipped: e.scrollHeight > e.clientHeight + 1, full: e.textContent === m.hook, size: parseFloat(getComputedStyle(e).fontSize), lines: Math.round(e.scrollHeight / parseFloat(getComputedStyle(e).lineHeight)), id: m.id }; });
      capLogs.push({ hk });
      if (n === 0) await p7.screenshot({ path: `${out}/${name}-17-hook-lang.png` });
      if (await p7.$('[data-testid=sound-off]') || (await p7.evaluate(() => window.__core.state())) !== 1) await p7.mouse.click(...(await p7.evaluate(() => { const bd = document.querySelector('.vfeed[data-phone] .vslot[aria-hidden=false] .vframe > div'); if (!bd) return [innerWidth / 2, innerHeight / 2]; const r = bd.getBoundingClientRect(); return [innerWidth / 2, r.top + r.height / 2]; }))); // Runde 45: in der Handy-Ansicht liegt die Mitte des Fensters auf der Infozeile (Tipp dort öffnet das Blatt), der Tipp zum Pausieren und Fortsetzen geht aufs Bild
      await waitFor(p7, () => window.__core.state() === 1);
      await p7.click(n % 2 === 0 ? '[data-testid=hook]' : '[data-testid=speaker-line]');
      const open = await waitFor(p7, () => !!document.querySelector('[data-testid=caption-sheet]'));
      const cs = await p7.evaluate(() => {
        const q = (t) => document.querySelector(`[data-testid=${t}]`);
        const m = window.__core.moment();
        const ex = q('caption-excerpt');
        const meta = q('caption-meta')?.textContent ?? '';
        const kids = [...q('caption-sheet').children].map((e) => e.dataset.testid ?? e.tagName);
        const cx = q('caption-context');
        const cxText = cx?.querySelector('.vcap-ctx-text');
        const cxLabel = cx?.querySelector('.vcap-ctx-label');
        const css = (e, p) => (e ? getComputedStyle(e)[p] : null);
        return { ctx: cx?.textContent ?? null, mctx: m.context ?? null, ctxPx: parseFloat(css(cxText, 'fontSize')) || 0, exPx: parseFloat(css(ex, 'fontSize')) || 0, ctxColor: css(cxText, 'color'), exColor: css(ex, 'color'), ctxLabelPx: parseFloat(css(cxLabel, 'fontSize')) || 0, ctxLabelColor: css(cxLabel, 'color'), ctxCaps: css(cxLabel, 'textTransform'), ctxLabel: cxLabel?.textContent ?? null, hook: q('caption-hook')?.textContent === m.hook, exLen: ex?.textContent.length, exDir: ex?.getAttribute('dir'), exAr: /[\u0600-\u06FF]/.test(ex?.textContent ?? ''), meta, speaker: meta.includes(m.channel.replace(/^(.*?)\s*\((.+)\)$/, '$1 · $2')), ep: meta.includes('Testvideo'), at: meta.includes('1:40'), order: kids, playing: window.__core.state() === 1 };
      });
      await p7.waitForTimeout(400);
      const stillPlaying = await p7.evaluate(() => window.__core.state() === 1);
      if (n === 0) await p7.screenshot({ path: `${out}/${name}-18-caption-auf.png` });
      // Kontext sichtbar machen: das Blatt bis zum Kontext scrollen (die Test-Ausschnitte sind lang), einmal je Lauf
      if (cs.ctx && !capLogs.some((x) => x.ctxShot)) {
        await p7.evaluate(() => document.querySelector('[data-testid=caption-sheet]')?.scrollTo(0, 1e5));
        await p7.waitForTimeout(150);
        await p7.screenshot({ path: `${out}/${name}-18b-caption-context.png` });
        await p7.evaluate(() => document.querySelector('[data-testid=caption-sheet]')?.scrollTo(0, 0));
        capLogs[n].ctxShot = true;
      }
      if (cs.exAr && !capLogs.some((x) => x.ar)) await p7.screenshot({ path: `${out}/${name}-19-caption-arabisch.png` });
      Object.assign(capLogs[n], { open, ...cs, stillPlaying, ar: cs.exAr });
      if (n % 2 === 0) {
        await p7.mouse.click(vp.width / 2, vp.height * 0.12);
      } else {
        await p7.evaluate(() => {
          const el = document.querySelector('[data-testid=caption-sheet]');
          const mk = (y) => new Touch({ identifier: 1, target: el, clientX: 100, clientY: y });
          el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [mk(300)], changedTouches: [mk(300)] }));
          el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [mk(420)] }));
        }).catch(() => p7.evaluate(() => window.__core.closeCaption()));
      }
      capLogs[n].stClose0 = await p7.evaluate(() => window.__core.state());
      capLogs[n].closed = await waitFor(p7, () => !document.querySelector('[data-testid=caption-sheet]'), undefined, 3000);

      capLogs[n].stClose = await p7.evaluate(() => window.__core.state());
      await p7.mouse.move(vp.width / 2, vp.height * 0.7);
      await p7.mouse.down();
      for (let i = 1; i <= 5; i++) await p7.mouse.move(vp.width / 2, vp.height * (0.7 - 0.09 * i));
      await p7.mouse.up();
      await waitFor(p7, (x) => window.__core.idx() === x + 1, b);
      await p7.waitForTimeout(150);
      capLogs[n].after = await p7.evaluate(() => ({ st: window.__core.state(), idx: window.__core.idx(), log: window.__ytlog.slice(-6) }));
      if (await p7.$('[data-testid=recall-card]')) cardSeen = true;
    }
    // Falls ein Wischer nicht griff: weiter wischen, bis fünf Momente durch sind
    for (let extra = 0; extra < 6 && (await p7.evaluate(() => window.__core.idx())) < 5; extra++) {
      const b = await p7.evaluate(() => window.__core.idx());
      if (await p7.$('[data-testid=sound-off]')) await p7.mouse.click(...(await p7.evaluate(() => { const bd = document.querySelector('.vfeed[data-phone] .vslot[aria-hidden=false] .vframe > div'); if (!bd) return [innerWidth / 2, innerHeight / 2]; const r = bd.getBoundingClientRect(); return [innerWidth / 2, r.top + r.height / 2]; }))); // Runde 45: in der Handy-Ansicht liegt die Mitte des Fensters auf der Infozeile (Tipp dort öffnet das Blatt), der Tipp zum Pausieren und Fortsetzen geht aufs Bild
      await p7.mouse.move(vp.width / 2, vp.height * 0.7);
      await p7.mouse.down();
      for (let i = 1; i <= 5; i++) await p7.mouse.move(vp.width / 2, vp.height * (0.7 - 0.09 * i));
      await p7.mouse.up();
      await waitFor(p7, (x) => window.__core.idx() === x + 1, b, 3000);
      await p7.waitForTimeout(150);
      if (await p7.$('[data-testid=recall-card]')) cardSeen = true;
    }
    r.capLogs = capLogs;
    // Runde 45: die Handy-Ansicht hat bis zu zwei Stufen (Video 24, 21, 18 px), der lange Hook ist dort kleiner, nie gekürzt
    const phoneHook = await p7.evaluate(() => !!document.querySelector('.vfeed[data-phone]'));
    c.hookLongSmallerNeverCut = capLogs.every((x) => (phoneHook ? (x.hk.step === '1' || x.hk.step === '2') && x.hk.size < 32 : x.hk.step === '1' && x.hk.size === 17) && !x.hk.clipped && x.hk.full);
    c.captionOpensWithContent = capLogs.every((x) => x.open && x.hook && x.exLen > 50 && x.speaker && x.ep && x.at);
    // Brief 06, Block 7: unter der Meta-Zeile stehen jetzt Ask und Later (Later ist ein grauer Platzhalter, Entscheidung 49)
    c.captionOrder = capLogs.every((x) => x.order.filter((t) => t !== 'caption-context').join() === 'DIV,caption-hook,caption-excerpt,caption-meta,caption-ask,caption-later');
    // Kontext (Entscheidung 18): unter dem Ausschnitt, kleiner und gedämpft, Überschrift wie die anderen Meta-Zeilen (Großbuchstaben, gesperrt), kein eigenes Blatt, fehlt das Feld, fehlt die Zeile
    c.captionShowsContext = capLogs.some((x) => x.mctx) && capLogs.every((x) => (x.mctx ? !!x.ctx && x.ctx.startsWith('Context') && x.ctx.includes(x.mctx) : x.ctx === null));
    c.captionContextBelowExcerpt = capLogs.filter((x) => x.mctx).every((x) => x.order.indexOf('caption-context') === x.order.indexOf('caption-excerpt') + 1 && x.order.indexOf('caption-context') < x.order.indexOf('caption-meta'));
    // Brief 06 (abgenommenes Board): Kontext steht im Lesetext des Ausschnitts (gleiche Größe und Farbe wie der Ausschnitt, nie größer), abgesetzt durch die Überschrift
    // "Context" in Großbuchstaben, kleiner als der Text und in der Signalfarbe des Bereichs (anders als der Text)
    c.captionContextLabelled = capLogs.filter((x) => x.mctx).every((x) => x.ctxPx > 0 && x.ctxPx <= x.exPx && x.ctxLabelPx > 0 && x.ctxLabelPx < x.ctxPx && x.ctxLabelColor !== x.ctxColor && x.ctxCaps === 'uppercase' && x.ctxLabel === 'Context');
    c.captionKeepsPlaying = capLogs.every((x) => x.playing && x.stillPlaying);
    c.captionCloses = capLogs.every((x) => x.closed);
    c.captionArabicRtl = capLogs.some((x) => x.exAr) && capLogs.filter((x) => x.exAr).every((x) => x.exDir === 'rtl') && capLogs.filter((x) => !x.exAr).every((x) => x.exDir === 'ltr');
    r.noRecallDbg = { cardSeen, idx: await p7.evaluate(() => window.__core.idx()) };
    c.noRecallNoCard = !cardSeen && (await p7.evaluate(() => window.__core.idx())) >= 5;
    c.recallHit = !!hitState.out && Object.values(hitState.out).every(Boolean);
    c.recallSwipeSkipsWithoutRating = !!hitState.skipped?.noRating;
    r.cards = hitState.cards;
    // Welche Sprache die Karten zeigen, hängt vom Ablauf ab (gesehene Momente, Zufall mit festem Startwert): jede gezeigte Karte muss stimmen, und es muss Karten geben
    c.recallArabicRtl = hitState.cards.length > 0 && hitState.cards.filter((x) => x.ar).every((x) => x.dir === 'rtl');
    c.recallEnglishLtr = hitState.cards.length > 0 && hitState.cards.filter((x) => !x.ar).every((x) => x.dir === 'ltr');
    r.hit = hitState.out;
    r.skip = hitState.skipped;
    // ---- Issue 59 und 56: Reiterwechsel Video, Audio, Text, Video und zehn Wischer. Höchstens 6 Medien-Elemente mit Quelle im Video-Reiter, kein Deck-Element dort,
    // und nach der Rückkehr lädt kein Slot denselben Moment ein zweites Mal, die Vorladung des Nachbarn steht vor dem ersten Wisch. Bei Rot steht ein Dump in r.tabsDump.
    {
      const { cx: cxT, pg: pT } = await freshPage(browser, url, k, poolTabs, '?now=2026-10-23&seed=7', () => { window.__srcTrack = true; });
      const dump = async (why) => ({ why, stage: await pT.evaluate(() => window.__stage), max: await pT.evaluate(() => window.__mx), rowsAtMax: await pT.evaluate(() => window.__mxRows), nowRows: await pT.evaluate(() => window.__fakeMedia?.() ?? null), slots: await pT.evaluate(() => window.__core.slotInfo()), form: await pT.evaluate(() => document.querySelector('.vfeed')?.dataset.form), idx: await pT.evaluate(() => window.__core.idx()), diag: await pT.evaluate(() => window.__core.diag().slice(-60)) });
      try {
        const formIs = (f) => waitFor(pT, (x) => document.querySelector('.vfeed')?.dataset.form === x && !!window.__core?.moment(), f, 15000);
        c.tabsStart = await formIs('video');
        await pT.evaluate(() => {
          window.__stage = 'video1';
          window.__mx = {};
          window.__mxRows = {};
          setInterval(() => { const rows = window.__fakeMedia(); const s = window.__stage; if (rows.length > (window.__mx[s] ?? -1)) { window.__mx[s] = rows.length; window.__mxRows[s] = rows; } }, 40);
        });
        const stage = (n) => pT.evaluate((x) => { window.__stage = x; }, n);
        const vp2 = pT.viewportSize();
        await pT.mouse.click(...(await pT.evaluate(() => { const bd = document.querySelector('.vfeed[data-phone] .vslot[aria-hidden=false] .vframe > div'); if (!bd) return [innerWidth / 2, innerHeight / 2]; const r = bd.getBoundingClientRect(); return [innerWidth / 2, r.top + r.height / 2]; }))); // Runde 45: Tipp aufs Bild (die Mitte des Fensters liegt in der Handy-Ansicht auf der Infozeile)
        await pT.waitForTimeout(800);
        // Runde 47: das Tippen dient nur als erste Geste. Landet es je nach Moment auf der Infozeile (Handy-Ansicht), öffnet es das Blatt, dessen Hintergrund den Reiterwechsel verdeckte (tabsBlockError, schon in Runde 46 gelegentlich rot): schließen
        if (await pT.$('[data-testid=caption-sheet]')) {
          await pT.locator('[data-testid=caption-close]').click().catch(() => {});
          await pT.waitForTimeout(400);
        }
        const sw = async (label, f, stg) => {
          await stage(stg);
          await pT.click(`[data-testid=form-switch] >> text=${label}`);
          const ok = await formIs(f);
          await pT.waitForTimeout(800);
          return ok;
        };
        c.tabsToAudio = await sw('Audio', 'audio', 'audio');
        c.tabsToText = await sw('Text', 'text', 'text');
        // Die Diag überlebt den Reiterwechsel: nur Zeilen nach der Rückkehr zählen, sonst zählt das Laden vor dem Wechsel mit (erster CI-Lauf 93b44a7: 2 je Slot)
        const diagBefore = await pT.evaluate(() => window.__core.diag().length);
        c.tabsToVideo = await sw('Video', 'video', 'video2');
        // Zu Ziel 2: nach der Rückkehr steht der Nachbar (idx+1) vor dem ersten Wisch vorgeladen (hls cue, state 5), und kein Slot lud denselben Moment zweimal
        c.tabsNeighborReadyBeforeSwipe = await waitFor(pT, () => { const i = window.__core.idx(); const s = window.__core.slotInfo(); return s.some((x) => x.index === i + 1 && x.st === 5); }, null, 4000);
        const loads = await pT.evaluate((n) => window.__core.diag().slice(n).filter((x) => /^slot\d hls load /.test(x)), diagBefore);
        const perSlot = {};
        for (const l of loads) { const n = l.slice(0, 5); perSlot[n] = (perSlot[n] ?? 0) + 1; }
        r.tabsLoadsAfterReturn = perSlot;
        c.tabsNoDoubleLoad = Object.values(perSlot).every((n) => n <= 1);
        for (let i = 0; i < 10; i++) {
          await skipRecall(pT, name, out);
          await pT.evaluate(() => window.__core.next());
          await pT.waitForTimeout(250);
        }
        r.tabsMax = await pT.evaluate(() => window.__mx);
        c.tabsVideoMax6 = ['video1', 'video2'].every((s) => (r.tabsMax[s] ?? 0) <= 6);
        const rowsV = await pT.evaluate(() => Object.entries(window.__mxRows).filter(([s]) => s.startsWith('video')).flatMap(([, v]) => v));
        c.tabsNoDeckInVideo = rowsV.every((x) => x.owner !== 'deck' && x.owner !== 'pool');
        c.tabsNoMediaWarn = !(await pT.evaluate(() => window.__core.diag().some((x) => x.startsWith('media: '))));
        if (!c.tabsVideoMax6 || !c.tabsNoDeckInVideo || !c.tabsNeighborReadyBeforeSwipe || !c.tabsNoDoubleLoad) r.tabsDump = await dump('check red');
      } catch (e) {
        c.tabsBlockError = false;
        r.tabsDump = await dump(String(e)).catch(() => String(e));
      }
      await cxT.close();
    }
    c.pageErrors = errors.length;
    r.errors = errors.slice(0, 3);
  } catch (e) {
    r.error = String(e);
  }
  await browser?.close();
  r.ok = !r.error && Object.entries(c).every(([key, v]) => (key === 'firstArea' ? v === 'beat' : key === 'pageErrors' ? v === 0 : v === true));
  console.log(JSON.stringify(r));
}
writeFileSync(`${out}/result.json`, JSON.stringify(results, null, 1));
if (results.runs.some((x) => !x.ok)) process.exit(1);
