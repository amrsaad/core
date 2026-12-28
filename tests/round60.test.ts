// Runde 60: Offline-Pause ohne Netzabruf, Kopfleisten-Zeilen, Build-Zeile
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSync, WRITE_DELAY_MS, PAUSE_MAX_MS, OFFLINE_WAKE_MS, OFFLINE_PROBE_MS, type Sync } from '../src/lib/sync/controller';
import { stampChanges } from '../src/lib/sync/merge';
import { emptyState, type AppState } from '../src/lib/state';
import { buildLine, headSetLine, headStartLine, logStartup } from '../src/lib/startDiag';
import { diagLog } from '../src/lib/diag';
import { HEAD_TOP_KEY, stepHeadTop, IOS_BLUR_PX } from '../src/moments/phone/viewport';
import { fakeApi } from './sync-fake-api';

const rawKey = () => crypto.subtle.importKey('raw', new Uint8Array(32).fill(5), 'AES-GCM', false, ['encrypt', 'decrypt']);
const tick = () => new Promise((r) => setImmediate(r));
const advance = async (ms: number, s?: Sync) => {
  await vi.advanceTimersByTimeAsync(ms);
  const end = performance.now() + 10_000;
  for (let i = 0; i < 20; i++) await tick();
  while (s?.status().running && performance.now() < end) await tick();
  for (let i = 0; i < 20; i++) await tick();
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(new Date('2026-12-01T10:00:00Z'));
});
afterEach(() => vi.useRealTimers());

function setup() {
  const api = fakeApi();
  let online = true;
  const lines: string[] = [];
  let state: AppState = emptyState();
  const s = createSync({
    getState: () => state,
    adopt: (fn) => (state = fn(state)),
    getKey: rawKey,
    getToken: async () => 'ghp_TESTTOKENTESTTOKEN1234',
    fetchImpl: api.fetch,
    now: () => Date.now(),
    log: (l) => lines.push(l),
    isOnline: () => online,
  });
  const change = (id: string) => {
    state = stampChanges(state, { ...state, momentSeen: { ...state.momentSeen, [id]: 1_700_000_000_000 } }, Date.now());
    s.poke();
  };
  return { api, s, lines, change, setOnline: (v: boolean) => (online = v) };
}

