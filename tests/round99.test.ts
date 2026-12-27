// Runde 99: zentrales Netz-Urteil (src/lib/net.ts). Der Browser meldet "offline", die App prüft mit einem eigenen kleinen Abruf nach.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createNet, PING_BODY, PING_FILE, type NetDeps } from '../src/lib/net';

type Answer = 'ok' | 'fail' | 'portal' | 'http500' | 'hang';

function world(browser = false) {
  let now = 0;
  let id = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  const w = {
    browser,
    visible: true,
    answer: 'fail' as Answer,
    calls: [] as { at: number; url: string; init: RequestInit }[],
    lines: [] as string[],
    seen: [] as boolean[],
    open: 0,
    maxOpen: 0,
  };
  const deps: NetDeps = {
    browserOnline: () => w.browser,
    visible: () => w.visible,
    url: '/core/ping.txt',
    log: (l) => w.lines.push(l),
    setTimer: (fn, ms) => {
      timers.set(++id, { at: now + ms, fn });
      return id;
    },
    clearTimer: (h) => void timers.delete(h as number),
    fetch: (url, init) => {
      w.calls.push({ at: now, url, init });
      w.maxOpen = Math.max(w.maxOpen, ++w.open);
      const a = w.answer;
      return new Promise<Response>((resolve, reject) => {
        const end = (f: () => void) => {
          w.open--;
          f();
        };
        if (a === 'hang') init.signal?.addEventListener('abort', () => end(() => reject(new Error('aborted'))));
        else
          queueMicrotask(() =>
            end(() => {
              if (a === 'fail') reject(new TypeError('Load failed'));
              else resolve(new Response(a === 'portal' ? '<html>Hotel login</html>' : `${PING_BODY}\n`, { status: a === 'http500' ? 500 : 200 }));
            }),
          );
      });
    },
  };
  const net = createNet(deps);
  net.subscribe((v) => w.seen.push(v));
  const flush = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };
  /** Uhr vorstellen, fällige Zeitgeber der Reihe nach */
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
  const at = () => w.calls.map((x) => x.at / 1000);
  return { w, net, run, at };
}

