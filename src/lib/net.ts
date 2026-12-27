// Runde 99: ein zentrales Netz-Urteil. Meldet der Browser "offline" (navigator.onLine === false), glaubt die App das nicht blind:
// iOS kann den Wert fälschlich auf false halten, dann kam die App nie mehr von selbst heraus. Sie holt dann bei sichtbarer App eine winzige
// eigene Datei (public/ping.txt) am Netz vorbei an jedem Cache. Kommt sie mit dem erwarteten Inhalt an, gilt die App als online ("überstimmt").
// Meldet der Browser etwas anderes als false, passiert nichts Zusätzliches. Alle Stellen der App fragen isOnline() und onNetChange().
import { diagLog } from './diag';

/** Liegt in public/ und damit unter BASE_URL. Weder im Precache (txt fehlt in globPatterns) noch in einer Laufzeit-Route des Service Workers. */
export const PING_FILE = 'ping.txt';
/** Erwarteter Inhalt: eine Anmeldeseite im Hotel-WLAN antwortet auch mit 200, aber nicht mit diesem Text */
export const PING_BODY = 'core-ping-v1';
export const PROBE_TIMEOUT_MS = 4_000;
/** Abstände nach gescheiterten Proben, der letzte gilt dauerhaft. Die erste Probe läuft sofort. */
export const PROBE_DELAYS = [5_000, 15_000, 30_000, 60_000] as const;
/** Im überstimmten Zustand erneut prüfen, damit ein echtes Offline nicht übersehen wird */
export const REVERIFY_MS = 120_000;
/** Runde 100: Abstand zur zweiten Probe nach dem ersten Fehlschlag im überstimmten Zustand */
export const CONFIRM_MS = 5_000;
/** Runde 100: höchstens eine Nachprüfung wegen Ladefehlern in diesem Abstand */
export const RECHECK_GAP_MS = 10_000;
/** Runde 100: so lange nach dem ersten Anlass bleibt eine Sperre ausgesetzt. Deckt Abstand (10 s) und zwei Proben (4 s, 5 s, 4 s). */
export const SPARE_MS = 30_000;

export interface NetDeps {
  /** navigator.onLine, nur false gilt als offline */
  browserOnline(): boolean;
  visible(): boolean;
  fetch(url: string, init: RequestInit): Promise<Response>;
  /** Adresse der Ping-Datei ohne Zufallsparameter */
  url: string;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
  /** Uhr für die Drossel der Nachprüfung, ohne Angabe Date.now */
  now?(): number;
  log(line: string): void;
  /** Runde 101: ein überstimmter Abschnitt ist zu Ende (echtes Offline bestätigt oder Browser wieder online) */
  overruleEnded?(): void;
}

export interface Net {
  isOnline(): boolean;
  /** fn läuft bei jedem Wechsel des Urteils einmal und beim Browser-Ereignis "online" (wie bisher, auch ohne Wechsel). Gibt das Abmelden zurück. */
  subscribe(fn: (online: boolean) => void): () => void;
  start(): void;
  browserWentOnline(): void;
  browserWentOffline(): void;
  visibilityChanged(): void;
  /** Der Browser sagt offline, die App gilt trotzdem als online */
  isOverruled(): boolean;
  /** Runde 100: ein Lade- oder Netzfehler fiel auf. Nur im überstimmten Zustand: sofort eine Probe. */
  recheck(reason: string): void;
}

/** Runde 100: eine Sperre je Schlüssel einmal aussetzen. true: nicht sperren (erster Anlass oder keine SPARE_MS her), danach false.
 *  Runde 101: reset() vergisst alle Schlüssel, damit die Aussetzung im nächsten überstimmten Abschnitt wieder wirkt. */
export function createSpare(now: () => number = Date.now): ((key: string) => boolean) & { reset(): void } {
  const first = new Map<string, number>();
  const spare = (key: string) => {
    const t = first.get(key);
    if (t === undefined) {
      first.set(key, now());
      return true;
    }
    return now() - t < SPARE_MS;
  };
  return Object.assign(spare, { reset: () => first.clear() });
}

