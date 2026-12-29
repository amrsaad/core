// Runde 111: Auswahl des Tages für das Tagesblatt. Reine Funktionen (die Ablage in localStorage macht loadPlan/savePlan).
// Die Rangfolge ist die des Feeds (nextMoment, mix.ts), Moment für Moment gegen den Verlauf.
// Runde 112: statt eines Tageslimits Runden zu ROUND_TEXT Textkarten, ohne Obergrenze.
import { lsKey } from '../lib/ns';
import { filterPool, momentText } from '../moments/form';
import { newMomentCursor, nextMoment, type MomentPrefs } from '../moments/mix';
import { isTakeaway, takeawayParts } from '../moments/phone/takeaway';
import { wordCount } from '../moments/recall';
import { cleanText } from '../moments/textfit';
import type { Moment } from '../moments/types';

/** Runde 112: Textkarten je Runde */
export const ROUND_TEXT = 10;
export const TODAY_AUDIO = 2;
export const TODAY_VIDEO = 1;
/** So viele Karten eines Bereichs dürfen hintereinander stehen */
export const AREA_RUN = 2;
/** So tief in der Rangfolge wird nach einer passenden Reihenfolge gesucht */
const DEPTH = ROUND_TEXT * 4;
export const WORDS_PER_MIN = 200;

export const PLAN_KEY = lsKey('today.v2');

export interface DayPlan {
  day: string;
  text: string[];
  audio: string[];
  video: string[];
  /** zuletzt gezeigte Seite, für das Weiterlesen nach einem Neustart */
  page: number;
  /** Runde 112: Nummer der laufenden Runde, ab 1. text sind die Karten dieser Runde */
  round: number;
  /** Runde 112: Textkarten der früheren Runden des Tages */
  earlier: string[];
}

export interface PickInput {
  pool: Moment[];
  prefs: MomentPrefs;
  /** zuletzt gespielte Momente, ältester zuerst */
  history: readonly Moment[];
  firstOfDay: boolean;
  rng?: () => number;
  /** Runde 112: der ganze Pool ohne Fokus und Sperren. Ein bestehender Plan wird nur dagegen abgeglichen, sonst fielen Karten bei einem Fokus still aus dem Tag. */
  all?: readonly Moment[];
}

/** Die ersten n Momente in der Rangfolge des Feeds */
export function rank(i: PickInput, pool: Moment[], n: number): Moment[] {
  const c = newMomentCursor(i.firstOfDay);
  const out: Moment[] = [];
  while (out.length < n) {
    const m = nextMoment(pool, i.prefs, c, [...i.history, ...out], i.rng);
    if (!m) break;
    out.push(m);
  }
  return out;
}

export const hasApply = (m: Moment): boolean => isTakeaway(m) && !!m.apply?.trim();

