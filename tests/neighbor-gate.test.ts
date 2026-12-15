// Runde 15: Vorrang für den aktiven Stream-Moment. Wann darf welcher Nachbar laden, wann wird angehalten, Frist, Erholung, kein doppeltes Laden.
import { describe, expect, it } from 'vitest';
import { gateBudget, gateCounts, START_TOTAL_MS, gateStrikes, gateWhy, GATE_OFF_AFTER, START_AHEAD_S, START_GATE_MAX_MS, startGateCall, aheadOf, DEADLINE_MS, needsYtBeforeStart, START_NO_YT_WAIT, YT_START_WAIT_MS, isStable, isStalled, neighborCall, recoverCall, skipsReload, youtubeObs, STABLE_PLAYING_MS, type ActiveObs, type NeighborObs } from '../src/moments/neighborGate';

const act = (o: Partial<ActiveObs> = {}): ActiveObs => ({ playedBefore: false, playing: false, playingMs: 0, waitingMs: 0, rs: 0, ahead: 0, userPaused: false, sinceMs: 0, ...o });
const nb = (o: Partial<NeighborObs> = {}): NeighborObs => ({ rank: 1, started: false, canplay: false, prevCanplay: true, prevStartedMs: 0, ...o });

describe('isStable', () => {
  it('spielt seit 2 s ohne waiting', () => {
    expect(isStable(act({ playing: true, playingMs: 2000 }))).toBe(true);
    expect(isStable(act({ playing: true, playingMs: 1999 }))).toBe(false);
    expect(isStable(act({ playing: true, playingMs: 5000, waitingMs: 10 }))).toBe(false);
  });
  it('readyState 4 mit mindestens 8 s Puffer', () => {
    expect(isStable(act({ rs: 4, ahead: 8 }))).toBe(true);
    expect(isStable(act({ rs: 4, ahead: 7.9 }))).toBe(false);
    expect(isStable(act({ rs: 3, ahead: 30 }))).toBe(false);
  });
});

describe('neighborCall', () => {
  it('Ablauf aus der Diagnose: aktiver Moment startet mit rs=3, kein Nachbar lädt, bis er stabil ist', () => {
    // 16:22:29.2 canplay rs=3, play ok, Stockungen nach 0,1 s
    const steps: ActiveObs[] = [
      act({ sinceMs: 0 }),
      act({ sinceMs: 2000, rs: 3, playing: true, playingMs: 50, playedBefore: true, ahead: 1.2 }),
      act({ sinceMs: 2100, rs: 2, waitingMs: 80, playedBefore: true, ahead: 0.1 }),
      act({ sinceMs: 4000, rs: 3, playing: true, playingMs: 900, playedBefore: true, ahead: 2 }),
      act({ sinceMs: 4800, rs: 1, waitingMs: 4000, playedBefore: true, ahead: 0 }),
    ];
    for (const a of steps) {
      expect(neighborCall(a, nb({ rank: 1 })).call).toBe('defer');
      expect(neighborCall(a, nb({ rank: 2, prevCanplay: false }))).toEqual({ call: 'defer' });
    }
    // erst wenn er 2 s ohne waiting spielt
    expect(neighborCall(act({ playedBefore: true, playing: true, playingMs: 2000, rs: 4, ahead: 3 }), nb({ rank: 1 }))).toEqual({ call: 'start', why: 'stable' });
  });
  it('einer nach dem anderen: der übernächste erst nach canplay des nächsten', () => {
    const stable = act({ playedBefore: true, playing: true, playingMs: 3000 });
    expect(neighborCall(stable, nb({ rank: 2, prevCanplay: false, prevStartedMs: 1000 }))).toEqual({ call: 'defer' });
    expect(neighborCall(stable, nb({ rank: 2, prevCanplay: true }))).toEqual({ call: 'start', why: 'stable' });
  });
  it('Stockung hält ladende Nachbarn an, wartende bleiben wartend', () => {
    const stalled = act({ playedBefore: true, waitingMs: 301 });
    expect(isStalled(stalled)).toBe(true);
    expect(neighborCall(stalled, nb({ started: true }))).toEqual({ call: 'pause' });
    expect(neighborCall(stalled, nb({ started: false }))).toEqual({ call: 'defer' });
    // 300 ms genau sind noch keine Stockung
    expect(neighborCall(act({ playedBefore: true, waitingMs: 300 }), nb({ started: true }))).toEqual({ call: 'keep' });
  });
  it('ein fertiger Nachbar bleibt, auch bei Stockung', () => {
    expect(neighborCall(act({ playedBefore: true, waitingMs: 5000 }), nb({ canplay: true }))).toEqual({ call: 'keep' });
  });
  it('nach der Stockung lädt der Nachbar wieder, sobald der aktive Moment stabil ist (keine Frist dazwischen)', () => {
    const resumed = act({ playedBefore: true, playing: true, playingMs: 500, sinceMs: 30_000 });
    expect(neighborCall(resumed, nb())).toEqual({ call: 'defer' });
    expect(neighborCall({ ...resumed, playingMs: 2500 }, nb())).toEqual({ call: 'start', why: 'stable' });
  });
  it('Frist: hängt der aktive Moment ohne ersten Start, darf der nächste nach 6 s laden (slow 3g)', () => {
    expect(neighborCall(act({ sinceMs: DEADLINE_MS - 1, waitingMs: 5000 }), nb())).toEqual({ call: 'defer' });
    expect(neighborCall(act({ sinceMs: DEADLINE_MS, waitingMs: 6000 }), nb())).toEqual({ call: 'start', why: 'deadline' });
    // der übernächste wartet auch dann auf den nächsten, oder 6 s nach dessen Start
    expect(neighborCall(act({ sinceMs: 7000 }), nb({ rank: 2, prevCanplay: false, prevStartedMs: 2000 }))).toEqual({ call: 'defer' });
    expect(neighborCall(act({ sinceMs: 13_000 }), nb({ rank: 2, prevCanplay: false, prevStartedMs: DEADLINE_MS }))).toEqual({ call: 'start', why: 'deadline' });
  });
  it('vom Nutzer angehalten: keine Konkurrenz, Nachbarn laden', () => {
    expect(neighborCall(act({ userPaused: true, playedBefore: true }), nb())).toEqual({ call: 'start', why: 'paused' });
  });
  it('ein ladender Nachbar läuft weiter, wenn der aktive Moment kurz unter 300 ms wartet', () => {
    expect(neighborCall(act({ playedBefore: true, waitingMs: 100 }), nb({ started: true }))).toEqual({ call: 'keep' });
  });
});

