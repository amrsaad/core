/**
 * Geräte-Sync (Auftrag Max 28.10.2026). Ablauf:
 * - Beim Start laden und zusammenführen, danach höchstens ein Schreiben, wenn sich etwas unterscheidet.
 * - 10 s nach der letzten Änderung schreiben. Beim Verlassen der App sofort, beim Zurückkommen laden.
 * - Runde 104: geschrieben wird nur, wenn sich gegenüber GitHub Inhalt unterscheidet. Nebensache allein (NEBENSACHE) höchstens alle SIDE_UPLOAD_AFTER_MS.
 * - Weicht die Version auf GitHub ab (409 oder 422), erst laden, zusammenführen, dann schreiben (bis zu vier Anläufe).
 * - Ohne Netz sammelt die App weiter, der nächste erfolgreiche Lauf holt alles nach (Zusammenführen deckt das ab).
 * - Eine Datei, die nicht entschlüsselt werden kann, wird nie überschrieben.
 * Die Steuerung kennt weder React noch den Browser: Zeit, Netz, Schlüssel und Zustand kommen als Abhängigkeiten.
 */
import type { AppState } from '../state';
import { applyDoc, canon, mergeDocs, SYNC_VERSION, toDoc, withDiag, type SyncDoc, type SyncState } from './merge';
import { CryptoFail, decryptDoc, decryptLatest, encryptDoc, type PackStats } from './crypto';
import { DIGEST_PATH, readRemote, SyncError, writeRemote } from './github';
import type { DigestLatest } from '../../moments/digest';
import { diagLog, foldDiag, type DiagEntry } from '../diag';
import { isOnline as netOnline, recheckNet } from '../net';

export const WRITE_DELAY_MS = 10_000;
/**
 * Runde 65 (Gerätediag 06.12.: 27 Uploads in 14 Minuten, je 312 kB, Audio-Momente luden 4,7 bis 19 s): Mindestabstand zwischen zwei Uploads bei sichtbarer App, immer, auch im guten Netz (ms).
 * Gilt auch verdeckt nach dem ersten Upload beim Verdecken. Verlassen der App und Sync now schreiben weiter sofort.
 */
export const UPLOAD_GAP_VISIBLE_MS = 180_000;
/** Runde 18: läuft ein Audio- oder Video-Moment noch nicht (lädt), prüft der Sync nach dieser Zeit erneut, ob er schreiben darf (ms) */
export const UPLOAD_BUSY_RECHECK_MS = 5_000;
/** Runde 18b: hält ein ladender Moment einen fälligen Upload länger als das zurück, läuft er trotzdem (ein hängender Moment darf den Abgleich nicht blockieren) */
export const UPLOAD_BUSY_MAX_MS = 30_000;
/** Offline-Pause: Meldet der Browser das Netz nicht zurück (iOS lässt das online-Ereignis manchmal aus), endet sie nach 5 Minuten von selbst (Issue 45) */
export const PAUSE_MAX_MS = 5 * 60_000;
/** Runde 60: Abstand der Weckprüfung in der Offline-Pause (liest nur das Netz-Urteil, lib/net.ts prüft selbst) */
export const OFFLINE_WAKE_MS = 30_000;
/** Runde 60: meldet der Browser das Netz so lange als weg, geht trotzdem ein einzelner Versuch ab (iOS meldet onLine gelegentlich fälschlich false) */
export const OFFLINE_PROBE_MS = 30 * 60_000;
export const MAX_ATTEMPTS = 4;
/** Runde 12: der erste Upload nach dem Öffnen wartet auf das erste PLAYING, höchstens so lange (ms). Downloads warten nie. */
export const FIRST_WRITE_MAX_MS = 20_000;
/**
 * Runde 104 (Gerät, 10 Tage: 46 Öffnungen, 26 Uploads zu 332 kB, meist nur wegen neuer Diagnosezeilen): Felder des Sync-Dokuments, die allein keinen Upload auslösen.
 * Alles, was hier nicht steht, ist Inhalt, auch die Zeitstempel (ts). playLatency, tapMs und swipeFrames stehen gar nicht im Dokument (merge.ts, toDoc).
 */
export const NEBENSACHE = {
  state: [
    'diag', // Diagnoseprotokoll (Entscheidung 31), reine Diagnose
    'feedTime', // Nutzungszeit je Tag: Inhalt, tickt aber bei jeder Wiedergabe und fährt deshalb nur mit
  ],
  daySignals: [
    'coldNetStarts', // signals.days[Tag]: Zähler der Starts vom Netz, reine Messung (die App liest ihn nur in einer Test-Sonde)
  ],
} as const;
/** Runde 104: ist nur Nebensache neu und der letzte erfolgreiche Upload älter als das, geht sie beim nächsten regulären Anlass hoch */
export const SIDE_UPLOAD_AFTER_MS = 3 * 60 * 60_000;
/**
 * Runde 105: die Prüfung "liegt lokal etwas, das GitHub nicht hat?" serialisiert den ganzen Stand. Sie läuft nicht mehr im React-Commit (poke),
 * sondern frühestens so lange nach der letzten Änderung, nie während eines Wischs, spätestens beim Verlassen der App (ms).
 * Sie steuert nur die Anzeige "upload pending" und SyncMeta.unsynced (bis zur Prüfung steht dort im Zweifel "ungesichert"). Ob hochgeladen wird, entscheidet der Lauf selbst am Stand auf GitHub.
 */
export const DIRTY_CHECK_QUIET_MS = 2_000;
/** Runde 105: läuft gerade ein Wisch, wird nach dieser Zeit erneut versucht (ms) */
export const DIRTY_CHECK_BUSY_MS = 500;

/** Runde 106: bewegt der Nutzer gerade etwas, startet ein Lauf bei sichtbarer App erst danach: so lange wird jeweils verschoben (ms) */
export const RUN_BUSY_STEP_MS = 500;
/** Runde 106: höchstens so lange wird ein Lauf verschoben, dann läuft er trotz Bewegung (ms) */
export const RUN_BUSY_MAX_MS = 30_000;

