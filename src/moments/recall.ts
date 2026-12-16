/**
 * Abrufkarte (Bauliste Runde 1, Punkt 5, Fundament R7, R8, R9, R10, R22), neu am 27.10.2026 (Max):
 * Multiple Choice aus dem Feld recall des Moments. Runde 34: eine Karte nach je 10 im Vordergrund gespielten Momenten.
 * Runde 67: eine erste Karte kommt nie am Tag, an dem der Moment gelesen, gehört oder gesehen wurde, frühestens am Folgetag, aus dem momentLog
 * der letzten 7 Tage. Ein Text gilt nur als gelesen, wenn er lange genug im Vordergrund offen war (readMinMs). Moment ohne recall bekommt nie eine Karte.
 * Wiedervorlage: Fehler nach 2 Tagen, Treffer nach 7 Tagen, zweiter Treffer in Folge nach 21 Tagen, dritter beendet.
 * Wischen überspringt ohne Wertung, die Karte kommt dann frühestens 24 Stunden später wieder (skipCard), die Lernstufe bleibt. Keine Punkte, keine Streaks.
 * Reine Funktionen, gleiche Regeln für ios/Core.
 */
export const RECALL_EVERY = 10;
export const MIN_WATCHED = 0.8;
export const DAY_MS = 86_400_000;
export const MISS_GAP_DAYS = 2;
export const HIT_GAP_DAYS = 7;
export const SECOND_HIT_GAP_DAYS = 21;
/** Weggewischte Karte: frühestens nach einem Tag wieder (24 h wie alle Abstände, so nie am selben Kalendertag) */
export const SKIP_GAP_DAYS = 1;
/** Core Digest (Know oder Rule, recallBoost): kürzere Abstände 1, 4 und 14 Tage statt 2, 7 und 21 */
export const BOOST_MISS_GAP_DAYS = 1;
export const BOOST_HIT_GAP_DAYS = 4;
export const BOOST_SECOND_HIT_GAP_DAYS = 14;

export interface RecallResult {
  at: number;
  got: boolean;
}

export interface RecallItem {
  id: string;
  /** nächste Fälligkeit in ms, null = abgeschlossen */
  due: number | null;
  results: RecallResult[];
}

export type RecallState = Record<string, RecallItem>;

/** Eintrag des momentLog, soweit die Abrufkarte ihn braucht */
export interface LogLike {
  id: string;
  day: string;
  ended: boolean;
  /** Sekunden bis zum Weiterwischen */
  watched: number;
  /** Text im Vordergrund lange genug offen (readMinMs). Alte Einträge haben das Feld nicht. */
  read?: boolean;
}

/** Erste Karten nur zu Momenten der letzten 7 Tage (vor heute) */
export const FRESH_MAX_DAYS = 7;
/** Lesezeit je Wort, Untergrenze und Obergrenze (ms): ein Text zählt als gelesen, wenn er so lange im Vordergrund offen war */
export const READ_MS_PER_WORD = 125;
export const READ_MIN_FLOOR_MS = 4000;
export const READ_MIN_CEIL_MS = 20_000;

/** Runde 89: ein Text zählt erst als gesehen, wenn er so lange (ms) im Vordergrund offen war (Messung: ReadClock) */
export const TEXT_SEEN_MS = 4000;

/** Wörter eines angezeigten Textes (durch Leerraum getrennt) */
export const wordCount = (text: string): number => (text.trim() ? text.trim().split(/\s+/).length : 0);

/** Mindestzeit im Vordergrund, damit ein Text als gelesen gilt: Wortzahl mal 125 ms, mindestens 4000, höchstens 20000 */
export const readMinMs = (words: number): number => Math.min(READ_MIN_CEIL_MS, Math.max(READ_MIN_FLOOR_MS, Math.round(Math.max(0, words) * READ_MS_PER_WORD)));

