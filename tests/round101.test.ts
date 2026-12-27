// Runde 101: Bestätigung wird nicht vorgezogen, Aussetzung der Sperren je überstimmtem Abschnitt, Takeaway in der breiten Ansicht. Frei erfundene Testtexte.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNet, createSpare, PING_BODY, SPARE_MS, type NetDeps } from '../src/lib/net';
import { takeawayDeskQuote } from '../src/moments/phone/takeaway';

function world() {
  let now = 0;
  let id = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  const w = { browser: false, visible: true, answer: 'ok' as 'ok' | 'fail', calls: [] as number[] };
  const spare = createSpare(() => now);
  const deps: NetDeps = {
    browserOnline: () => w.browser,
    visible: () => w.visible,
    url: '/core/ping.txt',
    now: () => now,
    log: () => {},
    overruleEnded: () => spare.reset(),
    setTimer: (fn, ms) => {
      timers.set(++id, { at: now + ms, fn });
      return id;
    },
    clearTimer: (h) => void timers.delete(h as number),
    fetch: () => {
      w.calls.push(now / 1000);
      return w.answer === 'ok' ? Promise.resolve(new Response(PING_BODY)) : Promise.reject(new TypeError('Load failed'));
    },
  };
  const net = createNet(deps);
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
  /** Überstimmt, dann ein erster Fehlschlag bei t = 120 s: die Bestätigung ist für 125 s geplant */
  const missed = async () => {
    net.start();
    await run(0);
    w.answer = 'fail';
    await run(120_000);
  };
  /** Zeitgeber der Netzprüfung ohne die 4-s-Grenzen erledigter Abrufe */
  const pending = () => [...timers.values()].map((t) => (t.at - now) / 1000);
  return { w, net, run, spare, missed, pending };
}

describe('Runde 101: recheck während der Bestätigung', () => {
  it('kein Abruf, kein Kippen vor Ablauf der 5 s', async () => {
    const { w, net, run, missed, pending } = world();
    await missed();
    await run(1000);
    net.recheck('x');
    await run(0);
    expect(w.calls).toEqual([0, 120]);
    expect(pending()).toEqual([4]);
    await run(3999);
    expect(net.isOnline()).toBe(true);
    await run(1);
    expect(w.calls).toEqual([0, 120, 125]);
    expect(net.isOnline()).toBe(false);
  });

  it('ging der Zeitgeber verdeckt ohne Ereignis verloren, prüft recheck weiter', async () => {
    const { w, net, run, missed, pending } = world();
    await missed();
    w.visible = false;
    await run(10_000);
    expect(pending()).toEqual([]);
    w.visible = true;
    net.recheck('x');
    await run(0);
    expect(w.calls).toEqual([0, 120, 130]);
  });

  it('verdeckt und wieder sichtbar: genau ein Zeitgeber, keiner verloren', async () => {
    const { w, net, run, missed, pending } = world();
    await missed();
    w.visible = false;
    net.visibilityChanged();
    expect(pending()).toEqual([]);
    w.visible = true;
    net.visibilityChanged();
    await run(0);
    expect(pending()).toEqual([5]);
  });

  it.each(['offline', 'online', 'online ohne Ereignis'])('Browser-Ereignis %s: kein doppelter Zeitgeber', async (kind) => {
    const { w, net, run, missed, pending } = world();
    await missed();
    if (kind === 'offline') net.browserWentOffline();
    else {
      w.browser = true;
      if (kind === 'online') net.browserWentOnline();
    }
    await run(5000);
    expect(pending()).toEqual(kind === 'offline' ? [15] : []);
  });
});

