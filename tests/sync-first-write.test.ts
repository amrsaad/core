// Runde 12: der erste Upload nach dem Öffnen wartet auf das erste PLAYING (höchstens 20 s). Downloads bleiben, wie sie sind.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSync, FIRST_WRITE_MAX_MS } from '../src/lib/sync/controller';
import { hasFirstPlayed, markFirstPlay, resetFirstPlay, waitFirstPlay } from '../src/lib/sync/firstPlay';
import { emptyState } from '../src/lib/state';
import { fakeApi } from './sync-fake-api';

const TOKEN = 'ghp_TESTTOKENTESTTOKEN1234';
const key = () => crypto.subtle.importKey('raw', new Uint8Array(32).fill(5), 'AES-GCM', false, ['encrypt', 'decrypt']);
const tick = () => new Promise((r) => setImmediate(r));

describe('Erster Upload wartet auf das erste PLAYING', () => {
  const running: { stop(): void; status(): { running: boolean } }[] = [];
  const advance = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms);
    for (let i = 0; i < 30; i++) await tick();
    const end = performance.now() + 300;
    while (running.some((x) => x.status().running) && performance.now() < end) await tick();
    for (let i = 0; i < 30; i++) await tick();
  };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(new Date('2026-11-13T10:00:00Z'));
    resetFirstPlay();
  });
  afterEach(() => {
    running.forEach((s) => s.stop());
    running.length = 0;
    vi.useRealTimers();
  });

  function dev(withGate = true) {
    const api = fakeApi();
    const lines: string[] = [];
    const d = { state: { ...emptyState(), momentSeen: { m1: 1_700_000_000_000 } as Record<string, number> } };
    const s = createSync({
      getState: () => d.state,
      adopt: (fn) => (d.state = fn(d.state)),
      getKey: key,
      getToken: async () => TOKEN,
      fetchImpl: api.fetch,
      now: () => Date.now(),
      log: (l) => lines.push(l),
      firstPlay: withGate ? waitFirstPlay : undefined,
      firstPlayed: hasFirstPlayed,
    });
    running.push(s);
    return { s, api, lines, state: d };
  }

  it('GET läuft sofort, der PUT wartet, bis der erste Moment spielt', async () => {
    const t = dev();
    void t.s.start();
    await advance(100);
    expect(t.api.calls.some((c) => c.method === 'GET')).toBe(true);
    expect(t.api.puts).toBe(0);
    expect(t.lines).toContain('sync: first upload waits for first playback');
    await advance(5_000);
    expect(t.api.puts).toBe(0);
    markFirstPlay();
    await advance(100);
    expect(t.api.puts).toBe(1);
    expect(t.lines.some((l) => /^sync: first upload released \(playing\) after \d+\.\d s$/.test(l))).toBe(true);
  });

  const mk = (t: ReturnType<typeof dev>, extra: Record<string, unknown> = {}, fetchImpl: typeof fetch = t.api.fetch) => {
    const seen: { running: boolean; pending?: boolean; lastSync: number | null; error: string | null }[] = [];
    const s2 = createSync({
      getState: () => t.state.state,
      adopt: (fn) => (t.state.state = fn(t.state.state)),
      getKey: key,
      getToken: async () => TOKEN,
      fetchImpl,
      now: () => Date.now(),
      log: () => {},
      firstPlay: waitFirstPlay,
      firstPlayed: hasFirstPlayed,
      onStatus: (x) => seen.push({ running: x.running, pending: x.pending, lastSync: x.lastSync, error: x.error }),
      ...extra,
    });
    running.push(s2);
    return { s2, seen };
  };

  it('Runde 57 a: im Hold steht lastSync nicht (kein PUT, nichts auf GitHub), pending ist wahr; nach dem PUT steht die Zeit', async () => {
    const t = dev();
    const { s2, seen } = mk(t);
    void s2.start();
    await advance(100);
    expect(t.api.puts).toBe(0);
    expect(seen.at(-1)!.lastSync).toBeNull();
    expect(seen.at(-1)!.pending).toBe(true);
    expect(seen.at(-1)!.running).toBe(true);
    expect(seen.some((x) => x.lastSync !== null)).toBe(false);
    markFirstPlay();
    await advance(100);
    expect(t.api.puts).toBe(1);
    expect(seen.at(-1)!.lastSync).not.toBeNull();
    expect(seen.at(-1)!.pending).toBe(false);
    expect(seen.at(-1)!.running).toBe(false);
  });

  it('Runde 57 a: ist nichts hochzuladen (GitHub hat den Stand), steht lastSync nach dem Abruf', async () => {
    const t = dev(false);
    void t.s.start();
    await advance(100);
    expect(t.api.puts).toBe(1);
    const { s2, seen } = mk(t, { firstPlay: undefined });
    void s2.start();
    await advance(100);
    expect(t.api.puts).toBe(1);
    expect(seen.at(-1)!.lastSync).not.toBeNull();
    expect(seen.at(-1)!.pending).toBe(false);
  });

  it('Runde 57 c: Sync now im Hold lädt sofort hoch, genau ein PUT, danach Zeit und kein pending; ein zweites Tippen macht keinen zweiten PUT', async () => {
    const t = dev();
    const { s2, seen } = mk(t);
    void s2.start();
    await advance(100);
    expect(seen.at(-1)!.pending).toBe(true);
    const a = s2.syncNow();
    const b = s2.syncNow();
    await a;
    await b;
    await advance(100);
    expect(t.api.puts).toBe(1);
    expect(seen.at(-1)!.pending).toBe(false);
    expect(seen.at(-1)!.lastSync).not.toBeNull();
    // während des PUT: kein pending, running (Karte: "syncing…")
    expect(seen.some((x) => x.running && x.pending === false && x.lastSync === null)).toBe(true);
  });

  it('Runde 57 a/c: zurückgestellter Upload (deferredUpload) setzt lastSync nicht, pending bleibt, Sync now lädt hoch', async () => {
    const t = dev(false);
    const { s2, seen } = mk(t, { firstPlay: undefined, playGate: () => 1_000 });
    void s2.start();
    await advance(100);
    expect(t.api.puts).toBe(0);
    expect(seen.at(-1)!.lastSync).toBeNull();
    expect(seen.at(-1)!.pending).toBe(true);
    expect(seen.at(-1)!.running).toBe(false);
    await s2.syncNow();
    await advance(100);
    expect(t.api.puts).toBe(1);
    expect(seen.at(-1)!.pending).toBe(false);
    expect(seen.at(-1)!.lastSync).not.toBeNull();
  });

  it('Runde 57 e: scheitert der PUT, bleibt der Fehler, lastSync wird nicht gesetzt und pending bleibt wahr', async () => {
    const t = dev(false);
    let failPut = true;
    const f = ((i: RequestInfo | URL, init?: RequestInit) => (failPut && init?.method === 'PUT' ? Promise.resolve(new Response('{}', { status: 500 })) : t.api.fetch(i, init))) as typeof fetch;
    const { s2, seen } = mk(t, { firstPlay: undefined }, f);
    void s2.start();
    await advance(100);
    expect(t.api.puts).toBe(0);
    expect(seen.at(-1)!.error).not.toBeNull();
    expect(seen.at(-1)!.lastSync).toBeNull();
    expect(seen.at(-1)!.pending).toBe(true);
    failPut = false;
    await s2.syncNow();
    await advance(100);
    expect(t.api.puts).toBe(1);
    expect(seen.at(-1)!.error).toBeNull();
    expect(seen.at(-1)!.pending).toBe(false);
    expect(seen.at(-1)!.lastSync).not.toBeNull();
  });

  it('spielt nichts, geht der PUT nach 20 s los', async () => {
    const t = dev();
    void t.s.start();
    await advance(100);
    await advance(FIRST_WRITE_MAX_MS - 1_000);
    expect(t.api.puts).toBe(0);
    await advance(1_500);
    expect(t.api.puts).toBe(1);
    expect(t.lines.some((l) => /first upload released \(timeout\) after 20\.\d s/.test(l))).toBe(true);
  });

  it('es wartet nur der erste Upload: der zweite Lauf schreibt sofort', async () => {
    const t = dev();
    void t.s.start();
    await advance(100);
    markFirstPlay();
    await advance(100);
    expect(t.api.puts).toBe(1);
    t.state.state = { ...t.state.state, momentSeen: { ...t.state.state.momentSeen, m2: 1_700_000_100_000 } };
    await t.s.syncNow();
    await advance(100);
    expect(t.api.puts).toBe(2);
    expect(t.lines.filter((l) => l.startsWith('sync: first upload waits')).length).toBe(1);
  });

  it('Verlassen der App und Sync now beenden das Warten sofort', async () => {
    const a = dev();
    void a.s.start();
    await advance(100);
    expect(a.api.puts).toBe(0);
    a.s.visible(false);
    await advance(100);
    expect(a.api.puts).toBe(1);
    const b = dev();
    void b.s.start();
    await advance(100);
    expect(b.api.puts).toBe(0);
    void b.s.syncNow();
    await advance(100);
    expect(b.api.puts).toBe(1);
  });

  it('war schon ein Moment am Spielen, wartet nichts', async () => {
    markFirstPlay();
    expect(hasFirstPlayed()).toBe(true);
    const t = dev();
    await t.s.start();
    await advance(100);
    expect(t.api.puts).toBe(1);
    expect(t.lines.some((l) => /first upload waits/.test(l))).toBe(false);
  });

  it('ohne firstPlay-Abhängigkeit schreibt der Sync wie bisher sofort', async () => {
    const t = dev(false);
    await t.s.start();
    await advance(100);
    expect(t.api.puts).toBe(1);
  });
});
