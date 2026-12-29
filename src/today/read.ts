// Runde 111: wann gilt eine Karte im Tagesblatt als gesehen? Zusammengezählte Zeit als sichtbare Seite gegen eine Mindestlesezeit.
// Reine Funktionen, die Ablage in localStorage machen loadDwell/saveDwell (nur dieses Gerät).
import { lsKey } from '../lib/ns';
import { WORDS_PER_MIN } from './pick';

export const SEEN_MIN_MS = 4000;
export const SEEN_MAX_MS = 20_000;
/** Anteil der geschätzten Lesezeit, der reichen muss */
export const SEEN_SHARE = 0.4;

/** 40 Prozent der geschätzten Lesezeit, mindestens 4 s, höchstens 20 s */
export const seenMinMs = (words: number): number => Math.min(SEEN_MAX_MS, Math.max(SEEN_MIN_MS, Math.round((Math.max(0, words) / WORDS_PER_MIN) * 60_000 * SEEN_SHARE)));

export interface Dwell {
  /** Karte, deren Zeit gerade läuft. null: verdeckt, Endseite oder andere Ansicht */
  id: string | null;
  since: number;
  /** abgeschlossene Zeit je Karte (ms) */
  ms: Record<string, number>;
}

export const newDwell = (ms: Record<string, number> = {}): Dwell => ({ id: null, since: 0, ms });

export const dwellMs = (d: Dwell, id: string, now: number): number => (d.ms[id] ?? 0) + (d.id === id ? Math.max(0, now - d.since) : 0);

/** Ab jetzt ist `id` die sichtbare Seite (null: keine). Die Zeit der vorigen wird gutgeschrieben. */
export function dwellStep(d: Dwell, id: string | null, now: number): Dwell {
  return { id, since: now, ms: d.id === null ? d.ms : { ...d.ms, [d.id]: dwellMs(d, d.id, now) } };
}

export const DWELL_KEY = lsKey('today.read.v1');

export function loadDwell(): Record<string, number> {
  try {
    const v = JSON.parse(localStorage.getItem(DWELL_KEY) ?? '{}') as Record<string, unknown> | null;
    return Object.fromEntries(Object.entries(v ?? {}).filter((e): e is [string, number] => Number.isFinite(e[1])));
  } catch {
    return {};
  }
}

export function saveDwell(ms: Record<string, number>): void {
  try {
    localStorage.setItem(DWELL_KEY, JSON.stringify(ms));
  } catch {
    /* gesperrt: die Zeit zählt nur für diese Sitzung */
  }
}
