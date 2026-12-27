// Offline Stufe 1: der Momente-Pool liegt sicher im Cache des Service Workers.
// Beim allerersten Start lädt die App pool.enc, bevor der Worker die Seite kontrolliert, die Datei landet dann nicht im Cache "moments".
// Darum nach erfolgreichem Entschlüsseln nachsehen und nur dann einmal nachladen, wenn der Eintrag fehlt. Nie blockierend, Fehler still.
import { diagLog } from './diag';
import { isOnline } from './net';

/** Muss gleich heißen wie cacheName der pool.enc-Route in vite.config.ts (ohne Kanal-Zusatz, die Adresse trennt die Kanäle) */
export const POOL_CACHE = 'moments';

export interface PoolDeps {
  online: () => boolean;
  /** null ohne Service Worker oder Cache Storage */
  ready: () => Promise<unknown> | null;
  open: (name: string) => Promise<Pick<Cache, 'match' | 'put'>>;
  fetch: (url: string) => Promise<Response>;
  log: (line: string) => void;
}

const browserDeps = (): PoolDeps => ({
  online: () => isOnline(),
  ready: () => ('serviceWorker' in navigator && 'caches' in window ? navigator.serviceWorker.ready : null),
  open: (name) => caches.open(name),
  fetch: (url) => fetch(url),
  log: (line) => diagLog.push(line),
});

const mb = (bytes: number) => ` (${(bytes / (1024 * 1024)).toFixed(1)} MB)`;

/** Größe laut Kopfzeile, nur ohne Kompression (sonst wäre es die Größe auf der Leitung) */
const sizeOf = (r: Response): string => {
  const n = Number(r.headers.get('content-length'));
  return n > 0 && !r.headers.get('content-encoding') ? mb(n) : '';
};

export async function keepPoolOffline(url: string, d: PoolDeps = browserDeps()): Promise<void> {
  try {
    if (!d.online()) d.log('offline: start from cache');
    const ready = d.ready();
    if (!ready) return;
    await ready;
    const cache = await d.open(POOL_CACHE);
    const hit = await cache.match(url, { ignoreVary: true });
    d.log(hit ? `sw: pool cached yes${sizeOf(hit)}` : 'sw: pool cached no');
    if (hit || !d.online()) return;
    const res = await d.fetch(url);
    // Nur eine vollständige Antwort ablegen, wie die Route selbst (status 200)
    if (res.status !== 200) return d.log(`sw: pool store failed HTTP ${res.status}`);
    const size = sizeOf(res);
    await cache.put(url, res);
    d.log(`sw: pool stored${size}`);
  } catch (e) {
    d.log(`sw: pool store failed ${e instanceof Error ? e.name : 'error'}`);
  }
}
