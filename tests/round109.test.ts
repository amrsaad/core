import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createLineMeter, LINE_RING } from '../src/moments/phone/lineDiag';

describe('Runde 109: Messzeile des Zeilenwechsels', () => {
  it('ohne Werte keine Zeile', () => {
    expect(createLineMeter().flush()).toBeNull();
  });
  it('Anzahl, Maximum, Median und Zeilenzahl beim Maximum, danach Neubeginn', () => {
    const m = createLineMeter();
    m.add(4.4, 10);
    m.add(12.6, 24);
    m.add(6, 30);
    expect(m.flush()).toBe('lyrics: line change n 3 max 13 p50 6 rows 24');
    expect(m.flush()).toBeNull();
    m.add(2, 5);
    expect(m.flush()).toBe('lyrics: line change n 1 max 2 p50 2 rows 5');
  });
  it('der Median gilt den letzten LINE_RING Werten, Anzahl und Maximum allen', () => {
    const m = createLineMeter();
    m.add(99, 7);
    for (let i = 0; i < LINE_RING; i++) m.add(3, 8);
    expect(m.flush()).toBe(`lyrics: line change n ${LINE_RING + 1} max 99 p50 3 rows 7`);
  });
});

/** Selektoren aller CSS-Dateien ohne Kommentare */
const root = new URL('../src/', import.meta.url);
const selectors = (readdirSync(root, { recursive: true }) as string[])
  .filter((f) => f.endsWith('.css'))
  .flatMap((f) => readFileSync(new URL(f, root), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').match(/[^{};]+(?=\{)/g) ?? []);

describe('Runde 109: :has() ohne Neuberechnung der ganzen Seite beim Zeilenwechsel', () => {
  it('kein data-testid innerhalb von :has()', () => {
    expect(selectors.filter((s) => /:has\((?:[^()]|\([^()]*\))*data-testid/.test(s))).toEqual([]);
  });
  it('hinter html:has() kein Ziel "*" und kein ::placeholder', () => {
    expect(selectors.filter((s) => /html:has\(.*(?:[\s>+~]\*(?![=\w])|::placeholder)/.test(s))).toEqual([]);
  });
});
