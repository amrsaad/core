// Runde 15: Vorrang für den aktiven Stream-Moment. Reine Funktionen ohne Browser, damit die Reihenfolge testbar ist.
// Nachbarn (idx+1, idx+2) laden erst, wenn der aktive Moment stabil spielt, einer nach dem anderen. Stockt der aktive Moment, wird das
// laufende Vorladen angehalten. Hängt der aktive Moment schon am Start, darf der nächste Nachbar nach DEADLINE_MS trotzdem laden.

import { streamKind } from './preload';
import type { Form } from './form';
import type { Moment } from './types';

/** Spielt seit so langer Zeit ohne waiting: stabil (ms) */
export const STABLE_PLAYING_MS = 2000;
/** readyState 4 mit so viel Puffer vor der Abspielposition: stabil (Sekunden) */
export const STABLE_AHEAD_S = 8;
/** Waiting länger als das gilt als Stockung (ms) */
export const STALL_MS = 300;
/** Ohne stabilen Start nach dieser Zeit darf der nächste Nachbar trotzdem laden (ms). Gilt auch für den übernächsten nach dem nächsten. */
export const DEADLINE_MS = 6000;
/** Erholung: waiting länger als das, obwohl der Moment schon gespielt hat (ms) */
export const RECOVER_AFTER_MS = 3000;
/** Höchstens so viele Erholungsversuche je Moment */
export const RECOVER_MAX = 2;

/** Was der Feed vom aktiven Moment sieht */
export interface ActiveObs {
  /** Der aktive Moment hat in dieser Sitzung schon PLAYING erreicht */
  playedBefore: boolean;
  /** Element spielt (nicht paused, Ereignis playing kam) */
  playing: boolean;
  /** Zeit seit dem letzten playing ohne waiting dazwischen (ms), 0 wenn nicht spielend */
  playingMs: number;
  /** Zeit seit dem letzten waiting ohne playing danach (ms), 0 wenn nicht wartend */
  waitingMs: number;
  /** readyState des aktiven Elements */
  rs: number;
  /** Sekunden Puffer vor der Abspielposition (aus buffered) */
  ahead: number;
  /** Der Nutzer hat angehalten: keine Konkurrenz um die Leitung, Nachbarn dürfen laden */
  userPaused: boolean;
  /** Zeit seit dem Wechsel auf diesen Moment (ms) */
  sinceMs: number;
  /** Runde 19: schwaches Netz (isWeakNet): nur der nächste Nachbar, erst nach WEAK_STABLE_MS stabilem Spiel, keine Frist. Fehlt: Netz gut. */
  weak?: boolean;
  /**
   * Runde 41 (Schalter VIDEO_SWITCH): Frist, nach der der nächste Nachbar bei einem aktiven Moment ohne erstes Bild laden darf (ms), auch im schwachen Netz.
   * Fehlt: DEADLINE_MS, im schwachen Netz keine Frist. Der Feed setzt SWITCH_MS, wenn VIDEO_SWITCH an ist.
   */
  deadlineMs?: number;
}

/**
 * Runde 41, Schalter: Video wartet nicht mehr auf einen Moment, der kein erstes Bild bekommt (Gerätediag 25.11.: vier Wechsel 4334, 3551, 314, 5224 ms, zwei YouTube-Momente
 * kamen nie zum Laufen, während kein Nachbar bereit war, weil "active not stable" das Vorladen sperrte). Aus: false, dann gilt das Verhalten von Runde 40.
 * Was er einschaltet: (1) der nächste Nachbar lädt nach SWITCH_MS vor, auch im schwachen Netz, (2) ein bereiter HLS-Nachbar ersetzt nach SWITCH_MS einen aktiven Moment
 * ohne erstes Bild (switchCall), (3) im schwachen Netz lädt ein HLS-Moment hinter einem YouTube-Nachbarn mit vor (hlsBehindYt).
 */
export const VIDEO_SWITCH = true;
/** Ohne erstes Bild nach so langer Zeit wechselt die App auf einen bereiten Nachbarn und lässt den Nachbarn vorladen (ms). Die Messgröße des Nutzers: kein Wechsel über 3 s. */
export const SWITCH_MS = 3000;
/**
 * Runde 65 (Gerätediag 06.12.): ein Stream-Moment (HLS, MP4) ohne erstes Bild liess den nächsten Nachbarn erst nach SWITCH_MS laden (3,1 s), der Nachbar brauchte noch 1,6 s bis canplay,
 * der Wechsel kam nach 5,1 s. Jetzt lädt der nächste Nachbar nach PRELOAD_EARLY_MS, wenn ein Stream-Moment bis dahin kein erstes Bild hat. Für YouTube-Momente bleibt SWITCH_MS (der Player puffert dort legitim 3 bis 5 s).
 */
