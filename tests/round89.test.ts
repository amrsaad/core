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

// Runde 89: ein Text zählt erst nach 4 s Vordergrundzeit als gesehen, überflogene Texte laufen wie nicht gespielte Momente (Wegwischer-Zähler, beim zweiten Mal 30 Tage gesperrt)
describe('Runde 89: Text erst nach 4 s gesehen', () => {
  const src = readFileSync('src/moments/MomentFeed.tsx', 'utf8');

  it('TEXT_SEEN_MS ist 4000 und ReadClock misst', async () => {
    const { TEXT_SEEN_MS, ReadClock } = await import('../src/moments/recall');
    expect(TEXT_SEEN_MS).toBe(4000);
    const c = new ReadClock();
    c.set('a', true, 0);
    expect(c.ms('a', 3999)).toBeLessThan(TEXT_SEEN_MS);
    c.set('a', false, 2000);
    expect(c.ms('a', 9000)).toBe(2000);
    c.set('a', true, 9000);
    expect(c.ms('a', 11000)).toBeGreaterThanOrEqual(TEXT_SEEN_MS);
    c.set('b', true, 11000);
    expect(c.ms('a', 11500)).toBe(0);
  });

  it('markTextSeen bucht nicht mehr direkt, bookText prüft Ende und Lesezeit', () => {
    const i = src.indexOf('const markTextSeen = () =>');
    const body = src.slice(i, src.indexOf('const checkTextEnd', i));
    const mark = body.slice(0, body.indexOf('const bookText'));
    expect(mark).not.toContain("markSeen(");
    expect(body).toContain('readClk.current.ms(m.id, Date.now()) < TEXT_SEEN_MS');
    expect(body).toContain("markSeen(m, 'text')");
    expect(src).toContain('bookTextRef.current();');
  });

  it('beim Verlassen: Diag-Zeile und Wegwischer-Zähler wie bei nicht gespielten Momenten', () => {
    expect(src).toContain('`text: skimmed ${prevM.id} after ${');
    const i = src.indexOf('text: skimmed');
    const body = src.slice(i - 400, i + 900);
    expect(body).toContain('swipeIfReady(');
    expect(body).toContain('unplayedNoted.current');
  });

  it('Wegwischer-Regel: erstes Mal ohne Sperre, zweites Mal 30 Tage', async () => {
    const { swipeIfReady, SWIPE_BLOCK_DAYS } = await import('../src/lib/state');
    const s0: any = { momentSwipes: {} };
    const a = swipeIfReady(s0, 't:1', 1000, true);
    expect(a.blocked).toBe(false);
    expect(a.n).toBe(1);
    const b = swipeIfReady(a.state, 't:1', 2000, true);
    expect(b.blocked).toBe(true);
    expect(b.state.momentSwipes?.['t:1'].until).toBe(2000 + SWIPE_BLOCK_DAYS * 86_400_000);
  });
});
