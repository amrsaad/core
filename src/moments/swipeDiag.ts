// Runde 90: eine kompakte Diagnosezeile je Wisch (Handy-Ansicht). Reine Funktionen, ohne Moment-ID und ohne Inhalte.
import { median } from '../lib/median';
import { hzOf, lostFrames } from './swipe';

/** Ab dem 41. Wisch einer Sitzung kommt nur noch jede dritte Zeile ins Protokoll */
export const SWIPE_LINES_FULL = 40;

export interface SwipeTimes {
  /** Zeitstempel der Frames (ms, requestAnimationFrame) vom Aufsetzen bis kurz nach der Schlussbewegung */
  ts: number[];
  /** Loslassen = Beginn der Schlussbewegung */
  release: number;
  /** Ende der Schlussbewegung */
  glideEnd: number;
}

export interface SwipeInfo extends SwipeTimes {
  tab: 'video' | 'audio' | 'text';
  /** Tempo des Fingers beim Loslassen und Starttempo der Schlussbewegung, px/ms (Betrag) */
  finger: number;
  start: number;
  /** Dauer der Schlussbewegung in ms */
  dur: number;
  /** Runde 95: die Fahrt lief per element.animate im Compositor. Dann messen lost, gap und raf nur den Hauptfaden, nicht die sichtbare Bewegung. */
  compositor?: boolean;
}

/**
 * Angezeigter Takt aus der Mitte der rAF-Abstände. 120 und 60 wie hzOf, ab 25 ms Abstand der gemessene Wert (30 bei gedrosseltem rAF).
 * Die verlorenen Frames rechnen weiter gegen hzOf (60 oder 120), damit sie mit früheren Protokollen vergleichbar bleiben.
 */
function shownHz(deltas: number[]): number {
  const s = [...deltas].sort((a, b) => a - b);
  const mid = s[Math.floor(s.length / 2)] ?? 0;
  return mid >= 25 ? Math.round(1000 / mid) : hzOf(deltas);
}

/** Verlorene Frames je Phase: Ziehen, Schlussbewegung, 500 ms danach. Dazu der längste Abstand, der Takt und der Median der rAF-Abstände (null bei weniger als 2 Abständen). */
export function swipePhases(t: SwipeTimes): { drag: number; glide: number; after: number; gap: number; hz: number; rafGlide: number | null; rafAfter: number | null } {
  const d: { at: number; d: number }[] = [];
  for (let i = 1; i < t.ts.length; i++) d.push({ at: t.ts[i], d: t.ts[i] - t.ts[i - 1] });
  const hz = hzOf(d.map((x) => x.d));
  const within = (a: number, b: number) => d.filter((x) => x.at > a && x.at <= b).map((x) => x.d);
  const sum = (a: number, b: number) => lostFrames(within(a, b), hz);
  const mid = (l: number[]) => (l.length >= 2 ? Math.round(median(l)) : null);
  return {
    drag: sum(-Infinity, t.release),
    glide: sum(t.release, t.glideEnd),
    after: sum(t.glideEnd, t.glideEnd + 500),
    gap: Math.round(d.reduce((m, x) => Math.max(m, x.d), 0)),
    hz: shownHz(d.map((x) => x.d)),
    rafGlide: mid(within(t.release, t.glideEnd)),
    rafAfter: mid(within(t.glideEnd, t.glideEnd + 500)),
  };
}

const f2 = (n: number) => (Math.round(n * 100) / 100).toFixed(2);

/**
 * "swipe: audio v 1.20 s0 1.18 d 100ms lost 1/3/15 gap 37ms 30Hz raf 33/33ms c" (v und s0 in px/ms).
 * raf: Median der rAF-Abstände während der Fahrt und in den 500 ms danach. c: die Fahrt lief im Compositor. Neue Felder nur hinten anhängen.
 */
export function swipeLine(i: SwipeInfo): string {
  const p = swipePhases(i);
  return `swipe: ${i.tab} v ${f2(i.finger)} s0 ${f2(i.start)} d ${Math.round(i.dur)}ms lost ${p.drag}/${p.glide}/${p.after} gap ${p.gap}ms ${p.hz}Hz raf ${p.rafGlide ?? '-'}/${p.rafAfter ?? '-'}ms${i.compositor ? ' c' : ''}`;
}

/** Soll dieser Wisch (1-basiert, je Sitzung) ins Protokoll? Die ersten 40 alle, danach jeder dritte. */
export const swipeLogged = (n: number): boolean => n <= SWIPE_LINES_FULL || (n - SWIPE_LINES_FULL) % 3 === 0;