export const PRELOAD_EARLY_MS = 1000;
/**
 * Runde 65: Wechsel auf einen bereiten Nachbarn, wenn ein Stream-Moment (nicht YouTube) so lange kein erstes Bild hat (ms). Nicht unter 2 s: Streams im Mobilnetz brauchen bis zum ersten Bild oft 1 bis 2 s,
 * ein Wechsel davor verwürfe Momente, die gleich gelaufen wären. Bei 2,5 s ist der früh geladene Nachbar (1 s Start plus rund 1,6 s bis canplay) gerade bereit. Der verlassene Moment bleibt ungesehen.
 */
export const SWITCH_STREAM_MS = 2500;
/** Schalter nur für (3): im schwachen Netz zählt ein HLS-Moment hinter einem YouTube-Moment als nächster Vorlade-Kandidat (YouTube lädt auf iOS nur per cue und startet im Weak-Netz unsicher) */
export const HLS_BEHIND_YT = true;

/**
 * Runde 84: wie der aktuelle Moment an die Reihe kam. swipe, tap (Taste, Tastatur, Liste) und tab (Reiterwechsel) hat der Nutzer selbst angesteuert,
 * auto kam ohne sein Zutun (automatisches Weiterschalten am Ende eines Moments, Überspringen durch die App, Start der App ohne Reiterwechsel).
 */
export type Reach = 'swipe' | 'tap' | 'tab' | 'auto';
/** Runde 84: Herkunft des allerersten Moments nach App-Start oder Reiterwechsel: wer die App öffnet, will genau diesen Moment sehen. Er gilt als vom Nutzer angesteuert, nie als automatisch. */
export const START_REACH: Reach = 'tab';
/** Runde 84: Ein vom Nutzer angesteuerter Moment ohne erstes Bild wird bis zu dieser Zeit nie automatisch ersetzt, danach steht die Tippfläche (ms). Kein Skip, auch nicht im guten Netz. */
export const USER_LOAD_GRACE_MS = 12000;
/** Runde 84: ohne Zutun des Nutzers angekommener Moment: im schwachen Netz erst nach so langer Zeit ohne erstes Bild ersetzen (statt SWITCH_MS), ms */
export const SWITCH_AUTO_WEAK_MS = 6000;
export const isUserReach = (r: Reach | undefined): boolean => r === 'swipe' || r === 'tap' || r === 'tab';

export type SwitchCall =
  /** Nichts tun */
  | { call: 'none' }
  /** Kein Nachbar bereit (Zeile in der Diag, einmal je Moment) */
  | { call: 'no-ready' }
  /** Auf den Moment idx + offset wechseln */
  | { call: 'go'; offset: 1 | 2 }
  /** Runde 84: der Moment wäre ersetzt worden, ist aber vom Nutzer angesteuert und lädt noch (weniger als USER_LOAD_GRACE_MS): Ladezustand bleibt, kein Wechsel */
  | { call: 'hold' }
  /** Runde 84: vom Nutzer angesteuert, USER_LOAD_GRACE_MS ohne erstes Bild: Tippfläche statt Wechsel */
  | { call: 'tap' };

/**
 * Wann ein Moment ohne erstes Bild ersetzt wird. waitedMs: Zeit ohne Bild seit dem Wechsel auf ihn. playedBefore: er hat schon gespielt (dann nie ersetzen, eine Stockung
 * mitten im Spiel ist kein nie startender Moment). ready1, ready2: der nächste und der übernächste Moment haben ihr erstes Bild (HLS mit Daten). Der nächste hat Vorrang.
 * Ein Moment, den der Nutzer angehalten hat, bleibt stehen.
 * Runde 84: reach sagt, wie der Moment an die Reihe kam. Ein vom Nutzer angesteuerter Moment (swipe, tap, tab) wird nie ersetzt, solange weniger als USER_LOAD_GRACE_MS vergangen
 * sind und der Player nicht im Fehlerzustand ist (playerError: dann gilt die Frist wie bisher). Danach kommt die Tippfläche ('tap'), nie ein Wechsel.
 * Ein Moment mit reach auto (oder ohne Angabe) wird wie bisher ersetzt, im schwachen Netz (weakNet) aber erst nach SWITCH_AUTO_WEAK_MS.
 */
