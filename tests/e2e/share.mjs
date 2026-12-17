// E2E Share (Brief 05, Entscheidung 27, Issue 21): der Share-Knopf öffnet das Blatt mit Link zur Clip-Seite, Text in der Sprache des Tracks,
// Kopieren zeigt "Copied". Die Clip-Seite (clip/) rendert Hook, Kanal, Folge und Caption aus dem Hash, das Audio springt auf start und hält bei end,
// YouTube bekommt start und end im IFrame, Text ist eine Passage, Arabisch ist rechtsläufig, ein kaputter Hash zeigt die Hinweiszeile.
// Issue 52: der Link aus der App ist komprimiert ("z" plus deflate-raw, kurze Schlüssel v f s a b l d h) und kurz (unter 250 Zeichen), die Clip-Seite liest
// das komprimierte, das unkomprimierte ("j") und das alte Format (base64url-JSON mit langen Schlüsseln).
// Aufruf: node tests/e2e/share.mjs <url> <ausgabeordner>   (vorher npm run build, dann vite preview)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { webcrypto as crypto } from 'node:crypto';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { chromium, devices, webkit } from 'playwright';
import { onPageError } from './pageerrors.mjs';
import { writeClips } from './clipseal.mjs';

const [url = 'http://127.0.0.1:4173/core/', out = 'pipeline/out/e2e-share'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const FAKE = readFileSync(new URL('./fakeyt.js', import.meta.url), 'utf8');

// Testpool: Video (YouTube-ID), Audio mit Folgenseite, arabisches Audio, Text. Nichts davon ist echt.
const base = (i, extra) => ({
  id: `shar${String(i).padStart(7, '0')}:100`, videoId: `shar${String(i).padStart(7, '0')}`, start: 100, end: 160, channel: `Kanal ${i}`, videoTitle: `Folge ${i}`,
  area: ['beat', 'brain', 'body'][i % 3], topic: ['islam', 'augen', 'kraft'][i % 3], hook: `Share hook ${i}`, context: `Context one ${i}.\nContext two ${i}.`, kind: 'regel', createdAt: '2026-10-20T00:00:00Z',
  cues: [[0, 'Untertitel eins'], [2, 'Untertitel zwei']], excerpt: 'Ein geprüfter Ausschnitt.', lang: 'en', ...extra,
});
const moments = [];
for (let i = 0; i < 6; i++) moments.push(base(i, {}));
for (let i = 6; i < 12; i++) moments.push(base(i, { audio: true, form: 'audio', hls: `${url}e2e/clip.wav?ep=${i}`, url: `https://podcast.test/ep${i}` }));
// Arabische Audio-Momente: Hook und Kontext arabisch, Sprache ar
for (let i = 12; i < 18; i++) moments.push(base(i, { audio: true, form: 'audio', hls: `${url}e2e/clip.wav?ep=${i}`, url: `https://podcast.test/ep${i}`, lang: 'ar', hook: `العين لا تنام ${i}`, context: `الجملة الأولى ${i}.\nالجملة الثانية ${i}.`, channel: `قناة ${i}`, videoTitle: `الحلقة ${i}` }));
for (let i = 18; i < 22; i++) moments.push(base(i, { form: 'text', videoId: `txt-${String(i).padStart(7, '0')}`, sourceUrl: `https://example.org/source/${i}`, excerpt: `Satz eins ${i}.\nSatz zwei ${i}.` }));
// Reserve: weitere englische Audio-Momente, damit der Feed bei den vielen Blatt-Öffnungen und Sprüngen nie auf der Endseite steht
for (let i = 30; i < 60; i++) moments.push(base(i, { audio: true, form: 'audio', hls: `${url}e2e/clip.wav?ep=${i}`, url: `https://podcast.test/ep${i}` }));
// Runde 66: ein lateinisches Audio mit langer Überschrift und ein arabisches mit langer Überschrift (für die Zitatkarte). Alle Audio-Momente haben ein sk (kurzer Link).
moments[6].hook = 'A long example hook that runs over many words so that the quote card has to wrap it over several lines and use the smaller type size on the card';
moments[13].hook = 'هذا عنوان تجريبي طويل لاختبار عدد الأسطر على بطاقة الاقتباس وكيف يلتف النص على عدة أسطر في المساحة المتاحة';
const clipRec = (m) => ({ v: 2, f: 'audio', s: m.hls, a: m.start, b: m.end, l: m.lang, d: m.lang === 'ar' ? 'rtl' : 'ltr', h: m.hook, c: m.channel, e: m.videoTitle, u: m.url, r: m.area, q: m.cues });
const audioMoments = moments.filter((m) => m.form === 'audio');
const written = writeClips('dist/moments/clips', Object.fromEntries(audioMoments.map((m) => [m.id, clipRec(m)])));
for (const m of audioMoments) m.sk = written[m.id].sk;
const raw = crypto.getRandomValues(new Uint8Array(32));
const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
const iv = crypto.getRandomValues(new Uint8Array(12));
const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify({ updatedAt: '2026-10-23T00:00:00Z', lastRun: '2026-10-23T00:00:00Z', moments })));
const poolBody = JSON.stringify({ v: 1, iv: Buffer.from(iv).toString('base64url'), ct: Buffer.from(ct).toString('base64url') });
const k = Buffer.from(raw).toString('base64url');