/** Runde 106: eine Unterbrechung als Makrotask (MessageChannel, kein Zeitgeber: keine Mindestwartezeit), damit Berührungen dazwischenkommen */
const nextTask = () =>
  new Promise<void>((res) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => {
      ch.port1.close();
      res();
    };
    ch.port2.postMessage(0);
  });

/** Zustand eines Sync-Dokuments ohne NEBENSACHE, für Vergleiche */
export function withoutSide(state: SyncState): Partial<SyncState> {
  const out: Partial<SyncState> = { ...state };
  for (const k of NEBENSACHE.state) delete out[k];
  if (out.signals) {
    const days: NonNullable<SyncState['signals']>['days'] = {};
    for (const [day, value] of Object.entries(out.signals.days)) {
      const d = { ...value };
      for (const k of NEBENSACHE.daySignals) delete d[k];
      if (Object.keys(d).length) days[day] = d;
    }
    // Stand nur ein Messwert darin, zählt das wie "keine Signale" (auf GitHub fehlt das Feld dann)
    if (Object.keys(days).length || out.signals.missed !== undefined) out.signals = { ...out.signals, days };
    else delete out.signals;
  }
  return out;
}
/** Wartezeit nach einem Fehler, der sich von selbst erledigen kann: 15 s, 1 min, 5 min, dann alle 5 min (Issue 9) */
export const RETRY_DELAYS = [15_000, 60_000, 5 * 60_000] as const;
export const retryDelay = (fails: number) => RETRY_DELAYS[Math.min(Math.max(1, fails), RETRY_DELAYS.length) - 1];
/**
 * Scheitert das Schreiben ohne Antwort (Zeitlimit oder Netzfehler), geht es schnell weiter, solange die App sichtbar ist: 3 s, 10 s, 30 s, danach 1 min und alle 5 min.
 * Der Nutzer schließt die App oft nach ein bis zwei Minuten, mit 15 s, 1 min, 5 min kam in 80 s kein zweiter Versuch durch (13.11.).
 * Rate-Limit, Serverfehler, 401, 403 und 409 bleiben bei der alten Folge (retryDelay) oder ohne Wiederholung.
 */
export const UPLOAD_RETRY_DELAYS = [3_000, 10_000, 30_000, 60_000, 5 * 60_000] as const;
export const uploadRetryDelay = (step: number) => UPLOAD_RETRY_DELAYS[Math.min(Math.max(1, step), UPLOAD_RETRY_DELAYS.length) - 1];

export interface SyncStatus {
  hasToken: boolean;
  /** letzter erfolgreicher Kontakt mit GitHub (ms) */
  lastSync: number | null;
  /** eine Zeile, null wenn alles gut */
  error: string | null;
  running: boolean;
  /** Runde 57: lokale Änderungen sind noch nicht auf GitHub (Abruf und Zusammenführen sind fertig, der Upload wartet, ist zurückgestellt oder gescheitert). Gilt nicht, solange Abruf oder Upload wirklich laufen. */
  pending?: boolean;
}

/** Gerätespezifisches zum Sync. uploadedAt (Runde 104): letzter erfolgreicher PUT dieses Geräts, fehlt er, wird im Zweifel hochgeladen. */
export interface SyncMeta {
  lastSync?: number;
  unsynced?: boolean;
  uploadedAt?: number;
}

export interface SyncDeps {
  getState(): AppState | null;
  /** Zustand ohne neue Zeitstempel ändern (Übernahme von GitHub) */
  adopt(fn: (s: AppState) => AppState): void;
  getKey(): Promise<CryptoKey | null>;
  getToken(): Promise<string | null>;
  /** Alte Moment-IDs im Dokument auf aktuelle umstellen (moments/aliases.ts). Wird auf lokalen und fremden Stand angewendet, vor dem Zusammenführen. */
  resolve?: (d: SyncDoc) => SyncDoc;
  /** Core Digest: neue Wochenkarte von GitHub (state/digest-latest.enc). Ohne diese Funktion wird sie nicht geladen. */
  adoptDigest?(latest: DigestLatest): void;
  /** Entscheidung 31: Diagnose-Zeilen dieser Sitzung (lib/diag.ts). Sie gehen in jedes Schreiben mit, auch wenn der Zustand sie noch nicht enthält. */
  diag?(): readonly DiagEntry[];
  /** Eine Zeile ins Diagnose-Protokoll (Issue 45). Ohne Angabe geht sie in lib/diag.ts. */
  log?(line: string): void;
  /** Runde 60: ist das Gerät online? Ohne Angabe das Netz-Urteil aus lib/net.ts. Offline startet der periodische Sync keinen Abruf. */
  isOnline?: () => boolean;
  /** Runde 12: löst sich, sobald der erste Audio- oder Video-Moment spielt. Der erste Upload dieser Sitzung wartet darauf (höchstens FIRST_WRITE_MAX_MS), beim Verlassen der App und bei Sync now nie. Ohne Angabe wartet nichts. */
  firstPlay?: () => Promise<void>;
  /** Hat schon ein Moment gespielt? Dann wartet der erste Upload gar nicht. */
  firstPlayed?: () => boolean;
  /**
   * Runde 46 (SYNC_AFTER_STABLE): Beschriftung und Frist des Wartens vor dem ersten Upload. Ohne Angabe: "playback", "playing", FIRST_WRITE_MAX_MS (Verhalten bis Runde 45).
   * Mit "stable playback" löst firstPlay erst nach 20 s am Stück spielen, die Frist ist 120 s, die Zeilen heißen "waits for stable playback" und "released (stable 20 s)".
   */
  firstWait?: { label: string; why: string; maxMs: number };
  /** Runde 46: Wartezeit eines weiteren Uploads wegen des aktiven Moments (ms, 0: darf). Der Moment spielt noch keine 5 s oder stockt. Nie beim Verlassen der App und bei Sync now. */
  playGate?: () => number;
  /** Runde 18: ein Audio- oder Video-Moment lädt und spielt noch nicht. Solange das so ist, startet kein Upload (außer beim Verlassen der App und bei Sync now). */
  uploadBusy?: () => boolean;
  /** Runde 105/106: bewegt der Nutzer gerade etwas (Wisch, Fahrt, Scrollen)? Dann warten die Prüfung auf ungesicherte Änderungen und bei sichtbarer App der Start eines Laufs. */
  swiping?: () => boolean;
  /** Runde 105: führt fn in einer ruhigen Phase aus (requestIdleCallback), gibt den Abbruch zurück. Ohne Angabe sofort. */
  whenIdle?: (fn: () => void) => () => void;
  /** Runde 18: Mindestabstand zwischen zwei Uploads (ms), Standard UPLOAD_GAP_VISIBLE_MS (Runde 65: immer, auch im guten Netz und verdeckt nach dem ersten Upload) */
  uploadGapMs?: number;
  /** Runde 18b: schwaches Netz (Merker aus Audio-Deck oder Video-Feed). Seit Runde 65 gelten Lücke und uploadBusy immer, der Merker steuert sie nicht mehr. */
  weakNet?: () => boolean;
  fetchImpl?: typeof fetch;
  now?: () => number;
  /** unsynced (Runde 58): lokal lag beim letzten Speichern etwas, das GitHub nicht hat. Nach dem Neuladen zeigt die Karte dann "upload pending", bis ein Abruf abgeschlossen ist. */
  loadMeta?: () => Promise<SyncMeta | undefined>;
  saveMeta?: (m: SyncMeta) => Promise<void>;
  onStatus?: (s: SyncStatus) => void;
}

