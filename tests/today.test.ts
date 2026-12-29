import { describe, expect, it } from 'vitest';
import type { Area } from '../src/types';
import { emptyState } from '../src/lib/state';
import type { Moment } from '../src/moments/types';
import { applyToggled, logState, saveToggled, seenState } from '../src/today/book';
import { bootDecision, MAX_STRIKES } from '../src/today/guard';
import { dwellMs, dwellStep, newDwell, seenMinMs, type Dwell } from '../src/today/read';
import { layoutFrom, stripLayout } from '../src/today/layout';
import { arrange, buildPlan, cardText, dateLabel, durationLabel, hasApply, longestRun, msToMidnight, parsePlan, pickText, planFor, readMinutes, type PickInput } from '../src/today/pick';

// Runde 111: Auswahl des Tages für das Tagesblatt. Nur erfundene Testtexte.
const mk = (i: number, area: Area, extra: Partial<Moment> = {}): Moment => ({
  id: `t${i}`, videoId: `txt-${i}`, start: 0, end: 90, channel: `c${i}`, videoTitle: `v${i}`, area, topic: `topic${i}`, hook: `Hook ${i}`, kind: 'regel', createdAt: '2026-01-01T00:00:00Z', form: 'text', excerpt: `Invented text ${i}.`, ...extra,
});
const tk = (i: number, area: Area = 'body') => mk(i, area, { kind: 'takeaway', quote: 'A test quote.', apply: 'Do a test.', origin: 'Test entry' });
const AREAS: Area[] = ['brain', 'body', 'beat'];
const POOL = Array.from({ length: 15 }, (_, i) => mk(i, AREAS[i % 3]));

const seq = () => {
  let a = 7;
  return () => (a = (a * 16807) % 2147483647) / 2147483647;
};
const input = (pool: Moment[], seen: Record<string, number> = {}): PickInput => ({
  pool,
  prefs: { areaShares: { brain: 1 / 3, body: 1 / 3, beat: 1 / 3 }, weights: { area: {}, channel: {}, topic: {} }, seen, mutedChannels: {}, now: Date.parse('2026-12-29T08:00:00Z') },
  history: [],
  firstOfDay: true,
  rng: seq(),
});

describe('today: Auswahl', () => {
  it('fünf Textkarten, nur Text, keine gesehenen', () => {
    const seen = { t0: 1, t1: 1, t2: 1 };
    const audio = mk(99, 'beat', { form: 'audio', audio: true });
    const out = pickText(input([...POOL, audio], seen));
    expect(out).toHaveLength(5);
    expect(out.every((m) => m.form === 'text' && !(m.id in seen))).toBe(true);
  });
  it('weniger als fünf: nimmt weniger, nichts Neues: leer', () => {
    expect(pickText(input(POOL.slice(0, 3)))).toHaveLength(3);
    expect(pickText(input(POOL.slice(0, 3), { t0: 1, t1: 1, t2: 1 }))).toEqual([]);
  });
  it('höchstens zwei eines Bereichs hintereinander', () => {
    const pool = [...Array.from({ length: 8 }, (_, i) => mk(i, 'brain')), mk(20, 'body'), mk(21, 'beat')];
    const out = pickText(input(pool));
    expect(out).toHaveLength(5);
    expect(longestRun(out)).toBeLessThanOrEqual(2);
    expect(arrange([mk(1, 'brain'), mk(2, 'brain'), mk(3, 'brain'), mk(4, 'body')], 4)?.map((m) => m.id)).toEqual(['t1', 't2', 't4', 't3']);
  });
  it('gibt es nur einen Bereich, bleiben es trotzdem fünf', () => {
    expect(pickText(input(Array.from({ length: 8 }, (_, i) => mk(i, 'brain'))))).toHaveLength(5);
  });
  it('mindestens eine Takeaway-Karte mit Apply today, wenn es eine ungesehene gibt', () => {
    const pool = [...Array.from({ length: 40 }, (_, i) => mk(i, AREAS[i % 3])), tk(100)];
    for (let s = 0; s < 5; s++) expect(pickText(input(pool)).filter(hasApply)).toHaveLength(1);
    expect(pickText(input(pool, { t100: 1 })).some(hasApply)).toBe(false);
  });
  it('For later: bis zu zwei Audio und ein Video', () => {
    const pool = [...POOL, ...[1, 2, 3].map((i) => mk(50 + i, 'brain', { form: 'audio', audio: true })), mk(60, 'body', { form: 'video' }), mk(61, 'beat', { form: undefined })];
    const p = buildPlan('2026-12-29', input(pool));
    expect(p.audio).toHaveLength(2);
    expect(p.video).toHaveLength(1);
  });
});

