// Runde 84 Teil 1: kein Überspringen ladender Momente, die der Nutzer angesteuert hat (reine Entscheidung in neighborGate.ts)
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isUserReach, SWITCH_AUTO_WEAK_MS, SWITCH_MS, SWITCH_STREAM_MS, switchCall, USER_LOAD_GRACE_MS, type Reach } from '../src/moments/neighborGate';

const base = { waitedMs: 0, playedBefore: false, userPaused: false, ready1: true, ready2: true };
const USER: Reach[] = ['swipe', 'tap', 'tab'];

describe('Runde 84: vom Nutzer angesteuerter Moment ohne erstes Bild', () => {
  it('die Grenzen sind 12 s und 6 s', () => {
    expect(USER_LOAD_GRACE_MS).toBe(12000);
    expect(SWITCH_AUTO_WEAK_MS).toBe(6000);
  });
  it.each(USER)('%s: nie ein Wechsel unter 12 s, auch bei bereitem Nachbarn (YouTube und Stream)', (reach) => {
    for (const stream of [false, true]) {
      for (const waitedMs of [0, 1000, SWITCH_STREAM_MS, SWITCH_MS, 4800, 8000, 11999]) {
        const c = switchCall({ ...base, reach, stream, waitedMs });
        expect(c.call === 'none' || c.call === 'hold').toBe(true);
      }
    }
  });
  it('ab der alten Frist meldet die Entscheidung "hold" (Ladezustand bleibt), davor "none"', () => {
    expect(switchCall({ ...base, reach: 'swipe', waitedMs: SWITCH_MS - 1 })).toEqual({ call: 'none' });
    expect(switchCall({ ...base, reach: 'swipe', waitedMs: SWITCH_MS })).toEqual({ call: 'hold' });
    expect(switchCall({ ...base, reach: 'swipe', stream: true, waitedMs: SWITCH_STREAM_MS })).toEqual({ call: 'hold' });
  });
  it.each(USER)('%s: nach 12 s kommt die Tippfläche, nie ein Wechsel', (reach) => {
    expect(switchCall({ ...base, reach, waitedMs: USER_LOAD_GRACE_MS })).toEqual({ call: 'tap' });
    expect(switchCall({ ...base, reach, waitedMs: 40000, ready1: false, ready2: false })).toEqual({ call: 'tap' });
  });
  it('Fehler des Players: wie bisher (Frist 3 s, Wechsel auf einen bereiten Nachbarn)', () => {
    expect(switchCall({ ...base, reach: 'swipe', playerError: true, waitedMs: SWITCH_MS })).toEqual({ call: 'go', offset: 1 });
    expect(switchCall({ ...base, reach: 'tab', playerError: true, waitedMs: SWITCH_MS - 1 })).toEqual({ call: 'none' });
  });
  it('gespielt, angehalten oder angetippt: wie bisher nie ersetzen', () => {
    for (const reach of [...USER, 'auto' as Reach]) {
      expect(switchCall({ ...base, reach, waitedMs: 30000, playedBefore: true })).toEqual({ call: 'none' });
      expect(switchCall({ ...base, reach, waitedMs: 30000, userPaused: true })).toEqual({ call: 'none' });
      expect(switchCall({ ...base, reach, waitedMs: 30000, tapped: true })).toEqual({ call: 'none' });
    }
  });
});

describe('Runde 84: automatisch angekommener Moment', () => {
  it('im guten Netz wie bisher: 3 s (YouTube), 2,5 s (Stream)', () => {
    expect(switchCall({ ...base, reach: 'auto', waitedMs: SWITCH_MS - 1 })).toEqual({ call: 'none' });
    expect(switchCall({ ...base, reach: 'auto', waitedMs: SWITCH_MS })).toEqual({ call: 'go', offset: 1 });
    expect(switchCall({ ...base, reach: 'auto', stream: true, waitedMs: SWITCH_STREAM_MS })).toEqual({ call: 'go', offset: 1 });
  });
  it('ohne Angabe von reach gilt das Verhalten von Runde 41 bis 83', () => {
    expect(switchCall({ ...base, waitedMs: SWITCH_MS })).toEqual({ call: 'go', offset: 1 });
  });
  it('im schwachen Netz erst nach 6 s, für YouTube und Stream', () => {
    for (const stream of [false, true]) {
      expect(switchCall({ ...base, reach: 'auto', weakNet: true, stream, waitedMs: SWITCH_AUTO_WEAK_MS - 1 })).toEqual({ call: 'none' });
      expect(switchCall({ ...base, reach: 'auto', weakNet: true, stream, waitedMs: SWITCH_AUTO_WEAK_MS })).toEqual({ call: 'go', offset: 1 });
    }
    expect(switchCall({ ...base, reach: 'auto', weakNet: true, ready1: false, ready2: true, waitedMs: 6000 })).toEqual({ call: 'go', offset: 2 });
    expect(switchCall({ ...base, reach: 'auto', weakNet: true, ready1: false, ready2: false, waitedMs: 6000 })).toEqual({ call: 'no-ready' });
  });
  it('auto mit Fehler des Players im schwachen Netz: Frist wie im guten Netz', () => {
    expect(switchCall({ ...base, reach: 'auto', weakNet: true, playerError: true, waitedMs: SWITCH_MS })).toEqual({ call: 'go', offset: 1 });
  });
  it('isUserReach', () => {
    expect(USER.every((r) => isUserReach(r))).toBe(true);
    expect(isUserReach('auto')).toBe(false);
    expect(isUserReach(undefined)).toBe(false);
  });
});

describe('Runde 84: Verdrahtung im Feed (Quelltext)', () => {
  const feed = readFileSync(new URL('../src/moments/MomentFeed.tsx', import.meta.url), 'utf8');
  it('goTo liest die Herkunft als Erstes und setzt reachVia je Wechsel', () => {
    const i = feed.indexOf('(next: number, fromEnd = false) => {');
    expect(feed.slice(i, i + 400)).toContain('const appMove = autoMove.current;');
    expect(feed).toContain("reachVia.current = autoAdvance || appMove ? 'auto' : viaTap ? 'tap' : 'swipe';");
  });
  it('die Hänge-Überwachung, Fehler, Rettung und der Wechsel ohne Bild markieren ihren Wechsel als auto', () => {
    expect((feed.match(/autoMove\.current = true;/g) ?? []).length).toBeGreaterThanOrEqual(8);
  });
  it('die neuen Diagnosezeilen stehen im Feed', () => {
    expect(feed).toContain('`video: no skip while loading ${m.id} via=${reachVia.current} waited=${Math.round(waitedSw)}`');
    expect(feed).toContain('`video: waiting for tap ${m.id} (slow start)`');
  });
});
