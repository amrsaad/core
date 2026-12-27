// Offline Stufe 1: neue Versionen finden und ohne Störung laden.
// Eine aus dem Hintergrund geholte PWA prüft von selbst nicht auf Updates, darum registration.update() beim Zurückkommen (höchstens stündlich).
// Der neue Worker übernimmt wie bisher sofort (skipWaiting, clientsClaim). Die Seite lädt nur beim Start oder im Hintergrund neu:
// die Pipeline deployt mehrmals täglich, ein Neuladen beim Lesen würde stören und die Leseposition kosten.
// Spätestens der nächste Start lädt die neue Version, denn der neue Worker ist dann schon aktiv.
import { diagLog } from './diag';
import { isOnline } from './net';

export const UPDATE_EVERY_MS = 60 * 60 * 1000;
/** Startfenster: so lange nach dem Laden der Seite darf ohne jede Eingabe sofort neu geladen werden */
export const RELOAD_START_MS = 8000;
/** Zweiter Versuch nach dem Wechsel in den Hintergrund: der Feed hat dann pausiert (iOS kann JS vorher einfrieren) */
export const RELOAD_HIDDEN_MS = 1500;
/** War die App so lange verborgen, wird beim Zurückkommen vor der ersten Eingabe neu geladen */
export const RELOAD_AWAY_MS = 30_000;

export interface CheckDeps {
  online: () => boolean;
  now: () => number;
  update: () => Promise<unknown>;
  log: (line: string) => void;
}

/** Aufruf bei jedem Sichtbarwerden: prüft, wenn online, höchstens einmal je Stunde. Ein gescheiterter Versuch zählt nicht. */
export function createUpdateCheck(d: CheckDeps): () => Promise<void> {
  let last = -Infinity;
  return async () => {
    if (!d.online() || d.now() - last < UPDATE_EVERY_MS) return;
    last = d.now();
    d.log('sw: update check');
    try {
      await d.update();
    } catch {
      last = -Infinity;
    }
  };
}

export interface ReloadDeps {
  /** Es spielt etwas oder ein Eingabefeld ist aktiv */
  busy: () => boolean;
  /** Startfenster: Seite gerade geladen und noch keine Eingabe */
  fresh: () => boolean;
  isHidden: () => boolean;
  now: () => number;
  reload: () => void;
  log: (line: string) => void;
}

/**
 * Neuladen nach einem Update: sofort nur im Startfenster, sonst nie bei sichtbarer App, sondern beim Wechsel in den Hintergrund
 * (oder bei der Rückkehr nach langer Abwesenheit, bevor der Mensch etwas tut). Nie, solange etwas spielt.
 */
export function createReloadGate(d: ReloadDeps): { request: () => void; hidden: () => void; visible: () => void } {
  let pending = false;
  let hiddenAt: number | null = null;
  const go = (when: 'start' | 'hidden') => {
    pending = false;
    d.log(`sw: reload ${when}`);
    d.reload();
  };
  const tryHidden = () => {
    if (pending && !d.busy()) go('hidden');
  };
  return {
    request() {
      if (pending) return;
      pending = true;
      const busy = d.busy();
      if (!busy && d.fresh()) return go('start');
      if (!busy && d.isHidden()) return go('hidden');
      d.log(`sw: reload waits, ${busy ? 'playing' : 'visible'}`);
    },
    hidden() {
      hiddenAt ??= d.now();
      tryHidden();
      if (pending) setTimeout(() => d.isHidden() && tryHidden(), RELOAD_HIDDEN_MS);
    },
    visible() {
      const since = hiddenAt;
      hiddenAt = null;
      if (since !== null && d.now() - since >= RELOAD_AWAY_MS) tryHidden();
    },
  };
}

/** Der Feed meldet, ob sein Player läuft (YouTube im IFrame ist von außen nicht zu sehen) */
let feedPlaying: (() => boolean) | null = null;
export function setPlayingProbe(probe: () => boolean): () => void {
  feedPlaying = probe;
  return () => {
    if (feedPlaying === probe) feedPlaying = null;
  };
}

/** Läuft gerade etwas, oder tippt der Mensch in ein Feld? Dann nicht neu laden. */
export function appBusy(doc: Pick<Document, 'querySelectorAll' | 'activeElement'> = document): boolean {
  const tag = doc.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return true;
  if ([...doc.querySelectorAll<HTMLMediaElement>('audio,video')].some((el) => !el.paused && !el.ended)) return true;
  return !!feedPlaying?.();
}

/** Einmal beim App-Start (main.tsx): Worker registrieren, Update-Prüfung und Neuladen verdrahten */
export function startServiceWorker(register: (o: { immediate: boolean; onNeedReload: () => void }) => unknown): void {
  const log = (line: string) => diagLog.push(line);
  const sw = typeof navigator !== 'undefined' && 'serviceWorker' in navigator ? navigator.serviceWorker : null;
  log(`sw: controlled ${sw?.controller ? 'yes' : 'no'}`);
  let touched = false;
  for (const type of ['pointerdown', 'touchstart', 'keydown']) window.addEventListener(type, () => (touched = true), { capture: true, once: true, passive: true });
  const gate = createReloadGate({
    busy: () => appBusy(),
    fresh: () => !touched && performance.now() <= RELOAD_START_MS,
    isHidden: () => document.visibilityState === 'hidden',
    now: () => Date.now(),
    reload: () => window.location.reload(),
    log,
  });
  register({ immediate: true, onNeedReload: gate.request });
  if (!sw) return;
  const check = createUpdateCheck({ online: () => isOnline(), now: () => Date.now(), update: () => sw.ready.then((r) => r.update()), log });
  void sw.ready.then((r) =>
    r.addEventListener('updatefound', () => {
      if (sw.controller) log('sw: update found');
    }),
  );
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return gate.hidden();
    gate.visible();
    void check();
  });
  window.addEventListener('pagehide', () => gate.hidden());
}
