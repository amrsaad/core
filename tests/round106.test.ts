// Runde 106: bewegt der Nutzer gerade etwas (Wisch, Fahrt, Scrollen), beginnt bei sichtbarer App kein Sync-Lauf. Er wird sicher nachgeholt.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSync, DIRTY_CHECK_QUIET_MS, RUN_BUSY_MAX_MS, RUN_BUSY_STEP_MS, WRITE_DELAY_MS, type Sync, type SyncDeps } from '../src/lib/sync/controller';
import * as merge from '../src/lib/sync/merge';
import { MOVING_MAX_MS, saveGate, SCROLL_TAIL_MS, scrollMoved, scrollStopped, userMoving } from '../src/lib/useAppState';
import { emptyState, type AppState } from '../src/lib/state';
import { fakeApi } from './sync-fake-api';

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

/** Gerät mit einem abgeschlossenen ersten Upload, danach steuert m.on das Bewegungs-Signal */
async function synced(extra: Partial<SyncDeps> = {}) {
  const api = fakeApi();
  const lines: string[] = [];
  const m = { on: false };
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
    swiping: () => m.on,
    ...extra,
  });
  running.push(s);
  let i = 0;
  const change = () => {
    d.state = merge.stampChanges(d.state, { ...d.state, momentSeen: { ...d.state.momentSeen, [`m${++i}`]: 1_700_000_000_000 } }, Date.now());
    s.poke();
  };
  change();
  await s.syncNow();
  await advance(WRITE_DELAY_MS + 1);
  expect(api.puts).toBe(1);
  api.calls.length = 0;
  lines.length = 0;
  const waitLines = () => lines.filter((l) => l.startsWith('sync: run waited'));
  const gets = () => api.calls.filter((c) => c.method === 'GET').length;
  return { s, api, m, change, waitLines, gets };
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

