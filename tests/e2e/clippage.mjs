// E2E Clip-Seite (Runde 66, Teil C): neue Seite hinter dem kurzen Link (#s<cid>.<sk>) bei 393 x 852, WebKit und Chromium.
// Testdatensätze mit erfundenen Daten werden mit dem Verfahren der Pipeline (HKDF, AES-GCM, deterministischer IV) verschlüsselt und als Teildateien
// nach dist/moments/clips/<xx>.json gelegt. Geprüft wird der sichtbare Zustand: Kopf mit Kanal und Folge, kein Hostname, Länge des Ausschnitts rechts,
// Untertitelzeile wechselt mit der Zeit, nichts überlappt, kein senkrechtes Scrollen, Tippen auf den Balken, Tempo, Ende und Wiederholen, Arabisch gespiegelt,
// Text-Moment, YouTube-Einbettung, Fehlertexte (unbekannte cid, Netzfehler, falsches Geheimnis).
// Aufruf: node tests/e2e/clippage.mjs <url> <ausgabeordner>   (vorher npm run build, dann vite preview). E2E_BROWSERS=webkit wählt einen Browser.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium, devices, webkit } from 'playwright';
import { onPageError } from './pageerrors.mjs';
import { writeClips } from './clipseal.mjs';

const [url = 'http://127.0.0.1:4173/core/', out = 'pipeline/out/e2e-clippage'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });

const WAV_S = 10;
const wav = (() => {
  const n = 8000 * WAV_S;
  const b = Buffer.alloc(44 + n, 128);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
  return b;
})();
mkdirSync('dist/e2e', { recursive: true });
writeFileSync('dist/e2e/clip.wav', wav);
const SRC = `${url}e2e/clip.wav`;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

const CUES = [[0, 'First subtitle line of the example clip'], [2, 'Second subtitle line that is a little longer than the first'], [4, 'Third subtitle line'], [6, 'Fourth subtitle line']];
const AR_CUES = [[0, 'هذا سطر تجريبي أول لاختبار العرض'], [2, 'هذا سطر تجريبي ثان أطول قليلا من السطر الأول'], [4, 'هذا سطر تجريبي ثالث'], [6, 'هذا سطر تجريبي رابع']];
const REC = {
  lat: { v: 2, f: 'audio', s: SRC, a: 1, b: 9, l: 'en', d: 'ltr', h: 'Example hook line for the clip page, long enough to wrap over two lines', c: 'Example Channel', e: 'Episode 12: a rather long example episode title that has to be cut with an ellipsis at the end of its line', u: 'https://podcast.example.org/ep12', i: 'https://img.example.org/cover.png', r: 'beat', q: CUES },
  noimg: { v: 2, f: 'audio', s: SRC, a: 1, b: 9, l: 'en', d: 'ltr', h: 'Short hook', c: 'Zeta Channel', e: 'Episode 2', u: 'https://podcast.example.org/ep2', r: 'body', q: CUES },
  ar: { v: 2, f: 'audio', s: SRC, a: 1, b: 9, l: 'ar', d: 'rtl', h: 'الهويات تقوى حينما تشعر بالتحدي والضغط من حولك في كل مكان', c: 'قناة الطب', e: 'الحلقة ٣: عنوان طويل للحلقة لاختبار القطع بنقاط في نهاية السطر الواحد', u: 'https://podcast.example.org/ep3', i: 'https://img.example.org/cover.png', r: 'brain', q: AR_CUES },
  text: { v: 2, f: 'text', s: 'https://example.org/article', a: 0, b: 0, l: 'en', d: 'ltr', h: 'Text hook for the page', c: 'Example Author', e: 'Example Book', u: 'https://example.org/article', r: 'brain', x: 'First sentence of the excerpt.\nSecond sentence of the excerpt, a little longer so that it wraps.\nThird sentence.' },
  video: { v: 2, f: 'video', s: SRC, a: 1, b: 9, l: 'en', d: 'ltr', h: 'Video hook for the page', c: 'Example Talks', e: 'Talk 3', u: 'https://example.org/talk3', r: 'brain', q: CUES },
  yt: { v: 2, f: 'video', s: 'dQw4w9WgXcQ', a: 61, b: 95, l: 'en', d: 'ltr', h: 'YouTube hook for the page', c: 'Example Talks', e: 'Talk 4', r: 'body' },
  fail: { v: 2, f: 'audio', s: 'https://nohost.test/ep.mp3', a: 3, b: 9, l: 'en', d: 'ltr', h: 'Failing source', c: 'Example Channel', e: 'Episode 9', u: 'https://podcast.example.org/ep9', r: 'beat' },
};
// Teildateien schreiben
const ids = Object.fromEntries(Object.keys(REC).map((k) => [k, `pod-clippage-${k}:10`]));
const written = writeClips('dist/moments/clips', Object.fromEntries(Object.entries(REC).map(([k, rec]) => [ids[k], rec])));
const link = Object.fromEntries(Object.keys(REC).map((k) => [k, written[ids[k]]]));
writeFileSync(`${out}/links.json`, JSON.stringify(Object.fromEntries(Object.entries(link).map(([k, v]) => [k, v.hash]))));

