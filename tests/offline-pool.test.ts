// Offline Stufe 1: pool.enc sicher im Cache "moments"
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { keepPoolOffline, POOL_CACHE, type PoolDeps } from '../src/lib/offlinePool';

const URL_ = '/core/moments/pool.enc';

const setup = (o: { cached?: boolean; online?: boolean; worker?: boolean; status?: number; fail?: boolean } = {}) => {
  const store = new Map<string, Response>();
  if (o.cached) store.set(URL_, new Response('x', { headers: { 'content-length': String(2 * 1024 * 1024) } }));
  const seen = { fetched: [] as string[], opened: [] as string[], lines: [] as string[] };
  const deps: PoolDeps = {
    online: () => o.online ?? true,
    ready: () => (o.worker === false ? null : Promise.resolve()),
    open: async (name) => {
      seen.opened.push(name);
      return {
        match: async (u) => store.get(String(u)),
        put: async (u, r) => void store.set(String(u), r),
      };
    },
    fetch: async (u) => {
      seen.fetched.push(u);
      if (o.fail) throw new TypeError('no net');
      return new Response('pool', { status: o.status ?? 200 });
    },
    log: (l) => seen.lines.push(l),
  };
  return { deps, store, seen };
};

describe('keepPoolOffline', () => {
  it('Eintrag da: kein Abruf', async () => {
    const t = setup({ cached: true });
    await keepPoolOffline(URL_, t.deps);
    expect(t.seen.fetched).toEqual([]);
    expect(t.seen.lines).toEqual(['sw: pool cached yes (2.0 MB)']);
  });
  it('Eintrag fehlt: genau ein Abruf und Ablage, beim nächsten Start keiner mehr', async () => {
    const t = setup();
    await keepPoolOffline(URL_, t.deps);
    expect(t.seen.fetched).toEqual([URL_]);
    expect(await t.store.get(URL_)!.text()).toBe('pool');
    expect(t.seen.opened).toEqual(['moments']);
    await keepPoolOffline(URL_, t.deps);
    expect(t.seen.fetched).toHaveLength(1);
  });
  it('offline: kein Abruf, Zeile zum Start aus dem Cache', async () => {
    const t = setup({ online: false });
    await keepPoolOffline(URL_, t.deps);
    expect(t.seen.fetched).toEqual([]);
    expect(t.seen.lines).toEqual(['offline: start from cache', 'sw: pool cached no']);
  });
  it('kein Worker: nichts', async () => {
    const t = setup({ worker: false });
    await keepPoolOffline(URL_, t.deps);
    expect(t.seen).toEqual({ fetched: [], opened: [], lines: [] });
  });
  it('Fehler bleiben still, nur eine Diagnosezeile, nichts Unvollständiges im Cache', async () => {
    for (const [o, line] of [[{ fail: true }, 'sw: pool store failed TypeError'], [{ status: 404 }, 'sw: pool store failed HTTP 404']] as const) {
      const t = setup(o);
      await keepPoolOffline(URL_, t.deps);
      expect(t.seen.lines.at(-1)).toBe(line);
      expect(t.store.size).toBe(0);
    }
  });
  it('Cache-Name wie in der Route von vite.config.ts', () => {
    const cfg = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8');
    expect(cfg).toMatch(new RegExp(`moments/pool\\.enc'\\),\\s*handler: 'NetworkFirst',\\s*options: \\{ cacheName: '${POOL_CACHE}'`));
  });
});
