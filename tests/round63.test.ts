import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Runde 63: bei Untertiteln steht das Titelbild fest als 40-px-Quadrat in der Zeile mit Chip und Kanal (kein Umschalten, keine Messung).
 * Größe, Stelle und Sichtbarkeit prüft der e2e-Test tests/e2e/coverslot.mjs am sichtbaren Zustand, hier nur die Stellen im Quelltext, die das alte oder ein umschaltendes Verhalten wieder einführen würden.
 */
const css = readFileSync(new URL('../src/moments/phone/phone.css', import.meta.url), 'utf8');
const tsx = readFileSync(new URL('../src/moments/phone/PhoneContent.tsx', import.meta.url), 'utf8');

describe('Runde 63: Titelbild bei Untertiteln fest in der Kopfzeile', () => {
  it('das Quadrat in der Meta-Zeile ist seit Runde 75 48 px mit Radius 12 (vorher 40 px mit negativem Außenabstand), die Zeile richtet sich nach dem Bild', () => {
    expect(css).toMatch(/\.ph-art\.ph-art-head \{ width: 48px; height: 48px; margin: 0; border-radius: 12px;/);
  });
  it('keine Messung und keine Umschaltung der Stelle (kein ResizeObserver auf der Karte für das Titelbild)', () => {
    expect(tsx).not.toMatch(/setInHead|useState\(false\)[^\n]*head/i);
    expect(tsx).toContain("const head = p.hasCaptions && p.captionsOn;");
  });
  it('das Leerlauf-Symbol steht bei Untertiteln, solange keine Zeile fällig ist', () => {
    expect(css).toMatch(/\.ph-lyrics\[data-art='top'\]\[data-head\] > \.ph-idle-sym \{ display: flex; \}/);
    expect(tsx).toContain('ph-idle-sym');
  });
  it('die Diagnose "arrived" steht höchstens einmal je Moment und nur nach "late"', () => {
    expect(tsx).toContain('arrivedFor');
    expect(tsx).toContain("verdictText.current.startsWith('late')");
  });
  it('die Ladelogik bleibt: kleine Variante, Original bei Fehler, kein Referrer, async', () => {
    expect(tsx).toContain('coverSmall(thumb)');
    expect(tsx).toContain('referrerPolicy="no-referrer"');
    expect(tsx).toContain('decoding="async"');
  });
});
