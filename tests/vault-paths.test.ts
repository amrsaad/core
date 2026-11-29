// Runde 56: "Paste link" (storeKeyFrom) und die Adresszeile (unlockKey mit #k=...&t=...) speichern gleich viel:
// Schlüsseltext und Token in IndexedDB (core-key) und im Cache Storage (core-key, core-token).
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { encryptToken } from '../src/lib/sync/crypto';
import { backupsComplete, keyBackups, loadToken, storeKeyFrom, syncKey, tokenForLink, unlockKey } from '../src/lib/vault';

const b64u = (u: Uint8Array) => Buffer.from(u).toString('base64url');
const RAW = b64u(crypto.getRandomValues(new Uint8Array(32)));
const TOKEN = 'github_pat_UNITTESTTOKEN0123456789_abcdefghijklmnopqrstuvwxyz';

/** Cache Storage aus dem Speicher: je Cache eine Karte Adresse auf Text */
const stores = new Map<string, Map<string, string>>();
const fakeCaches = {
  open: async (name: string) => {
    const m = stores.get(name) ?? new Map<string, string>();
    stores.set(name, m);
    return {
      put: async (req: string | Request, res: Response) => void m.set(String(req), await res.text()),
      match: async (req: string | Request) => (m.has(String(req)) ? new Response(m.get(String(req))) : undefined),
      delete: async (req: string | Request) => m.delete(String(req)),
      keys: async () => [...m.keys()],
    };
  },
};

async function link(): Promise<string> {
  const key = await crypto.subtle.importKey('raw', Buffer.from(RAW, 'base64url'), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return `https://example.test/core/#k=${RAW}&t=${await encryptToken(key, TOKEN)}`;
}

/** Speicher leeren wie ein gelöschtes Icon: der Store k in core-key (die Datenbank selbst lässt sich nicht löschen, solange die App-Verbindungen offen sind) */
async function clearIdb() {
  await new Promise<void>((res) => {
    const r = indexedDB.open('core-key');
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('k')) r.result.createObjectStore('k'); };
    r.onsuccess = () => {
      const t = r.result.transaction('k', 'readwrite');
      t.objectStore('k').clear();
      t.oncomplete = () => { r.result.close(); res(); };
      t.onerror = () => { r.result.close(); res(); };
    };
    r.onerror = () => res();
  });
}
async function wipe() {
  stores.clear();
  await clearIdb();
}

const snapshot = async () => ({
  backups: await keyBackups(),
  hasSyncKey: !!(await syncKey()),
  token: await loadToken(),
  tokenEnc: !!(await tokenForLink()),
  cacheKeys: [...stores.entries()].map(([n, m]) => [n, m.size] as const).sort((a, b) => a[0].localeCompare(b[0])),
});

describe('Schlüssel und Token speichern', () => {
  beforeEach(async () => {
    vi.stubGlobal('caches', fakeCaches);
    vi.stubGlobal('location', { origin: 'https://example.test', pathname: '/core/', search: '', hash: '' });
    vi.stubGlobal('history', { replaceState: () => {} });
    await wipe();
  });

  it('Einfügen und Adresszeile speichern dasselbe (IndexedDB und Cache, Schlüssel und Token)', async () => {
    const l = await link();
    expect(await storeKeyFrom(l)).toBe(true);
    const viaPaste = await snapshot();

    await wipe();
    vi.stubGlobal('location', { origin: 'https://example.test', pathname: '/core/', search: '', hash: l.slice(l.indexOf('#')) });
    await unlockKey();
    const viaAddress = await snapshot();

    expect(viaPaste).toEqual(viaAddress);
    expect(viaPaste.backups).toEqual({ idb: true, cache: true });
    expect(viaPaste.token).toBe(TOKEN);
    expect(viaPaste.tokenEnc).toBe(true);
    expect(viaPaste.cacheKeys).toEqual([['core-key', 1], ['core-token', 1]]);
  });

  it('nach dem Einfügen ist der Schlüssel fertig gespeichert, bevor storeKeyFrom zurückkehrt (die App lädt danach neu)', async () => {
    expect(await storeKeyFrom(await link())).toBe(true);
    expect(await keyBackups()).toEqual({ idb: true, cache: true });
    expect(stores.get('core-key')?.size).toBe(1);
    expect(stores.get('core-token')?.size).toBe(1);
  });

  it('IndexedDB weg, Cache bleibt: unlockKey stellt den Schlüssel wieder her (Neustart der App)', async () => {
    expect(await storeKeyFrom(await link())).toBe(true);
    await clearIdb();
    expect(await keyBackups()).toEqual({ idb: false, cache: true });
    expect(await unlockKey()).not.toBeNull();
    expect(await keyBackups()).toEqual({ idb: true, cache: true });
  });

  it('fehlt die Token-Kopie im Cache (Neuladen direkt nach dem Einfügen), trägt der nächste Zugriff sie aus IndexedDB nach', async () => {
    expect(await storeKeyFrom(await link())).toBe(true);
    stores.get('core-token')?.clear();
    expect(await backupsComplete()).toBe(false);
    expect(await tokenForLink()).not.toBeNull();
    expect(stores.get('core-token')?.size).toBe(1);
    expect(await backupsComplete()).toBe(true);
  });

  it('backupsComplete: ohne Schlüssel-Kopie false, ohne Token nur der Schlüssel zählt', async () => {
    const raw = RAW;
    expect(await storeKeyFrom(`https://example.test/core/#k=${raw}`)).toBe(true);
    expect(await backupsComplete()).toBe(true);
    stores.get('core-key')?.clear();
    expect(await backupsComplete()).toBe(false);
  });
});