describe('aheadOf', () => {
  it('Puffer vor der Position', () => {
    expect(aheadOf([[0, 4], [10, 30]], 12)).toBe(18);
    expect(aheadOf([[0, 4]], 6)).toBe(0);
    expect(aheadOf([], 0)).toBe(0);
  });
});

describe('recoverCall', () => {
  const base = { playedBefore: true, waitingMs: 3001, paused: false, done: 0, sinceLastMs: Infinity, userPaused: false };
  it('erst nach mehr als 3 s waiting', () => {
    expect(recoverCall({ ...base, waitingMs: 3000 })).toEqual({ call: 'none' });
    expect(recoverCall(base)).toEqual({ call: 'nudge' });
  });
  it('pausiertes Element: play, sonst nudge', () => {
    expect(recoverCall({ ...base, paused: true })).toEqual({ call: 'play' });
  });
  it('höchstens zweimal, Abstand mindestens 3 s', () => {
    expect(recoverCall({ ...base, done: 1, sinceLastMs: 2000 })).toEqual({ call: 'none' });
    expect(recoverCall({ ...base, done: 1, sinceLastMs: 3000 })).toEqual({ call: 'nudge' });
    expect(recoverCall({ ...base, done: 2, sinceLastMs: 9000 })).toEqual({ call: 'none' });
  });
  it('nie vor dem ersten Spielen und nie bei Nutzerpause', () => {
    expect(recoverCall({ ...base, playedBefore: false })).toEqual({ call: 'none' });
    expect(recoverCall({ ...base, userPaused: true })).toEqual({ call: 'none' });
  });
});

describe('skipsReload', () => {
  const m = { id: 'ted1', start: 871.4, end: 900 };
  const ok = { sameEl: true, sameSrc: true, play: false, wantPlay: false, rs: 4 };
  it('geladener Nachbar mit gleichem Moment wird nicht erneut geladen', () => {
    expect(skipsReload(m, m, ok)).toBe(true);
  });
  it('anderer Ausschnitt, anderes Element, Abspielwunsch oder fehlende Metadaten laden neu', () => {
    expect(skipsReload(m, { ...m, start: 5 }, ok)).toBe(false);
    expect(skipsReload(m, m, { ...ok, sameEl: false })).toBe(false);
    expect(skipsReload(m, m, { ...ok, sameSrc: false })).toBe(false);
    expect(skipsReload(m, m, { ...ok, play: true })).toBe(false);
    expect(skipsReload(m, m, { ...ok, wantPlay: true })).toBe(false);
    expect(skipsReload(m, m, { ...ok, rs: 0 })).toBe(false);
    expect(skipsReload(null, m, ok)).toBe(false);
  });
});