/**
 * Zeit, die ein Text im Vordergrund offen war. set() meldet für den aktuellen Moment, ob er gerade gelesen werden kann
 * (Reiter Text, Feed offen, Seite sichtbar, keine Karte, kein Blatt). Hintergrund und Pausen zählen nicht. Ein anderer Moment beginnt bei null.
 */
export class ReadClock {
  private id: string | null = null;
  private acc = 0;
  private since: number | null = null;
  set(id: string | null, running: boolean, now: number) {
    if (id !== this.id) {
      this.id = id;
      this.acc = 0;
      this.since = null;
    }
    if (id === null) return;
    if (running && this.since === null) this.since = now;
    else if (!running && this.since !== null) {
      this.acc += Math.max(0, now - this.since);
      this.since = null;
    }
  }
  ms(id: string, now: number): number {
    if (id !== this.id) return 0;
    return this.acc + (this.since !== null ? Math.max(0, now - this.since) : 0);
  }
}

/** Datum YYYY-MM-DD um n Tage verschoben (Kalenderrechnung, ohne Zeitzone) */
export function shiftDay(day: string, n: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return day;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + n));
  return d.toISOString().slice(0, 10);
}

/** Was die Abrufkarte über einen Moment wissen muss. null = nicht verfügbar (abgelehnt, nicht im Pool, im Fokus ausgeschlossen, kein recall). */
export interface RecallInfo {
  text: boolean;
  /** Länge des Ausschnitts in Sekunden (Video, Audio) */
  len: number;
}

/** Gilt der Logeintrag als wirklich gelesen, gehört oder gesehen? Text nur mit read, Video und Audio ab 80 % (Ende erreicht oder Sekunden mindestens 0,8 mal Länge). */
export function isReadEntry(e: LogLike, info: RecallInfo): boolean {
  if (info.text) return e.read === true;
  return e.ended || (info.len > 0 && e.watched >= MIN_WATCHED * info.len);
}

/** Tempo 2x (Issue 26, Entscheidung 34): in den ersten 5 Minuten der Sitzung keine Abrufkarte */
export const FAST_RATE = 2;
export const FAST_QUIET_MS = 5 * 60_000;
export const recallQuiet = (rate: number, sessionMs: number): boolean => rate >= FAST_RATE && sessionMs < FAST_QUIET_MS;

/** Nach je RECALL_EVERY im Vordergrund gespielten Momenten seit der letzten Karte (Zähler setzt der Aufrufer bei jeder gezeigten Karte zurück) */
export const cardDue = (playedSinceCard: number) => playedSinceCard >= RECALL_EVERY;

/**
 * Welcher Moment wird abgefragt. Zuerst eine fällige Wiedervorlage, sonst eine erste Karte aus dem momentLog: Tag vor heute (nie derselbe Kalendertag),
 * höchstens FRESH_MAX_DAYS alt, wirklich gelesen (isReadEntry), noch nie abgefragt, verfügbar. Jüngster Tag zuerst, am Tag der zuletzt geloggte.
 * Ein Moment, der heute noch einmal gelesen wurde, wartet bis morgen. today ist der lokale Kalendertag. null = keine Karte.
 */
export function pickRecall(recall: RecallState, log: readonly LogLike[], now: number, today: string, info: (id: string) => RecallInfo | null): { id: string; review: boolean } | null {
  const due = Object.values(recall)
    .filter((x) => x.due !== null && x.due <= now && info(x.id))
    .sort((a, b) => (a.due ?? 0) - (b.due ?? 0))[0];
  if (due) return { id: due.id, review: due.results.length > 0 };
  const oldest = shiftDay(today, -FRESH_MAX_DAYS);
  const readToday = new Set<string>();
  const cands: { id: string; day: string; i: number }[] = [];
  for (let i = 0; i < log.length; i++) {
    const e = log[i];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.day) || recall[e.id]) continue;
    const meta = info(e.id);
    if (!meta || !isReadEntry(e, meta)) continue;
    if (e.day >= today) readToday.add(e.id);
    else if (e.day >= oldest) cands.push({ id: e.id, day: e.day, i });
  }
  const best = cands.filter((c) => !readToday.has(c.id)).sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : b.i - a.i))[0];
  return best ? { id: best.id, review: false } : null;
}

