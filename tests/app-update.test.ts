// Offline Stufe 1: Update-Prüfung höchstens stündlich, Neuladen erst wenn nichts spielt
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appBusy, createReloadGate, createUpdateCheck, RELOAD_HIDDEN_MS, RELOAD_TICK_MS, setPlayingProbe, UPDATE_EVERY_MS } from '../src/lib/appUpdate';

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
  const setup = (busy: boolean) => {
    const s = { busy, reloads: 0 };
    const gate = createReloadGate({ busy: () => s.busy, reload: () => void s.reloads++, log: () => {} });
    return { s, gate };
  };
  it('nichts spielt: sofort', () => {
    const { s, gate } = setup(false);
    gate.request();
    expect(s.reloads).toBe(1);
  });
  it('es spielt: wartet, eine kurze Lücke reicht nicht, danach genau einmal', () => {
    const { s, gate } = setup(true);
    gate.request();
    vi.advanceTimersByTime(10 * RELOAD_TICK_MS);
    expect(s.reloads).toBe(0);
    s.busy = false;
    vi.advanceTimersByTime(RELOAD_TICK_MS);
    s.busy = true;
    vi.advanceTimersByTime(RELOAD_TICK_MS);
    expect(s.reloads).toBe(0);
    s.busy = false;
    vi.advanceTimersByTime(5 * RELOAD_TICK_MS);
    expect(s.reloads).toBe(1);
  });
  it('Hintergrund ohne Ton: bald neu laden, mit Ton nicht', () => {
    const { s, gate } = setup(true);
    gate.request();
    gate.hidden();
    vi.advanceTimersByTime(RELOAD_HIDDEN_MS);
    expect(s.reloads).toBe(0);
    gate.hidden();
    s.busy = false;
    vi.advanceTimersByTime(RELOAD_HIDDEN_MS);
    expect(s.reloads).toBe(1);
  });
  it('ohne wartendes Update tut hidden nichts', () => {
    const { s, gate } = setup(false);
    gate.hidden();
    vi.advanceTimersByTime(RELOAD_HIDDEN_MS);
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