describe('youtubeObs (Runde 16)', () => {
  const y = (o: Partial<Parameters<typeof youtubeObs>[0]> = {}) => youtubeObs({ st: -1, playingAtMs: 0, userPaused: false, sinceMs: 0, ...o });
  it('parkt, solange YouTube nicht spielt (kein Start, hängender Start, Puffern)', () => {
    for (const o of [{ st: -1 }, { st: 5 }, { st: 3 }, { st: 2 }, { st: 1, playingAtMs: 0 }]) {
      expect(neighborCall(y({ ...o, sinceMs: 3000 }), nb())).toEqual({ call: 'defer' });
    }
  });
  it('parkt bei PLAYING unter 2 s, gibt ab 2 s ohne Unterbrechung frei', () => {
    expect(neighborCall(y({ st: 1, playingAtMs: STABLE_PLAYING_MS - 1, sinceMs: 3000 }), nb())).toEqual({ call: 'defer' });
    expect(neighborCall(y({ st: 1, playingAtMs: STABLE_PLAYING_MS, sinceMs: 3000 }), nb())).toEqual({ call: 'start', why: 'stable' });
  });
  it('gibt nach der Frist frei, auch wenn YouTube hängt', () => {
    expect(neighborCall(y({ sinceMs: DEADLINE_MS - 1 }), nb())).toEqual({ call: 'defer' });
    expect(neighborCall(y({ sinceMs: DEADLINE_MS }), nb())).toEqual({ call: 'start', why: 'deadline' });
  });
  it('Pufferpause nach dem ersten Spielen (Runde 17): kein Vorladen, auch nicht über die Frist, ein laufendes wird angehalten', () => {
    const buf = y({ st: 3, sinceMs: 9000, playedBefore: true });
    expect(neighborCall(buf, nb({ started: true }))).toEqual({ call: 'pause' });
    expect(neighborCall(buf, nb({ started: false }))).toEqual({ call: 'defer' });
    expect(neighborCall(buf, nb({ canplay: true }))).toEqual({ call: 'keep' });
  });
  it('zwischen zwei Pufferpausen (Zustand 1 unter 2 s) bleibt die Frist gesperrt, solange YouTube schon gespielt hat', () => {
    expect(neighborCall(y({ st: 1, playingAtMs: 500, sinceMs: 9000, playedBefore: true }), nb())).toEqual({ call: 'defer' });
  });
  it('Puffern ohne bisheriges Spielen: die Frist aus Runde 16 gilt, das Vorladen wird nicht angehalten', () => {
    expect(neighborCall(y({ st: 3, sinceMs: 9000 }), nb({ started: true }))).toEqual({ call: 'keep' });
    expect(neighborCall(y({ st: 3, sinceMs: DEADLINE_MS }), nb())).toEqual({ call: 'start', why: 'deadline' });
  });
  it('nach stabilem Spielen folgt der übernächste dem nächsten', () => {
    const ok = y({ st: 1, playingAtMs: 2500, playedBefore: true });
    expect(neighborCall(ok, nb({ rank: 2, prevCanplay: false, prevStartedMs: 1000 }))).toEqual({ call: 'defer' });
    expect(neighborCall(ok, nb({ rank: 2, prevCanplay: true }))).toEqual({ call: 'start', why: 'stable' });
  });
  it('Nutzerpause gibt frei', () => {
    expect(neighborCall(y({ userPaused: true }), nb())).toEqual({ call: 'start', why: 'paused' });
  });
});

describe('needsYtBeforeStart (Runde 42)', () => {
  const m = (o: Record<string, unknown>) => ({ form: 'video' as const, videoId: 'abcdefghijk', ...o }) as Parameters<typeof needsYtBeforeStart>[0];
  it('YouTube-Moment wartet auf die API', () => {
    expect(needsYtBeforeStart(m({}), 'video')).toBe(true);
  });
  it('Audio mit Stream startet ohne API', () => {
    expect(needsYtBeforeStart(m({ form: 'audio', hls: 'https://stream.test/a.mp3' }), 'audio')).toBe(false);
  });
  it('HLS-Video startet ohne API', () => {
    expect(needsYtBeforeStart(m({ videoId: 'ted-1', hls: 'https://stream.test/1.m3u8' }), 'video')).toBe(false);
  });
  it('Text und fehlender Moment brauchen die API nicht', () => {
    expect(needsYtBeforeStart(m({ form: 'text' }), 'text')).toBe(false);
    expect(needsYtBeforeStart(m({}), 'text')).toBe(false);
    expect(needsYtBeforeStart(undefined, 'video')).toBe(false);
  });
  it('Schalter aus: jeder vorhandene Moment wartet (Verhalten bis Runde 41)', () => {
    expect(needsYtBeforeStart(m({ form: 'audio', hls: 'https://stream.test/a.mp3' }), 'audio', false)).toBe(true);
    expect(needsYtBeforeStart(m({ videoId: 'ted-1', hls: 'https://stream.test/1.m3u8' }), 'video', false)).toBe(true);
  });
  it('feste Obergrenze, unabhängig vom Netz', () => {
    expect(YT_START_WAIT_MS).toBe(3000);
    expect(START_NO_YT_WAIT).toBe(true);
  });
});

