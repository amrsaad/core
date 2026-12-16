import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

// Runde 89: die Verweildauer (watched) wird beim Aufruf von log gemessen, nicht erst im Updater.
// goTo setzt since.current direkt nach log(prevM, ...) zurück, der Updater läuft später: verlassene Momente standen mit 0 s im Protokoll.
describe('Runde 89: watched wird vor dem Updater gemessen', () => {
  const src = readFileSync('src/moments/MomentFeed.tsx', 'utf8');
  const i = src.indexOf('const log = (m: Moment, patch:');
  const body = src.slice(i, src.indexOf('const markSeen', i));

  it('die Messung steht vor update(', () => {
    const w = body.indexOf('const watched = Math.round((Date.now() - since.current) / 1000)');
    const u = body.indexOf('update((s) =>');
    expect(i).toBeGreaterThan(-1);
    expect(w).toBeGreaterThan(-1);
    expect(u).toBeGreaterThan(-1);
    expect(w).toBeLessThan(u);
  });

  it('im Updater wird since.current nicht mehr gelesen', () => {
    const u = body.indexOf('update((s) =>');
    expect(body.slice(u)).not.toContain('since.current');
  });
});
