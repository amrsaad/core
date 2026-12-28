// Runde 104: der Sync lädt nur hoch, wenn sich gegenüber GitHub Inhalt geändert hat. Nebensache allein fährt höchstens alle 3 Stunden.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSync, NEBENSACHE, SIDE_UPLOAD_AFTER_MS, WRITE_DELAY_MS, type Sync, type SyncMeta } from '../src/lib/sync/controller';
import { decryptDoc, encryptDoc } from '../src/lib/sync/crypto';
import { stampChanges } from '../src/lib/sync/merge';
import { emptyState, type AppState } from '../src/lib/state';
import type { DiagEntry } from '../src/lib/diag';
import { bumpColdNetStart } from '../src/moments/signals';
import { fakeApi, newSha, type FakeApi } from './sync-fake-api';

const rawKey = () => crypto.subtle.importKey('raw', new Uint8Array(32).fill(5), 'AES-GCM', false, ['encrypt', 'decrypt']);
const running: Sync[] = [];
const tick = () => new Promise((r) => setImmediate(r));
const advance = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
  const end = performance.now() + 10_000;
  for (let i = 0; i < 20; i++) await tick();
  while (running.some((x) => x.status().running) && performance.now() < end) await tick();
  for (let i = 0; i < 20; i++) await tick();
};

/** Ein Gerät: Zustand, Sitzungs-Protokoll und gespeicherte SyncMeta überleben restart(), der Controller nicht */
function device(api: FakeApi) {
  const lines: string[] = [];
  const session: DiagEntry[] = [];
  let meta: SyncMeta | undefined;
  const d = {
    state: emptyState() as AppState,
    lines,
    sync: undefined as unknown as Sync,
    meta: () => meta,
    restart() {
      d.sync?.stop();
      session.length = 0;
      d.sync = createSync({
        uploadGapMs: 0,
        getState: () => d.state,
        adopt: (fn) => (d.state = fn(d.state)),
        getKey: rawKey,
        getToken: async () => 'ghp_TESTTOKENTESTTOKEN1234',
        fetchImpl: api.fetch,
        now: () => Date.now(),
        diag: () => session,
        log: (l) => {
          lines.push(l);
          session.push({ t: Date.now(), d: 'aaaa', l });
        },
        loadMeta: async () => meta,
        saveMeta: async (m) => void (meta = m),
      });
      running.push(d.sync);
    },
    change(fn: (s: AppState) => AppState, soft = false) {
      d.state = stampChanges(d.state, fn(d.state), Date.now());
      d.sync.poke(soft);
    },
    /** eine Öffnung der App: starten, ansehen, verlassen */
    async open(ms = 8_500) {
      vi.setSystemTime(Date.now() + 60_000);
      d.restart();
      session.push({ t: Date.now(), d: 'aaaa', l: 'app: visible' });
      await d.sync.start();
      await advance(ms);
      vi.setSystemTime(Date.now() + 1);
      session.push({ t: Date.now(), d: 'aaaa', l: 'app: hidden' });
      d.sync.visible(false);
      await advance(100);
    },
  };
  d.restart();
  return d;
}

const seen = (id: string) => (s: AppState): AppState => ({ ...s, momentSeen: { ...s.momentSeen, [id]: 1_700_000_000_000 } });
const remote = async (api: FakeApi) => (await decryptDoc(await rawKey(), api.file!.text)).state;
const count = (l: string[], x: string) => l.filter((e) => e === x).length;

/** Gerät mit einem abgeschlossenen ersten Upload */
async function synced() {
  const api = fakeApi();
  const a = device(api);
  a.change(seen('m1'));
  await a.sync.syncNow();
  expect(api.puts).toBe(1);
  return { api, a };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(new Date('2026-12-28T08:00:00Z'));
});
afterEach(() => {
  running.forEach((s) => s.stop());
  running.length = 0;
  vi.useRealTimers();
});

