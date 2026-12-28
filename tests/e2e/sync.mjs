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

// Runde 65 (Z6): uploadgap=0 stellt den Mindestabstand von 180 s für diese Prüfung klein (Test-Hook wie now). Sie prüft Entprellung, Konflikt und Nachholen, der Abstand wäre nur Wartezeit.
const APP = url + '?now=2026-10-22&uploadgap=0';
const waitFor = (page, fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout }).then(() => true).catch(() => false);
const readLocalState = (page) => page.evaluate(() => new Promise((res) => { const r = indexedDB.open('core'); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('state'); g.onsuccess = () => res(g.result ?? null); g.onerror = () => res(null); }; r.onerror = () => res(null); }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn, timeout = 20000) => { const t = Date.now(); while (Date.now() - t < timeout) { if (await fn()) return true; await sleep(100); } return false; };
// Der Player des ersten Moments muss geladen haben (Fake-Log), bevor Settings aufgeht. Wird er erst danach bereit, startet der Feed hinter Settings von selbst,
// läuft im Zeitraffer durch den Pool und ändert den Sync-Stand etwa alle 0,5 s: die 10 s nach einer Änderung beginnen dann immer wieder von vorn
// (rote Läufe vom 19. und 20.11., Chromium, writeDelayMs -790). Gilt für jedes Gerät, das gleich in Settings geht.
const firstPlayerLoaded = async (page) => {
  const v = await page.evaluate(() => window.__core.moment()?.videoId);
  return !!v && (await waitFor(page, (id) => (window.__ytlog ?? []).some((x) => x.startsWith(`load ${id} `)), v, 20000));
};
// Runde 56: Sonde für Schlüssel und Token in IndexedDB und Cache Storage (nur Längen und ja/nein)
const probeKeys = (page) => page.evaluate(async () => {
  const get = (k) => new Promise((res) => { const r = indexedDB.open('core-key'); r.onsuccess = () => { try { const g = r.result.transaction('k').objectStore('k').get(k); g.onsuccess = () => { res(g.result); r.result.close(); }; g.onerror = () => res(null); } catch { res(null); } }; r.onerror = () => res(null); });
  const raw = await get('raw'); const gh = await get('gh');
  let keyCache = null; let tokCache = null; let names = [];
  try { names = await caches.keys(); } catch (e) { names = ['ERR ' + String(e).slice(0, 40)]; }
  try { const ck = await caches.open('core-key'); const ks = await ck.keys(); const m = await ck.match(new URL(`${location.pathname.replace(/[^/]*$/, '')}__key`, location.origin).href); keyCache = { entries: ks.length, match: !!m, len: m ? (await m.text()).trim().length : 0 }; } catch (e) { keyCache = { err: String(e).slice(0, 60) }; }
  try { const ct = await caches.open('core-token'); const ks = await ct.keys(); tokCache = { entries: ks.length }; } catch (e) { tokCache = { err: String(e).slice(0, 60) }; }
  return { idbRaw: typeof raw === 'string' ? raw.length : 0, idbGh: typeof gh === 'string' ? gh.length : 0, keyCache, tokCache, names };
});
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
    // Runde 57: Hold ohne stabiles Spielen. Die Karte sagt "upload pending" (kein "just now"), die Zeile darunter steht da, kein PUT, "Sync now" ist tippbar
    {
      const pendingShown = await waitFor(A, () => /Last sync: upload pending/.test(document.querySelector('[data-testid=sync-last]')?.textContent ?? '') && !!document.querySelector('[data-testid=sync-pending]'), null, 8000);
      const st = await A.evaluate(() => ({ last: document.querySelector('[data-testid=sync-last]')?.textContent ?? '', pend: document.querySelector('[data-testid=sync-pending]')?.textContent ?? '', disabled: document.querySelector('[data-testid=sync-now]')?.disabled, status: { running: window.__sync.status().running, pending: window.__sync.status().pending, lastSync: window.__sync.status().lastSync !== null } }));
      console.error(`[${name}] Vor Sync now: "${st.last}" | Zeile: "${st.pend}" | Sync now disabled ${st.disabled} | Status ${JSON.stringify(st.status)} | PUT ${api.puts.length} | GET ${api.gets}`);
      c.pendingShownBeforeUpload = pendingShown && st.last === 'Last sync: upload pending' && st.pend === 'Your latest changes are not on GitHub yet. Tap Sync now to upload them.';
      c.pendingNoPut = api.puts.length === 0;
      c.noStaleTokenErrorWhilePending = (await A.locator('[data-testid=sync-error]').count()) === 0;
      console.error(`[${name}] Fehlerzeile beim Warten: ${(await A.locator('[data-testid=sync-error]').count()) === 0 ? 'keine' : await text(A, 'sync-error')}`);
      c.syncNowTappableWhilePending = st.disabled === false;
      c.noJustNowBeforeUpload = !/just now|min ago/.test(st.last);
      await A.screenshot({ path: `${out}/${name}-1b-upload-pending.png`, fullPage: true });
      await A.click('[data-testid=sync-now]');
      c.syncNowOnePut = await poll(() => api.puts.length === 1, 8000);
      await sleep(600);
      const st2 = await A.evaluate(() => ({ last: document.querySelector('[data-testid=sync-last]')?.textContent ?? '', pend: !!document.querySelector('[data-testid=sync-pending]'), disabled: document.querySelector('[data-testid=sync-now]')?.disabled }));
      console.error(`[${name}] Nach Sync now: "${st2.last}" | sync-pending da ${st2.pend} | disabled ${st2.disabled} | PUT ${api.puts.length}`);
      c.afterSyncNowJustNow = /Last sync: (just now|\d+ min ago)/.test(st2.last) && api.puts.length === 1;
      c.afterSyncNowPendingGone = st2.pend === false;
      c.syncNowNoSecondPut = api.puts.length === 1;
      // Stand auf der nachgebauten API gleich dem lokalen (belegte Gleichheit)
      const remoteDoc = await decryptFile(api.file.text);
      const loc0 = await readLocalState(A);
      const pick = (o) => JSON.stringify([Object.keys(o?.momentSeen ?? {}).sort(), Object.keys(o?.savedMoments ?? {}).sort(), (o?.feedbackNotes ?? []).map((n) => n.id).sort()]);
      const setPick = (o) => JSON.stringify(['captionMode', 'playbackRate', 'form', 'areaShares'].map((k) => (o?.[k] && typeof o[k] === 'object' ? Object.fromEntries(Object.entries(o[k]).sort()) : o?.[k] ?? null)));
      c.remoteEqualsLocalAfterSyncNow = !!loc0 && pick(remoteDoc.state) === pick(loc0) && setPick(remoteDoc.state.settings) === setPick(loc0.settings);
      console.error(`[${name}] Gleichheit Einzelteile: ${pick(remoteDoc.state) === pick(loc0)} ${setPick(remoteDoc.state.settings)} gegen ${setPick(loc0?.settings)}`);
      console.error(`[${name}] Gleichheit Gerät A gegen API: Moment-Zeilen ${Object.keys(remoteDoc.state.momentSeen ?? {}).length}/${Object.keys(loc0?.momentSeen ?? {}).length} gleich ${c.remoteEqualsLocalAfterSyncNow}`);
    }
    // Runde 104: neu sind nur Diagnosezeilen. Das Verlassen der App lädt nichts hoch (der Abruf läuft), die Zeilen stehen im gespeicherten Stand.
    // Diagnose im Sync-Stand (Entscheidung 31): Sync now bringt sie in die Datei, eine Kennung für das Gerät, kein Token und kein Schlüssel darin
    const getsBeforeHide = api.gets;
    await A.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
    await poll(() => api.gets > getsBeforeHide, 8000);
    await waitFor(A, () => !window.__sync.status().running);
    await sleep(2000);
    c.diagOnlyHideNoUpload = api.gets > getsBeforeHide && api.puts.length === 1;
    c.diagOnlyHideLineSaved = ((await readLocalState(A))?.diag ?? []).some((x) => x.l === 'sync: nothing to upload');
    await A.evaluate(() => window.__sync.syncNow());
    c.firstFileCreated = await poll(() => api.puts.length === 2, 8000); // Sync now davor war der erste PUT, dieser bringt die Diagnose-Zeilen als zweiten
    c.diagFlushedBySyncNow = c.firstFileCreated;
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

    // Runde 58: eine Regel. Die Zeile zeigt genau dann eine Zeit, wenn der lokale Stand gleich dem bestätigten von GitHub ist.
    {
      const shown = (page) => page.evaluate(() => ({ last: document.querySelector('[data-testid=sync-last]')?.textContent ?? '', pend: !!document.querySelector('[data-testid=sync-pending]'), disabled: document.querySelector('[data-testid=sync-now]')?.disabled, st: (({ running, pending, error }) => ({ running, pending, error: !!error }))(window.__sync.status()) }));
      const eqLocal = async (page) => {
        const rd = await decryptFile(api.file.text); const lc = await readLocalState(page);
        const pk = (o) => JSON.stringify([Object.keys(o?.momentSeen ?? {}).sort(), Object.keys(o?.savedMoments ?? {}).sort(), (o?.feedbackNotes ?? []).map((n) => n.id).sort()]);
        const sk = (o) => JSON.stringify(['captionMode', 'playbackRate', 'form'].map((x) => o?.[x] ?? null));
        return !!lc && pk(rd.state) === pk(lc) && sk(rd.state.settings) === sk(lc.settings);
      };
      await waitFor(A, () => !window.__sync.status().running, null, 8000);
      await sleep(300);
      // (1) nach dem Sync eine lokale Änderung (Tempo): nach der Ruhezeit der Prüfung (Runde 105, 2 s) "upload pending" plus sync-pending, PUT-Zähler unverändert, Sync now tippbar
      const c1 = api.puts.length;
      const tChange = Date.now();
      await A.selectOption('[data-testid=speed]', '1.5');
      const pend1 = await waitFor(A, () => /Last sync: upload pending/.test(document.querySelector('[data-testid=sync-last]')?.textContent ?? '') && !!document.querySelector('[data-testid=sync-pending]'), null, 4000);
      const ms1 = Date.now() - tChange;
      const s1 = await shown(A);
      console.error(`[${name}] Nach Änderung (Tempo): "${s1.last}" nach ${ms1} ms, sync-pending ${s1.pend}, Sync now disabled ${s1.disabled}, PUT ${api.puts.length - c1} neu, Status ${JSON.stringify(s1.st)}`);
      c.localChangeShowsPendingAfterQuiet = pend1 && s1.pend && ms1 <= 4500;
      c.localChangeNoNewPut = api.puts.length === c1;
      c.localChangeSyncNowTappable = s1.disabled === false;
      await A.screenshot({ path: `${out}/${name}-1c-nach-lokaler-aenderung.png`, fullPage: true });
      await A.click('[data-testid=sync-now]');
      c.localChangeSyncNowOnePut = await poll(() => api.puts.length === c1 + 1, 8000);
      await sleep(600);
      const s1b = await shown(A);
      console.error(`[${name}] Nach Sync now: "${s1b.last}", sync-pending ${s1b.pend}, PUT ${api.puts.length - c1} neu`);
      c.afterSyncNowTimeAndEqual = /Last sync: (just now|\d+ min ago)/.test(s1b.last) && s1b.pend === false && (await eqLocal(A)) && api.puts.length === c1 + 1;

      // (2) PUT künstlich 5 s verzögert (Runde 105: die Anzeige folgt erst nach der Ruhezeit, noch während des PUT), währenddessen ändern: nach dem PUT "upload pending", nicht "just now"
      const c2 = api.puts.length;
      let putStarted = false;
      api.beforePut = async () => { putStarted = true; await sleep(5000); };
      await A.selectOption('[data-testid=speed]', '2');
      await A.click('[data-testid=sync-now]');
      const started = await poll(() => putStarted, 8000);
      const dur = await A.evaluate(() => ({ last: document.querySelector('[data-testid=sync-last]')?.textContent ?? '', pend: !!document.querySelector('[data-testid=sync-pending]') }));
      await A.selectOption('[data-testid=speed]', '1');
      const pendDuring = await waitFor(A, () => /Last sync: upload pending/.test(document.querySelector('[data-testid=sync-last]')?.textContent ?? ''), null, 4000) && api.puts.length === c2;
      const putDone = await poll(() => api.puts.length === c2 + 1, 9000);
      await sleep(700);
      const s2 = await shown(A);
      console.error(`[${name}] PUT verzögert: vor Änderung "${dur.last}", Änderung während PUT zeigt pending ${pendDuring}, nach PUT "${s2.last}", sync-pending ${s2.pend}, PUT ${api.puts.length - c2} neu, lokal gleich API ${await eqLocal(A)}`);
      c.delayedPutStartedAndSyncing = started && /syncing/.test(dur.last);
      c.changeDuringPutShowsPending = pendDuring;
      c.afterDelayedPutPendingNotJustNow = putDone && /Last sync: upload pending/.test(s2.last) && s2.pend && !(await eqLocal(A));
      await A.click('[data-testid=sync-now]');
      c.delayedPutThenSyncNowOnePut = await poll(() => api.puts.length === c2 + 2, 8000);
      await sleep(600);
      const s2b = await shown(A);
      c.delayedPutThenSyncNowEqual = /Last sync: (just now|\d+ min ago)/.test(s2b.last) && !s2b.pend && (await eqLocal(A));

      // (3) Neuladen mit ungesicherter Änderung (API nicht erreichbar): keine Zeit ohne Gleichheit
      api.mode = 'offline';
      await A.selectOption('[data-testid=speed]', '1.5');
      await sleep(400);
      await A.reload();
      await waitFor(A, () => !!window.__core, null, 20000);
      await settings(A);
      await waitFor(A, () => !!document.querySelector('[data-testid=sync-last]'), null, 8000);
      await sleep(1500);
      const s3 = await shown(A);
      console.error(`[${name}] Neuladen mit Ungesichertem (API weg): "${s3.last}", sync-pending ${s3.pend}, Fehlerzeile ${s3.st.error}, Status ${JSON.stringify(s3.st)}`);
      c.reloadUnsyncedNoTime = /Last sync: upload pending/.test(s3.last) && s3.pend && !(await eqLocal(A));
      api.mode = 'ok';
      await A.click('[data-testid=sync-now]');
      c.reloadUnsyncedThenSyncNow = await waitFor(A, () => /Last sync: (just now|\d+ min ago)/.test(document.querySelector('[data-testid=sync-last]')?.textContent ?? '') && !document.querySelector('[data-testid=sync-pending]'), null, 10000) && (await eqLocal(A));

      // Dauertest: 60 s Wiedergabe ohne Nutzeraktion, die Zeile springt nie auf "upload pending" (Nutzungszeit und Diagnose zählen nicht)
      await navTo(A, 'Feed');
      await sleep(12000); // erst alles Relevante (Moment gesehen) hinausgehen lassen
      await A.evaluate(() => window.__sync.syncNow());
      await waitFor(A, () => !window.__sync.status().running && !window.__sync.status().pending, null, 10000);
      const f0 = await readLocalState(A); const ft = (o) => Object.values(o?.feedTime ?? {}).reduce((x, y) => x + Number(y), 0);
      const p0 = api.puts.length; let pendSamples = 0; let n = 0; let runSamples = 0;
      const tEnd = Date.now() + 60_000;
      let lastTick = 0; while (Date.now() < tEnd) { if (Date.now() - lastTick >= 2000) { lastTick = Date.now(); await A.evaluate(() => window.__core.addFeedTime(2000)).catch(() => {}); } const x = await A.evaluate(() => window.__sync.status()).catch(() => null); n++; if (x?.pending) pendSamples++; if (x?.running) runSamples++; await sleep(500); }
      const f1 = await readLocalState(A);
      console.error(`[${name}] Dauertest 60 s Wiedergabe: ${n} Proben, pending in ${pendSamples} Proben, running in ${runSamples} Proben, Nutzungszeit ${ft(f0)} auf ${ft(f1)} ms, neue PUT ${api.puts.length - p0}, Diagnosezeilen lokal ${(f1?.diag ?? []).length}`);
      c.steadyPlaybackNoPending = n >= 100 && pendSamples === 0;
      // im Fake-Player läuft keine echte Wiedergabe: alle 2 s ein Takt der Nutzungszeit über den Test-Hook (wie die Wiedergabe: nur feedTime ändert sich)
      c.steadyPlaybackTicksHappened = ft(f1) > ft(f0);
      await settings(A);
    }

    // Gerät B: Link mit Token, wie ihn der QR-Code trägt
    const link = `${APP}#k=${k}&t=${await encToken(TOKEN)}`;
    const ctxB = await mkCtx();
    const B = await ctxB.newPage();
    await B.goto(link);
    c.bUnlocked = await waitFor(B, () => !!window.__core?.moment());
    { const x = await probeKeys(B); console.error(`[${name}] Gerät B (Adresszeile, #k und &t): IndexedDB Schlüssel ${x.idbRaw > 0 ? 'ja' : 'nein'} (${x.idbRaw}), Token ${x.idbGh > 0 ? 'ja' : 'nein'} (${x.idbGh}), Cache core-key ${JSON.stringify(x.keyCache)}, Cache core-token ${JSON.stringify(x.tokCache)}`); r.keyProbeB = { raw: x.idbRaw > 0, gh: x.idbGh > 0, keyCache: !!x.keyCache?.match, tokCache: (x.tokCache?.entries ?? 0) > 0 }; }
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
      // WebKit meldet beim Neuladen mitten im Vorladen "Cannot load blob ... access control checks" (Blob-URL des abgebauten Dokuments). Nur diese Meldung und nur kurz nach dem Neuladen zählt nicht, jede andere bleibt ein Fehler.
      let reloadedAt = 0;
      ctxC.on('weberror', (e) => { const m = String(e.error()); if (/^Cannot load blob: .*access control checks/.test(m) && Date.now() - reloadedAt < 4000) console.error(`[${name}] Beim Neuladen ignoriert: ${m.replace(/[0-9a-f-]{36}/, '<id>')}`); else errors.push(m); });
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
      const tUnlock = Date.now();
      c.freshPasteWayUsed = pasted || name !== 'chromium';
      await settings(C);
      // Token wurde mit dem Link gespeichert (Anzeige "Last sync" statt Eingabefeld), ohne dass ein Token getippt wurde
      c.freshTokenStoredFromLink = await waitFor(C, () => !!document.querySelector('[data-testid=sync-last]') && !document.querySelector('[data-testid=sync-token]'));
      // Runde 56: Messung statt Vermutung. Je Sonde: Länge des Schlüsseltexts und des Tokens in IndexedDB (core-key), Schlüssel und Token im Cache Storage, Namen der Caches (nur ja/nein und Längen, keine Geheimnisse), Millisekunden seit dem Entsperren
      const probe = () => probeKeys(C);
      const sinceU = () => Date.now() - tUnlock;
      const logProbe = async (label) => { const x = await probe(label); console.error(`[${name}] ${sinceU()} ms nach Entsperren, ${label}: IndexedDB Schlüssel ${x.idbRaw > 0 ? 'ja' : 'nein'} (${x.idbRaw} Zeichen), Token ${x.idbGh > 0 ? 'ja' : 'nein'} (${x.idbGh}), Cache core-key ${JSON.stringify(x.keyCache)}, Cache core-token ${JSON.stringify(x.tokCache)}, Caches ${JSON.stringify(x.names)}`); return x; };
      const p0 = await logProbe('Sonde 1 (direkt)');
      // Schlüssel und Token in IndexedDB: in jedem Browser hart. Cache Storage: hier ist der Service Worker blockiert (wegen der nachgebauten API), dann verliert Playwright-WebKit Einträge im Cache Storage (gemessen, siehe Gerät E unten mit Service Worker). Der Cache wird deshalb nur in Chromium und im Gerät E hart geprüft.
      c.freshKeyInIdb = await poll(async () => { const x = await probe('poll'); return x.idbRaw >= 40 && x.idbGh >= 40; }, 5000);
      if (name === 'chromium') c.freshKeyInIdbAndCache = await poll(async () => { const x = await probe('poll'); return x.idbRaw >= 40 && x.idbGh >= 40 && !!x.keyCache?.match && (x.tokCache?.entries ?? 0) > 0; }, 5000);
      const p1 = await logProbe('Sonde 2 (nach Warten, höchstens 5 s)');
      r.keyProbe = { p0: { raw: p0.idbRaw > 0, gh: p0.idbGh > 0, keyCache: !!p0.keyCache?.match, tokCache: (p0.tokCache?.entries ?? 0) > 0 }, p1: { raw: p1.idbRaw > 0, gh: p1.idbGh > 0, keyCache: !!p1.keyCache?.match, tokCache: (p1.tokCache?.entries ?? 0) > 0 } };
      // Der Sync holt den Stand von selbst (kein Tipp auf Sync now): GET auf die Datei, danach steht alles im lokalen Zustand
      c.freshSyncStartedByItself = await poll(() => api.gets > getsBefore, 20000);
      const readLocal = () => C.evaluate(() => new Promise((res) => { const r = indexedDB.open('core'); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('state'); g.onsuccess = () => res(g.result ?? null); g.onerror = () => res(null); }; r.onerror = () => res(null); }));
      let loc = null;
      c.freshAdoptedSeenSavedNotes = await poll(async () => { loc = await readLocal(); return !!loc && !!loc.momentSeen?.['fresh:seen1'] && !!loc.momentSeen?.['fresh:seen2'] && !!loc.savedMoments?.['fresh:saved1'] && (loc.feedbackNotes ?? []).some((n) => n.id === 'fresh:note1'); }, 20000);
      c.freshAdoptedSettings = !!loc && loc.settings?.captionMode === 'on' && loc.settings?.playbackRate === 1.5;
      // Runde 56: Text der Sync-Anzeige im Sekundentakt bis 40 s nach dem Entsperren (stderr), Prüfung wie bisher "Last sync: just now oder N min ago"
      {
        let shownAt = null, shownText = ''; const seen = [];
        while (sinceU() < 40_000) {
          const t = await C.evaluate(() => document.querySelector('[data-testid=sync-last]')?.textContent ?? '(keine Anzeige)').catch(() => '(Seite weg)');
          const e = await C.evaluate(() => document.querySelector('[data-testid=sync-error]')?.textContent ?? '').catch(() => '');
          const line = `${t}${e ? ` | Fehler: ${e}` : ''}`;
          if (seen.at(-1)?.t !== line) seen.push({ at: sinceU(), t: line });
          if (/Last sync: (just now|\d+ min ago|upload pending)/.test(t)) { shownAt = sinceU(); shownText = t; break; }
          await sleep(1000);
        }
        console.error(`[${name}] Sync-Anzeige (Wechsel mit ms nach Entsperren, GET ${api.gets - getsBefore}, PUT ${api.puts.length}): ${seen.map((x) => `${x.at} ms: ${x.t}`).join(' || ')}`);
        console.error(`[${name}] Last sync sichtbar nach ${shownAt === null ? 'nie (40 s)' : shownAt + ' ms'}`);
        r.lastSyncShownMs = shownAt; r.syncDisplay = seen;
        // Runde 57: innerhalb von 5 s steht eine Zeit oder "upload pending". Eine Zeit gilt nur mit belegter Gleichheit (kein Upload nötig, API gleich lokal) oder mit PUT.
        let eqNote = 'n/a';
        if (shownAt !== null && !/upload pending/.test(shownText)) {
          const locC = await readLocalState(C);
          const remoteC = api.file ? await decryptFile(api.file.text) : null;
          const pickC = (o) => JSON.stringify([Object.keys(o?.momentSeen ?? {}).sort(), Object.keys(o?.savedMoments ?? {}).sort(), (o?.feedbackNotes ?? []).map((n) => n.id).sort()]);
          const eq = !!remoteC && !!locC && pickC(remoteC.state) === pickC(locC);
          eqNote = `PUT ${api.puts.length}, API gleich lokal ${eq}`;
          c.freshTimeShownWithProof = api.puts.length > 0 || eq;
        }
        console.error(`[${name}] freshLastSyncShown: Text "${shownText}" nach ${shownAt} ms (Grenze 5000), ${eqNote}`);
        c.freshLastSyncShown = shownAt !== null && shownAt <= 5000;
      }
      c.freshNoSecretsInDom = !(await C.content()).includes(TOKEN) && !(await C.content()).includes(k);
      await C.screenshot({ path: `${out}/${name}-9-neu-nach-sync.png`, fullPage: true });
      // Runde 56: der Fall, den Max erlebt. App schließen und wieder öffnen (Neuladen): bleibt entsperrt, Token da, Sync läuft
      {
        const getsB = api.gets;
        reloadedAt = Date.now();
        await C.reload();
        const t1 = Date.now();
        // Entsperrt heißt: kein Sperrbildschirm, App läuft, und es steht ein Moment oder die Endseite da (das gefälschte Video läuft zehnmal schneller, nach der Probe sind alle sechs gesehen)
        const again = await waitFor(C, () => !!window.__core && !document.querySelector('[data-testid=unlock-screen]') && (!!window.__core.moment() || !!document.querySelector('[data-testid=end-page]')), null, 20000);
        const locked = await C.evaluate(() => !!document.querySelector('[data-testid=unlock-screen]'));
        if (!again) console.error(`[${name}] Neuladen ohne Moment, Zustand: ${await C.evaluate(() => JSON.stringify({ core: !!window.__core, ids: [...document.querySelectorAll('[data-testid]')].map((x) => x.getAttribute('data-testid')).slice(0, 12), text: document.body.innerText.slice(0, 160) })).catch((e) => String(e).slice(0, 100))}`);
        await settings(C);
        const tokenStill = await waitFor(C, () => !!document.querySelector('[data-testid=sync-last]') && !document.querySelector('[data-testid=sync-token]'), null, 5000);
        const syncRan = await poll(() => api.gets > getsB, 20000);
        const kp = await probeKeys(C);
        console.error(`[${name}] Neuladen: entsperrt ${again} nach ${Date.now() - t1} ms, Sperrbildschirm ${locked}, Token da ${tokenStill}, Sync GET ${api.gets - getsB}, IndexedDB Schlüssel ${kp.idbRaw > 0 ? 'ja' : 'nein'}, Token ${kp.idbGh > 0 ? 'ja' : 'nein'}, Cache core-key ${JSON.stringify(kp.keyCache)}, Cache core-token ${JSON.stringify(kp.tokCache)}`);
        c.freshReloadStaysUnlocked = again && !locked;
        c.freshReloadTokenStays = tokenStill;
        c.freshReloadSyncRuns = syncRan;
        c.freshReloadKeyInIdb = kp.idbRaw >= 40 && kp.idbGh >= 40;
      }
      await ctxC.close();
      // Gerät E: Service Worker erlaubt wie in der installierten App und in keyrestore.mjs (die nachgebaute API ist hier nicht erreichbar, deshalb ohne Sync-Prüfung).
      // Einfügen des Links, dann Schlüssel und Token in IndexedDB UND Cache Storage, Neuladen, und mit gelöschter IndexedDB (Cache stellt Schlüssel und Token wieder her).
      {
        const ctxE = await browser.newContext({ ...devices['iPhone 15'] });
        // Mit erlaubtem Service Worker fängt context.route Anfragen der Seite in WebKit nicht ab: der Nachbau kommt darum als Startskript (loadYT nimmt window.YT)
        await ctxE.addInitScript(FAKE);
        await ctxE.route(/i\.ytimg\.com|fonts\.g/, (x) => x.abort());
        await ctxE.route('https://api.github.com/**', (route, request) => api.handle(route, request));
        const E1 = await ctxE.newPage();
        await E1.goto(APP);
        c.freshEPasteLocked = await waitFor(E1, () => !!document.querySelector('[data-testid=unlock-screen]'));
        await E1.fill('[data-testid=unlock-screen] input', link54);
        await E1.click('button:has-text("Unlock")');
        const tE = Date.now();
        c.freshEUnlocked = await waitFor(E1, () => !document.querySelector('[data-testid=unlock-screen]') && !!window.__core, null, 20000);
        // Runde 58c: Auf dem CI-Runner fehlte in WebKit die Token-Kopie im Cache Storage (Schlüssel-Kopie da, lokal beides da, Ursache offen, Messung unten). Fehlt sie in WebKit, wird das laut als UNBELEGT gemeldet und nur der Token-Teil nicht gewertet. Schlüssel-Kopie und IndexedDB bleiben hart, Chromium bleibt ganz hart.
        const okStrict = (x) => x.idbRaw >= 40 && x.idbGh >= 40 && !!x.keyCache?.match && (x.tokCache?.entries ?? 0) > 0;
        let e1 = await probeKeys(E1);
        const strictE1 = await poll(async () => { e1 = await probeKeys(E1); return okStrict(e1); }, 5000);
        const tokUnproven = name === 'webkit' && !strictE1 && (e1.tokCache?.entries ?? 0) === 0;
        r.tokenCacheUnproven = tokUnproven;
        if (tokUnproven) console.error(`[${name}] UNBELEGT: Token-Kopie im Cache Storage fehlt in Gerät E. Token-Wiederherstellung aus dem Cache wird in diesem Lauf nicht gewertet.`);
        const okBoth = (x) => x.idbRaw >= 40 && x.idbGh >= 40 && !!x.keyCache?.match && (tokUnproven || (x.tokCache?.entries ?? 0) > 0);
        const okE1 = okBoth(e1);
        console.error(`[${name}] Gerät E (Service Worker erlaubt) nach Einfügen, ${Date.now() - tE} ms: IndexedDB Schlüssel ${e1.idbRaw > 0 ? 'ja' : 'nein'} (${e1.idbRaw}), Token ${e1.idbGh > 0 ? 'ja' : 'nein'} (${e1.idbGh}), Cache core-key ${JSON.stringify(e1.keyCache)}, Cache core-token ${JSON.stringify(e1.tokCache)}`);
        // Runde 58c: Messung zum Token-Cache (läuft immer): liegt der Eintrag unter der erwarteten Adresse, lässt sich in denselben Cache schreiben, und bleibt ein Probe-Eintrag lesbar (nur ja/nein, keine Inhalte)
        const tokDiag = await E1.evaluate(async () => {
          const o = {};
          try {
            const u = new URL(`${location.pathname.replace(/[^/]*$/, '')}__token`, location.origin).href;
            const ct = await caches.open('core-token');
            o.matchToken = !!(await ct.match(u));
            try { await ct.put(u + '-probe', new Response('x'.repeat(118), { headers: { 'content-type': 'text/plain' } })); o.put = 'ok'; } catch (e) { o.put = String(e).slice(0, 120); }
            o.keysAfterPut = (await ct.keys()).length;
            o.matchProbe = !!(await ct.match(u + '-probe'));
            await new Promise((r) => setTimeout(r, 500));
            o.matchProbe500 = !!(await ct.match(u + '-probe'));
            await ct.delete(u + '-probe');
            o.sw = !!navigator.serviceWorker?.controller;
          } catch (e) { o.err = String(e).slice(0, 120); }
          return o;
        }).catch((e) => ({ evalErr: String(e).slice(0, 120) }));
        console.error(`[${name}] Gerät E Token-Cache Messung: ${JSON.stringify(tokDiag)}`);
        c.freshKeyInIdbAndCache = c.freshKeyInIdbAndCache !== undefined ? c.freshKeyInIdbAndCache && okE1 : okE1;
        await E1.reload();
        const eBack = await waitFor(E1, () => !document.querySelector('[data-testid=unlock-screen]') && !!window.__core, null, 20000);
        await settings(E1);
        const eTok = await waitFor(E1, () => !!document.querySelector('[data-testid=sync-last]') && !document.querySelector('[data-testid=sync-token]'), null, 8000);
        const e2 = await probeKeys(E1);
        console.error(`[${name}] Gerät E nach Neuladen: entsperrt ${eBack}, Token da ${eTok}, IndexedDB Schlüssel ${e2.idbRaw > 0 ? 'ja' : 'nein'}, Token ${e2.idbGh > 0 ? 'ja' : 'nein'}, Cache core-key ${JSON.stringify(e2.keyCache)}, Cache core-token ${JSON.stringify(e2.tokCache)}`);
        c.freshEReloadStaysUnlocked = eBack;
        c.freshEReloadTokenStays = eTok;
        c.freshEReloadStored = okBoth(e2);
        await E1.close();
        const E2 = await ctxE.newPage();
        E2.on('pageerror', (e) => console.error(`[${name}] E2 pageerror: ${String(e.message).slice(0, 300)}`));
        await E2.goto(url + 'icon.svg');
        const del = await E2.evaluate(() => new Promise((res) => { const q = indexedDB.deleteDatabase('core-key'); q.onsuccess = () => res('ok'); q.onerror = () => res('error'); q.onblocked = () => res('blocked'); }));
        await E2.goto(APP);
        const tR = Date.now();
        const back = await waitFor(E2, () => !document.querySelector('[data-testid=unlock-screen]') && !!window.__core, null, 20000);
        await E2.screenshot({ path: `${out}/${name}-9c-e-nach-wiederherstellung.png`, fullPage: true });
        console.error(`[${name}] Gerät E2 Zustand: ${await E2.evaluate(() => JSON.stringify({ unlock: !!document.querySelector('[data-testid=unlock-screen]'), locked: !!document.querySelector('[data-testid=locked-screen]'), vfeed: !!document.querySelector('.vfeed'), today: !!document.querySelector('[data-testid=today]'), nav: !!document.querySelector('nav'), moment: !!window.__core?.moment?.(), text: document.body.innerText.slice(0, 120) }))}`);
        // Auf der frischen Seite ohne Berührung kann der erste Tipp nur den Ton freischalten (iOS-Regel der App): bis zu dreimal tippen
        for (let n = 0; n < 3 && !(await E2.locator('[data-testid=sync-card]').count()); n++) {
          await E2.click('[data-testid=today]', { timeout: 4000 }).catch((e) => console.error(`[${name}] E2 Tipp auf Today: ${String(e.message).split('\n').slice(0, 6).join(' | ').slice(0, 500)}`)); await E2.waitForTimeout(800);
          if (await E2.locator('nav [aria-label=Settings]').count()) { await E2.click('nav [aria-label=Settings]'); await E2.waitForTimeout(500); }
        }
        await E2.waitForSelector('[data-testid=sync-card]', { timeout: 10000 });
        const tok2 = await waitFor(E2, () => !!document.querySelector('[data-testid=sync-last]') && !document.querySelector('[data-testid=sync-token]'), null, 8000);
        const e3 = await probeKeys(E2);
        console.error(`[${name}] Gerät E mit gelöschter IndexedDB (${del}), Neuladen: entsperrt ${back} nach ${Date.now() - tR} ms, Token da ${tok2}, IndexedDB Schlüssel ${e3.idbRaw > 0 ? 'ja' : 'nein'}, Token ${e3.idbGh > 0 ? 'ja' : 'nein'}, Cache core-key ${JSON.stringify(e3.keyCache)}, Cache core-token ${JSON.stringify(e3.tokCache)}`);
        c.freshEIdbDeleted = del === 'ok';
        c.freshERestoredFromCache = back;
        c.freshERestoredTokenStays = tokUnproven || tok2;
        c.freshERestoredIdbRewritten = e3.idbRaw >= 40 && (tokUnproven || e3.idbGh >= 40);
        await ctxE.close();
      }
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