export function switchCall(o: { enabled?: boolean; waitedMs: number; playedBefore: boolean; userPaused: boolean; ready1: boolean; ready2: boolean; /** Runde 65: der aktive Moment ist ein Stream (nicht YouTube): Frist SWITCH_STREAM_MS statt SWITCH_MS */ stream?: boolean; /** Runde 73: der Nutzer hat die Tippfläche dieses Moments angetippt, er hat ihn gewählt: nie ersetzen */ tapped?: boolean; /** Runde 84: wie der Moment an die Reihe kam */ reach?: Reach; /** Runde 84: schwaches Netz erkannt */ weakNet?: boolean; /** Runde 84: Player im Fehlerzustand */ playerError?: boolean }): SwitchCall {
  if (!(o.enabled ?? VIDEO_SWITCH) || o.tapped || o.playedBefore || o.userPaused) return { call: 'none' };
  const base = o.stream ? SWITCH_STREAM_MS : SWITCH_MS;
  if (isUserReach(o.reach) && !o.playerError) {
    if (o.waitedMs >= USER_LOAD_GRACE_MS) return { call: 'tap' };
    return o.waitedMs >= base ? { call: 'hold' } : { call: 'none' };
  }
  const limit = !o.playerError && o.weakNet ? Math.max(base, SWITCH_AUTO_WEAK_MS) : base;
  if (o.waitedMs < limit) return { call: 'none' };
  if (o.ready1) return { call: 'go', offset: 1 };
  if (o.ready2) return { call: 'go', offset: 2 };
  return { call: 'no-ready' };
}

/** Runde 41 (3): im schwachen Netz ist ein HLS-Moment auf Rang 2 hinter einem YouTube-Moment auf Rang 1 der eigentliche nächste Kandidat und lädt wie ein Rang-1-Nachbar */
export function hlsBehindYt(o: { enabled?: boolean; weak: boolean; rank: 1 | 2; rank1IsYoutube: boolean; selfIsHls: boolean }): boolean {
  return (o.enabled ?? HLS_BEHIND_YT) && o.weak && o.rank === 2 && o.rank1IsYoutube && o.selfIsHls;
}

/** Runde 19: so lange gilt das Netz nach einem Anlass als schwach (ms) */
export const WEAK_VIDEO_MS = 5 * 60_000;
/** Runde 19: Wisch bis playing länger als das ist ein Anlass für "schwaches Netz" (ms) */
export const SLOW_START_MS = 3000;
/** Runde 19: im schwachen Netz lädt der nächste Nachbar erst, wenn der aktive so lange am Stück ohne waiting spielt (ms) */
export const WEAK_STABLE_MS = 3000;

/** Runde 19: Wisch bis playing (ms) war so langsam, dass das Netz als schwach gilt */
export function slowStart(ms: number): boolean {
  return ms > SLOW_START_MS;
}

/** Runde 19: Ende des Merkers, wenn jetzt ein Anlass vorliegt */
export function weakUntil(now: number): number {
  return now + WEAK_VIDEO_MS;
}

/** Runde 19: schwaches Netz: der eigene Merker läuft noch, oder der Merker des Audio-Decks ist gesetzt */
export function isWeakNet(o: { until: number; now: number; deckWeak: boolean }): boolean {
  return o.until > o.now || o.deckWeak;
}

/** Runde 19: so viele Nachbarn dürfen vorladen (schwaches Netz: einer, sonst zwei) */
export function neighborBudget(weak: boolean): 1 | 2 {
  return weak ? 1 : 2;
}

/** Runde 19: stabil im schwachen Netz: spielt WEAK_STABLE_MS am Stück ohne waiting (der Puffer-Kurzschluss aus isStable gilt hier nicht) */
export function isWeakStable(a: Pick<ActiveObs, 'playing' | 'playingMs' | 'waitingMs'>): boolean {
  return a.playing && a.waitingMs === 0 && a.playingMs >= WEAK_STABLE_MS;
}

// Runde 19: Startüberwachung eines YouTube-Moments nach dem Startbefehl in der Geste (iOS). Der erste Befehl verpufft oft (Zustand 3, dann -1),
// darum früh und gestaffelt nachstoßen, solange die Nutzeraktivierung von iOS noch gilt. Reine Funktion, der Feed führt sie aus.
/** Erster Wiederholungsversuch, wenn der Player so lange nach dem Befehl nicht in Zustand 1 oder 3 ist (ms) */
export const START_RETRY_FIRST_MS = 800;
/** Zweiter Versuch so lange nach dem ersten (ms) */
export const START_RETRY_NEXT_MS = 2000;
/** Höchstens so viele Wiederholungsversuche vor der Tippfläche */
export const START_RETRY_MAX = 2;
/**
 * Tippfläche so lange nach dem Startbefehl, wenn weder Spielen noch ein Versuch geholfen hat (ms). Bleibt bei 6 s: im Mobilfunk puffert der Player oft
 * 4 bis 5 s im Zustand 3, eine frühere Tippfläche wäre dort ein Fehlalarm. Die Gewinne liegen bei den Versuchen, nicht bei der Tippfläche.
 */
