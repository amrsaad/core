import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Runde 63: Titelbild im Audio steht bei Untertiteln immer da (56 px in der Kopfzeile der Karte, sonst 40 px in der Zeile mit Chip und Kanal).
 * Die Größen und die Entscheidung prüft der e2e-Test tests/e2e/coverslot.mjs am sichtbaren Zustand, hier nur die Stellen im Quelltext, die das alte Verhalten (Bild entfällt) wieder einführen würden.
 */
const css = readFileSync(new URL('../src/moments/phone/phone.css', import.meta.url), 'utf8');
const tsx = readFileSync(new URL('../src/moments/phone/PhoneContent.tsx', import.meta.url), 'utf8');

describe('Runde 63: Titelbild im Audio entfällt nicht mehr', () => {
  it('keine Containerregel blendet das Titelbild der Karte aus', () => {
    expect(css).not.toMatch(/@container ph-card[^{]*\{[^}]*\.ph-art[^}]*display:\s*none/);
  });
  it('das Quadrat in der Karte ist 56 px, in der Kopfzeile 40 px', () => {
    expect(css).toMatch(/\.ph-lyrics\[data-art='top'\] > \.ph-art \{ width: 56px; height: 56px;/);
    expect(css).toMatch(/\.ph-art\.ph-art-head \{ width: 40px; height: 40px;/);
  });
  it('die Kopfzeile wird durch das Quadrat nicht höher (negativer Außenabstand)', () => {
    expect(css).toMatch(/\.ph-art\.ph-art-head \{[^}]*margin: -8px 0 -8px auto/);
  });
  it('die Ladelogik bleibt: kleine Variante, Original bei Fehler, kein Referrer, async', () => {
    expect(tsx).toContain('coverSmall(thumb)');
    expect(tsx).toContain('referrerPolicy="no-referrer"');
    expect(tsx).toContain('decoding="async"');
  });
});
