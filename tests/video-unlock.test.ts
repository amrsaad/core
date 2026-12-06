// Runde 65: die Aktivierung (Geste, die iOS für Ton zählt) wird über alle Feeds hinweg gemerkt, das Freischalten der Video-Elemente liest sie.
import { describe, expect, it } from 'vitest';
import { activationAgeMs, emitGesture, resetGesturesForTest } from '../src/moments/gesture';

describe('activationAgeMs', () => {
  it('ohne Geste sehr gross', () => {
    resetGesturesForTest();
    expect(activationAgeMs()).toBeGreaterThan(1e6);
  });
  it('pointerdown zählt auf iOS nicht als Aktivierung', () => {
    resetGesturesForTest();
    emitGesture('pointerdown', 1);
    expect(activationAgeMs()).toBeGreaterThan(1e6);
  });
  it('pointerup, touchend, click und keydown zählen', () => {
    for (const t of ['pointerup', 'touchend', 'click', 'keydown']) {
      resetGesturesForTest();
      emitGesture(t, 1);
      expect(activationAgeMs()).toBeLessThan(500);
    }
  });
});
