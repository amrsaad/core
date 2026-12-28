// Runde 12: der erste Upload nach dem Öffnen wartet auf das erste PLAYING (höchstens 20 s). Downloads bleiben, wie sie sind.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSync, DIRTY_CHECK_QUIET_MS, FIRST_WRITE_MAX_MS } from '../src/lib/sync/controller';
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
    const s = createSync({ uploadGapMs: 0,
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
    const s2 = createSync({ uploadGapMs: 0,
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
    expect(seen.at(-1)!.running).toBe(false); // Runde 58: im Warten läuft nichts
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

  const change = (t: ReturnType<typeof dev>, n = 1) => {
    t.state.state = { ...t.state.state, momentSeen: { ...t.state.state.momentSeen, [`n${n}`]: 1_700_000_300_000 + n } };
  };

  it('Runde 58 a: eine relevante lokale Änderung macht pending nach der Ruhezeit wahr (Runde 105), Nutzungszeit und Diagnose nicht', async () => {
    const t = dev(false);
    const { s2, seen } = mk(t, { firstPlay: undefined });
    void s2.start();
    await advance(100);
    expect(t.api.puts).toBe(1);
    expect(seen.at(-1)!.pending).toBe(false);
    expect(seen.at(-1)!.lastSync).not.toBeNull();
    // Nutzungszeit (weich): keine Anzeigeänderung
    t.state.state = { ...t.state.state, feedTime: { ...t.state.state.feedTime, '2026-11-13': 120 } };
    s2.poke(true);
    await advance(DIRTY_CHECK_QUIET_MS);
    expect(seen.at(-1)!.pending).toBe(false);
    // Relevante Änderung: sofort pending, noch kein neuer PUT
    change(t);
    s2.poke(false);
    await advance(DIRTY_CHECK_QUIET_MS);
    expect(seen.at(-1)!.pending).toBe(true);
    expect(t.api.puts).toBe(1);
    // Änderung zurücknehmen: wieder gleich dem bestätigten Stand
    const back = { ...t.state.state.momentSeen };
    delete back.n1;
    t.state.state = { ...t.state.state, momentSeen: back };
    s2.poke(false);
    await advance(DIRTY_CHECK_QUIET_MS);
    expect(seen.at(-1)!.pending).toBe(false);
  });

  it('Runde 58 a/c: nach Sync now ist die Änderung hochgeladen, genau ein weiterer PUT, pending weg', async () => {
    const t = dev(false);
    const { s2, seen } = mk(t, { firstPlay: undefined });
    void s2.start();
    await advance(100);
    change(t);
    s2.poke(false);
    await advance(DIRTY_CHECK_QUIET_MS);
    expect(seen.at(-1)!.pending).toBe(true);
    await s2.syncNow();
    await advance(100);
    expect(t.api.puts).toBe(2);
    expect(seen.at(-1)!.pending).toBe(false);
  });

  it('Runde 58 b: Änderung während des PUT: nach dem PUT bleibt pending, der nächste Upload ist eingeplant und löscht es', async () => {
    const t = dev(false);
    let putStarted = false;
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const f = (async (i: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        putStarted = true;
        await gate;
      }
      return t.api.fetch(i, init);
    }) as typeof fetch;
    const { s2, seen } = mk(t, { firstPlay: undefined }, f);
    void s2.start();
    // Runde 58c: Ver- und Entschlüsseln laufen in echter Zeit. Auf dem CI-Runner reichten 40 Runden einmal nicht (putStarted false). Deshalb Grenze in echter Zeit (5 s) statt fester Rundenzahl.
    const putBy = performance.now() + 5000;
    for (let i = 0; (i < 40 || performance.now() < putBy) && !putStarted; i++) {
      await vi.advanceTimersByTimeAsync(50);
      for (let j = 0; j < 10; j++) await tick();
    }
    expect(putStarted).toBe(true);
    // während des PUT: "syncing…" (pending falsch), dann Änderung
    expect(seen.at(-1)!.running).toBe(true);
    expect(seen.at(-1)!.pending).toBe(false);
    change(t, 2);
    s2.poke(false);
    await advance(DIRTY_CHECK_QUIET_MS);
    expect(seen.at(-1)!.pending).toBe(true);
    release();
    await advance(100);
    expect(t.api.puts).toBe(1);
    expect(seen.at(-1)!.pending).toBe(true);
    expect(seen.at(-1)!.lastSync).not.toBeNull();
    // der geplante Upload (10 s nach der Änderung) bringt den Rest
    await advance(11_000);
    expect(t.api.puts).toBe(2);
    expect(seen.at(-1)!.pending).toBe(false);
  });

  it('Runde 58 d: offline ohne Ungesichertes bleibt die Zeit, mit Ungesichertem steht pending, die Fehlerzeile bleibt', async () => {
    const t = dev(false);
    const { s2, seen } = mk(t, { firstPlay: undefined });
    void s2.start();
    await advance(100);
    const when = seen.at(-1)!.lastSync;
    t.api.offline = true;
    await s2.syncNow();
    await advance(100);
    expect(seen.at(-1)!.error).not.toBeNull();
    expect(seen.at(-1)!.pending).toBe(false);
    expect(seen.at(-1)!.lastSync).toBe(when);
    change(t);
    s2.poke(false);
    await advance(DIRTY_CHECK_QUIET_MS);
    expect(seen.at(-1)!.pending).toBe(true);
    await s2.syncNow();
    await advance(100);
    expect(seen.at(-1)!.error).not.toBeNull();
    expect(seen.at(-1)!.pending).toBe(true);
    expect(seen.at(-1)!.lastSync).toBe(when);
  });

  it('Runde 58 e: Kennzeichen "unsynced" in der Meta: gesetzt bei Änderung, gelöscht nach bestätigtem Stand, nach Neuladen pending bis zum ersten Abruf', async () => {
    const t = dev(false);
    const metas: { lastSync?: number; unsynced?: boolean }[] = [];
    const { s2, seen } = mk(t, { firstPlay: undefined, saveMeta: async (m: { lastSync?: number; unsynced?: boolean }) => void metas.push(m) });
    void s2.start();
    await advance(100);
    expect(metas.at(-1)!.unsynced).toBe(false);
    change(t);
    s2.poke(false);
    await advance(DIRTY_CHECK_QUIET_MS);
    expect(metas.at(-1)!.unsynced).toBe(true);
    await s2.syncNow();
    await advance(100);
    expect(metas.at(-1)!.unsynced).toBe(false);
    // Neuladen mit Kennzeichen und ohne Netz: keine Zeit als Tatsache
    const t2 = dev(false);
    t2.api.offline = true;
    const m2 = mk(t2, { firstPlay: undefined, loadMeta: async () => ({ lastSync: Date.now() - 5_000, unsynced: true }) });
    void m2.s2.start();
    await advance(100);
    expect(m2.seen.at(-1)!.pending).toBe(true);
    // und ohne Kennzeichen: die gespeicherte Zeit bleibt stehen
    const t3 = dev(false);
    t3.api.offline = true;
    const m3 = mk(t3, { firstPlay: undefined, loadMeta: async () => ({ lastSync: Date.now() - 5_000, unsynced: false }) });
    void m3.s2.start();
    await advance(100);
    expect(m3.seen.at(-1)!.pending).toBe(false);
    expect(m3.seen.at(-1)!.lastSync).not.toBeNull();
    void seen;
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