export interface Sync {
  /** Etwas Synchronisiertes hat sich geändert */
  poke(soft?: boolean): void;
  /** sofort laden, zusammenführen, schreiben */
  syncNow(): Promise<void>;
  /** App kommt in den Vordergrund (true) oder geht (false) */
  visible(v: boolean): void;
  /** Netz ist weg: Sync pausiert (Token, Last sync und lokaler Stand bleiben). Mit syncNow geht es von Hand trotzdem. */
  offline(): void;
  /** Netz ist zurück: Sync läuft sofort wieder an (wie Sync now) */
  online(): void;
  /** Token wurde neu gesetzt oder entfernt */
  tokenChanged(): Promise<void>;
  status(): SyncStatus;
  start(): Promise<void>;
  stop(): void;
}

export function createSync(deps: SyncDeps): Sync {
  const now = deps.now ?? Date.now;
  const log = deps.log ?? ((line: string) => diagLog.push(line));
  const isOnline = deps.isOnline ?? netOnline;
  let st: SyncStatus = { hasToken: false, lastSync: null, error: null, running: false };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let rev = 0;
  let pending = false;
  let fails = 0;
  /** Gescheiterte Schreibversuche ohne Antwort in Folge (bis zum nächsten Erfolg), und der Stand beim letzten Sichtbarwerden: ab dort zählt die schnelle Folge von vorn */
  let putFails = 0;
  let putBase = 0;
  let hidden = false;
  let active: Promise<void> | null = null;
  let again = false;
  let stopped = false;
  /** Offline-Ereignis: keine automatischen Läufe, bis das Netz zurück ist (höchstens PAUSE_MAX_MS, oder bis die App wieder im Vordergrund ist) */
  let paused = false;
  let pausedAt = 0;
  /** Version der zuletzt gelesenen Wochenkarte, damit dieselbe Datei nicht noch einmal entschlüsselt wird */
  let digestSha: string | null = null;
  /** Diagnose: jüngste Zeile, die schon auf GitHub liegt */
  let lastDiagT = 0;
  /** Runde 104: letzter erfolgreicher PUT (überlebt den Neustart in SyncMeta), ein offenes Sync now, und die Protokollzeilen je Öffnung nur einmal */
  let uploadedAt: number | null = null;
  let manual = false;
  let nothingNoted = false;
  let dueNoted = false;
  /** Der erste Upload wartet nicht mehr (er hat gewartet, die App wurde verlassen, oder Sync now) und ein Aufruf, der das Warten gerade beendet */
  let firstWriteOpen = !deps.firstPlay;
  let releaseFirstWrite: ((why: string) => void) | null = null;
  /** Runde 18: Zeitpunkt des letzten erfolgreichen Uploads, ein Upload, der gerade sofort sein muss (App verlassen, Sync now), und ein zurückgestellter Lauf */
  let lastPut = -Infinity;
  let urgent = false;
  let deferredUpload = false;
  /**
   * Runde 58, eine Regel: die Karte zeigt genau dann eine Zeit, wenn der lokale sync-relevante Stand gleich dem zuletzt bestätigten Stand von GitHub ist.
   * Verglichen wird die kanonische Form ohne Diagnosezeilen und ohne Nutzungszeit (feedTime): beide ändern sich dauernd und sind nie der Grund für "upload pending".
   * unsynced: lokal liegt etwas, das GitHub nicht hat. confirmedKey: Form des Stands, den GitHub zuletzt bestätigt hat (null: seit dem Start noch nicht abgerufen).
   */
  let unsynced = false;
  let confirmedKey: string | null = null;
  /** Abruf oder PUT laufen wirklich (nicht: Warten im Hold, zurückgestellt), und eine relevante Änderung kam, nachdem der Lauf den Stand gelesen hat */
  let inFlight = false;
  let changedInFlight = false;
  const fixDoc = (d: SyncDoc) => (deps.resolve ? deps.resolve(d) : d);
  const stripKey = (d: SyncDoc) => canon({ v: d.v, state: withoutSide(d.state) });
  /** Runde 104: wie stripKey, aber mit den Zeitstempeln (auch ein Löschen muss hochgeladen werden) */
  const contentKey = (d: SyncDoc) => canon({ v: d.v, state: withoutSide(d.state), ts: d.ts });
  /** Runde 105: Dauer jeder Prüfung je Öffnung, eine Protokollzeile beim Verlassen */
  let checkN = 0;
  let checkMax = 0;
  let checkSum = 0;
  let checkNoted = false;
  const isDirty = () => {
    const t0 = performance.now();
    const cur = deps.getState();
    // Runde 107: ohne bestätigten Stand wird nichts serialisiert, das zählt nicht in die Messung
    if (!cur || confirmedKey === null) return true;
    const d = stripKey(fixDoc(toDoc(cur))) !== confirmedKey;
    const ms = performance.now() - t0;
    checkN++;
    checkMax = Math.max(checkMax, ms);
    checkSum += ms;
    return d;
  };
  /** true: die Zeile wurde in diesem Aufruf geschrieben */
  const noteChecks = () => {
    if (checkNoted || !checkN) return false;
    checkNoted = true;
    log(`sync: dirty check n ${checkN} max ${Math.round(checkMax)} sum ${Math.round(checkSum)}`);
    return true;
  };
  const pendingNow = () => st.hasToken && unsynced && !(inFlight && !changedInFlight);
  /** Runde 105: solange eine Änderung ungeprüft ist, wird sie als ungesichert gespeichert (im Zweifel geändert, auch wenn die App gleich neu lädt) */
  const saveMeta = (lastSync: number | undefined) => void deps.saveMeta?.({ lastSync, unsynced: unsynced || maybeDirty, ...(uploadedAt === null ? {} : { uploadedAt }) });
  const persist = () => saveMeta(st.lastSync ?? undefined);
  const setUnsynced = (v: boolean) => {
    const was = unsynced;
    unsynced = v;
    set({ pending: pendingNow() });
    if (was !== v) persist();
  };
  /** Runde 105: seit der letzten Prüfung kam eine Änderung (nur ein Merker), wann zuletzt, und ob nach dem Lesen des laufenden Laufs */
  let maybeDirty = false;
  let changedAt = 0;
  let changedSinceRead = false;
  let checkTimer: ReturnType<typeof setTimeout> | undefined;
  let cancelIdle: (() => void) | null = null;
  const whenIdle = deps.whenIdle ?? ((fn: () => void) => (fn(), () => {}));
  const dropCheck = () => {
    maybeDirty = false;
    clearTimeout(checkTimer);
    checkTimer = undefined;
    cancelIdle?.();
    cancelIdle = null;
  };
  /** Frisch geprüft: ein vorgemerkter Lauf der Prüfung ist damit erledigt */
  const freshDirty = () => {
    dropCheck();
    return isDirty();
  };
  /** Die vorgemerkte Prüfung jetzt ausführen */
  const flushCheck = () => {
    if (!maybeDirty) return;
    if (!st.hasToken) return dropCheck();
    const d = freshDirty();
    if (d && inFlight && changedSinceRead) changedInFlight = true;
    if (d !== unsynced) return setUnsynced(d);
    if (!d) persist(); // den gespeicherten Zweifel zurücknehmen
    if (pendingNow() !== st.pending) set({ pending: pendingNow() });
  };
  const armCheck = (ms: number) => {
    checkTimer = setTimeout(() => {
      checkTimer = undefined;
      // Seit dem Stellen kam eine weitere Änderung: auf die Ruhe danach warten (nie länger als einmal die Ruhezeit, auch bei verstellter Uhr)
      const left = Math.min(DIRTY_CHECK_QUIET_MS, changedAt + DIRTY_CHECK_QUIET_MS - now());
      if (left > 0) return armCheck(left);
      if (deps.swiping?.()) return armCheck(DIRTY_CHECK_BUSY_MS);
      let ran = false;
      const cancel = whenIdle(() => {
        ran = true;
        cancelIdle = null;
        if (stopped) return;
        // Zwischen Zeitgeber und Ruhephase kann ein Wisch oder eine neue Änderung begonnen haben
        if (deps.swiping?.()) return armCheck(DIRTY_CHECK_BUSY_MS);
        if (now() - changedAt >= 0 && now() - changedAt < DIRTY_CHECK_QUIET_MS) return armCheck(DIRTY_CHECK_QUIET_MS);
        flushCheck();
      });
      if (!ran) cancelIdle = cancel;
    }, ms);
  };
  /** GitHub hat diesen Stand (nach erfolgreichem PUT oder weil Abruf und lokaler Stand gleich sind). Kam in der Zwischenzeit lokal etwas dazu, bleibt pending stehen. */
  const markSynced = (doc: SyncDoc) => {
    confirmedKey = stripKey(doc);
    inFlight = false;
    const t = now();
    unsynced = freshDirty();
    set({ lastSync: t, error: null, pending: pendingNow() });
    saveMeta(t);
  };
  /** Runde 104: kein Upload. Beim Verlassen kommen die Zeilen der Sitzung in den gespeicherten Stand, damit sie auch ohne Upload einen Neustart überleben. */
  const noteNothing = () => {
    if (!nothingNoted) {
      nothingNoted = true;
      log('sync: nothing to upload');
    }
    if (hidden) deps.adopt((s) => foldDiag(s, deps.diag?.() ?? []));
  };
  /** Runde 46b: die Wochenkarte wurde in diesem Lauf schon vor dem Warten auf den ersten Upload geladen */
  let digestLoaded = false;
  const openFirstWrite = (why: string) => {
    firstWriteOpen = true;
    releaseFirstWrite?.(why);
  };
  /** Wartet vor dem ersten Upload auf das erste PLAYING, höchstens FIRST_WRITE_MAX_MS. Gibt zurück, ob gewartet wurde. */
  async function holdFirstWrite(): Promise<boolean> {
    if (firstWriteOpen || !deps.firstPlay) return false;
    if (deps.firstPlayed?.()) {
      firstWriteOpen = true;
      return false;
    }
    const t0 = now();
    const fw = deps.firstWait ?? { label: 'playback', why: 'playing', maxMs: FIRST_WRITE_MAX_MS };
    log(`sync: first upload waits for ${fw.label === 'playback' ? 'first playback' : fw.label}`);
    const why = await new Promise<string>((res) => {
      const to = setTimeout(() => res('timeout'), fw.maxMs);
      const done = (w: string) => {
        clearTimeout(to);
        releaseFirstWrite = null;
        res(w);
      };
      releaseFirstWrite = done;
      void deps.firstPlay!().then(() => done(fw.why), () => done('error'));
    });
    firstWriteOpen = true;
    log(`sync: first upload released (${why}) after ${((now() - t0) / 1000).toFixed(1)} s`);
    return true;
  }
  const newestT = (l: readonly DiagEntry[]) => l.reduce((m, e) => Math.max(m, e.t), 0);
  const diagUnsynced = () => (deps.diag?.() ?? []).some((e) => e.t > lastDiagT);

  const set = (p: Partial<SyncStatus>) => {
    st = { ...st, ...p };
    deps.onStatus?.(st);
  };

  /**
   * Runde 60: Weckprüfung in der Offline-Pause. iOS meldet das online-Ereignis nicht immer (Issue 45). Der Zeitgeber liest nur isOnline(), ohne Netzabruf,
   * und startet den Sync, sobald das Netz-Urteil wieder online sagt. clearTimers() räumt ihn mit ab.
   */
  let wakeTimer: ReturnType<typeof setTimeout> | undefined;
  const armWake = () => {
    clearTimeout(wakeTimer);
    wakeTimer = setTimeout(() => {
      wakeTimer = undefined;
      if (stopped || !paused) return;
      if (!isOnline()) {
        if (now() - pausedAt >= OFFLINE_PROBE_MS) void run();
        else armWake();
        return;
      }
      paused = false;
      fails = 0;
      log('sync: back online, no online event came');
      void run();
    }, OFFLINE_WAKE_MS);
  };
  /** Runde 106: ein wegen Bewegung verschobener Lauf: Zeitgeber, Beginn des Wartens, ob alle Anlässe vom Schreib-Zeitgeber kamen, Zeile schon geschrieben */
  let busyTimer: ReturnType<typeof setTimeout> | undefined;
  let busyFrom: number | null = null;
  let busyFromTimer = false;
  let waitNoted = false;
  const dropWait = () => {
    clearTimeout(busyTimer);
    busyTimer = undefined;
    busyFrom = null;
  };
  const clearTimers = () => {
    dropWait();
    clearTimeout(wakeTimer);
    wakeTimer = undefined;
    clearTimeout(timer);
    clearTimeout(retryTimer);
    timer = retryTimer = undefined;
  };

  async function attempt(): Promise<void> {
    const token = await deps.getToken();
    // Ein Token, das eben noch da war und jetzt nicht lesbar ist (Speicher kurz gestört), gilt nie als entfernt:
    // nur tokenChanged() (Nutzer setzt oder entfernt es) ändert hasToken. Hier nur später noch einmal versuchen.
    if (!token && st.hasToken) throw new SyncError('offline', 'The token could not be read just now. Will retry.');
    set({ hasToken: !!token });
    if (!token) {
      set({ error: null });
      return;
    }
    const key = await deps.getKey();
    if (!key) throw new SyncError('setup', 'Sync needs the unlock key on this device. Open your unlock link here once more.');
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      const remote = await readRemote(token, deps.fetchImpl);
      const lines = deps.diag?.() ?? [];
      let remoteDoc: SyncDoc | null = null;
      /** Stand auf GitHub, wie er liegt (kann alte IDs haben): nur dann entfällt das Schreiben, wenn der zusammengeführte Stand genau so schon dort liegt */
      let rawKey = '';
      let rawDoc: SyncDoc | null = null;
      const fix = (d: SyncDoc) => (deps.resolve ? deps.resolve(d) : d);
      if (remote) {
        try {
          remoteDoc = await decryptDoc(key, remote.text);
        } catch (e) {
          if (e instanceof CryptoFail) throw new SyncError(e.kind, e.message);
          throw e;
        }
        if (remoteDoc.v > SYNC_VERSION) throw new SyncError('format', 'The sync file is from a newer version of Core. Update the app.');
        rawKey = canon(remoteDoc);
        rawDoc = remoteDoc;
        remoteDoc = fix(remoteDoc);
      }
      const cur = deps.getState();
      if (!cur) return;
      changedInFlight = changedSinceRead = false;
      const local = withDiag(fix(toDoc(cur)), lines);
      let merged = remoteDoc ? mergeDocs(local, remoteDoc) : local;
      const mergedKey = canon(merged);
      // Lokal fehlt etwas von GitHub: übernehmen. Die Funktion rechnet gegen den neuesten Zustand, nicht gegen den von eben.
      if (remoteDoc && mergedKey !== canon(local)) {
        const r = remoteDoc;
        deps.adopt((s) => {
          const m = mergeDocs(withDiag(fix(toDoc(s)), lines), r);
          return canon(m) === canon(toDoc(s)) ? s : applyDoc(s, m);
        });
      }
      // Runde 57: Abruf geglückt, auch wenn noch nichts hochgeladen ist. Ein alter Fehler (zum Beispiel vom Abruf) gilt nicht mehr.
      set({ error: null });
      if (remoteDoc && mergedKey === rawKey) {
        lastDiagT = Math.max(lastDiagT, newestT(lines));
        manual = false;
        noteNothing();
        markSynced(remoteDoc);
        return;
      }
      // Runde 106: Lesen und Zusammenführen oben, Vergleichen und Packen unten sind je ein langer synchroner Block. Dazwischen einmal Luft holen (nicht verdeckt, nicht bei Sync now).
      // Eine Änderung in dieser Lücke zählt wie eine während des Uploads (changedSinceRead).
      if (!hidden && !urgent) {
        await nextTask();
        if (stopped) return;
        // Runde 107: was seit dem Lesen geändert wurde, ist nicht in diesem Upload. Die Anzeige bleibt dann auf "upload pending".
        if (changedSinceRead) changedInFlight = true;
      }
      // Runde 104: verglichen wird mit dem, was wirklich auf GitHub liegt. Ist der Inhalt gleich, wartet die Nebensache. Sync now lädt immer.
      // Ohne bekannten letzten Upload oder bei verstellter Uhr wird hochgeladen.
      if (remoteDoc && rawDoc && !manual && contentKey(merged) === contentKey(rawDoc)) {
        const age = uploadedAt === null ? -1 : now() - uploadedAt;
        if (age >= 0 && age <= SIDE_UPLOAD_AFTER_MS) {
          noteNothing();
          markSynced(remoteDoc);
          return;
        }
        if (!dueNoted) {
          dueNoted = true;
          log('sync: upload due (log only)');
        }
      }
      // Runde 57/58: ab hier ist ein Upload nötig. Unterscheiden sich nur Nutzungszeit und Diagnose von GitHub (Ticks), ist der Stand bestätigt und die Karte bleibt bei der Zeit. Sonst steht sie bis zum PUT auf "upload pending".
      if (remoteDoc && stripKey(merged) === stripKey(remoteDoc)) {
        const t = now();
        confirmedKey = stripKey(remoteDoc);
        unsynced = freshDirty();
        set({ lastSync: t, error: null, pending: pendingNow() });
        saveMeta(t);
      } else {
        inFlight = false;
        setUnsynced(true);
      }
      // Runde 18: höchstens ein Upload je UPLOAD_GAP_VISIBLE_MS und keiner, solange ein Moment lädt. Zurückgestellt bleibt pending stehen, ein Zeitgeber holt es nach.
      const wait = uploadWait();
      if (wait > 0) {
        deferredUpload = true;
        clearTimeout(timer);
        timer = setTimeout(() => void run(false, true), wait);
        return;
      }
      // Runde 12: vor dem ersten Schreiben warten, bis der erste Moment spielt. Lesen und Zusammenführen sind schon geschehen und blieben davon unberührt.
      // Runde 46b: die Wochenkarte wartet nicht hinter dem ersten Upload (das Warten dauert bis zu zwei Minuten, ein zweites Gerät bekäme die Karte sonst erst danach)
      if (!firstWriteOpen && deps.firstPlay && !deps.firstPlayed?.()) {
        await loadDigest();
        digestLoaded = true;
        if (stopped) return;
      }
      // Runde 58: im Warten auf das erste PLAYING läuft nichts: die Karte zeigt die Zeit oder "upload pending", nicht bis zu zwei Minuten "syncing…"
      const holding = !firstWriteOpen && !!deps.firstPlay;
      if (holding) set({ running: false, pending: pendingNow() });
      const held = await holdFirstWrite();
      if (holding && !stopped) set({ running: true, pending: pendingNow() });
      if (held) {
        if (stopped) return;
        // Runde 46: das Warten kann bis zu zwei Minuten dauern, der zusammengeführte Stand wird aus dem jetzigen lokalen neu gebildet (ohne Netz, derselbe Stand von GitHub)
        const cur2 = deps.getState();
        changedInFlight = changedSinceRead = false;
        if (cur2) merged = remoteDoc ? mergeDocs(withDiag(fix(toDoc(cur2)), deps.diag?.() ?? []), remoteDoc) : withDiag(fix(toDoc(cur2)), deps.diag?.() ?? []);
      }
      try {
        inFlight = true; // Upload läuft wirklich: "syncing…", bis eine Änderung dazukommt
        set({ pending: pendingNow() });
        const stats = { bytes: 0 };
        const pack: PackStats = { raw: 0, packed: 0, compressed: false };
        const pk0 = performance.now();
        const body = await encryptDoc(key, merged, pack);
        const packMs = Math.round(performance.now() - pk0);
        log(pack.compressed ? `sync: packed ${Math.round(pack.raw / 1000)} kB to ${Math.round(pack.packed / 1000)} kB in ${packMs} ms` : `sync: not packed ${Math.round(pack.raw / 1000)} kB (no gzip here)`);
        const t0 = now();
        await writeRemote(token, body, remote?.sha ?? null, `core state ${new Date(now()).toISOString()}`, deps.fetchImpl, stats);
        log(`sync: PUT ok ${Math.round(stats.bytes / 1000)} kB in ${((now() - t0) / 1000).toFixed(1)} s${putFails > 0 ? ` (try ${putFails + 1})` : ''}`);
        putFails = 0;
        putBase = 0;
        lastPut = now();
        uploadedAt = now();
        manual = false;
        leaveNow = false;
        lastDiagT = Math.max(lastDiagT, newestT(lines));
        markSynced(merged);
        return;
      } catch (e) {
        inFlight = false;
        set({ pending: pendingNow() });
        if (e instanceof SyncError && e.kind === 'conflict' && i < MAX_ATTEMPTS - 1) continue;
        if (e instanceof SyncError && e.kind === 'conflict') throw new SyncError('server', 'The sync file keeps changing. Will retry.');
        throw e;
      }
    }
  }

  /** Wochenkarte laden. Sie ist optional: jeder Fehler (kein Netz, Datei fehlt, anderer Schlüssel) lässt den Sync unberührt, der nächste Lauf versucht es erneut. */
  async function loadDigest(): Promise<void> {
    if (!deps.adoptDigest) return;
    try {
      const token = await deps.getToken();
      const key = token ? await deps.getKey() : null;
      if (!token || !key) return;
      const remote = await readRemote(token, deps.fetchImpl, DIGEST_PATH);
      if (!remote || remote.sha === digestSha) return;
      deps.adoptDigest(await decryptLatest(key, remote.text));
      digestSha = remote.sha;
    } catch {
      /* Wochenkarte bleibt, wie sie ist */
    }
  }

  /** Runde 18: wie lange ein Upload jetzt noch warten muss (0: darf). Beim Verlassen der App und bei Sync now nie, ein ladender Moment hält ihn zurück. */
  let busySince = 0;
  /** Runde 65: die App wurde gerade verdeckt, der nächste Upload geht sofort. Danach gilt der Abstand. */
  let leaveNow = false;
  /** Runde 65: die Zeile "upload deferred" steht einmal je Wartephase */
  let deferNoted = false;
  let gateSince = 0;
  const uploadWait = () => {
    // Runde 46: ein Moment, der noch keine 5 s spielt oder stockt, bekommt das Netz für sich (höchstens UPLOAD_BUSY_MAX_MS am Stück, danach läuft der Upload trotzdem)
    if (!urgent && !hidden && deps.playGate) {
      const g = deps.playGate();
      if (g > 0) {
        gateSince ||= now();
        if (now() - gateSince < UPLOAD_BUSY_MAX_MS) return g;
      } else gateSince = 0;
    } else gateSince = 0;
    // Runde 65: Mindestabstand und Sperre durch ladende Momente gelten immer (vorher nur im schwachen Netz, sonst ging nach fast jedem Moment ein Upload raus).
    // Sofort: Sync now, und der erste Upload nach dem Verdecken der App (leaveNow). Danach gilt der Abstand auch verdeckt, ein zurückgestellter Upload wird vom Zeitgeber nachgeholt.
    if (urgent || (hidden && leaveNow)) {
      busySince = 0;
      deferNoted = false;
      return 0;
    }
    if (!hidden && deps.uploadBusy?.()) {
      busySince ||= now();
      if (now() - busySince < UPLOAD_BUSY_MAX_MS) return UPLOAD_BUSY_RECHECK_MS;
    } else busySince = 0;
    const gap = deps.uploadGapMs ?? UPLOAD_GAP_VISIBLE_MS;
    const left = Math.max(0, lastPut + gap - now());
    if (left > 0 && !deferNoted) {
      deferNoted = true;
      log(`sync: upload deferred ${Math.round(left / 1000)} s (gap)`);
    }
    if (left === 0) deferNoted = false;
    return left;
  };

  async function run(force = false, fromTimer = false): Promise<void> {
    if (stopped) return;
    // Runde 106: der Lauf serialisiert den ganzen Stand mehrfach. Bewegt der Nutzer gerade etwas, beginnt er erst in der nächsten Ruhe (höchstens RUN_BUSY_MAX_MS),
    // alle Anlässe bis dahin werden zu einem Lauf. Verdeckt und bei Sync now nie. Steht vor der Offline-Prüfung, damit die erst beim wirklichen Start gilt.
    if (!force && !urgent && !hidden && !active && deps.swiping?.()) {
      busyFrom ??= now();
      const waited = now() - busyFrom;
      if (waited >= 0 && waited < RUN_BUSY_MAX_MS) {
        busyFromTimer = busyTimer === undefined ? fromTimer : busyFromTimer && fromTimer;
        clearTimeout(busyTimer);
        busyTimer = setTimeout(() => {
          busyTimer = undefined;
          void run(false, busyFromTimer);
        }, RUN_BUSY_STEP_MS);
        return;
      }
    }
    // Ein Anlass, der nicht vom Schreib-Zeitgeber kam, verliert sein Recht auf den Abruf nicht
    if (busyTimer !== undefined) fromTimer &&= busyFromTimer;
    if (busyFrom !== null) {
      if (!waitNoted) {
        waitNoted = true;
        log(`sync: run waited ${Math.round(Math.max(0, now() - busyFrom))} ms (busy)`);
      }
      dropWait();
    }
    // Runde 60: offline kein Netzabruf aus Zeitgebern. Eine Zeile beim Übergang, danach Ruhe bis zur Rückkehr (online-Ereignis, Vordergrund oder Sync now).
    const probe = !force && paused && !isOnline() && now() - pausedAt >= OFFLINE_PROBE_MS;
    if (probe) {
      paused = false;
      log('sync: offline for 30 min, one try');
    }
    if (!force && !probe && !isOnline()) {
      if (!paused) {
        paused = true;
        pausedAt = now();
        log('sync: offline, paused');
      }
      clearTimers();
      armWake();
      return;
    }
    if (paused && !force) {
      if (now() - pausedAt < PAUSE_MAX_MS) return;
      paused = false;
      log('sync: pause ended after 5 min, no online event came');
    }
    if (active) {
      again = true;
      return active;
    }
    clearTimeout(timer);
    // Runde 18: der Schreib-Zeitgeber prüft die Drossel vor jedem Netzzugriff, damit das Warten keine Downloads kostet. Die Änderung bleibt vorgemerkt (pending).
    if (fromTimer && pending) {
      const w = uploadWait();
      if (w > 0) {
        timer = setTimeout(() => void run(false, true), w);
        return;
      }
    }
    const startRev = rev;
    active = (async () => {
      inFlight = true;
      changedInFlight = false;
      set({ running: true, pending: pendingNow() });
      try {
        deferredUpload = false;
        digestLoaded = false;
        await attempt();
        if (!digestLoaded) await loadDigest();
        if (fails > 0) log(`sync: ok again after ${fails} failed ${fails === 1 ? 'run' : 'runs'}`);
        fails = 0;
        clearTimeout(retryTimer);
        if (rev === startRev && !deferredUpload) pending = false;
      } catch (e) {
        const err = e instanceof SyncError ? e : new SyncError('server', 'Sync failed. Will retry.');
        set({ error: err.message });
        // Runde 100: Zeitlimit oder fetch-Fehler (where gesetzt): ein überstimmtes Netz-Urteil gleich nachprüfen
        if (err.kind === 'offline' && err.where) recheckNet('sync error');
        // Welche Anfrage scheitert und womit, statt nur "No connection" (Issue 45)
        const fastPut = err.kind === 'offline' && err.where === 'PUT contents';
        if (fastPut) putFails++;
        log(err.bytes ? `${err.diagLine} (${Math.round(err.bytes / 1000)} kB, try ${putFails})` : err.diagLine);
        if (err.retry) {
          fails++;
          clearTimeout(retryTimer);
          // Schnelle Wiederholung nur solange die App sichtbar ist. Verborgen holt visible(true) es sofort nach.
          if (!fastPut) retryTimer = setTimeout(() => void run(), retryDelay(fails));
          else if (!hidden) retryTimer = setTimeout(() => void run(), uploadRetryDelay(putFails - putBase));
        }
      } finally {
        inFlight = false;
        set({ running: false, pending: pendingNow() });
      }
    })();
    try {
      await active;
    } finally {
      active = null;
    }
    if (again) {
      again = false;
      if (pending || manual) await run();
    }
  }

  return {
    poke(soft = false) {
      if (stopped) return;
      rev++;
      pending = true;
      // Runde 58: eine Änderung am sync-relevanten Stand (keine Nutzungszeit, keine Diagnose) macht die Zeile zu "upload pending".
      // Runde 105: hier nur ein Merker, geprüft wird in der nächsten Ruhephase. Verdeckt gibt es keinen Wisch, und ein Zeitgeber käme vielleicht nicht mehr: sofort.
      if (!soft && st.hasToken) {
        const first = !maybeDirty;
        maybeDirty = true;
        changedAt = now();
        if (first && !unsynced) persist(); // billig: nur die kleine SyncMeta, kein Serialisieren des Stands
        if (inFlight) changedSinceRead = true;
        if (hidden) flushCheck();
        else if (!checkTimer && !cancelIdle) armCheck(DIRTY_CHECK_QUIET_MS);
      }
      // Weiche Änderung (Nutzungszeit-Tick): startet die Frist nur, wenn keine läuft, schiebt eine laufende nie weiter
      if (soft && timer) return;
      clearTimeout(timer);
      timer = setTimeout(() => void run(false, true), WRITE_DELAY_MS);
    },
    syncNow() {
      manual = true;
      urgent = true;
      openFirstWrite('sync now');
      return run(true).finally(() => {
        urgent = false;
      });
    },
    visible(v) {
      if (stopped) return;
      hidden = !v;
      if (v) leaveNow = false;
      if (v) nothingNoted = dueNoted = waitNoted = false;
      if (v && checkNoted) {
        // neue Öffnung: die Messung beginnt von vorn
        checkNoted = false;
        checkN = checkMax = checkSum = 0;
      }
      if (v) putBase = putFails;
      // Zurück im Vordergrund gilt eine Offline-Pause nicht mehr: iOS meldet das online-Ereignis nicht immer, die Pause blieb dann für immer (Issue 45).
      // Ist das Netz wirklich weg, scheitert der Lauf und die Wiederholung (15 s, 1 min, 5 min) übernimmt.
      if (v && paused && isOnline()) {
        paused = false;
        fails = 0;
        clearTimers();
        log('sync: pause ended on foreground, no online event came');
      }
      // Beim Verlassen sofort schreiben, was noch wartet. Beim Zurückkommen laden, was das andere Gerät geschrieben hat.
      // Runde 105: die vorgemerkte Prüfung nachholen, damit "upload pending" gespeichert ist, bevor die App verschwindet
      if (!v) flushCheck();
      // Vor der Messzeile bestimmt, damit sie selbst keinen Lauf auslöst
      // Runde 106: ein verschobener Lauf zählt als offen und wird beim Verdecken sofort nachgeholt
      const idle = !v && !pending && !timer && !busyTimer && !diagUnsynced();
      const noted = !v && noteChecks();
      if (idle) {
        leaveNow = true;
        openFirstWrite('app left');
        if (noted) {
          const lines = deps.diag?.() ?? [];
          // Runde 107: die eigene Messzeile zählt nicht als neue Diagnose, sonst startet das folgende pagehide ihretwegen einen Lauf
          lastDiagT = Math.max(lastDiagT, newestT(lines));
          deps.adopt((s) => foldDiag(s, lines));
        }
        return;
      }
      if (!v) {
        leaveNow = true;
        openFirstWrite('app left');
      }
      // Runde 18: verdeckt gilt die Drossel nicht (hidden ist oben gesetzt), nichts geht verloren
      void run();
    },
    offline() {
      if (stopped) return;
      const was = paused;
      paused = true;
      pausedAt = now();
      // Wartende Schreib- und Wiederholungstimer ruhen. pending bleibt stehen, der Lauf nach der Rückkehr holt alles nach.
      clearTimers();
      if (!was) log('sync: offline, paused');
      // Bleibt das online-Ereignis aus, versucht es der Sync nach PAUSE_MAX_MS von selbst, aber nur wenn der Browser das Netz nicht als weg meldet
      if (isOnline()) retryTimer = setTimeout(() => void run(), PAUSE_MAX_MS);
      else armWake();
    },
    online() {
      if (stopped) return;
      paused = false;
      fails = 0;
      clearTimers();
      if (st.hasToken) void run();
    },
    async tokenChanged() {
      fails = 0;
      st = { ...st, error: null };
      const token = await deps.getToken();
      set({ hasToken: !!token, error: null });
      if (token) await run();
    },
    status: () => st,
    async start() {
      stopped = false;
      const meta = await deps.loadMeta?.();
      const token = await deps.getToken();
      unsynced = !!token && !!meta?.unsynced;
      uploadedAt ??= meta?.uploadedAt ?? null;
      set({ hasToken: !!token, lastSync: meta?.lastSync ?? null, pending: !!token && unsynced });
      if (token) await run();
    },
    stop() {
      stopped = true;
      clearTimers();
      dropCheck();
    },
  };
}