describe('today: Plan des Tages', () => {
  it('stabil für den Tag, auch wenn Karten inzwischen gesehen sind', () => {
    const first = planFor(null, '2026-12-29', input(POOL));
    const stored = parsePlan(JSON.stringify({ ...first, page: 3 }));
    const again = planFor(stored, '2026-12-29', input(POOL, Object.fromEntries(first.text.map((id) => [id, 1]))));
    expect(again.text).toEqual(first.text);
    expect(again.page).toBe(3);
  });
  it('am nächsten Tag neu, ohne Gesehenes', () => {
    const first = planFor(null, '2026-12-29', input(POOL));
    const seen = Object.fromEntries(first.text.map((id) => [id, 1]));
    const next = planFor(first, '2026-12-30', input(POOL, seen));
    expect(next.day).toBe('2026-12-30');
    expect(next.text.some((id) => first.text.includes(id))).toBe(false);
    expect(next.page).toBe(0);
  });
  it('Karten, die nicht mehr im Pool sind, fallen weg, sind alle weg, wird neu gewählt', () => {
    const first = planFor(null, '2026-12-29', input(POOL));
    const rest = POOL.filter((m) => m.id !== first.text[0]);
    expect(planFor(first, '2026-12-29', input(rest)).text).toEqual(first.text.slice(1));
    expect(planFor({ ...first, text: ['gone'] }, '2026-12-29', input(POOL)).text).toHaveLength(5);
  });
  it('kaputte Ablage gilt als nicht vorhanden', () => {
    expect(parsePlan('{')).toBeNull();
    expect(parsePlan('{"day":"x","text":[1]}')).toBeNull();
    expect(parsePlan(null)).toBeNull();
  });
});

describe('today: Helfer', () => {
  it('Text der Karte: Takeaway nur das Zitat, ohne Text der Hook', () => {
    expect(cardText(tk(1))).toBe('A test quote.');
    expect(cardText(mk(1, 'brain', { excerpt: '' }))).toBe('Hook 1');
  });
  it('Zeiten und Datum', () => {
    expect(readMinutes([mk(1, 'brain')])).toBe(1);
    expect(readMinutes([mk(1, 'brain', { excerpt: 'word '.repeat(800) })])).toBe(4);
    expect(durationLabel({ start: 0, end: 45 })).toBe('45 s');
    expect(durationLabel({ start: 10, end: 200 })).toBe('3 min');
    expect(dateLabel(new Date(2026, 11, 29, 8))).toBe('Tue, Dec 29');
  });
  it('Layout: Standard ist classic, die Adresse geht vor', () => {
    expect(layoutFrom('', null)).toBe('classic');
    expect(layoutFrom('', 'today')).toBe('today');
    expect(layoutFrom('?layout=classic', 'today')).toBe('classic');
    expect(layoutFrom('?layout=today', null)).toBe('today');
    expect(layoutFrom('?layout=other', 'x')).toBe('classic');
  });
  it('?layout= fällt aus der Adresse, der Rest bleibt', () => {
    expect(stripLayout('?layout=today')).toBe('');
    expect(stripLayout('?now=2026-10-23&layout=classic&seed=3')).toBe('?now=2026-10-23&seed=3');
  });
  it('Zeit bis Mitternacht', () => {
    expect(msToMidnight(new Date(2026, 11, 31, 23, 59, 30))).toBe(30_000);
  });
});