/**
 * Karte weggewischt oder geschlossen ohne Antwort (Runde 34): keine Wertung, Lernstufe (results) bleibt, Fälligkeit frühestens jetzt plus 1 Tag.
 * Eine nie beantwortete Erstkarte wird so zur Wiedervorlage für morgen. Eine spätere Fälligkeit wird nie vorgezogen.
 */
export function skipCard(recall: RecallState, id: string, now: number): RecallState {
  const prev = recall[id] ?? { id, due: null, results: [] };
  const due = Math.max(prev.due ?? 0, now + SKIP_GAP_DAYS * DAY_MS);
  return { ...recall, [id]: { id, due, results: prev.results } };
}

/** Treffer in Folge am Ende der Ergebnisse */
const trailingHits = (results: RecallResult[]) => {
  let n = 0;
  for (let i = results.length - 1; i >= 0 && results[i].got; i--) n++;
  return n;
};

/** Ergebnis eintragen und nächste Fälligkeit setzen. boost: Moment mit recallBoost, kürzere Abstände. */
export function answer(recall: RecallState, id: string, got: boolean, now: number, boost = false): RecallState {
  const prev = recall[id] ?? { id, due: null, results: [] };
  const results = [...prev.results, { at: now, got }];
  const hits = trailingHits(results);
  let due: number | null;
  const gaps = boost ? [BOOST_MISS_GAP_DAYS, BOOST_HIT_GAP_DAYS, BOOST_SECOND_HIT_GAP_DAYS] : [MISS_GAP_DAYS, HIT_GAP_DAYS, SECOND_HIT_GAP_DAYS];
  if (!got) due = now + gaps[0] * DAY_MS;
  else if (hits === 1) due = now + gaps[1] * DAY_MS;
  else if (hits === 2) due = now + gaps[2] * DAY_MS;
  else due = null;
  return { ...recall, [id]: { id, due, results } };
}

/** Reihenfolge der drei Antworten: Indizes in options, zufällig gemischt (Fisher-Yates) */
export function shuffleOrder(n: number, rng: () => number = Math.random): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rng() * (i + 1)));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** "gekonnt" nur nach einer richtigen Wahl (R22) */
export const isKnown = (recall: RecallState, id: string) => !!recall[id]?.results.some((r) => r.got);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Jüngster Tag (YYYY-MM-DD) vor heute, an dem der Moment gelesen, gehört oder gesehen wurde (momentLog mit Wiedergabe). null = keiner, dann entfällt das Datum. Nie heute. */
export function lastReadDay(log: readonly LogLike[], id: string, today: string): string | null {
  let best: string | null = null;
  for (const e of log) if (e.id === id && (e.watched > 0 || e.ended || e.read) && /^\d{4}-\d{2}-\d{2}$/.test(e.day) && e.day < today && (best === null || e.day > best)) best = e.day;
  return best;
}

/** "12 Nov" aus YYYY-MM-DD, sonst null */
export function formatReadDay(day: string | null | undefined): string | null {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(day ?? '');
  if (!m) return null;
  const mon = MONTHS[Number(m[1]) - 1];
  return mon ? `${Number(m[2])} ${mon}` : null;
}

/** Kennzeile oben auf der Abrufkarte, die einzige Beschriftung: "Recall · read 12 Nov", bei Wiederholung "Recall again · read 12 Nov", ohne Datum nur "Recall" */
export function recallTag(review: boolean, day: string | null | undefined, form: 'text' | 'video' | 'audio' = 'text'): string {
  const head = review ? 'Recall again' : 'Recall';
  const d = formatReadDay(day);
  return d ? `${head} · ${form === 'video' ? 'watched' : form === 'audio' ? 'heard' : 'read'} ${d}` : head;
}
