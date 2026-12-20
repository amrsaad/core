/**
 * Runde 89: Rechenregeln für den Kartenwechsel in der Handy-Ansicht (Hochformat). Reine Funktionen, kein DOM.
 * Die Karte folgt dem Finger 1:1, beim Loslassen entscheiden Strecke und Tempo. Runde 90: die Schlussbewegung startet mit dem Tempo des Fingers (Kurve mit Anfangssteigung gleich Fingertempo und Endsteigung 0, Web Animations auf transform).
 * Mac-Ansicht und Querformat bleiben bei swipe.ts (Feder).
 */

/** Anteil der Kartenhöhe, ab dem ein Wisch auch ohne Tempo zählt */
export const COMMIT_FRACTION = 0.22;
/** px/ms in Wischrichtung, ab dem ein Wisch auch über kurze Strecke zählt */
export const COMMIT_VELOCITY = 0.45;
/** Kürzester Weg für einen Wisch über Tempo, damit Zittern nie blättert */
export const MIN_FLICK_PX = 10;
/** Gummiband am Listenanfang und -ende: so viel vom Fingerweg wird gezeigt */
export const RUBBER_FACTOR = 0.35;
/** Fenster, aus dem das Tempo beim Loslassen berechnet wird */
export const VELOCITY_WINDOW_MS = 80;
/** Schlussbewegung (Runde 90): Grenzen der Dauer in ms */
export const GLIDE_MIN_MS = 90;
export const GLIDE_MAX_MS = 140;
/** Runde 94: Dauer bei schnellem Wisch (ab GLIDE_FAST_V px/ms) und dieses Tempo. Dazwischen fällt die Dauer linear von GLIDE_MAX_MS auf GLIDE_FAST_MS. */
export const GLIDE_FAST_MS = 100;
export const GLIDE_FAST_V = 1.5;
/** Reststrecke in px, unter der nichts mehr gefahren wird */
export const GLIDE_REST_PX = 0.5;
/** Abstand der Stützpunkte der Animation in ms (Compositor überblendet linear dazwischen) */
export const GLIDE_STEP_MS = 8;
/** Sicherheits-Timeout nach dem Ende der Dauer (das finish-Ereignis kann ausbleiben, zum Beispiel im Hintergrund) */
export const GLIDE_SAFETY_MS = 250;

/** Verschiebung beim Ziehen. raw ist der Weg des Fingers seit dem Aufsetzen (plus Übernahme), negativ = nach oben. Ohne Nachbarkarte Gummiband mit Faktor 0,35. */
export function dragOffset(raw: number, h: number, canNext: boolean, canPrev: boolean): number {
  if (raw < 0) return canNext ? Math.max(raw, -h) : raw * RUBBER_FACTOR;
  if (raw > 0) return canPrev ? Math.min(raw, h) : raw * RUBBER_FACTOR;
  return 0;
}

export type SwipeResult = 'next' | 'prev' | 'stay';

/**
 * Loslassen: y ist die gezeigte Verschiebung (negativ = nach oben), v das Tempo in px/ms (negativ = nach oben), h die Kartenhöhe.
 * Wechsel, wenn der Weg über 22 Prozent der Höhe beträgt oder das Tempo in Wischrichtung über 0,45 px/ms liegt (und der Weg 10 px erreicht).
 * Zeigt das Tempo klar gegen die Zugrichtung, bleibt die Karte. Ohne Nachbarkarte bleibt sie immer.
 */
export function decideRelease(y: number, v: number, h: number, canNext: boolean, canPrev: boolean): SwipeResult {
  if (!(h > 0) || (y === 0 && v === 0)) return 'stay';
  const up = y < 0 || (y === 0 && v < 0);
  const toward = up ? -v : v;
  const away = -toward;
  if (away > COMMIT_VELOCITY) return 'stay';
  const goes = Math.abs(y) / h > COMMIT_FRACTION || (toward > COMMIT_VELOCITY && Math.abs(y) >= MIN_FLICK_PX);
  if (!goes) return 'stay';
  if (up) return canNext ? 'next' : 'stay';
  return canPrev ? 'prev' : 'stay';
}

export interface GlidePlan {
  /** Dauer in ms, 0 = ohne Bewegung (reduzierte Bewegung oder nichts zu fahren) */
  duration: number;
  /** Anfangssteigung der normierten Kurve (Anteil der Strecke je Anteil der Dauer): Starttempo mal Dauer durch Reststrecke */
  k: number;
}

/** Kürzeste Dauer, auch bei sehr schnellem Finger über kurzer Reststrecke */
export const GLIDE_FLOOR_MS = 90;