describe('Runde 87: Start-Gate', () => {
  const o = (x: Partial<{ rs: number; ahead: number; sinceMetaMs: number; disabled: boolean }> = {}) => ({ rs: 2, ahead: 0.2, sinceMetaMs: 0, disabled: false, ...x });
  it('Konstanten', () => {
    expect(START_AHEAD_S).toBe(2);
    expect(START_GATE_MAX_MS).toBe(800);
    expect(START_GATE_MAX_MS).toBeLessThan(2500);
  });
  it('aus: immer play', () => {
    expect(startGateCall(o({ disabled: true }))).toBe('play');
  });
  it('Puffer reicht (rs 3, ahead 2 s): play', () => {
    expect(startGateCall(o({ rs: 3, ahead: 2 }))).toBe('play');
    expect(startGateCall(o({ rs: 4, ahead: 5.8 }))).toBe('play');
  });
  it('rs zu klein oder Puffer zu klein: wait', () => {
    expect(startGateCall(o({ rs: 2, ahead: 9 }))).toBe('wait');
    expect(startGateCall(o({ rs: 3, ahead: 1.9 }))).toBe('wait');
  });
  it('Zeitablauf: play ab 800 ms', () => {
    expect(startGateCall(o({ sinceMetaMs: 799 }))).toBe('wait');
    expect(startGateCall(o({ sinceMetaMs: 800 }))).toBe('play');
  });
  it('Grund der Öffnung', () => {
    expect(gateWhy({ rs: 3, ahead: 3, disabled: false })).toBe('ahead');
    expect(gateWhy({ rs: 2, ahead: 3, disabled: false })).toBe('timeout');
    expect(gateWhy({ rs: 3, ahead: 3, disabled: true })).toBe('off');
  });
  it('zwei Zeitabläufe in Folge schalten ab', () => {
    expect(GATE_OFF_AFTER).toBe(2);
    const a = gateStrikes(0, 'timeout');
    expect(a).toEqual({ strikes: 1, off: false });
    expect(gateStrikes(a.strikes, 'timeout')).toEqual({ strikes: 2, off: true });
  });
  it('Öffnung wegen Puffer setzt zurück', () => {
    expect(gateStrikes(1, 'ahead')).toEqual({ strikes: 0, off: false });
    expect(gateStrikes(gateStrikes(1, 'ahead').strikes, 'timeout').off).toBe(false);
  });
  it('off ändert den Zähler nicht', () => {
    expect(gateStrikes(2, 'off')).toEqual({ strikes: 2, off: true });
  });
});

describe('Runde 87: Frist des Gates hängt an der Ladezeit', () => {
  it('schnelles loadedmetadata: volle Frist', () => {
    expect(gateBudget(0)).toBe(START_GATE_MAX_MS);
    expect(gateBudget(START_TOTAL_MS - START_GATE_MAX_MS)).toBe(START_GATE_MAX_MS);
  });
  it('spätes loadedmetadata: gekürzte Frist, nie unter 0', () => {
    expect(gateBudget(START_TOTAL_MS - 300)).toBe(300);
    expect(gateBudget(START_TOTAL_MS)).toBe(0);
    expect(gateBudget(5000)).toBe(0);
  });
  it('die gekürzte Frist öffnet das Gate früher', () => {
    const o = { rs: 2, ahead: 0.2, disabled: false };
    expect(startGateCall({ ...o, sinceMetaMs: 300, maxMs: 300 })).toBe('play');
    expect(startGateCall({ ...o, sinceMetaMs: 300 })).toBe('wait');
    expect(startGateCall({ ...o, sinceMetaMs: 0, maxMs: 0 })).toBe('play');
  });
});

describe('Runde 88: gateCounts', () => {
  const base = { fair: true, sameAsLast: false, hidden: false };
  it('Zeitablauf zählt nur fair, bei neuem Moment und sichtbarem Dokument', () => {
    expect(gateCounts({ ...base, why: 'timeout' })).toBe(true);
    expect(gateCounts({ ...base, why: 'timeout', fair: false })).toBe(false);
    expect(gateCounts({ ...base, why: 'timeout', sameAsLast: true })).toBe(false);
    expect(gateCounts({ ...base, why: 'timeout', hidden: true })).toBe(false);
  });
  it('Puffer-Erfolg zählt immer (setzt zurück), off nie', () => {
    expect(gateCounts({ fair: false, sameAsLast: true, hidden: true, why: 'ahead' })).toBe(true);
    expect(gateCounts({ ...base, why: 'off' })).toBe(false);
  });
});
