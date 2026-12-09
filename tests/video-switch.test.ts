import { describe, expect, it } from 'vitest';
import { DEADLINE_MS, hlsBehindYt, neighborCall, PRELOAD_EARLY_MS, SWITCH_MS, SWITCH_STREAM_MS, switchCall, type ActiveObs, type NeighborObs } from '../src/moments/neighborGate';
import { ambientPeak, AMBIENT_MAX } from '../src/lib/ambientCap';

const act = (o: Partial<ActiveObs> = {}): ActiveObs => ({ playedBefore: false, playing: false, playingMs: 0, waitingMs: 0, rs: 0, ahead: 0, userPaused: false, sinceMs: 0, ...o });
const nb = (o: Partial<NeighborObs> = {}): NeighborObs => ({ rank: 1, started: false, canplay: false, prevCanplay: true, prevStartedMs: 0, ...o });

describe('Runde 41: Video wartet nicht auf nie startende Momente (switchCall)', () => {
  const base = { waitedMs: SWITCH_MS, playedBefore: false, userPaused: false, ready1: true, ready2: false };
  it('nach 3 s ohne Bild und bereitem nächsten Moment: wechseln auf next+1', () => {
    expect(switchCall(base)).toEqual({ call: 'go', offset: 1 });
  });
  it('unter 3 s nichts', () => {
    expect(switchCall({ ...base, waitedMs: SWITCH_MS - 1 })).toEqual({ call: 'none' });
  });
  it('der nächste hat Vorrang, ist nur der übernächste bereit, geht es auf next+2', () => {
    expect(switchCall({ ...base, ready1: true, ready2: true })).toEqual({ call: 'go', offset: 1 });
    expect(switchCall({ ...base, ready1: false, ready2: true })).toEqual({ call: 'go', offset: 2 });
  });
  it('kein Nachbar bereit: Meldung, kein Wechsel', () => {
    expect(switchCall({ ...base, ready1: false })).toEqual({ call: 'no-ready' });
  });
  it('ein Moment, der schon gespielt hat (Stockung mitten im Spiel), und ein vom Nutzer angehaltener bleiben stehen', () => {
    expect(switchCall({ ...base, playedBefore: true })).toEqual({ call: 'none' });
    expect(switchCall({ ...base, userPaused: true })).toEqual({ call: 'none' });
  });
  it('Schalter aus: nie ein Wechsel', () => {
    expect(switchCall({ ...base, enabled: false })).toEqual({ call: 'none' });
  });
  it('die Grenze ist die Messgröße des Nutzers: 3 s', () => {
    expect(SWITCH_MS).toBe(3000);
  });
});

describe('Runde 41: Vorladen nach 3 s statt 6 s, auch im schwachen Netz', () => {
  it('Frist deadlineMs: der nächste Nachbar lädt bei hängendem aktivem Moment nach 3 s', () => {
    expect(neighborCall(act({ sinceMs: 2999, deadlineMs: SWITCH_MS }), nb())).toEqual({ call: 'defer' });
    expect(neighborCall(act({ sinceMs: 3000, deadlineMs: SWITCH_MS }), nb())).toEqual({ call: 'start', why: 'deadline' });
  });
  it('ohne deadlineMs bleibt alles wie in Runde 40: 6 s, im schwachen Netz keine Frist', () => {
    expect(neighborCall(act({ sinceMs: 3000 }), nb())).toEqual({ call: 'defer' });
    expect(neighborCall(act({ sinceMs: DEADLINE_MS }), nb())).toEqual({ call: 'start', why: 'deadline' });
    expect(neighborCall(act({ sinceMs: 20_000, weak: true }), nb())).toEqual({ call: 'defer' });
  });
  it('schwaches Netz mit Frist: nur der nächste Nachbar (Rang 1), der übernächste wartet weiter', () => {
    expect(neighborCall(act({ sinceMs: 3000, weak: true, deadlineMs: SWITCH_MS }), nb())).toEqual({ call: 'start', why: 'deadline' });
    expect(neighborCall(act({ sinceMs: 9000, weak: true, deadlineMs: SWITCH_MS }), nb({ rank: 2, prevCanplay: true }))).toEqual({ call: 'defer' });
  });
  it('die Frist gilt nur, solange der aktive Moment nie gespielt hat, und nie bei einer Stockung', () => {
    expect(neighborCall(act({ sinceMs: 9000, playedBefore: true, deadlineMs: SWITCH_MS }), nb())).toEqual({ call: 'defer' });
    expect(neighborCall(act({ sinceMs: 9000, playedBefore: true, waitingMs: 800, deadlineMs: SWITCH_MS }), nb({ started: true }))).toEqual({ call: 'pause' });
  });
});

describe('Runde 41: HLS hinter YouTube lädt im schwachen Netz mit (hlsBehindYt)', () => {
  const o = { weak: true, rank: 2 as const, rank1IsYoutube: true, selfIsHls: true };
  it('nur im schwachen Netz, nur Rang 2, nur hinter YouTube, nur für HLS', () => {
    expect(hlsBehindYt(o)).toBe(true);
    expect(hlsBehindYt({ ...o, weak: false })).toBe(false);
    expect(hlsBehindYt({ ...o, rank: 1 })).toBe(false);
    expect(hlsBehindYt({ ...o, rank1IsYoutube: false })).toBe(false);
    expect(hlsBehindYt({ ...o, selfIsHls: false })).toBe(false);
    expect(hlsBehindYt({ ...o, enabled: false })).toBe(false);
  });
  it('als Rang 1 behandelt startet er nach 3 s Hängen des aktiven YouTube-Moments, sonst erst nach 3 s stabilem Spiel', () => {
    expect(neighborCall(act({ sinceMs: 3000, weak: true, deadlineMs: SWITCH_MS }), nb({ rank: 1 }))).toEqual({ call: 'start', why: 'deadline' });
    expect(neighborCall(act({ sinceMs: 1000, weak: true, playing: true, playingMs: 3000, playedBefore: true, deadlineMs: SWITCH_MS }), nb({ rank: 1 }))).toEqual({ call: 'start', why: 'stable' });
  });
});

