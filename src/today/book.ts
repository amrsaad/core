// Runde 111: Buchungen des Tagesblatts. Dieselben Bausteine und Felder wie im Feed (markSeen, toggleSave und markApplied in MomentFeed.tsx),
// damit Rangfolge, Sync und der alte Feed übereinstimmen. Kein neues Feld im synchronisierten Stand.
import type { AppState } from '../lib/state';
import { LOG_MAX } from '../lib/sync/merge';
import { canMarkSeen, clearSwipe } from '../lib/state';
import { isApplied, setApplied } from '../moments/applydone';
import { signal } from '../moments/learn';
import { SIGNAL } from '../moments/mix';
import { newSaved } from '../moments/saved';
import { bumpCell, hourKey } from '../moments/signals';
import { countSeen } from '../moments/today';
import type { Moment } from '../moments/types';

export function seenState(s0: AppState, m: Moment, day: string, at: Date): AppState {
  if (!canMarkSeen(s0, m.id, at.getTime())) return s0;
  const s = clearSwipe(s0, m.id);
  if (s.momentSeen[m.id]) return s.momentDay === day ? s : { ...s, momentDay: day };
  return bumpCell({ ...s, momentDay: day, momentSeen: { ...s.momentSeen, [m.id]: Date.now() }, dayCount: countSeen(s.dayCount, day) }, day, hourKey(at), m, 'seen');
}

/**
 * Leselog wie log() in MomentFeed.tsx: ein Eintrag je Moment und Tag, watched ist der größte Wert, read bleibt stehen.
 * Daraus kommen die Abrufkarten und der Verlauf der Mischung.
 */
export function logState(s: AppState, m: Pick<Moment, 'id'>, day: string, watched: number, read: boolean): AppState {
  const i = s.momentLog.findIndex((e) => e.id === m.id && e.day === day);
  const old = i >= 0 ? s.momentLog[i] : undefined;
  if (old && old.watched >= watched && (old.read || !read)) return s;
  const entry = { ...(old ?? { id: m.id, day, ended: false }), watched: Math.max(old?.watched ?? 0, watched), ...(read ? { read: true as const } : {}) };
  const entries = old ? s.momentLog.map((e, k) => (k === i ? entry : e)) : [...s.momentLog, entry];
  return { ...s, momentLog: entries.slice(-LOG_MAX) };
}

export function saveToggled(s: AppState, m: Moment, day: string, at: Date): AppState {
  if (!s.savedMoments[m.id]) {
    return bumpCell({ ...s, savedMoments: { ...s.savedMoments, [m.id]: newSaved(m, new Date().toISOString()) }, momentWeights: signal(s.momentWeights, m, SIGNAL.save, at.getTime()) }, day, hourKey(at), m, 'saves');
  }
  const x = { ...s.savedMoments };
  delete x[m.id];
  return { ...s, savedMoments: x };
}

export function applyToggled(s: AppState, id: string, day: string): AppState {
  const next = setApplied(s.applyDone, id, day, !isApplied(s.applyDone, id, day), Date.now());
  return next === s.applyDone ? s : { ...s, applyDone: next };
}
