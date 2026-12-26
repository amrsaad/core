/**
 * Runde 97: "Apply today" abhaken (nur Handy-Ansicht). Je Moment und lokalem Tag (dayKey aus lib/clock) ein Eintrag {done, at}.
 * Zurücknehmen ist done: false mit neuerem Zeitpunkt, kein Löschen: sonst holte die Vereinigung mit einem älteren Stand den Haken zurück.
 * Zusammengeführt wird je Karte und Tag, der jüngere Eintrag gewinnt (vertauschbar, wiederholbar, gruppierbar). Reine Funktionen.
 */
export interface ApplyMark {
  done: boolean;
  /** Zeitpunkt der Änderung (ms) */
  at: number;
}
/** Tag YYYY-MM-DD auf Eintrag */
export type ApplyDays = Record<string, ApplyMark>;
/** Moment-ID auf Tage */
export type ApplyDone = Record<string, ApplyDays>;

/** So viele Tage bleiben je Karte (die jüngsten) */
export const APPLY_DAYS_KEEP = 60;

export const isApplied = (all: ApplyDone | undefined, id: string, day: string): boolean => all?.[id]?.[day]?.done === true;

/** Die jüngsten APPLY_DAYS_KEEP Tage, Schlüssel sortiert */
const trim = (days: ApplyDays): ApplyDays => Object.fromEntries(Object.keys(days).sort().slice(-APPLY_DAYS_KEEP).map((d) => [d, days[d]]));

/** Haken setzen oder zurücknehmen. Der neue Zeitpunkt liegt immer nach dem alten (auch bei verstellter Uhr). Ohne Änderung kommt dasselbe Objekt zurück. */
export function setApplied(all: ApplyDone | undefined, id: string, day: string, done: boolean, now: number): ApplyDone {
  const old = all?.[id]?.[day];
  if (all && (old?.done ?? false) === done) return all;
  return { ...all, [id]: trim({ ...all?.[id], [day]: { done, at: old ? Math.max(now, old.at + 1) : now } }) };
}

/** Gleicher Zeitpunkt: erledigt vor offen */
const newer = (x: ApplyMark, y: ApplyMark): ApplyMark => (x.at !== y.at ? (x.at > y.at ? x : y) : x.done ? x : y);

export function mergeApplyDays(a: ApplyDays, b: ApplyDays): ApplyDays {
  const out: ApplyDays = { ...a };
  for (const [day, m] of Object.entries(b)) out[day] = out[day] ? newer(out[day], m) : m;
  return trim(out);
}

/** Zwei Stände zusammenführen. Ohne Einträge undefined (alte Stände ohne das Feld bleiben unverändert). */
export function mergeApplyDone(a: ApplyDone | undefined, b: ApplyDone | undefined): ApplyDone | undefined {
  const out: ApplyDone = {};
  for (const id of new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])) out[id] = mergeApplyDays(a?.[id] ?? {}, b?.[id] ?? {});
  return Object.keys(out).length ? out : undefined;
}
