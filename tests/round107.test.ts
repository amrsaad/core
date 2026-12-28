// Runde 107: Anzeige nach der Unterbrechung im Lauf, Messzeile, und nachgezogene Prüfungen zu den Runden 104 bis 106
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSync, RUN_BUSY_STEP_MS, SIDE_UPLOAD_AFTER_MS, WRITE_DELAY_MS, withoutSide, type Sync, type SyncDeps, type SyncMeta } from '../src/lib/sync/controller';
import { decryptDoc, encryptDoc } from '../src/lib/sync/crypto';
import { stampChanges, type SyncState } from '../src/lib/sync/merge';
import { emptyState, type AppState } from '../src/lib/state';
import type { DiagEntry } from '../src/lib/diag';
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
function device(api: FakeApi, tag = 'aaaa', extra: Partial<SyncDeps> = {}) {
  const lines: string[] = [];
  const session: DiagEntry[] = [];
  let meta: SyncMeta | undefined;
  const d = {
    state: emptyState() as AppState,
    lines,
    session,
    sync: undefined as unknown as Sync,
    meta: () => meta,
    setMeta: (m: SyncMeta) => (meta = m),
    restart() {
      d.sync?.stop();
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
          session.push({ t: Date.now(), d: tag, l });
        },
        loadMeta: async () => meta,
        saveMeta: async (m) => void (meta = m),
        ...extra,
      });
      running.push(d.sync);
    },
    change(fn: (s: AppState) => AppState, soft = false) {
      d.state = stampChanges(d.state, fn(d.state), Date.now());
      d.sync.poke(soft);
    },
  };
  d.restart();
  return d;
}

const seen = (id: string) => (s: AppState): AppState => ({ ...s, momentSeen: { ...s.momentSeen, [id]: 1_700_000_000_000 } });
const feed = (ms: number) => (s: AppState): AppState => ({ ...s, feedTime: { '2026-12-28': ms } });
const remote = async (api: FakeApi) => (await decryptDoc(await rawKey(), api.file!.text)).state;
const gets = (api: FakeApi) => api.calls.filter((c) => c.method === 'GET').length;

async function synced(extra: Partial<SyncDeps> = {}) {
  const api = fakeApi();
  const a = device(api, 'aaaa', extra);
  a.change(seen('m1'));
  await a.sync.syncNow();
  await advance(WRITE_DELAY_MS + 1);
  expect(api.puts).toBe(1);
  api.calls.length = 0;
  a.lines.length = 0;
  return { api, a };
}

/** Führt fn genau einmal in der Unterbrechung zwischen Zusammenführen und Packen aus */
function inTheGap(fn: () => void) {
  const Real = globalThis.MessageChannel;
  const hit = { n: 0 };
  vi.stubGlobal('MessageChannel', function () {
    if (!hit.n++) fn();
    return new Real();
  });
  return hit;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(new Date('2026-12-28T08:00:00Z'));
});
afterEach(() => {
  vi.unstubAllGlobals();
  running.forEach((s) => s.stop());
  running.length = 0;
  vi.useRealTimers();
});

describe('Runde 107: Änderung in der Unterbrechung des Laufs', () => {
  it('Inhalts-Upload: während des PUT steht "upload pending", der Folgelauf lädt die Änderung hoch', async () => {
    const { api, a } = await synced();
    const gap = inTheGap(() => a.change(seen('luecke')));
    let during: boolean | undefined;
    api.beforePut = () => (during = a.sync.status().pending);
    a.change(seen('m2'));
    await advance(WRITE_DELAY_MS + 1);
    expect(gap.n).toBeGreaterThan(0);
    expect(during).toBe(true);
    expect(a.sync.status().pending).toBe(true);
    expect((await remote(api)).momentSeen.luecke).toBeUndefined();
    await advance(WRITE_DELAY_MS + 1);
    expect(api.puts).toBe(3);
    expect((await remote(api)).momentSeen.luecke).toBeDefined();
    expect(a.sync.status().pending).toBe(false);
  });

  it('Upload nur wegen fälliger Nebensache: auch dann "upload pending" statt "syncing"', async () => {
    const { api, a } = await synced();
    a.change(feed(10_000), true);
    vi.setSystemTime(Date.now() + SIDE_UPLOAD_AFTER_MS + 1);
    inTheGap(() => a.change(seen('luecke')));
    let during: boolean | undefined;
    api.beforePut = () => (during = a.sync.status().pending);
    a.sync.visible(true);
    await advance(100);
    expect(api.puts).toBe(2);
    expect(during).toBe(true);
    expect(a.sync.status().pending).toBe(true);
    await advance(WRITE_DELAY_MS + 1);
    expect(api.puts).toBe(3);
    expect((await remote(api)).momentSeen.luecke).toBeDefined();
    expect(a.sync.status().pending).toBe(false);
  });
});