export const START_GIVEUP_MS = 6000;
/** Prüftakt, solange ein Versuch am Zustand 3 scheitert (ms) */
export const START_POLL_MS = 250;
/**
 * Runde 72: Start ohne Geste (automatisches Weiterschalten am Clip-Ende, iOS lässt dort oft kein Abspielen zu). Steht der Player nach einem Wiederholungsversuch
 * so lange noch in -1, 5 oder 2, kommt die Tippfläche sofort, ohne die restlichen Sekunden bis START_GIVEUP_MS (ms). Ein zweiter Versuch ohne Geste hilft dort nicht.
 */
export const START_AUTO_TAP_MS = 1000;
/** Runde 114: Start in der Geste, Player nach dem ersten Wiederholungsversuch weiter auf -1: Tippfläche so lange nach dem Startbefehl (ms), der Versuch bekommt mindestens START_AUTO_TAP_MS */
export const START_GESTURE_TAP_MS = 2000;

export type StartCall =
  /** Noch nichts tun, in waitMs erneut prüfen */
  | { call: 'wait'; waitMs: number }
  /** playVideo erneut senden (try = laufende Nummer ab 1) */
  | { call: 'retry'; try: number }
  /** Tippfläche zeigen (auto: Start ohne Geste, Runde 72) */
  | { call: 'tap'; auto?: boolean };

/**
 * Was die Startüberwachung jetzt tut. st = Zustand des Players, tries = bisherige Wiederholungen, sinceCmdMs = Zeit seit dem Startbefehl in der Geste,
 * sinceTryMs = Zeit seit dem letzten Wiederholungsversuch (egal bei tries 0). Zustand 3 (puffert) und 1 (spielt) bekommen nie einen Versuch (Regel aus Runde 17).
 * Versuche nur bei -1, 5 oder 2. Die Tippfläche kommt nach START_GIVEUP_MS, auch wenn der Player puffert (wie bisher).
 * Runde 114: Start in der Geste, Zustand -1 und der erste Versuch ohne Erfolg: Tippfläche schon nach START_GESTURE_TAP_MS. Zustand 3 bleibt ausgenommen.
 * Runde 72: noGesture (Start ohne Geste durch automatisches Weiterschalten): steht der Player in -1, 5 oder 2, nachdem ein Wiederholungsversuch START_AUTO_TAP_MS
 * zurückliegt, kommt die Tippfläche sofort (auto: true). Im Zustand 3 gilt unverändert die Grenze START_GIVEUP_MS, und auch dort kommt sie mit auto: true.
 */
export function startWatchCall(o: { own?: boolean; st: number; tries: number; sinceCmdMs: number; sinceTryMs: number; noGesture?: boolean }): StartCall {
  const auto = !!o.noGesture;
  if (o.sinceCmdMs >= START_GIVEUP_MS) return auto ? { call: 'tap', auto } : { call: 'tap' };
  const giveIn = START_GIVEUP_MS - o.sinceCmdMs;
  const retryable = o.st === -1 || o.st === 5 || o.st === 2;
  if (auto && o.tries >= 1 && retryable) {
    const tapIn = START_AUTO_TAP_MS - o.sinceTryMs;
    return tapIn <= 0 ? { call: 'tap', auto } : { call: 'wait', waitMs: Math.max(1, Math.min(tapIn, giveIn)) };
  }
  // Nach einem Versuch ohne Geste im Zustand 3: im Prüftakt weiter beobachten, damit ein Rückfall auf -1, 5 oder 2 sofort zur Tippfläche führt
  if (auto && o.tries >= 1) return { call: 'wait', waitMs: Math.max(1, Math.min(START_POLL_MS, giveIn)) };
  // Runde 114: in der Geste bleibt -1 nach einem Versuch fast immer -1, nicht bis START_GIVEUP_MS warten
  // own: eigenes Video (kein YouTube). Dort kann -1 auch nur "lädt noch" heißen, die frühe Tippfläche gilt nur für YouTube.
  if (!auto && !o.own && o.tries >= 1 && o.st === -1) {
    const tapIn = Math.max(START_GESTURE_TAP_MS - o.sinceCmdMs, START_AUTO_TAP_MS - o.sinceTryMs);
    return tapIn <= 0 ? { call: 'tap' } : { call: 'wait', waitMs: Math.max(1, Math.min(tapIn, giveIn)) };
  }
  if (o.tries >= START_RETRY_MAX) return { call: 'wait', waitMs: Math.max(1, giveIn) };
  const dueIn = o.tries === 0 ? START_RETRY_FIRST_MS - o.sinceCmdMs : START_RETRY_NEXT_MS - o.sinceTryMs;
  // Runde 114: nach dem ersten Versuch spätestens zu START_GESTURE_TAP_MS wieder prüfen, auch wenn der Player gerade puffert
  const earlyIn = !auto && !o.own && o.tries >= 1 && o.sinceCmdMs < START_GESTURE_TAP_MS ? START_GESTURE_TAP_MS - o.sinceCmdMs : giveIn;
  if (dueIn > 0) return { call: 'wait', waitMs: Math.min(dueIn, giveIn, earlyIn) };
  if (!retryable) return { call: 'wait', waitMs: Math.min(START_POLL_MS, giveIn) };
  return { call: 'retry', try: o.tries + 1 };
}

