import { describe, expect, it } from 'vitest';
import { dayKey } from '../src/lib/clock';
import { emptyState, type AppState } from '../src/lib/state';
import { applyDoc, canon, emptyDoc, mergeDocs, syncedChanged, toDoc } from '../src/lib/sync/merge';
import { migrateState } from '../src/moments/aliases';
import { APPLY_DAYS_KEEP, isApplied, mergeApplyDone, setApplied, type ApplyDone } from '../src/moments/applydone';

const ID = 'k1:100';
const D1 = '2026-12-26';
const D2 = '2026-12-27';
const withMarks = (applyDone: ApplyDone): AppState => ({ ...emptyState(), applyDone });

describe('Runde 97: Apply today abhaken', () => {
  it('heute erledigt, morgen wieder offen, Grenze ist die lokale Mitternacht', () => {
    const before = dayKey(new Date(2026, 11, 26, 23, 59, 59));
    const after = dayKey(new Date(2026, 11, 27, 0, 0, 0));
    expect([before, after]).toEqual([D1, D2]);
    const a = setApplied(undefined, ID, before, true, 1000);
    expect(isApplied(a, ID, before)).toBe(true);
    expect(isApplied(a, ID, after)).toBe(false);
    expect(isApplied(a, 'other', before)).toBe(false);
  });

  it('Umschalten: setzen, zurücknehmen, ohne Änderung derselbe Verweis, Zeitpunkt nie rückwärts', () => {
    const a = setApplied(undefined, ID, D1, true, 1000);
    expect(setApplied(a, ID, D1, true, 2000)).toBe(a);
    const b = setApplied(a, ID, D1, false, 500);
    expect(isApplied(b, ID, D1)).toBe(false);
    expect(b[ID][D1]).toEqual({ done: false, at: 1001 });
    expect(isApplied(setApplied(b, ID, D1, true, 3000), ID, D1)).toBe(true);
  });

  it('höchstens 60 Tage je Karte, die jüngsten bleiben, auch nach dem Zusammenführen', () => {
    const day = (i: number) => dayKey(new Date(2026, 0, 1 + i, 12));
    let a: ApplyDone = {};
    let b: ApplyDone = {};
    for (let i = 0; i < 70; i++) a = setApplied(a, ID, day(i), true, i + 1);
    for (let i = 70; i < 80; i++) b = setApplied(b, ID, day(i), true, i + 1);
    expect(Object.keys(a[ID])).toHaveLength(APPLY_DAYS_KEEP);
    const m = mergeApplyDone(a, b)!;
    expect(Object.keys(m[ID])).toEqual(Array.from({ length: 60 }, (_, i) => day(20 + i)));
  });

  it('Zusammenführen: Vereinigung der Tage, vertauschbar und wiederholbar', () => {
    const a = setApplied(undefined, ID, D1, true, 100);
    const b = setApplied(setApplied(undefined, ID, D2, true, 200), 'k2', D1, true, 300);
    const m = mergeApplyDone(a, b)!;
    expect(isApplied(m, ID, D1) && isApplied(m, ID, D2) && isApplied(m, 'k2', D1)).toBe(true);
    expect(canon(mergeApplyDone(b, a))).toBe(canon(m));
    expect(canon(mergeApplyDone(m, m))).toBe(canon(m));
  });

  it('neueres Zurücknehmen gewinnt, ein älterer erledigter Stand bringt es nicht zurück', () => {
    const old = setApplied(undefined, ID, D1, true, 100);
    const undone = setApplied(old, ID, D1, false, 200);
    for (const m of [mergeApplyDone(old, undone), mergeApplyDone(undone, old)]) expect(isApplied(m, ID, D1)).toBe(false);
    const again = setApplied(undone, ID, D1, true, 300);
    expect(isApplied(mergeApplyDone(undone, again), ID, D1)).toBe(true);
  });

  it('gleicher Zeitpunkt: erledigt gewinnt, in jeder Reihenfolge', () => {
    const done: ApplyDone = { [ID]: { [D1]: { done: true, at: 100 } } };
    const open: ApplyDone = { [ID]: { [D1]: { done: false, at: 100 } } };
    for (const m of [mergeApplyDone(done, open), mergeApplyDone(open, done)]) expect(isApplied(m, ID, D1)).toBe(true);
  });

  it('Gegenstelle ohne Feld nach Zurücknehmen: der Eintrag bleibt lokal und geht wieder mit hoch', () => {
    const local = withMarks(setApplied(setApplied(undefined, ID, D1, true, 100), ID, D1, false, 200));
    const remote = toDoc(emptyState());
    const merged = mergeDocs(toDoc(local), remote);
    expect(merged.state.applyDone?.[ID][D1]).toEqual({ done: false, at: 200 });
    expect(applyDoc(local, merged).applyDone?.[ID][D1]).toEqual({ done: false, at: 200 });
    expect(canon(merged)).not.toBe(canon(remote));
  });

  it('im Sync-Dokument und zurück in den Zustand, auch mit Zurücknehmen', () => {
    const phone = withMarks(setApplied(undefined, ID, D1, true, 100));
    const laptop = applyDoc(emptyState(), toDoc(phone));
    expect(isApplied(laptop.applyDone, ID, D1)).toBe(true);
    const undone = { ...phone, applyDone: setApplied(phone.applyDone, ID, D1, false, 200) };
    expect(syncedChanged(phone, undone)).toBe(true);
    const back = applyDoc(laptop, mergeDocs(toDoc(laptop), toDoc(undone)));
    expect(isApplied(back.applyDone, ID, D1)).toBe(false);
  });

  it('alter Stand ohne Feld lädt und mischt unverändert', () => {
    const old = emptyState();
    expect(isApplied(old.applyDone, ID, D1)).toBe(false);
    expect('applyDone' in toDoc(old).state).toBe(false);
    expect('applyDone' in mergeDocs(emptyDoc(), emptyDoc()).state).toBe(false);
    const mine = withMarks(setApplied(undefined, ID, D1, true, 100));
    expect(isApplied(applyDoc(mine, toDoc(old)).applyDone, ID, D1)).toBe(true);
    expect(isApplied(applyDoc(old, toDoc(mine)).applyDone, ID, D1)).toBe(true);
  });

  it('Haken wandert bei neuer Moment-ID mit (Alias)', () => {
    const s = withMarks(setApplied(undefined, 'alt:1', D1, true, 100));
    const next = migrateState(s, { map: { 'alt:1': 'neu:2' }, byId: new Map() });
    expect(isApplied(next.applyDone, 'neu:2', D1)).toBe(true);
  });
});