describe('Offline: kein periodischer Netzabruf', () => {
  it('Browser meldet das Netz dauerhaft als weg: nach 30 min geht genau ein Versuch ab, davor keiner', async () => {
    const { api, s, lines, change, setOnline } = setup();
    await s.start();
    await advance(10, s);
    setOnline(false);
    s.offline();
    change('a');
    const calls = api.calls.length;
    await advance(OFFLINE_PROBE_MS - 2 * OFFLINE_WAKE_MS, s);
    expect(api.calls.length).toBe(calls);
    await advance(3 * OFFLINE_WAKE_MS, s);
    expect(api.calls.length).toBeGreaterThan(calls);
    expect(lines.filter((l) => l === 'sync: offline for 30 min, one try')).toHaveLength(1);
    const after = api.calls.length;
    await advance(10 * 60_000, s);
    expect(api.calls.length).toBe(after);
  });
  it('Netz kommt ohne online-Ereignis zurück: der Sync läuft von selbst wieder, ohne Abruf in der Offline-Zeit', async () => {
    const { api, s, lines, change, setOnline } = setup();
    await s.start();
    await advance(10, s);
    setOnline(false);
    s.offline();
    change('a');
    await advance(4 * OFFLINE_WAKE_MS, s);
    const calls = api.calls.length;
    setOnline(true);
    await advance(OFFLINE_WAKE_MS + WRITE_DELAY_MS + 1000, s);
    expect(api.calls.length).toBeGreaterThan(calls);
    expect(lines.filter((l) => l === 'sync: back online, no online event came')).toHaveLength(1);
    expect(lines.filter((l) => l === 'sync: offline, paused')).toHaveLength(1);
  });
  it('Start im Offline-Zustand ohne jedes Ereignis: nach Rückkehr des Netzes läuft der Sync von selbst', async () => {
    const { api, s, setOnline } = setup();
    setOnline(false);
    await s.start();
    await advance(2 * OFFLINE_WAKE_MS, s);
    const calls = api.calls.length;
    setOnline(true);
    await advance(OFFLINE_WAKE_MS + 1000, s);
    expect(api.calls.length).toBeGreaterThan(calls);
  });
  it('offline startet kein Abruf, genau eine Zeile, bei online läuft der Sync sofort', async () => {
    const { api, s, lines, change, setOnline } = setup();
    await s.start();
    await advance(10, s);
    const calls = api.calls.length;
    const before = lines.length;
    setOnline(false);
    s.offline();
    change('a');
    await advance(WRITE_DELAY_MS + 3 * PAUSE_MAX_MS, s);
    change('b');
    await advance(WRITE_DELAY_MS + PAUSE_MAX_MS, s);
    expect(api.calls.length).toBe(calls);
    expect(lines.filter((l) => l === 'sync: offline, paused')).toHaveLength(1);
    expect(lines.slice(before)).toEqual(['sync: offline, paused']);
    setOnline(true);
    s.online();
    await advance(10, s);
    expect(api.calls.length).toBeGreaterThan(calls);
    expect(s.status().error).toBeNull();
  });

  it('Start im Offline-Zustand ohne offline-Ereignis: ein Zeile, kein Abruf', async () => {
    const { api, s, lines, change, setOnline } = setup();
    setOnline(false);
    await s.start();
    change('a');
    await advance(WRITE_DELAY_MS + 2 * PAUSE_MAX_MS, s);
    expect(api.calls.length).toBe(0);
    expect(lines).toEqual(['sync: offline, paused']);
  });

  it('Rückkehr in den Vordergrund offline bleibt still, Sync now darf trotzdem versuchen', async () => {
    const { api, s, lines, setOnline } = setup();
    await s.start();
    await advance(10, s);
    const before = lines.length;
    setOnline(false);
    s.offline();
    const calls = api.calls.length;
    s.visible(false);
    s.visible(true);
    await advance(10, s);
    expect(api.calls.length).toBe(calls);
    // Runde 105: beim Verdecken kommt die eine Messzeile dazu
    expect(lines.slice(before)).toEqual(['sync: offline, paused', expect.stringMatching(/^sync: dirty check n 1 max \d+ sum \d+$/)]);
    await s.syncNow();
    expect(api.calls.length).toBeGreaterThan(calls);
  });

  it('online=true bleibt unverändert: Fehlerzeile bei Netzfehler wie bisher', async () => {
    const { api, s, lines } = setup();
    api.offline = true;
    await s.start();
    await advance(10, s);
    expect(lines.some((l) => l.startsWith('sync: GET contents network'))).toBe(true);
    expect(lines).not.toContain('sync: offline, paused');
  });
});

describe('Kopfleiste und Build: Diagnosezeilen', () => {
  beforeEach(() => diagLog.clear());

  it('Wortlaut der Zeilen', () => {
    expect(headStartLine('96')).toBe('head: top 96 px (own)');
    expect(headStartLine(null)).toBe('head: top default');
    expect(headStartLine('abc')).toBe('head: top default');
    expect(headSetLine(stepHeadTop(IOS_BLUR_PX, -1), IOS_BLUR_PX)).toBe('head: top set 108 px (was 112)');
    expect(buildLine('abc1234', '2026-12-01T10:00:00.000Z')).toBe('build: abc1234 2026-12-01T10:00:00.000Z');
  });

  it('Start schreibt genau eine build-Zeile und eine head-Zeile in den diagLog', () => {
    const store = new Map<string, string>([[HEAD_TOP_KEY, '100']]);
    vi.stubGlobal('window', { localStorage: { getItem: (k: string) => store.get(k) ?? null } });
    vi.stubGlobal('__APP_COMMIT__', 'abc1234');
    vi.stubGlobal('__APP_BUILT__', '2026-12-01T10:00:00.000Z');
    try {
      logStartup();
    } finally {
      vi.unstubAllGlobals();
    }
    const raw = diagLog.raw();
    expect(raw.filter((l) => l.startsWith('build: '))).toEqual(['build: abc1234 2026-12-01T10:00:00.000Z']);
    expect(raw.filter((l) => l.startsWith('head: '))).toEqual(['head: top 100 px (own)']);
  });
});
