// Runde 100: das Netz-Urteil gehärtet (Entprellung, Nachprüfung bei Ladefehlern, Browser wieder online ohne Ereignis, werfender Abonnent)
import { describe, expect, it } from 'vitest';
import { createNet, createSpare, PING_BODY, recheckNet, spareBlock, SPARE_MS, type NetDeps } from '../src/lib/net';
import { Preloader, type CacheLike } from '../src/moments/preloader';
import type { Moment } from '../src/moments/types';

function world(browser = false) {
  let now = 0;
  let id = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  const w = { browser, visible: true, answer: 'fail' as 'ok' | 'fail' | 'hang', calls: [] as number[], lines: [] as string[], seen: [] as boolean[], open: 0, maxOpen: 0 };
  const deps: NetDeps = {
    browserOnline: () => w.browser,
    visible: () => w.visible,
    url: '/core/ping.txt',
    now: () => now,
    log: (l) => w.lines.push(l),
    setTimer: (fn, ms) => {
      timers.set(++id, { at: now + ms, fn });
      return id;
    },
    clearTimer: (h) => void timers.delete(h as number),
    fetch: (_url, init) => {
      w.calls.push(now / 1000);
      w.maxOpen = Math.max(w.maxOpen, ++w.open);
      const a = w.answer;
      return new Promise<Response>((resolve, reject) => {
        const end = (f: () => void) => {
          w.open--;
          f();
        };
        if (a === 'hang') init.signal?.addEventListener('abort', () => end(() => reject(new Error('aborted'))));
        else queueMicrotask(() => end(() => (a === 'fail' ? reject(new TypeError('Load failed')) : resolve(new Response(PING_BODY)))));
      });
    },
  };
  const net = createNet(deps);
  const off = net.subscribe((v) => w.seen.push(v));
  const flush = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };
  const run = async (ms: number) => {
    const end = now + ms;
    await flush();
    for (;;) {
      const next = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
      if (!next) break;
      timers.delete(next[0]);
      now = next[1].at;
      next[1].fn();
      await flush();
    }
    now = end;
  };
  /** Start im überstimmten Zustand */
  const overrule = async () => {
    w.answer = 'ok';
    net.start();
    await run(0);
  };
  return { w, net, run, off, overrule, timers };
}
const count = (lines: string[], l: string) => lines.filter((x) => x === l).length;

describe('Runde 100: Entprellung', () => {
  it('ein einzelner Fehlschlag kippt nicht, die zweite Probe nach 5 s hebt ihn auf', async () => {
    const { w, net, run, overrule } = world();
    await overrule();
    w.answer = 'fail';
    await run(120_000);
    expect(net.isOnline()).toBe(true);
    expect(w.seen).toEqual([true]);
    w.answer = 'ok';
    await run(5000);
    expect(w.calls).toEqual([0, 120, 125]);
    expect(w.seen).toEqual([true]);
    // neuer Ausfall: wieder erst beim zweiten, eine Zeile je Ausfall
    w.answer = 'fail';
    await run(120_000);
    expect(net.isOnline()).toBe(true);
    expect(count(w.lines, 'net: probe missed, retrying')).toBe(2);
    expect(count(w.lines, 'net: probe failed')).toBe(0);
  });

  it('zwei Fehlschläge in Folge kippen, danach die Staffelung', async () => {
    const { w, net, run, overrule } = world();
    await overrule();
    w.answer = 'fail';
    await run(125_000);
    expect(net.isOnline()).toBe(false);
    expect(w.seen).toEqual([true, false]);
    await run(20_000);
    expect(w.calls).toEqual([0, 120, 125, 130, 145]);
    expect(count(w.lines, 'net: probe missed, retrying')).toBe(1);
    expect(count(w.lines, 'net: probe failed')).toBe(1);
  });

  it('Erstfall ohne erfolgreiche Probe: sofort offline, keine Zeile "missed"', async () => {
    const { w, net, run } = world();
    net.start();
    await run(0);
    expect(net.isOnline()).toBe(false);
    expect(w.lines).toEqual(['net: browser offline', 'net: probe failed']);
  });
});

describe('Runde 100: Nachprüfung', () => {
  it('Browser online: kein Abruf, kein Zeitgeber, keine Zeile', async () => {
    const { w, net, run, timers } = world(true);
    net.start();
    net.recheck('x');
    await run(60_000);
    expect(net.isOverruled()).toBe(false);
    expect(w.calls).toEqual([]);
    expect(w.lines).toEqual([]);
    expect(timers.size).toBe(0);
  });

  it('offline (nicht überstimmt) und verdeckt: nichts', async () => {
    const a = world();
    a.net.start();
    await a.run(1000);
    a.net.recheck('x');
    await a.run(0);
    expect(a.w.calls).toEqual([0]);
    const b = world();
    await b.overrule();
    b.w.visible = false;
    b.net.recheck('x');
    await b.run(0);
    expect(b.w.calls).toEqual([0]);
  });

  it('überstimmt: sofort, höchstens alle 10 s', async () => {
    const { w, net, run, overrule } = world();
    await overrule();
    await run(1000);
    net.recheck('x');
    await run(0);
    await run(9999);
    net.recheck('x');
    await run(0);
    expect(w.calls).toEqual([0, 1]);
    await run(1);
    net.recheck('x');
    await run(0);
    expect(w.calls).toEqual([0, 1, 11]);
    expect(count(w.lines, 'net: recheck after x')).toBe(1);
  });

  it('nie zwei Proben gleichzeitig, und echtes Offline steht nach der zweiten fest', async () => {
    const { w, net, run, overrule } = world();
    await overrule();
    w.answer = 'hang';
    net.recheck('a');
    await run(1000);
    net.recheck('b');
    expect(w.calls).toHaveLength(2);
    expect(w.maxOpen).toBe(1);
    w.answer = 'fail';
    await run(3000 + 5000);
    expect(net.isOnline()).toBe(false);
    expect(w.calls).toEqual([0, 0, 9]);
  });
});

