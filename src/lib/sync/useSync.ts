import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppState } from '../state';
import { saveGate, userMoving, type SyncAccess } from '../useAppState';
import { loadSyncMeta, saveSyncMeta } from '../db';
import { clearToken, loadToken, saveToken, syncKey } from '../vault';
import { createSync, type Sync, type SyncStatus } from './controller';
import { canon, onlyFeedTimeChanged, syncedChanged, type SyncDoc } from './merge';
import type { DigestLatest } from '../../moments/digest';
import { diagLog } from '../diag';
import { isOnline, onNetChange } from '../net';
import { hasFirstPlayed, hasStablePlayed, isFeedLoading, isWeakNet, playGateNow, SYNC_AFTER_STABLE, SYNC_FIRST_MAX_MS, SYNC_STABLE_MS, waitFirstPlay, waitStablePlay } from './firstPlay';

export interface SyncUi {
  status: SyncStatus;
  /** false, wenn das Token nicht wie ein GitHub-Token aussieht oder dieses Gerät den Schlüssel nicht im neuen Format hat */
  setToken(token: string): Promise<boolean>;
  removeToken(): Promise<void>;
  syncNow(): Promise<void>;
}

const IDLE: SyncStatus = { hasToken: false, lastSync: null, error: null, running: false };

/**
 * Test-Hook wie ?now= (clock.ts): ?uploadgap=0 stellt den Mindestabstand der Uploads (UPLOAD_GAP_VISIBLE_MS) für die End-to-End-Prüfungen klein, wird in sessionStorage gemerkt.
 * Ohne den Parameter gilt der Standard. Prüfungen zu Zusammenführen, Konflikt und Nachholen brauchen den Abstand nicht als Wartezeit.
 */
export function testUploadGap(): number | undefined {
  try {
    const p = new URLSearchParams(location.search).get('uploadgap') ?? sessionStorage.getItem('core-uploadgap');
    if (p === null || !/^\d{1,6}$/.test(p)) return undefined;
    sessionStorage.setItem('core-uploadgap', p);
    return Number(p);
  } catch {
    return undefined;
  }
}

/** Runde 105: in der nächsten Leerlaufphase, spätestens nach 5 s. Ohne requestIdleCallback (iOS Safari) gleich, der Zeitgeber des Sync hat schon gewartet. */
function whenIdle(fn: () => void): () => void {
  if (typeof window.requestIdleCallback !== 'function') {
    fn();
    return () => {};
  }
  const id = window.requestIdleCallback(() => fn(), { timeout: 5_000 });
  return () => window.cancelIdleCallback(id);
}

/** Hängt den Sync an den App-Zustand. enabled erst, wenn Zustand und Pool-Schlüssel da sind. */
export function useSync(state: AppState | null, access: SyncAccess, enabled: boolean, resolve?: (d: SyncDoc) => SyncDoc): SyncUi {
  const [status, setStatus] = useState<SyncStatus>(IDLE);
  const sync = useRef<Sync | null>(null);
  const prev = useRef<AppState | null>(null);
  // Der Sync wird nicht neu gebaut, wenn sich die Alias-Auflösung ändert: er liest immer die jüngste
  const resolveRef = useRef(resolve);
  resolveRef.current = resolve;

  useEffect(() => {
    if (!enabled) return;
    const s = createSync({
      getState: access.getState,
      adopt: access.adopt,
      resolve: (d) => (resolveRef.current ? resolveRef.current(d) : d),
      getKey: syncKey,
      getToken: loadToken,
      // Runde 46 (SYNC_AFTER_STABLE): der erste Upload wartet auf 20 s stabiles Spielen statt auf das erste PLAYING, weitere Uploads nicht in den ersten 5 s eines Moments oder beim Stocken
      firstPlay: SYNC_AFTER_STABLE ? waitStablePlay : waitFirstPlay,
      firstPlayed: SYNC_AFTER_STABLE ? hasStablePlayed : hasFirstPlayed,
      firstWait: SYNC_AFTER_STABLE ? { label: 'stable playback', why: `stable ${SYNC_STABLE_MS / 1000} s`, maxMs: SYNC_FIRST_MAX_MS } : undefined,
      playGate: SYNC_AFTER_STABLE ? () => playGateNow() : undefined,
      uploadBusy: isFeedLoading,
      swiping: () => userMoving(saveGate, performance.now()),
      whenIdle,
      weakNet: isWeakNet,
      uploadGapMs: testUploadGap(),
      diag: () => diagLog.entries(),
      adoptDigest: (l: DigestLatest) => access.adopt((st) => (st.digestLatest && canon(st.digestLatest) === canon(l) ? st : { ...st, digestLatest: l })),
      loadMeta: loadSyncMeta,
      saveMeta: saveSyncMeta,
      onStatus: setStatus,
    });
    sync.current = s;
    const vis = () => s.visible(document.visibilityState === 'visible');
    // Runde 90: iOS schickt beim Verdecken der installierten App nicht immer visibilitychange, dann kommt pagehide (oder gar nichts mehr). Beides öffnet das Warten auf den ersten Upload und schreibt sofort.
    const hide = () => s.visible(false);
    const show = (e: PageTransitionEvent) => {
      if (e.persisted) vis();
    };
    document.addEventListener('visibilitychange', vis);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);
    // Runde 99: Netz-Urteil der App, nicht navigator.onLine allein
    const offNet = onNetChange((v) => (v ? s.online() : s.offline()));
    if (!isOnline()) s.offline();
    (window as unknown as { __sync?: unknown }).__sync = { status: () => s.status(), syncNow: () => s.syncNow() };
    void s.start();
    return () => {
      document.removeEventListener('visibilitychange', vis);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
      offNet();
      s.stop();
      sync.current = null;
    };
  }, [enabled, access]);

  // Jede Änderung an Synchronisiertem startet die 10 Sekunden von vorn
  useEffect(() => {
    if (!state) return;
    if (prev.current && syncedChanged(prev.current, state)) sync.current?.poke(onlyFeedTimeChanged(prev.current, state));
    prev.current = state;
  }, [state]);

  const setToken = useCallback(async (token: string) => {
    if (!(await saveToken(token))) return false;
    // Runde 57: nicht auf den Lauf warten (er wartet im Hold bis zu zwei Minuten auf den ersten Upload), sonst bliebe die Meldung "That does not look like a GitHub token" so lange stehen
    void sync.current?.tokenChanged();
    return true;
  }, []);
  const removeToken = useCallback(async () => {
    await clearToken();
    await sync.current?.tokenChanged();
  }, []);
  const syncNow = useCallback(async () => {
    await sync.current?.syncNow();
  }, []);

  return { status, setToken, removeToken, syncNow };
}
