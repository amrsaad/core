// Runde 95: Keyframes der Schlussbewegung, Zeilenformat mit rAF-Abstand, Takt-Messung (Median, Maximum) nach Start und Rückkehr
import { describe, expect, it } from 'vitest';
import { installRafProbe, RAF_PROBE_FRAMES, RAF_PROBE_START_MS } from '../src/lib/diag';
import { swipeLine, swipePhases, type SwipeInfo } from '../src/moments/swipeDiag';
import { glideFrames, glidePlan } from '../src/moments/swipeMotion';

describe('Runde 95: Keyframes der Fahrt', () => {
  it('Start gleich gezeigter Lage, Ende exakt im Ziel, monoton, Stützstellen aufsteigend von 0 bis 1', () => {
    for (const from of [-12, -250.5, -700, 40, 600]) {
      for (const target of [-852, 0, 852]) {
        for (const v of [0, 0.3, 1.5, 4]) {
          const plan = glidePlan(Math.abs(target - from), v);
          if (!plan.duration) continue;
          const f = glideFrames(from, target, plan);
          expect(f[0]).toEqual({ offset: 0, y: from });
          expect(f[f.length - 1]).toEqual({ offset: 1, y: target });
          const dir = Math.sign(target - from);
          for (let i = 1; i < f.length; i++) {
            expect(f[i].offset).toBeGreaterThan(f[i - 1].offset);
            expect((f[i].y - f[i - 1].y) * dir).toBeGreaterThanOrEqual(-1e-9);
            expect((target - f[i].y) * dir).toBeGreaterThanOrEqual(-1e-9);
          }
          // Stützstellen dicht genug: höchstens 8 ms Abstand
          for (let i = 1; i < f.length; i++) expect((f[i].offset - f[i - 1].offset) * plan.duration).toBeLessThanOrEqual(8 + 1e-9);
        }
      }
    }
  });
});

/** rAF-Zeitstempel mit festem Abstand: Ziehen ab 1000, Loslassen 1200, Ende der Fahrt 1300, Messung bis 1800 */
const at = (step: number): SwipeInfo => ({
  tab: 'audio',
  ts: Array.from({ length: Math.ceil(800 / step) + 1 }, (_, i) => 1000 + i * step),
  release: 1200,
  glideEnd: 1300,
  finger: 1.2,
  start: 1.18,
  dur: 100,
  compositor: true,
});

describe('Runde 95: Zeile je Wisch', () => {
  it('rAF alle 33 ms: Takt 30Hz aus echter Messung, raf 33/33ms, verlorene Frames weiter gegen 60', () => {
    const p = swipePhases(at(100 / 3));
    expect(p.hz).toBe(30);
    expect(p.glide).toBe(3);
    expect(p.after).toBe(15);
    expect(swipeLine(at(100 / 3))).toBe('swipe: audio v 1.20 s0 1.18 d 100ms lost 6/3/15 gap 33ms 30Hz raf 33/33ms c');
  });
  it('rAF alle 17 ms: 60Hz, nichts verloren', () => {
    expect(swipeLine(at(1000 / 60))).toBe('swipe: audio v 1.20 s0 1.18 d 100ms lost 0/0/0 gap 17ms 60Hz raf 17/17ms c');
  });
  it('weniger als 2 Abstände in einer Phase: Strich', () => {
    expect(swipeLine({ ...at(1000 / 60), ts: [1000, 1016, 1033], compositor: false }).endsWith(' raf -/-ms')).toBe(true);
    // genau ein Abstand in der Fahrt, zwei danach
    expect(swipeLine({ ...at(1000 / 60), ts: [1190, 1250, 1320, 1340], compositor: false }).endsWith(' raf -/45ms')).toBe(true);
  });
  it('ein Ausreißer verschiebt den Median nicht', () => {
    const i = at(1000 / 60);
    const ts = i.ts.map((t) => (t > 1400 ? t + 300 : t));
    expect(swipeLine({ ...i, ts })).toContain('raf 17/17ms');
  });
});

