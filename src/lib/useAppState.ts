import { useCallback, useEffect, useRef, useState } from 'react';
import { loadState, requestPersistence, saveState } from './db';
import type { AppState } from './state';
import { stampChanges } from './sync/merge';
import { foldDiag } from './diag';

/** Zugriff für den Geräte-Sync: jüngster Zustand und Änderung ohne neue Zeitstempel (Übernahme von GitHub) */
export interface SyncAccess {
  getState: () => AppState | null;
  adopt: (fn: (s: AppState) => AppState) => void;
}

/** Während eines Wischs (Ziehen und Auslaufen) wird nicht gespeichert: der Zustand bleibt im Speicher, das Schreiben in IndexedDB wartet. */
export const saveGate = {
  get busy() {
    return gateBusy;
  },
  set busy(v: boolean) {
    gateBusy = v;
    if (v) this.at = performance.now();
  },
  /** Runde 106: letztes Ereignis der Kartenbewegung (performance.now) */
  at: 0,
  /** Runde 106: bis dahin gilt natives Scrollen in der Textkarte (performance.now). Nur für den Sync, das Speichern wartet darauf nicht. */
  scrollUntil: 0,
};
let gateBusy = false;

/** Runde 106: ohne neues Ereignis gilt eine Bewegung nach dieser Zeit als beendet, das Signal kann nicht hängen bleiben (ms) */
export const MOVING_MAX_MS = 5_000;
/** Runde 106: Nachlauf nach dem Loslassen beim Scrollen, deckt das Ausrollen ab (ms) */
export const SCROLL_TAIL_MS = 300;

/** Runde 106: ein touchmove beim Scrollen in der Textkarte (eine Zuweisung), und das Loslassen mit Nachlauf */
export const scrollMoved = (now: number) => {
  saveGate.scrollUntil = now + MOVING_MAX_MS;
};
export const scrollStopped = (now: number) => {
  saveGate.scrollUntil = now + SCROLL_TAIL_MS;
};

/** Runde 106: bewegt der Nutzer gerade etwas (Kartenwechsel, Fahrt der Karte, Scrollen in der Textkarte)? */
export function userMoving(g: Pick<typeof saveGate, 'busy' | 'at' | 'scrollUntil'>, now: number): boolean {
  return (g.busy && now - g.at < MOVING_MAX_MS) || now < g.scrollUntil;
}

export function useAppState(): [AppState | null, (fn: (s: AppState) => AppState, now?: boolean) => void, (s: AppState) => void, SyncAccess] {
  const [state, setState] = useState<AppState | null>(null);
  const timer = useRef<number>();
  const latest = useRef<AppState | null>(null);

  useEffect(() => {
    loadState().then((s) => {
      latest.current = s;
      setState(s);
    });
    requestPersistence();
    // Beim Verlassen: die Diagnose-Zeilen dieser Sitzung in den Zustand falten (Entscheidung 31), damit sie einen Neustart überleben. Löst keinen Sync aus.
    const flush = () => {
      const cur = latest.current;
      if (!cur) return;
      const next = foldDiag(cur);
      if (next !== cur) {
        latest.current = next;
        setState(next);
      }
      saveState(next);
    };
    document.addEventListener('visibilitychange', flush);
    // Neuladen und Schließen: nicht jeder Browser meldet dabei visibilitychange
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', flush);
      window.removeEventListener('pagehide', flush);
    };
  }, []);

  /** Gespeichert wird 250 ms nach der letzten Änderung, spätestens 1 s nach der ersten offenen (der Feed ändert den Zustand laufend). now: sofort. */
  const pendingSince = useRef(0);
  const persist = (s: AppState, now = false) => {
    latest.current = s;
    window.clearTimeout(timer.current);
    const t = Date.now();
    if (!pendingSince.current) pendingSince.current = t;
    const wait = now ? 0 : Math.max(0, Math.min(250, pendingSince.current + 1000 - t));
    const run = () => {
      // Wisch läuft: später noch einmal versuchen (der jüngste Zustand steht in latest)
      if (saveGate.busy) {
        timer.current = window.setTimeout(run, 120);
        return;
      }
      pendingSince.current = 0;
      saveState(latest.current ?? s);
    };
    timer.current = window.setTimeout(run, wait);
  };

  const update = useCallback((fn: (s: AppState) => AppState, now?: boolean) => {
    // Runde 90: der Updater läuft sofort auf dem jüngsten Zustand (latest), nicht erst im Render. So enthält latest beim Speichern
    // (visibilitychange, pagehide) jeden Eintrag, auch aufgeschobene, die kurz davor angewendet wurden.
    const prev = latest.current;
    if (!prev) return;
    // Zeitstempel für den Geräte-Sync an einer Stelle: was sich geändert hat, bekommt die Zeit der Änderung
    const next = stampChanges(prev, fn(prev), Date.now());
    persist(next, now);
    setState(next);
  }, []);

  const replace = useCallback((s: AppState) => {
    window.clearTimeout(timer.current);
    const next = latest.current ? stampChanges(latest.current, s, Date.now()) : s;
    latest.current = next;
    saveState(next);
    setState(next);
  }, []);

  /** Übernahme vom anderen Gerät: keine neuen Zeitstempel, sofort gespeichert, gleicher Zustand bleibt gleich */
  const adopt = useCallback((fn: (s: AppState) => AppState) => {
    const prev = latest.current;
    if (!prev) return;
    const next = fn(prev);
    if (next === prev) return;
    persist(next, true);
    setState(next);
  }, []);

  const access = useRef<SyncAccess>({ getState: () => latest.current, adopt });

  return [state, update, replace, access.current];
}