describe('today: Buchungen', () => {
  const at = new Date('2026-12-29T08:00:00');
  const m = mk(1, 'brain');
  it('gesehen: momentSeen, Tageszahl, nur einmal', () => {
    const a = seenState(emptyState(), m, '2026-12-29', at);
    expect(a.momentSeen.t1).toBeGreaterThan(0);
    expect(a.dayCount?.['2026-12-29'].seen).toBe(1);
    expect(seenState(a, m, '2026-12-29', at)).toBe(a);
  });
  it('merken und zurücknehmen, Apply abhaken', () => {
    const a = saveToggled(emptyState(), m, '2026-12-29', at);
    expect(a.savedMoments.t1.stub?.id).toBe('t1');
    expect(saveToggled(a, m, '2026-12-29', at).savedMoments).toEqual({});
    const b = applyToggled(emptyState(), 't1', '2026-12-29');
    expect(b.applyDone?.t1['2026-12-29'].done).toBe(true);
    expect(applyToggled(b, 't1', '2026-12-29').applyDone?.t1['2026-12-29'].done).toBe(false);
  });
});

describe('today: Lesezeit bis "gesehen"', () => {
  /** Folge von [sichtbare Karte oder null, Zeitpunkt] */
  const run = (steps: [string | null, number][]): Dwell => steps.reduce((d, [id, t]) => dwellStep(d, id, t), newDwell());
  const seen = (d: Dwell, id: string, words = 10, now = 1e9) => dwellMs(d, id, now) >= seenMinMs(words);

  it('mindestens 4 s, 40 Prozent der Lesezeit, höchstens 20 s', () => {
    expect(seenMinMs(0)).toBe(4000);
    expect(seenMinMs(33)).toBe(4000);
    expect(seenMinMs(100)).toBe(12_000);
    expect(seenMinMs(167)).toBe(20_000);
    expect(seenMinMs(5000)).toBe(20_000);
  });
  it('schnelles Next bucht nichts', () => {
    const d = run([['a', 0], ['b', 200], ['c', 400], ['d', 600], ['e', 800], [null, 1000]]);
    expect(['a', 'b', 'c', 'd', 'e'].filter((id) => seen(d, id))).toEqual([]);
  });
  it('genau an der Schwelle', () => {
    expect(seen(run([['a', 0], [null, 3999]]), 'a')).toBe(false);
    expect(seen(run([['a', 0], [null, 4000]]), 'a')).toBe(true);
    expect(seen(run([['a', 0]]), 'a', 10, 4000)).toBe(true);
  });
  it('mehrere Besuche zählen zusammen', () => {
    const d = run([['a', 0], ['b', 2500], ['a', 9000], [null, 10_500]]);
    expect(dwellMs(d, 'a', 1e9)).toBe(4000);
    expect(seen(d, 'a')).toBe(true);
    expect(dwellMs(d, 'b', 1e9)).toBe(6500);
  });
  it('verdeckt zählt nicht', () => {
    const d = run([['a', 0], [null, 1000], ['a', 600_000], [null, 601_000]]);
    expect(dwellMs(d, 'a', 1e9)).toBe(2000);
    expect(seen(d, 'a')).toBe(false);
  });
});

describe('today: Schutz beim Start', () => {
  it('zwei Starts ohne Erfolg, der dritte geht nach Classic', () => {
    let n = 0;
    for (let i = 0; i < MAX_STRIKES; i++) {
      const b = bootDecision(n);
      expect(b.classic).toBe(false);
      n = b.strikes;
    }
    expect(bootDecision(n)).toEqual({ classic: true, strikes: 0 });
  });
  it('nach einem Erfolg (Zähler 0) beginnt es von vorn', () => {
    expect(bootDecision(0)).toEqual({ classic: false, strikes: 1 });
  });
});

describe('today: Leselog', () => {
  const m = { id: 't1' };
  it('gleiche Form wie im Feed: ein Eintrag je Tag, read bleibt, watched wächst nur', () => {
    const a = logState(emptyState(), m, '2026-12-29', 4, false);
    expect(a.momentLog).toEqual([{ id: 't1', day: '2026-12-29', ended: false, watched: 4 }]);
    const b = logState(a, m, '2026-12-29', 9, true);
    expect(b.momentLog).toEqual([{ id: 't1', day: '2026-12-29', ended: false, watched: 9, read: true }]);
    expect(logState(b, m, '2026-12-29', 5, false)).toBe(b);
    expect(logState(b, m, '2026-12-30', 5, true).momentLog).toHaveLength(2);
  });
});