// Stille WAV-Datei, 10 s, 8 kHz, 8 Bit mono, als "Original beim Host" über den Vorschau-Server (dist/e2e). Über route() ausgelieferte Medien
// kann kein Browser spulen (keine Range-Antworten), WebKit lädt sie gar nicht, darum eine echte Datei.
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

const b64url = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
// Neue Formate (Issue 52): kurze Schlüssel, "z" komprimiert, "j" unkomprimiert
const shortOf = (o) => ({ v: 1, f: o.form, s: o.src, a: o.start, b: o.end, l: o.lang, d: o.dir, h: o.hook });
const zHash = (o) => 'z' + deflateRawSync(Buffer.from(JSON.stringify(shortOf(o)))).toString('base64url');
const jHash = (o) => 'j' + Buffer.from(JSON.stringify(shortOf(o))).toString('base64url');
/** Liest jeden der drei Hash-Formen und gibt die Rohfelder zurück (kurze Schlüssel bleiben kurz, damit der Test die Feldliste prüfen kann) */
const decode = (hash) => {
  const h = hash.replace(/^#/, '');
  if (h[0] === 'z') return JSON.parse(inflateRawSync(Buffer.from(h.slice(1), 'base64url')).toString('utf8'));
  if (h[0] === 'j') return JSON.parse(Buffer.from(h.slice(1), 'base64url').toString('utf8'));
  return JSON.parse(Buffer.from(h, 'base64url').toString('utf8'));
};
const clipAudio = { v: 1, form: 'audio', src: `${url}e2e/clip.wav`, start: 3, end: 5, hook: 'Clip hook from the hash', context: 'Caption line one.\nCaption line two.', channel: 'Clip channel', episode: 'Episode 7', lang: 'en', dir: 'ltr', url: 'https://podcast.test/ep7' };
const clipAr = { ...clipAudio, hook: 'العين لا تنام', context: 'الجملة الأولى.\nالجملة الثانية.', channel: 'قناة الطب', episode: 'الحلقة ٣', lang: 'ar', dir: 'rtl' };
const clipYt = { v: 1, form: 'video', src: 'dQw4w9WgXcQ', start: 61, end: 95, hook: 'Video hook', channel: 'Video channel', episode: 'Talk 3', lang: 'en', dir: 'ltr' };
const clipText = { v: 1, form: 'text', src: 'https://example.org/article', start: 0, end: 0, hook: 'Text hook', context: 'Passage one.\nPassage two.\nPassage three.', channel: 'Author', episode: 'Book', lang: 'de', dir: 'ltr' };
const clipFail = { ...clipAudio, src: 'https://nohost.test/ep.m3u8', url: undefined };

const waitFor = async (page, fn, arg, timeout = 15000) => { try { await page.waitForFunction(fn, arg, { timeout }); return true; } catch { return false; } };
const results = { at: new Date().toISOString(), runs: [] };
for (const [name, type] of [['webkit', webkit], ['chromium', chromium]]) {
  const r = { variant: name, checks: {} };
  const c = r.checks;
  results.runs.push(r);
  let browser;
  try {
    browser = await type.launch(process.env.E2E_CHROME && type === chromium ? { executablePath: process.env.E2E_CHROME } : {});
    const ctx = await browser.newContext({ ...devices['iPhone 15'], serviceWorkers: 'block' });
    await ctx.route('https://www.youtube.com/iframe_api', (x) => x.fulfill({ contentType: 'text/javascript', body: FAKE }));
    await ctx.route(/i\.ytimg\.com|fonts\.g/, (x) => x.abort());
    await ctx.route(/moments\/pool\.enc/, (x) => x.fulfill({ contentType: 'application/json', body: poolBody }));
    await ctx.route('https://nohost.test/**', (x) => x.abort());
    await ctx.route('https://www.youtube-nocookie.com/**', (x) => x.fulfill({ contentType: 'text/html', body: '<!doctype html><title>yt</title>' }));
    const page = await ctx.newPage();
    // Zwischenablage nachgebaut: der Runner hat keine, der Text landet in window.__copied
    await page.addInitScript(() => {
      window.__copied = null;
      const clip = { writeText: (t) => { window.__copied = t; return Promise.resolve(); } };
      Object.defineProperty(navigator, 'clipboard', { value: clip, configurable: true });
      Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    });
    const errors = [];
    page.on('pageerror', onPageError(errors));

    // ---- App: Share-Knopf, Blatt, Link, Kopieren ----
    // Wie moments.mjs: erst ohne Schlüssel laden, dann mit #k=, sonst kommt WebKit beim Kaltstart nicht bis zum Feed
    await page.goto(url + '?now=2026-10-23');
    await page.goto('about:blank');
    await page.goto(`${url}?now=2026-10-23&seed=3#k=${k}`);
    c.feedLoaded = await waitFor(page, () => !!window.__core?.moment(), undefined, 30000);
    // Runde 77: im Video-Reiter stehen Like, Save, Share, More in der schwebenden Leiste (ph-bar, ohne die Play-Taste).
    // Runde 45: unter 768 px zeigt die App die iPhone-Ansicht (iPhone 15, 393 px). Die Aktionen sind dort die Tasten Like, Save, Share, More der Leiste,
    // die Quelle sitzt als eigene Taste in der Chipzeile. Der Schutz bleibt: genau diese Tasten in dieser Reihenfolge, alle als Haupttasten markiert, mindestens 44 px, Share aktiv.
    const col = await page.evaluate(() => [...document.querySelectorAll('[data-testid=ph-bar] button:not([data-testid=ctl-play])')].map((b) => ({ id: b.dataset.testid, dis: b.disabled, primary: b.dataset.primary, w: b.getBoundingClientRect().width, h: b.getBoundingClientRect().height })));
    const src = await page.evaluate(() => { const b = document.querySelector('[data-testid=source]'); const r = b?.getBoundingClientRect(); return { n: document.querySelectorAll('[data-testid=source]').length, dis: b?.disabled, primary: b?.dataset.primary, w: r?.width ?? 0, h: r?.height ?? 0 }; });
    r.column = { col, src };
    c.columnUnchanged = col.map((x) => x.id).join() === 'like,save,share,more' && col.every((x) => x.primary === 'true' && x.w >= 43.5 && x.h >= 43.5)
      && src.n === 1 && src.dis === false && src.primary === 'true' && src.w >= 43.5 && src.h >= 43.5 && (await page.locator('.vactions').count()) === 0;
    c.shareEnabled = col.find((x) => x.id === 'share')?.dis === false;
    const m0 = await page.evaluate(() => window.__core.moment());
    await page.click('[data-testid=share]');
    c.sheetOpens = await waitFor(page, () => !!document.querySelector('[data-testid=share-sheet]'), undefined, 5000);
    await page.screenshot({ path: `${out}/${name}-1-share-sheet.png` });
    const sheet = await page.evaluate(() => ({ url: document.querySelector('[data-testid=share-url]')?.dataset.url ?? '', shown: document.querySelector('[data-testid=share-url]')?.textContent ?? '', hook: document.querySelector('.share-hook')?.textContent ?? '', rows: [...document.querySelectorAll('[data-testid=share-system],[data-testid=share-link],[data-testid=share-copy]')].map((b) => b.disabled) }));
    r.sheet = { url: sheet.url.slice(0, 80), hook: sheet.hook };
    c.linkUnderBase = sheet.url.startsWith(`${url}clip/#`);
    // Im Blatt steht nur der Anfang des Links (Host, Pfad, Hash-Anfang), damit die Zeilen Share und Copy im Blatt bleiben
    c.linkShownShort = sheet.shown.length < 60 && sheet.shown.startsWith(`${url.replace(/^https?:\/\//, '')}clip/#`) && sheet.shown.endsWith('…');
    let payload = null;
    try { payload = decode(sheet.url.split('#')[1]); } catch {}
    r.payload = payload;
    // Issue 52: nur noch acht Felder mit kurzen Schlüsseln im Link, Kanal, Folge und Kontext stehen im Text
    c.linkHasPayload = !!payload && payload.v === 1 && payload.f === 'video' && payload.s === m0.videoId && payload.a === m0.start && payload.b === m0.end && payload.h === m0.hook && payload.l === 'en' && payload.d === 'ltr';
    // Nichts aus dem Pool, kein Schlüssel: keine Moment-ID, kein k=, keine Felder außer den vereinbarten
    const allowed = ['v', 'f', 's', 'a', 'b', 'l', 'd', 'h'];
    c.linkNoSecrets = !!payload && !JSON.stringify(payload).includes(m0.id) && !sheet.url.includes(k) && !sheet.url.includes('k=') && Object.keys(payload).every((x) => allowed.includes(x));
    // Issue 52: komprimiert und kurz. Max' erster echter Link hatte rund 1000 Zeichen.
    r.linkLength = sheet.url.length;
    c.linkCompressed = sheet.url.split('#')[1]?.[0] === 'z';
    c.linkShort = sheet.url.length < 250;
    c.sheetRowsActive = sheet.rows.length === 3 && sheet.rows.every((d) => d === false) && sheet.hook === m0.hook;
    await page.click('[data-testid=share-copy]');
    c.copiedToast = await waitFor(page, () => document.querySelector('[data-testid=toast]')?.textContent === 'Copied', undefined, 3000);
    c.sheetClosesAfterCopy = await waitFor(page, () => !document.querySelector('[data-testid=share-sheet]'), undefined, 3000);
    const copied = await page.evaluate(() => window.__copied);
    r.copied = copied;
    // Text: Hook, Kontext in einer Zeile, Kanal · Folge · m:ss, dann der Link. Kein englisches Etikett.
    // Runde 66: drei Zeilen (Überschrift, Kanal · Folge, Link), keine Zeitmarke, kein Kontext
    c.copiedText = typeof copied === 'string' && copied.startsWith(`${m0.hook}\n${m0.channel} · ${m0.videoTitle}\n${url}clip/#`) && copied.split('\n').length === 3 && !/Channel:|Episode:|1:40|Context/.test(copied);
    // Blatt für den Moment öffnen, der gerade steht (der Feed springt bei den nachgebauten Quellen von selbst weiter): wartet auf den Share-Knopf und liest den Moment im selben Aufruf
    const openShareNow = async () => {
      for (let k = 0; k < 60; k++) {
        const m = await page.evaluate(() => { const m = window.__core.moment(); const b = document.querySelector('[data-testid=share]'); if (!m || !b || b.disabled || document.querySelector('[data-testid=share-sheet]')) return null; b.click(); return m; });
        if (m && (await waitFor(page, () => !!document.querySelector('[data-testid=share-sheet]'), undefined, 2500))) return m;
        await page.waitForTimeout(150);
      }
      r.openShareNowFailed = await page.evaluate(() => ({ m: window.__core.moment()?.id ?? null, btn: !!document.querySelector('[data-testid=share]'), dis: document.querySelector('[data-testid=share]')?.disabled ?? null, sheet: !!document.querySelector('[data-testid=share-sheet]'), tab: document.querySelector('[data-testid=form-switch] [aria-pressed=true], [data-testid=form-switch] [aria-selected=true]')?.textContent ?? null, url: location.href, body: document.body.innerText.slice(0, 200) }));
      await page.screenshot({ path: `${out}/${name}-openShareNow-failed.png` });
      return null;
    };
    // Share-Link-Zeile ohne navigator.share: fällt auf die Zwischenablage zurück
    await openShareNow();
    await page.waitForSelector('[data-testid=share-sheet]');
    await page.click('[data-testid=share-system]');
    c.systemFallsBackToCopy = await waitFor(page, () => document.querySelector('[data-testid=toast]')?.textContent === 'Copied' && !document.querySelector('[data-testid=share-sheet]'), undefined, 5000);

    // Die Quellen der Testmomente laden nicht, der Feed springt von selbst weiter. Darum öffnet derselbe Aufruf das Blatt und liest den Moment, für den es geöffnet wird,
    // und der Weg zum Moment wird bei Bedarf wiederholt.
    const openShareFor = async (momentId) => {
      let mm = null;
      let reached = false;
      await waitFor(page, () => !document.querySelector('[data-testid=share-sheet]'), undefined, 4000); // Blatt vom vorigen Schritt ist zu
      for (let k = 0; k < 10 && !mm; k++) {
        await page.evaluate((i) => window.__core.arrange([i]), momentId);
        // Steht der Feed schon hinter dem Ende (Endseite), liegt der Moment nach arrange() bereits auf dem aktuellen Platz: dann kein next()
        await page.evaluate((i) => { if (window.__core.moment()?.id !== i) window.__core.next?.(); }, momentId);
        reached = await waitFor(page, (i) => window.__core.moment()?.id === i, momentId, 4000);
        mm = await page.evaluate((id) => {
          const m = window.__core.moment();
          const b = document.querySelector('[data-testid=share]');
          if (!m || m.id !== id || !b || b.disabled) return null;
          window.__shared = null;
          performance.clearMeasures('core-share-card');
          b.click();
          return m;
        }, momentId);
        // Öffnet das Blatt nicht (der Feed war schon weiter), noch einmal
        if (mm && !(await waitFor(page, () => !!document.querySelector('[data-testid=share-sheet]'), undefined, 2500))) mm = null;
      }
      if (!mm) r.openShareForFailed = await page.evaluate((id) => ({ want: id, m: window.__core.moment()?.id ?? null, btn: !!document.querySelector('[data-testid=share]'), dis: document.querySelector('[data-testid=share]')?.disabled ?? null, sheet: !!document.querySelector('[data-testid=share-sheet]'), form: window.__core.moment()?.form ?? null, q: window.__core.queue().length, inQ: window.__core.queue().includes(id), seen: [].concat(window.__core.seen?.() ?? []).length, rej: JSON.stringify(window.__core.rejected?.() ?? null).slice(0, 300) }), momentId);
      return { mm, reached };
    };

    // Arabisches Audio: Text und Link arabisch, dir rtl, Audio-Datei als src, Folgenseite als url
    await page.click('[data-testid=form-switch] button:has-text("Audio")');
    c.audioTab = await waitFor(page, () => window.__core.moment()?.form === 'audio', undefined, 10000);
    const ids = await page.evaluate(() => window.__core.queue());
    const arId = ids.find((id) => Number(id.slice(4, 11)) >= 12 && Number(id.slice(4, 11)) < 18);
    r.arId = arId;
    const ar0 = await openShareFor(arId);
    c.arabicReached = !!arId && ar0.reached;
    const ma = ar0.mm;
    await page.waitForSelector('[data-testid=share-sheet]');
    const urlA = await page.evaluate(() => document.querySelector('[data-testid=share-url]')?.dataset.url ?? '');
    // Runde 66: mit sk der kurze Link (#s<cid>.<sk>), nichts aus dem Moment im Klartext
    c.audioPayload = new RegExp('^s[A-Za-z0-9_-]{7}\\.[A-Za-z0-9_-]{16}$').test(urlA.split('#')[1] ?? '') && !urlA.includes(ma.hls) && !urlA.includes(ma.id) && !urlA.includes(ma.hook);
    r.linkLengthAudio = urlA.length;
    c.audioLinkShort = urlA.length <= 70 && urlA.startsWith(`${url}clip/#s`);
    await page.screenshot({ path: `${out}/${name}-2-share-audio.png` });
    await page.click('[data-testid=share-copy]');
    const copiedA = await page.evaluate(() => window.__copied);
    c.arabicTextNotEnglish = ma.lang === 'ar' ? typeof copiedA === 'string' && copiedA.startsWith(ma.hook) && copiedA.split('\n').length === 3 && /[؀-ۿ]/.test(copiedA.split('\n')[1]) && !/Context|Channel/.test(copiedA) : true;
    const clipFromApp = urlA;

    // ---- Zitatkarte und Nachricht (Runde 66, Teil B): navigator.share bekommt die PNG-Karte (1080 x 1080) und zwei Zeilen Text ----
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
      Object.defineProperty(navigator, 'share', { value: (d) => { window.__shared = d; return Promise.resolve(); }, configurable: true });
    });
    const COLORS = { beat: [212, 169, 76], brain: [165, 148, 255], body: [74, 222, 128] };
    const shareCard = async (momentId, tag) => {
      const { mm, reached } = await openShareFor(momentId);
      await page.waitForSelector('[data-testid=share-sheet]');
      const sheetUrl = await page.evaluate(() => document.querySelector('[data-testid=share-url]')?.dataset.url ?? '');
      await page.click('[data-testid=share-system]');
      const shared = await waitFor(page, () => !!window.__shared, undefined, 5000);
      const a = await page.evaluate(async (colors) => {
        const d = window.__shared;
        const f = d?.files?.[0];
        if (!f) return { files: d?.files?.length ?? 0, text: d?.text ?? null };
        const bmp = await createImageBitmap(f);
        const cv = document.createElement('canvas');
        cv.width = bmp.width; cv.height = bmp.height;
        const cx = cv.getContext('2d');
        cx.drawImage(bmp, 0, 0);
        const { data } = cx.getImageData(0, 0, bmp.width, bmp.height);
        const W = bmp.width;
        const isBg = (x, y) => { const i = (y * W + x) * 4; return Math.abs(data[i] - 11) <= 8 && Math.abs(data[i + 1] - 14) <= 8 && Math.abs(data[i + 2] - 19) <= 8; };
        let outside = 0;
        for (let y = 0; y < bmp.height; y++) for (let x = 0; x < W; x++) if ((x < 94 || x >= 986 || y < 94 || y >= 986) && !isBg(x, y)) outside++;
        // Überschrift: Zeilenbänder zwischen oberer Zeile (bis y 143) und unterem Block (ab y 843, mit Link-Zeile Runde 90)
        const rows = [];
        let minX = 9999, maxX = -1;
        for (let y = 150; y < 838; y++) {
          let any = false;
          for (let x = 96; x < 984; x++) if (!isBg(x, y)) { any = true; if (x < minX) minX = x; if (x > maxX) maxX = x; }
          rows.push(any);
        }
        const inkTop = rows.indexOf(true);
        const inkBottom = rows.lastIndexOf(true);
        const bands = [];
        let start = -1, gap = 0;
        rows.forEach((v, i) => { if (v) { if (start < 0) start = i; gap = 0; } else if (start >= 0 && ++gap > 8) { bands.push([start, i - gap]); start = -1; } });
        if (start >= 0) bands.push([start, rows.length - 1]);
        const px = (x, y) => { const i = (y * W + x) * 4; return [data[i], data[i + 1], data[i + 2]]; };
        // Unten: Kanalzeile weiß, Meta grau (irgendein Pixel nahe der Farbe)
        const find = (y0, y1, rgb) => { for (let y = y0; y < y1; y++) for (let x = 96; x < 984; x++) { const p = px(x, y); if (Math.abs(p[0] - rgb[0]) < 6 && Math.abs(p[1] - rgb[1]) < 6 && Math.abs(p[2] - rgb[2]) < 6) return true; } return false; };
        const dot = { l: px(106, 119), r: px(974, 119) };
        const png = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(f); });
        const ms = performance.getEntriesByName('core-share-card').map((e) => e.duration);
        return { w: bmp.width, h: bmp.height, type: f.type, name: f.name, files: d.files.length, text: d.text, outside, bands: bands.length, inkTop, inkBottom, minX, maxX, dot, whiteBottom: find(848, 984, [255, 255, 255]), mutedBottom: find(848, 984, [154, 163, 173]), mutedTop: find(96, 144, [154, 163, 173]), png, ms };
      }, COLORS);
      if (a.png) writeFileSync(`${out}/${name}-card-${tag}.png`, Buffer.from(a.png.split(',')[1], 'base64'));
      return { reached, shared, a, mm, sheetUrl };
    };
    const ids2 = await page.evaluate(() => window.__core.queue());
    const idOf = (n) => ids2.find((id) => Number(id.slice(4, 11)) === n) ?? `shar${String(n).padStart(7, '0')}:100`;
    r.cards = {};
    for (const [tag, n] of [['short', 7], ['long', 6], ['ar-short', 12], ['ar-long', 13]]) {
      const x = await shareCard(idOf(n), tag);
      const { a, mm } = x;
      r.cards[tag] = { ...a, png: undefined, text: a.text };
      const lines = (a.text ?? '').split('\n');
      const cu = `card ${tag}`;
      c[`${cu} geteilt`] = x.reached && x.shared && a.files === 1 && a.type === 'image/png' && a.name === 'core-clip.png';
      c[`${cu} 1080x1080`] = a.w === 1080 && a.h === 1080;
      // Nachricht mit Karte: genau zwei Zeilen, Kanal · Folge, dann der Link; die Überschrift steht auf der Karte
      c[`${cu} text zwei Zeilen`] = lines.length === 2 && lines[0] === `${mm.channel} · ${mm.videoTitle}` && lines[1] === x.sheetUrl && !lines[0].includes(mm.hook);
      // Nichts außerhalb der Ränder (96 px), Zeilenzahl der Überschrift
      c[`${cu} innerhalb der Ränder`] = a.outside === 0;
      // Zeilenzahl aus der Höhe der Tinte (Zeilenabstand 1,3 mal Schrift, 54 px bei langen Überschriften). Arabische Zeilen berühren sich, darum zählen Bänder dort nicht.
      const size = tag === 'short' || tag === 'ar-short' ? 76 : 54;
      const est = Math.round((a.inkBottom - a.inkTop - 0.7 * size) / (size * 1.3)) + 1;
      r.cards[tag].estLines = est;
      c[`${cu} Zeilen`] = tag === 'short' || tag === 'ar-short' ? est >= 1 && est <= 2 : est >= 3 && est <= 7;
      const rtl = tag.startsWith('ar');
      // Ausrichtung: links beginnend bei 96 (lateinisch), rechts endend bei 984 (arabisch, rtl)
      c[`${cu} Ausrichtung`] = rtl ? a.maxX >= 970 && a.maxX <= 984 : a.minX >= 94 && a.minX <= 116;
      const col = COLORS[mm.area];
      const dp = rtl ? a.dot.r : a.dot.l;
      c[`${cu} Bereichsfarbe`] = Math.abs(dp[0] - col[0]) < 8 && Math.abs(dp[1] - col[1]) < 8 && Math.abs(dp[2] - col[2]) < 8;
      c[`${cu} unten und oben`] = a.whiteBottom && a.mutedBottom && a.mutedTop;
      r.cards[tag].ms = a.ms;
      c[`${cu} Erzeugungszeit`] = a.ms.length >= 1 && a.ms[0] < 1500;
    }
    // Ohne Dateien (canShare falsch): nur Text, drei Zeilen mit Überschrift davor
    await page.evaluate(() => { Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true }); window.__shared = null; });
    const hookNow = (await openShareFor(idOf(15))).mm?.hook;
    await page.waitForSelector('[data-testid=share-sheet]');
    await page.click('[data-testid=share-system]');
    c.noFilesFallsBackToText = await waitFor(page, () => !!window.__shared, undefined, 5000);
    const sh = await page.evaluate((hook) => ({ files: window.__shared?.files?.length ?? 0, text: window.__shared?.text ?? '', hook }), hookNow);
    c.noFilesThreeLines = sh.files === 0 && sh.text.split('\n').length === 3 && sh.text.startsWith(`${sh.hook}\n`);
    // Abbruch durch den Nutzer (AbortError): keine Fehlermeldung, kein Kopieren
    await waitFor(page, () => !document.querySelector('[data-testid=share-sheet]'), undefined, 4000); // Blatt vom vorigen Schritt ist zu, bevor das nächste geöffnet wird
    await page.evaluate(() => { window.__copied = null; Object.defineProperty(navigator, 'share', { value: () => Promise.reject(Object.assign(new Error('x'), { name: 'AbortError' })), configurable: true }); });
    await openShareFor(idOf(16));
    await page.waitForSelector('[data-testid=share-sheet]');
    await page.click('[data-testid=share-system]');
    await page.waitForTimeout(500);
    // Runde 90: die Nachricht mit Link liegt schon vor dem Teilen in der Zwischenablage (Antwort auf: WhatsApp verwirft den Text bei Dateien). Bei Abbruch bleibt es dabei, ohne Meldung.
    c.abortSilent = !(await page.evaluate(() => document.querySelector('[data-testid=toast]')?.textContent)) && (await page.evaluate(() => window.__copied ?? '')).includes('clip/#');
    await page.evaluate(() => { window.__copied = null; window.__order = []; Object.defineProperty(navigator, 'share', { value: (d) => { window.__order.push('share'); window.__shared = d; return new Promise(() => {}); }, configurable: true }); const w = navigator.clipboard.writeText; Object.defineProperty(navigator.clipboard, 'writeText', { value: (t) => { window.__order.push('clip'); window.__copied = t; return Promise.resolve(); }, configurable: true }); });
    if (!(await page.$('[data-testid=share-sheet]'))) await openShareFor(idOf(17));
    await page.waitForSelector('[data-testid=share-sheet]');
    await page.evaluate(() => { window.__shared = null; });
    await page.click('[data-testid=share-system]');
    c.clipBeforeShare = await waitFor(page, () => window.__order?.length >= 2, undefined, 4000) && (await page.evaluate(() => window.__order.join(','))) === 'clip,share';
    c.shareHintShown = await waitFor(page, () => document.querySelector('[data-testid=share-hint]')?.textContent === 'Link copied. Paste it as the caption.', undefined, 4000);
    c.shareHintNoDash = !/[\u2013\u2014]/.test((await page.evaluate(() => document.querySelector('[data-testid=share-hint]')?.textContent ?? '')));
    // Zwischenablage ohne Funktion darf das Teilen nicht verhindern
    await page.evaluate(() => { window.__order = []; window.__shared = null; Object.defineProperty(navigator.clipboard, 'writeText', { value: () => { throw new Error('nope'); }, configurable: true }); });
    await page.click('[data-testid=share-system]');
    c.clipErrorStillShares = await waitFor(page, () => window.__order?.includes('share'), undefined, 4000);
    // "Share link": nur Text, kein Bild, title/text/url getrennt
    await page.evaluate(() => { window.__order = []; window.__shared = null; });
    await page.click('[data-testid=share-link]');
    c.shareLinkCalled = await waitFor(page, () => !!window.__shared, undefined, 4000);
    const sl = await page.evaluate(() => ({ keys: Object.keys(window.__shared ?? {}).sort().join(','), files: window.__shared?.files, title: window.__shared?.title ?? '', text: window.__shared?.text ?? '', url: window.__shared?.url ?? '', sheetUrl: document.querySelector('[data-testid=share-url]')?.dataset.url ?? '' }));
    r.shareLink = { keys: sl.keys, title: sl.title.length, text: sl.text.length };
    c.shareLinkNoFile = sl.keys === 'text,title,url' && sl.files === undefined;
    c.shareLinkFields = sl.url === sl.sheetUrl && sl.url.includes('clip/#') && sl.title.length > 0 && !sl.text.includes(sl.url);
    await page.evaluate(() => { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); });

    // ---- Clip-Seite ----
    const clip = await ctx.newPage();
    const clipErrors = [];
    clip.on('pageerror', onPageError(clipErrors));
    await clip.emulateMedia({ colorScheme: 'dark' });
    await clip.goto(`${url}clip/#${b64url(clipAudio)}`);
    // Issue 55: der Inhalt kommt asynchron aus dem Hash (Issue 52). Gewartet wird, bis Hook und Titel da sind, nicht nur bis das Element steht.
    c.clipRenders = await waitFor(clip, (h) => document.querySelector('[data-testid=clip-view] [data-testid=clip-hook]')?.textContent === h && document.title.startsWith(h), clipAudio.hook, 10000);
    const cv = await clip.evaluate(() => ({
      form: document.querySelector('[data-testid=clip-view]')?.dataset.form, dir: document.documentElement.dir, title: document.title,
      channel: document.querySelector('[data-testid=clip-channel]')?.textContent, episode: document.querySelector('[data-testid=clip-episode]')?.textContent, hook: document.querySelector('[data-testid=clip-hook]')?.textContent,
      link: document.querySelector('[data-testid=clip-open]')?.getAttribute('href'),
      audio: !!document.querySelector('[data-testid=clip-audio]'), start: document.querySelector('[data-testid=clip-audio]')?.dataset.start, play: !!document.querySelector('[data-testid=clip-play]'),
      bg: getComputedStyle(document.body).backgroundColor, fg: getComputedStyle(document.body).color, nothingLocked: !document.body.innerText.includes('locked'),
    }));
    r.clip = cv;
    c.clipHook = cv.hook === clipAudio.hook && cv.title.startsWith(clipAudio.hook);
    // Runde 66: Kopf mit Kanal und Folge (alter Link trägt sie noch), keine Caption mehr
    c.clipChannelEpisode = cv.channel === clipAudio.channel && cv.episode === clipAudio.episode;
    c.clipEpisodeLink = cv.link === clipAudio.url;
    c.clipAudioElement = cv.audio && cv.start === '3' && cv.play && cv.form === 'audio' && cv.dir === 'ltr' && cv.nothingLocked;
    await clip.screenshot({ path: `${out}/${name}-3-clip-dark.png` });
    await clip.emulateMedia({ colorScheme: 'light' });
    // Die Farben blenden über (Tokens mit @property, 400 ms), darum erst nach der Überblendung lesen
    await clip.waitForTimeout(700);
    const light = await clip.evaluate(() => ({ bg: getComputedStyle(document.body).backgroundColor, fg: getComputedStyle(document.body).color }));
    // Runde 66: die Clip-Seite hat eine feste dunkle Fläche (#0B0E13), auch bei hellem Gerät
    c.clipFixedDark = light.bg === 'rgb(11, 14, 19)' && cv.bg === 'rgb(11, 14, 19)';
    await clip.screenshot({ path: `${out}/${name}-3-clip-light.png` });
    await clip.emulateMedia({ colorScheme: 'dark' });
    // Play: Audio springt auf start und hält bei end
    await clip.click('[data-testid=clip-play]');
    c.audioJumpsToStart = await waitFor(clip, () => { const a = document.querySelector('[data-testid=clip-audio]'); return !!a && Math.abs(a.currentTime - 3) < 0.6 || (a && a.currentTime >= 3 && a.currentTime <= 5.5); }, undefined, 8000);
    const t0 = await clip.evaluate(() => document.querySelector('[data-testid=clip-audio]')?.currentTime);
    r.audioT0 = t0;
    c.audioStopsAtEnd = await waitFor(clip, () => { const a = document.querySelector('[data-testid=clip-audio]'); return !!a && a.paused && a.currentTime >= 4.5 && document.querySelector('[data-testid=clip-player]')?.dataset.phase === 'done'; }, undefined, 12000);
    r.audioT1 = await clip.evaluate(() => document.querySelector('[data-testid=clip-audio]')?.currentTime);
    c.audioNeverBeforeStart = typeof t0 === 'number' && t0 >= 2.9;

    // Arabisch: rechtsläufig, arabische Schrift
    await clip.goto(`${url}clip/#${b64url(clipAr)}`);
    await clip.waitForSelector('[data-testid=clip-view]');
    const ar = await clip.evaluate(() => ({ dir: document.querySelector('[data-testid=clip-view]')?.getAttribute('dir'), html: document.documentElement.dir, lang: document.documentElement.lang, font: getComputedStyle(document.querySelector('[data-testid=clip-hook]')).fontFamily, phase: document.querySelector('[data-testid=clip-player]')?.dataset.phase }));
    r.ar = ar;
    c.clipRtl = ar.dir === 'rtl' && ar.html === 'rtl' && ar.lang === 'ar' && /Arabic|Geeza/.test(ar.font);
    // Neuer Link in derselben Seite: der Player beginnt frisch, nicht am Ende des vorigen Clips
    c.clipFreshPlayer = ar.phase === 'idle';
    await clip.screenshot({ path: `${out}/${name}-4-clip-rtl.png` });

    // YouTube: IFrame mit start und end, ohne Cookies
    await clip.goto(`${url}clip/#${b64url(clipYt)}`);
    await clip.waitForSelector('[data-testid=clip-view]');
    const yt = await clip.evaluate(() => ({ src: document.querySelector('[data-testid=clip-youtube]')?.getAttribute('src'), link: document.querySelector('[data-testid=clip-open]')?.getAttribute('href') }));
    r.yt = yt;
    c.clipYoutube = !!yt.src && yt.src.startsWith('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?') && yt.src.includes('start=61') && yt.src.includes('end=95') && yt.link === 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=61';

    // Text: Passage, kein Medium
    await clip.goto(`${url}clip/#${b64url(clipText)}`);
    await clip.waitForSelector('[data-testid=clip-view]');
    const tx = await clip.evaluate(() => ({ n: document.querySelectorAll('[data-testid=clip-text] p').length, media: !!document.querySelector('[data-testid=clip-media], audio, video'), link: document.querySelector('[data-testid=clip-open]')?.getAttribute('href') }));
    c.clipText = tx.n === 3 && !tx.media && tx.link === clipText.src;
    await clip.screenshot({ path: `${out}/${name}-5-clip-text.png` });

    // Host spielt nicht: Link zur Folge mit Zeitstempel. Der Fehler kommt je nach Browser schon beim Laden oder erst beim Tipp auf Play.
    await clip.goto(`${url}clip/#${b64url(clipFail)}`);
    await clip.waitForSelector('[data-testid=clip-play], [data-testid=clip-fail]');
    if (await clip.$('[data-testid=clip-play]')) await clip.click('[data-testid=clip-play]').catch(() => {});
    c.clipFailShowsLink = await waitFor(clip, () => document.querySelector('[data-testid=clip-fail] a')?.getAttribute('href') === 'https://nohost.test/ep.m3u8#t=3', undefined, 10000);
    await clip.screenshot({ path: `${out}/${name}-6-clip-fail.png` });

    // Kaputter Hash
    await clip.goto(`${url}clip/#kaputt!`);
    c.clipBadHash = await waitFor(clip, () => !!document.querySelector('[data-testid=clip-empty]'), undefined, 5000);

    // Issue 52: neues komprimiertes Format ("z") ohne Kanal, Folge, Caption. Kopfzeile zeigt den Host der Quelle, der Link führt zur Quelle ab Start.
    await clip.goto(`${url}clip/#${zHash(clipAudio)}`);
    c.clipZRenders = await waitFor(clip, (h) => document.querySelector('[data-testid=clip-view] [data-testid=clip-hook]')?.textContent === h && document.title.startsWith(h), clipAudio.hook, 10000);
    const zv = await clip.evaluate(() => ({ hook: document.querySelector('[data-testid=clip-hook]')?.textContent, header: !!document.querySelector('[data-testid=clip-header]'), link: document.querySelector('[data-testid=clip-open]')?.getAttribute('href'), start: document.querySelector('[data-testid=clip-audio]')?.dataset.start, title: document.title, text: document.body.innerText }));
    r.clipZ = { ...zv, text: undefined };
    // Neue Links tragen keinen Kanal: kein Kopf, und der Hostname der Quelle steht nirgends als Etikett
    c.clipZContent = zv.hook === clipAudio.hook && !zv.header && !zv.text.includes(new URL(url).hostname) && zv.link === `${clipAudio.src}#t=3` && zv.start === '3' && zv.title.startsWith(clipAudio.hook);
    await clip.screenshot({ path: `${out}/${name}-8-clip-kurzlink.png` });
    // Unkomprimierter Fallback ("j", Browser ohne CompressionStream)
    await clip.goto(`${url}clip/#${jHash(clipAr)}`);
    c.clipJRenders = await waitFor(clip, (h) => document.querySelector('[data-testid=clip-hook]')?.textContent === h && document.documentElement.dir === 'rtl', clipAr.hook, 10000);
    // Kaputte Kompression
    await clip.goto(`${url}clip/#zAAAA`);
    c.clipBadZ = await waitFor(clip, () => !!document.querySelector('[data-testid=clip-empty]'), undefined, 5000);

    // Der Link aus der App selbst öffnet die Seite mit dem Moment
    await clip.goto(clipFromApp);
    c.appLinkOpens = await waitFor(clip, (h) => document.querySelector('[data-testid=clip-hook]')?.textContent === h, ma.hook, 10000);
    // Arabischer Moment: die geöffnete Clip-Seite setzt Überschrift und Seite auf rtl
    c.arabicRtl = ma.lang === 'ar' && await clip.evaluate(() => getComputedStyle(document.querySelector('[data-testid=clip-hook]')).direction === 'rtl' && document.documentElement.dir === 'rtl');
    await clip.screenshot({ path: `${out}/${name}-7-clip-from-app.png` });

    c.pageErrors = errors.length + clipErrors.length;
    r.errors = [...errors, ...clipErrors].slice(0, 3);
  } catch (e) {
    r.error = String(e);
  }
  await browser?.close();
  r.ok = !r.error && Object.entries(c).every(([key, v]) => (key === 'pageErrors' ? v === 0 : v === true));
  console.log(JSON.stringify(r));
}
writeFileSync(`${out}/result.json`, JSON.stringify(results, null, 1));
if (results.runs.some((x) => !x.ok)) process.exit(1);