describe('Runde 95: Takt-Messung, Verdrahtung', () => {
  /** nachgebaute Umgebung: rAF-Warteschlange mit eigener Uhr, Start-Timer und Sichtbarkeit von Hand */
  const env = () => {
    const q = new Map<number, (t: number) => void>();
    const lines: string[] = [];
    let id = 0;
    let t = 500;
    let visible = true;
    let timer: { fn: () => void; ms: number } | null = null;
    let vis = () => {};
    installRafProbe({
      raf: (cb) => (q.set(++id, cb), id),
      cancel: (i) => void q.delete(i),
      delay: (fn, ms) => ((timer = { fn, ms }), () => (timer = null)),
      visible: () => visible,
      onVisibility: (fn) => (vis = fn),
      log: (l) => lines.push(l),
    });
    return {
      lines,
      pending: () => q.size,
      startDelay: () => timer?.ms,
      elapse: () => {
        const x = timer;
        timer = null;
        x?.fn();
      },
      set: (v: boolean) => {
        visible = v;
        vis();
      },
      /** n Bilder, step als fester Abstand oder je Bildnummer */
      frames: (n: number, step: number | ((i: number) => number) = 16.67) => {
        for (let i = 0; i < n && q.size; i++) {
          const [k, cb] = [...q][0];
          q.delete(k);
          cb((t += typeof step === 'number' ? step : step(i)));
        }
      },
    };
  };
  /** so viele Bilder braucht eine Messung: erstes Bild, verworfener Abstand, 20 Abstände */
  const ALL = RAF_PROBE_FRAMES + 2;

  it('genau eine Zeile "at start", nach der Wartezeit', () => {
    const e = env();
    expect(e.startDelay()).toBe(RAF_PROBE_START_MS);
    expect(e.pending()).toBe(0);
    e.elapse();
    e.frames(ALL - 1);
    expect(e.lines).toEqual([]);
    e.frames(10);
    expect(e.lines).toEqual(['raf: 17ms at start max 17ms']);
    expect(e.pending()).toBe(0);
  });
  it('eine Zeile je Sichtbarwerden, 33 ms werden gemeldet', () => {
    const e = env();
    e.elapse();
    e.frames(100);
    for (let i = 0; i < 2; i++) {
      e.set(false);
      e.set(true);
      e.frames(100, 100 / 3);
    }
    expect(e.lines.slice(1)).toEqual(['raf: 33ms after resume max 33ms', 'raf: 33ms after resume max 33ms']);
  });
  it('zweimal sichtbar kurz hintereinander: eine Zeile', () => {
    const e = env();
    e.set(true);
    e.frames(5);
    e.set(true);
    e.frames(100);
    expect(e.lines).toEqual(['raf: 17ms after resume max 17ms']);
    expect(e.startDelay()).toBeUndefined();
  });
  it('verdeckt vor Ablauf: keine Zeile', () => {
    const e = env();
    e.set(true);
    e.frames(5);
    e.set(false);
    e.frames(100);
    expect(e.lines).toEqual([]);
    expect(e.pending()).toBe(0);
  });
  it('verdeckt vor dem Start-Timer: keine Zeile "at start"', () => {
    const e = env();
    e.set(false);
    e.elapse();
    e.frames(100);
    expect(e.lines).toEqual([]);
  });
  it('der erste Abstand zählt nicht, ein Ausreißer ändert den Median nicht und steht als max da', () => {
    const e = env();
    e.set(true);
    // Bildnummer 1 schließt den ersten Abstand (verworfen), Bildnummer 8 ist der Hänger
    e.frames(100, (i) => (i === 1 ? 900 : i === 8 ? 320 : 16.67));
    expect(e.lines).toEqual(['raf: 17ms after resume max 320ms']);
  });
});
