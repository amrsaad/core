// Runde 62: welche Titelbilder vorgeladen werden. Reine Funktion, ohne DOM und ohne React.
// Ein Moment, der beim nächsten Wisch gezeigt werden kann, soll sein Bild vorher angefordert haben. Das ist idx+1 und jeder Moment im Fenster dahinter,
// dessen Ton im Vorrat schon bereit ist (die App zieht beim Wisch einen bereiten Moment vor, dann ist idx+1 nicht der gezeigte).
import { coverSmall } from './coverSmall';

export interface CoverAheadOpts<M> {
  /** Netz ist schwach (Merker von Audio-Deck und Video, Datensparmodus, 2g) */
  weak: boolean;
  /** Fenster des Vorrats: idx+1 bis idx+window */
  window: number;
  /** Ton dieses Moments ist im Vorrat bereit */
  poolReady: (m: M) => boolean;
  isAudio: (m: M) => boolean;
  /** Adresse des Titelbilds (leer, wenn es keine gibt) */
  url: (m: M) => string;
}

export interface CoverAheadItem {
  id: string;
  url: string;
}

/**
 * Reihenfolge: idx+1 immer. Dann der erste bereite Moment hinter idx+1 ohne jede Bedingung und ohne Fenstergrenze (so sucht auch readyFirstPlan, das ist der Moment, den die App
 * beim Wisch vorzieht). Weitere bereite Momente bis idx+window (Warteschlangen-Reihenfolge): ohne schwaches Netz alle, bei schwachem Netz nur mit kleiner Variante.
 * Zuletzt idx+2, falls noch nicht dabei: nur ohne schwaches Netz und nur mit kleiner Variante (eine große Datei zwei Momente voraus nähme dem Ton die Leitung).
 * Die Adresse ist schon die kleine Variante. Keine Dopplungen.
 */
export function coverAheadPlan<M extends { id: string }>(queue: readonly M[], idx: number, o: CoverAheadOpts<M>): CoverAheadItem[] {
  const out: CoverAheadItem[] = [];
  const seen = new Set<string>();
  const add = (m: M | undefined, raw: string) => {
    if (!m || !raw || seen.has(m.id)) return;
    seen.add(m.id);
    out.push({ id: m.id, url: coverSmall(raw) });
  };
  const usable = (m: M | undefined): m is M => !!m && o.isAudio(m) && !!o.url(m);
  const first = queue[idx + 1];
  if (usable(first)) add(first, o.url(first));
  // Runde 62: der erste bereite Moment hinter idx+1, auch hinter dem Fenster
  let pulled = -1;
  for (let k = 2; idx + k < queue.length; k++) {
    const m = queue[idx + k];
    if (usable(m) && o.poolReady(m)) { pulled = k; add(m, o.url(m)); break; }
  }
  for (let k = 2; k <= o.window; k++) {
    const m = queue[idx + k];
    if (k === pulled || !usable(m) || !o.poolReady(m)) continue;
    const u = o.url(m);
    if (!o.weak || coverSmall(u) !== u) add(m, u);
  }
  const second = queue[idx + 2];
  if (usable(second) && !o.weak) {
    const u = o.url(second);
    if (coverSmall(u) !== u) add(second, u);
  }
  return out;
}