describe('Runde 107: Messzeile', () => {
  const check = (l: string[]) => l.filter((x) => x.startsWith('sync: dirty check'));

  it('ohne bestätigten Stand wird nichts serialisiert und nichts gezählt', async () => {
    const api = fakeApi();
    const a = device(api, 'aaaa', { isOnline: () => false });
    await a.sync.start();
    a.change(seen('y'));
    a.sync.visible(false);
    await advance(0);
    expect(api.calls).toHaveLength(0);
    expect(a.meta()?.unsynced).toBe(true);
    expect(check(a.lines)).toEqual([]);
  });

  it('visibilitychange und pagehide nacheinander: die Messzeile löst keinen zweiten Lauf aus', async () => {
    const api = fakeApi();
    const session: DiagEntry[] = [];
    const lines: string[] = [];
    // nur die Messzeile landet im Protokoll: so ist sie beim Verdecken die einzige neue Zeile
    const log = (l: string) => {
      lines.push(l);
      if (l.startsWith('sync: dirty check')) session.push({ t: Date.now(), d: 'aaaa', l });
    };
    const a = device(api, 'aaaa', { log, diag: () => session });
    a.state = stampChanges(a.state, seen('m1')(a.state), Date.now());
    await a.sync.start();
    await advance(100);
    api.calls.length = 0;
    vi.setSystemTime(Date.now() + 1000);
    a.sync.visible(false);
    a.sync.visible(false);
    await advance(100);
    expect(check(lines)).toHaveLength(1);
    expect(api.calls).toHaveLength(0);
    expect(a.state.diag?.some((e) => e.l.startsWith('sync: dirty check'))).toBe(true);
  });
});

