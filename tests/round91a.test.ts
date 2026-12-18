// Runde 91a: Merker und aufgeschobenes Messen der Handy-Karten (fitMemo) plus Quelltext-Prüfungen, dass beim Kartenwechsel kein erzwungenes Layout mehr in den drei Messstellen steht.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFER_MS, FitMemo, cancelDeferredFit, clearAllFitMemos, deferFit, flushDeferredFits, memoKey, sameBox, sigOf } from '../src/moments/phone/fitMemo';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

describe('Runde 91a: Schlüssel und Merker', () => {
  it('sigOf: gleicher Inhalt gleiche Kennung, anderer Inhalt andere, Trennung der Teile zählt', () => {
    expect(sigOf(['abc'])).toBe(sigOf(['abc']));
    expect(sigOf(['abc'])).not.toBe(sigOf(['abd']));
    expect(sigOf(['ab', 'c'])).not.toBe(sigOf(['a', 'bc']));
    expect(sigOf([])).toBe(sigOf([]));
  });
  it('memoKey: Größe, Moment und Einstellungen sind Teil des Schlüssels (Größenänderung und Drehung verfallen von selbst)', () => {
    const base = memoKey(['m1', 'sig', 393, 600, true]);
    expect(memoKey(['m1', 'sig', 393, 600, true])).toBe(base);
    expect(memoKey(['m1', 'sig', 393, 601, true])).not.toBe(base);
    expect(memoKey(['m1', 'sig', 852, 393, true])).not.toBe(base);
    expect(memoKey(['m2', 'sig', 393, 600, true])).not.toBe(base);
    expect(memoKey(['m1', 'sig2', 393, 600, true])).not.toBe(base);
    expect(memoKey(['m1', 'sig', 393, 600, false])).not.toBe(base);
  });
  it('sameBox: nur gleiche Größe ist gleich, null nie', () => {
    expect(sameBox({ w: 1, h: 2 }, { w: 1, h: 2 })).toBe(true);
    expect(sameBox({ w: 1, h: 2 }, { w: 1, h: 3 })).toBe(false);
    expect(sameBox(null, { w: 1, h: 2 })).toBe(false);
    expect(sameBox(null, null)).toBe(false);
  });
  it('FitMemo: Treffer, Obergrenze leert, clearAllFitMemos leert alle Merker (Schriften nachgeladen)', () => {
    const a = new FitMemo<number>(3);
    const b = new FitMemo<string>(3);
    a.set('x', 1);
    b.set('y', 'z');
    expect(a.get('x')).toBe(1);
    expect(a.get('nein')).toBeUndefined();
    a.set('b', 2);
    a.set('c', 3);
    a.set('d', 4);
    expect(a.get('x')).toBeUndefined();
    expect(a.get('d')).toBe(4);
    clearAllFitMemos();
    expect(a.size).toBe(0);
    expect(b.size).toBe(0);
  });
});

describe('Runde 91a: aufgeschobenes Messen der Vorschau', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', globalThis);
  });
  afterEach(() => {
    flushDeferredFits();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  it('läuft nicht in den ersten DEFER_MS (kein Layout im Fenster nach dem Einrasten), danach einmal', () => {
    const f = vi.fn();
    deferFit({}, f);
    vi.advanceTimersByTime(DEFER_MS - 1);
    expect(f).not.toHaveBeenCalled();
    vi.advanceTimersByTime(700);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('flushDeferredFits holt alles sofort nach (Finger setzt auf), danach läuft nichts doppelt', () => {
    const f = vi.fn();
    const g = vi.fn();
    deferFit({}, f);
    deferFit({}, g);
    flushDeferredFits();
    expect(f).toHaveBeenCalledTimes(1);
    expect(g).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2000);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('je Besitzer höchstens eine Messung, abbrechen verhindert sie, ein Fehler stoppt die übrigen nicht', () => {
    const o = {};
    const f1 = vi.fn();
    const f2 = vi.fn();
    deferFit(o, f1);
    deferFit(o, f2);
    const gone = {};
    const f3 = vi.fn();
    deferFit(gone, f3);
    cancelDeferredFit(gone);
    const bad = vi.fn(() => {
      throw new Error('x');
    });
    const ok = vi.fn();
    deferFit({}, bad);
    deferFit({}, ok);
    flushDeferredFits();
    expect(f1).not.toHaveBeenCalled();
    expect(f2).toHaveBeenCalledTimes(1);
    expect(f3).not.toHaveBeenCalled();
    expect(ok).toHaveBeenCalledTimes(1);
  });
});

describe('Runde 91a: Quelltext der Messstellen', () => {
  const content = read('src/moments/phone/PhoneContent.tsx');
  const lyrics = read('src/moments/phone/PhoneLyrics.tsx');
  const text = read('src/moments/phone/PhoneText.tsx');
  const feed = read('src/moments/MomentFeed.tsx');
  it('Video: Titelstufe aus dem Merker, Vorschau misst aufgeschoben, Schriften leeren alle Merker', () => {
    expect(content).toContain('const hookMemo = new FitMemo<HookFit>()');
    expect(content).toContain('deferFit(b, run)');
    expect(content).toContain('clearAllFitMemos()');
    expect(content).toContain('!!p.ghost');
  });
  it('Audio: Klemmung und Lage aus dem Merker, Größe aus dem ResizeObserver, Vorschau misst aufgeschoben', () => {
    expect(lyrics).toContain('const clampMemo = new FitMemo<number>()');
    expect(lyrics).toContain('const shiftMemo = new FitMemo<number>()');
    expect(lyrics).toContain('deferFit(b, build)');
    expect(lyrics).toContain('lyrKnown = { w: nw, h: nh }');
    expect(lyrics).toContain('clearAllFitMemos()');
  });
  it('Text: Strich misst beim Anhängen nicht, sondern im nächsten Bild; Einblendung ohne getAnimations', () => {
    expect(text).toContain('window.requestAnimationFrame(upd)');
    expect(feed).not.toContain('col.getAnimations()');
    expect(feed).toContain('textFade83.current?.cancel()');
  });
  it('Feed: wird die Vorschau sichtbar, holt setMoving ausstehende Messungen sofort nach', () => {
    expect(feed).toContain('if (on) flushDeferredFits();');
  });
});
