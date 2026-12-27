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

export interface NetDeps {
  /** navigator.onLine, nur false gilt als offline */
  browserOnline(): boolean;
  visible(): boolean;
  fetch(url: string, init: RequestInit): Promise<Response>;
  /** Adresse der Ping-Datei ohne Zufallsparameter */
  url: string;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
  log(line: string): void;
}

export interface Net {
  isOnline(): boolean;
  /** fn läuft bei jedem Wechsel des Urteils einmal und beim Browser-Ereignis "online" (wie bisher, auch ohne Wechsel). Gibt das Abmelden zurück. */
  subscribe(fn: (online: boolean) => void): () => void;
  start(): void;
  browserWentOnline(): void;
  browserWentOffline(): void;
  visibilityChanged(): void;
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

  const verdict = () => d.browserOnline() || overruled;
  const notify = (always = false) => {
    const v = verdict();
    if (v === reported && !always) return;
    reported = v;
    for (const fn of [...listeners]) fn(v);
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

  async function probe(): Promise<void> {
    if (d.browserOnline() || !d.visible()) return;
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
    // Inzwischen meldet der Browser selbst wieder Netz: das übernimmt sein Ereignis
    if (d.browserOnline()) return;
    if (ok) {
      if (!overruled) d.log('net: probe ok, treating as online');
      overruled = true;
      failLogged = false;
      step = 0;
      arm(REVERIFY_MS);
    } else {
      // Eine Zeile je Ausfall, nicht je Wiederholung
      if (!failLogged) d.log('net: probe failed');
      failLogged = true;
      overruled = false;
      arm(PROBE_DELAYS[Math.min(step++, PROBE_DELAYS.length - 1)]);
    }
    notify();
  }

  /** Sofort prüfen und die Staffelung von vorn beginnen */
  const restart = () => {
    step = 0;
    failLogged = false;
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
        notify();
      } else restart();
    },
  };
}

let shared: Net | null = null;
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
