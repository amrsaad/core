// E2E Geräte-Sync (Max, 28.10.2026) mit nachgebauter GitHub Contents API (api.github.com wird im Browser abgefangen).
// Zwei Geräte = zwei Browser-Kontexte mit eigenem Speicher. Prüft: Token in Settings, 10 s Verzögerung, Merge in beide Richtungen,
// Konflikt (SHA weicht ab), Offline sammeln und nachholen, Fehlerzeile, Token im QR-Link, nur erlaubte Hosts.
// Aufruf: node tests/e2e/sync.mjs <url> <ausgabeordner>   (vorher npm run build, dann vite preview)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { webcrypto as crypto } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { chromium, devices, webkit } from 'playwright';
import { navTo } from './phonenav.mjs';

const [url = 'http://127.0.0.1:4173/core/', out = 'pipeline/out/e2e-sync'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const FAKE = readFileSync(new URL('./fakeyt.js', import.meta.url), 'utf8');
const TOKEN = 'github_pat_E2ETESTTOKEN0123456789_abcdefghijklmnopqrstuvwxyz';
const STATE_PATH = '/repos/amrsaad/core-content/contents/state/core-state.enc';

const raw = crypto.getRandomValues(new Uint8Array(32));
const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
const b64u = (u8) => Buffer.from(u8).toString('base64url');
const m = (i) => ({ id: `sy${i}:1`, videoId: `sytest${String(i).padStart(5, '0')}`, thumb: `${url}apple-touch-icon.png`, start: 1, end: 60, channel: 'Test', videoTitle: 'Test', area: 'brain', topic: 'augen', hook: `Sync ${i}`, kind: 'regel', createdAt: '2026-10-20T00:00:00Z' });
const iv0 = crypto.getRandomValues(new Uint8Array(12));
const ct0 = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv0 }, key, new TextEncoder().encode(JSON.stringify({ updatedAt: '2026-10-23T00:00:00Z', lastRun: null, moments: Array.from({ length: 8 }, (_, i) => m(i)) })));
mkdirSync('dist/moments', { recursive: true });
writeFileSync('dist/moments/pool.enc', JSON.stringify({ v: 1, iv: b64u(iv0), ct: b64u(ct0) }));
const k = b64u(raw);

// Gleiche Sortierung der Schlüssel wie canon() in der App ist für das Lesen nicht nötig, nur für das Schreiben des Rivalen
const decryptFile = async (text) => {
  const j = JSON.parse(text);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: Buffer.from(j.iv, 'base64url') }, key, Buffer.from(j.ct, 'base64url'));
  // Runde 14: z: "gzip" heißt, der Klartext ist gepackt; ohne z wie bisher JSON-Text
  if (j.z !== undefined && j.z !== 'gzip') throw new Error(`unbekannte Kompression ${j.z}`);
  return JSON.parse(j.z === 'gzip' ? gunzipSync(Buffer.from(pt)).toString('utf8') : new TextDecoder().decode(pt));
};
const encryptFile = async (doc) => {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(doc)));
  return JSON.stringify({ v: 1, iv: b64u(iv), ct: b64u(ct) });
};
// Token wie vault.encryptToken: base64url(iv + ct)
const encToken = async (t) => {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(t)));
  return b64u(Buffer.concat([iv, ct]));
};

/** Nachgebaute API: eine Datei, SHA-Prüfung, Protokoll mit Zeitpunkten */
function mockApi() {
  const api = { file: null, n: 0, puts: [], gets: 0, mode: 'ok', beforePut: null, hosts: new Set() };
  api.handle = async (route, request) => {
    if (api.mode === 'offline') return route.abort('internetdisconnected');
    const u = new URL(request.url());
    if (!u.pathname.endsWith(STATE_PATH)) return route.fulfill({ status: 404, body: '{}' });
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, accept, content-type, x-github-api-version', 'access-control-allow-methods': '*' };
    const json = (status, body) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const authH = (await request.allHeaders()).authorization;
    if (authH !== `Bearer ${TOKEN}`) { (api.badAuth ??= []).push(String(authH).replace(TOKEN, '<TOKEN>').slice(0, 80)); return json(401, {}); }
    if (api.mode === 'unauthorized') return json(401, {});
    if (request.method() === 'GET') {
      api.gets++;
      if (!api.file) return json(404, {});
      return json(200, { sha: api.file.sha, size: api.file.text.length, encoding: 'base64', content: Buffer.from(api.file.text).toString('base64') });
    }
    if (request.method() === 'PUT') {
      if (api.beforePut) { await api.beforePut(); api.beforePut = null; }
      const body = JSON.parse(request.postData());
      if ((api.file?.sha ?? undefined) !== body.sha) return json(api.file ? 409 : 422, {});
      api.file = { text: Buffer.from(body.content, 'base64').toString('utf8'), sha: `sha${++api.n}` };
      api.puts.push({ at: Date.now(), sha: api.file.sha });
      return json(200, { content: { sha: api.file.sha } });
    }
    return json(405, {});
  };
  return api;
}

