// Runde 105: die Prüfung auf ungesicherte Änderungen serialisiert den ganzen Stand. Sie läuft nicht mehr in poke, sondern in einer Ruhephase oder beim Verlassen.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSync, DIRTY_CHECK_BUSY_MS, DIRTY_CHECK_QUIET_MS, WRITE_DELAY_MS, type Sync, type SyncDeps, type SyncMeta } from '../src/lib/sync/controller';
import * as merge from '../src/lib/sync/merge';
import { emptyState, type AppState } from '../src/lib/state';
import { fakeApi } from './sync-fake-api';

vi.mock('../src/lib/sync/merge', async (orig) => {
  const m = await orig<typeof import('../src/lib/sync/merge')>();
  return { ...m, toDoc: vi.fn(m.toDoc) };
});
const toDoc = vi.mocked(merge.toDoc);

const key = () => crypto.subtle.importKey('raw', new Uint8Array(32).fill(5), 'AES-GCM', false, ['encrypt', 'decrypt']);
const running: Sync[] = [];
const tick = () => new Promise((r) => setImmediate(r));
const advance = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
  const end = performance.now() + 10_000;
  for (let i = 0; i < 20; i++) await tick();
  while (running.some((x) => x.status().running) && performance.now() < end) await tick();
  for (let i = 0; i < 20; i++) await tick();
};

