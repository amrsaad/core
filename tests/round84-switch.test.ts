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
    expect(feed).toContain('`video: no skip while loading ${m.id} via=${reachVia.current} waited=${Math.round(waitedSw)}${no ? ` rs=${no.rs} ns=${no.ns} host=${no.host}` : \'\'}`');
    expect(feed).toContain('`video: waiting for tap ${m.id} (slow start)`');
  });
});

import { leaveTimed } from '../src/moments/mix';
import { START_REACH } from '../src/moments/neighborGate';

describe('Runde 84 Auflagen: erster Moment und Lernsignal', () => {
  it('H2: der erste Moment nach dem Start gilt als vom Nutzer angesteuert: kein Wechsel nach 3 s, Tippfläche nach 12 s', () => {
    expect(START_REACH).toBe('tab');
    const base = { tapped: false, playedBefore: false, userPaused: false, ready1: true, ready2: false, stream: true, reach: START_REACH, weakNet: false, playerError: false } as const;
    expect(switchCall({ ...base, waitedMs: 3500 }).call).toBe('hold');
    expect(switchCall({ ...base, waitedMs: 11000 }).call).toBe('hold');
    expect(switchCall({ ...base, waitedMs: 12500 }).call).toBe('tap');
  });
  it('H4: ein Moment ohne Wiedergabe, der nach dem Warten weggewischt wird, gibt kein Lernsignal', () => {
    expect(leaveTimed({ endedHere: false, text: false, silent: false, playedMs: 0, waitedForLoad: true })).toBe(false);
    // Bewusstes schnelles Wegwischen vor dem ersten Bild bleibt ein Signal.
    expect(leaveTimed({ endedHere: false, text: false, silent: false, playedMs: 0, waitedForLoad: false })).toBe(true);
    expect(leaveTimed({ endedHere: false, text: false, silent: false, playedMs: 400, waitedForLoad: false })).toBe(true);
    expect(leaveTimed({ endedHere: false, text: false, silent: false, playedMs: 400, waitedForLoad: true })).toBe(true);
    expect(leaveTimed({ endedHere: true, text: false, silent: false, playedMs: 5000, waitedForLoad: false })).toBe(false);
    expect(leaveTimed({ endedHere: false, text: true, silent: false, playedMs: 5000, waitedForLoad: false })).toBe(false);
    expect(leaveTimed({ endedHere: false, text: false, silent: true, playedMs: 5000, waitedForLoad: false })).toBe(false);
  });
});

describe('A7: das Deck gehört nur dem Video-Reiter', () => {
  const src = readFileSync(new URL('../src/moments/MomentFeed.tsx', import.meta.url), 'utf8');
  it('deckForm verlangt den Video-Reiter, useDeck, Binder und Layout-Effekt hängen daran', () => {
    expect(src).toContain("const deckForm = deckOn() && form === 'video';");
    expect(src).toContain('const useDeck = deckForm && !noYt;');
    expect(src).toContain('deckBinderRef.current = !deckForm ? null : {');
    expect(src).toContain('if (!deckForm) return;\n    ytDeck().refresh();');
    expect(src.match(/deckOn\(\)/g)?.length).toBe(1);
  });
});

describe('A1: der Auto-Tipp wartet nur im schwachen Netz auf den Wechsel', () => {
  const src = readFileSync(new URL('../src/moments/MomentFeed.tsx', import.meta.url), 'utf8');
  it('die Wartebedingung verlangt schwaches Netz und gilt nur zwischen START_GIVEUP_MS und +1,5 s', () => {
    expect(src).toContain("if (c.call === 'tap' && noGesture && reachVia.current === 'auto' && (poorRef.current || weakNow()) && now - t0 >= START_GIVEUP_MS && now - t0 < START_GIVEUP_MS + 1500 && (hlsReadyAt(idxRef.current + 1) || hlsReadyAt(idxRef.current + 2))) {");
  });
});