describe('Runde 41: Ambient kann keinen hellen Schleier mehr ergeben', () => {
  it('ohne Deckelung ergibt ein weißes Bild genau das Grau vom Gerät (89, 91, 94)', () => {
    expect([10, 14, 18].map((c) => ambientPeak(c, 0.32, 255))).toEqual([88, 91, 94]);
  });
  it('mit Deckelung bleibt die hellste mögliche Stelle unter 45 je Kanal', () => {
    const peak = [10, 14, 18].map((c) => ambientPeak(c));
    expect(Math.max(...peak)).toBeLessThan(45);
    expect(AMBIENT_MAX).toBe(96);
  });
});

describe('Runde 65: Stream ohne erstes Bild, Vorladen nach 1 s und Wechsel nach 2,5 s (YouTube bleibt bei 3 s)', () => {
  const base = { waitedMs: SWITCH_STREAM_MS, playedBefore: false, userPaused: false, ready1: true, ready2: false };
  it('Messgrößen: Vorladen 1 s, Wechsel eines Streams nicht unter 2 s, YouTube unverändert 3 s', () => {
    expect(PRELOAD_EARLY_MS).toBe(1000);
    expect(SWITCH_STREAM_MS).toBeGreaterThanOrEqual(2000);
    expect(SWITCH_STREAM_MS).toBeLessThan(SWITCH_MS);
    expect(SWITCH_MS).toBe(3000);
  });
  it('Stream: nach 1 s ohne Bild lädt der nächste Nachbar, davor nicht', () => {
    expect(neighborCall(act({ sinceMs: PRELOAD_EARLY_MS - 1, deadlineMs: PRELOAD_EARLY_MS }), nb())).toEqual({ call: 'defer' });
    expect(neighborCall(act({ sinceMs: PRELOAD_EARLY_MS, deadlineMs: PRELOAD_EARLY_MS }), nb())).toEqual({ call: 'start', why: 'deadline' });
  });
  it('H1: im schwachen Netz kein Vorladen vor 3 s, im guten Netz ab 1 s', () => {
    const w = (ms: number) => neighborCall(act({ sinceMs: ms, deadlineMs: PRELOAD_EARLY_MS, weak: true }), nb());
    expect(w(PRELOAD_EARLY_MS)).toEqual({ call: 'defer' });
    expect(w(SWITCH_MS - 1)).toEqual({ call: 'defer' });
    expect(w(SWITCH_MS)).toEqual({ call: 'start', why: 'deadline' });
    expect(neighborCall(act({ sinceMs: PRELOAD_EARLY_MS, deadlineMs: PRELOAD_EARLY_MS, weak: false }), nb())).toEqual({ call: 'start', why: 'deadline' });
  });
  it('Stream: ein Moment, der schon ein Bild hatte, bekommt die frühe Frist nicht (kein Nachbar-Ladevorgang mitten im Spiel)', () => {
    expect(neighborCall(act({ sinceMs: 1500, deadlineMs: PRELOAD_EARLY_MS, playedBefore: true, playing: true, playingMs: 100, rs: 3, ahead: 1 }), nb())).toEqual({ call: 'defer' });
  });
  it('Stream: Wechsel ab 2,5 s mit bereitem Nachbarn, 2,4 s nicht', () => {
    expect(switchCall({ ...base, stream: true })).toEqual({ call: 'go', offset: 1 });
    expect(switchCall({ ...base, stream: true, waitedMs: SWITCH_STREAM_MS - 1 })).toEqual({ call: 'none' });
  });
  it('YouTube (ohne stream): Wechsel erst ab 3 s wie bisher', () => {
    expect(switchCall({ ...base })).toEqual({ call: 'none' });
    expect(switchCall({ ...base, waitedMs: SWITCH_MS })).toEqual({ call: 'go', offset: 1 });
  });
  it('angehalten oder schon gespielt: auch ab 2,5 s kein Wechsel', () => {
    expect(switchCall({ ...base, stream: true, playedBefore: true })).toEqual({ call: 'none' });
    expect(switchCall({ ...base, stream: true, userPaused: true })).toEqual({ call: 'none' });
  });
});

describe('Runde 73: ein angetippter Moment wird nie ersetzt (switchCall, tapped)', () => {
  const rest = { playedBefore: false, userPaused: false, ready1: true, ready2: false, stream: false };
  it('Tipp auf diesen Moment, 6839 ms und auch 60 s, Nachbar bereit: kein Wechsel', () => {
    expect(switchCall({ ...rest, waitedMs: 6839, tapped: true })).toEqual({ call: 'none' });
    expect(switchCall({ ...rest, waitedMs: 60_000, tapped: true })).toEqual({ call: 'none' });
    expect(switchCall({ ...rest, waitedMs: 60_000, tapped: true, stream: true })).toEqual({ call: 'none' });
  });
  it('Tipp nur auf einen früheren Moment (tapped false): Wechsel wie bisher', () => {
    expect(switchCall({ ...rest, waitedMs: 6839, tapped: false })).toEqual({ call: 'go', offset: 1 });
  });
  it('ohne Tipp, 6839 ms, Nachbar bereit: Wechsel wie bisher', () => {
    expect(switchCall({ ...rest, waitedMs: 6839 })).toEqual({ call: 'go', offset: 1 });
  });
});
