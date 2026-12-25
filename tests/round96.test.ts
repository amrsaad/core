import { describe, expect, it } from 'vitest';
import { readMinMs, wordCount } from '../src/moments/recall';
import { takeawayParts, takeawayReadText } from '../src/moments/phone/takeaway';
import { cleanText } from '../src/moments/textfit';

// Runde 96: Takeaway ohne Zitat zeigte Herkunft und Anwendungssatz doppelt (excerpt als Rückfall, darunter noch einmal der Fuß). Frei erfundene Testtexte.
const O = 'Testquelle | Eintrag 2, 01.01.2026';
const A = 'Schreibe heute einen Testsatz auf.';
const RAW = `${O}\nHeute anwenden\n${A}`;
const m = (extra: object = {}) => ({ origin: O, apply: A, takeawayNr: 52, excerpt: RAW, ...extra });
const parts = (extra: object = {}, text?: string) => {
  const x = m(extra) as ReturnType<typeof m> & { quote?: string };
  return takeawayParts(x, cleanText(text ?? x.excerpt));
};

describe('takeawayParts ohne Zitat (Runde 96)', () => {
  it('excerpt nur aus Herkunft, Zeile und Anwendungssatz: Textkörper leer, Metazeile und Anwendung stimmen', () => {
    expect(parts()).toEqual({ body: '', meta: `${O} · Nr. 52`, apply: A });
  });
  it('mit Zitat unverändert', () => {
    expect(parts({ quote: '„Ein kurzes Testzitat.“' }, `„Ein kurzes Testzitat.“\n${RAW}`).body).toBe('„Ein kurzes Testzitat.“');
  });
  it('zusätzlicher echter Text im excerpt: nur dieser bleibt', () => {
    expect(parts({}, `Ein eigener Testsatz.\n${RAW}`).body).toBe('Ein eigener Testsatz.');
  });
  it('übrige Trennzeichen, Leerzeilen und Anführungszeichen sind kein Inhalt', () => {
    expect(parts({}, `„“\n · \n\n${RAW}\n-`).body).toBe('');
  });
  it('nur origin oder nur apply vorhanden', () => {
    expect(parts({ apply: undefined }, `${O}\nHeute anwenden`).body).toBe('');
    expect(parts({ origin: undefined }, `Heute anwenden\n${A}`).body).toBe('');
  });
  it('ohne origin und apply bleibt der ganze Text', () => {
    expect(parts({ origin: undefined, apply: undefined }).body).toBe(`${O}\n${A}`);
    expect(parts({ origin: undefined, apply: undefined }, 'Heute anwenden').body).toBe('Heute anwenden');
  });
  it('Felder mit Escape-Resten werden wie der Text bereinigt und entfernt', () => {
    const o = 'Testquelle \\"Zwei\\"';
    expect(parts({ origin: o }, `${o}\nHeute anwenden\n${A}`).body).toBe('');
  });
});

describe('Lesezeit eines Takeaways (Runde 96)', () => {
  it('leerer Textkörper zählt Überschrift und Anwendungssatz', () => {
    const t = takeawayReadText('Testsatz eins. Testsatz zwei.', parts());
    expect(t).toBe(`Testsatz eins. Testsatz zwei. ${A}`);
    expect(wordCount(t)).toBe(9);
    expect(readMinMs(wordCount(t))).toBe(4000);
  });
});