export const longestRun = (list: readonly Pick<Moment, 'area'>[]): number => {
  let best = 0;
  let run = 0;
  for (let i = 0; i < list.length; i++) {
    run = i > 0 && list[i - 1].area === list[i].area ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return best;
};

/**
 * n Momente aus cands, so nah an der Rangfolge wie möglich, nie mehr als AREA_RUN eines Bereichs hintereinander und so, dass `need` erfüllt ist.
 * null, wenn das nicht geht.
 */
export function arrange(cands: readonly Moment[], n: number, need: (l: Moment[]) => boolean = () => true): Moment[] | null {
  const out: Moment[] = [];
  const used = new Set<number>();
  let budget = 20_000;
  const walk = (): boolean => {
    if (out.length === n) return need(out);
    for (let i = 0; i < cands.length; i++) {
      if (used.has(i) || --budget < 0) continue;
      const m = cands[i];
      if (out.length >= AREA_RUN && out.slice(-AREA_RUN).every((x) => x.area === m.area)) continue;
      used.add(i);
      out.push(m);
      if (walk()) return true;
      out.pop();
      used.delete(i);
    }
    return false;
  };
  return walk() ? out : null;
}

/** Die Textkarten einer Runde. Gibt es nur einen Bereich, gilt die Bereichsregel nicht (sonst stünden höchstens zwei Karten da). */
export function pickText(i: PickInput): Moment[] {
  const pool = filterPool(i.pool, 'text');
  const cands = rank(i, pool, DEPTH);
  const n = Math.min(ROUND_TEXT, cands.length);
  let out = arrange(cands, n) ?? cands.slice(0, n);
  if (out.length && !out.some(hasApply)) {
    const tk = rank(i, pool.filter(hasApply), 1)[0];
    if (tk) out = arrange([...cands.filter((m) => m.id !== tk.id), tk], n, (l) => l.includes(tk)) ?? [...out.slice(0, n - 1), tk];
  }
  return out;
}

export function buildPlan(day: string, i: PickInput): DayPlan {
  const ids = (l: Moment[]) => l.map((m) => m.id);
  return {
    day,
    text: ids(pickText(i)),
    audio: ids(rank(i, filterPool(i.pool, 'audio'), TODAY_AUDIO)),
    video: ids(rank(i, filterPool(i.pool, 'video'), TODAY_VIDEO)),
    page: 0,
    round: 1,
    earlier: [],
  };
}

/**
 * Runde 112: die nächste Runde des Tages, ohne Karten aus früheren Runden (auch nicht die ungebuchten). Sie zählen zum Verlauf der Rangfolge.
 * For later bleibt. null, wenn nichts Neues mehr da ist.
 */
export function nextRound(plan: DayPlan, i: PickInput): DayPlan | null {
  const earlier = [...plan.earlier, ...plan.text];
  const used = new Set(earlier);
  const byId = new Map(i.pool.map((m) => [m.id, m]));
  const shown = earlier.map((id) => byId.get(id)).filter((m): m is Moment => !!m);
  const input: PickInput = { ...i, pool: i.pool.filter((m) => !used.has(m.id)), history: [...i.history.filter((m) => !used.has(m.id)), ...shown], firstOfDay: false };
  let text = pickText(input);
  // Sperrt nur der Verlauf (gleiche Folge) alles Übrige, wäre "nichts Neues" falsch: dann ohne Verlauf
  if (!text.length) text = pickText({ ...input, history: [] });
  return text.length ? { ...plan, round: plan.round + 1, earlier, text: text.map((m) => m.id), page: 0 } : null;
}

export function parsePlan(raw: string | null | undefined): DayPlan | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<DayPlan>;
    const list = (x: unknown): x is string[] => Array.isArray(x) && x.every((s) => typeof s === 'string');
    if (typeof v.day !== 'string' || !list(v.text) || !list(v.audio) || !list(v.video) || !list(v.earlier)) return null;
    const int = (x: unknown, min: number): x is number => Number.isInteger(x) && (x as number) >= min;
    return { day: v.day, text: v.text, audio: v.audio, video: v.video, page: int(v.page, 0) ? v.page : 0, round: int(v.round, 1) ? v.round : 1, earlier: v.earlier };
  } catch {
    return null;
  }
}

/**
 * Der gemerkte Plan gilt für denselben Kalendertag, solange noch Karten davon im Pool sind. Sonst wird neu gewählt.
 * Ein Plan ohne Textkarten wird ebenfalls neu gebildet (später am Tag kann Neues da sein).
 * Runde 112: nach der ersten Runde bleiben dabei Rundennummer, frühere Karten und For later.
 */
export function planFor(stored: DayPlan | null, day: string, i: PickInput): DayPlan {
  if (stored && stored.day === day) {
    const known = new Set((i.all ?? i.pool).map((m) => m.id));
    const text = stored.text.filter((id) => known.has(id));
    if (text.length) return { ...stored, text, page: Math.min(stored.page, text.length) };
    if (stored.earlier.length) return nextRound({ ...stored, text: [], round: stored.round - 1 }, i) ?? { ...stored, text: [], page: 0 };
  }
  return buildPlan(day, i);
}

export function loadPlan(): DayPlan | null {
  try {
    return parsePlan(localStorage.getItem(PLAN_KEY));
  } catch {
    return null;
  }
}

export function savePlan(p: DayPlan): void {
  try {
    localStorage.setItem(PLAN_KEY, JSON.stringify(p));
  } catch {
    /* gesperrt: die Auswahl gilt nur für diese Sitzung */
  }
}

/** Text der Karte: bei Takeaways nur das Zitat, sonst der Ausschnitt. Ohne eigenen Text der Hook. */
export function cardText(m: Moment): string {
  const full = cleanText(momentText(m));
  const t = isTakeaway(m) ? takeawayParts(m, full).body : full;
  return t.trim() || cleanText(m.hook);
}

export const minutesFor = (words: number): number => Math.max(1, Math.round(words / WORDS_PER_MIN));
export const readMinutes = (list: readonly Moment[]): number => minutesFor(list.reduce((s, m) => s + wordCount(cardText(m)), 0));

export const durationLabel = (m: Pick<Moment, 'start' | 'end'>): string => {
  const s = Math.max(0, Math.round(m.end - m.start));
  return s < 60 ? `${s} s` : `${Math.round(s / 60)} min`;
};

/** Millisekunden bis zur nächsten lokalen Mitternacht */
export const msToMidnight = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() - d.getTime();

export const dateLabel = (d: Date): string => d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