const waitFor = async (page, fn, arg, timeout = 15000) => { try { await page.waitForFunction(fn, arg, { timeout }); return true; } catch { return false; } };
const results = { at: new Date().toISOString(), runs: [] };
const only = process.env.E2E_BROWSERS?.split(',');
for (const [name, type] of [['webkit', webkit], ['chromium', chromium]]) {
  if (only && !only.includes(name)) continue;
  const r = { variant: name, checks: {} };
  const c = r.checks;
  results.runs.push(r);
  let browser;
  try {
    browser = await type.launch(process.env.E2E_CHROME && type === chromium ? { executablePath: process.env.E2E_CHROME } : {});
    const ctx = await browser.newContext({ ...devices['iPhone 15'], viewport: { width: 393, height: 852 }, screen: { width: 393, height: 852 }, serviceWorkers: 'block' });
    await ctx.route('https://img.example.org/**', (x) => x.fulfill({ contentType: 'image/png', body: PNG }));
    await ctx.route('https://nohost.test/**', (x) => x.abort());
    await ctx.route('https://www.youtube-nocookie.com/**', (x) => x.fulfill({ contentType: 'text/html', body: '<!doctype html><title>yt</title>' }));
    await ctx.route('https://i.ytimg.com/**', (x) => x.abort());
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', onPageError(errors));
    // Playwright-WebKit unter Linux meldet bei einer Navigation gelegentlich einen internen Fehler (Infrastruktur, nicht die Seite): einmal wiederholen
    const go = async (u) => { try { await page.goto(u); } catch { await page.waitForTimeout(300); await page.goto(u); } };
    const open = async (k) => {
      await go('about:blank');
      await go(`${url}clip/#${link[k].hash}`);
      return waitFor(page, () => !!document.querySelector('[data-testid=clip-view]'), undefined, 10000);
    };
    const snap = (n) => page.screenshot({ path: `${out}/${name}-${n}.png` });
    const q = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? null, sel);
    /** Rechtecke der Blöcke und ob sich zwei schneiden */
    const layout = () => page.evaluate(() => {
      const sels = ['[data-testid=clip-header]', '[data-testid=clip-media]', '[data-testid=clip-chip]', '[data-testid=clip-hook]', '[data-testid=clip-cues]', '[data-testid=clip-text]', '.cp-progress', '.cp-controls', '[data-testid=clip-open]', '[data-testid=clip-foot]'];
      const rects = sels.map((s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { s, x: b.left, y: b.top, r: b.right, b: b.bottom }; }).filter(Boolean);
      const hits = [];
      for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i], b = rects[j];
        if (Math.min(a.r, b.r) - Math.max(a.x, b.x) > 0.5 && Math.min(a.b, b.b) - Math.max(a.y, b.y) > 0.5) hits.push(`${a.s} x ${b.s}`);
      }
      const de = document.documentElement;
      return { rects, hits, scrollH: de.scrollHeight, innerH: window.innerHeight, scrollW: de.scrollWidth, innerW: window.innerWidth, outside: rects.filter((x) => x.x < -0.5 || x.r > window.innerWidth + 0.5).map((x) => x.s) };
    });

    // ---- Lateinisch, Audio ----
    c.latOpens = await open('lat');
    c.latTitle = await waitFor(page, () => document.title.startsWith('Example hook line') && document.documentElement.dir === 'ltr', undefined, 3000);
    const lat = await page.evaluate(() => {
      const g = (s) => document.querySelector(s);
      const cs = (s, p) => getComputedStyle(g(s))[p];
      const th = g('[data-testid=clip-thumb]');
      const ep = g('[data-testid=clip-episode]');
      return {
        channel: g('[data-testid=clip-channel]')?.textContent, episode: ep?.textContent, epCut: ep ? ep.scrollWidth > ep.clientWidth : false, epH: ep?.getBoundingClientRect().height,
        thumb: th ? { w: th.getBoundingClientRect().width, h: th.getBoundingClientRect().height, rad: getComputedStyle(th).borderRadius } : null,
        chip: g('[data-testid=clip-chip]')?.textContent, chipSize: cs('[data-testid=clip-chip]', 'fontSize'), dot: getComputedStyle(g('.cp-dot')).backgroundColor,
        hookSize: cs('[data-testid=clip-hook]', 'fontSize'), hookW: cs('[data-testid=clip-hook]', 'fontWeight'), hookLh: cs('[data-testid=clip-hook]', 'lineHeight'),
        chSize: cs('[data-testid=clip-channel]', 'fontSize'), chW: cs('[data-testid=clip-channel]', 'fontWeight'), epSize: cs('[data-testid=clip-episode]', 'fontSize'), epColor: cs('[data-testid=clip-episode]', 'color'),
        cueNow: cs('[data-testid=clip-cue-now]', 'fontSize') + '|' + cs('[data-testid=clip-cue-now]', 'color'), cueNext: cs('[data-testid=clip-cue-next]', 'fontSize') + '|' + cs('[data-testid=clip-cue-next]', 'color'),
        bg: getComputedStyle(document.body).backgroundColor, col: g('.cp-col').getBoundingClientRect().width,
        openText: g('[data-testid=clip-open]')?.textContent, openH: g('[data-testid=clip-open]')?.getBoundingClientRect().height, openHref: g('[data-testid=clip-open]')?.getAttribute('href'), openBorder: cs('[data-testid=clip-open]', 'borderTopColor') + ' ' + cs('[data-testid=clip-open]', 'borderTopWidth'),
        foot: g('[data-testid=clip-foot]')?.textContent, footSize: cs('[data-testid=clip-foot]', 'fontSize'), footColor: cs('[data-testid=clip-foot]', 'color'),
        playW: g('[data-testid=clip-play]').getBoundingClientRect().width, playH: g('[data-testid=clip-play]').getBoundingClientRect().height, playBg: cs('[data-testid=clip-play]', 'backgroundColor'), playFg: cs('[data-testid=clip-play]', 'color'),
        tempoW: g('[data-testid=clip-tempo]').getBoundingClientRect().width, tempoH: g('[data-testid=clip-tempo]').getBoundingClientRect().height, repW: g('[data-testid=clip-repeat]').getBoundingClientRect().width,
        barH: g('.cp-bar').getBoundingClientRect().height, barBg: getComputedStyle(g('.cp-bar')).backgroundColor, fill: getComputedStyle(g('.cp-bar-fill')).backgroundColor,
        elapsed: g('[data-testid=clip-elapsed]')?.textContent, length: g('[data-testid=clip-length]')?.textContent, cueNowText: g('[data-testid=clip-cue-now]')?.textContent, cueNextText: g('[data-testid=clip-cue-next]')?.textContent,
        text: document.body.innerText, hasPlayer: !!g('[data-testid=clip-audio]'), autoplay: !g('[data-testid=clip-audio]').paused,
      };
    });
    r.lat = { ...lat, text: undefined };
    c.latHeader = lat.channel === 'Example Channel' && lat.episode?.startsWith('Episode 12') && lat.epCut === true && lat.epH <= 20.5 && lat.chSize === '16px' && lat.chW === '600' && lat.epSize === '14px' && lat.epColor === 'rgb(154, 163, 173)';
    c.latThumb = await waitFor(page, () => { const t = document.querySelector('[data-testid=clip-thumb]'); return !!t && t.complete && t.naturalWidth > 0; }, undefined, 5000) && lat.thumb?.w === 56 && lat.thumb?.h === 56 && lat.thumb?.rad === '12px';
    c.latNoHostname = !/example\.org|cdn\.|127\.0\.0\.1|localhost|\.wav|anchor/i.test(lat.text);
    c.latChip = lat.chip === 'Beat' && lat.chipSize === '13px' && lat.dot === 'rgb(212, 169, 76)';
    c.latHook = lat.hookSize === '26px' && lat.hookW === '600' && Math.abs(parseFloat(lat.hookLh) - 33.8) < 0.6;
    c.latCueStyle = lat.cueNow === '20px|rgb(255, 255, 255)' && lat.cueNext === '20px|rgb(122, 132, 144)';
    c.latColors = lat.bg === 'rgb(11, 14, 19)' && lat.barBg === 'rgb(26, 31, 39)' && lat.fill === 'rgb(212, 169, 76)' && lat.barH === 4 && lat.playBg === 'rgb(212, 169, 76)' && lat.playFg === 'rgb(11, 14, 19)';
    c.latSizes = lat.playW === 64 && lat.playH === 64 && lat.tempoW >= 44 && lat.tempoH >= 44 && lat.repW >= 44 && lat.openH === 48 && lat.openBorder === 'rgb(42, 49, 59) 1px' && lat.col <= 561 && lat.col >= 360;
    c.latOpen = lat.openText === 'Open full episode' && lat.openHref === REC.lat.u && lat.foot === 'Plays from the original source.' && lat.footSize === '12px' && lat.footColor === 'rgb(122, 132, 144)';
    // Zeit rechts ist die Länge des Ausschnitts (8 s), nicht die der Folge (10 s) und nicht das Ende (9 s)
    c.latTimes = lat.elapsed === '0:00' && lat.length === '0:08';
    c.latNoAutoplay = lat.hasPlayer && lat.autoplay === false;
    c.latCuesStart = lat.cueNowText === CUES[0][1] && lat.cueNextText === CUES[1][1];
    const lay = await layout();
    r.latLayout = lay;
    c.latNoOverlap = lay.hits.length === 0;
    c.latNoScroll = lay.scrollH <= lay.innerH && lay.scrollW <= lay.innerW && lay.outside.length === 0;
    await snap('1-lat-idle');
    // Cue-Höhe fest: gleich bei kurzer und langer Zeile
    const h0 = await page.evaluate(() => document.querySelector('[data-testid=clip-cues]').getBoundingClientRect().height);
    // Abspielen: Zeile wechselt, Zeit läuft ab 0:00
    await page.click('[data-testid=clip-play]');
    c.latPlays = await waitFor(page, () => document.querySelector('[data-testid=clip-player]')?.dataset.phase === 'playing', undefined, 8000);
    c.latCueChanges = await waitFor(page, (t) => document.querySelector('[data-testid=clip-cue-now]')?.textContent === t, CUES[1][1], 8000);
    const mid = await page.evaluate(() => ({ el: document.querySelector('[data-testid=clip-elapsed]').textContent, w: parseFloat(document.querySelector('[data-testid=clip-bar-fill]').style.width), nxt: document.querySelector('[data-testid=clip-cue-next]').textContent, h: document.querySelector('[data-testid=clip-cues]').getBoundingClientRect().height, t: document.querySelector('[data-testid=clip-audio]').currentTime }));
    r.mid = mid;
    c.latProgress = mid.el !== '0:00' && mid.w > 5 && mid.w < 100 && mid.nxt === CUES[2][1] && mid.t >= 2.5;
    c.latCuesFixedHeight = Math.abs(mid.h - h0) < 0.5;
    c.latNoOverlapPlaying = (await layout()).hits.length === 0;
    await snap('2-lat-playing');
    // Tippen auf den Balken springt innerhalb des Ausschnitts (Mitte = 4 s)
    const bar = await page.locator('[data-testid=clip-bar]').boundingBox();
    await page.mouse.click(bar.x + bar.width * 0.5, bar.y + bar.height / 2);
    await page.waitForTimeout(250);
    const seek = await page.evaluate(() => ({ t: document.querySelector('[data-testid=clip-audio]').currentTime, el: document.querySelector('[data-testid=clip-elapsed]').textContent }));
    r.seek = seek;
    c.latSeek = seek.t >= 4.8 && seek.t <= 6.5 && ['0:04', '0:05'].includes(seek.el);
    // Tempo schaltet 1x, 1,5x, 2x durch und wirkt aufs Medium
    const tempo = [];
    for (let i = 0; i < 3; i++) { await page.click('[data-testid=clip-tempo]'); tempo.push(await page.evaluate(() => [document.querySelector('[data-testid=clip-tempo]').textContent, document.querySelector('[data-testid=clip-audio]').playbackRate])); }
    r.tempo = tempo;
    c.latTempo = JSON.stringify(tempo) === JSON.stringify([['1.5x', 1.5], ['2x', 2], ['1x', 1]]);
    await page.click('[data-testid=clip-tempo]'); await page.click('[data-testid=clip-tempo]'); // 2x
    // Ende: Wiedergabe hält an, Knopf zeigt Wiederholen, Zeit steht auf der Länge
    c.latEnds = await waitFor(page, () => document.querySelector('[data-testid=clip-player]')?.dataset.phase === 'done', undefined, 12000);
    const end = await page.evaluate(() => ({ paused: document.querySelector('[data-testid=clip-audio]').paused, t: document.querySelector('[data-testid=clip-audio]').currentTime, el: document.querySelector('[data-testid=clip-elapsed]').textContent, len: document.querySelector('[data-testid=clip-length]').textContent, label: document.querySelector('[data-testid=clip-play]').getAttribute('aria-label') }));
    r.end = end;
    c.latEndState = end.paused && end.t >= 8.9 && end.t < 9.6 && end.el === '0:08' && end.len === '0:08' && end.label === 'Replay';
    await snap('3-lat-ended');
    // Wiederholen springt auf den Anfang des Ausschnitts und spielt
    await page.click('[data-testid=clip-repeat]');
    r.repeatSeries = [];
    { const dead = await page.evaluate(() => (document.querySelector('[data-testid=clip-player]') ? null : document.body.innerText.slice(0, 200))); if (dead) throw new Error('Spieler fehlt nach Wiederholen, Seite zeigt: ' + dead); }
    for (let k = 0; k < 4; k++) { r.repeatSeries.push(await page.evaluate(() => { const a = document.querySelector('[data-testid=clip-audio]'); return [document.querySelector('[data-testid=clip-player]')?.dataset.phase ?? 'kein Spieler: ' + document.body.innerText.slice(0, 120), a?.currentTime, a.paused, a.seeking, a.ended, a.playbackRate]; })); await page.waitForTimeout(80); }
    c.latRepeat = await waitFor(page, () => document.querySelector('[data-testid=clip-player]')?.dataset.phase === 'playing', undefined, 5000);
    r.repeat = await page.evaluate(() => ({ t: document.querySelector('[data-testid=clip-audio]').currentTime, el: document.querySelector('[data-testid=clip-elapsed]').textContent }));
    // Spielt wieder ab dem Anfang des Ausschnitts (1 s), nicht vom Ende
    c.latRepeat = c.latRepeat && r.repeat.t >= 0.9 && r.repeat.t < 4 && ['0:00', '0:01', '0:02'].includes(r.repeat.el);

    // Ende allein über timeupdate (ohne Animationsbild): ein timeupdate jenseits des Endes hält an und zeigt den Endzustand
    r.endByEvent = await page.evaluate(async () => {
      const a = document.querySelector('[data-testid=clip-audio]');
      const was = a.paused;
      Object.defineProperty(a, 'currentTime', { configurable: true, get: () => 9.2 });
      a.dispatchEvent(new Event('timeupdate'));
      const pausedNow = a.paused; // synchron, vor jedem Animationsbild
      await new Promise((res) => setTimeout(res, 150));
      const out = { was, pausedNow, phase: document.querySelector('[data-testid=clip-player]')?.dataset.phase ?? 'kein Spieler', el: document.querySelector('[data-testid=clip-elapsed]')?.textContent, label: document.querySelector('[data-testid=clip-repeat]')?.textContent ?? null };
      delete a.currentTime;
      return out;
    });
    c.latEndByTimeupdate = r.endByEvent.was === false && r.endByEvent.pausedNow === true && r.endByEvent.phase === 'done' && r.endByEvent.el === '0:08';

    // ---- Ohne Titelbild: Quadrat mit dem ersten Buchstaben ----
    c.noimgOpens = await open('noimg');
    const ni = await page.evaluate(() => { const l = document.querySelector('[data-testid=clip-thumb-letter]'); const b = l?.getBoundingClientRect(); return { t: l?.textContent, w: b?.width, h: b?.height, bg: l && getComputedStyle(l).backgroundColor, rad: l && getComputedStyle(l).borderRadius, img: !!document.querySelector('[data-testid=clip-thumb]'), chip: document.querySelector('[data-testid=clip-chip]')?.textContent, dot: getComputedStyle(document.querySelector('.cp-dot')).backgroundColor, play: getComputedStyle(document.querySelector('[data-testid=clip-play]')).backgroundColor }; });
    r.noimg = ni;
    c.noimgLetter = ni.t === 'Z' && ni.w === 56 && ni.h === 56 && ni.bg === 'rgb(26, 31, 39)' && ni.rad === '12px' && !ni.img && ni.chip === 'Body' && ni.dot === 'rgb(74, 222, 128)' && ni.play === 'rgb(74, 222, 128)';
    c.noimgNoOverlap = (await layout()).hits.length === 0;
    await snap('4-noimg');

    // ---- Arabisch: gespiegelt, rechtsbündig ----
    c.arOpens = await open('ar');
    await page.waitForTimeout(500);
    const ar = await page.evaluate(() => {
      const g = (s) => document.querySelector(s)?.getBoundingClientRect();
      const hook = document.querySelector('[data-testid=clip-hook]');
      return { dir: document.documentElement.dir, lang: document.documentElement.lang, thumbX: g('[data-testid=clip-thumb]').left, chX: g('[data-testid=clip-channel]').left, thumbR: g('[data-testid=clip-thumb]').right, hookAlign: getComputedStyle(hook).textAlign, hookSize: getComputedStyle(hook).fontSize, hookFont: getComputedStyle(hook).fontFamily, hookDir: getComputedStyle(hook).direction, chip: document.querySelector('[data-testid=clip-chip]').textContent, chipDot: g('.cp-dot').left, chipText: g('[data-testid=clip-chip]').left,
        epCut: (() => { const e = document.querySelector('[data-testid=clip-episode]'); return e.scrollWidth > e.clientWidth; })(), cueDir: getComputedStyle(document.querySelector('[data-testid=clip-cue-now]')).direction, now: document.querySelector('[data-testid=clip-cue-now]').textContent,
        len: document.querySelector('[data-testid=clip-length]').textContent, elapsed: document.querySelector('[data-testid=clip-elapsed]').textContent, text: document.body.innerText };
    });
    r.ar = { ...ar, text: undefined };
    c.arMirrored = ar.dir === 'rtl' && ar.lang === 'ar' && ar.thumbX > ar.chX && ar.thumbR > 393 / 2 && ar.hookAlign !== 'left' && ar.hookDir === 'rtl' && ar.cueDir === 'rtl' && ar.epCut && ar.chip === 'Brain';
    c.arFont = ar.hookSize === '28px' && /Noto Sans Arabic|Geeza/.test(ar.hookFont);
    c.arTimes = ar.elapsed === '0:00' && ar.len === '0:08' && ar.now === AR_CUES[0][1];
    c.arFootLtr = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid=clip-foot]')).direction === 'ltr');
    c.arNoHostname = !/example\.org|cdn\.|127\.0\.0\.1|localhost|\.wav/i.test(ar.text);
    const al = await layout();
    c.arNoOverlap = al.hits.length === 0;
    c.arNoScroll = al.scrollH <= al.innerH && al.scrollW <= al.innerW && al.outside.length === 0;
    r.arLayout = al;
    // Arabischer Hook rechtsbündig: rechte Kante der Zeile an der Spaltenkante
    const arHook = await page.evaluate(() => { const range = document.createRange(); range.selectNodeContents(document.querySelector('[data-testid=clip-hook]')); const rs = [...range.getClientRects()]; return { right: Math.max(...rs.map((x) => x.right)), colRight: document.querySelector('.cp-col').getBoundingClientRect().right }; });
    c.arHookRight = Math.abs(arHook.right - arHook.colRight) < 2;
    await snap('5-ar');
    await page.click('[data-testid=clip-play]');
    c.arCueChanges = await waitFor(page, (t) => document.querySelector('[data-testid=clip-cue-now]')?.textContent === t, AR_CUES[1][1], 8000);
    await snap('6-ar-playing');

    // ---- Text ----
    c.textOpens = await open('text');
    const tx = await page.evaluate(() => ({ n: document.querySelectorAll('[data-testid=clip-text] p').length, size: getComputedStyle(document.querySelector('[data-testid=clip-text]')).fontSize, lh: getComputedStyle(document.querySelector('[data-testid=clip-text]')).lineHeight, player: !!document.querySelector('[data-testid=clip-player]'), bar: !!document.querySelector('.cp-bar'), media: !!document.querySelector('audio,video'), open: document.querySelector('[data-testid=clip-open]').textContent, href: document.querySelector('[data-testid=clip-open]').getAttribute('href') }));
    r.text = tx;
    c.textBlock = tx.n === 3 && tx.size === '18px' && Math.abs(parseFloat(tx.lh) - 28.8) < 0.01 && !tx.player && !tx.bar && !tx.media && tx.open === 'Open the source' && tx.href === REC.text.u;
    c.textNoOverlap = (await layout()).hits.length === 0;
    await snap('7-text');

    // ---- Video-Datei: 16:9, eigene Bedienung, nichts überlappt, kein Scrollen ----
    c.videoOpens = await open('video');
    await page.waitForTimeout(300);
    const vd = await page.evaluate(() => { const b = document.querySelector('[data-testid=clip-media]').getBoundingClientRect(); return { ratio: b.width / b.height, video: !!document.querySelector('[data-testid=clip-video]'), controls: document.querySelector('[data-testid=clip-video]')?.controls, play: !!document.querySelector('[data-testid=clip-play]') }; });
    r.video = vd;
    c.videoBlock = vd.video && Math.abs(vd.ratio - 16 / 9) < 0.02 && vd.controls === false && vd.play;
    const vl = await layout();
    r.videoLayout = vl;
    c.videoNoOverlap = vl.hits.length === 0;
    c.videoNoScroll = vl.scrollH <= vl.innerH && vl.scrollW <= vl.innerW;
    await snap('8-video');

    // ---- YouTube: Einbettung 16:9 über der Überschrift, kein Fortschritt, keine Bedienreihe ----
    c.ytOpens = await open('yt');
    const yt = await page.evaluate(() => { const m = document.querySelector('[data-testid=clip-media]').getBoundingClientRect(); const h = document.querySelector('[data-testid=clip-hook]').getBoundingClientRect(); const f = document.querySelector('[data-testid=clip-youtube]'); return { src: f?.getAttribute('src'), ratio: m.width / m.height, above: m.bottom <= h.top, bar: !!document.querySelector('.cp-bar'), controls: !!document.querySelector('.cp-controls'), open: document.querySelector('[data-testid=clip-open]').getAttribute('href'), cues: !!document.querySelector('[data-testid=clip-cues]') }; });
    r.yt = yt;
    c.ytEmbed = !!yt.src && yt.src.startsWith('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?') && yt.src.includes('start=61') && yt.src.includes('end=95') && Math.abs(yt.ratio - 16 / 9) < 0.02 && yt.above && !yt.bar && !yt.controls && yt.open === 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=61';
    const yl = await layout();
    c.ytNoOverlap = yl.hits.length === 0;
    c.ytNoScroll = yl.scrollH <= yl.innerH && yl.scrollW <= yl.innerW;
    await snap('9-yt');

    // ---- Quelle spielt nicht ----
    c.failOpens = await open('fail');
    await page.click('[data-testid=clip-play]').catch(() => {});
    c.failShowsLink = await waitFor(page, (h) => document.querySelector('[data-testid=clip-fail] a')?.getAttribute('href') === h, 'https://podcast.example.org/ep9', 10000);
    await snap('10-fail');

    // ---- Fehlertexte ----
    // Unbekannte cid: Datensatz nicht gefunden
    await go('about:blank');
    await go(`${url}clip/#sAAAAAAA.${link.lat.sk}`);
    c.unknownCid = await waitFor(page, () => document.querySelector('[data-testid=clip-error]')?.dataset.error === 'notfound' && /no longer available/.test(document.body.innerText), undefined, 10000);
    c.unknownCidNoPlayer = !(await page.$('[data-testid=clip-player]'));
    await snap('11-notfound');
    // Falsches Geheimnis: Entschlüsselung schlägt fehl
    await go('about:blank');
    await go(`${url}clip/#s${link.lat.cid}.AAAAAAAAAAAAAAAA`);
    c.wrongSecret = await waitFor(page, () => document.querySelector('[data-testid=clip-error]')?.dataset.error === 'decrypt' && /could not be opened/.test(document.body.innerText), undefined, 10000);
    // Netzfehler
    await page.route(/moments\/clips\//, (x) => x.abort());
    await go('about:blank');
    await go(`${url}clip/#${link.lat.hash}`);
    c.networkError = await waitFor(page, () => document.querySelector('[data-testid=clip-error]')?.dataset.error === 'network' && /could not be loaded/.test(document.body.innerText), undefined, 10000);
    await snap('12-network');
    await page.unroute(/moments\/clips\//);
    // Alte Links (z, j, lang) öffnen weiter die Seite, ohne Hostname als Kopf
    const { deflateRawSync } = await import('node:zlib');
    const short = { v: 1, f: 'audio', s: SRC, a: 3, b: 7, l: 'en', d: 'ltr', h: 'Old link hook' };
    await go('about:blank');
    await go(`${url}clip/#z${deflateRawSync(Buffer.from(JSON.stringify(short))).toString('base64url')}`);
    c.oldZ = await waitFor(page, () => document.querySelector('[data-testid=clip-hook]')?.textContent === 'Old link hook', undefined, 8000);
    const oz = await page.evaluate(() => ({ head: !!document.querySelector('[data-testid=clip-header]'), len: document.querySelector('[data-testid=clip-length]')?.textContent, text: document.body.innerText }));
    c.oldZNoHostname = !oz.head && oz.len === '0:04' && !/127\.0\.0\.1|localhost|\.wav/.test(oz.text);
    await go('about:blank');
    await go(`${url}clip/#j${Buffer.from(JSON.stringify(short)).toString('base64url')}`);
    c.oldJ = await waitFor(page, () => document.querySelector('[data-testid=clip-hook]')?.textContent === 'Old link hook', undefined, 8000);
    await go('about:blank');
    await go(`${url}clip/#${Buffer.from(JSON.stringify({ v: 1, form: 'audio', src: SRC, start: 3, end: 7, hook: 'Old long hook', channel: 'Old Channel', episode: 'Old Episode', lang: 'en', dir: 'ltr' })).toString('base64url')}`);
    c.oldLong = await waitFor(page, () => document.querySelector('[data-testid=clip-channel]')?.textContent === 'Old Channel' && document.querySelector('[data-testid=clip-hook]')?.textContent === 'Old long hook', undefined, 8000);
    await go('about:blank');
    await go(`${url}clip/#kaputt!`);
    c.badHash = await waitFor(page, () => !!document.querySelector('[data-testid=clip-empty]'), undefined, 5000);

    c.pageErrors = errors.length;
    r.errors = errors.slice(0, 3);
  } catch (e) {
    r.error = String(e);
  }
  await browser?.close();
  r.ok = !r.error && Object.entries(c).every(([key, v]) => (key === 'pageErrors' ? v === 0 : v === true));
  console.log(JSON.stringify({ variant: r.variant, ok: r.ok, error: r.error, failed: Object.entries(c).filter(([k, v]) => (k === 'pageErrors' ? v !== 0 : v !== true)).map(([k]) => k) }));
}
writeFileSync(`${out}/result.json`, JSON.stringify(results, null, 1));
if (results.runs.some((x) => !x.ok)) process.exit(1);
