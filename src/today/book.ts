// Runde 111: Buchungen des Tagesblatts. Dieselben Bausteine und Felder wie im Feed (markSeen, toggleSave und markApplied in MomentFeed.tsx),
// damit Rangfolge, Sync und der alte Feed übereinstimmen. Kein neues Feld im synchronisierten Stand.
import type { AppState } from '../lib/state';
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
