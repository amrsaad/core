import { describe, expect, it } from 'vitest';
import { CARD_MAX_LINES, fitEllipsis, hookSize, metaLine, wrapLines } from '../src/share/card';
import { shareData, type ShareBundle } from '../src/share/link';

// Regeln der Zitatkarte (Runde 66, Teil B). Das Zeichnen (1080 x 1080, Ränder, Ausrichtung) prüft tests/e2e/share.mjs im Browser anhand der PNG-Pixel.
// Messfunktion: jedes Zeichen so breit wie die halbe Schriftgröße, feste Schriftgröße 40 für den Test.
const measure = (s: string) => Array.from(s).length * 20;

describe('Karte: Größe, Umbruch, Kürzen', () => {
  it('Überschrift 76 px bis 60 Zeichen, 64 px bis 100, darüber 54', () => {
    expect([1, 60, 61, 100, 101, 400].map(hookSize)).toEqual([76, 76, 64, 64, 54, 54]);
  });
  it('Umbruch an Wortgrenzen, keine Zeile breiter als die Spalte', () => {
    const text = 'Alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon';
    const lines = wrapLines(text, 400, measure);
    expect(lines.join(' ')).toBe(text);
    for (const l of lines) expect(measure(l)).toBeLessThanOrEqual(400);
    expect(lines.length).toBeGreaterThan(2);
  });
  it('höchstens 7 Zeilen, die letzte endet mit "…"', () => {
    const text = Array.from({ length: 200 }, (_, i) => `word${i}`).join(' ');
    const lines = wrapLines(text, 400, measure);
    expect(lines).toHaveLength(CARD_MAX_LINES);
    expect(lines[6]!.endsWith('…')).toBe(true);
    for (const l of lines) expect(measure(l)).toBeLessThanOrEqual(400);
  });
  it('ein zu langes Wort bricht zeichenweise statt über den Rand zu laufen', () => {
    const lines = wrapLines('x'.repeat(100), 400, measure);
    expect(lines.length).toBe(5);
    for (const l of lines) expect(measure(l)).toBeLessThanOrEqual(400);
  });
  it('zu langer Kanalname wird mit "…" gekürzt, kurzer bleibt', () => {
    const t = fitEllipsis('A very long channel name that cannot fit into one line', 400, measure);
    expect(t.endsWith('…')).toBe(true);
    expect(measure(t)).toBeLessThanOrEqual(400);
    expect(fitEllipsis('Short', 400, measure)).toBe('Short');
  });
  it('Zeile 2 unten: Länge als m:ss und "core"', () => {
    expect(metaLine(64.4)).toBe('1:04 · core');
    expect(metaLine(8)).toBe('0:08 · core');
    expect(metaLine(0)).toBe('core');
  });
});

describe('Teilen: Datei nur, wenn das System sie teilen kann', () => {
  const card = new File(['x'], 'core-clip.png', { type: 'image/png' });
  const b: ShareBundle = { title: 'Hook', text: 'Channel · Episode\nhttps://example.org/clip/#sAb3x9Qz.Kd82mNq0PzLw71Xa', textPlain: 'Hook\nChannel · Episode\nhttps://example.org/clip/#sAb3x9Qz.Kd82mNq0PzLw71Xa', url: 'https://example.org/clip/#sAb3x9Qz.Kd82mNq0PzLw71Xa', card };
  const withNav = (canShare: unknown, fn: () => void) => {
    const old = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', { value: { canShare }, configurable: true });
    try { fn(); } finally { if (old) Object.defineProperty(globalThis, 'navigator', old); else delete (globalThis as { navigator?: unknown }).navigator; }
  };
  it('canShare wahr: Karte und zweizeiliger Text', () => {
    withNav(() => true, () => {
      const d = shareData(b);
      expect(d.files).toEqual([card]);
      expect(d.text).toBe(b.text);
      expect(d.text!.split('\n')).toHaveLength(2);
    });
  });
  it('canShare falsch, fehlend oder keine Karte: nur Text mit Überschrift (drei Zeilen)', () => {
    for (const nav of [() => false, undefined]) withNav(nav, () => {
      const d = shareData(b);
      expect(d.files).toBeUndefined();
      expect(d.text!.split('\n')).toHaveLength(3);
    });
    withNav(() => true, () => expect(shareData({ ...b, card: null }).files).toBeUndefined());
  });
});