describe('Runde 106: kein Lauf während einer Bewegung', () => {
  it('der Lauf startet nicht, solange sich etwas bewegt, und danach genau einmal, auch mit Änderungen während des Wartens', async () => {
    const t = await synced();
    t.change();
    t.m.on = true;
    for (let i = 0; i < 2; i++) {
      // der Schreib-Zeitgeber läuft ab, dann kommt die nächste Änderung dazu
      await advance(WRITE_DELAY_MS + 1);
      t.change();
    }
    expect(t.api.calls).toHaveLength(0);
    t.m.on = false;
    await advance(RUN_BUSY_STEP_MS);
    expect(t.api.puts).toBe(2);
    await advance(3 * WRITE_DELAY_MS);
    expect(t.api.puts).toBe(2);
    expect(t.s.status().pending).toBe(false);
    expect(t.waitLines()).toHaveLength(1);
    expect(t.waitLines()[0]).toMatch(/^sync: run waited \d+ ms \(busy\)$/);
  });

  it('die Zeile steht höchstens einmal je Öffnung und nie ohne Warten', async () => {
    const t = await synced();
    t.change();
    await advance(WRITE_DELAY_MS + 1);
    expect(t.waitLines()).toHaveLength(0);
    for (let i = 0; i < 2; i++) {
      t.change();
      t.m.on = true;
      await advance(WRITE_DELAY_MS + 1);
      t.m.on = false;
      await advance(RUN_BUSY_STEP_MS);
    }
    expect(t.api.puts).toBe(4);
    expect(t.waitLines()).toHaveLength(1);
  });

  it('nach RUN_BUSY_MAX_MS läuft er trotz Bewegung', async () => {
    const t = await synced();
    t.change();
    t.m.on = true;
    await advance(WRITE_DELAY_MS + RUN_BUSY_MAX_MS - RUN_BUSY_STEP_MS);
    expect(t.api.calls).toHaveLength(0);
    await advance(2 * RUN_BUSY_STEP_MS);
    expect(t.api.puts).toBe(2);
    expect(t.waitLines()).toEqual([`sync: run waited ${RUN_BUSY_MAX_MS} ms (busy)`]);
  });

  it('beim Verdecken läuft ein verschobener Lauf sofort', async () => {
    const t = await synced();
    t.change();
    t.m.on = true;
    await advance(WRITE_DELAY_MS + 1);
    expect(t.api.calls).toHaveLength(0);
    t.s.visible(false);
    await advance(0);
    expect(t.api.puts).toBe(2);
  });

  it('beim Verdecken geht auch ein verschobener Abruf ohne lokale Änderung nicht verloren', async () => {
    const t = await synced();
    t.m.on = true;
    t.s.online();
    await advance(100);
    expect(t.api.calls).toHaveLength(0);
    t.s.visible(false);
    await advance(0);
    expect(t.gets()).toBeGreaterThan(0);
  });

  it('ein verschobener Abruf bleibt ein Abruf, auch wenn der Schreib-Zeitgeber dazukommt', async () => {
    const t = await synced({ uploadGapMs: 3_600_000 });
    t.change();
    t.m.on = true;
    t.s.online();
    await advance(WRITE_DELAY_MS + 1);
    t.m.on = false;
    await advance(RUN_BUSY_STEP_MS);
    // der Upload wartet auf den Mindestabstand, gelesen wird trotzdem
    expect(t.gets()).toBeGreaterThan(0);
    expect(t.api.puts).toBe(1);
  });

  it('Sync now läuft sofort trotz Bewegung und erledigt den verschobenen Lauf', async () => {
    const t = await synced();
    t.change();
    t.m.on = true;
    await advance(WRITE_DELAY_MS + 1);
    await t.s.syncNow();
    expect(t.api.puts).toBe(2);
    const n = t.api.calls.length;
    t.m.on = false;
    await advance(RUN_BUSY_MAX_MS);
    expect(t.api.calls).toHaveLength(n);
  });

  it('stop() räumt den Wartezeitgeber ab', async () => {
    const t = await synced();
    t.change();
    t.m.on = true;
    await advance(WRITE_DELAY_MS + DIRTY_CHECK_QUIET_MS);
    t.s.stop();
    expect(vi.getTimerCount()).toBe(0);
    t.m.on = false;
    await advance(RUN_BUSY_MAX_MS);
    expect(t.api.calls).toHaveLength(0);
  });

  it('Änderung in der Lücke zwischen Zusammenführen und Packen geht nicht verloren', async () => {
    const t = await synced();
    const Real = globalThis.MessageChannel;
    let gap = 0;
    vi.stubGlobal('MessageChannel', function () {
      if (!gap++) t.change();
      return new Real();
    });
    try {
      t.change();
      await advance(WRITE_DELAY_MS + 1);
      expect(gap).toBeGreaterThan(0);
      expect(t.s.status().pending).toBe(true);
      await advance(WRITE_DELAY_MS + 1);
      expect(t.api.puts).toBe(3);
      expect(t.s.status().pending).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('Runde 106: das Bewegungs-Signal', () => {
  const gate = (p: Partial<typeof saveGate>) => ({ busy: false, at: 0, scrollUntil: 0, ...p });

  it('Kartenbewegung gilt, fällt aber ohne neues Ereignis nach MOVING_MAX_MS ab', () => {
    expect(userMoving(gate({}), 1)).toBe(false);
    expect(userMoving(gate({ busy: true, at: 100 }), 100 + MOVING_MAX_MS - 1)).toBe(true);
    expect(userMoving(gate({ busy: true, at: 100 }), 100 + MOVING_MAX_MS)).toBe(false);
    saveGate.busy = true;
    expect(userMoving(saveGate, performance.now())).toBe(true);
    saveGate.busy = false;
    expect(userMoving(saveGate, performance.now())).toBe(false);
  });

  it('Scrollen setzt es, nach dem Loslassen noch SCROLL_TAIL_MS, ohne Loslassen höchstens MOVING_MAX_MS', () => {
    scrollMoved(1_000);
    expect(userMoving(saveGate, 1_000 + MOVING_MAX_MS - 1)).toBe(true);
    expect(userMoving(saveGate, 1_000 + MOVING_MAX_MS)).toBe(false);
    scrollStopped(2_000);
    expect(userMoving(saveGate, 2_000 + SCROLL_TAIL_MS - 1)).toBe(true);
    expect(userMoving(saveGate, 2_000 + SCROLL_TAIL_MS)).toBe(false);
    // das Speichern wartet nicht auf das Scrollen
    expect(saveGate.busy).toBe(false);
    saveGate.scrollUntil = 0;
  });
});
