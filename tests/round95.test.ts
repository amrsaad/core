// Runde 95: Keyframes der Schlussbewegung, Zeilenformat mit rAF-Abstand, Takt-Messung nach Start und Rückkehr
import { describe, expect, it } from 'vitest';
import { probeRaf, RAF_PROBE_FRAMES } from '../src/lib/diag';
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
  it('ohne Bild in einer Phase steht ein Strich', () => {
    const line = swipeLine({ ...at(1000 / 60), ts: [1000, 1016, 1033], compositor: false });
    expect(line.endsWith(' raf -/-ms')).toBe(true);
  });
});

describe('Runde 95: Takt-Messung', () => {
  const run = (step: number) => {
    const q: ((t: number) => void)[] = [];
    const out: number[] = [];
    const stop = probeRaf((cb) => q.push(cb), () => (q.length = 0), (ms) => out.push(ms));
    let t = 500;
    const tick = (n: number) => {
      for (let i = 0; i < n && q.length; i++) q.shift()!((t += step));
    };
    return { q, out, stop, tick };
  };
  it('meldet genau einmal den Mittelwert über 20 Abstände', () => {
    for (const [step, want] of [[16.67, 17], [33.34, 33]] as const) {
      const r = run(step);
      r.tick(RAF_PROBE_FRAMES);
      expect(r.out).toEqual([]);
      r.tick(5);
      expect(r.out).toEqual([want]);
      expect(r.q.length).toBe(0);
    }
  });
  it('Abbruch (App verdeckt): keine Zeile, auch wenn ein Rückruf noch kommt', () => {
    const r = run(16.67);
    r.tick(5);
    const pending = r.q[0];
    r.stop();
    pending(9999);
    expect(r.out).toEqual([]);
    expect(r.q.length).toBe(0);
  });
});
