import { describe, expect, it } from 'vitest';
import { takeawayDeskQuote } from '../src/moments/phone/takeaway';

// Runde 102: breite Ansicht zeigte bei Takeaway mit Zitat den ganzen excerpt und darunter Herkunft und Anwendung noch einmal. Frei erfundene Testtexte.
const O = 'Testquelle | Eintrag 3';
const A = 'Schreibe heute einen Testsatz auf.';
const Q = 'Ein erfundenes Testzitat.';
const RAW = `${Q}\n${O}\nHeute anwenden\n${A}`;
const base = { kind: 'takeaway' as const, origin: O, apply: A, excerpt: RAW };

describe('takeawayDeskQuote', () => {
  it('mit Zitat: nur das Zitat, mit und ohne Feld quote', () => {
    expect(takeawayDeskQuote({ ...base, quote: Q }, RAW)).toBe(Q);
    expect(takeawayDeskQuote(base, RAW)).toBe(Q);
  });
  it('ohne Zitat: kein Zitatblock', () => {
    expect(takeawayDeskQuote(base, `${O}\nHeute anwenden\n${A}`)).toBe('');
  });
  it('nichts erkannt, keine Felder oder andere Art: wie bisher', () => {
    expect(takeawayDeskQuote(base, `${Q}\n\nHeute anwenden\nEin anderer Satz.`)).toBeNull();
    expect(takeawayDeskQuote({ ...base, origin: undefined, apply: undefined }, RAW)).toBeNull();
    expect(takeawayDeskQuote({ ...base, kind: 'regel' }, RAW)).toBeNull();
  });
  it('nur Herkunft oder nur Apply', () => {
    expect(takeawayDeskQuote({ ...base, apply: undefined }, `${Q}\n${O}`)).toBe(Q);
    expect(takeawayDeskQuote({ ...base, origin: undefined }, `${Q}\nHeute anwenden\n${A}`)).toBe(Q);
  });
  it('Arabisch', () => {
    const q = 'هذه جملة تجريبية.';
    expect(takeawayDeskQuote(base, `${q}\n${O}\nHeute anwenden\n${A}`)).toBe(q);
  });
});