describe('Runde 99: Netz-Urteil', () => {
  it('Normalfall: Browser online, kein Abruf, kein Zeitgeber', async () => {
    const { w, net, run } = world(true);
    net.start();
    expect(net.isOnline()).toBe(true);
    net.visibilityChanged();
    await run(600_000);
    expect(w.calls).toHaveLength(0);
    expect(w.seen).toEqual([]);
    expect(w.lines).toEqual([]);
  });

  it('false und erfolgreicher Abruf: online, Abo meldet den Wechsel genau einmal, Abruf am Cache vorbei', async () => {
    const { w, net, run } = world();
    w.answer = 'ok';
    net.start();
    expect(net.isOnline()).toBe(false);
    await run(0);
    expect(net.isOnline()).toBe(true);
    expect(w.seen).toEqual([true]);
    expect(w.calls).toHaveLength(1);
    expect(w.calls[0].url).toMatch(/^\/core\/ping\.txt\?r=\w+$/);
    expect(w.calls[0].init).toMatchObject({ method: 'GET', cache: 'no-store', redirect: 'error' });
    expect(w.lines).toEqual(['net: browser offline', 'net: probe ok, treating as online']);
  });

  it.each(['fail', 'portal', 'http500'] as const)('false und %s: bleibt offline', async (answer) => {
    const { w, net, run } = world();
    w.answer = answer;
    net.start();
    await run(0);
    expect(net.isOnline()).toBe(false);
    expect(w.seen).toEqual([]);
    expect(w.lines).toEqual(['net: browser offline', 'net: probe failed']);
  });

  it('keine Antwort: Abbruch nach 4 s, bleibt offline, die Wartezeit zählt ab dann', async () => {
    const { w, net, run, at } = world();
    w.answer = 'hang';
    net.start();
    await run(3999);
    expect(w.calls[0].init.signal?.aborted).toBe(false);
    await run(1);
    expect(w.calls[0].init.signal?.aborted).toBe(true);
    await run(5000);
    expect(at()).toEqual([0, 9]);
    expect(net.isOnline()).toBe(false);
  });

  it('Staffelung: sofort, dann 5 s, 15 s, 30 s, danach alle 60 s, eine Zeile', async () => {
    const { w, net, run, at } = world();
    net.start();
    await run(230_000);
    expect(at()).toEqual([0, 5, 20, 50, 110, 170, 230]);
    expect(w.lines.filter((l) => l === 'net: probe failed')).toHaveLength(1);
  });

  it('verdeckt kein Abruf, beim Sichtbarwerden sofort und wieder von vorn', async () => {
    const { w, net, run, at } = world();
    w.visible = false;
    net.start();
    expect(net.isOnline()).toBe(false);
    await run(300_000);
    expect(w.calls).toHaveLength(0);
    w.visible = true;
    net.visibilityChanged();
    await run(6000);
    expect(at()).toEqual([300, 305]);
    w.visible = false;
    net.visibilityChanged();
    await run(300_000);
    expect(w.calls).toHaveLength(2);
  });

  it('überstimmt: alle 2 Minuten erneut, Rückfall auf offline, dann wieder die Staffelung', async () => {
    const { w, net, run, at } = world();
    w.answer = 'ok';
    net.start();
    await run(240_000);
    expect(at()).toEqual([0, 120, 240]);
    expect(w.seen).toEqual([true]);
    w.answer = 'fail';
    await run(120_000);
    // Runde 100: erst der zweite Fehlschlag in Folge kippt
    expect(net.isOnline()).toBe(true);
    await run(5000);
    expect(net.isOnline()).toBe(false);
    expect(w.seen).toEqual([true, false]);
    await run(5000);
    expect(at()).toEqual([0, 120, 240, 360, 365, 370]);
    w.answer = 'ok';
    await run(15_000);
    expect(w.seen).toEqual([true, false, true]);
    expect(w.lines.filter((l) => l === 'net: probe ok, treating as online')).toHaveLength(2);
  });

  it('nie zwei Abrufe gleichzeitig: Ereignisse während einer Probe brechen sie ab und starten eine neue', async () => {
    const { w, net, run } = world();
    w.answer = 'hang';
    net.start();
    await run(1000);
    net.browserWentOffline();
    net.visibilityChanged();
    net.isOnline();
    await run(100);
    expect(w.calls).toHaveLength(2);
    expect(w.maxOpen).toBe(1);
  });

  it('Browser-Ereignisse: online meldet wie bisher, offline hebt das Überstimmen sofort auf', async () => {
    const { w, net, run } = world();
    w.answer = 'ok';
    net.start();
    await run(0);
    // der Browser meldet selbst wieder true: Zeile, Meldung wie bisher, keine Proben mehr
    w.browser = true;
    net.browserWentOnline();
    expect(w.seen).toEqual([true, true]);
    await run(600_000);
    expect(w.calls).toHaveLength(1);
    w.browser = false;
    w.answer = 'fail';
    net.browserWentOffline();
    expect(net.isOnline()).toBe(false);
    expect(w.seen).toEqual([true, true, false]);
    await run(0);
    expect(w.calls).toHaveLength(2);
    expect(w.lines.slice(-3)).toEqual(['net: browser online', 'net: browser offline', 'net: probe failed']);
  });

  it('false ohne Ereignis: die erste Frage nach dem Urteil holt die Probe nach', async () => {
    const { w, net, run } = world(true);
    net.start();
    w.browser = false;
    w.answer = 'ok';
    expect(net.isOnline()).toBe(false);
    await run(0);
    expect(net.isOnline()).toBe(true);
    expect(w.calls).toHaveLength(1);
  });

  it('die Ping-Datei hat den erwarteten Inhalt und liegt in keiner Regel des Service Workers', () => {
    expect(readFileSync(`public/${PING_FILE}`, 'utf8').trim()).toBe(PING_BODY);
    const cfg = readFileSync('vite.config.ts', 'utf8');
    expect(/globPatterns: \[([^\]]*)\]/.exec(cfg)?.[1]).not.toMatch(/txt|\*\.\*|\*\*\/\*'/);
    expect(cfg).not.toContain(PING_FILE);
  });
});
