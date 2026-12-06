import { describe, expect, it } from 'vitest';
import { answer, cardDue, DAY_MS, isKnown, pickRecall, RECALL_EVERY, ReadClock, readMinMs, shiftDay, shuffleOrder, skipCard, wordCount, type LogLike, type RecallInfo, type RecallState } from '../src/moments/recall';

const T = 1_800_000_000_000;
const TODAY = '2027-01-15';
const VID: RecallInfo = { text: false, len: 30 };
const TXT: RecallInfo = { text: true, len: 0 };
const all = () => VID;
/** Logeintrag eines Videos, ganz gesehen */
const v = (id: string, day: string, extra: Partial<LogLike> = {}): LogLike => ({ id, day, ended: true, watched: 30, ...extra });

describe('Abrufkarte (Runde 1, Punkt 5)', () => {
  it('eine Karte nach je 10 gespielten Momenten', () => {
    expect(RECALL_EVERY).toBe(10);
    expect([0, 1, 4, 9, 10, 11].map(cardDue)).toEqual([false, false, false, false, true, true]);
  });
  it('erste Karte: jüngster Tag vor heute, am Tag der zuletzt geloggte, nur mit mindestens 80 %', () => {
    const log = [v('a', '2027-01-12'), v('b', '2027-01-14'), v('c', '2027-01-14'), v('d', '2027-01-14', { ended: false, watched: 23 }), v('e', '2027-01-14', { ended: false, watched: 24 })];
    expect(pickRecall({}, log, T, TODAY, all)).toEqual({ id: 'e', review: false });
    expect(pickRecall({}, log.slice(0, 4), T, TODAY, all)).toEqual({ id: 'c', review: false });
  });
  it('nie am selben Kalendertag: heute Gelesenes ist kein Kandidat, auch nicht, wenn es gestern schon gelesen war', () => {
    expect(pickRecall({}, [v('a', TODAY)], T, TODAY, all)).toBeNull();
    expect(pickRecall({}, [v('a', '2027-01-14'), v('a', TODAY)], T, TODAY, all)).toBeNull();
    expect(pickRecall({}, [v('a', '2027-01-14'), v('b', TODAY)], T, TODAY, all)).toEqual({ id: 'a', review: false });
    expect(pickRecall({}, [v('a', '2027-01-16')], T, TODAY, all)).toBeNull();
  });
  it('höchstens 7 Tage alt: der 8. Tag zurück zählt nicht', () => {
    expect(pickRecall({}, [v('a', '2027-01-08')], T, TODAY, all)).toEqual({ id: 'a', review: false });
    expect(pickRecall({}, [v('a', '2027-01-07')], T, TODAY, all)).toBeNull();
    expect(pickRecall({}, [v('a', '2026-12-31'), v('b', '2027-01-09')], T, '2027-01-02', all)).toEqual({ id: 'a', review: false });
  });
  it('Text zählt nur mit read, alte Text-Einträge ohne das Feld sind nie Kandidat', () => {
    const txt = (): RecallInfo => TXT;
    expect(pickRecall({}, [{ id: 't', day: '2027-01-14', ended: true, watched: 60 }], T, TODAY, txt)).toBeNull();
    expect(pickRecall({}, [{ id: 't', day: '2027-01-14', ended: false, watched: 2 }], T, TODAY, txt)).toBeNull();
    expect(pickRecall({}, [{ id: 't', day: '2027-01-14', ended: false, watched: 9, read: true }], T, TODAY, txt)).toEqual({ id: 't', review: false });
  });
  it('Video ohne bekannte Länge zählt nur mit Ende', () => {
    expect(pickRecall({}, [v('a', '2027-01-14', { ended: false, watched: 99 })], T, TODAY, () => ({ text: false, len: 0 }))).toBeNull();
    expect(pickRecall({}, [v('a', '2027-01-14')], T, TODAY, () => ({ text: false, len: 0 }))).toEqual({ id: 'a', review: false });
  });
  it('ohne Kandidat und ohne fällige Wiedervorlage keine Karte', () => {
    expect(pickRecall({}, [], T, TODAY, all)).toBeNull();
    expect(pickRecall({}, [v('a', '2027-01-14', { ended: false, watched: 3 })], T, TODAY, all)).toBeNull();
  });
  it('schon abgefragte Momente kommen nicht als neue Karte', () => {
    const r = answer({}, 'b', true, T);
    expect(pickRecall(r, [v('b', '2027-01-14')], T, TODAY, all)).toBeNull();
  });
  it('fällige Wiedervorlage hat Vorrang', () => {
    const r = answer({}, 'old', true, T - 8 * DAY_MS);
    const log = [v('new', '2027-01-14')];
    expect(pickRecall(r, log, T, TODAY, all)).toEqual({ id: 'old', review: true });
    expect(pickRecall(r, log, T, TODAY, (id) => (id !== 'old' ? VID : null))).toEqual({ id: 'new', review: false });
  });
  it('Abstände: Treffer 7 Tage, zweiter Treffer 21 Tage, dritter beendet', () => {
    let r: RecallState = answer({}, 'm', true, T);
    expect(r.m.due).toBe(T + 7 * DAY_MS);
    r = answer(r, 'm', true, T + 7 * DAY_MS);
    expect(r.m.due).toBe(T + 28 * DAY_MS);
    r = answer(r, 'm', true, T + 28 * DAY_MS);
    expect(r.m.due).toBeNull();
  });
  it('Fehler: nach 2 Tagen wieder, danach beginnt die Folge neu mit 7 und 21 Tagen', () => {
    let r = answer({}, 'm', false, T);
    expect(r.m.due).toBe(T + 2 * DAY_MS);
    expect(isKnown(r, 'm')).toBe(false);
    r = answer(r, 'm', true, T + 2 * DAY_MS);
    expect(isKnown(r, 'm')).toBe(true);
    expect(r.m.due).toBe(T + 9 * DAY_MS);
    r = answer(r, 'm', false, T + 9 * DAY_MS);
    expect(r.m.due).toBe(T + 11 * DAY_MS);
    r = answer(r, 'm', true, T + 11 * DAY_MS);
    r = answer(r, 'm', true, T + 18 * DAY_MS);
    expect(r.m.due).toBe(T + 39 * DAY_MS);
  });
  it('recallBoost (Core Digest): Treffer nach 4 Tagen, zweiter Treffer nach 14, dritter beendet, Fehler nach 1 Tag', () => {
    let r: RecallState = answer({}, 'm', true, T, true);
    expect(r.m.due).toBe(T + 4 * DAY_MS);
    r = answer(r, 'm', true, T + 4 * DAY_MS, true);
    expect(r.m.due).toBe(T + 18 * DAY_MS);
    r = answer(r, 'm', true, T + 18 * DAY_MS, true);
    expect(r.m.due).toBeNull();
    expect(answer({}, 'x', false, T, true).x.due).toBe(T + 1 * DAY_MS);
    // nach einem Fehler beginnt die Folge neu mit 4 und 14 Tagen
    const miss = answer(answer({}, 'y', true, T, true), 'y', false, T + 1, true);
    expect(answer(miss, 'y', true, T + 2, true).y.due).toBe(T + 2 + 4 * DAY_MS);
  });
  it('ohne recallBoost bleibt es bei 2, 7 und 21 Tagen', () => {
    expect(answer({}, 'a', false, T).a.due).toBe(T + 2 * DAY_MS);
    expect(answer({}, 'b', true, T, false).b.due).toBe(T + 7 * DAY_MS);
    const second = answer(answer({}, 'c', true, T), 'c', true, T + 7 * DAY_MS);
    expect(second.c.due).toBe(T + 28 * DAY_MS);
  });
  it('Momente ohne recall bekommen keine Karte, der nächste Kandidat mit recall rückt nach', () => {
    const has = new Set(['a', 'c']);
    const info = (id: string) => (has.has(id) ? VID : null);
    const log = [v('a', '2027-01-13'), v('b', '2027-01-14'), v('c', '2027-01-14', { ended: false, watched: 6 }), v('d', '2027-01-14')];
    expect(pickRecall({}, log, T, TODAY, info)).toEqual({ id: 'a', review: false });
    expect(pickRecall({}, log, T, TODAY, () => null)).toBeNull();
    const due = answer({}, 'b', false, T - 3 * DAY_MS);
    expect(pickRecall(due, [], T, TODAY, info)).toBeNull();
  });
  it('Antwortreihenfolge: Permutation von 0 bis 2, bei festem Zufall gleich, alle 6 Reihenfolgen möglich', () => {
    const seen = new Set<string>();
    let a = 1;
    const rng = () => ((a = (a * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 300; i++) {
      const o = shuffleOrder(3, rng);
      expect([...o].sort()).toEqual([0, 1, 2]);
      seen.add(o.join());
    }
    expect(seen.size).toBe(6);
    expect(shuffleOrder(3, () => 0)).toEqual(shuffleOrder(3, () => 0));
  });

  describe('Wegwischen (Runde 34)', () => {
    it('Erstkarte weggewischt: Wiedervorlage für morgen, nicht verworfen, ohne Ergebnis', () => {
      const r = skipCard({}, 'm', T);
      expect(r.m).toEqual({ id: 'm', due: T + DAY_MS, results: [] });
      expect(isKnown(r, 'm')).toBe(false);
    });
    it('heute nicht wieder, morgen fällig (24 Stunden, nie am selben Kalendertag)', () => {
      const r = skipCard({}, 'm', T);
      expect(pickRecall(r, [], T, TODAY, all)).toBeNull();
      expect(pickRecall(r, [], T + DAY_MS - 1, TODAY, all)).toBeNull();
      expect(pickRecall(r, [], T + DAY_MS, TODAY, all)).toEqual({ id: 'm', review: false });
      // auch als frische Karte nicht noch einmal am selben Tag
      expect(pickRecall(r, [v('m', '2027-01-14')], T + 1000, TODAY, all)).toBeNull();
    });
    it('Lernstufe bleibt: Ergebnisse unverändert, spätere Fälligkeit wird nicht vorgezogen', () => {
      const learned = answer(answer({}, 'm', true, T - 7 * DAY_MS), 'm', true, T);
      expect(learned.m.due).toBe(T + 21 * DAY_MS);
      // fällig gewordene Wiedervorlage (Treffer vor 7 Tagen) weggewischt
      const due = answer({}, 'x', true, T - 7 * DAY_MS);
      const r = skipCard(due, 'x', T);
      expect(r.x.results).toEqual(due.x.results);
      expect(r.x.due).toBe(T + DAY_MS);
      expect(pickRecall(r, [], T, TODAY, all)).toBeNull();
      expect(pickRecall(r, [], T + DAY_MS, TODAY, all)).toEqual({ id: 'x', review: true });
      // nach dem Wegwischen und einer Antwort morgen gelten die alten Abstände weiter
      expect(answer(r, 'x', true, T + DAY_MS).x.due).toBe(T + DAY_MS + 21 * DAY_MS);
      expect(skipCard(learned, 'm', T).m.due).toBe(T + 21 * DAY_MS);
    });
  });
});

describe('Lesezeit und Hilfen (Runde 67)', () => {
  it('readMinMs: Wortzahl mal 125 ms, mindestens 4000, höchstens 20000', () => {
    expect(readMinMs(0)).toBe(4000);
    expect(readMinMs(10)).toBe(4000);
    expect(readMinMs(32)).toBe(4000);
    expect(readMinMs(33)).toBe(4125);
    expect(readMinMs(80)).toBe(10_000);
    expect(readMinMs(160)).toBe(20_000);
    expect(readMinMs(900)).toBe(20_000);
  });
  it('wordCount zählt durch Leerraum getrennte Wörter', () => {
    expect(wordCount('')).toBe(0);
    expect(wordCount('  ')).toBe(0);
    expect(wordCount('Ein kurzer\nSatz  hier.')).toBe(4);
    expect(wordCount('هذا نص قصير للاختبار')).toBe(4);
  });
  it('ReadClock zählt nur laufende Zeit, Pausen nicht, ein anderer Moment beginnt bei null', () => {
    const c = new ReadClock();
    c.set('a', true, 1000);
    expect(c.ms('a', 3000)).toBe(2000);
    c.set('a', false, 3000);
    expect(c.ms('a', 9000)).toBe(2000);
    c.set('a', true, 10_000);
    expect(c.ms('a', 11_500)).toBe(3500);
    expect(c.ms('b', 11_500)).toBe(0);
    c.set('b', true, 12_000);
    expect(c.ms('b', 12_500)).toBe(500);
    expect(c.ms('a', 12_500)).toBe(0);
  });
  it('shiftDay rechnet Kalendertage über Monats- und Jahresgrenzen', () => {
    expect(shiftDay('2027-01-02', -7)).toBe('2026-12-26');
    expect(shiftDay('2027-03-01', -1)).toBe('2027-02-28');
    expect(shiftDay('2028-03-01', -1)).toBe('2028-02-29');
  });
});