describe('Runde 104: nur bei Änderung hochladen', () => {
  it('die Liste der Nebensache ist bewusst klein', () => {
    expect(NEBENSACHE).toEqual({ state: ['diag', 'feedTime'], daySignals: ['coldNetStarts'] });
  });

  it('zwei Öffnungen ohne Änderung: null Uploads, je Öffnung eine Zeile', async () => {
    const { api, a } = await synced();
    a.lines.length = 0;
    await a.open();
    await a.open();
    expect(api.puts).toBe(1);
    expect(count(a.lines, 'sync: nothing to upload')).toBe(2);
    expect(a.sync.status().pending).toBe(false);
    expect(a.sync.status().error).toBeNull();
    // die Zeilen stehen beim Verlassen im gespeicherten Stand und überleben so den Neustart
    expect(a.state.diag?.some((e) => e.l === 'sync: nothing to upload')).toBe(true);
  });

  it('Inhalt geändert: Upload wie bisher', async () => {
    const { api, a } = await synced();
    a.change(seen('m2'));
    await advance(WRITE_DELAY_MS + 1);
    expect(api.puts).toBe(2);
    expect(Object.keys((await remote(api)).momentSeen).sort()).toEqual(['m1', 'm2']);
  });

  it('nur ein Zeitstempel (Löschung) ist neu: Upload', async () => {
    const { api, a } = await synced();
    a.state = { ...a.state, syncTs: { ...a.state.syncTs, 'saved:x': Date.now() } };
    a.sync.visible(false);
    await advance(100);
    expect(api.puts).toBe(2);
  });

  it('nur feedTime und coldNetStarts: kein Upload, beides fährt mit der nächsten Änderung mit', async () => {
    const { api, a } = await synced();
    a.change((s) => ({ ...s, feedTime: { '2026-12-28': 10_000 } }), true);
    await advance(WRITE_DELAY_MS + 1);
    a.change((s) => bumpColdNetStart(s, '2026-12-28'));
    await advance(WRITE_DELAY_MS + 1);
    a.sync.visible(false);
    await advance(100);
    expect(api.puts).toBe(1);
    expect(a.sync.status().pending).toBe(false);
    a.sync.visible(true);
    await advance(100);
    a.change(seen('m2'));
    await advance(WRITE_DELAY_MS + 1);
    expect(api.puts).toBe(2);
    const r = await remote(api);
    expect(r.feedTime).toEqual({ '2026-12-28': 10_000 });
    expect(r.signals?.days['2026-12-28'].coldNetStarts).toBe(1);
  });

  it('nur Nebensache und letzter Upload älter als 3 Stunden: Upload, auch nach einem Neustart', async () => {
    const { api, a } = await synced();
    a.change((s) => ({ ...s, feedTime: { '2026-12-28': 10_000 } }), true);
    vi.setSystemTime(Date.now() + SIDE_UPLOAD_AFTER_MS - 10 * 60_000);
    await a.open();
    expect(api.puts).toBe(1);
    vi.setSystemTime(Date.now() + 20 * 60_000);
    a.lines.length = 0;
    await a.open();
    expect(api.puts).toBe(2);
    expect(count(a.lines, 'sync: upload due (log only)')).toBe(1);
    expect((await remote(api)).feedTime).toEqual({ '2026-12-28': 10_000 });
  });

  it('Neustart mit offener Änderung (App vor dem Upload beendet): Upload', async () => {
    const { api, a } = await synced();
    a.sync.stop();
    a.state = stampChanges(a.state, seen('offen')(a.state), Date.now());
    a.restart();
    await a.sync.start();
    await advance(100);
    expect(api.puts).toBe(2);
    expect((await remote(api)).momentSeen.offen).toBeDefined();
  });

  it('ohne gespeicherten Zeitpunkt wird im Zweifel hochgeladen', async () => {
    const api = fakeApi();
    const a = device(api);
    await a.sync.syncNow();
    const b = device(api);
    b.state = a.state;
    b.change((s) => ({ ...s, feedTime: { '2026-12-28': 1 } }), true);
    await advance(WRITE_DELAY_MS + 1);
    expect(api.puts).toBe(2);
  });

  it('fehlgeschlagener Abruf (GET) vor dem Upload wird wiederholt, auch nach einem Neustart', async () => {
    const { api, a } = await synced();
    api.failNext.push(503);
    a.change(seen('f'));
    await advance(WRITE_DELAY_MS + 1);
    expect(api.puts).toBe(1);
    expect(a.meta()?.unsynced).toBe(true);
    await advance(15_100);
    expect(api.puts).toBe(2);
    expect(a.meta()?.unsynced).toBe(false);
    // zweiter Fall: Fehler, dann Neustart statt Wiederholung
    api.failNext.push(503);
    a.change(seen('g'));
    await advance(WRITE_DELAY_MS + 1);
    await a.open();
    expect(api.puts).toBe(3);
    expect((await remote(api)).momentSeen.g).toBeDefined();
  });

  it('Zusammenführen: lokale und fremde Änderung wird wie bisher hochgeladen, nur fremde nicht', async () => {
    const { api, a } = await synced();
    const b = device(api);
    await b.sync.start();
    await advance(100);
    b.change(seen('von-b'));
    await b.sync.syncNow();
    const puts = api.puts;
    // nur GitHub ist neuer: übernehmen, nichts schreiben
    a.sync.visible(true);
    await advance(100);
    expect(a.state.momentSeen['von-b']).toBeDefined();
    expect(api.puts).toBe(puts);
    // beide neu
    b.change(seen('von-b2'));
    await b.sync.syncNow();
    a.state = stampChanges(a.state, seen('von-a')(a.state), Date.now());
    a.sync.visible(false);
    await advance(100);
    expect(api.puts).toBe(puts + 2);
    expect(Object.keys((await remote(api)).momentSeen).sort()).toEqual(['m1', 'von-a', 'von-b', 'von-b2']);
  });

  it('Datei auf GitHub weg: Upload, auch ohne Änderung', async () => {
    const { api, a } = await synced();
    api.file = null;
    await a.open();
    expect(api.puts).toBe(2);
  });

  it('fehlt auf GitHub ein Feld, das lokal da ist, wird geschrieben', async () => {
    const { api, a } = await synced();
    const doc = await decryptDoc(await rawKey(), api.file!.text);
    doc.state.momentSeen = {};
    api.file = { text: await encryptDoc(await rawKey(), doc), sha: newSha() };
    await a.open();
    expect(api.puts).toBe(2);
  });

  it('Sync now schreibt neue Diagnosezeilen auch innerhalb der 3 Stunden', async () => {
    const { api, a } = await synced();
    vi.setSystemTime(Date.now() + 1000);
    await a.open();
    expect(api.puts).toBe(1);
    await a.sync.syncNow();
    await advance(100);
    expect(api.puts).toBe(2);
  });
});