/**
 * Runde 16: Beobachtung eines aktiven YouTube-Moments. Es gibt kein readyState und kein buffered, darum rs 0 und ahead 0: stabil wird er nur über
 * "spielt seit 2 s ohne Unterbrechung" (st 1, playingAtMs = Zeit seit dem letzten Eintritt in PLAYING, 0 wenn nicht spielend).
 * Runde 17: hat der Moment schon gespielt (playedBefore) und puffert er jetzt (st 3), gilt das sofort als Stockung (waitingMs über STALL_MS): kein Vorladen,
 * ein laufendes wird angehalten, auch nicht über die Frist. playedBefore bleibt auch zwischen den Pufferpausen wahr (Zustand 1 und 3 wechseln im Sekundentakt),
 * sonst griffe die Frist in jedem kurzen Zustand 1. Ohne bisheriges Spielen gilt die Frist wie in Runde 16.
 */
export function youtubeObs(o: { st: number; playingAtMs: number; userPaused: boolean; sinceMs: number; playedBefore?: boolean }): ActiveObs {
  const playing = o.st === 1 && o.playingAtMs > 0;
  const playedBefore = !!o.playedBefore;
  const waitingMs = playedBefore && o.st === 3 ? STALL_MS + 1 : 0;
  return { playedBefore, playing, playingMs: playing ? o.playingAtMs : 0, waitingMs, rs: 0, ahead: 0, userPaused: o.userPaused, sinceMs: o.sinceMs };
}

/** Stabil: spielt seit mindestens 2 s ohne waiting, oder readyState 4 mit mindestens 8 s Puffer */
export function isStable(a: Pick<ActiveObs, 'playing' | 'playingMs' | 'waitingMs' | 'rs' | 'ahead'>): boolean {
  if (a.playing && a.waitingMs === 0 && a.playingMs >= STABLE_PLAYING_MS) return true;
  return a.rs >= 4 && a.ahead >= STABLE_AHEAD_S;
}

/** Stockung: der Moment hat schon gespielt und wartet länger als 300 ms. Vor dem ersten Bild gilt die Frist, nicht die Stockung. */
export function isStalled(a: Pick<ActiveObs, 'playedBefore' | 'waitingMs'>): boolean {
  return a.playedBefore && a.waitingMs > STALL_MS;
}

export interface NeighborObs {
  /** 1 = der nächste, 2 = der übernächste */
  rank: 1 | 2;
  /** Der Nachbar lädt gerade (Vorladen freigegeben und gestartet) */
  started: boolean;
  /** Der Nachbar hat canplay gemeldet (oder braucht nichts, z.B. Text) */
  canplay: boolean;
  /** Nur rank 2: der nächste Nachbar hat canplay gemeldet (oder braucht nichts) */
  prevCanplay: boolean;
  /** Nur rank 2: so lange lädt der nächste Nachbar schon (ms), 0 wenn er nicht lädt */
  prevStartedMs: number;
}

export type NeighborCall =
  /** Laden freigeben (why sagt, warum) */
  | { call: 'start'; why: 'stable' | 'paused' | 'deadline' }
  /** Noch warten */
  | { call: 'defer' }
  /** Laufendes Vorladen anhalten (Quelle freigeben) */
  | { call: 'pause' }
  /** Nichts tun: lädt schon oder ist fertig */
  | { call: 'keep' };

