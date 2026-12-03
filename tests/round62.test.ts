// Runde 62: Welche Titelbilder werden vorgeladen (coverAheadPlan)
import { describe, expect, it } from 'vitest';
import { coverAheadPlan } from '../src/moments/coverAhead';

interface M { id: string; audio: boolean; thumb: string }
const BIG = (n: number) => `https://i1.sndcdn.com/artworks-r62-${n}-original.jpg`;
const SMALL = (n: number) => `https://i1.sndcdn.com/artworks-r62-${n}-t500x500.jpg`;
const OTHER = (n: number) => `https://img.example.test/r62-${n}.jpg`;
const mk = (n: number, o: Partial<M> = {}): M => ({ id: `m${n}`, audio: true, thumb: BIG(n), ...o });
const q = (n = 9, f: (i: number) => Partial<M> = () => ({})) => Array.from({ length: n }, (_, i) => mk(i, f(i)));
const plan = (queue: M[], idx: number, o: { weak?: boolean; ready?: number[]; window?: number } = {}) =>
  coverAheadPlan(queue, idx, {
    weak: !!o.weak,
    window: o.window ?? 6,
    poolReady: (m) => (o.ready ?? []).includes(Number(m.id.slice(1))),
    isAudio: (m) => m.audio,
    url: (m) => m.thumb,
  });

describe('coverAheadPlan', () => {
  it('nur idx+1, wenn nichts bereit und das Netz schwach ist', () => {
    expect(plan(q(), 0, { weak: true })).toEqual([{ id: 'm1', url: SMALL(1) }]);
  });
  it('idx+1 und idx+2 bei kleiner Variante und gutem Netz', () => {
    expect(plan(q(), 0)).toEqual([{ id: 'm1', url: SMALL(1) }, { id: 'm2', url: SMALL(2) }]);
  });
  it('idx+2 ohne kleine Variante wird nicht geladen, wenn nicht bereit', () => {
    const r = plan(q(9, (i) => (i === 2 ? { thumb: OTHER(2) } : {})), 0);
    expect(r.map((x) => x.id)).toEqual(['m1']);
  });
  it('idx+2 ohne kleine Variante wird geladen, wenn bereit (Originaladresse)', () => {
    const r = plan(q(9, (i) => (i === 2 ? { thumb: OTHER(2) } : {})), 0, { ready: [2], weak: true });
    expect(r).toEqual([{ id: 'm1', url: SMALL(1) }, { id: 'm2', url: OTHER(2) }]);
  });
  it('bereite Momente an idx+3 und idx+5 werden auch bei schwachem Netz geladen, wenn es kleine Varianten gibt', () => {
    const r = plan(q(), 0, { weak: true, ready: [3, 5] });
    expect(r.map((x) => x.id)).toEqual(['m1', 'm3', 'm5']);
  });
  it('schwaches Netz: nur der erste bereite Moment ohne Bedingung, weitere nur mit kleiner Variante', () => {
    const other = (i: number) => (i === 3 || i === 5 ? { thumb: OTHER(i) } : {});
    const r = plan(q(9, other), 0, { weak: true, ready: [3, 4, 5] });
    expect(r.map((x) => x.id)).toEqual(['m1', 'm3', 'm4']);
    expect(r[1].url).toBe(OTHER(3));
    // ohne schwaches Netz alle bereiten
    expect(plan(q(9, other), 0, { ready: [3, 4, 5] }).map((x) => x.id)).toEqual(['m1', 'm3', 'm4', 'm5', 'm2']);
  });
  it('nicht bereite Momente im Fenster werden nicht geladen', () => {
    const r = plan(q(), 0, { weak: true, ready: [4] });
    expect(r.map((x) => x.id)).toEqual(['m1', 'm4']);
  });
  it('der erste bereite Moment hinter dem Fenster wird geladen, weitere dahinter nicht', () => {
    const r = plan(q(12), 0, { weak: true, ready: [7, 8] });
    expect(r.map((x) => x.id)).toEqual(['m1', 'm7']);
    expect(plan(q(12), 2, { weak: true, ready: [9, 10] }).map((x) => x.id)).toEqual(['m3', 'm9']);
  });
  it('bereiter Moment im Fenster plus bereiter dahinter: nur der erste zählt hinter dem Fenster nicht doppelt', () => {
    const r = plan(q(12), 0, { weak: true, ready: [6, 9] });
    expect(r.map((x) => x.id)).toEqual(['m1', 'm6']);
  });
  it('Fenster folgt dem Parameter', () => {
    expect(plan(q(12), 0, { weak: true, ready: [3, 4], window: 3 }).map((x) => x.id)).toEqual(['m1', 'm3']);
    expect(plan(q(12), 0, { weak: true, ready: [5], window: 3 }).map((x) => x.id)).toEqual(['m1', 'm5']);
  });
  it('Nicht-Audio und Momente ohne Adresse werden übersprungen', () => {
    const r = plan(q(9, (i) => (i === 1 ? { audio: false } : i === 3 ? { thumb: '' } : {})), 0, { ready: [1, 3, 4, 5] });
    // m1 Nicht-Audio, m3 ohne Adresse, m2 ohne Bereitschaft, aber mit kleiner Variante und gutem Netz
    expect(r.map((x) => x.id)).toEqual(['m4', 'm5', 'm2']);
  });
  it('keine Dopplung, Reihenfolge: idx+1, bereite in Warteschlangen-Reihenfolge, dann idx+2', () => {
    const r = plan(q(), 0, { ready: [1, 2, 4] });
    expect(r.map((x) => x.id)).toEqual(['m1', 'm2', 'm4']);
    const r2 = plan(q(), 0, { ready: [5, 3] });
    expect(r2.map((x) => x.id)).toEqual(['m1', 'm3', 'm5', 'm2']);
    expect(new Set(r2.map((x) => x.id)).size).toBe(r2.length);
  });
  it('Warteschlange endet früh: kein Fehler', () => {
    expect(plan(q(2), 0)).toEqual([{ id: 'm1', url: SMALL(1) }]);
    expect(plan(q(1), 0)).toEqual([]);
  });
});