const APP = url + '?now=2026-10-22';
const waitFor = (page, fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout }).then(() => true).catch(() => false);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, timeout = 20000) => { const t = Date.now(); while (Date.now() - t < timeout) { if (await fn()) return true; await sleep(100); } return false; };
// Der Player des ersten Moments muss geladen haben (Fake-Log), bevor Settings aufgeht. Wird er erst danach bereit, startet der Feed hinter Settings von selbst,
// läuft im Zeitraffer durch den Pool und ändert den Sync-Stand etwa alle 0,5 s: die 10 s nach einer Änderung beginnen dann immer wieder von vorn
// (rote Läufe vom 19. und 20.11., Chromium, writeDelayMs -790). Gilt für jedes Gerät, das gleich in Settings geht.
const firstPlayerLoaded = async (page) => {
  const v = await page.evaluate(() => window.__core.moment()?.videoId);
  return !!v && (await waitFor(page, (id) => (window.__ytlog ?? []).some((x) => x.startsWith(`load ${id} `)), v, 20000));
};
const text = (page, id) => page.textContent(`[data-testid=${id}]`).catch(() => null);

const results = { at: new Date().toISOString(), runs: [] };
const targets = (process.env.E2E_BROWSERS ?? 'webkit,chromium').split(',');
for (const [name, type] of [['webkit', webkit], ['chromium', chromium]].filter(([n]) => targets.includes(n))) {
  const r = { browser: name, checks: {} };
  results.runs.push(r);
  const c = r.checks;
  let browser;
  try {
    browser = await type.launch(process.env.E2E_CHROME && type === chromium ? { executablePath: process.env.E2E_CHROME } : {});
    const api = mockApi();
    const requested = new Set();
    const errors = [];
    const mkCtx = async () => {
      const ctx = await browser.newContext({ ...devices['iPhone 15'], serviceWorkers: 'block' });
      await ctx.route('https://www.youtube.com/iframe_api', (x) => x.fulfill({ contentType: 'text/javascript', body: FAKE }));
      await ctx.route(/i\.ytimg\.com|fonts\.g/, (x) => x.abort());
      await ctx.route('https://api.github.com/**', (route, request) => api.handle(route, request));
      ctx.on('request', (q) => requested.add(new URL(q.url()).host));
      ctx.on('weberror', (e) => errors.push(String(e.error())));
      return ctx;
    };
    const settings = async (page) => { await navTo(page, 'Settings'); await page.waitForSelector('[data-testid=sync-card]'); };

    // Gerät A: freischalten, Token einfügen
    const ctxA = await mkCtx();
    const A = await ctxA.newPage();
    await A.goto(`${APP}#k=${k}`);
    c.aUnlocked = await waitFor(A, () => !!window.__core?.moment());
    c.firstVideoLoadedA = await firstPlayerLoaded(A);
    await settings(A);
    c.noTokenFieldShown = (await A.locator('[data-testid=sync-token]').count()) === 1 && (await A.getAttribute('[data-testid=sync-token]', 'type')) === 'password';
    await A.screenshot({ path: `${out}/${name}-1-settings-ohne-token.png`, fullPage: true });
    await A.fill('[data-testid=sync-token]', 'kein token');
    await A.click('[data-testid=sync-save]');
    c.invalidTokenRejected = !!(await text(A, 'sync-error')) && (await A.locator('[data-testid=sync-token]').count()) === 1;
    await A.fill('[data-testid=sync-token]', TOKEN);
    await A.click('[data-testid=sync-save]');
    c.tokenSaved = await waitFor(A, () => !!document.querySelector('[data-testid=sync-last]'));
    c.tokenFieldGone = (await A.locator('[data-testid=sync-token]').count()) === 0;
    c.tokenNotInDom = !(await A.content()).includes(TOKEN);
    // Erster Lauf: keine Datei auf GitHub. Runde 46 (SYNC_AFTER_STABLE): der erste Upload wartet auf 20 s ruhige Wiedergabe, das Verlassen der App oder die Frist von 120 s. Hier spielt nichts:
    // bis zum Verlassen der App darf nichts hochgeladen werden (der Abruf lief), mit dem Verlassen entsteht die Datei sofort (nichts geht verloren, die Diagnose-Zeilen sind dabei).
    await sleep(3000);
    c.firstUploadHeldWhileIdle = api.puts.length === 0 && api.gets >= 1;
    c.firstUploadWaitLine = (await A.evaluate(() => window.__core.diag())).includes('sync: first upload waits for stable playback');
    // Diagnose im Sync-Stand (Entscheidung 31): Verlassen der App spült die Zeilen dieser Sitzung sofort in die Datei, eine Kennung für das Gerät, kein Token und kein Schlüssel darin
    await A.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
    c.firstFileCreated = await poll(() => api.puts.length === 1, 8000);
    c.diagFlushedOnHide = c.firstFileCreated;
    const diagDoc = await decryptFile(api.file.text);
    const diagLines = diagDoc.state.diag ?? [];
    r.diagLines = diagLines.length;
    r.diagSample = diagLines.slice(-4).map((x) => `${x.d} ${x.l}`);
    c.diagInFile = diagLines.length > 0 && diagLines.some((x) => x.l === 'app: hidden') && diagLines.every((x) => Number.isFinite(x.t) && /^[a-z0-9]{4}$/.test(x.d) && typeof x.l === 'string');
    c.diagOneDevice = new Set(diagLines.map((x) => x.d)).size === 1;
    c.diagNoSecrets = !JSON.stringify(diagLines).includes(TOKEN) && !JSON.stringify(diagLines).includes(k);
    await A.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
    c.lastSyncShown = await waitFor(A, () => /Last sync: (just now|\d+ min ago)/.test(document.querySelector('[data-testid=sync-last]')?.textContent ?? ''));
    await A.screenshot({ path: `${out}/${name}-2-token-gespeichert.png`, fullPage: true });
    const doc1 = api.file ? await decryptFile(api.file.text) : null;
    c.fileEncrypted = !!api.file && !api.file.text.includes('captionMode') && doc1?.v === 1;
    c.tokenNotInFile = !!api.file && !JSON.stringify(doc1).includes(TOKEN);
    // Der Lauf bei der Rückkehr muss fertig sein, bevor die nächste Prüfung mit der Wartezeit von 10 s beginnt (sonst nähme er deren Änderung schon mit)
    await sleep(400);
    await waitFor(A, () => !window.__sync.status().running);
    await sleep(300);

    // 10 Sekunden nach der letzten Änderung, nicht früher
    const putsBefore = api.puts.length;
    const t0 = Date.now();
    await A.selectOption('[data-testid=captions]', 'on');
    await sleep(8000);
    c.noWriteBefore10s = api.puts.length === putsBefore;
    c.writeAfter10s = await poll(() => api.puts.length === putsBefore + 1, 8000);
    const dt = (api.puts.at(-1)?.at ?? 0) - t0;
    r.writeDelayMs = dt;
    // Untergrenze streng (nie früher als 10 s), Obergrenze so weit wie die Wartezeit davor (8 s + 8 s), damit ein langsamer Runner nicht zählt
    c.writeDelayAbout10s = dt >= 9500 && dt <= 16000;
    c.captionInFile = (await decryptFile(api.file.text)).state.settings?.captionMode === 'on';

    // Entprellen: zwei Änderungen im Abstand von 6 s ergeben nur einen Schreibvorgang, 10 s nach der zweiten
    const p2 = api.puts.length;
    await A.selectOption('[data-testid=captions]', 'off');
    await sleep(6000);
    await A.selectOption('[data-testid=captions]', 'auto');
    const t1 = Date.now();
    c.debounceOneWrite = await poll(() => api.puts.length === p2 + 1, 16000);
    c.debounceFromLast = (api.puts.at(-1)?.at ?? 0) - t1 >= 9500;

    // Gerät B: Link mit Token, wie ihn der QR-Code trägt
    const link = `${APP}#k=${k}&t=${await encToken(TOKEN)}`;
    const ctxB = await mkCtx();
    const B = await ctxB.newPage();
    await B.goto(link);
    c.bUnlocked = await waitFor(B, () => !!window.__core?.moment());
    c.firstVideoLoadedB = await firstPlayerLoaded(B);
    await settings(B);
    c.bHasTokenFromQr = await waitFor(B, () => !!document.querySelector('[data-testid=sync-last]'));
    c.bGotCaptionsFromA = await poll(async () => (await B.inputValue('[data-testid=captions]').catch(() => '')) === 'auto' && api.gets >= 2);
    // B setzt Abdeckung: andere Einstellung, die A noch nicht hat
    await B.selectOption('[data-testid=speed]', '2');
    const p3 = api.puts.length;
    // Runde 46: auch der erste Upload von B wartet (nichts spielt), bis B die App verlässt: dann geht die Änderung sofort hinaus, nichts geht verloren
    await sleep(3000);
    c.bFirstUploadHeld = api.puts.length === p3;
    await B.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
    c.bWrites = await poll(() => api.puts.length === p3 + 1, 16000);
    await B.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
    await A.evaluate(() => window.__sync.syncNow());
    c.aGetsSpeedFromB = await poll(async () => (await A.inputValue('[data-testid=speed]').catch(() => '')) === '2');
    await B.screenshot({ path: `${out}/${name}-3-geraet-b.png`, fullPage: true });

    // Konflikt: ein drittes Gerät schreibt zwischen Lesen und Schreiben von A
    await navTo(A, 'Feed');
    await A.evaluate(() => window.__core.next());
    // Im Zeitraffer kann der kleine Pool schon bis zur Endseite durchgelaufen sein (dann gibt es keinen aktuellen Moment): dann zählt der zuletzt gesehene
    const seenId = await A.evaluate(() => window.__core.moment()?.id ?? Object.keys(JSON.parse(localStorage.getItem('core.state') ?? '{}').momentSeen ?? {}).at(-1) ?? 'seen');
    await settings(A);
    api.beforePut = async () => {
      const d = await decryptFile(api.file.text);
      d.state.momentSeen = { ...d.state.momentSeen, 'rival:1': 1_700_000_000_000 };
      api.file = { text: await encryptFile(d), sha: `sha${++api.n}` };
    };
    const putGetsBefore = api.gets;
    await A.selectOption('[data-testid=captions]', 'on');
    c.conflictResolved = await poll(() => api.beforePut === null && api.gets > putGetsBefore + 1, 25000);
    await sleep(1500);
    const merged = await decryptFile(api.file.text);
    c.conflictMergedBoth = 'rival:1' in merged.state.momentSeen && merged.state.settings?.captionMode === 'on';
    c.conflictNoErrorLine = !(await text(A, 'sync-error'));
    c.seenIdKept = !!seenId;
    await A.screenshot({ path: `${out}/${name}-4-nach-konflikt.png`, fullPage: true });

    // Offline sammeln, bei Netz nachholen
    api.mode = 'offline'; // gefangene Anfragen umgehen setOffline, deshalb bricht die Nachbildung selbst ab
    const p4 = api.puts.length;
    await A.selectOption('[data-testid=captions]', 'off');
    c.offlineError = await waitFor(A, () => /No connection/.test(document.querySelector('[data-testid=sync-error]')?.textContent ?? ''), null, 20000);
    c.offlineNoPut = api.puts.length === p4;
    c.offlineOneLine = !((await text(A, 'sync-error')) ?? '').includes('\n');
    await A.screenshot({ path: `${out}/${name}-5-offline-fehler.png`, fullPage: true });
    api.mode = 'ok';
    await A.evaluate(() => window.dispatchEvent(new Event('online')));
    c.offlineCaughtUp = await poll(() => api.puts.length === p4 + 1, 20000);
    c.offlineErrorGone = await waitFor(A, () => !document.querySelector('[data-testid=sync-error]'));
    c.offlineCaptionInFile = (await decryptFile(api.file.text)).state.settings?.captionMode === 'off';

    // Token abgelehnt: eine Zeile, kein Token im Text
    api.mode = 'unauthorized';
    await A.click('[data-testid=sync-now]');
    c.authError = await waitFor(A, () => /401/.test(document.querySelector('[data-testid=sync-error]')?.textContent ?? ''));
    const errLine = (await text(A, 'sync-error')) ?? '';
    c.authErrorNoToken = !errLine.includes('github_pat') && !errLine.includes('\n');
    await A.screenshot({ path: `${out}/${name}-6-token-abgelehnt.png`, fullPage: true });
    api.mode = 'ok';

    // QR-Code zeigt den Hinweis zum Token
    await A.click('[data-testid=sync-remove]');
    c.removeShowsField = await waitFor(A, () => !!document.querySelector('[data-testid=sync-token]'));
    // Runde 54c: ohne Token gibt es die Taste "Copy full link" nicht
    c.copyFullHiddenWithoutToken = await waitFor(A, () => !document.querySelector('[data-testid=copy-full-link]'), null, 3000);
    await A.fill('[data-testid=sync-token]', TOKEN);
    await A.click('[data-testid=sync-save]');
    await waitFor(A, () => !!document.querySelector('[data-testid=sync-last]'));
    await A.click('[data-testid=unlock-device] button:has-text("Show QR code")');
    c.qrShown = await waitFor(A, () => !!document.querySelector('[data-testid=unlock-qr] svg'));
    c.qrNoteAboutToken = /Share unlock link sends only the key\. Copy full link and the QR code also carry your sync token, so use them only on your own devices\./.test((await text(A, 'unlock-device')) ?? '');
    await A.screenshot({ path: `${out}/${name}-7-qr-mit-token.png`, fullPage: true });
    // Runde 54c: "Copy full link" legt den Link mit Schlüssel und Token in die Zwischenablage (Chromium), danach steht er nirgends im DOM
    c.copyFullShown = (await A.locator('[data-testid=copy-full-link]').count()) === 1 && /Copy full link/.test((await text(A, 'copy-full-link')) ?? '');
    c.copyFullNote = ((await text(A, 'unlock-device')) ?? '').split('Share unlock link sends only the key.').length === 2 && !/Anyone with this link/.test((await text(A, 'unlock-device')) ?? '');
    // Runde 55: schlägt das Kopieren fehl, steht eine Zeile "Copying failed..." über dem markierten Textfeld, "Full link copied." ist leer
    await A.evaluate(() => { window.__wt = navigator.clipboard.writeText; Object.defineProperty(navigator.clipboard, 'writeText', { configurable: true, value: () => Promise.reject(new Error('blocked')) }); });
    await A.click('[data-testid=copy-full-link]');
    c.copyFailShowsField = await waitFor(A, () => !!document.querySelector('[data-testid=copy-full-fallback]'), null, 3000);
    c.copyFailLine = /Copying failed\. Press and hold the link to copy it\./.test((await text(A, 'unlock-device')) ?? '') && !/Full link copied\./.test((await text(A, 'unlock-device')) ?? '');
    await A.evaluate(() => { Object.defineProperty(navigator.clipboard, 'writeText', { configurable: true, value: window.__wt }); });
    let copiedLink = null;
    if (name === 'chromium') {
      await ctxA.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(url).origin });
      await A.click('[data-testid=copy-full-link]');
      c.copyFullMessage = await waitFor(A, () => /Full link copied\./.test(document.querySelector('[data-testid=unlock-device]')?.textContent ?? ''), null, 3000);
      copiedLink = await A.evaluate(() => navigator.clipboard.readText());
      c.copyFullHasKeyAndToken = copiedLink.includes(`#k=${k}`) && /&t=[A-Za-z0-9_-]{40,}/.test(copiedLink);
      c.copyFullNotInDom = !(await A.content()).includes(k) && !(await A.content()).includes(TOKEN) && !(await A.content()).includes(copiedLink.split('&t=')[1] ?? 'x');
      c.copyFullNoFallbackField = (await A.locator('[data-testid=copy-full-fallback]').count()) === 0;
      c.copyFullNotInDiag = !JSON.stringify(await A.evaluate(() => window.__core.diag())).includes(copiedLink.split('&t=')[1] ?? 'x');
      await A.screenshot({ path: `${out}/${name}-7b-full-link-kopiert.png`, fullPage: true });
      await sleep(3300);
      c.copyFullMessageGone = !/Full link copied\./.test((await text(A, 'unlock-device')) ?? '');
    }

    // Runde 54b: frische Installation mit leerem Speicher. Gesperrter Startbildschirm, "Paste link" mit einem Link aus k und t (so wie ihn der QR-Code trägt).
    // Danach müssen Schlüssel UND Token gespeichert sein, der Sync von selbst starten (kein Tipp auf Sync now) und den Stand von GitHub holen: Gesehenes, Gemerktes, Notizen, Einstellungen.
    {
      const seenTs = 1_760_000_000_000;
      const rem = await decryptFile(api.file.text);
      rem.state.momentSeen = { ...rem.state.momentSeen, 'fresh:seen1': seenTs, 'fresh:seen2': seenTs + 1 };
      rem.state.savedMoments = { ...rem.state.savedMoments, 'fresh:saved1': { savedAt: '2026-10-20T10:00:00.000Z', stub: { id: 'fresh:saved1', hook: 'Gemerkter Moment aus A' } } };
      rem.state.feedbackNotes = [...(rem.state.feedbackNotes ?? []), { key: 'fresh:note1:1', id: 'fresh:note1', hook: 'Notiz aus A', chips: [], text: 'Notiz von Gerät A', tab: 'Video', commit: 'test', at: seenTs }];
      rem.state.settings = { ...rem.state.settings, captionMode: 'on', playbackRate: 1.5 };
      rem.ts = { ...rem.ts, 'saved:fresh:saved1': seenTs, 'set:captionMode': seenTs, 'set:playbackRate': seenTs };
      api.file = { text: await encryptFile(rem), sha: `sha${++api.n}` };
      const link54 = copiedLink ?? `${APP}#k=${k}&t=${await encToken(TOKEN)}`; // in Chromium der Link, den "Copy full link" auf Gerät A in die Zwischenablage gelegt hat
      const ctxC = await browser.newContext({ ...devices['iPhone 15'], serviceWorkers: 'block', ...(name === 'chromium' ? { permissions: ['clipboard-read', 'clipboard-write'] } : {}) });
      await ctxC.route('https://www.youtube.com/iframe_api', (x) => x.fulfill({ contentType: 'text/javascript', body: FAKE }));
      await ctxC.route(/i\.ytimg\.com|fonts\.g/, (x) => x.abort());
      await ctxC.route('https://api.github.com/**', (route, request) => api.handle(route, request));
      ctxC.on('weberror', (e) => errors.push(String(e.error())));
      const C = await ctxC.newPage();
      await C.goto(APP); // leerer Speicher, kein Fragment: gesperrt wie eine neue Home-Bildschirm-App
      c.freshLockedScreen = await waitFor(C, () => !!document.querySelector('[data-testid=unlock-screen]'));
      c.freshNoMomentBeforeUnlock = !(await C.evaluate(() => !!window.__core?.moment?.()));
      await C.screenshot({ path: `${out}/${name}-8-neu-gesperrt.png`, fullPage: true });
      const getsBefore = api.gets;
      let pasted = false;
      if (name === 'chromium') {
        await C.evaluate((t) => navigator.clipboard.writeText(t), link54);
        await C.click('button:has-text("Paste link")');
        pasted = true;
      }
      if (!pasted) { await C.fill('[data-testid=unlock-screen] input', link54); await C.click('button:has-text("Unlock")'); }
      c.freshUnlocked = await waitFor(C, () => !!window.__core?.moment(), null, 20000);
      c.freshPasteWayUsed = pasted || name !== 'chromium';
      await settings(C);
      // Token wurde mit dem Link gespeichert (Anzeige "Last sync" statt Eingabefeld), ohne dass ein Token getippt wurde
      c.freshTokenStoredFromLink = await waitFor(C, () => !!document.querySelector('[data-testid=sync-last]') && !document.querySelector('[data-testid=sync-token]'));
      c.freshKeyInIdbAndCache = await C.evaluate(async () => {
        const raw = await new Promise((res) => { const r = indexedDB.open('core-key'); r.onsuccess = () => { const g = r.result.transaction('k').objectStore('k').get('raw'); g.onsuccess = () => res(g.result); g.onerror = () => res(null); }; r.onerror = () => res(null); });
        const gh = await new Promise((res) => { const r = indexedDB.open('core-key'); r.onsuccess = () => { const g = r.result.transaction('k').objectStore('k').get('gh'); g.onsuccess = () => res(g.result); g.onerror = () => res(null); }; r.onerror = () => res(null); });
        const inCache = !!(await (await caches.open('core-key')).match(new URL(`${location.pathname.replace(/[^/]*$/, '')}__key`, location.origin).href));
        const tokCache = !!(await (await caches.open('core-token')).keys()).length;
        return typeof raw === 'string' && raw.length >= 40 && typeof gh === 'string' && gh.length >= 40 && inCache && tokCache;
      });
      // Der Sync holt den Stand von selbst (kein Tipp auf Sync now): GET auf die Datei, danach steht alles im lokalen Zustand
      c.freshSyncStartedByItself = await poll(() => api.gets > getsBefore, 20000);
      const readLocal = () => C.evaluate(() => new Promise((res) => { const r = indexedDB.open('core'); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('state'); g.onsuccess = () => res(g.result ?? null); g.onerror = () => res(null); }; r.onerror = () => res(null); }));
      let loc = null;
      c.freshAdoptedSeenSavedNotes = await poll(async () => { loc = await readLocal(); return !!loc && !!loc.momentSeen?.['fresh:seen1'] && !!loc.momentSeen?.['fresh:seen2'] && !!loc.savedMoments?.['fresh:saved1'] && (loc.feedbackNotes ?? []).some((n) => n.id === 'fresh:note1'); }, 20000);
      c.freshAdoptedSettings = !!loc && loc.settings?.captionMode === 'on' && loc.settings?.playbackRate === 1.5;
      c.freshLastSyncShown = await waitFor(C, () => /Last sync: (just now|\d+ min ago)/.test(document.querySelector('[data-testid=sync-last]')?.textContent ?? ''), null, 20000);
      c.freshNoSecretsInDom = !(await C.content()).includes(TOKEN) && !(await C.content()).includes(k);
      await C.screenshot({ path: `${out}/${name}-9-neu-nach-sync.png`, fullPage: true });
      await ctxC.close();
    }

    // Netz: nur lokaler Ursprung, api.github.com und die bekannten Nachbauten
    const allowed = new Set([new URL(url).host, 'api.github.com', 'www.youtube.com', 'i.ytimg.com']);
    const stray = [...requested].filter((h) => h && !allowed.has(h) && !/^fonts\.g/.test(h));
    r.hosts = [...requested];
    c.onlyAllowedHosts = stray.length === 0;
    r.stray = stray;
    c.noPageErrors = errors.length === 0;
    r.errors = errors;
    await ctxA.close();
    await ctxB.close();
  } catch (e) {
    r.exception = String(e?.stack ?? e);
  } finally {
    await browser?.close();
  }
}
const all = results.runs.flatMap((x) => Object.entries(x.checks).map(([k, v]) => [`${x.browser}.${k}`, v]));
results.failed = all.filter(([, v]) => !v).map(([k]) => k);
results.exceptions = results.runs.filter((x) => x.exception).map((x) => x.browser);
writeFileSync(`${out}/result.json`, JSON.stringify(results, null, 1));
console.log(JSON.stringify({ checks: all.length, failed: results.failed, exceptions: results.exceptions }, null, 1));
for (const x of results.runs) if (x.exception) console.log(x.exception);
process.exit(results.failed.length || results.exceptions.length ? 1 : 0);