/**
 * Wann darf welcher Nachbar laden.
 * 1. Fertig (canplay): bleibt.
 * 2. Aktiver Moment stockt: ladende Nachbarn werden angehalten, wartende bleiben wartend (keine Frist, solange er stockt).
 * 3. Der übernächste wartet auf canplay des nächsten, oder DEADLINE_MS, nachdem der nächste zu laden begann.
 * 4. Aktiver Moment stabil oder vom Nutzer angehalten: Laden frei.
 * 5. Aktiver Moment hat noch nie gespielt und DEADLINE_MS sind seit dem Wechsel vergangen: der nächste darf laden (sonst lädt bei hängendem
 *    aktivem Moment nie etwas vor, z.B. bei slow 3g).
 */
export function neighborCall(a: ActiveObs, n: NeighborObs): NeighborCall {
  if (n.canplay) return { call: 'keep' };
  if (isStalled(a)) return n.started ? { call: 'pause' } : { call: 'defer' };
  // Runde 19: schwaches Netz, nur der nächste Nachbar. Ein ladender übernächster wird angehalten, ein wartender bleibt wartend.
  if (a.weak && n.rank === 2) return n.started ? { call: 'pause' } : { call: 'defer' };
  if (n.rank === 2 && !n.prevCanplay && n.prevStartedMs < DEADLINE_MS) return n.started ? { call: 'keep' } : { call: 'defer' };
  if (n.started) return { call: 'keep' };
  if (a.userPaused) return { call: 'start', why: 'paused' };
  // Runde 41: ein aktiver Moment ohne erstes Bild lässt den nächsten Nachbarn nach deadlineMs laden, auch im schwachen Netz (sonst gäbe es nie einen bereiten Nachbarn zum Wechseln)
  // Runde 65 (H1): im schwachen Netz gilt die frühe Frist nicht, dort bleibt es bei SWITCH_MS (ein früher zweiter Abruf nähme dem aktiven Moment die Bandbreite)
  const dl = a.deadlineMs !== undefined && a.weak ? Math.max(a.deadlineMs, SWITCH_MS) : a.deadlineMs;
  if (dl !== undefined && n.rank === 1 && !a.playedBefore && a.sinceMs >= dl) return { call: 'start', why: 'deadline' };
  // Runde 19: schwaches Netz: erst nach 3 s stabilem Spiel, keine Frist (ein hängender aktiver Moment bekäme sonst noch einen Konkurrenten)
  if (a.weak) return isWeakStable(a) ? { call: 'start', why: 'stable' } : { call: 'defer' };
  if (isStable(a)) return { call: 'start', why: 'stable' };
  if (!a.playedBefore && a.sinceMs >= (a.deadlineMs ?? DEADLINE_MS)) return { call: 'start', why: 'deadline' };
  return { call: 'defer' };
}

/** Sekunden Puffer vor t aus Bereichen [start, end] (aus TimeRanges), 0 wenn t in keinem Bereich liegt */
export function aheadOf(ranges: readonly (readonly [number, number])[], t: number): number {
  for (const [s, e] of ranges) if (t >= s - 0.1 && t <= e) return Math.max(0, e - t);
  return 0;
}

/**
 * Runde 87: Start-Gate vor dem ersten play() eines aktiven HLS-Moments (Gerätebefund: bei 6 von 6 Starts kam direkt nach dem ersten playing ein waiting,
 * Die Frist des Gates läuft ab loadedmetadata, die Fristen SWITCH_STREAM_MS, STILL_MS und die Messung SLOW_START_MS ab dem Wechsel auf den Moment. Ein spätes loadedmetadata verschiebt das erste Bild also um bis zu START_GATE_MAX_MS plus ein Intervall (100 ms).
 * Bleibt unter der Frist SWITCH_STREAM_MS (2500) und STILL_MS (6000), die ab dem Wechsel auf den Moment laufen.
 */
export const START_AHEAD_S = 2.0;
export const START_GATE_MAX_MS = 800;
/** Zwei Öffnungen in Folge nur wegen Zeitablauf: das Gate bringt auf diesem Gerät und Netz nichts und ist für die Sitzung aus */
export const GATE_OFF_AFTER = 2;

export type StartGateCall = 'play' | 'wait';
export type GateWhy = 'ahead' | 'timeout' | 'off';

