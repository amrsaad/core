import { diagLog } from '../../lib/diag';
import { median } from '../../lib/median';

/**
 * Runde 109: Dauer eines Zeilenwechsels im Audio-Reiter auf dem Gerät (synchroner Teil: Beginn des Renderns der Zeilen bis Ende des Layout-Effekts, siehe PhoneLyrics).
 * Nur Zahlen, keine Texte, keine Kennungen. Je Öffnung der App höchstens eine Zeile, beim Verdecken.
 */
export const LINE_RING = 64;

export function createLineMeter() {
  /** die letzten LINE_RING Werte (für den Median), n zählt alle */
  const ring = new Float64Array(LINE_RING);
  let n = 0;
  let max = 0;
  let rows = 0;
  return {
    add(ms: number, lines: number) {
      ring[n++ % LINE_RING] = ms;
      if (ms >= max) {
        max = ms;
        rows = lines;
      }
    },
    /** Zeile für das Protokoll und Neubeginn, null ohne Werte */
    flush(): string | null {
      if (!n) return null;
      const line = `lyrics: line change n ${n} max ${Math.round(max)} p50 ${Math.round(median(Array.from(ring.subarray(0, Math.min(n, LINE_RING)))))} rows ${rows}`;
      n = max = rows = 0;
      return line;
    },
  };
}

export const lineMeter = createLineMeter();

// Beim Laden des Moduls angemeldet, also vor den Listenern von Speichern und Sync (React-Effekte): die Zeile geht mit demselben Verdecken mit
if (typeof window !== 'undefined') {
  const note = () => {
    const line = lineMeter.flush();
    if (line) diagLog.push(line);
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') note();
  });
  window.addEventListener('pagehide', note);
}
