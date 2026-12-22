// Offline Stufe 1: neue Versionen finden und ohne Störung laden.
// Eine aus dem Hintergrund geholte PWA prüft von selbst nicht auf Updates, darum registration.update() beim Zurückkommen (höchstens stündlich).
// Der neue Worker übernimmt wie bisher sofort (skipWaiting, clientsClaim). Nur das Neuladen der Seite wartet, solange etwas spielt.
// Spätestens der nächste Start lädt die neue Version, denn der neue Worker ist dann schon aktiv.
import { diagLog } from './diag';

export const UPDATE_EVERY_MS = 60 * 60 * 1000;
/** Abstand der Ruheprüfung, solange ein Neuladen wartet */
export const RELOAD_TICK_MS = 5000;
/** So viele ruhige Prüfungen in Folge, damit die Lücke zwischen zwei Momenten nicht als Ruhe zählt */
export const RELOAD_QUIET_TICKS = 2;
/** Nach dem Wechsel in den Hintergrund: der Feed hat dann pausiert oder spielt dort weiter */
export const RELOAD_HIDDEN_MS = 1500;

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
  busy: () => boolean;
  reload: () => void;
  log: (line: string) => void;
}

/** Neuladen sofort, wenn nichts läuft, sonst beim nächsten ruhigen Moment oder im Hintergrund ohne Ton */
export function createReloadGate(d: ReloadDeps): { request: () => void; hidden: () => void } {
  let pending = false;
  let quiet = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  const go = () => {
    pending = false;
    clearInterval(timer);
    d.log('sw: reload');
    d.reload();
  };
  return {
    request() {
      if (pending) return;
      if (!d.busy()) return go();
      pending = true;
      quiet = 0;
      d.log('sw: reload waits, playing');
      timer = setInterval(() => {
        quiet = d.busy() ? 0 : quiet + 1;
        if (quiet >= RELOAD_QUIET_TICKS) go();
      }, RELOAD_TICK_MS);
    },
    hidden() {
      if (pending) setTimeout(() => pending && !d.busy() && go(), RELOAD_HIDDEN_MS);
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
  const gate = createReloadGate({ busy: () => appBusy(), reload: () => window.location.reload(), log });
  register({ immediate: true, onNeedReload: gate.request });
  if (!sw) return;
  const check = createUpdateCheck({ online: () => navigator.onLine !== false, now: () => Date.now(), update: () => sw.ready.then((r) => r.update()), log });
  void sw.ready.then((r) =>
    r.addEventListener('updatefound', () => {
      if (sw.controller) log('sw: update found');
    }),
  );
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void check();
    else gate.hidden();
  });
}