/** play, wenn das Gate aus ist, genug Puffer (rs 3 oder mehr, ahead ab START_AHEAD_S) da ist oder die Frist seit loadedmetadata abgelaufen ist */
export function startGateCall(o: { rs: number; ahead: number; sinceMetaMs: number; disabled: boolean; maxMs?: number }): StartGateCall {
  if (o.disabled) return 'play';
  if (o.rs >= 3 && o.ahead >= START_AHEAD_S) return 'play';
  return o.sinceMetaMs >= (o.maxMs ?? START_GATE_MAX_MS) ? 'play' : 'wait';
}

/** Auflage des Prüfers (Runde 87): Laden bis loadedmetadata plus Gate bleiben zusammen unter dieser Zeit, damit SWITCH_STREAM_MS (2500) und SLOW_START_MS (3000) durch das Gate nicht reißen */
export const START_TOTAL_MS = 2000;
/** Unter dieser Frist war das Gate kein fairer Versuch, ein Zeitablauf zählt dann nicht für die Selbstabschaltung */
export const GATE_FAIR_MS = 400;

/** Frist des Gates für diesen Start: START_GATE_MAX_MS, gekürzt um das, was das Laden bis loadedmetadata schon gekostet hat (nie unter 0) */
export function gateBudget(metaMs: number): number {
  return Math.max(0, Math.min(START_GATE_MAX_MS, START_TOTAL_MS - metaMs));
}

/** Grund einer Öffnung (nur sinnvoll, wenn startGateCall 'play' meldet) */
export function gateWhy(o: { rs: number; ahead: number; disabled: boolean }): GateWhy {
  if (o.disabled) return 'off';
  return o.rs >= 3 && o.ahead >= START_AHEAD_S ? 'ahead' : 'timeout';
}

/** Zählregel: Zeitablauf zählt hoch, Puffer setzt zurück, off ändert nichts. off: ab GATE_OFF_AFTER Zeitabläufen in Folge. */
export function gateStrikes(prev: number, why: GateWhy): { strikes: number; off: boolean } {
  const strikes = why === 'ahead' ? 0 : why === 'timeout' ? prev + 1 : prev;
  return { strikes, off: strikes >= GATE_OFF_AFTER };
}

/**
 * Runde 88: Zählentscheidung für einen Zeitablauf. Er zählt nur, wenn das Gate fair war, der Moment nicht schon der zuletzt gezählte war
 * (Reload, Abbruch und Wiederholung derselben Quelle) und das Dokument während des Gates nicht verborgen war (App im Hintergrund).
 * Ein Puffer-Erfolg ('ahead') zählt immer (setzt zurück), 'off' nie.
 */
export function gateCounts(o: { why: GateWhy; fair: boolean; sameAsLast: boolean; hidden: boolean }): boolean {
  if (o.why === 'ahead') return true;
  if (o.why === 'off') return false;
  return o.fair && !o.sameAsLast && !o.hidden;
}

export type RecoverCall = { call: 'none' } | { call: 'play' } | { call: 'nudge' };

/**
 * Erholung beim aktiven Stream-Moment: länger als 3 s in waiting, obwohl er schon gespielt hat, höchstens zweimal je Moment, die Versuche
 * mindestens RECOVER_AFTER_MS auseinander. Pausiert das Element (und wollte der Feed spielen): play() erneut. Sonst die Position um 0,1 s vorsetzen.
 */
export function recoverCall(s: { playedBefore: boolean; waitingMs: number; paused: boolean; done: number; sinceLastMs: number; userPaused: boolean }): RecoverCall {
  if (s.userPaused || !s.playedBefore || s.done >= RECOVER_MAX) return { call: 'none' };
  if (s.waitingMs <= RECOVER_AFTER_MS) return { call: 'none' };
  if (s.done > 0 && s.sinceLastMs < RECOVER_AFTER_MS) return { call: 'none' };
  return s.paused ? { call: 'play' } : { call: 'nudge' };
}

/**
 * Ein Nachbar, der schon geladen ist, wird nicht erneut geladen oder neu positioniert, solange sein Moment gleich bleibt:
 * gleiche Quelle auf dem gleichen Element, gleicher Ausschnitt, kein Abspielwunsch, Metadaten schon da.
 */
export function skipsReload(prev: { id: string; start: number; end: number | undefined } | null, next: { id: string; start: number; end: number | undefined }, o: { sameEl: boolean; sameSrc: boolean; play: boolean; wantPlay: boolean; rs: number }): boolean {
  return !!prev && prev.id === next.id && prev.start === next.start && prev.end === next.end && o.sameEl && o.sameSrc && !o.play && !o.wantPlay && o.rs >= 1;
}

