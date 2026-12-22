// Offline Stufe 1: Update-Prüfung höchstens stündlich, Neuladen nur beim Start oder im Hintergrund
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appBusy, createReloadGate, createUpdateCheck, RELOAD_AWAY_MS, RELOAD_HIDDEN_MS, setPlayingProbe, UPDATE_EVERY_MS } from '../src/lib/appUpdate';

describe('Update-Prüfung', () => {
  const setup = () => {
    const s = { t: 1000, online: true, n: 0, fail: false, lines: [] as string[] };
    const check = createUpdateCheck({
      online: () => s.online,
      now: () => s.t,
      update: async () => {
        s.n++;
        if (s.fail) throw new Error('x');
      },
      log: (l) => s.lines.push(l),
    });
    return { s, check };
  };
  it('höchstens einmal pro Stunde', async () => {
    const { s, check } = setup();
    await check();
    s.t += UPDATE_EVERY_MS - 1;
    await check();
    expect(s.n).toBe(1);
    s.t += 1;
    await check();
    expect(s.n).toBe(2);
    expect(s.lines).toEqual(['sw: update check', 'sw: update check']);
  });
  it('offline keine Prüfung, die Stunde wird nicht verbraucht', async () => {
    const { s, check } = setup();
    s.online = false;
    await check();
    expect(s.n).toBe(0);
    s.online = true;
    await check();
    expect(s.n).toBe(1);
  });
  it('ein gescheiterter Versuch zählt nicht', async () => {
    const { s, check } = setup();
    s.fail = true;
    await check();
    await check();
    expect(s.n).toBe(2);
  });
});

describe('Neuladen nach Update', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const setup = (o: Partial<{ busy: boolean; fresh: boolean; hidden: boolean }> = {}) => {
    const s = { busy: false, fresh: false, hidden: false, t: 0, reloads: 0, lines: [] as string[], ...o };
    const gate = createReloadGate({ busy: () => s.busy, fresh: () => s.fresh, isHidden: () => s.hidden, now: () => s.t, reload: () => void s.reloads++, log: (l) => s.lines.push(l) });
    const hide = () => {
      s.hidden = true;
      gate.hidden();
    };
    const show = (after: number) => {
      s.t += after;
      s.hidden = false;
      gate.visible();
    };
    return { s, gate, hide, show };
  };
  it('1. Startfenster ohne Eingabe und ohne Ton: sofort', () => {
    const { s, gate } = setup({ fresh: true });
    gate.request();
    expect(s.reloads).toBe(1);
    expect(s.lines).toEqual(['sw: reload start']);
  });
  it('1. Startfenster, aber es spielt: nicht', () => {
    const { s, gate } = setup({ fresh: true, busy: true });
    gate.request();
    expect(s.reloads).toBe(0);
    expect(s.lines).toEqual(['sw: reload waits, playing']);
  });
  it('2. sichtbar nach dem Start: nie, auch nicht nach langer Zeit', () => {
    const { s, gate } = setup();
    gate.request();
    vi.advanceTimersByTime(3_600_000);
    expect(s.reloads).toBe(0);
    expect(s.lines).toEqual(['sw: reload waits, visible']);
  });
  it('2. Wechsel in den Hintergrund: sofort im Ereignis, genau einmal (visibilitychange und pagehide)', () => {
    const { s, gate, hide } = setup();
    gate.request();
    hide();
    expect(s.reloads).toBe(1);
    hide();
    vi.advanceTimersByTime(RELOAD_HIDDEN_MS);
    expect(s.reloads).toBe(1);
    expect(s.lines.at(-1)).toBe('sw: reload hidden');
  });
  it('2. der Player pausiert erst nach dem Ereignis: zweiter Versuch nach kurzer Zeit', () => {
    const { s, gate, hide } = setup({ busy: true });
    gate.request();
    hide();
    s.busy = false;
    vi.advanceTimersByTime(RELOAD_HIDDEN_MS);
    expect(s.reloads).toBe(1);
  });
  it('2. JS eingefroren: beim Zurückkommen nach mindestens 30 s neu laden, kürzer nicht', () => {
    for (const [away, n] of [[RELOAD_AWAY_MS - 1, 0], [RELOAD_AWAY_MS, 1]] as const) {
      const { s, gate, hide, show } = setup({ busy: true });
      gate.request();
      hide();
      s.busy = false;
      show(away);
      vi.advanceTimersByTime(RELOAD_HIDDEN_MS);
      expect(s.reloads).toBe(n);
    }
  });
  it('3. Ton im Hintergrund: nicht, erst beim nächsten Wechsel ohne Ton', () => {
    const { s, gate, hide, show } = setup({ busy: true });
    gate.request();
    hide();
    vi.advanceTimersByTime(60_000);
    show(60_000);
    expect(s.reloads).toBe(0);
    s.busy = false;
    hide();
    expect(s.reloads).toBe(1);
  });
  it('4. kein Takt mehr für die sichtbare App: nach dem Ende des Tons passiert sichtbar nichts', () => {
    const { s, gate } = setup({ busy: true });
    gate.request();
    s.busy = false;
    vi.advanceTimersByTime(60_000);
    expect(s.reloads).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('Update im Hintergrund gefunden, ohne Ton: sofort', () => {
    const { s, gate } = setup({ hidden: true });
    gate.request();
    expect(s.reloads).toBe(1);
  });
  it('ohne wartendes Update tun hidden und visible nichts', () => {
    const { s, hide, show } = setup();
    hide();
    show(RELOAD_AWAY_MS);
    expect(s.reloads).toBe(0);
  });
});

describe('appBusy', () => {
  const doc = (els: { paused: boolean; ended: boolean }[], tag?: string) => ({ querySelectorAll: () => els, activeElement: tag ? { tagName: tag } : null }) as unknown as Document;
  it('spielendes Element, Eingabefeld oder laufender Feed-Player', () => {
    expect(appBusy(doc([]))).toBe(false);
    expect(appBusy(doc([{ paused: true, ended: false }]))).toBe(false);
    expect(appBusy(doc([{ paused: false, ended: false }]))).toBe(true);
    expect(appBusy(doc([], 'TEXTAREA'))).toBe(true);
    const off = setPlayingProbe(() => true);
    expect(appBusy(doc([]))).toBe(true);
    off();
    expect(appBusy(doc([]))).toBe(false);
  });
});
