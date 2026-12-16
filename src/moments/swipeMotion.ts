/**
 * Runde 89: Rechenregeln für den Kartenwechsel in der Handy-Ansicht (Hochformat). Reine Funktionen, kein DOM.
 * Die Karte folgt dem Finger 1:1, beim Loslassen entscheiden Strecke und Tempo, die Schlussbewegung ist eine feste Kurve (transform) mit Dauer aus Reststrecke und Tempo.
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
/** Schlussbewegung: kürzeste und längste Dauer in ms */
export const GLIDE_MIN_MS = 180;
export const GLIDE_MAX_MS = 320;
/** Verlauf der Schlussbewegung (CSS-Schreibweise) */
export const GLIDE_EASE = 'cubic-bezier(0.22, 0.9, 0.24, 1)';
/** Steigung der Kurve am Anfang (Kurvenhöhe je Zeit, normiert): 0,9 / 0,22. Der Start der Bewegung ist so viel schneller als ihr Durchschnitt. */
export const GLIDE_START_SLOPE = 0.9 / 0.22;
/** Sicherheits-Timeout für das Ende der Schlussbewegung (transitionend kann ausbleiben, zum Beispiel im Hintergrund) */
export const GLIDE_SAFETY_MS = 400;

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

/**
 * Dauer der Schlussbewegung in ms. rest ist die Reststrecke in px, speed das Tempo des Fingers in Richtung Ziel in px/ms (nie negativ).
 * Die Kurve startet mit GLIDE_START_SLOPE mal dem Durchschnittstempo: die Dauer ist so gewählt, dass das Starttempo dem Tempo des Fingers entspricht.
 * Begrenzt auf 180 bis 320 ms. Reduzierte Bewegung oder nichts zu fahren: 0.
 */
export function glideDuration(rest: number, speed: number, reduced = false): number {
  if (reduced || !(rest > 0.5)) return 0;
  const v = Math.max(speed, 0.001);
  const ms = (rest * GLIDE_START_SLOPE) / v;
  return Math.round(Math.min(GLIDE_MAX_MS, Math.max(GLIDE_MIN_MS, ms)));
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
