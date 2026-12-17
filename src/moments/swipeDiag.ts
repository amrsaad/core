// Runde 90: eine kompakte Diagnosezeile je Wisch (Handy-Ansicht). Reine Funktionen, ohne Moment-ID und ohne Inhalte.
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
}

/** Verlorene Frames je Phase: Ziehen, Schlussbewegung, 500 ms danach. Dazu der längste Abstand und der Takt. */
export function swipePhases(t: SwipeTimes): { drag: number; glide: number; after: number; gap: number; hz: number } {
  const d: { at: number; d: number }[] = [];
  for (let i = 1; i < t.ts.length; i++) d.push({ at: t.ts[i], d: t.ts[i] - t.ts[i - 1] });
  const hz = hzOf(d.map((x) => x.d));
  const sum = (a: number, b: number) => lostFrames(d.filter((x) => x.at > a && x.at <= b).map((x) => x.d), hz);
  return {
    drag: sum(-Infinity, t.release),
    glide: sum(t.release, t.glideEnd),
    after: sum(t.glideEnd, t.glideEnd + 500),
    gap: Math.round(d.reduce((m, x) => Math.max(m, x.d), 0)),
    hz,
  };
}

const f2 = (n: number) => (Math.round(n * 100) / 100).toFixed(2);

/** "swipe: audio v 1.20 s0 1.18 d 300ms lost 0/1/2 gap 50ms 60Hz" (v und s0 in px/ms) */
export function swipeLine(i: SwipeInfo): string {
  const p = swipePhases(i);
  return `swipe: ${i.tab} v ${f2(i.finger)} s0 ${f2(i.start)} d ${Math.round(i.dur)}ms lost ${p.drag}/${p.glide}/${p.after} gap ${p.gap}ms ${p.hz}Hz`;
}

/** Soll dieser Wisch (1-basiert, je Sitzung) ins Protokoll? Die ersten 40 alle, danach jeder dritte. */
export const swipeLogged = (n: number): boolean => n <= SWIPE_LINES_FULL || (n - SWIPE_LINES_FULL) % 3 === 0;