/** Gerät mit einem abgeschlossenen ersten Upload */
async function synced(extra: Partial<SyncDeps> = {}) {
  const api = fakeApi();
  const lines: string[] = [];
  let meta: SyncMeta | undefined;
  const d = { state: emptyState() as AppState };
  const s = createSync({
    uploadGapMs: 0,
    getState: () => d.state,
    adopt: (fn) => (d.state = fn(d.state)),
    getKey: key,
    getToken: async () => 'ghp_TESTTOKENTESTTOKEN1234',
    fetchImpl: api.fetch,
    now: () => Date.now(),
    log: (l) => lines.push(l),
    saveMeta: async (m) => void (meta = m),
    ...extra,
  });
  running.push(s);
  let i = 0;
  const change = (fn?: (x: AppState) => AppState, soft = false) => {
    const next = fn ? fn(d.state) : { ...d.state, momentSeen: { ...d.state.momentSeen, [`m${++i}`]: 1_700_000_000_000 } };
    d.state = merge.stampChanges(d.state, next, Date.now());
    s.poke(soft);
  };
  change();
  await s.syncNow();
  await advance(WRITE_DELAY_MS + 1);
  expect(api.puts).toBe(1);
  toDoc.mockClear();
  lines.length = 0;
  const checkLines = () => lines.filter((l) => l.startsWith('sync: dirty check'));
  return { s, api, lines, change, meta: () => meta, checkLines };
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

describe('Runde 105: Prüfung nicht im Commit', () => {
  it('poke serialisiert nichts, nach der Ruhezeit läuft die Prüfung genau einmal, auch nach zehn Änderungen', async () => {
    const t = await synced();
    for (let i = 0; i < 10; i++) {
      t.change();
      await advance(300);
    }
    expect(toDoc).not.toHaveBeenCalled();
    expect(t.s.status().pending).toBe(false);
    // gespeichert ist schon der Zweifel: lädt die App jetzt neu, gilt der Stand als ungesichert
    expect(t.meta()?.unsynced).toBe(true);
    await advance(DIRTY_CHECK_QUIET_MS - 300 - 10);
    expect(toDoc).not.toHaveBeenCalled();
    await advance(20);
    expect(toDoc).toHaveBeenCalledTimes(1);
    expect(t.s.status().pending).toBe(true);
    expect(t.meta()?.unsynced).toBe(true);
    await advance(3_000);
    expect(toDoc).toHaveBeenCalledTimes(1);
    await advance(WRITE_DELAY_MS);
    expect(t.api.puts).toBe(2);
    expect(t.s.status().pending).toBe(false);
    expect(t.meta()?.unsynced).toBe(false);
  });

  it('ergibt die Prüfung keinen Unterschied, wird der gespeicherte Zweifel zurückgenommen', async () => {
    const t = await synced();
    t.change((s) => ({ ...s, momentSeen: { ...s.momentSeen } }));
    expect(t.meta()?.unsynced).toBe(true);
    await advance(DIRTY_CHECK_QUIET_MS + 10);
    expect(t.meta()?.unsynced).toBe(false);
    expect(t.s.status().pending).toBe(false);
  });

  it('während eines Wischs läuft keine Prüfung, danach schon', async () => {
    let swiping = true;
    const t = await synced({ swiping: () => swiping });
    t.change();
    await advance(DIRTY_CHECK_QUIET_MS + 3 * DIRTY_CHECK_BUSY_MS);
    expect(toDoc).not.toHaveBeenCalled();
    swiping = false;
    await advance(DIRTY_CHECK_BUSY_MS);
    expect(toDoc).toHaveBeenCalledTimes(1);
  });

  it('Ruhephase: beginnt vor ihr ein Wisch, wird verschoben', async () => {
    let swiping = false;
    const idle: (() => void)[] = [];
    const t = await synced({ swiping: () => swiping, whenIdle: (fn) => (idle.push(fn), () => {}) });
    t.change();
    await advance(DIRTY_CHECK_QUIET_MS);
    expect(idle).toHaveLength(1);
    swiping = true;
    idle.shift()!();
    expect(toDoc).not.toHaveBeenCalled();
    swiping = false;
    await advance(DIRTY_CHECK_BUSY_MS);
    idle.shift()!();
    expect(toDoc).toHaveBeenCalledTimes(1);
  });

  it('Verdecken vor der Ruhezeit: Prüfung wird nachgeholt, Inhalt wird hochgeladen', async () => {
    const t = await synced();
    t.change();
    await advance(100);
    expect(toDoc).not.toHaveBeenCalled();
    t.s.visible(false);
    // gleich im Aufruf, nicht erst nach einem Zeitgeber
    expect(t.meta()?.unsynced).toBe(true);
    await advance(100);
    expect(t.api.puts).toBe(2);
    expect(t.meta()?.unsynced).toBe(false);
  });

  it('Verdecken vor der Ruhezeit: reine Nebensache lädt nichts hoch', async () => {
    const t = await synced();
    t.change((s) => ({ ...s, feedTime: { '2026-12-28': 10_000 } }), true);
    t.change((s) => ({ ...s, diag: [{ t: Date.now(), d: 'aaaa', l: 'x' }] }));
    t.s.visible(false);
    await advance(100);
    expect(t.api.puts).toBe(1);
    expect(t.s.status().pending).toBe(false);
  });

  it('Änderung, die erst nach dem Verdecken ankommt (React-Commit danach), wird sofort geprüft', async () => {
    const t = await synced();
    t.s.visible(false);
    await advance(100);
    t.change();
    expect(t.meta()?.unsynced).toBe(true);
    await advance(WRITE_DELAY_MS + 1);
    expect(t.api.puts).toBe(2);
  });

  it('die Messzeile erscheint höchstens einmal je Öffnung und löst keinen Upload aus', async () => {
    const t = await synced();
    t.change();
    await advance(WRITE_DELAY_MS + 1);
    expect(t.checkLines()).toHaveLength(0);
    for (let i = 0; i < 3; i++) t.s.visible(false);
    await advance(100);
    expect(t.checkLines()).toHaveLength(1);
    expect(t.checkLines()[0]).toMatch(/^sync: dirty check n \d+ max \d+ sum \d+$/);
    expect(t.api.puts).toBe(2);
    t.s.visible(true);
    await advance(100);
    t.s.visible(false);
    await advance(100);
    expect(t.checkLines()).toHaveLength(2);
    expect(t.checkLines()[1]).toMatch(/^sync: dirty check n 1 /);
    expect(t.api.puts).toBe(2);
  });
});