/**
 * Runde 42, Schalter: der Start des Feeds (Reiterwechsel, App-Start) wartet nur auf die YouTube-IFrame-API, wenn der aktive Moment ein YouTube-Moment ist.
 * Ein Audio-, Stream- (HLS) oder Text-Moment lädt sofort (Gerätediag 26.11.: 9334 ms Warten auf die API im Audio-Reiter, der aktive Moment bekam seine Quelle erst danach).
 * Die API lädt im Hintergrund weiter, die Slots bekommen ihren IFrame nachträglich (lazyYT). Aus: false, dann wartet jeder Start auf die API (Verhalten bis Runde 41).
 */
export const START_NO_YT_WAIT = true;
/** Ein aktiver YouTube-Moment wartet höchstens so lange auf die API, bevor der Start ohne sie weiterläuft (ms). Fest, ohne navigator.connection (gibt es auf iOS nicht). Danach greift VIDEO_SWITCH. */
export const YT_START_WAIT_MS = 3000;

/**
 * Runde 46 (Schalter AUDIO_NO_YT, Gerätelog 26.11.: im Audio-Reiter lud lazyYT iframe_api im Hintergrund und jeder der drei Slots baute einen YouTube-Player, obwohl Audio das nie braucht,
 * "youtube api ready after 9334 ms" in derselben Zeit wie der Start): im Audio-Reiter wird die API nicht geladen und kein IFrame angelegt, die Slots bleiben beim Platzhalter.
 * Nur für reine mp3- und Stream-Warteschlangen (jeder Audio-Moment hat nach contract.ts eine hls-Quelle). Steht ein Audio-Moment mit YouTube-Quelle in der Warteschlange, bleibt es beim Verhalten von Runde 45.
 * Video- und Text-Reiter sind unberührt.
 */
export const AUDIO_NO_YT = true;
export function audioNoYt(form: Form | undefined, queue: readonly Pick<Moment, 'form' | 'hls' | 'videoId'>[], enabled: boolean = AUDIO_NO_YT): boolean {
  if (!enabled || form !== 'audio') return false;
  return queue.every((m) => streamKind(m) !== 'youtube');
}

/** Braucht der aktive Moment die YouTube-API, bevor der Feed seine Player anlegen darf? Kein Moment: nein. Text: nein. Audio und HLS: nein. Aus (enabled false): immer ja. */
export function needsYtBeforeStart(m: Pick<Moment, 'form' | 'hls' | 'videoId'> | undefined, form: Form | undefined, enabled: boolean = START_NO_YT_WAIT): boolean {
  if (!m) return false;
  if (!enabled) return true;
  if (form === 'text' || m.form === 'text') return false;
  return streamKind(m) === 'youtube';
}

/** Runde 114: so oft setzt der Tonwächter bei laufender Bewegung neu an, dann gibt er auf */
export const SOUND_GUARD_DEFERS = 5;
/**
 * Runde 114: darf der Tonwächter des Moments jetzt handeln? drop: der Moment ist nicht mehr aktiv, seit dem Setzen gab es einen Gestenstart für einen anderen Moment,
 * oder die Bewegung dauert zu lange. defer: Wisch oder Feder läuft noch (der Index zeigt noch auf den alten Moment), neu ansetzen.
 */
export function soundGuardCall(o: { active: boolean; moving: boolean; otherGesture: boolean; defers: number }): 'go' | 'defer' | 'drop' {
  if (!o.active || o.otherGesture) return 'drop';
  if (o.moving) return o.defers < SOUND_GUARD_DEFERS ? 'defer' : 'drop';
  return 'go';
}

/**
 * Runde 114: gehört dieser Slot zu einem zurückzunehmenden Gestenstart? Ohne Moment-Kennung nie. Ein Start älter als windowMs nur, wenn der Slot noch läuft
 * oder puffert (gefangene Feder lange gehalten), sonst bliebe er hörbar.
 */
export function undoApplies(o: { gestureAt: number; now: number; windowMs: number; mid: string; st: number }): boolean {
  if (!o.gestureAt || !o.mid) return false;
  return o.now - o.gestureAt < o.windowMs || o.st === 1 || o.st === 3;
}

/** Runde 114: Netzurteil "schwach" aus der Zeit Wisch bis playing. War ein Tipp zum Starten nötig, steckt die Wartezeit auf den Nutzer darin: kein Urteil. */
export function weakFromStart(o: { ms: number; coldStart: boolean; audio: boolean; tapped: boolean }): boolean {
  return !o.coldStart && !o.audio && !o.tapped && slowStart(o.ms);
}

/** Runde 114: Unterbrechungen unter dieser Dauer stehen nicht im Protokoll (ms) */
export const STALL_LOG_MS = 200;