describe('Runde 100: Browser wieder online ohne Ereignis, Abonnenten', () => {
  it('beim nächsten Zeitgeber: Urteil online, Meldung, Zeile, kein Zeitgeber mehr', async () => {
    const { w, net, run, timers } = world();
    net.start();
    await run(0);
    w.browser = true;
    await run(5000);
    expect(w.seen).toEqual([true]);
    expect(w.lines.at(-1)).toBe('net: browser online');
    expect(w.calls).toHaveLength(1);
    expect(timers.size).toBe(0);
    expect(net.isOnline()).toBe(true);
  });

  it('auch wenn vorher jemand isOnline() gefragt hat', async () => {
    const { w, net, run } = world();
    net.start();
    await run(0);
    w.browser = true;
    expect(net.isOnline()).toBe(true);
    await run(5000);
    expect(w.seen).toEqual([true]);
  });

  it('wird der Browser während einer Probe true, geht es nicht verloren', async () => {
    const { w, net, run, timers } = world();
    w.answer = 'hang';
    net.start();
    await run(1000);
    w.browser = true;
    await run(3000);
    expect(w.seen).toEqual([true]);
    expect(timers.size).toBe(0);
  });

  it('ein werfender Abonnent blockiert die folgenden nicht, Abmelden wirkt', async () => {
    const { w, net, run, off } = world();
    off();
    const got: string[] = [];
    net.subscribe(() => {
      throw new Error('boom');
    });
    const stop = net.subscribe((v) => got.push(`b ${v}`));
    net.subscribe((v) => got.push(`c ${v}`));
    w.answer = 'ok';
    net.start();
    await run(0);
    expect(got).toEqual(['b true', 'c true']);
    expect(w.lines).toContain('net: listener failed Error');
    stop();
    w.browser = true;
    net.browserWentOnline();
    expect(got).toEqual(['b true', 'c true', 'c true']);
    expect(w.seen).toEqual([]);
  });
});

describe('Runde 100: Sperre aussetzen', () => {
  it('je Schlüssel innerhalb SPARE_MS, danach nicht mehr', () => {
    let t = 0;
    const spare = createSpare(() => t);
    expect(spare('a')).toBe(true);
    t = SPARE_MS - 1;
    expect(spare('a')).toBe(true);
    expect(spare('b')).toBe(true);
    t = SPARE_MS;
    expect(spare('a')).toBe(false);
  });

  it('ohne Fenster: nie ausgesetzt, recheckNet tut nichts', () => {
    expect(spareBlock('a')).toBe(false);
    expect(() => recheckNet('x')).not.toThrow();
  });

  it.each([true, false])('preloader: Netzfehler melden die Nachprüfung, die Host-Sperre bleibt aus solange spare=%s', async (doubt) => {
    const cache: CacheLike = { put: async () => {}, match: async () => undefined, delete: async () => true, keys: async () => [] };
    const reasons: string[] = [];
    const lines: string[] = [];
    const p = new Preloader({
      openCache: async () => cache,
      fetchFn: (async () => {
        throw new TypeError('Failed to fetch');
      }) as unknown as typeof fetch,
      now: () => 1000,
      perfNow: () => 0,
      online: () => true,
      storage: null,
      createObjectURL: () => 'blob:x',
      revokeObjectURL: () => {},
      keyBase: 'https://app.test/core/',
      recheck: (r) => reasons.push(r),
      spare: () => doubt,
    });
    p.setDiag((l) => lines.push(l));
    const q = Array.from({ length: 5 }, (_, i): Moment => ({ id: 'm' + i, videoId: 'pod-' + i, start: 100, end: 147, channel: 'c', videoTitle: '', area: 'brain', topic: 't', hook: '', kind: 'story', createdAt: '', form: 'video', hls: `https://cdn.test/ep${i}.mp3` }));
    await p.whenReady();
    p.setQueue(q, 0);
    for (let i = 0; i < 100; i++) await new Promise((r) => setTimeout(r, 1));
    expect(reasons).toContain('preload error');
    expect(lines.includes('stock: host cdn.test blocked until tomorrow')).toBe(!doubt);
    expect(p.whyNot(q[4]) === 'host').toBe(!doubt);
  });
});