export function createNet(d: NetDeps): Net {
  const listeners = new Set<(online: boolean) => void>();
  let overruled = false;
  let reported = d.browserOnline();
  let timer: unknown;
  let step = 0;
  /** höchstens eine Probe gleichzeitig. stale: ihr Ergebnis zählt nicht mehr (Netzereignis oder App verdeckt) */
  let running: { ac: AbortController; stale: boolean } | null = null;
  let again = false;
  let failLogged = false;
  /** Runde 100: ein Fehlschlag im überstimmten Zustand wartet auf die Bestätigung */
  let missed = false;
  /** Runde 101: seit dem letzten Ende gab es einen überstimmten Zustand. Ein "offline"-Ereignis allein beendet den Abschnitt nicht. */
  let section = false;
  let lastRecheck = -Infinity;
  const reasons = new Set<string>();

  const verdict = () => d.browserOnline() || overruled;
  const endSection = () => {
    if (!section) return;
    section = false;
    d.overruleEnded?.();
  };
  const notify = (always = false) => {
    const v = verdict();
    if (v === reported && !always) return;
    reported = v;
    // Runde 100: ein werfender Abonnent blockiert die folgenden nicht
    for (const fn of [...listeners]) {
      try {
        fn(v);
      } catch (e) {
        d.log(`net: listener failed ${e instanceof Error ? e.name : typeof e}`);
      }
    }
  };
  const disarm = () => {
    if (timer !== undefined) d.clearTimer(timer);
    timer = undefined;
  };
  const arm = (ms: number) => {
    disarm();
    timer = d.setTimer(() => {
      timer = undefined;
      void probe();
    }, ms);
  };
  /** Laufende Probe verwerfen */
  const drop = () => {
    disarm();
    again = false;
    if (!running) return;
    running.stale = true;
    running.ac.abort();
  };

  const ping = (ac: AbortController) =>
    new Promise<boolean>((resolve) => {
      const limit = d.setTimer(() => ac.abort(), PROBE_TIMEOUT_MS);
      const done = (ok: boolean) => {
        d.clearTimer(limit);
        resolve(ok);
      };
      ac.signal.addEventListener('abort', () => done(false));
      const bust = `${d.url}?r=${Math.random().toString(36).slice(2, 10)}`;
      d.fetch(bust, { method: 'GET', cache: 'no-store', credentials: 'omit', redirect: 'error', signal: ac.signal })
        .then(async (res) => res.status === 200 && (await res.text()).trim() === PING_BODY)
        .then(done, () => done(false));
    });

  /** Runde 100: der Browser meldet wieder Netz, ohne dass ein Ereignis kam */
  const browserBack = () => {
    disarm();
    overruled = false;
    missed = false;
    failLogged = false;
    step = 0;
    endSection();
    d.log('net: browser online');
    notify();
  };

  async function probe(): Promise<void> {
    if (!d.visible()) return;
    if (d.browserOnline()) {
      if (!running) browserBack();
      return;
    }
    if (running) return;
    disarm();
    const run = { ac: new AbortController(), stale: false };
    running = run;
    const ok = await ping(run.ac);
    running = null;
    if (run.stale) {
      if (again) {
        again = false;
        void probe();
      }
      return;
    }
    // Inzwischen meldet der Browser selbst wieder Netz (sein Ereignis kann ausbleiben)
    if (d.browserOnline()) return browserBack();
    if (ok) {
      if (!overruled) d.log('net: probe ok, treating as online');
      overruled = true;
      section = true;
      failLogged = false;
      missed = false;
      step = 0;
      arm(REVERIFY_MS);
    } else if (overruled && !missed) {
      // Runde 100: ein einzelner Fehlschlag (schwaches Netz) kippt das Urteil nicht
      missed = true;
      d.log('net: probe missed, retrying');
      arm(CONFIRM_MS);
    } else {
      // Eine Zeile je Ausfall, nicht je Wiederholung
      if (!failLogged) d.log('net: probe failed');
      failLogged = true;
      overruled = false;
      missed = false;
      endSection();
      arm(PROBE_DELAYS[Math.min(step++, PROBE_DELAYS.length - 1)]);
    }
    notify();
  }

  /** Sofort prüfen und die Staffelung von vorn beginnen */
  const restart = () => {
    step = 0;
    failLogged = false;
    missed = false;
    disarm();
    if (running) {
      running.stale = true;
      again = true;
      running.ac.abort();
    } else void probe();
  };

  return {
    isOnline() {
      if (d.browserOnline()) {
        overruled = false;
        endSection();
        return true;
      }
      // false ohne Ereignis (iOS lässt Ereignisse aus): die Prüfung nachholen
      if (!overruled && timer === undefined && !running && d.visible()) arm(0);
      return overruled;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    start() {
      if (d.browserOnline()) return;
      d.log('net: browser offline');
      restart();
    },
    browserWentOnline() {
      drop();
      overruled = false;
      step = 0;
      failLogged = false;
      missed = false;
      endSection();
      d.log('net: browser online');
      notify(true);
    },
    browserWentOffline() {
      overruled = false;
      d.log('net: browser offline');
      notify(!verdict());
      restart();
    },
    visibilityChanged() {
      if (!d.visible()) return drop();
      if (d.browserOnline()) {
        overruled = false;
        endSection();
        notify();
      } else restart();
    },
    isOverruled: () => !d.browserOnline() && overruled,
    recheck(reason) {
      if (d.browserOnline() || !overruled || !d.visible() || running) return;
      // Runde 101: die Bestätigung nach dem ersten Fehlschlag ist geplant, sie wird nicht vorgezogen (ein kurzer Aussetzer soll CONFIRM_MS Zeit haben)
      if (missed && timer !== undefined) return;
      const t = (d.now ?? Date.now)();
      if (t - lastRecheck < RECHECK_GAP_MS) return;
      lastRecheck = t;
      // Eine Zeile je Anlass, sonst füllt ein dauerhaft falsches Offline das Protokoll
      if (!reasons.has(reason)) d.log(`net: recheck after ${reason}`);
      reasons.add(reason);
      disarm();
      void probe();
    },
  };
}

let shared: Net | null = null;
const spare = createSpare();
const rawOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false;
const inBrowser = () => typeof window !== 'undefined' && typeof window.addEventListener === 'function' && typeof document !== 'undefined' && typeof document.addEventListener === 'function';

function net(): Net {
  if (shared) return shared;
  const n = createNet({
    browserOnline: rawOnline,
    visible: () => document.visibilityState !== 'hidden',
    fetch: (url, init) => fetch(url, init),
    url: `${import.meta.env.BASE_URL}${PING_FILE}`,
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
    log: (line) => diagLog.push(line),
    overruleEnded: () => spare.reset(),
  });
  shared = n;
  window.addEventListener('online', () => n.browserWentOnline());
  window.addEventListener('offline', () => n.browserWentOffline());
  window.addEventListener('pageshow', (e) => {
    if ((e as PageTransitionEvent).persisted) n.visibilityChanged();
  });
  document.addEventListener('visibilitychange', () => n.visibilityChanged());
  n.start();
  return n;
}

/** Einmal beim App-Start (main.tsx) */
export function startNet(): void {
  if (inBrowser()) net();
}
/** Das Netz-Urteil der App. Ohne Fenster (Tests, Node) nur der Wert des Browsers. */
export function isOnline(): boolean {
  return inBrowser() ? net().isOnline() : rawOnline();
}
export function onNetChange(fn: (online: boolean) => void): () => void {
  return inBrowser() ? net().subscribe(fn) : () => {};
}
export function isOverruled(): boolean {
  return inBrowser() ? net().isOverruled() : false;
}
/** Runde 100: bei Lade- und Netzfehlern aufrufen. Meldet der Browser Netz, passiert nichts. */
export function recheckNet(reason: string): void {
  if (inBrowser()) net().recheck(reason);
}
/** Runde 100: true, wenn eine Sperre (Sitzung oder Tag) jetzt ausbleiben soll, weil das Netz nur überstimmt und noch nicht nachgeprüft ist */
export function spareBlock(key: string): boolean {
  return isOverruled() && spare(key);
}