/**
 * Plan der Schlussbewegung. rest ist die Reststrecke in px, speed das Tempo des Fingers in Richtung Ziel in px/ms (nie negativ).
 * Die Kurve beginnt mit genau dem Tempo des Fingers und endet mit Tempo 0, ohne Überschwingen (siehe glideProgress).
 * Dauer (Runde 94): fällt mit dem Tempo des Fingers linear von 140 ms (Finger steht) auf 100 ms (ab 1,5 px/ms), begrenzt auf 90 bis 140 ms, bei kurzer Reststrecke auf 90 + 0,35 mal Reststrecke und nie über dem 1,2-fachen der Zeit, die der Finger für die Strecke bräuchte (Dauer ganzzahlig, damit das Starttempo genau stimmt).
 * Beispiele: Tempo 0,3 px/ms gibt 132 ms, 1,0 gibt 113 ms, 2,5 gibt 100 ms (vorher 110 bis 180 ms, nur von der Reststrecke abhängig, auf dem Gerät noch zu langsam).
 * Bei sehr hohem Tempo über kurzer Reststrecke wird sie bis auf 90 ms kürzer (sonst wäre das Starttempo nicht zu halten), nie unter 90 ms. Reduzierte Bewegung oder nichts zu fahren: Dauer 0.
 * Starttempo bleibt das Fingertempo. Ist der Finger langsamer als die Strecke in dieser Dauer verlangt, beschleunigt die Kurve sanft und bremst dann bis 0 (Spitze höchstens das 1,5-fache von Reststrecke durch Dauer, nie über das Ziel hinaus).
 */
export function glidePlan(rest: number, speed: number, reduced = false): GlidePlan {
  if (reduced || !(rest > GLIDE_REST_PX)) return { duration: 0, k: 0 };
  const v = Math.max(0, speed);
  const hi = Math.min(GLIDE_MAX_MS, GLIDE_MIN_MS + 0.35 * rest);
  const want = GLIDE_MAX_MS - (GLIDE_MAX_MS - GLIDE_FAST_MS) * Math.min(1, v / GLIDE_FAST_V);
  // nie langsamer als das 1,2-fache der Zeit, die der Finger bei seinem Tempo bräuchte (dann bremst die Kurve von Anfang an, wie vor Runde 94)
  let dur = Math.round(Math.min(hi, want, Math.max(GLIDE_MIN_MS, (1.2 * rest) / Math.max(v, 0.05))));
  let k = (v * dur) / rest;
  if (k > 3) {
    dur = Math.round(Math.max(GLIDE_FLOOR_MS, (3 * rest) / v));
    k = (v * dur) / rest;
  }
  return { duration: dur, k };
}

/**
 * Anteil der Strecke nach dem Anteil tau der Dauer. Anfangssteigung k, Endsteigung 0, monoton (kein Überschwingen).
 * Bis k = 3 kubisch (Hermite: k tau + (3 - 2k) tau^2 + (k - 2) tau^3), darüber 1 - (1 - tau)^k.
 */
export function glideProgress(tau: number, k: number): number {
  const t = Math.min(1, Math.max(0, tau));
  if (k <= 3) return k * t + (3 - 2 * k) * t * t + (k - 2) * t * t * t;
  return 1 - Math.pow(1 - t, k);
}

/**
 * Stützpunkte für element.animate: Verschiebung in px, alle step ms, der letzte Punkt liegt genau im Ziel.
 * from ist die gezeigte Lage, target das Ziel, plan aus glidePlan.
 */
export function glideFrames(from: number, target: number, plan: GlidePlan, step = GLIDE_STEP_MS): { offset: number; y: number }[] {
  const n = Math.max(1, Math.ceil(plan.duration / step));
  const out: { offset: number; y: number }[] = [];
  for (let i = 0; i <= n; i++) {
    const last = i === n;
    const tau = last ? 1 : (i * step) / plan.duration;
    out.push({ offset: tau, y: last ? target : from + (target - from) * glideProgress(tau, plan.k) });
  }
  return out;
}

/** Messpunkte des Fingers (Zeit in ms, y in px) und Tempo aus den letzten 80 ms */
export class FingerVelocity {
  private s: { t: number; y: number }[] = [];
  reset() {
    this.s = [];
  }
  push(t: number, y: number) {
    this.s.push({ t, y });
    if (this.s.length > 16) this.s.shift();
  }
  /** px/ms aus den Punkten der letzten 80 ms vor dem letzten Punkt. Weniger als zwei Punkte im Fenster: 0 (der Finger stand still). */
  at(): number {
    const n = this.s.length;
    if (n < 2) return 0;
    const last = this.s[n - 1];
    let first = last;
    for (let k = n - 2; k >= 0 && last.t - this.s[k].t <= VELOCITY_WINDOW_MS; k--) first = this.s[k];
    const dt = last.t - first.t;
    return dt > 0 ? (last.y - first.y) / dt : 0;
  }
}