describe('Runde 107: nachgezogen zu 104 bis 106', () => {
  it('PUT scheitert: uploadedAt bleibt, die Wiederholung lädt hoch', async () => {
    const api = fakeApi();
    let failPut = false;
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (failPut && init?.method === 'PUT') {
        failPut = false;
        return new Response('{}', { status: 503 });
      }
      return api.fetch(input, init);
    }) as typeof fetch;
    const a = device(api, 'aaaa', { fetchImpl });
    a.change(seen('m1'));
    await a.sync.syncNow();
    const before = a.meta()?.uploadedAt;
    expect(before).toBeDefined();
    failPut = true;
    vi.setSystemTime(Date.now() + 1000);
    a.change(seen('f'));
    await advance(WRITE_DELAY_MS + 1);
    expect(failPut).toBe(false);
    expect(api.puts).toBe(1);
    expect(a.meta()?.uploadedAt).toBe(before);
    expect(a.meta()?.unsynced).toBe(true);
    await advance(15_100);
    expect(api.puts).toBe(2);
    expect(a.meta()!.uploadedAt!).toBeGreaterThan(before!);
    expect((await remote(api)).momentSeen.f).toBeDefined();
  });

  it('zwei Geräte: A lässt Nebensache liegen, B lädt Inhalt, A führt zusammen und behält Diagnose und feedTime', async () => {
    const { api, a } = await synced();
    a.session.push({ t: Date.now() + 1, d: 'aaaa', l: 'nur auf a' });
    a.change(feed(10_000), true);
    await advance(WRITE_DELAY_MS + 1);
    a.sync.visible(false);
    await advance(100);
    expect(api.puts).toBe(1);
    const b = device(api, 'bbbb');
    await b.sync.start();
    await advance(100);
    b.change(seen('von-b'));
    await b.sync.syncNow();
    const puts = api.puts;
    a.sync.visible(true);
    await advance(100);
    expect(api.puts).toBe(puts);
    expect(a.state.momentSeen['von-b']).toBeDefined();
    expect(a.state.feedTime).toEqual({ '2026-12-28': 10_000 });
    expect(a.state.diag?.some((e) => e.l === 'nur auf a')).toBe(true);
    a.change(seen('von-a'));
    await advance(WRITE_DELAY_MS + 1);
    const r = await remote(api);
    expect(r.feedTime).toEqual({ '2026-12-28': 10_000 });
    expect(r.diag?.some((e) => e.l === 'nur auf a')).toBe(true);
    expect(Object.keys(r.momentSeen).sort()).toEqual(['m1', 'von-a', 'von-b']);
  });

  // Achtung: der folgende Upload schreibt den Stand ohne das unbekannte Feld (merge.ts kennt nur seine Felder, der Schutz davor ist SYNC_VERSION)
  it('ein unbekanntes Feld im Stand auf GitHub zählt als Inhalt: Upload', async () => {
    const { api, a } = await synced();
    const doc = await decryptDoc(await rawKey(), api.file!.text);
    (doc.state as unknown as Record<string, unknown>).neuesFeld = { x: 1 };
    expect(withoutSide(doc.state as SyncState)).toHaveProperty('neuesFeld');
    api.file = { text: await encryptDoc(await rawKey(), doc), sha: newSha() };
    a.sync.visible(true);
    await advance(100);
    expect(api.puts).toBe(2);
  });

  it('uploadedAt in der Zukunft (verstellte Uhr): Upload', async () => {
    const { api, a } = await synced();
    a.change(feed(10_000), true);
    a.sync.stop();
    a.setMeta({ ...a.meta(), uploadedAt: Date.now() + 60 * 60_000 });
    a.restart();
    await a.sync.start();
    await advance(100);
    expect(api.puts).toBe(2);
  });

  it('Neustart innerhalb der Ruhezeit: der neue Controller lädt die Änderung mit der gespeicherten Meta hoch', async () => {
    const { api, a } = await synced();
    a.change(seen('kurz'));
    await advance(100);
    expect(a.meta()?.unsynced).toBe(true);
    a.sync.stop();
    a.restart();
    await a.sync.start();
    await advance(100);
    expect(api.puts).toBe(2);
    expect((await remote(api)).momentSeen.kurz).toBeDefined();
    expect(a.meta()?.unsynced).toBe(false);
  });

  it('Start bei Bewegung: der erste Lauf wartet, danach wartet der erste Upload wie gewohnt auf das Spielen', async () => {
    const api = fakeApi();
    let moving = true;
    let play = () => {};
    const a = device(api, 'aaaa', { swiping: () => moving, firstPlay: () => new Promise<void>((r) => (play = r)) });
    a.state = stampChanges(a.state, seen('m1')(a.state), Date.now());
    await a.sync.start();
    await advance(3 * RUN_BUSY_STEP_MS);
    expect(api.calls).toHaveLength(0);
    moving = false;
    await vi.advanceTimersByTimeAsync(RUN_BUSY_STEP_MS);
    for (let i = 0; i < 200 && !a.lines.includes('sync: first upload waits for first playback'); i++) await tick();
    expect(a.lines.filter((l) => l === 'sync: first upload waits for first playback')).toHaveLength(1);
    expect(api.puts).toBe(0);
    play();
    await advance(100);
    expect(api.puts).toBe(1);
    expect(a.lines.filter((l) => l.startsWith('sync: first upload released (playing)'))).toHaveLength(1);
  });

  it('offline() und online() während des Wartens: genau ein Lauf danach', async () => {
    let moving = false;
    const { api, a } = await synced({ swiping: () => moving });
    moving = true;
    a.change(seen('w'));
    await advance(WRITE_DELAY_MS + 1);
    a.sync.offline();
    a.sync.online();
    await advance(3 * RUN_BUSY_STEP_MS);
    expect(api.calls).toHaveLength(0);
    moving = false;
    await advance(RUN_BUSY_STEP_MS);
    expect(api.puts).toBe(2);
    await advance(10 * 60_000);
    expect(api.puts).toBe(2);
    expect(gets(api)).toBe(1);
  });
});