describe('Runde 101: Aussetzung je überstimmtem Abschnitt', () => {
  /** einmal aussetzen und die 30 s verstreichen lassen */
  const useUp = async (x: ReturnType<typeof world>) => {
    x.net.start();
    await x.run(0);
    expect(x.spare('a')).toBe(true);
    await x.run(SPARE_MS);
    expect(x.spare('a')).toBe(false);
  };

  it('im selben Abschnitt bleibt es bei einmal, auch nach recheck, Sichtwechsel und "offline"-Ereignis', async () => {
    const x = world();
    await useUp(x);
    x.net.recheck('x');
    x.w.visible = false;
    x.net.visibilityChanged();
    x.w.visible = true;
    x.net.visibilityChanged();
    x.net.browserWentOffline();
    await x.run(0);
    expect(x.net.isOverruled()).toBe(true);
    expect(x.spare('a')).toBe(false);
  });

  it('nach bestätigtem Offline und erneutem Überstimmen wirkt sie wieder', async () => {
    const x = world();
    await useUp(x);
    x.w.answer = 'fail';
    await x.run(100_000);
    expect(x.net.isOverruled()).toBe(false);
    x.w.answer = 'ok';
    await x.run(60_000);
    expect(x.net.isOverruled()).toBe(true);
    expect(x.spare('a')).toBe(true);
  });

  it.each(['Ereignis', 'Zeitgeber', 'Frage', 'Sichtwechsel'])('Browser wieder online (%s), dann wieder false: wirkt wieder', async (how) => {
    const x = world();
    await useUp(x);
    x.w.browser = true;
    if (how === 'Ereignis') x.net.browserWentOnline();
    if (how === 'Zeitgeber') await x.run(120_000);
    if (how === 'Frage') x.net.isOnline();
    if (how === 'Sichtwechsel') x.net.visibilityChanged();
    x.w.browser = false;
    x.net.browserWentOffline();
    await x.run(0);
    expect(x.net.isOverruled()).toBe(true);
    expect(x.spare('a')).toBe(true);
  });
});

describe('Runde 101: spareBlock im Fenster', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it('ist mit dem Ende des Abschnitts verdrahtet', async () => {
    vi.useFakeTimers();
    vi.resetModules();
    const win = new EventTarget();
    const nav = { onLine: false };
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
    vi.stubGlobal('navigator', nav);
    vi.stubGlobal('fetch', async () => new Response(PING_BODY));
    const m = await import('../src/lib/net');
    m.startNet();
    await vi.advanceTimersByTimeAsync(0);
    expect(m.spareBlock('a')).toBe(true);
    await vi.advanceTimersByTimeAsync(m.SPARE_MS);
    expect(m.spareBlock('a')).toBe(false);
    nav.onLine = true;
    win.dispatchEvent(new Event('online'));
    nav.onLine = false;
    win.dispatchEvent(new Event('offline'));
    await vi.advanceTimersByTimeAsync(0);
    expect(m.spareBlock('a')).toBe(true);
  });
});

describe('Runde 101: Takeaway in der breiten Ansicht', () => {
  const takeawayQuoteRedundant = (...a: Parameters<typeof takeawayDeskQuote>) => takeawayDeskQuote(...a) === '';
  const origin = 'Testquelle | Eintrag 2';
  const apply = 'Schreibe heute einen Testsatz auf.';
  const raw = `${origin}\nHeute anwenden\n${apply}`;
  const base = { kind: 'takeaway' as const, origin, apply, excerpt: raw };
  it('nur Wiederholung von Herkunft und Anwendung: Zitatblock entfällt', () => {
    expect(takeawayQuoteRedundant(base, raw)).toBe(true);
    expect(takeawayQuoteRedundant({ ...base, apply: undefined }, `${origin}\nHeute anwenden`)).toBe(true);
  });
  it('mit Zitat, eigenem Text, ohne Fußfelder oder andere Art: bleibt', () => {
    expect(takeawayQuoteRedundant({ ...base, quote: 'Ein Testzitat.' }, raw)).toBe(false);
    expect(takeawayQuoteRedundant(base, `Ein eigener Testsatz.\n${raw}`)).toBe(false);
    expect(takeawayQuoteRedundant({ ...base, origin: undefined, apply: ' ' }, '')).toBe(false);
    expect(takeawayQuoteRedundant({ ...base, kind: 'story' }, raw)).toBe(false);
  });
});
