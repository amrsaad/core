import { describeMedia, holdsNeighbor, needsLoad, type MediaItem } from './slotplan';
import { audioNoYt, hlsBehindYt, isWeakNet, needsYtBeforeStart, neighborCall, PRELOAD_EARLY_MS, recoverCall, START_GIVEUP_MS, START_NO_YT_WAIT, START_REACH, START_POLL_MS, soundGuardCall, STALL_LOG_MS, startWatchCall, SWITCH_MS, undoApplies, weakFromStart, switchCall, VIDEO_SWITCH, weakUntil, YT_START_WAIT_MS, youtubeObs, type ActiveObs, type Reach } from './neighborGate';
import { notesRow } from './notesrow';
import { diagLog, netType } from '../lib/diag';
import { markFirstPlay, setFeedLoading, setPlayPhase, setReading, setWeakNet } from '../lib/sync/firstPlay';
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { dayKey, now as clockNow } from '../lib/clock';
import { AREA_COLOR, AREA_LABEL, topicLabel } from '../lib/labels';
import type { AppState } from '../lib/state';
import { AUDIO_ONLY, audioDeck, createPlayer, deckClipOf, HLS, isIOS, LOCAL, lazyYT, loadYT, offlineYT, setDeckForm, STATE, type UnlockResult, type YTPlayer } from '../video/ytApi';
import { POOL, POOL_WINDOW, RESCUE_FAST, RESCUE_FAST_MS, RESCUE_RETRY_MAX, STALL_SWITCH_MS, type DeckClip } from '../video/audioDeck';
import { canWarm, coverMs, onNonCurrentPlaying, roleOf, swipePlan, videoStats, WARM_MS, type SlotView, type WarmCtx, type WarmState } from '../video/warmup';
import { deckOn, ytDeck, type Binder as DeckBinder } from '../video/ytDeck';
import { activate as activateVideo, ctxLine as videoCtxLine, markEntry, needsTap as videoNeedsTap, noteGesture as noteVideoGesture } from './videoActivation';
import { activationAgeMs, clearFirstGesturePointer, firstGesturePointer, gestureSeen, isFlat, onGesture, tabAfterSwipe, tabSwipe, type Gesture } from './gesture';
import { hintVisible, SOUND_NONE } from './soundHint';
import { errorAction, recoverDelay, resumePos, PERMANENT_ERRORS } from './netrecover';
import { isYtId } from './contract';
import { beep, contextForTest, levelEnabled, probeHost, setTempo, unlockAudio } from './audioGraph';
import { loudLine, recordLoud } from './loudness';
import { browserPreloader } from './preloader';
import { isPreloadable, keyOf, netRank, queueAhead, streamKind } from './preload';
import { coldToday, countColdStart, pickHeads, readyFirstPlan, startOrder } from './startHead';
import { lockMeta, lockNextPlan, LOCK_UNREGISTERED, previousPress, savedTitle, SAVED_TITLE_MS } from './lockScreen';
import { cursorFor, historyBefore, parseSaved, POOL_AHEAD, pruneAndHeal, pruneOnly, queueKey, recentFromLog, releaseTail, remixTail, replanStart, restoreQueue } from './queue';
import { leaveOf, leaveTimed, newMomentCursor, nextMoment, sessionSkip, SIGNAL, type MomentCursor } from './mix';
import { attentionStep, makeCtx, newAttention, readConn, type Attention } from './context';
import { addMissed, bumpCell, bumpColdNetStart, bumpPair, hourKey } from './signals';
import { clearFocus, focusActive, focusFilter, focusLabel, inFocus, readFocus, subscribeFocus, type Focus } from './focus';
import { discardedIds, endDiagLine, endStats, focusDiagLine, focusReplanMode, freeCount, mixNullDecision, mixNullLine } from './endState';
import { bumpStart, dropOverStarted, isQuickSkip, markRejected, quickSkip, resumeSaved, setTabCursor, START_MAX } from './tabs';
import { applyEffect, confirmLine, signal, skip as skipRule, type Effect } from './learn';
import { blockedIds, canMarkSeen, clampRate, clearSwipe, DEFAULT_RATE, dropBlocked, nextRate, rateOf, swipeBlocked, swipeIfReady, SWIPE_BLOCK_DAYS, type Rate } from '../lib/state';
import { addSample } from './latency';
import { captionLines, captionsShown, hasCues } from './captions';
import { CueClock, cueIndexAt } from './cueClock';
import { countGotIt, countSeen, todayLine } from './today';
import { answer, lastReadDay, pickRecall, ReadClock, readMinMs, recallQuiet, skipCard, TEXT_SEEN_MS, wordCount } from './recall';
import { RecallCard, RecallTag, RecallTextPeek, type RecallCtl } from './RecallCard';
import { gateBack, gateLeave, gateShown, newGate, type Gate } from './recallgate';
import { canShowRecall, type QueueEntry } from './recallqueue';
import { CaptionSheet } from './CaptionSheet';
import { sourceLine } from './source';
import { askUrl, markAsked } from './ask';
import { NoteSheet, type NoteCtl } from './NoteSheet';
import { createWheel, deskKey, TAB_KEYS, wheelPx, type DeskAction } from './desktop';
import { DeskCenter, DeskTextFoot, DeskTextHead } from './desk/DeskCenter';
import { DeskQueue } from './desk/DeskQueue';
import { PhoneAudioBar } from './phone/PhoneTransport';
import { AreaThemeColor, PhoneAudio, PhoneVideo, RecallThemeColor, coverUrl } from './phone/PhoneContent';
import { coverSmall } from './coverSmall';
import { preloadCover } from './coverPreload';
import { coverAheadPlan } from './coverAhead';
import { APPLY_TAP_SLOP, PhoneTextFoot, PhoneTextHead, PhoneTextProgress } from './phone/PhoneText';
import { isApplied, setApplied } from './applydone';
import { fitPhoneTextNow, usePhoneTextFit } from './phone/usePhoneTextFit';
import { usePhoneViewport } from './phone/usePhoneViewport';
import { isTakeaway, takeawayDeskQuote, takeawayParts } from './phone/takeaway';
import { DeskSide } from './desk/DeskSide';
import { coverLetter, fracOf, lyricLines, scrolledToEnd, queuedAfter, seekBy, seekPos, upNext, SEEK_S } from './desk/model';
import { speakerLine } from './speaker';
import { chipEffect, CONFIRM_SHEET_MS, MUTE_UNDO_MS, firstOpenOfDay, inputConfirm, makeEntry, makeInputEntry, markSent, nextIssue, promptLine, unsent, type Chip, type InputChip } from './note';
import { HOOK_LINE_PT, hookStep } from './hook';
import { cleanText, cutText, textParagraphs, FIT_FULL, fitCut, isTruncated, pickCutStep, pickStep, sameFit, sentenceEnds, TEXT_STEPS, versePieces, type TextFit } from './textfit';
import { makeRng } from './rng';
import { addTap, CONFIRM_MS, HEART_MS, nextLiked, swipeOf } from './actions';
import { addFrames, atRest, CARD_FADE, commitVelocity, dragY, frameSample, incomingShift, release, SPRING_BACK_WIDE, SPRING_COMMIT_WIDE, stepSpring, Velocity, type Spring, type SpringState } from './swipe';
import { swipeLine, swipeLogged } from './swipeDiag';
import { decideRelease, dragOffset, FingerVelocity, GLIDE_SAFETY_MS, glideFrames, glidePlan } from './swipeMotion';
import { saveGate, scrollMoved, scrollStopped } from '../lib/useAppState';
import { blockedCount, emptyFormLine, END_SUB, endButtonLabel, endLine, filterPool, formOf, FORM_LABEL, FORMS, measuresWait, momentText, restartWait, otherForms, textEndReached, unseenCount, waitingLine, type Form } from './form';
import { atEnd, EndLedger, isBackground, onLeave } from './background';
import { setPlayingProbe } from '../lib/appUpdate';
import { PlayTracker } from './played';
import { setMood } from '../design/mood';
import { Status } from '../components/Status';
import { Head } from '../components/Head';
import { FocusSheet } from '../components/FocusSheet';
import { Icon } from '../components/Icon';
import type { IconName } from '../components/icons';
import { atTime } from './hook';
import { newSaved, resolveSaved } from './saved';
import { focusTabText } from '../components/head';
import { statusOf } from '../components/status';
import { isOnline, onNetChange, recheckNet, spareBlock } from '../lib/net';
import { Ambient } from './Ambient';
import { auditCovers, isCover, measureLayers } from '../lib/overlayAudit';
import { coverKey, coverStart, coverStep } from './coverState';
import { fullVideoUrl, isArabic, thumbOf, type Feedback, type Moment } from './types';
import { ShareSheet } from '../components/ShareSheet';
import { payloadOf, shareClipboardText, shareData, shareLinkData, shareOf, type ShareBundle } from '../share/link';

/** Desktop-Modus ab 1181 px: Panel rechts, Übersicht, Seitenblatt. Fehlt das Feld, gilt das mobile Verhalten unverändert. */
export interface DeskProps {
  panel: HTMLElement | null;
  /** Runde 44: linke Spalte "Up next" */
  queue: HTMLElement | null;
  help: boolean;
  sheet: boolean;
  onHelp: () => void;
  onCloseSheet: () => void;
}

/** Runde 45: iPhone-Ansicht (unter 768 px, Schalter in phone/flags.ts). Fehlt das Feld, gilt die Ansicht wie vor Runde 45. */
export interface PhoneProps {
  /** Taste oben rechts (Tageszahl): öffnet Settings, von dort führt die Navigation zu Saved und zurück zum Feed */
  onMenu: () => void;
}

interface Props {
  pool: Moment[];
  state: AppState;
  update: (fn: (s: AppState) => AppState) => void;
  active: boolean;
  onPausedChange: (paused: boolean) => void;
  /** Fehlertext des letzten Syncs, für die Status-Zeile */
  syncError?: string | null;
  desk?: DeskProps;
  phone?: PhoneProps;
}

interface Slot {
  host: HTMLDivElement | null;
  /** Rahmen des Slots, trägt data-live, solange der Player wirklich abspielt (Vorschaubild wird synchron ausgeblendet) */
  el: HTMLDivElement | null;
  player: YTPlayer | null;
  /** Runde 47: Slot ohne Moment beim Start (Warteschlange kürzer als drei): legt den Player an, sobald ihm ein Moment zugewiesen wird */
  lateMount: ((id: string) => YTPlayer) | null;
  ready: boolean;
  index: number;
  st: number;
  /** Moment-ID, die gerade im Player steckt */
  mid: string;
  /** Startzeit, mit der der Slot geladen wurde (siehe needsLoad) */
  loadStart: number;
  /** Netzfehler im Player: der Slot bleibt stehen und wird bei der Rückkehr an derselben Stelle wieder aufgenommen (Issue 9) */
  broken: boolean;
  /** Wiederaufnahmen seit dem letzten Spielen, danach gilt der Moment als nicht abspielbar */
  tries: number;
  /** Letzte gute Position im laufenden Moment (Quellzeit) */
  pos: number;
  /** Warmlauf (Issue 22, Entscheidung 29): idle, running (läuft stumm als nächster Moment) oder done (angehalten am Start, YouTube-Einblendung ist weg) */
  warm: WarmState;
  warmTimer: number;
  /** Zeitpunkt (performance.now) des ersten PLAYING im Warmlauf */
  warmAt: number;
  /** Der Slot war mit diesem Moment schon der aktuelle: kein neuer Warmlauf */
  visited: boolean;
  /** Eigene Fläche über Titelbereich und Logo (Entscheidung 29, Rückfall): Dauer nach PLAYING, Ende und Zeitgeber */
  coverMs: number;
  coverEnd: number;
  coverTimer: number;
  cover: HTMLDivElement | null;
  /** Puffer-Stopps nach dem ersten Bild des laufenden Moments */
  stalls: number;
  /** Zeitpunkt des ersten PLAYING als aktueller Moment (0: noch nicht gelaufen) */
  playedAt: number;
  /** Brief 23: der letzte Pausebefehl kam von uns (Wisch, Tipp, Ende, Vorladen). Ein PAUSED ohne diesen Befehl ist eine Fremdpause des Players. */
  ownPause: boolean;
  /** Brief 23: Zeitpunkt des letzten eigenen Start- oder Ladebefehls (0: keiner), für die Zeile "yt: self-pause ... after N ms" */
  sentPlayAt: number;
  /** Brief 23 (iOS): Zeitpunkt des Starts direkt im Wisch-Handler (0: nicht so gestartet) und ob sein PLAYING schon in der Diag steht */
  gestureAt: number;
  /** Runde 114: Beginn der laufenden Unterbrechung (0: keine) und die schon festgehaltenen Angaben zur Zeile "video: stall" */
  stallAt: number;
  stallNote: string;
  gestureLogged: boolean;
  /** Brief 23 (iOS, Sicherheitsnetz c): Fremdpausen dieses Moments als aktueller Moment, Zeitpunkt des einen Weiterstart-Versuchs (0: keiner) und sein Zeitgeber */
  selfPauses: number;
  resumeAt: number;
  resumeTimer: number;
  /** Brief 12: letzter Stand des Datenzählers des Players (bytes) und Zeitpunkt der letzten Änderung (0: noch kein Byte seit dem Laden) */
  bytesSeen: number;
  bytesAt: number;
  /** Brief 12: Zeitpunkt des Vorladebefehls (cue oder stummes Laden) als Nachbar, für die Zeile "video: preload ... canplay after N ms" */
  cueAt: number;
  /** Brief 12: die Zeilen "preload ... canplay" und "slow net, showing still" stehen je Moment nur einmal in der Diag */
  preloadLogged: boolean;
  stillLogged: boolean;
  /** Issue 54 (iOS): Zeitgeber der Startüberwachung nach einem Start in der Geste (0: keine), und ob der eine Wiederholungsstart schon ging */
  startTimer: number;
  startRetried: boolean;
  /** Runde 15: Erholungsversuche bei hängendem Stream-Moment (höchstens zwei) und Zeitpunkt des letzten */
  recoveries: number;
  recoveredAt: number;
}
const newSlot = (): Slot => ({ host: null, el: null, player: null, lateMount: null, ready: false, index: -1, st: STATE.UNSTARTED, mid: '', loadStart: -1, broken: false, tries: 0, pos: 0, warm: 'idle', warmTimer: 0, warmAt: 0, visited: false, coverMs: 0, coverEnd: 0, coverTimer: 0, cover: null, stalls: 0, playedAt: 0, ownPause: false, sentPlayAt: 0, gestureAt: 0, stallAt: 0, stallNote: '', gestureLogged: false, selfPauses: 0, resumeAt: 0, resumeTimer: 0, bytesSeen: 0, bytesAt: 0, cueAt: 0, preloadLogged: false, stillLogged: false, startTimer: 0, startRetried: false, recoveries: 0, recoveredAt: 0 });
/**
 * Brief 23 (Issue 48): Auf iOS laufen YouTube-Momente nicht stumm vorgewärmt (WebKit hält sie beim Lautschalten ohne Geste an). Sie werden nur
 * per cue vorbereitet und beim Wisch direkt im Handler der Berührung laut gestartet (Variante a des Briefs). Eigene Streams sind nicht betroffen.
 * Sicherheitsnetz (Variante c, nur wenn a auf dem Gerät nicht trägt): hält der Player sich trotzdem kurz nach dem eigenen Start an, kommt ein einziger
 * Weiterstart ohne Tonänderung, danach die Tippfläche "Tap to play". Kein Watchdog-Skip mehr für einen YouTube-Moment, der sich selbst angehalten hat.
 */
const IOS = isIOS();
/** Zeitfenster, in dem ein Start im Wisch-Handler für den folgenden goTo gilt */
const GESTURE_MS = 3000;
/** Runde 65: so lange nach einer Geste gilt sie für das Freischalten der Video-Elemente noch (WebKit reicht sie an Zeitgeber unter einer Sekunde weiter) */
const UNLOCK_GESTURE_MS = 900;
/** Fremdpause so kurz nach dem eigenen Start zählt als Selbstpause des Players (Brief 23, Variante c: "innerhalb 2 s") */
const SELF_PAUSE_MS = 2500;
/** So lange darf der eine Weiterstart nach der Selbstpause brauchen, bis die Tippfläche kommt */
const RESUME_MS = 1500;
/**
 * Issue 54 (iOS): das Sicherheitsnetz aus Brief 23 greift nur bei einer Fremdpause (state 2). Bleibt der Player nach "play in gesture" bei -1, 3 oder 5
 * stehen (Max' Diag 10.11.: 35 s ohne PLAYING), kommt ein zweiter playVideo ("yt: retry start"), danach die Tippfläche "Tap to play". Solange die Überwachung
 * läuft oder die Tippfläche steht: kein soundGuard, kein Watchdog-Skip.
 * Runde 19: früh und gestaffelt statt einmal nach 3 s (startWatchCall in neighborGate.ts): Versuch 1 nach 800 ms, Versuch 2 nach weiteren 2000 ms,
 * Tippfläche nach 6 s. Nie ein Versuch im Zustand 3 (puffert, Regel aus Runde 17).
 */
/** Zeit, die der Start der Vorlade-Player nach dem Kaltstart höchstens hinter dem aktuellen Moment wartet (Issue 22) */
const GATE_MS = 3500;
/**
 * Brief 12 (Issues 22, 33): Hänge-Überwachung im sichtbaren Feed erst nach 25 s, und nur, wenn in dieser Zeit kein einziges Byte kam (bytes des Players unverändert).
 * Kommen Bytes an, wartet der Moment weiter mit Standbild und "Loading", er wird nie übersprungen. Verdeckt (Audio im Hintergrund) bleibt die alte Grenze von 12 s,
 * dort wird getauscht, nicht übersprungen (Brief 14b).
 */
const WATCHDOG_MS = 25_000;
const WATCHDOG_HIDDEN_MS = 12_000;
/** Brief 12: ohne erstes Bild nach dieser Zeit gilt das Netz als schlecht, der Moment zeigt sein Standbild (Zeile "video: slow net, showing still") */
const STILL_MS = 6_000;
/** Runde 8: spielt ein Audio-Moment nach dieser Zeit nicht und steht ein anderer bereit im Vorrat, wechselt die App von selbst auf den bereiten (Zeile "ready first ... (rescue)") */
const RESCUE_MS = RESCUE_FAST ? RESCUE_FAST_MS : 6_000;
/** Brief 12: Datensparmodus oder 2g: nur ein Nachbar wird vorgeladen, nicht zwei */
const lowNet = (): boolean => {
  try {
    const c = (navigator as unknown as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    return !!c && (!!c.saveData || c.effectiveType === '2g' || c.effectiveType === 'slow-2g');
  } catch {
    return false;
  }
};
/** Zwei Zeilen Abdeckfläche über dem YouTube-Titelbereich (60 px) und dem Logo-Bereich (48 px) des 16:9-Bildes */
const COVER_TOP = 60;
const COVER_BOTTOM = 48;

const END_GUARD = 0.3;
const FOR_YOU_MS = 6000;
const POLL_MS = 150;
/** Runde 20: ab so langer Unterbrechung (ms) steht die Zeile "gap" im Protokoll */
const GAP_MS = 800;
const TAP_MS = 260;
const LONG_MS = 500;
const LOG_MAX = 3000;
/** Warteschlange beim Start: der Vorrat soll 30 Momente vorhalten, dazu der aktuelle und ein paar Reserve */

const load = (m: Moment) => ({ videoId: m.videoId, startSeconds: m.start, endSeconds: m.end, gainDb: m.gainDb });

/**
 * Alle Medien-Elemente mit gesetzter Quelle samt Besitzer (Issue 59): slotN (Element eines Players), deck (Audio-Deck), clip (Teilen-Ausschnitt), sonst unknown.
 * Die Vorgabe ist höchstens POOL_AHEAD + 1 gleichzeitig, die Diag-Zeile "media: ..." nennt bei Überschreitung jedes Element.
 */
const mediaItems = (roleOf?: (el: Element) => string | null): MediaItem[] => {
  if (typeof document === 'undefined') return [];
  const out: MediaItem[] = [];
  for (const e of document.querySelectorAll('audio,video')) {
    const src = e.getAttribute('src');
    if (!src) continue;
    const slot = e.closest('[data-slot]')?.getAttribute('data-slot');
    const owner = slot !== null && slot !== undefined ? `slot${slot}` : (e as HTMLElement).dataset?.core === 'audio-deck' ? (roleOf?.(e) ?? 'deck') : e.closest('.clip-media') ? 'clip' : 'unknown';
    out.push({ tag: e.tagName, owner, src });
  }
  return out;
};
const mediaWithSrc = (): number => mediaItems().length;

export function MomentFeed({ pool: rawPool, state, update: updateProp, active, onPausedChange, syncError = null, desk, phone }: Props) {
  // Runde 90: Zustandsschreiben, das nicht fürs erste Bild nach dem Einrasten nötig ist (Wertung, Paar, Reiterposition, Messwerte), läuft hinter der Bewegung: im Leerlauf, spätestens nach 600 ms,
  // beim Verdecken der App sofort. Nur in der Handy-Ansicht und nur, solange goTo läuft (deferU). Die Reihenfolge der Schreibvorgänge bleibt, der nächste Wechsel holt Offenes zuerst nach.
  const updateRef = useRef(updateProp);
  updateRef.current = updateProp;
  const deferU = useRef(false);
  const commitSwipe = useRef(false);
  // Runde 94: Id des Moments, zu dem ein Wisch mit sichtbarer Vorschau gerade gewechselt hat (settle, onCommit). Der Text-Einblend-Effekt (Runde 83) lässt ihn aus.
  const previewCommitId = useRef<string | null>(null);
  const laterQ = useRef<(() => void)[]>([]);
  const laterCancel = useRef<null | (() => void)>(null);
  const runLater = useCallback(() => {
    laterCancel.current?.();
    laterCancel.current = null;
    const q = laterQ.current;
    laterQ.current = [];
    for (const f of q) {
      try {
        f();
      } catch {
        /* ein Fehler beim Nachholen verhindert den Rest nicht */
      }
    }
  }, []);
  const later = useCallback(
    (f: () => void) => {
      laterQ.current.push(f);
      if (laterCancel.current) return;
      const w = window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (n: number) => void };
      let idleId = 0;
      const t = window.setTimeout(() => {
        if (w.requestIdleCallback) idleId = w.requestIdleCallback(runLater, { timeout: 600 });
        else runLater();
      }, 300);
      laterCancel.current = () => {
        window.clearTimeout(t);
        if (idleId) w.cancelIdleCallback?.(idleId);
      };
    },
    [runLater],
  );
  const update = useCallback((fn: (s: AppState) => AppState) => (deferU.current ? later(() => updateRef.current(fn)) : updateRef.current(fn)), [later]);
  // Unmount: laufende Schlussbewegung beenden (Timer und Animation), ohne onEnd und damit ohne goTo
  useEffect(
    () => () => {
      try {
        mot.current.stop?.();
      } catch {
        /* Elemente schon weg */
      }
    },
    [],
  );
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === 'hidden') runLater();
    };
    // capture: die Nachzügler werden vor dem Speichern des App-Zustands (useAppState, gleiche Ereignisse) angewendet
    document.addEventListener('visibilitychange', flush, true);
    window.addEventListener('pagehide', runLater, true);
    return () => {
      document.removeEventListener('visibilitychange', flush, true);
      window.removeEventListener('pagehide', runLater, true);
      runLater();
    };
  }, [runLater]);
  const single = state.settings.playerMode === 'single';
  const SLOTS = single ? 1 : 3;
  const stateRef = useRef(state);
  stateRef.current = state;
  const activeRef = useRef(active);
  activeRef.current = active;
  const deskRef = useRef(desk);
  deskRef.current = desk;
  /** Runde 45: iPhone-Ansicht. Der Text scrollt dort wie am Desktop (Lesefläche, Wisch erst am Textende). */
  const ph = !!phone && !desk;
  const phoneRef = useRef(ph);
  phoneRef.current = ph;
  /** Abrufkarte beantwortet (Enter ist dann Next) */
  const recallAnswered = useRef(false);
  /** Eintrag der offenen Abrufkarte (für den Wechsel in den Hintergrund) */
  const recallEntry = useRef<QueueEntry | null>(null);
  const recallCtl = useRef<RecallCtl | null>(null);
  const noteCtl = useRef<NoteCtl | null>(null);
  /** Das 2x kommt von der Tastatur (Shift+. gehalten) */
  const spaceHandled = useRef(false);
  const actRef = useRef<(a: DeskAction) => void>(() => {});
  const playRef = useRef<(want: boolean) => void>(() => {});
  const form: Form = state.settings.form ?? 'video';
  // Runde 84: das YouTube-Deck gehört nur dem Video-Reiter. In allen anderen Reitern bekommt ein YouTube-Moment (falls es ihn gibt, Audio-Warteschlange mit YouTube-Quelle) wie im Modus slots seinen eigenen Slot-Player.
  const deckForm = deckOn() && form === 'video';
  // Temporärer Fokus (Entscheidung 39): harter Filter auf den Pool vor der Mischung, pro Gerät. Gewichte, Anteile und Lernen bleiben.
  const [focus, setFocus] = useState<Focus | null>(() => readFocus(clockNow().getTime()));
  const focusRef = useRef(focus);
  focusRef.current = focus;
  // Brief 24 (Ergänzung 45): zweimal ohne Wiedergabe weggewischte Momente sind 30 Tage gesperrt und fehlen in Reihenfolge und Zählern (Endseite)
  const blockedKey = blockedIds(state.momentSwipes, clockNow().getTime()).join(' ');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const allPool = useMemo(() => dropBlocked(rawPool, state.momentSwipes, clockNow().getTime()), [rawPool, blockedKey]);
  const formPool = useMemo(() => filterPool(allPool, form), [allPool, form]);
  const pool = useMemo(() => focusFilter(formPool, focus, clockNow().getTime()), [formPool, focus]);
  useEffect(() => subscribeFocus(() => setFocus(readFocus(clockNow().getTime()))), []);
  // Fokus gesetzt, geändert oder gelöscht: der Rest hinter dem laufenden Moment wird aus dem neuen Pool gewählt (Gewichte und Anteile bleiben)
  const focusFirst = useRef(true);
  const focusPrev = useRef<Focus | null>(focus);
  useEffect(() => {
    const before = focusPrev.current;
    focusPrev.current = focus;
    if (focusFirst.current) {
      focusFirst.current = false;
      return;
    }
    // Runde 47: steht hinter dem laufenden Moment nichts mehr (Endseite, letzter Moment), gab es nichts zu planen und die Warteschlange blieb leer
    // (die Endseite stand mit "Nothing left in your focus" oder "seen every" weiter, obwohl der neue Pool Momente hatte). Dann wird neu aufgebaut.
    const from = Math.min(queue.current.length, idxRef.current + 1);
    const mode = focusReplanMode(queue.current.length, idxRef.current);
    diag.current.push(focusDiagLine(before ? focusLabel(before) : null, focus ? focusLabel(focus) : null, from, queue.current.length - from, mode));
    if (mode === 'refill') refillRef.current();
    else replanRef.current(from);
    rerender();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);
  const textRef = useRef(form === 'text');
  textRef.current = form === 'text';
  // Issue 59: das Audio-Deck wird nur im Audio-Reiter durch Gesten freigeschaltet (ytApi deckGesture), sonst hält es im Video-Reiter Elemente mit Quelle
  useEffect(() => {
    setDeckForm(form);
    return () => setDeckForm(null);
  }, [form]);
  /** Im Textmodus: Textende des aktuellen Moments war sichtbar */
  const textSeen = useRef(-1);
  /** Runde 89: Index des Textes, dessen Ende sichtbar war. Gebucht wird erst, wenn zusätzlich TEXT_SEEN_MS Vordergrundzeit gelaufen sind (bookText). */
  const textEnd = useRef(-1);
  const bookTextRef = useRef<() => void>(() => {});
  const textBox = useRef<HTMLDivElement>(null);

  const queue = useRef<Moment[]>([]);
  const cursor = useRef<MomentCursor | null>(null);
  /** Die zuletzt gespielten Momente aus der letzten Sitzung: Anfang des Verlaufs für die Mischung (nie dieselbe Folge innerhalb 10) */
  const seedHist = useRef<Moment[]>([]);
  /** Offline-Vorrat (Cache API), null wo es keine Cache API gibt */
  const pre = useMemo(() => browserPreloader(), []);
  /** Netz schlecht (offline oder die letzten Starts langsam): die Mischung zieht Vorgeladenes und Text vor, YouTube nach hinten */
  const poorRef = useRef(false);
  const lastReplan = useRef(0);
  /** YouTube-API nicht ladbar (offline): Stub-Player, YouTube-Momente werden übersprungen */
  const ytStub = useRef(false);
  /** Runde 42: Zeitpunkt, an dem dieser Feed entstand (Reiterwechsel oder App-Start, der Feed baut sich je Form neu auf), Wartezeit auf die YouTube-API vor dem Start, erste Startzeile geschrieben */
  const openAt = useRef(performance.now());
  const apiWaited = useRef(0);
  const startLogged = useRef(false);
  const [ytEpoch, setYtEpoch] = useState(0);
  const [online, setOnline] = useState(() => isOnline());
  const idxRef = useRef(0);
  const slots = useRef<Slot[]>(Array.from({ length: 3 }, newSlot));
  /** Ton gewünscht. Hat es auf der Seite schon irgendwo eine Geste gegeben (Reiter, Leiste), startet ein neu gebauter Feed mit Ton. */
  const soundOn = useRef(gestureSeen());
  const userPaused = useRef(false);
  const since = useRef(Date.now());
  const endedAt = useRef(-1);
  const forYouRef = useRef(false);
  /** Abrufkarte offen: Player bleibt angehalten */
  const recallRef = useRef(false);
  /** Abstand der Abrufkarten (Runde 34, recallgate.ts), nur diese Sitzung */
  const gate = useRef<Gate>(newGate());
  /** Momente, bei denen die Seite irgendwann verdeckt war: zählen nicht für den Kartenabstand */
  const bgTouched = useRef(new Set<string>());
  const heldLogged = useRef(false);
  const sessionT0 = useRef(Date.now());
  const attention = useRef<Attention>(newAttention());
  /** Paare aufeinanderfolgender Momente dieser Sitzung, die schon gezählt sind (mixClump) */
  const pairsSeen = useRef(new Set<string>());
  const counted = useRef(new Set<string>());
  /** Zeit im Vordergrund, die der aktuelle Text offen war (Runde 67, recall.ts ReadClock): Hintergrund, Karte, Blatt und Einstellungen zählen nicht */
  const readClk = useRef(new ReadClock());
  const forYouTimer = useRef(0);
  const feedMs = useRef(0);
  const dragEl = useRef<HTMLDivElement>(null);
  const diag = useRef<{ push: (l: string) => void; slice: (n: number) => string[]; filter: (f: (x: string) => boolean) => string[] }>({
    push: (l) => diagLog.push(l),
    slice: (n) => diagLog.raw().slice(n),
    filter: (f) => diagLog.raw().filter(f),
  });
  /** Zeitpunkt des letzten Netzwechsels (online oder offline), für die Schonfrist der Hänge-Überwachung */
  const netAt = useRef(0);
  /** YouTube-API wieder erreichbar, der Neuaufbau der Player wartet, bis der laufende Moment nicht mehr spielt */
  const ytPending = useRef(false);
  /** Stelle, an der ein Moment nach dem Neuaufbau der Player weiterläuft */
  const resume = useRef<{ mid: string; pos: number } | null>(null);
  const bad = useRef(new Set<string>());
  /** Runde 47: Lage der letzten Zeile "mix: null" (eine Zeile je Lage), Runde 85 mit Länge der Warteschlange und ohne Zurücksetzen */
  const mixNullKey = useRef('');
  // Hintergrund-Wiedergabe (Entscheidung 13)
  const ledger = useRef(new EndLedger());
  /** Beim Verlassen der Seite angehalten (YouTube, Text), nicht vom Menschen */
  const leftPaused = useRef(false);
  const bgStarted = useRef(new Set<string>());
  const visRef = useRef<(v: string) => void>(() => {});
  const msOnRef = useRef(false);
  /** Zum nächsten Moment springen, auch aus Code, der vor goTo definiert ist */
  const skipRef = useRef<() => void>(() => {});
  const everPlayed = useRef(false);
  /** Entscheidung 45: wie lange jeder Moment wirklich gespielt hat. Gesehen zählt erst nach einer Sekunde Spielzeit (Video und Audio). */
  const played = useRef(new PlayTracker());
  const seenMarked = useRef(new Set<string>());
  const unplayedNoted = useRef(new Set<string>());
  /** Runde 41: Momente, für die "kein bereiter Nachbar nach 3 s" schon in der Diag steht, und der Moment, auf den die App von selbst gewechselt hat (Erfolg oder Misserfolg wird gemeldet) */
  const switchNoted = useRef(new Set<string>());
  const switchTo = useRef<{ id: string; at: number; logged: boolean } | null>(null);
  /** Runde 41: letzter Wechsel der Sichtbarkeit, die Wartezeit für den Wechsel zählt nur sichtbare Zeit */
  const visAt = useRef(Date.now());
  /** Verdeckt hängende Momente, für die schon "lock: stuck, stay" im Protokoll steht (Brief 14b): eine Zeile je Moment */
  const stuckNoted = useRef(new Set<string>());
  /** Brief 22: Weiter am Sperrbildschirm kam, als kein Pool-Element bereit war. Es wird eingelöst, sobald sichtbar das erste Element bereit ist. */
  const queuedNext = useRef(false);
  /** Offene Messung Wisch bis erstes Bild */
  const swipe = useRef<{ j: number; t0: number; buffered: boolean } | null>(null);
  /** Messung für die Zeile "video: ..." (Issue 22): Wisch bis Bereitschaft des Players und bis zum ersten PLAYING */
  const vstat = useRef<{ j: number; t0: number; readyAt: number | null; mode: string; done: boolean; start?: boolean } | null>(null);
  /** Zeiten Wisch bis erstes Bild der YouTube-Momente dieser Sitzung (Median und p90 im Protokoll) */
  const ytFrames = useRef<number[]>([]);
  /** Nach dem Kaltstart laden die Vorlade-Player erst, wenn der aktuelle Moment spielt (sonst teilen drei Player die Leitung) */
  const gateOpen = useRef(false);
  const gateTimer = useRef(0);
  const gateWait = useRef(new Set<Slot>());
  /**
   * Runde 15: Vorrang für den aktiven Stream-Moment. Nachbarn warten (wait), bis er stabil spielt (siehe neighborGate.ts), dann laden sie einer nach dem anderen.
   * started: Moment-ID und Zeitpunkt, ab dem das Vorladen freigegeben ist. logged: Momente, für die "deferred" schon in der Diag steht. at: Wechsel auf den aktuellen Moment.
   */
  const nbr = useRef({ wait: new Set<Slot>(), started: new Map<string, number>(), logged: new Set<string>(), idx: -1, at: 0, yt: { id: '', at: 0 } });
  /**
   * Runde 19: Merker "schwaches Netz" für Video (Mobilfunk, Diag 16.11.): until = Ende des eigenen Merkers (5 min), last = letzter gemeldeter Zustand (Diag einmal beim Wechsel).
   * Anlässe: Wisch bis playing über 3 s, "slow net, showing still", oder der Merker des Audio-Decks. Solange er gilt, lädt höchstens der nächste Nachbar vor, erst nach 3 s stabilem Spiel.
   */
  const weakVid = useRef({ until: 0, last: false });
  const weakForm = useRef(form);
  weakForm.current = form;
  const weakNow = (): boolean => isWeakNet({ until: weakVid.current.until, now: Date.now(), deckWeak: audioDeck.isWeakNet() });
  /** Zustand des Merkers melden, wenn er gewechselt hat (nicht im Audio-Reiter, dort meldet das Deck selbst) */
  const syncWeak = () => {
    if (weakForm.current === 'audio') return;
    const w = weakNow();
    if (w === weakVid.current.last) return;
    weakVid.current.last = w;
    diag.current.push(w ? 'video: weak net, one neighbor' : 'video: net ok, two neighbors');
  };
  const markWeakVideo = () => {
    weakVid.current.until = weakUntil(Date.now());
    syncWeak();
  };

  /** Wischübergang: Bühne mit den Seiten und Ebene mit den Overlays bewegen sich gemeinsam, nur transform, direkt geschrieben (ohne React) */
  const stageEl = useRef<HTMLDivElement>(null);
  const uiEl = useRef<HTMLDivElement>(null);
  /** Runde 90: Text-Reiter am Handy, Hülle mit der echten Textkarte und den Textkarten der Nachbarn (bewegt sich mit Bühne und Ebene) */
  const textWrapEl = useRef<HTMLDivElement>(null);
  const textGhostPrev = useRef<HTMLDivElement>(null);
  const textGhostNext = useRef<HTMLDivElement>(null);
  // Runde 89: stop hält die laufende Schlussbewegung an der gezeigten Stelle an (Finger fängt die Karte)
  const mot = useRef({ y: 0, raf: 0, busy: false, stop: null as null | (() => void), undoWorld: null as null | (() => void) });
  const dragging = useRef(false);
  const vel = useRef(new Velocity());
  /** Runde 89: Tempo des Fingers aus den letzten 80 ms (Handy-Ansicht) */
  const vel89 = useRef(new FingerVelocity());
  const pendingRender = useRef(false);
  /** Wechsel mit Feder, auch aus Code, der vor der Definition von navigate steht (useCallback) */
  const navRef = useRef<(next: number) => void>(() => {});
  /** Runde 72: Index, auf den finish() automatisch weiterschaltet (Clip-Ende, keine Geste). goTo liest ihn einmal und setzt ihn zurück. -1: keiner */
  const autoNext = useRef(-1);
  /** Runde 84: wie der aktuelle Moment an die Reihe kam. Der erste Moment eines Reiters kam per Reiterwechsel (tab), wenn dieser gerade erfolgte, sonst ohne Zutun (auto). goTo setzt den Wert je Wechsel. */
  const reachVia = useRef<Reach>(START_REACH);
  /** Runde 84: der nächste goTo kommt von der App selbst (Überspringen, Rettung, Hänge-Überwachung, Fehler), nicht vom Nutzer. goTo liest und löscht das Merkzeichen als Erstes. */
  const autoMove = useRef(false);
  /** Runde 84: der nächste goTo kommt von einem Tipp (Taste, Tastatur, Liste), sonst gilt ein Wisch. goTo liest und löscht es. */
  const tapMove = useRef(false);
  /** Runde 84: Momente, für die "no skip while loading" schon geschrieben wurde (höchstens einmal je Moment) */
  const holdNoted = useRef(new Set<string>());
  /** Runde 84: was das YouTube-Deck vom Feed wissen muss (Slot des Stellvertreters, Fläche, Sichtbarkeit). Wird mit jedem Render neu gesetzt, das Deck liest es beim Aufruf. */
  const deckBinderRef = useRef<DeckBinder | null>(null);
  const upRef = useRef<(e: React.PointerEvent) => void>(() => {});
  const meter = useRef({ on: false, raf: 0, last: 0, deltas: [] as number[], ts: [] as number[], tail: 0 });
  /** Runde 90: Daten für die Diagnosezeile je Wisch (Zähler je Sitzung) */
  const swipeInfo = useRef({ n: 0, release: 0, glideEnd: 0, finger: 0, start: 0, dur: 0, on: false });
  /** Während Ziehen und Auslaufen keine React-Arbeit: keine Neuzeichnung, kein Speichern, kein Polling */
  const moving = () => mot.current.busy || dragging.current;

  const [idx, setIdx] = useState(0);
  /** Issue 44: erzwingt ein Rendern, wenn die Oberfläche hinter dem Moment zurückliegt, auf dem Deck und Index stehen */
  const [, setUiTick] = useState(0);
  /** Moment, den die letzte Zeichnung gezeigt hat (Issue 44) */
  const shownId = useRef('');
  // Stimmung folgt dem Bereich des aktuellen Moments, außerhalb des Feeds gilt die neutrale Palette (Brief 06)
  const moodArea = queue.current[idx]?.area;
  useEffect(() => {
    setMood(active && moodArea ? moodArea : null);
    return () => setMood(null);
  }, [active, moodArea]);
  // Runde 61: Titelbild der nächsten Audio-Momente vorladen (kleine Variante, wie PhoneAudio sie zeigt), damit es beim Wischen im Cache liegt.
  // Runde 62: die App zieht beim Wisch einen Moment vor, dessen Ton im Vorrat schon bereit ist (readyFirst), das muss nicht idx+1 sein. Darum zählen außer idx+1
  // alle Momente bis idx+POOL_WINDOW, deren Ton bereit ist (auch bei schwachem Netz). idx+2 sonst nur mit kleiner Variante und ohne schwaches Netz (weakNow: Merker von Audio-Deck und Video, lowNet: Datensparmodus/2g).
  // Der Lauf hängt in einer Ref, damit auch audioDeck.onReady (neue Bereitschaft) ihn ohne veraltete Closure anstoßen kann.
  const preloadAhead = () => {
    if (!ph || form !== 'audio' || !queue.current[idxRef.current]?.audio || isBackground(document.visibilityState)) return;
    const plan = coverAheadPlan(queue.current, idxRef.current, {
      weak: weakNow() || lowNet(),
      window: POOL_WINDOW,
      poolReady: (m) => LOCAL.has(keyOf(m)) || audioDeck.poolReady(keyOf(m)),
      isAudio: (m) => !!m.audio,
      url: (m) => coverUrl(m.thumb),
    });
    for (const it of plan) preloadCover(it.url, (ok, ms) => diag.current.push(ok ? `cover: pre ${it.id} ok ${Math.round(ms)}ms` : `cover: pre ${it.id} error`));
  };
  const preloadAheadRef = useRef(preloadAhead);
  preloadAheadRef.current = preloadAhead;
  const aheadId = queue.current[idx + 1]?.id;
  useEffect(() => {
    preloadAheadRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ph, form, idx, aheadId, queue.current.length]);
  const [, setTick] = useState(0);
  const rerender = () => setTick((t) => t + 1);
  const [progress, setProgress] = useState(0);
  /** Hinweis "Ton aus": nur aus dem Zustand des spielenden Elements (muted oder play abgelehnt), nie aus einem Berührungs-Flag */
  const [hint, setHint] = useState(false);
  const syncHint = () => {
    const p = slotFor(idxRef.current).player;
    const v = !!p && hintVisible(p.sound?.() ?? SOUND_NONE);
    setHint((h) => (h === v ? h : v));
  };
  const syncHintRef = useRef(syncHint);
  syncHintRef.current = syncHint;
  const [paused, setPaused] = useState(false);
  const rateRef = useRef<Rate>(DEFAULT_RATE);
  /** Tempo auf alle Slots legen (Streams: Media-Element, YouTube: setPlaybackRate). Läuft auch für Slots, die gerade pausieren. */
  const applyRate = () => {
    // Nur das eine spielende Element. Die anderen Slots bekommen das Tempo mit ihrer Quelle (getRate), nie ein Schreibzugriff auf ein Element ohne Quelle.
    slotFor(idxRef.current).player?.setPlaybackRate(clampRate(rateRef.current));
  };
  /** Pfeiler 17: 1x, 1.5x, 2x, 1x. Wert sofort in den Refs und in den Playern, dann in den State (Sync). */
  const cycleRate = () => {
    const next = nextRate(rateRef.current);
    rateRef.current = next;
    setTempo(clampRate(next));
    applyRate();
    // Der Vorrat lädt nach Zeit voraus: bei 2x doppelt so weit
    syncPre(idxRef.current);
    update((s) => ({ ...s, settings: { ...s.settings, playbackRate: next } }));
    diag.current.push(`rate: ${next}x`);
  };
  const [forYou, setForYou] = useState<Moment | null>(null);
  /** Herz an der Tippstelle (400 ms) und kurze Bestätigung am Knopf (150 ms) */
  const [capOpen, setCapOpen] = useState(false);
  /** Runde 44 (Mac-Ansicht): Taste C schaltet die Untertitel um. null heißt: die Regel des Moments (captionsShown) gilt. Nur Anzeige, nichts davon wandert in den Zustand. */
  const [deskCaps, setDeskCaps] = useState<boolean | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  /** Text-Reiter (Handy): Schriftstufe und Schnitt am Satzende, gemessen am Container (Brief 18, Issue 41). Gekürzt heißt: der Rest steht im Blatt mit dem ganzen Text. */
  const [textFit, setTextFit] = useState<TextFit>(FIT_FULL);
  const truncRef = useRef(false);
  /** Tipp auf den Text öffnet das Blatt, mit Aufschub, damit der Doppeltipp (Herz) ihn abfangen kann */
  const textTap = useRef(0);
  const [note, setNote] = useState<Moment | null>(null);
  /** Zeile "N notes, send?" beim ersten Öffnen am Tag */
  const [prompt, setPrompt] = useState(false);
  const promptChecked = useRef(false);
  const noteRef = useRef<Moment | null>(null);
  noteRef.current = note;
  /** Share-Blatt (Brief 05): der Moment, dessen Text und Link gerade geteilt werden */
  const [share, setShare] = useState<Moment | null>(null);
  /** Bestätigungszeile am Blatt nach einem Chip, solange sie steht */
  const [confirmText, setConfirm] = useState<string | null>(null);
  /** Sprecher, dessen Mute rückgängig gemacht werden kann, solange die Bestätigungszeile steht */
  const [undoChannel, setUndo] = useState<string | null>(null);
  const confirmRef = useRef(false);
  const confirmTimer = useRef(0);
  const confirmDone = useRef<() => void>(() => {});
  /** Weiterwischen nach einem Chip: die Wirkung des Chips ersetzt die Wertung nach Sehdauer */
  const silentLeave = useRef(false);
  const hookEl = useRef<HTMLDivElement>(null);
  const [heart, setHeart] = useState<{ x: number; y: number; k: number } | null>(null);
  const heartTimer = useRef(0);
  const [pulse, setPulse] = useState('');
  const pulseTimer = useRef(0);
  const [flash, setFlash] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  // Untertitel (Issue 15): Uhr aus der Zeit des Elements, das Ton ausgibt, und Index der gezeigten Cue
  const clock = useRef(new CueClock());
  const shownCue = useRef(-2);
  /** Runde 90: Untertitel-Zeile, die eine Audio-Karte der Handy-Ansicht beim Einrasten zeigt: die erste (wie die Vorschau, sonst erschiene der Textblock erst beim Start des Tons). Sonst -2 (noch keine). */
  const startCue = (nm: Moment | undefined): number => (phoneRef.current && formRef.current === 'audio' && nm?.cues ? Math.max(-2, cueIndexAt(nm.cues, 0)) : -2);
  const [loading, setLoading] = useState(false);
  /** Brief 12: der aktuelle Moment hängt und der nächste ist spielbereit (Statuszeile "Next is ready", Tipp geht weiter) */
  const [nextReady, setNextReady] = useState(false);
  const nextReadyRef = useRef(false);
  /** Audio-Reiter: ein Netzstart wartet auf Daten (Pille "Loading, keep screen on") */
  const [deckWait, setDeckWait] = useState(false);
  const [focusSheet, setFocusSheet] = useState(false);
  /** Status "Playing in the background": Audio lief, während die Seite verborgen war, und bleibt nach der Rückkehr 4 s sichtbar (nur Anzeige, keine Wiedergabelogik) */
  const [bgShown, setBgShown] = useState(false);
  useEffect(() => {
    let t = 0;
    const on = () => {
      window.clearTimeout(t);
      if (isBackground(document.visibilityState)) setBgShown(stateRef.current.settings.form === 'audio');
      else t = window.setTimeout(() => setBgShown(false), 4000);
    };
    document.addEventListener('visibilitychange', on);
    return () => { window.clearTimeout(t); document.removeEventListener('visibilitychange', on); };
  }, []);
  const lastBack = useRef<number | null>(null);
  const lockPrevRef = useRef<() => void>(() => {});
  const waitSince = useRef(0);
  /** Runde 20: erlebte Wartezeit seit Wisch oder Tipp bis zum ersten Zeitfortschritt (last: Position der letzten Abfrage) */
  const waitRef = useRef<{ id: string; t0: number; last: number | null } | null>(null);
  /** Runde 20: Zeit ohne Fortschritt beim Abspielen (c, at: Position und Zeitpunkt des letzten Fortschritts, stalled: die Abfrage sah über GAP_MS Stillstand) */
  const gapRef = useRef<{ id: string; c: number; at: number; stalled: boolean } | null>(null);
  rateRef.current = rateOf(state.settings);
  setTempo(clampRate(rateRef.current));
  // Tempo aus Sync, Desktop-Leiste oder Settings erreicht auch pausierte und wartende Slots
  useEffect(() => {
    applyRate();
    // Das Vorrat-Fenster ist ein Zeitfenster (Issue 13): bei neuem Tempo das Vorladen neu planen. Die Warteschlange selbst wächst
    // erst mit dem nächsten Moment (goTo ruft ensureQueue mit dem Vorlauf zum Tempo), sonst verbraucht ein Tempowechsel allein den Tagesvorrat.
    if (queue.current.length) syncPre(idxRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rateOf(state.settings)]);

  const today = dayKey(clockNow());
  /** Runde 97: der zuletzt gezeichnete Tag (Rückkehr in den Vordergrund, siehe dort) */
  const shownDay = useRef(today);
  shownDay.current = today;
  // Startmoment des Reiters zählen (Entscheidung 36), nach dem ersten Aufbau der Warteschlange, einmal je Einblendung des Reiters
  const startCounted = useRef(false);
  useEffect(() => {
    const head = queue.current[idxRef.current];
    if (startCounted.current || !head) return;
    startCounted.current = true;
    update((s) => bumpStart(setTabCursor(s, form, head.id, today), head.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  });
  const show = (t: string) => {
    setFlash(t);
    window.setTimeout(() => setFlash(null), 900);
  };

  /** Warteschlange ablegen (pro Form und Tag), damit der Vorrat nach einem Neustart noch passt */
  const saveQueue = () => {
    try {
      const ids = queue.current.slice(Math.max(0, idxRef.current)).map((x) => x.id);
      localStorage.setItem(queueKey(form), JSON.stringify({ day: today, ids }));
      // Die nächsten drei Audio-Momente bleiben über das Sitzungsende im Vorrat (Brief 02): beim nächsten Start ist Moment 1 lokal
      if (form === 'audio') pre?.setHeads(pickHeads(queue.current, idxRef.current, isPreloadable, keyOf));
    } catch {
      /* kein Speicher */
    }
  };

  /** Kontextgewicht (Issue 26): Tageszeit aus den eigenen Signalen, Aufmerksamkeit der Sitzung, Netzart. Zeitfenster einmal je Aufruf gerechnet. */
  const ctxOf = (s: AppState) => makeCtx({ signals: s.signals, today, hour: clockNow().getHours(), attention: attention.current, position: () => queue.current.length, conn: readConn() });

  const ensureQueue = useCallback(
    (upTo: number, need?: number) => {
      const s = stateRef.current;
      const firstBuild = !cursor.current;
      if (!cursor.current) {
        // Heutige Warteschlange der letzten Sitzung übernehmen, dann passt der Vorrat noch (auch offline)
        let saved: Moment[] = [];
        try {
          // Entscheidung 36: der Reiter macht dort weiter, wo er verlassen wurde. Abgelehnte Momente stehen in momentSeen. Kein Moment ist öfter als zweimal Startmoment.
          saved = restoreQueue(resumeSaved(parseSaved(localStorage.getItem(queueKey(form))), s.tabCursor?.[form], today), today, pool, { seen: s.momentSeen, mutedChannels: s.mutedChannels }, queueAhead(rateRef.current));
          saved = dropOverStarted(saved, s.startShown);
        } catch {
          /* kein Speicher */
        }
        cursor.current = saved.length ? cursorFor(saved, false, clockNow().getTime()) : newMomentCursor(s.momentDay !== today);
        seedHist.current = recentFromLog(s.momentLog, pool);
        diag.current.push(`skip: ${rawPool.length - allPool.length} blocked`);
        queue.current.push(...saved);
        poorRef.current = pre?.poor() ?? false;
      }
      const rank = poorRef.current && pre ? netRank(pre.has) : undefined;
      const ctx = ctxOf(s);
      // Moment für Moment (Entscheidung 33): jeder Moment wird gegen die letzten 10 gewählt. Gescheiterte Momente verbrauchen eine Wahl, kommen aber nicht in die Schlange.
      const fill = () => {
        for (let guard = 0; queue.current.length < upTo && guard < upTo + pool.length; guard++) {
          const m = nextMoment(pool, { areaShares: s.settings.areaShares, weights: s.momentWeights, seen: s.momentSeen, mutedChannels: s.mutedChannels, now: clockNow().getTime(), rank, ctx }, cursor.current!, historyBefore(queue.current, queue.current.length, seedHist.current), rng.current);
          if (!m) {
            // Runde 47: einmalige Zeile je Lage, wenn die Mischung nichts mehr liefert (kein freier Moment oder nur Folgen aus dem Verlauf der letzten 10)
            const nf = freeCount(pool, s.momentSeen, s.mutedChannels, cursor.current!.used);
            // Runde 85: kein Zurücksetzen beim nächsten Fund. Ein Neuplanen (Netz schlecht) gibt den Rest der Schlange kurz frei und wählt dieselben Momente wieder, die Lage bleibt dieselbe.
            const nl = mixNullDecision(mixNullKey.current, pool.length, nf, queue.current.length);
            if (nl.log) {
              mixNullKey.current = nl.key;
              diag.current.push(mixNullLine(pool.length, nf));
            }
            break;
          }
          if (!bad.current.has(m.videoId)) queue.current.push(m);
        }
      };
      fill();
      // Runde 47 (Nebenbefund 3): reicht die Schlange nicht bis zum gefragten Moment (Endseite droht), fehlen ungesehene Momente vielleicht nur, weil nextMoment sie einmal
      // gewählt und die Sitzung sie verworfen hat (gescheitert, Sitzungs-Sperre). Sie stehen dann zur Wahl wie am Sitzungsbeginn. Was in der Schlange steht
      // (auch weggewischt) bleibt gesperrt. Höchstens ein Neuaufbau je Aufruf, die Mischregeln (Folge innerhalb 10) bleiben unberührt.
      if (need !== undefined && queue.current.length <= need && cursor.current) {
        const ids = discardedIds(pool, s.momentSeen, s.mutedChannels, cursor.current.used, new Set(queue.current.map((x) => x.id)), new Set(bad.current));
        if (ids.length) {
          for (const id of ids) cursor.current.used.delete(id);
          diag.current.push(`mix: released ${ids.length} discarded picks (used ${cursor.current.used.size})`);
          fill();
        }
      }
      // Audio-Reiter, Start (Brief 02): der erste Moment kommt aus dem Vorrat. Innerhalb der nächsten 3 der Mischung wird ein lokaler vorgezogen,
      // sonst kommt ein gehaltener Kopf der letzten Sitzung an die erste Stelle.
      if (firstBuild && form === 'audio' && pre && queue.current.length) {
        const held = (m: Moment) => pre.held(m.id) || LOCAL.has(keyOf(m));
        const heads = pre
          .startHeads()
          .map((h) => pool.find((m) => m.id === h.id))
          .filter((m): m is Moment => !!m && !s.momentSeen[m.id] && !s.mutedChannels[m.channel] && (s.startShown?.[m.id] ?? 0) < START_MAX);
        // Entscheidung 45: reichen die Köpfe nicht (gesehen, stumm, nicht mehr im Vorrat), kommt irgendein zulässiger Moment aus dem Vorrat
        const reserve = pre
          .heldIds()
          .map((id) => pool.find((m) => m.id === id))
          .filter((m): m is Moment => !!m && formOf(m) === 'audio' && !s.momentSeen[m.id] && !s.mutedChannels[m.channel] && (s.startShown?.[m.id] ?? 0) < START_MAX);
        const r = startOrder(queue.current, held, heads, reserve);
        queue.current = r.queue;
        diag.current.push(`deck: start order ${r.how} first=${queue.current[0]?.id ?? 'none'} heads=${pre.startHeads().length} usable=${heads.length} stock=${reserve.length}`);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pool, today, pre, form],
  );

  /**
   * Hosts der nächsten Momente auf CORS prüfen, bevor ein Moment sie braucht (ein winziger Abruf je Host, Ergebnis wird gemerkt).
   * So ist beim Abspielen und beim Anbinden nach der ersten Berührung schon klar, ob die geregelte Spur sicher ist.
   */
  const probeAhead = (at: number) => {
    if (!levelEnabled()) return;
    for (let j = Math.max(0, at); j <= at + 8 && j < queue.current.length; j++) {
      const m = queue.current[j];
      const url = m?.gainDb && m.form !== 'text' ? HLS.get(m.videoId) : undefined;
      if (url) void probeHost(url);
    }
  };

  /** Vorrat bekommt die Warteschlange, Blob-URLs für die nahen Momente werden bereitgehalten */
  const syncPre = (at: number) => {
    probeAhead(at);
    if (!pre) return;
    pre.setQueue(queue.current, at, rateRef.current);
    const w = pre.warmSet(queue.current, at, rateRef.current);
    // Brief 22: für Audio hält der Platten-Vorrat nichts mehr, Blob-URLs gibt es nur noch für Video
    void pre.warm(w);
    pre.trimWarm(new Set(w.map((x) => x.id)));
    // Runde 90: Speichern (localStorage, rund 13 ms bei 4x) hinter die Bewegung, wenn der Wechsel gerade läuft
    if (deferU.current) later(saveQueue);
    else saveQueue();
  };

  /** Pro gespieltem Moment eine Zeile "loud: lufs X, gain Y dB": gemessen und wirklich angewendet. Ändert sich der Weg (Rückfall), kommt die neue Zeile dazu. */
  const loudSeen = useRef(new Map<string, string>());
  const noteLoud = (slot: Slot, s: number) => {
    const m = queue.current[slot.index];
    if (!m || m.form === 'text') return;
    const info = slot.player?.loud?.();
    const line = loudLine(m.lufs, info?.db ?? 0, info?.how ?? 'unchanged');
    if (loudSeen.current.get(m.id) === line) return;
    loudSeen.current.set(m.id, line);
    recordLoud(m.id, line);
    diag.current.push(`slot${s} ${m.id} ${line}`);
  };

  /**
   * Erste Berührung: Web Audio starten. Der laufende Moment wird sofort an die geregelte Spur gehängt (Max, 30.10.2026), an der aktuellen Stelle.
   * Das ist ein Quellwechsel mit kurzer Lücke, und die Berührung schaltet den Ton ohnehin erst jetzt frei. Die Slots, die schon vor der Berührung
   * vorbereitet wurden und noch nicht laufen, bekommen ihren Moment neu, damit auch sie auf die geregelte Spur kommen.
   */
  const unlockLevel = () => {
    void unlockAudio().then(() => {
      const cur = current();
      const cm = queue.current[cur.index];
      if (cur.player && cur.index === idxRef.current && cm?.gainDb && HLS.has(cm.videoId)) cur.player.relevel?.();
      for (const sl of slots.current) {
        const nm = queue.current[sl.index];
        if (!sl.player || !sl.ready || sl.index <= idxRef.current || !nm?.gainDb || !HLS.has(nm.videoId)) continue;
        // Runde 15: ein Nachbar, der noch wartet, hat nichts geladen. Er kommt später ohnehin auf die richtige Spur.
        if (nbr.current.wait.has(sl)) continue;
        sl.mid = '';
        assign(sl, sl.index, false);
      }
    });
  };

  const slotFor = (j: number) => slots.current[single ? 0 : ((j % 3) + 3) % 3];
  const current = () => slotFor(idxRef.current);
  /** Der Moment an Stelle k ist ein Stream-Moment (HLS) mit erstem Bild und kann einen hängenden Moment ersetzen (switchCall) */
  const hlsReadyAt = (k: number): boolean => {
    const nm = queue.current[k];
    const ns = slotFor(k);
    return !!nm && nm.form !== 'text' && !nm.audio && !AUDIO_ONLY.has(nm.videoId) && HLS.has(nm.videoId) && !bad.current.has(nm.videoId) && ns.index === k && ns.mid === nm.id && ns.ready && !ns.broken && (ns.preloadLogged || !!ns.player?.isBuffered?.());
  };
  /**
   * Runde 84: Brücke zum YouTube-Deck. Alles liest Refs und das DOM beim Aufruf, darum bleibt es über Renderläufe gültig. Der Slot des Stellvertreters wird über sein Element gefunden.
   * Das Deck liegt nur über der Videofläche, wenn der Slot der aktuelle Moment ist, der Player spielt (data-live) und nichts darüber liegt (Standbild bei Pause, Tippfläche, Abrufkarte, Für dich).
   */
  deckBinderRef.current = !deckForm ? null : {
    isActive: (el) => {
      const sl = slots.current.find((x) => x.host && el instanceof Node && x.host.contains(el));
      return !!sl && sl.index === idxRef.current && activeRef.current && form === 'video' && !textRef.current;
    },
    rank: (el) => {
      const sl = slots.current.find((x) => x.host && el instanceof Node && x.host.contains(el));
      return sl ? sl.index - idxRef.current : -99;
    },
    rect: (el) => {
      const sl = slots.current.find((x) => x.host && el instanceof Node && x.host.contains(el));
      const r = sl?.host?.getBoundingClientRect();
      if (!r || r.width <= 0 || r.height <= 0) return null;
      // Runde 84: der Eckenradius der Videofläche (Handy-Ansicht: randlos, 0), das Deck übernimmt ihn
      const rad = sl?.host ? parseFloat(getComputedStyle(sl.host).borderTopLeftRadius) : 0;
      return { x: r.left, y: r.top, w: r.width, h: r.height, radius: Number.isFinite(rad) ? rad : 0 };
    },
    showable: (el) => {
      const sl = slots.current.find((x) => x.host && el instanceof Node && x.host.contains(el));
      const e = sl?.el;
      if (!e || !e.hasAttribute('data-live') || e.hasAttribute('data-hold') || e.hasAttribute('data-paused') || e.hasAttribute('data-tap') || e.getAttribute('aria-hidden') === 'true') return false;
      return !forYouRef.current && !recallRef.current && document.visibilityState === 'visible';
    },
    via: () => reachVia.current,
    cover: (el, on) => {
      const sl = slots.current.find((x) => x.host && el instanceof Node && x.host.contains(el));
      sl?.el?.toggleAttribute('data-ytmove', on);
    },
    refused: (el, why) => {
      const sl = slots.current.find((x) => x.host && el instanceof Node && x.host.contains(el));
      if (!sl || sl.index !== idxRef.current) return;
      diag.current.push(`ytd: refused ${sl.mid} (${why}), tap needed`);
      waitTapMid.current = sl.mid;
      showTapMoment(sl.mid, `video: waiting for tap ${sl.mid} (deck refused)`);
    },
  };
  const applySound = (p: YTPlayer) => (soundOn.current ? p.unMute() : p.mute());
  /** Brief 23: YouTube-Moment auf iOS (nur cue, Start im Wisch-Handler) */
  const iosYt = (m: Moment | undefined): boolean => (IOS || deckForm) && !!m && m.form !== 'text' && !m.audio && !ytStub.current && streamKind(m) === 'youtube';
  const unlockLast = useRef('');
  /**
   * Runde 65: in der Geste alle Video-Elemente der Nachbar-Slots freischalten (stumm mit der Stille anspielen), wie es das Audio-Deck mit seinen Elementen tut. Ohne das lehnt iOS das
   * play() mit Ton ab, das der automatische Wechsel auf einen Nachbarn ohne Geste schickt ("refused NotAllowedError", dann stumm gestartet, ein Tipp nur für den Ton).
   * Der aktive Slot bleibt unberührt: sein Start läuft selbst in der Geste. Elemente mit Quelle auch (skipped).
   * Läuft nur bis UNLOCK_GESTURE_MS nach einer Aktivierung (gesture.ts, activationAgeMs): WebKit reicht die Geste an Zeitgeber unter einer Sekunde weiter, der Feed baut seine Player
   * nach einem Reiterwechsel noch in diesem Fenster. Spätere Player kommen bei der nächsten Geste dran (Elemente ohne Quelle).
   */
  const unlockVideoEls = () => {
    if (form !== 'video' || !activeRef.current || activationAgeMs() > UNLOCK_GESTURE_MS) return;
    const t = Date.now();
    const rs: Promise<UnlockResult>[] = [];
    for (const sl of slots.current) {
      if (!sl.player || sl.index === idxRef.current) continue;
      const r = sl.player.unlockMedia?.();
      if (r) rs.push(r);
    }
    if (!rs.length) return;
    void Promise.all(rs).then((all) => {
      const sum = (k: Exclude<keyof UnlockResult, 'errs'>) => all.reduce((a, r) => a + r[k], 0);
      // Runde 73b: Namen der als timeout gezählten Fehler, nur wenn es welche gab
      const errs: Record<string, number> = {};
      for (const r of all) for (const [k, c] of Object.entries(r.errs)) errs[k] = (errs[k] ?? 0) + c;
      const errsTxt = Object.entries(errs).map(([k, c]) => `${k}x${c}`).join(',');
      const line = `video: unlock ${sum('n')} elements ok=${sum('ok')} rejected=${sum('rejected')} timeout=${sum('timeout')} skipped=${sum('skipped')}${errsTxt ? ` errs=${errsTxt}` : ''}`;
      // Eine Zeile je Änderung: Gesten ohne Neues (alles schon frei) bleiben still
      if (line === unlockLast.current) return;
      unlockLast.current = line;
      diag.current.push(`${line} after ${Date.now() - t} ms`);
    });
  };
  /** Ein im Wisch-Handler gestarteter Moment, der nie aktuell wurde (Finger fängt die Feder, Seite federt zurück): anhalten, der aktuelle läuft weiter */
  /** Runde 114: letzter Start im Wisch-Handler (Zeit, Moment), für den Tonwächter */
  const lastGesture = useRef({ at: 0, mid: '' });
  const undoGesturePlay = (keep?: Slot) => {
    let undone = false;
    for (const sl of slots.current) {
      // Runde 114: alte Marken und geleerte Slots überspringen
      if (sl === keep || sl.index === idxRef.current || !undoApplies({ gestureAt: sl.gestureAt, now: performance.now(), windowMs: GESTURE_MS, mid: sl.mid, st: sl.st })) continue;
      sl.gestureAt = 0;
      sl.gestureLogged = false;
      clearStartWatch(sl);
      undone = true;
      try {
        sl.player?.pauseVideo();
        const mw = queue.current[sl.index];
        if (mw) sl.player?.seekTo?.(mw.start, true);
      } catch {
        /* Player nicht bereit */
      }
      diag.current.push(`yt: gesture play undone ${sl.mid}`);
    }
    // Runde 114: der zurückgenommene Gestenstart zählt für den Tonwächter nicht mehr
    if (undone) lastGesture.current = { at: 0, mid: '' };
    // Der aktuelle Moment wurde im Wisch-Handler angehalten, ohne dass ein Wechsel folgte: weiter (der Player hat in einer Geste gespielt, der Befehl braucht keine)
    const cs = current();
    if (undone && !keep && cs.st === STATE.PAUSED && !userPaused.current && endedAt.current !== idxRef.current && !textRef.current && !forYouRef.current && !recallRef.current) {
      try {
        cs.player?.playVideo();
      } catch {
        /* Player nicht bereit */
      }
    }
  };
  /**
   * Brief 23 (iOS, Variante a): Der Wisch ist entschieden, die Feder läuft noch. Der nächste YouTube-Moment startet jetzt, synchron im Handler
   * der Berührung, damit die Geste über postMessage im IFrame ankommt. goTo am Ende der Feder findet ihn dann schon spielend vor
   * (wie nach einem Warmlauf) und startet nichts Zweites. Der verlassene Moment hält sofort an, sonst spielen beide bis zum Ende der Feder.
   */
  const playInGesture = (next: number) => {
    if (!IOS || single || textRef.current || forYouRef.current || recallRef.current) return;
    // Runde 84: im Deck-Modus gibt es keinen eigenen IFrame je Slot. Der Start des nächsten Moments kommt mit goTo (Deck freigegeben) oder dem Tipp, nicht im Loslassen eines Wischs.
    if (deckForm) return;
    // Runde 81: solange der Video-Reiter auf den ersten Tipp wartet, startet kein Wisch einen Moment (iOS müsste es ablehnen)
    if (form === 'video' && videoNeedsTap()) return;
    const m = queue.current[next];
    const sl = slotFor(next);
    if (!iosYt(m) || !sl.player || !sl.ready || sl.mid !== m!.id || sl.broken || sl.st === STATE.PLAYING) return;
    try {
      undoGesturePlay(sl);
      current().player?.pauseVideo();
      if (soundOn.current) sl.player.unMute();
      sl.player.playVideo();
      sl.gestureAt = performance.now();
      lastGesture.current = { at: sl.gestureAt, mid: m!.id };
      sl.gestureLogged = false;
      // Runde 19: kein setPlaybackRate mehr direkt nach dem Startbefehl. Der Player ist noch nicht gestartet und fiel nach 3 oft auf -1 zurück (Diag 16.11.),
      // ein Tempobefehl mitten im Start ist der einzige eigene Befehl dort. Das Tempo kommt mit PLAYING (onState, auch für den Nachbarn in der Geste).
      diag.current.push(`yt: play in gesture ${m!.id}${soundOn.current ? '' : ' (muted)'}`);
      watchStart(sl);
    } catch {
      /* Player nicht bereit, goTo startet wie bisher */
    }
  };
  /** Issue 54: Startüberwachung dieses Slots beenden (neuer Moment, PLAYING angekommen, Wisch zurückgefedert) */
  const clearStartWatch = (sl: Slot) => {
    window.clearTimeout(sl.startTimer);
    sl.startTimer = 0;
    sl.startRetried = false;
  };
  /**
   * Issue 54 (iOS): nach einem Start in der Geste muss PLAYING kommen. Bleibt der Player bei -1, 3 oder 5, gehen gestaffelt bis zu zwei
   * weitere playVideo ab (ohne Tonänderung, nie im Zustand 3, Runde 19: nach 800 ms und 2000 ms später), nach 6 s ohne PLAYING steht die Tippfläche "Tap to play" (Weg aus Brief 23).
   * Runde 114: bleibt der Player nach einem Versuch auf -1, steht sie schon nach rund 2 s.
   * Ein Nachbar, der nie aktuell wurde (Feder zurück), wird von undoGesturePlay abgeräumt, die Überwachung endet dort mit.
   */
  /**
   * Runde 72: noGesture = der Start kam vom automatischen Weiterschalten am Clip-Ende (keine Geste). iOS lässt dort oft kein Abspielen zu: nach einem Wiederholungsversuch
   * ohne Erfolg steht früh die Tippfläche (Zeile "yt: needs tap (auto advance)"), der Moment wird nie übersprungen.
   */
  const watchStart = (sl: Slot, noGesture = false) => {
    clearStartWatch(sl);
    const mid = sl.mid;
    const t0 = performance.now();
    let tries = 0;
    let lastTryAt = 0;
    // Runde 19: der Slot bleibt in der Geste noch Nachbar, bis die Feder endet (goTo). Das ist kein Hängen, die Überwachung wartet darauf.
    // Runde 72: ohne Geste gibt es dieses Warten nicht. Wurde der Moment weggewischt, endet die Überwachung sofort (keine Tippfläche für einen nicht mehr aktuellen Moment).
    const pendingIdx = () => !noGesture && sl.index !== idxRef.current && performance.now() - t0 < GESTURE_MS;
    // Runde 72: ohne Geste zählt eine Fremdpause (Zustand 2, kein eigener Pausebefehl, Selbstpause-Pfad nicht zuständig) als hängend, sonst bleibt nur der 25-s-Skip
    const pausedStuck = () => noGesture && sl.st === STATE.PAUSED && !sl.ownPause && sl.selfPauses === 0;
    const stuck = () => sl.mid === mid && (sl.index === idxRef.current || pendingIdx()) && sl.st !== STATE.PLAYING && (sl.st !== STATE.PAUSED || pausedStuck()) && sl.st !== STATE.ENDED && !userPaused.current && !sl.broken && !textRef.current && !forYouRef.current && !recallRef.current;
    const step = () => {
      sl.startTimer = 0;
      if (!stuck()) return;
      const now = performance.now();
      const wm = queue.current[sl.index];
      const c = startWatchCall({ own: !!wm && wm.id === mid && streamKind(wm) !== 'youtube', st: sl.st, tries, sinceCmdMs: now - t0, sinceTryMs: lastTryAt ? now - lastTryAt : 0, noGesture });
      // Runde 84: automatisch erreichter Moment im schwachen Netz: der Wechsel auf einen bereiten Stream-Nachbarn kommt erst nach SWITCH_AUTO_WEAK_MS (6 s). Die Tippfläche nach START_GIVEUP_MS
      // käme gleichzeitig und verhinderte ihn: sie wartet nur im schwachen Netz, solange ein bereiter Nachbar da ist, höchstens 1,5 s länger (im guten Netz kommt sie wie vor Runde 84) (der Wechsel ist dann schon gefallen oder der Nachbar nicht mehr bereit).
      if (c.call === 'tap' && noGesture && reachVia.current === 'auto' && (poorRef.current || weakNow()) && now - t0 >= START_GIVEUP_MS && now - t0 < START_GIVEUP_MS + 1500 && (hlsReadyAt(idxRef.current + 1) || hlsReadyAt(idxRef.current + 2))) {
        sl.startTimer = window.setTimeout(step, START_POLL_MS);
        return;
      }
      if (c.call === 'tap') {
        diag.current.push(c.auto ? `yt: needs tap (auto advance) ${mid} st=${sl.st} after ${Math.round(now - t0)} ms` : `yt: no start ${mid} st=${sl.st} after ${Math.round(now - t0)} ms`);
        showTapPlay(sl);
        return;
      }
      if (c.call === 'retry') {
        tries = c.try;
        lastTryAt = now;
        sl.startRetried = true;
        diag.current.push(`yt: retry start ${mid} st=${sl.st} after ${Math.round(now - t0)} ms (try ${tries})`);
        try {
          sl.player?.playVideo();
        } catch {
          /* Player nicht bereit */
        }
        sl.startTimer = window.setTimeout(step, START_POLL_MS);
        return;
      }
      sl.startTimer = window.setTimeout(step, c.waitMs);
    };
    step();
  };
  /** Brief 23 (Variante c): Tippfläche "Tap to play" für den aktuellen YouTube-Moment, der sich zweimal selbst angehalten hat. Leer: keine. */
  const [tapPlay, setTapPlay] = useState('');
  const tapRef = useRef('');
  /** Runde 73: ID des Moments, dessen Tippfläche der Nutzer zuletzt angetippt hat. Er hat ihn gewählt: weder Wechsel "ohne erstes Bild" noch Rettung ersetzen ihn. Ein anderer Moment vergleicht ungleich, die Ref braucht kein Zurücksetzen. */
  const tappedMid = useRef('');
  /** Runde 81: Moment, für den der Video-Reiter auf den ersten Tipp wartet (kein Startversuch, keine Uhr "kein erstes Bild", kein Wechsel). Leer: keiner. */
  const waitTapMid = useRef('');
  /** Runde 81: soll der aktuelle Moment j im Video-Reiter auf den Tipp warten? (iOS, Wisch in den Reiter, seitdem keine Aktivierung) */
  const holdForTap = (j: number): boolean => {
    if (!(IOS && form === 'video' && j === idxRef.current && videoNeedsTap())) return false;
    // Runde 84: ein freigegebenes Deck startet YouTube-Momente nach einem Wisch in den Reiter ohne Tipp (HLS-Momente warten weiter wie in Runde 81)
    const jm = queue.current[j];
    return !(deckForm && ytDeck().unlocked && !!jm && streamKind(jm) === 'youtube');
  };
  /** Runde 84: der vorige Moment war ein YouTube-Moment (für die Zeile "ytd: hls after yt") */
  const prevWasYt = useRef(false);
  const prevWasHls = useRef(false);
  /** line: Diag-Zeile dazu (null: der Aufrufer hat sie schon geschrieben) */
  const showTapMoment = (mid: string, line: string | null) => {
    if (!mid || tapRef.current === mid) return;
    tapRef.current = mid;
    // Runde 84: Deck-Modus, Tippfläche für den aktuellen Moment: Zählung "taps_needed" und, bei HLS direkt nach YouTube, die Zeile "hls after yt refused"
    if (deckForm) {
      const tm = queue.current[idxRef.current];
      if (tm && tm.id === mid) {
        if (streamKind(tm) === 'youtube') ytDeck().noteTapNeeded();
        else if (prevWasYt.current) ytDeck().noteHls(tm.id, false);
        if (streamKind(tm) === 'youtube' && prevWasHls.current) ytDeck().noteYtAfterHls(tm.videoId, false);
      }
    }
    setTapPlay(mid);
    setLoading(false);
    setDeckWait(false);
    if (line) diag.current.push(line);
  };
  const showTapPlay = (sl: Slot) => showTapMoment(sl.mid, `yt: tap to play ${sl.mid}`);
  /**
   * Runde 7 (Issue 60): das Audio-Deck meldet einen abgelehnten Start oder Tausch (NotAllowedError, auf iOS ohne Geste erwartet). Sofort steht dieselbe Tippfläche wie
   * beim YouTube-Weg, der Tipp startet den Moment synchron im Handler. Solange sie steht, stößt soundGuard nicht nach, kein "slow net", kein Watchdog-Skip.
   */
  const refusedRef = useRef<(id: string, why: string) => void>(() => {});
  refusedRef.current = (id) => {
    const m = queue.current[idxRef.current];
    if (!m || m.videoId !== id || textRef.current || forYouRef.current || recallRef.current || !activeRef.current) return;
    showTapMoment(current().mid || m.id, null);
  };
  const clearTapPlay = () => {
    if (!tapRef.current) return;
    tapRef.current = '';
    setTapPlay('');
  };
  /**
   * Runde 21: nur für Audio und Video (measuresWait), Lesezeiten im Text-Reiter sind keine Wartezeit.
   * Runde 20: Wisch oder Tipp auf einen Moment beginnt die Messung der erlebten Wartezeit. Hing der vorige Moment noch (kein Fortschritt seit über GAP_MS), steht seine
   * Wartezeit oder Unterbrechung mit "(left)" im Protokoll, denn das Wegwischen ist dann der Befund. "first-frame" reicht dafür nicht: es endet mit dem Zustand PLAYING, nicht mit Zeitfortschritt.
   */
  const startWait = (m: Moment | undefined) => {
    const now = performance.now();
    const w = waitRef.current;
    if (w && now - w.t0 > GAP_MS) diag.current.push(`wait: ${w.id} ${Math.round(now - w.t0)} ms to play (left)`);
    const g = gapRef.current;
    if (g?.stalled) diag.current.push(`gap: ${g.id} ${Math.round(now - g.at)} ms (left)`);
    waitRef.current = m && measuresWait(m) ? { id: m.id, t0: now, last: null } : null;
    gapRef.current = null;
  };
  /**
   * Runde 20: im Takt der Abfrage (kein eigener Zeitgeber). wait: erster Zeitfortschritt im Zustand PLAYING nach Wisch oder Tipp. gap: Unterbrechung über GAP_MS
   * während des Abspielens (Wunsch zu spielen, nicht pausiert, sichtbar), geschrieben, wenn die Zeit wieder läuft. Ein Sprung über 5 s (Spulen) zählt nicht.
   */
  const measureWait = (id: string, st: number, c: number) => {
    const now = performance.now();
    // Runde 37 (D): solange die Abrufkarte offen steht, läuft keine Wartezeit. Die Messung beginnt neu, wenn die Karte schließt (closeRecall), "wait:" zeigt die echte Zeit bis zum Ton.
    if (recallRef.current) {
      waitRef.current = restartWait(waitRef.current, now);
      gapRef.current = null;
      return;
    }
    if (userPaused.current || !activeRef.current || isBackground(document.visibilityState) || tapRef.current === id) {
      waitRef.current = null;
      gapRef.current = null;
      return;
    }
    const w = waitRef.current;
    if (w && w.id === id) {
      const adv = w.last === null ? 0 : c - w.last;
      w.last = c;
      if (st === STATE.PLAYING && adv > 0.05 && adv < 5) {
        diag.current.push(`wait: ${id} ${Math.round(now - w.t0)} ms to play`);
        waitRef.current = null;
      }
    }
    // Runde 114: bis zum ersten Fortschritt ist es Startwartezeit, keine Lücke
    if (waitRef.current?.id === id) {
      gapRef.current = null;
      return;
    }
    if (st !== STATE.PLAYING && st !== STATE.BUFFERING) {
      gapRef.current = null;
      return;
    }
    const g = gapRef.current;
    if (!g || g.id !== id) {
      gapRef.current = { id, c, at: now, stalled: false };
      return;
    }
    const d = Math.abs(c - g.c);
    if (d > 0.05) {
      if (d < 5 && now - g.at > GAP_MS) diag.current.push(`gap: ${id} ${Math.round(now - g.at)} ms`);
      gapRef.current = { id, c, at: now, stalled: false };
    } else if (now - g.at > GAP_MS) g.stalled = true;
  };

  // ---- Video-Reiter: Warmlauf, Abdeckfläche, Vorlade-Gate (Issue 22, Entscheidung 29). Nur Referenzen, damit auch ältere Closures stimmen. ----
  /** Kontext für die Warmlauf-Regeln (warmup.ts) */
  const warmCtxOf = (j: number): WarmCtx => {
    const m = queue.current[j];
    return {
      youtube: !!m && m.form !== 'text' && !m.audio && !ytStub.current && streamKind(m) === 'youtube',
      lenS: m ? m.end - m.start : 0,
      text: textRef.current || m?.form === 'text',
      forYou: forYouRef.current,
      recall: recallRef.current,
      visible: typeof document === 'undefined' || document.visibilityState === 'visible',
      single: stateRef.current.settings.playerMode === 'single',
    };
  };
  const setCover = (slot: Slot, on: boolean) => {
    if (slot.cover) slot.cover.style.visibility = on ? 'visible' : 'hidden';
  };
  /** Die Fläche liegt nur, solange der Moment spielt, aktuell ist und die Frist läuft. Pause und Standbild brauchen sie nicht (das Vorschaubild deckt alles). */
  const syncCover = (slot: Slot) => setCover(slot, slot.index === idxRef.current && slot.st === STATE.PLAYING && slot.coverEnd > performance.now());
  /** Erstes PLAYING des aktuellen Moments: Frist der Abdeckfläche beginnt (Kaltstart, zu früher Wisch). Nach einem fertigen Warmlauf ist coverMs 0. */
  const startCover = (slot: Slot) => {
    if (slot.coverMs <= 0) return;
    if (!slot.coverEnd) {
      slot.coverEnd = performance.now() + slot.coverMs;
      window.clearTimeout(slot.coverTimer);
      slot.coverTimer = window.setTimeout(() => syncCover(slot), slot.coverMs + 20);
      diag.current.push(`video: cover on ${slot.mid} ${slot.coverMs} ms`);
    }
    syncCover(slot);
  };
  /** Runde 114: die Zeile "video: stall" steht erst am Ende der Unterbrechung, mit Dauer, und nur ab STALL_LOG_MS */
  const flushStall = (slot: Slot, left = false) => {
    if (!slot.stallAt) return;
    const ms = Math.round(performance.now() - slot.stallAt);
    slot.stallAt = 0;
    if (ms >= STALL_LOG_MS) diag.current.push(`video: stall ${slot.stallNote}, ${ms} ms${left ? ' (left)' : ''}`);
  };
  /** Neuer Moment im Slot: Warmlauf, Abdeckfläche und Zähler zurück auf Anfang */
  const resetWarm = (slot: Slot) => {
    window.clearTimeout(slot.warmTimer);
    window.clearTimeout(slot.coverTimer);
    flushStall(slot, true);
    Object.assign(slot, { warm: 'idle', warmTimer: 0, warmAt: 0, visited: false, stalls: 0, playedAt: 0, coverMs: 0, coverEnd: 0, coverTimer: 0 });
    setCover(slot, false);
  };
  /**
   * Der nächste Moment läuft stumm bis die YouTube-Einblendung weg ist (WARM_MS nach PLAYING), dann angehalten und zurück auf den Start.
   * Beim Wisch wird er nur noch hörbar und weitergespielt. Hat der Wisch den Slot vorher erreicht, kommt hier nichts mehr an.
   */
  const startWarmTimer = (slot: Slot) => {
    if (slot.warmTimer) return;
    slot.warmAt = performance.now();
    const mid = slot.mid;
    const n = slots.current.indexOf(slot);
    const arm = (ms: number, tries: number) => {
      slot.warmTimer = window.setTimeout(() => {
        slot.warmTimer = 0;
        const m = queue.current[slot.index];
        if (!m || slot.mid !== mid || slot.warm !== 'running' || roleOf(slot.index, idxRef.current) !== 'next') return;
        const played = (slot.player?.getCurrentTime?.() ?? m.start) - m.start;
        // Kaum gelaufen (Puffern): zweimal noch etwas warten, dann so abschließen
        if (played < 1.5 && tries < 2) {
          arm(1500, tries + 1);
          return;
        }
        slot.warm = 'done';
        try {
          slot.player?.pauseVideo();
          slot.player?.seekTo?.(m.start, true);
        } catch {
          /* Player nicht bereit */
        }
        diag.current.push(`video: warm done slot${n} ${mid} played ${played.toFixed(1)}s net ${netType()}`);
      }, ms);
    };
    arm(WARM_MS, 0);
  };
  /** Nach dem Wisch ist der übernächste Moment der nächste: sein Warmlauf beginnt jetzt. Wartet er noch am ersten Bild, läuft er an, sonst kommt er von selbst. */
  const promoteWarm = (slot: Slot, n: number) => {
    // iOS, Brief 23: YouTube-Momente laufen nicht stumm warm, der Slot bleibt beim cue stehen (keine Zeile, die Zeile "yt: warm cue" kam schon beim Laden)
    if (iosYt(queue.current[slot.index])) return;
    slot.warm = 'running';
    slot.warmAt = 0;
    diag.current.push(`video: warm start slot${n} ${slot.mid} st=${slot.st}`);
    if (slot.player && slot.ready && slot.st === STATE.PAUSED) {
      try {
        slot.player.mute();
        slot.player.playVideo();
      } catch {
        /* Player nicht bereit */
      }
    }
  };
  /**
   * Erstes Bild des aktuellen Moments nach dem Wisch (oder nach dem Kaltstart): Zeile first-frame (unverändert), Messung für die Einstellungen,
   * dazu die Zeile "video: swipe→ready .., →playing .., net .." (Issue 22) und alle fünf Messungen Median und p90 der letzten 20.
   */
  const frameDone = (slot: Slot) => {
    const fm = queue.current[slot.index];
    if (fm && slot.index === idxRef.current) played.current.markReady(fm.id);
    const stw = switchTo.current;
    if (stw && fm && stw.id === fm.id && slot.index === idxRef.current) {
      if (!stw.logged) diag.current.push(`video: switch ok ${fm.id} first frame ${Math.round(performance.now() - stw.at)} ms after the switch`);
      switchTo.current = null;
    }
    const sw = swipe.current;
    if (sw && slot.index === sw.j && sw.j === idxRef.current) {
      swipe.current = null;
      const ms = Math.round(performance.now() - sw.t0);
      diag.current.push(`first-frame ${ms}ms ${sw.buffered ? 'buffered' : 'cold'}${slot.player?.isLocal?.() ? ' local' : ''}`);
      // Runde 19: Wisch bis playing über 3 s (nicht der Kaltstart der App) merkt das schwache Netz. Audio-Reiter: das Deck führt seinen eigenen Merker.
      // Runde 114: nach einem Tipp zum Starten ist die Zeit kein Netzurteil
      if (weakFromStart({ ms, coldStart: !!vstat.current?.start, audio: weakForm.current === 'audio', tapped: tappedMid.current === slot.mid })) markWeakVideo();
      // Runde 114: dasselbe gilt für das Netzurteil des Vorladers und die Startzeiten-Statistik
      if (tappedMid.current !== slot.mid) {
        pre?.recordStart(ms, sw.buffered);
        update((x) => ({ ...x, playLatency: addSample(x.playLatency, { ms, buffered: sw.buffered, at: Date.now() }) }));
      }
    }
    const vs = vstat.current;
    const m = queue.current[slot.index];
    if (!vs || vs.done || slot.index !== vs.j || vs.j !== idxRef.current || !m || streamKind(m) !== 'youtube') return;
    vs.done = true;
    const playing = Math.round(performance.now() - vs.t0);
    diag.current.push(`video: ${vs.start ? 'start' : 'swipe'}→ready ${vs.readyAt ?? playing}ms, →playing ${playing}ms, net ${netType()}, ${vs.mode}${tappedMid.current === slot.mid ? ' tap' : ''}`);
    if (vs.start) return; // der Kaltstart zählt nicht in Median und p90 der Wische
    ytFrames.current.push(playing);
    const n = ytFrames.current.length;
    if (n % 5 === 0) {
      const st = videoStats(ytFrames.current.slice(-20));
      diag.current.push(`video: median ${st.median}ms, p90 ${st.p90}ms over last ${st.n} swipes`);
    }
  };
  /** Der aktuelle Moment ist ein Stream-Moment (TED) im Video-Reiter: dann haben die Nachbarn zu warten (Runde 15) */
  const activeIsStream = (): boolean => {
    const cm = queue.current[idxRef.current];
    return slots.current.length > 1 && !textRef.current && !!cm && cm.form !== 'text' && cm.form !== 'audio' && !cm.audio && HLS.has(cm.videoId) && !AUDIO_ONLY.has(cm.videoId);
  };
  /** Runde 16: der aktuelle Moment ist ein YouTube-Moment im Video-Reiter: HLS-Nachbarn warten, bis er spielt */
  const activeIsYoutube = (): boolean => {
    const cm = queue.current[idxRef.current];
    return slots.current.length > 1 && !textRef.current && !!cm && cm.form !== 'text' && cm.form !== 'audio' && !cm.audio && streamKind(cm) === 'youtube';
  };
  /** Beobachtung des aktiven Moments für neighborCall (Stream: Element, YouTube: Zustand und Zeit seit PLAYING) */
  const activeObs = (): ActiveObs => {
    const cs = current();
    if (activeIsYoutube()) {
      const y = nbr.current.yt;
      const sinceMs = Math.round(performance.now() - nbr.current.at);
      return youtubeObs({ st: cs.st, playingAtMs: y.id === cs.mid && y.at > 0 ? Math.round(performance.now() - y.at) : 0, userPaused: userPaused.current, sinceMs, playedBefore: cs.playedAt > 0 });
    }
    const o = cs.player?.hlsObs?.() ?? null;
    // Ohne Beobachtung (Player noch nicht bereit): wie ein Moment, der nicht spielt. So greift die Frist auch, wenn der aktive Moment gar nicht anläuft.
    if (!o) return { playedBefore: cs.playedAt > 0, playing: false, playingMs: 0, waitingMs: 0, rs: 0, ahead: 0, userPaused: userPaused.current, sinceMs: Math.round(performance.now() - nbr.current.at) };
    return { playedBefore: cs.playedAt > 0, playing: o.playing, playingMs: o.playingMs, waitingMs: o.waitingMs, rs: o.rs, ahead: o.ahead, userPaused: userPaused.current, sinceMs: Math.round(performance.now() - nbr.current.at) };
  };
  /** Ein Nachbar hat sein erstes Bild (canplay), oder braucht nichts */
  const nbrReady = (j: number): boolean => {
    const m = queue.current[j];
    if (!m) return true;
    if (m.form === 'text') return true;
    const sl = slotFor(j);
    return sl.index === j && (sl.broken || sl.preloadLogged || (sl.mid === m.id && !!sl.player?.isBuffered?.()));
  };
  /**
   * Nachbar parken statt laden. Hält der Slot noch einen älteren Moment (Wisch: der Slot des vorigen Moments wird zum übernächsten), gibt er dessen Quelle frei,
   * sonst puffert der vorige Moment weiter und nimmt dem aktiven die Leitung.
   */
  const parkNeighbor = (slot: Slot, m: Moment) => {
    nbr.current.wait.add(slot);
    // Runde 114: ein geparkter Slot trägt keinen Gestenstart mehr
    slot.gestureAt = 0;
    slot.gestureLogged = false;
    if (slot.mid && slot.mid !== m.id && slot.player?.unloadPreload?.()) {
      slot.mid = '';
      slot.loadStart = -1;
      slot.st = STATE.UNSTARTED;
    }
    if (!nbr.current.logged.has(m.id)) {
      nbr.current.logged.add(m.id);
      diag.current.push(activeIsYoutube() ? 'video: neighbor preload deferred (youtube not playing)' : 'video: neighbor preload deferred (active not stable)');
    }
  };
  /**
   * Alle 250 ms: darf ein wartender Nachbar jetzt laden, muss ein ladender angehalten werden. Reihenfolge: erst der nächste, der übernächste,
   * wenn der nächste canplay hatte. Hängt der aktive Moment ohne Start, darf der nächste nach DEADLINE_MS laden (Zeile nennt die Frist).
   */
  const neighborTick = () => {
    const n = nbr.current;
    if (idxRef.current !== n.idx) {
      n.idx = idxRef.current;
      n.at = performance.now();
    }
    for (const sl of [...n.wait]) if (sl.index < 0 || sl.index <= idxRef.current || sl.index > idxRef.current + 2) n.wait.delete(sl);
    if (!activeIsStream() && !activeIsYoutube()) {
      // Aktueller Moment ist kein Stream mehr (Wisch auf YouTube, Reiterwechsel): wartende Nachbarn laden nach den bisherigen Regeln
      for (const sl of [...n.wait]) {
        n.wait.delete(sl);
        if (sl.player && sl.ready && sl.index > idxRef.current) assign(sl, sl.index, false);
      }
      return;
    }
    syncWeak();
    const a: ActiveObs = { ...activeObs(), weak: weakNow(), deadlineMs: VIDEO_SWITCH ? (activeIsYoutube() ? SWITCH_MS : PRELOAD_EARLY_MS) : undefined };
    for (const [id] of n.started) {
      const k = queue.current.findIndex((x) => x.id === id);
      if (k < idxRef.current - 1 || k > idxRef.current + 2) n.started.delete(id);
    }
    for (const rank of [1, 2] as const) {
      const j = idxRef.current + rank;
      const m = queue.current[j];
      if (!m || m.form === 'text') continue;
      const sl = slotFor(j);
      if (sl.index !== j) continue;
      const parked = n.wait.has(sl);
      const startedAt = n.started.get(m.id) ?? 0;
      const loading = !parked && startedAt > 0 && sl.mid === m.id;
      const prevStartedAt = rank === 2 ? n.started.get(queue.current[j - 1]?.id ?? '') ?? 0 : 0;
      // Runde 41 (HLS_BEHIND_YT): im schwachen Netz lädt ein HLS-Moment hinter einem YouTube-Nachbarn wie ein nächster Nachbar
      const hung = VIDEO_SWITCH && !a.playedBefore && a.sinceMs >= SWITCH_MS;
      const eff: 1 | 2 = hlsBehindYt({ weak: !!a.weak || hung, rank, rank1IsYoutube: rank === 2 && !!queue.current[idxRef.current + 1] && streamKind(queue.current[idxRef.current + 1]) === 'youtube', selfIsHls: HLS.has(m.videoId) }) ? 1 : rank;
      const c = neighborCall(a, {
        rank: eff,
        started: loading,
        canplay: sl.preloadLogged && sl.mid === m.id,
        prevCanplay: eff === 1 || nbrReady(j - 1),
        prevStartedMs: prevStartedAt ? Math.round(performance.now() - prevStartedAt) : 0,
      });
      if (c.call === 'start' && parked) {
        n.wait.delete(sl);
        n.started.set(m.id, performance.now());
        diag.current.push(`video: neighbor preload start ${m.id}${c.why === 'deadline' ? ` (deadline ${(a.deadlineMs ?? 6000) / 1000} s, ` + (activeIsYoutube() ? 'youtube not playing)' : 'active not stable)') : c.why === 'paused' ? ' (active paused)' : eff !== rank ? ' (hls behind youtube, weak net)' : ''}`);
        assign(sl, j, false);
      } else if (c.call === 'pause' && loading && sl.player?.unloadPreload?.()) {
        // Stockt der aktive Moment, hört der ladende Nachbar auf: Quelle frei, später neu cuen
        const mid = sl.mid;
        sl.mid = '';
        sl.loadStart = -1;
        sl.st = STATE.UNSTARTED;
        sl.cueAt = 0;
        n.started.delete(m.id);
        n.wait.add(sl);
        diag.current.push(`video: neighbor preload paused (${activeIsYoutube() ? 'youtube buffering' : 'active stalled'}) ${mid}`);
      }
    }
  };
  const neighborTickRef = useRef(neighborTick);
  neighborTickRef.current = neighborTick;
  /** Kaltstart: die Vorlade-Player laden erst, wenn der aktuelle Moment spielt (oder GATE_MS vergangen sind) */
  const openGate = (why: string) => {
    if (gateOpen.current) return;
    gateOpen.current = true;
    window.clearTimeout(gateTimer.current);
    const waiting = [...gateWait.current];
    gateWait.current.clear();
    diag.current.push(`video: preload gate open (${why}), ${waiting.length} waiting`);
    // Brief 12: ein wartender Slot, der inzwischen der aktuelle ist (Fehler-Skip vor dem ersten Bild), spielt schon. Ihn hier ohne play neu zuzuweisen hieße pauseVideo
    // auf den laufenden Moment, danach stand er bis zur Hänge-Überwachung still.
    for (const sl of waiting) if (sl.index >= 0 && sl.index !== idxRef.current && sl.player && sl.ready) assign(sl, sl.index, false);
  };

  const openGateRef = useRef(openGate);
  openGateRef.current = openGate;

  const assign = useCallback((slot: Slot, j: number, play: boolean) => {
    const m = queue.current[j];
    slot.index = j;
    // Runde 47: Slot ohne Player (beim Start fehlte sein Moment): jetzt anlegen, sein onReady weist den Moment dann zu und startet ihn (AUDIO_ONLY meldet sofort bereit)
    if (m && m.form !== 'text' && !slot.player && slot.lateMount) {
      const mnt = slot.lateMount;
      slot.lateMount = null;
      try {
        slot.player = mnt(m.videoId);
        diag.current.push(`slot: late player for ${m.id}`);
      } catch (e) {
        diag.current.push(`slot: late player failed ${m.id} ${e instanceof Error ? e.message : String(e)}`);
        bad.current.add(m.videoId);
      }
    }
    // Text-Momente haben keinen Player
    if (!m || m.form === 'text' || !slot.player || !slot.ready) {
      // Runde 9: ein Wechsel, der keinen Abspielversuch auslöst, sagt es in der Diag (vorher still)
      if (m && m.form !== 'text' && play) diag.current.push(`go: no play attempt ${m.id} (${!slot.player ? 'slot has no player' : 'slot not ready'})`);
      return;
    }
    // Brief 12: im Datensparmodus oder bei 2g lädt nur der nächste Moment vor. Der übernächste bleibt frei (index -1), der Wisch holt ihn dann als nächsten nach.
    // Runde 19: dasselbe im schwachen Netz (Merker), außer für einen YouTube-Moment auf iOS: sein cue lädt nur Metadaten und muss bereit sein, wenn der Wisch kommt
    // Runde 41: ein HLS-Moment hinter einem YouTube-Nachbarn bleibt im schwachen Netz nicht ausgeschlossen (HLS_BEHIND_YT)
    const rank1Yt = !!queue.current[idxRef.current + 1] && streamKind(queue.current[idxRef.current + 1]!) === 'youtube';
    const weakRank2 = !iosYt(m) && weakNow() && !hlsBehindYt({ weak: true, rank: 2, rank1IsYoutube: rank1Yt, selfIsHls: HLS.has(m.videoId) });
    if (!play && j - idxRef.current >= 2 && (lowNet() || weakRank2)) {
      if (slot.mid !== m.id) diag.current.push(`video: preload ${m.id} deferred (${lowNet() ? 'save data or 2g' : 'weak net'})`);
      slot.index = -1;
      return;
    }
    // Ohne YouTube-API (offline) tut ein YouTube-Moment nichts: merken und überspringen, nie hängen bleiben
    if (ytStub.current && streamKind(m) === 'youtube') {
      bad.current.add(m.videoId);
      if (play) window.setTimeout(() => skipRef.current(), 0);
      return;
    }
    // Runde 15: ein Stream-Moment (TED) ist aktuell, der Nachbar wartet, bis er stabil spielt (neighborTick gibt frei). Ein Nachbar, den neighborTick
    // freigegeben hat (started), und ein schon geladener (mid gleich) gehen durch.
    // Runde 16: dasselbe, wenn ein YouTube-Moment aktuell ist und der Nachbar ein HLS-Stream ist (YouTube-Nachbarn bleiben unverändert).
    // Runde 19: im schwachen Netz warten auch YouTube-Nachbarn eines YouTube-Moments (außer dem iOS-cue, siehe oben), bis der aktive 3 s am Stück spielt
    if (!play && (activeIsStream() || (activeIsYoutube() && (HLS.has(m.videoId) || (weakNow() && !iosYt(m))))) && !(nbr.current.started.has(m.id) && !nbr.current.wait.has(slot))) {
      if (slot.mid !== m.id || !slot.player?.hlsObs?.()?.loaded) {
        parkNeighbor(slot, m);
        return;
      }
    }
    if (play) nbr.current.wait.delete(slot);
    // Kaltstart (Issue 22): der aktuelle YouTube-Moment bekommt die Leitung zuerst, die Vorlade-Player warten bis er spielt
    if (!play && !gateOpen.current) {
      const cm = queue.current[idxRef.current];
      if (cm && cm.form !== 'text' && holdsNeighbor({ yt: streamKind(cm) === 'youtube' }, { yt: streamKind(m) === 'youtube' }, iosYt(m))) {
        gateWait.current.add(slot);
        return;
      }
      gateOpen.current = true;
    }
    // Runde 81: der aktuelle Moment im Video-Reiter wartet auf den ersten Tipp (Tippfläche statt Startversuch). Nachbarn laden wie bisher stumm vor.
    const hold = play && holdForTap(j);
    try {
      // Vorladen ohne Ton, der aktuelle Moment bekommt den gewählten Ton
      if (play) applySound(slot.player);
      else slot.player.mute();
      if (needsLoad(slot, m)) {
        slot.mid = m.id;
        slot.loadStart = m.start;
        slot.st = STATE.UNSTARTED;
        slot.broken = false;
        slot.tries = 0;
        slot.gestureAt = 0;
        slot.gestureLogged = false;
        slot.selfPauses = 0;
        slot.resumeAt = 0;
        window.clearTimeout(slot.resumeTimer);
        slot.resumeTimer = 0;
        clearStartWatch(slot);
        // Brief 12: Datenzähler, Vorlade-Zeitpunkt und Diag-Marken gehören zum Moment
        slot.bytesSeen = 0;
        slot.bytesAt = 0;
        slot.cueAt = play ? 0 : performance.now();
        slot.recoveries = 0;
        slot.recoveredAt = 0;
        slot.preloadLogged = false;
        slot.stillLogged = false;
        resetWarm(slot);
        // Der nächste Moment läuft nach dem Laden stumm warm, der übernächste hält am ersten Bild. Ein aktueller Moment ohne Warmlauf bekommt die Abdeckfläche.
        // iOS (Brief 23): YouTube-Momente laufen nie warm, sie werden nur per cue vorbereitet.
        if (!play && !iosYt(m) && canWarm(roleOf(j, idxRef.current), warmCtxOf(j))) slot.warm = 'running';
        slot.coverMs = play && streamKind(m) === 'youtube' ? coverMs('idle', 0) : 0;
        // Nach dem Neuaufbau der Player (YouTube-API kam zurück) läuft der Moment an derselben Stelle weiter, nicht von vorn
        const at = resume.current?.mid === m.id ? resume.current.pos : undefined;
        if (at !== undefined) resume.current = null;
        slot.pos = at ?? m.start;
        const arg = at === undefined ? load(m) : { ...load(m), startSeconds: resumePos(at, m) };
        if (hold) slot.player.cueVideoById(arg);
        else if (play) slot.player.loadVideoById(arg);
        else if (iosYt(m)) {
          // iOS (Brief 23): nur Metadaten und Vorschaubild, kein stummer Start. Der Start kommt im Wisch-Handler (playInGesture).
          slot.player.cueVideoById(arg);
          diag.current.push(`yt: warm cue slot${slots.current.indexOf(slot)} ${m.id}`);
        }
        // YouTube lädt bei cue nur das Vorschaubild. Darum stumm laden, der Player hält beim ersten Bild an (siehe onState).
        else if (!HLS.has(m.videoId)) slot.player.loadVideoById(arg);
        else slot.player.cueVideoById(arg);
      } else if (hold) {
        // Runde 81: schon geladen, aber der Start wartet auf den Tipp: kein Startbefehl
      } else if (play) {
        // Wisch während des Warmlaufs: der Moment lief schon stumm weiter und beginnt wieder am Anfang des Ausschnitts
        if (slot.warm === 'running') slot.player.seekTo?.(m.start, true);
        // iOS (Brief 23): im Wisch-Handler schon gestartet, kein zweiter Startbefehl, auch wenn PLAYING noch aussteht (er trüge keine Geste und wäre nur
        // Rauschen in der Diag). Kommt der Start nicht an, greift soundGuard nach 1,5 s wie bisher.
        if (!(slot.gestureAt && performance.now() - slot.gestureAt < GESTURE_MS)) slot.player.playVideo();
      } else slot.player.pauseVideo();
      if (hold) {
        waitTapMid.current = m.id;
        showTapMoment(m.id, `video: waiting for tap ${m.id} (no activation)`);
      }
      if (play && !hold) slot.visited = true;
    } catch (e) {
      // Ein einzelner Moment ließ sich nicht laden: merken und zum nächsten, nie die Fehlerseite
      diag.current.push(`assign ${m.id} failed ${e instanceof Error ? e.message : String(e)}`);
      bad.current.add(m.videoId);
      if (play) window.setTimeout(() => skipRef.current(), 0);
    }
  }, []);

  const log = (m: Moment, patch: { ended?: boolean; feedback?: Feedback; read?: true }) => {
    // Runde 89: Dauer sofort messen, nicht erst im verzögert laufenden Updater. goTo setzt since direkt nach dem Aufruf zurück, verlassene Momente standen sonst mit 0 s im Protokoll.
    const watched = Math.round((Date.now() - since.current) / 1000);
    update((s) => {
      const entries = [...s.momentLog];
      // Tag frisch von der Uhr: ohne neues Rendern über Mitternacht bekäme der Eintrag sonst den Vortag und wäre sofort Kandidat
      const day = dayKey(clockNow());
      const i = entries.findIndex((e) => e.id === m.id && e.day === day);
      if (i >= 0) entries[i] = { ...entries[i], ...patch, watched: Math.max(entries[i].watched, watched) };
      else entries.push({ id: m.id, day, ended: false, watched, ...patch });
      return { ...s, momentLog: entries.slice(-LOG_MAX) };
    });
  };

  const markSeen = (m: Moment | undefined, via = 'poll') => {
    if (!m) return;
    // Gespielt: der Zähler der Wegwischer ohne Wiedergabe ist weg (Brief 24)
    update((s0) => {
      // Gesperrt und gesehen schließen sich aus (Issue 57): ein im selben Zug gesperrter Moment bleibt ungesehen
      if (!canMarkSeen(s0, m.id, clockNow().getTime())) {
        diag.current.push(`seen: ${m.id} refused (blocked)`);
        return s0;
      }
      if (!s0.momentSeen[m.id]) diag.current.push(`seen: ${m.id} via ${via}`);
      const s = clearSwipe(s0, m.id);
      return s.momentSeen[m.id] ? { ...s, momentDay: today } : bumpCell({ ...s, momentDay: today, momentSeen: { ...s.momentSeen, [m.id]: Date.now() }, dayCount: countSeen(s.dayCount, today) }, today, hourKey(clockNow()), m, 'seen');
    });
  };

  /** Runde 100: Sitzungs-Sperre nach einem Ladefehler. Ist das Netz nur überstimmt, bleibt sie einmal aus und die Netz-Nachprüfung läuft. */
  const blockAfterLoadError = (m: Moment, why: string) => {
    recheckNet(why);
    if (spareBlock(`moment ${m.videoId}`)) diag.current.push(`net: not blocking ${m.id} (${why})`);
    else bad.current.add(m.videoId);
  };

  const markSeenRef = useRef(markSeen);
  markSeenRef.current = markSeen;
  /** Ein Moment, der nie gespielt hat (Hänge-Überwachung, Netzfehler, Autoplay verweigert), bleibt ungesehen (Entscheidung 45). Eine Zeile je Moment. */
  const noteUnplayed = (m: Moment, counts = true) => {
    if (played.current.enough(m.id) || stateRef.current.momentSeen[m.id] || unplayedNoted.current.has(m.id)) return;
    unplayedNoted.current.add(m.id);
    diag.current.push(`skipped (not seen) ${m.id}`);
    // Brief 24: nur ein Wegwischen durch den Nutzer zählt, kein Moment, den die App selbst übersprungen hat (Hänge-Überwachung, Fehler, Sitzungs-Sperre)
    if (!counts || bad.current.has(m.videoId)) return;
    const nowMs = clockNow().getTime();
    // Issue 57: nie spielbereit gewesen (kein erstes Bild, nie PLAYING): das Wegwischen zählt nicht
    const ready = played.current.ready(m.id);
    if (!ready) {
      diag.current.push(`skip: ${m.id} not counted (never ready)`);
      return;
    }
    const r = swipeIfReady(stateRef.current, m.id, nowMs, ready);
    if (r.blocked) diag.current.push(`skip: ${m.id} blocked ${SWIPE_BLOCK_DAYS} d (${r.n} skips)`);
    update((s) => swipeIfReady(s, m.id, nowMs, ready).state);
  };

  // Erkennt, ob der Browser die Wiedergabe mit Ton verweigert hat. Puffern (langsames Netz, Podcast-Stream) ist keine
  // Verweigerung, sonst stand "Tap for sound" bei laufendem Ton (28.10.). Dann später noch einmal prüfen.
  // Nach dem ersten Tipp bleibt der Ton an. Startet ein Moment nicht von selbst, wird noch einmal angestoßen und
  // der Zustand protokolliert. Nie mehr stummschalten, nie mehr "Tap for sound" zurückholen (Max, 28. und 29.10.).
  // Runde 114: since = erstes Setzen (bleibt beim Neuansetzen), defers = Neuansätze wegen laufender Bewegung
  const soundGuard = (j: number, attempt = 0, since = performance.now(), defers = 0) => {
    window.setTimeout(() => {
      const sl = slotFor(j);
      const g = lastGesture.current;
      const call = soundGuardCall({ active: idxRef.current === j, moving: moving(), otherGesture: g.at > since && g.mid !== sl.mid, defers });
      if (call === 'drop') return;
      if (call === 'defer') {
        soundGuard(j, attempt, since, defers + 1);
        return;
      }
      if (userPaused.current || !sl.player || forYouRef.current || recallRef.current) return;
      if (sl.st === STATE.PLAYING || !soundOn.current) return;
      // Brief 23 (iOS, Variante c): nach einer Selbstpause des Players kein Nachstoßen mehr, es gibt einen Weiterstart und dann die Tippfläche
      if (IOS && sl.selfPauses > 0) return;
      // Issue 54 (iOS): ein Start in der Geste hat seine eigene Überwachung (ein Wiederholungsstart, dann die Tippfläche), soundGuard stößt nicht dazwischen
      if (IOS && sl.startTimer) return;
      // Runde 7: steht die Tippfläche (YouTube oder Audio), startet nur der Tipp, nie ein Anstoß ohne Geste
      if (tapRef.current === sl.mid) return;
      // Runde 17: ein YouTube-Player im Zustand 3 puffert schon auf Spielen. Ein weiteres playVideo() stört den Puffer (Diag 16.11.: drei Anstöße in 5 s bei Stockung),
      // darum nur lesen und später erneut prüfen. Bleibt er nicht im Puffern, greift der Anstoß wie bisher.
      if (sl.st === STATE.BUFFERING && sl.index === idxRef.current && activeIsYoutube()) {
        soundGuard(j, attempt, since);
        return;
      }
      diag.current.push(`soundGuard slot${sl.index} st=${sl.st} attempt=${attempt}`);
      try { sl.player.playVideo(); } catch { /* Player noch nicht bereit */ }
      if (attempt < 3) soundGuard(j, attempt + 1, since);
    }, attempt === 0 ? 1500 : 2500);
  };

  const [recall, setRecall] = useState<{ m: Moment; review: boolean; read: string | null } | null>(null);
  // Abrufkarten nehmen nur Momente aus dem Fokus (Entscheidung 39)
  const poolById = useMemo(() => new Map(pool.map((x) => [x.id, x])), [pool]);
  const findMoment = (id: string): Moment | undefined => {
    const m = resolveSaved(stateRef.current.savedMoments[id], id, poolById) ?? undefined;
    const f = focusRef.current;
    return m && focusActive(f, clockNow().getTime()) && !inFocus(m, f) ? undefined : m;
  };
  const rng = useRef<() => number>();
  rng.current ??= makeRng();
  const answerRecall = (got: boolean) => {
    const r = recall;
    recallAnswered.current = true;
    if (r) diag.current.push(`recall: answered ${r.m.id} ok=${got}`);
    // Richtig beantwortet ist ein starkes Plus für Kanal und Thema (Issue 24). Falsch ändert die Gewichte nicht.
    if (r) {
      const at = clockNow().getTime();
      const q = r.m.recall;
      update((s) => {
        const next: AppState = { ...s, recall: answer(s.recall ?? {}, r.m.id, got, at, !!r.m.recallBoost), dayCount: got ? countGotIt(s.dayCount, today) : s.dayCount, momentWeights: got ? signal(s.momentWeights, r.m, SIGNAL.recall, at) : s.momentWeights };
        // Falsch beantwortet: für die Leseliste "Missed" im Sonntags-Digest vormerken (Entscheidung 35, höchstens 20)
        return !got && q ? addMissed(next, { id: r.m.id, question: q.question, correct: q.options[q.correct], why: q.why, ...(fullVideoUrl(r.m) ? { source: fullVideoUrl(r.m) } : {}), ...(r.m.videoTitle ? { videoTitle: r.m.videoTitle } : {}), at }) : next;
      });
    }
  };
  /** Karte ohne Antwort beendet (Wegwischen, Esc, Hintergrund): keine Wertung, frühestens morgen wieder (Runde 34) */
  const postponeOpen = () => {
    const e = recallEntry.current;
    if (!e || recallAnswered.current) return;
    const at = clockNow().getTime();
    const next = skipCard(stateRef.current.recall ?? {}, e.id, at);
    stateRef.current = { ...stateRef.current, recall: next };
    update((s) => ({ ...s, recall: skipCard(s.recall ?? {}, e.id, at) }));
    diag.current.push(`recall: skipped ${e.id}, back ${dayKey(new Date(next[e.id].due ?? at))}`);
  };
  const closeRecall = () => {
    postponeOpen();
    recallRef.current = false;
    readTick();
    recallAnswered.current = false;
    recallEntry.current = null;
    setRecall(null);
    // Runde 40: nach dem Schließen der Karte protokollieren, ob eine Vollbild-Ebene stehen bleibt
    window.setTimeout(() => auditCovers(`${formRef.current}/recall-closed`), 450);
    since.current = Date.now();
    waitRef.current = restartWait(waitRef.current, performance.now());
    if (!textRef.current && active && !userPaused.current) current().player?.playVideo();
    // Tempo nach der Karte erneut setzen, YouTube fällt nach Pause auf 1x zurück (Max 31.10.)
    applyRate();
  };

  /** "Skip" auf der unbeantworteten Karte: keine Wertung, Lernstufe bleibt, die Karte kommt frühestens morgen wieder (Runde 34) */
  const skipRecallCard = () => {
    if (recallAnswered.current) return;
    closeRecall();
  };

  const closeForYou = () => {
    window.clearTimeout(forYouTimer.current);
    forYouRef.current = false;
    setForYou(null);
  };

  /**
   * Audio-Reiter, Entscheidung 45: Ein Moment, der erreichbar ist und die Bedingung erfüllt, rückt an die Stelle idx+1. Sichtbar innerhalb der nächsten drei,
   * verdeckt aus dem ganzen Rest. Gibt den Ausgang zurück (held, pulled, net, none) und setzt bei pulled die Warteschlange um.
   */
  const pullBy = (held: (m: Moment) => boolean, hidden: boolean) => {
    if (form !== 'audio' || !pre) return { how: 'none' as const };
    const r = lockNextPlan(queue.current, idxRef.current, held, hidden);
    if (r.how === 'pulled') applyQueue(r.queue);
    return r;
  };
  /** Neue Reihenfolge ab idx+1 übernehmen: Slots hinter dem laufenden Moment neu belegen, Vorrat und Blob-URLs auf das neue Fenster */
  const applyQueue = (q: Moment[]) => {
    queue.current = q;
    for (const sl of slots.current) if (sl.index >= idxRef.current + 1) sl.index = -1;
    if (!single) for (const k of [idxRef.current + 1, idxRef.current + 2]) if (k < queue.current.length && slotFor(k).index !== k) assign(slotFor(k), k, false);
    syncPre(idxRef.current);
  };
  /** Nachfolger aus dem Vorrat (Blob oder Cache), nie vom Netz, solange einer erreichbar ist (Entscheidung 45) */
  const pullStock = (hidden: boolean) => (pre ? pullBy((m) => LOCAL.has(keyOf(m)) || pre.held(m.id), hidden) : { how: 'none' as const });

  /**
   * Element-Vorrat füllen (Entscheidung 52, Brief 14; Entscheidung 57, Brief 22): solange die App sichtbar ist, halten fünf Audio-Elemente die nächsten
   * fünf Momente fertig geladen, aus dem Netz. Der Pool ist der Vorrat: der Platten-Vorrat lädt für Audio nichts mehr (fremde Podcast-Hosts erlauben kein
   * fetch), darum gibt es keine Vorrats-Tiefe, kein "stock: low" und keine Wartezeit auf den Vorrat mehr. Aufruf beim Start (vor dem ersten play), nach jedem
   * Wisch, nach jedem "deck play ok", beim Wechsel in den Audio-Reiter und bei der Rückkehr in die App. Verdeckt tut er nichts (iOS lädt dann nichts nach).
   */
  const fillPool = () => {
    if (form !== 'audio' || !pre || !activeRef.current) return;
    if (isBackground(document.visibilityState)) return;
    pruneBad();
    ensureQueue(idxRef.current + 1 + POOL_AHEAD + 3);
    // Kandidaten für den Element-Vorrat: die nächsten 6, das Deck nimmt die ersten fünf in Reihenfolge der Warteschlange
    const clips: DeckClip[] = [];
    for (let j = idxRef.current + 1; j < queue.current.length && clips.length < POOL_WINDOW; j++) {
      const m = queue.current[j];
      if (bad.current.has(m.videoId) || formOf(m) !== 'audio') continue;
      const c = deckClipOf(m);
      if (c) clips.push(c);
    }
    // Runde 12: der aktuelle Audio-Moment ist noch nicht im Deck (Kaltstart, fill kommt vor dem ersten play): der Vorrat startet dann höchstens einen Netz-Abruf
    const curM = queue.current[idxRef.current];
    const activePending = !!curM && formOf(curM) === 'audio' && !audioDeck.holds(keyOf(curM));
    audioDeck.fill(clips, undefined, activePending);
  };
  const fillPoolRef = useRef(fillPool);
  fillPoolRef.current = fillPool;

  /** Runde 8: Momente, von denen die App schon einmal von selbst auf einen bereiten gewechselt ist (je Moment höchstens ein Wechsel, nichts pendelt) */
  const rescued = useRef(new Set<string>());
  /** Runde 43: Momente, für die "stall ... no ready element, waiting" schon im Protokoll steht (eine Zeile je Moment) */
  const stallWaitNoted = useRef(new Set<string>());
  /** Runde 39 (RESCUE_RETRY): wie oft ein Moment als aktueller ersetzt wurde. Mit dem Schalter darf er bis RESCUE_RETRY_MAX mal wieder ersetzt werden (Zurückwischen auf einen toten Moment). */
  const rescueN = useRef(new Map<string, number>());
  /**
   * Runde 8, fertig zuerst (Audio-Reiter): der Moment an der Stelle `at` soll jetzt spielen. Ist er nicht im Vorrat bereit, ein späterer aber schon, rückt der bereite
   * an die Stelle `at`, der übergangene steht direkt dahinter und lädt im Vorrat weiter (sein Eintrag bleibt, nichts wird gezählt, gesehen oder gesperrt).
   * go: Wechsel auf idx+1 (vor goTo). start: Tipp auf "Tap to play", der Kopf ist noch nicht da (at = idx, im Tipp-Handler, also in der Geste).
   * rescue: der aktuelle Moment spielt nach RESCUE_MS nicht (at = idx), auf iOS nur mit einem Element, das schon freigeschaltet ist, höchstens einmal je Moment.
   * Gibt true zurück, wenn die Warteschlange umgestellt wurde. Verdeckt tut das nichts (dort tauscht das Deck selbst das erste bereite Element).
   */
  const readyFirst = (at: number, why: 'go' | 'start' | 'rescue' | 'stall' | 'race'): boolean => {
    if (form !== 'audio' || !pre || textRef.current || forYouRef.current || recallRef.current || isBackground(document.visibilityState)) return false;
    const cur = queue.current[idxRef.current];
    const m = queue.current[at];
    if (!m || formOf(m) !== 'audio') return false;
    // Ein Moment, den das Deck schon spielt (verdeckter Tausch, lockNext), ist gesetzt
    if (why === 'go' && audioDeck.holds(keyOf(m))) return false;
    // Runde 46: race (Wettlauf beim Start) geht den Weg der Rettung (ein Wechsel je Moment, mit RESCUE_RETRY bis RESCUE_RETRY_MAX), nur ohne die Wartezeit von RESCUE_MS
    const replaces = why === 'rescue' || why === 'stall' || why === 'race';
    if (replaces && (!cur || (rescued.current.has(cur.id) && !(audioDeck.rescueRetry && (rescueN.current.get(cur.id) ?? 0) < RESCUE_RETRY_MAX)))) return false;
    // start und rescue: der Kopf hat in seinem Element schon Daten (abgelehnter Start, nur der Tipp fehlt), dann startet er selbst
    // (stall: das Element meldet readyState 4, steht aber, das ist der Anlass)
    if (why !== 'go' && why !== 'stall' && audioDeck.holds(keyOf(m)) && audioDeck.readyState() >= 3) return false;
    const unlockedOnly = replaces && IOS;
    // race: nur Einträge des Vorrats zählen (ein lokaler Moment, der nie geladen wurde, ist kein Ergebnis des Wettlaufs)
    const ready = (x: Moment) => formOf(x) === 'audio' && ((why !== 'race' && LOCAL.has(keyOf(x))) || audioDeck.poolReady(keyOf(x), unlockedOnly));
    const eligible = (x: Moment) => !bad.current.has(x.videoId) && !(replaces && rescued.current.has(x.id));
    const r = readyFirstPlan(queue.current, at, ready, eligible);
    if (r.how !== 'pulled') return false;
    diag.current.push(`deck: ready first ${r.id} over ${r.over} (${why})`);
    applyQueue(r.queue);
    if (why === 'go') return true;
    // start und rescue: der aktuelle Moment wird ersetzt. Der Kopf ist nie weggewischt worden, er zählt weder als gesehen noch als übersprungen.
    if (replaces && cur) {
      rescued.current.add(cur.id);
      rescueN.current.set(cur.id, (rescueN.current.get(cur.id) ?? 0) + 1);
    }
    const nm = queue.current[at];
    const sl = current();
    clearTapPlay();
    sl.mid = '';
    since.current = Date.now();
    waitSince.current = 0;
    swipe.current = { j: at, t0: performance.now(), buffered: true };
    startWait(nm);
    setCaption('');
    shownCue.current = startCue(nm);
    clock.current.reset();
    setProgress(0);
    assign(sl, at, !textRef.current);
    if (msOnRef.current) setMeta(nm);
    update((s) => setTabCursor(s, form, nm.id, today));
    fillPoolRef.current();
    rerender();
    return true;
  };

  /** Der Moment, auf den das Deck getauscht hat (Schlüssel), rückt an idx+1, falls er dort noch nicht steht: danach liest goTo dieselbe Stelle */
  const placeNext = (key: string) => {
    const at = idxRef.current + 1;
    const j = queue.current.findIndex((x, i) => i >= at && keyOf(x) === key);
    if (j === at) return;
    const q = [...queue.current];
    const m = j >= 0 ? q.splice(j, 1)[0] : pool.find((x) => keyOf(x) === key);
    if (!m) {
      diag.current.push(`bg: swap target not in queue ${key}`);
      return;
    }
    q.splice(at, 0, m);
    applyQueue(q);
  };

  const placeNextRef = useRef(placeNext);
  placeNextRef.current = placeNext;

  /** Das Deck hat im Hintergrund selbst getauscht (Ende eines Moments): der Schlüssel des Moments, der jetzt spielt. Fehlt er, stand kein Element bereit. */
  const advancedTo = useRef<string | null>(null);
  /** Der Moment endete verdeckt ohne bereites Element: bei der Rückkehr geht es mit dem nächsten weiter */
  const resumeNext = useRef(false);

  /**
   * Weiter vom Sperrbildschirm oder der Medientaste (Brief 14, Entscheidung 52): das Deck tauscht auf das erste bereite Element des Vorrats, es wird nichts geladen
   * und keine Quelle gewechselt. Ist keins bereit, wird verdeckt nichts geladen und nichts gezählt, nie ein Netzstart verdeckt. Brief 22: das Weiter wird dann
   * vorgemerkt ("lock next: queued, pool empty") und eingelöst, sobald sichtbar das erste Pool-Element bereit ist (onReady unten). Sichtbar ohne bereites
   * Element gilt der normale Weg (Vorrat zuerst, sonst Netz mit der Laden-Pille).
   */
  const lockNext = (queued = false) => {
    const hidden = isBackground(document.visibilityState);
    queuedNext.current = false;
    if (form !== 'audio' || !pre) {
      goTo(idxRef.current + 1);
      return;
    }
    pruneBad();
    const c = audioDeck.swapNext();
    if (c) {
      if (queued) diag.current.push(`lock next: queued swap ${c.id}`);
      placeNext(c.key);
      goTo(idxRef.current + 1);
      return;
    }
    if (hidden) {
      queuedNext.current = true;
      diag.current.push('lock next: queued, pool empty');
      return;
    }
    ensureQueue(idxRef.current + 1 + queueAhead(rateRef.current));
    const s = pullStock(false);
    if (s.how === 'pulled') diag.current.push(`lock next: pulled ${s.id}`);
    else if (s.how === 'net') diag.current.push(`lock next: net ${s.id}`);
    else if (s.how === 'held') diag.current.push(`lock next: held ${s.id}`);
    goTo(idxRef.current + 1);
  };
  const lockNextRef = useRef(lockNext);
  lockNextRef.current = lockNext;

  /**
   * Hänge-Überwachung verdeckt (Brief 14b, Issue 40, Entscheidung 45): ein Moment, der nach 12 s nicht anspielt, wird verdeckt nie übersprungen. Ist ein anderes
   * Element des Vorrats bereit, tauscht das Deck darauf (wie Weiter am Sperrbildschirm, lokale zuerst). Sonst bleibt alles stehen, nichts wird geladen, nichts gezählt.
   * Der hängende Moment bleibt ungesehen: er bekommt nur die Sitzungs-Sperre und eine eigene Zeile statt "skipped (not seen)".
   * Zurück zum vorigen Element gibt es nicht: der Tausch hat es angehalten, und ein Schritt zurück verschöbe Warteschlange, Zähler und Signale.
   */
  const hungHidden = (m: Moment) => {
    if (form === 'audio' && audioDeck.hungAction() === 'swap') {
      const c = audioDeck.swapNext();
      if (c) {
        blockAfterLoadError(m, 'hidden watchdog');
        unplayedNoted.current.add(m.id);
        placeNext(c.key);
        autoMove.current = true;
        goTo(idxRef.current + 1);
        diag.current.push(`lock: stuck ${m.id}, not seen, swapped to ${queue.current[idxRef.current]?.id ?? c.id}`);
        return;
      }
    }
    if (!stuckNoted.current.has(m.id)) {
      stuckNoted.current.add(m.id);
      diag.current.push('lock: stuck, stay');
    }
  };
  const hungHiddenRef = useRef(hungHidden);
  hungHiddenRef.current = hungHidden;

  /**
   * Gescheiterte Momente aus dem Rest der Warteschlange nehmen (Wisch und Auto-Weiter lesen danach dieselbe Stelle). Verdeckt im Audio-Reiter nur entfernen, nie
   * umstellen: die nächsten fünf Momente stecken schon in Elementen des Vorrats (Brief 14, Schritt 3).
   */
  const pruneBad = () => {
    const from = idxRef.current + 1;
    // Entscheidung 45: fehlt ein Nachbar an idx+1 oder idx+2, füllt der nächste Moment mit anderem Bereich die Lücke (pruneAndHeal)
    const prune = form === 'audio' && isBackground(document.visibilityState) ? pruneOnly : pruneAndHeal;
    const nowMs = clockNow().getTime();
    const sw = stateRef.current.momentSwipes;
    // Gesperrte Momente (Brief 24) verlassen den Rest der Warteschlange wie gescheiterte
    const next = prune(queue.current, idxRef.current, (x) => bad.current.has(x.videoId) || swipeBlocked(sw?.[x.id], nowMs));
    if (next.length !== queue.current.length) {
      queue.current = next;
      for (const sl of slots.current) if (sl.index >= from) sl.index = -1;
    }
  };

  /** Media Session: Zustand setzen und jeden Wechsel mit Grund ins Protokoll (Issue 13: pausiert die App die Session im Hintergrund?) */
  const setPlaybackState = (s: 'playing' | 'paused', why: string) => {
    const ms = navigator.mediaSession;
    // Runde 39 (MS_FOLLOW): im Audio-Reiter entscheidet der Zustand des aktiven Elements, nicht die Absicht (userPaused, Zustandsmeldung)
    if (form === 'audio' && audioDeck.exists) s = audioDeck.msTruth(s);
    if (ms.playbackState !== s) diag.current.push(`bg: mediasession ${ms.playbackState} to ${s} (${why}) hidden=${isBackground(document.visibilityState)}`);
    ms.playbackState = s;
  };

  /** Anzeige des Betriebssystems (Sperrbildschirm) sofort setzen, nicht erst nach dem nächsten Rendern, das im Hintergrund gedrosselt wird */
  const setMeta = (cur: Moment | undefined) => {
    if (!cur || !('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
    // Audio-Reiter: Hook, Kanal, Folge und das Bild des Reiters (Entscheidung 24). Sonst wie bisher.
    navigator.mediaSession.metadata = new MediaMetadata(
      form === 'audio' ? lockMeta(cur, import.meta.env.BASE_URL, location.origin) : { title: cur.hook, artist: speakerLine(cur.channel), album: AREA_LABEL[cur.area], artwork: [{ src: thumbOf(cur) }] },
    );
  };

  /** Darf jetzt eine Abrufkarte erscheinen? Feed-Reiter offen, Seite sichtbar, kein Blatt, keine Übersicht (Pfeiler 19) */
  const recallCtx = () => ({ active: activeRef.current, visible: !isBackground(document.visibilityState), note: !!noteRef.current, sheet: !!(deskRef.current?.help || deskRef.current?.sheet) });
  /** Jüngster Lesetag vor heute (A4, Runde 67), nie heute. null: kein Datum auf der Karte. */
  const readDayOf = (id: string) => lastReadDay(stateRef.current.momentLog, id, dayKey(clockNow()));
  /** Kann der aktuelle Text jetzt gelesen werden: Text-Reiter, Feed offen, Seite sichtbar, keine Karte, kein Blatt */
  const readRunning = () => textRef.current && activeRef.current && !isBackground(document.visibilityState) && !recallRef.current && !forYouRef.current && !noteRef.current && !deskRef.current?.help && !deskRef.current?.sheet;
  const readTick = () => readClk.current.set(textRef.current ? queue.current[idxRef.current]?.id ?? null : null, readRunning(), Date.now());
  useEffect(() => {
    // Runde 89: derselbe Takt bucht einen Text, sobald Ende sichtbar und 4 s Vordergrundzeit erreicht sind. Verdeckt, Blatt, Wechsel und Unmount stoppen die Uhr oder den Takt.
    const t = window.setInterval(() => {
      readTick();
      bookTextRef.current();
    }, 250);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const openRecall = (e: QueueEntry) => {
    const rm = findMoment(e.id);
    if (!rm) return false;
    recallRef.current = true;
    readTick();
    recallAnswered.current = false;
    recallEntry.current = e;
    current().player?.pauseVideo();
    setRecall({ m: rm, review: e.review, read: readDayOf(rm.id) });
    return true;
  };
  /**
   * Eine Karte an dieser Stelle zeigen (Runde 34): nur im Vordergrund. Geht es gerade nicht (Hintergrund, Einstellungen, Blatt), wird nichts
   * vorgemerkt: der Zähler bleibt, die nächste Gelegenheit nach einem weiteren Wisch zeigt sie.
   */
  const stepRecall = (pick: { id: string; review: boolean } | null) => {
    if (!pick || !canShowRecall(recallCtx()) || !findMoment(pick.id)) return;
    diag.current.push(`recall: shown ${pick.id} after ${gate.current.played} played (${pick.review ? 'review' : 'first'}, read ${readDayOf(pick.id) ?? 'none'})`);
    gate.current = gateShown(gate.current);
    openRecall({ id: pick.id, review: pick.review, dueAt: clockNow().getTime() });
  };

  const goToRun = useCallback(
    // fromEnd (Runde 47): die Warteschlange wurde hinter der Endseite neu aufgebaut, der Moment an idx ist neu. Es gibt keinen verlassenen Moment, nichts wird gewertet.
    (next: number, fromEnd = false) => {
      // Runde 84: Herkunft des Wechsels zuerst lesen und löschen, auch wenn goTo gleich zurückkehrt (sonst gälte sie für den nächsten Wechsel)
      const appMove = autoMove.current;
      const viaTap = tapMove.current;
      autoMove.current = false;
      tapMove.current = false;
      if (next < 0 || (next === idxRef.current && !fromEnd)) return;
      // Runde 72: kam der Wechsel vom automatischen Weiterschalten am Clip-Ende (keine Geste)?
      const autoAdvance = autoNext.current === next;
      autoNext.current = -1;
      // Ein abgelaufener Fokus endet bei jedem Wechsel (Entscheidung 39)
      if (focusRef.current && !focusActive(focusRef.current, clockNow().getTime())) clearFocus();
      closeForYou();
      pruneBad();
      ensureQueue(next + queueAhead(rateRef.current), next);
      // Genau hinter dem letzten Moment liegt die Endseite (idx = Länge). Weiter geht es nicht.
      if (next > queue.current.length) return;
      // Runde 8: fertig zuerst. Ist der geplante Nachfolger nicht im Vorrat bereit, ein späterer aber schon, spielt der bereite.
      if (next === idxRef.current + 1) readyFirst(next, 'go');
      syncPre(next);
      const prev = fromEnd ? -1 : idxRef.current;
      diag.current.push(fromEnd ? `go end->${next}` : `go ${prev}->${next}`);
      // Jeder Wechsel löst ein vorgemerktes Weiter vom Sperrbildschirm ein oder macht es gegenstandslos (Brief 22)
      queuedNext.current = false;
      const prevM = queue.current[prev];
      // Entscheidung 45: der verlassene Moment ist gesehen, wenn er mindestens eine Sekunde gespielt hat, sonst bleibt er ungesehen im Pool
      if (prevM && !textRef.current) {
        played.current.set(prevM.id, false);
        if (played.current.enough(prevM.id)) markSeen(prevM, 'goTo');
        else noteUnplayed(prevM);
      }
      // Weitergewischt: Wertung nach geschautem Anteil (learn.ts). Unter 3 s ist ein Skip (Kanal und Thema mal 0,97), zwei Skips derselben
      // Folge in 7 Tagen setzen die Folge 7 Tage auf 0,5 (Entscheidung 38). Im Textmodus gibt es keine Wiedergabezeit,
      // darum keine Zeitwertung. Nach einem Chip ersetzt dessen Wirkung die Wertung (silentLeave).
      const nowMs = clockNow().getTime();
      let dampened = false;
      let attentionStarted = false;
      const silent = silentLeave.current; // gilt für genau diesen Wechsel (er kommt mit der Feder erst am Ende der Animation)
      silentLeave.current = false;
      if (next > prev && prevM) {
        const timed = leaveTimed({ endedHere: endedAt.current === prev, text: textRef.current, silent, playedMs: played.current.ms(prevM.id), waitedForLoad: waitSince.current > 0 && Date.now() - waitSince.current > 400 });
        const watchedSec = (Date.now() - since.current) / 1000;
        const lv = timed ? leaveOf(watchedSec, prevM.end - prevM.start) : null;
        // Zweimal vor 5 s weggewischt: abgelehnt, gilt als gesehen, kommt nie wieder (Entscheidung 36)
        if (timed && isQuickSkip(watchedSec) && played.current.any(prevM.id)) update((s) => quickSkip(s, prevM, nowMs).state);
        // Drei Skips unter 3 s in Folge: die nächsten 10 Momente ohne lange Momente und ohne Brain-Text (Issue 26), Rest der Schlange neu gewählt
        if (timed) {
          const st = attentionStep(attention.current, lv?.kind === 'skip', prev);
          attention.current = st.att;
          if (st.started) attentionStarted = true;
        }
        if (lv?.kind === 'skip') {
          // Zwei Skips beim selben Kanal oder Thema dämpfen beide für den Rest der Sitzung (Issue 24), siehe Ende dieser Funktion
          dampened = !!cursor.current && sessionSkip(cursor.current, prevM);
          update((s) => {
            const r = skipRule({ weights: s.momentWeights, taps: s.tapLog ?? {} }, prevM, nowMs);
            return bumpCell({ ...s, momentWeights: r.weights, tapLog: r.taps }, today, hourKey(clockNow()), prevM, 'skips');
          });
        }
        else if (lv) update((s) => ({ ...s, momentWeights: signal(s.momentWeights, prevM, lv.f, nowMs) }));
      }
      // Gezeigtes Paar zählen (Digest mixClump), jedes Paar der Sitzung einmal
      const shownNext = queue.current[next];
      if (next === prev + 1 && prevM && shownNext) {
        const pk = `${prevM.id}>${shownNext.id}`;
        if (!pairsSeen.current.has(pk)) {
          pairsSeen.current.add(pk);
          update((s) => bumpPair(s, today, prevM, shownNext));
        }
      }
      // Position des Reiters merken (Entscheidung 36)
      if (shownNext) update((s) => setTabCursor(s, form, shownNext.id, today));
      // Zurückgewischt, um etwas nochmal zu sehen: Plus für den Zielmoment
      const backM = queue.current[next];
      if (next < prev && backM) update((s) => ({ ...s, momentWeights: signal(s.momentWeights, backM, SIGNAL.back, nowMs) }));
      setCaption('');
      shownCue.current = startCue(queue.current[next]);
      clock.current.reset();
      waitSince.current = 0;
      setLoading(false);
      // Für die Abrufkarte: geschauter Anteil des verlassenen Moments (Video: Position, Text: Ende erreicht)
      let recallNow: { id: string; review: boolean } | null = null;
      // Text im Vordergrund lange genug offen (A2): Wortzahl des angezeigten Textes mal 125 ms, 4 bis 20 s
      let readOk = false;
      if (prevM && textRef.current) {
        const t0 = Date.now();
        readClk.current.set(prevM.id, readRunning(), t0);
        const full = cleanText(momentText(prevM));
        const shown = phoneRef.current && !deskRef.current && isTakeaway(prevM) ? cleanText(takeawayParts(prevM, full).body) : full;
        readOk = readClk.current.ms(prevM.id, t0) >= readMinMs(wordCount(shown));
      }
      if (next > prev && isBackground(document.visibilityState) && queue.current[next]) bgTouched.current.add(queue.current[next].id);
      if (next > prev && prevM) {
        // Zählt nur ein Moment, der im Vordergrund gehört wurde (Seite nie verdeckt): Video und Audio mit mindestens PLAYED_MIN_MS Spielzeit,
        // Text nur, wenn er gelesen wurde (readOk: im Vordergrund mindestens readMinMs offen, Runde 67). Überflogene Texte zählen nicht.
        const heard = !counted.current.has(prevM.id) && !bgTouched.current.has(prevM.id) && (textRef.current ? readOk : played.current.enough(prevM.id));
        if (heard) counted.current.add(prevM.id);
        const g = gateLeave(gate.current, heard);
        gate.current = g.gate;
        if (g.held && !recallQuiet(rateRef.current, Date.now() - sessionT0.current)) {
          if (!heldLogged.current) diag.current.push('recall: held (just back from bg)');
          heldLogged.current = true;
        }
        if (g.due && !recallQuiet(rateRef.current, Date.now() - sessionT0.current)) {
          const s0 = stateRef.current;
          // Erste Karten nur zu Momenten vom Vortag oder früher (A1, Runde 67), nie von eben
          recallNow = pickRecall(s0.recall ?? {}, s0.momentLog, clockNow().getTime(), dayKey(clockNow()), (id) => {
            const fm = s0.momentRejected?.[id] ? undefined : findMoment(id);
            return fm?.recall ? { text: formOf(fm) === 'text', len: fm.end - fm.start } : null;
          });
        }
      }
      // Runde 89: Text, der vor 4 s Vordergrundzeit verlassen wird, ist nicht gesehen. Er verhält sich wie ein weggewischter, nicht gespielter Audio- oder Video-Moment (noteUnplayed): Zähler, beim zweiten Mal 30 Tage gesperrt.
      if (prevM && textRef.current) {
        bookText(prevM, prev);
        // Auflage des Prüfers: überflogen heißt unter 4 s offen. Ein lange offener Text, dessen Ende nicht registriert wurde, bleibt ungesehen, bekommt aber keinen Wegwischer.
        const openMs = readClk.current.ms(prevM.id, Date.now());
        if (textSeen.current !== prev && openMs < TEXT_SEEN_MS && !stateRef.current.momentSeen[prevM.id] && !unplayedNoted.current.has(prevM.id)) {
          unplayedNoted.current.add(prevM.id);
          diag.current.push(`text: skimmed ${prevM.id} after ${(openMs / 1000).toFixed(1)}s`);
          if (!bad.current.has(prevM.videoId)) {
            const nowSw = clockNow().getTime();
            const r = swipeIfReady(stateRef.current, prevM.id, nowSw, true);
            if (r.blocked) diag.current.push(`skip: ${prevM.id} blocked ${SWIPE_BLOCK_DAYS} d (${r.n} skips)`);
            update((s) => swipeIfReady(s, prevM.id, nowSw, true).state);
          }
        }
      }
      if (prevM && endedAt.current !== prev) log(prevM, readOk ? { read: true } : {});
      prevWasYt.current = !!prevM && prevM.form !== 'text' && !prevM.audio && streamKind(prevM) === 'youtube';
      prevWasHls.current = !!prevM && prevM.form !== 'text' && !prevM.audio && streamKind(prevM) !== 'youtube';
      flushStall(current(), true);
      current().player?.pauseVideo();
      idxRef.current = next;
      if (msOnRef.current) setMeta(queue.current[next]);
      since.current = Date.now();
      // Runde 73: der Tipp gilt nur für den Moment, auf dem er erfolgte, ein späterer Besuch beginnt ohne Ausnahme
      tappedMid.current = '';
      // Runde 84: ohne Zutun des Nutzers angekommen (auto) oder vom Nutzer angesteuert (swipe, tap)? Nur für den Wechsel "ohne erstes Bild" (switchCall)
      reachVia.current = autoAdvance || appMove ? 'auto' : viaTap ? 'tap' : 'swipe';
      endedAt.current = -1;
      userPaused.current = false;
      setPaused(false);
      setProgress(0);
      const target = slotFor(next);
      const nm = queue.current[next];
      // Gepuffert heißt: der Vorlade-Player hält genau diesen Moment schon angehalten am Start
      // Ein Stream-Moment (Podcast, Vorrat) hält angehalten im Zustand CUED und gilt als geladen, sobald das erste Bild Daten hat
      const holds = !single && !!nm && target.mid === nm.id;
      const t0 = performance.now();
      // iOS (Brief 23): "gesture" heißt im Wisch-Handler gestartet, der Slot gilt wie nach einem Warmlauf als gepuffert
      const gesture = !!target.gestureAt && t0 - target.gestureAt < GESTURE_MS;
      // Brief 12: ein Nachbar, der gerade stumm warm läuft (PLAYING), hat sein erstes Bild schon, er zählt als gepuffert
      const ready = !single && !!nm && target.ready && holds && (gesture || target.warm === 'done' || (target.warm === 'running' && target.st === STATE.PLAYING) || target.st === STATE.PAUSED || (target.st === STATE.CUED && !!target.player?.isBuffered?.()));
      clearTapPlay();
      swipe.current = { j: next, t0, buffered: ready };
      startWait(nm);
      // Warmlauf, Abdeckfläche und Nachrücken (warmup.ts), bevor assign den Slot anfasst
      const plan = single
        ? null
        : swipePlan(next, slots.current.slice(0, SLOTS).map((x): SlotView => ({ index: x.index, warm: x.warm, visited: x.visited, warmPlayedMs: x.warm === 'running' && x.warmAt ? t0 - x.warmAt : 0 })), warmCtxOf);
      // "cued" heißt nur vorbereitet (iOS, kein Warmlauf)
      vstat.current = { j: next, t0, readyAt: ready ? 0 : null, mode: holds ? (gesture ? 'gesture' : target.warm === 'done' ? 'warm' : target.warm === 'running' ? 'warming' : ready ? 'paused' : target.st === STATE.CUED ? 'cued' : 'cold') : 'cold', done: false };
      const play = !textRef.current;
      // Lief der Vorlade-Player schon (Warmlauf), kommt kein neues PLAYING: die Spielzeit beginnt jetzt
      if (play && holds && nm && target.st === STATE.PLAYING) played.current.set(nm.id, true);
      if (single) assign(slots.current[0], next, play);
      else {
        assign(slotFor(next), next, play);
        for (const j of [next + 1, next + 2]) if (slotFor(j).index !== j) assign(slotFor(j), j, false);
      }
      if (plan) {
        const tgt = slots.current[plan.target];
        if (tgt.index === next) {
          // Der Slot ist jetzt der aktuelle: kein Warmlauf mehr, die Abdeckfläche (Rest oder voll) beginnt mit PLAYING
          window.clearTimeout(tgt.warmTimer);
          tgt.warmTimer = 0;
          window.clearTimeout(tgt.coverTimer);
          tgt.coverMs = plan.coverMs;
          tgt.coverEnd = 0;
          setCover(tgt, false);
          tgt.warm = 'done';
          // Lief der Warmlauf noch, spielt der Slot schon: es kommt kein neues PLAYING, also hier starten und das erste Bild melden
          if (tgt.st === STATE.PLAYING && play) {
            tgt.playedAt ||= t0;
            startCover(tgt);
            frameDone(tgt);
          }
        }
        if (plan.promote !== null) promoteWarm(slots.current[plan.promote], plan.promote);
      }
      // Gesehen zählt nicht beim Ankommen (Entscheidung 45), sondern nach einer Sekunde Spielzeit (Abfrage unten) oder beim Ende (finish)
      textSeen.current = -1;
      textEnd.current = -1;
      if (textBox.current) textBox.current.scrollTop = 0;
      if (!textRef.current) soundGuard(next);
      // Runde 72 (iOS): automatisches Weiterschalten ohne Geste auf einen YouTube-Moment, der nicht anspielt: eigene Startüberwachung, früh die Tippfläche, nie ein Skip
      if (autoAdvance && !gesture && play && iosYt(nm)) watchStart(slotFor(next), true);
      // Runde 34: nie eine Karte, solange der Feed nicht im Vordergrund und sichtbar ist, nichts wird vorgemerkt
      if (next > prev && prevM) stepRecall(recallNow);
      fillPoolRef.current();
      syncHint();
      // Gedämpfter Kanal oder gedämpftes Thema: der Rest hinter den zwei vorgeladenen Momenten wird neu gewählt
      if (dampened || attentionStarted) replanRef.current(next + 3);
      const items = mediaItems((e) => audioDeck.roleOf(e));
      if (items.length > POOL_AHEAD + 1) diag.current.push(describeMedia(items, POOL_AHEAD + 1));
      // Issue 44: verdeckt (Sperrbildschirm, Weiter, Ende des Ausschnitts) wartet die Oberfläche nicht auf das Rendern im Hintergrund, das iOS drosselt:
      // Index, Artwork, Hook und Quelle werden sofort gezeichnet, damit nach dem Entsperren kein alter Moment steht. Geladen wird dabei nichts.
      if (form === 'audio' && isBackground(document.visibilityState)) {
        try {
          flushSync(() => setIdx(next));
        } catch {
          setIdx(next);
        }
        diag.current.push(`ui: synced to ${queue.current[next]?.id ?? next} after swap`);
      } else setIdx(next);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ensureQueue, assign, single],
  );

  const goTo = useCallback(
    (next: number, fromEnd = false) => {
      runLater();
      // nur der Wechsel durch einen Wisch (onCommit in settle) wird verzögert, Sprünge per Aufruf (Tests, Rückmeldung, Einzelplayer) schreiben sofort
      deferU.current = commitSwipe.current && phoneRef.current && !isBackground(document.visibilityState);
      try {
        goToRun(next, fromEnd);
      } finally {
        deferU.current = false;
      }
    },
    [goToRun, runLater],
  );

  skipRef.current = () => {
    autoMove.current = true;
    goTo(idxRef.current + 1);
  };

  /** Moment bis end geschaut: Signal, dann Für dich (falls gesetzt) oder direkt weiter */
  const finish = useCallback(() => {
    if (endedAt.current === idxRef.current) return;
    endedAt.current = idxRef.current;
    const m = queue.current[idxRef.current];
    current().player?.pauseVideo();
    if (!m) return;
    log(m, { ended: true });
    update((s) => bumpCell({ ...s, momentWeights: signal(s.momentWeights, m, SIGNAL.ended, clockNow().getTime()) }, today, hourKey(clockNow()), m, 'done'));
    const bg = isBackground(document.visibilityState);
    // Gesehen zählt beim Ende, höchstens einmal je Moment (auch nach der Rückkehr)
    if (ledger.current.first(m.id)) {
      if (bg) diag.current.push(`bg: ended ${m.id}`);
      markSeen(m, 'finish');
    }
    if (atEnd(formOf(m), bg) === 'stop') {
      // Video-Reiter im Hintergrund: der Moment lief zu Ende, kein Auto-Weiter
      diag.current.push(`bg: stop after ${m.id}`);
      return;
    }
    if (bg) {
      // Auto-Weiter im Hintergrund: derselbe Weg wie der Wisch, ohne Für-dich-Karte. Im Audio-Reiter hat das Deck den Tausch schon vollzogen (Brief 14, Schritt 4).
      const j = idxRef.current + 1;
      if (form === 'audio') {
        const to = advancedTo.current;
        advancedTo.current = null;
        if (!to) {
          // Kein bereites Element: verdeckt wird nichts geladen. Die Rückkehr startet den nächsten Moment.
          diag.current.push(`bg: stalled at ${m.id} (pool empty)`);
          resumeNext.current = true;
          return;
        }
        placeNextRef.current(to);
      }
      autoMove.current = true;
      goTo(j);
      const nm = queue.current[idxRef.current];
      diag.current.push(idxRef.current === j && nm ? `bg: next ${nm.id}` : `bg: stalled at ${m.id} (no next)`);
      // Kein Stopp-Zeitgeber mehr (Issue 11). Verweigert der Browser play(), steht "bg: play rejected" im Protokoll und die Rückkehr startet sofort.
    } else if (m.forYou) {
      forYouRef.current = true;
      setForYou(m);
      forYouTimer.current = window.setTimeout(() => {
        autoNext.current = idxRef.current + 1;
        navRef.current(idxRef.current + 1);
      }, FOR_YOU_MS);
    } else {
      autoNext.current = idxRef.current + 1;
      navRef.current(idxRef.current + 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goTo]);
  const finishRef = useRef(finish);
  finishRef.current = finish;

  // Audio-Reiter (Issue 11): das eine Audio-Element wechselt im Hintergrund selbst zum Nachfolger, danach folgt hier die Buchführung
  // (gesehen beim Ende, Signale, Warteschlange). Beim Verlassen des Reiters gibt der Feed das Element frei.
  useEffect(() => {
    if (form !== 'audio') return;
    audioDeck.diag = (line) => diag.current.push(line);
    // Brief 20: jedes Ergebnis des Vorrats-Ladens (+1, fail, 6 of 6) steht im Protokoll
    pre?.setDiag((line) => diag.current.push(line));
    audioDeck.onAdvance = (_from, to, unseen) => {
      // Runde 43 (BG_DEAD_NEXT, STALL_SWITCH): der verlassene Moment lieferte keinen Ton (stumm oder stehende Zeit). Er bleibt ungesehen, zählt weder als Ende noch als Skip, kein Signal.
      if (unseen) {
        const m = queue.current[idxRef.current];
        if (m) {
          blockAfterLoadError(m, 'dead next');
          unplayedNoted.current.add(m.id);
          diag.current.push(`bg: dead next ${m.id} not seen, switched to ${to.id}`);
        }
        silentLeave.current = true;
        placeNextRef.current(to.key);
        autoMove.current = true;
        goTo(idxRef.current + 1);
        return;
      }
      advancedTo.current = to.key;
      finishRef.current();
    };
    // Runde 32: die nächsten Audio-Momente nach dem aktuellen, für den Rückfall im aktiven Element und das verdeckte Nachfüllen (das Deck kennt die Warteschlange nicht)
    audioDeck.nextClips = (n) => {
      const out: DeckClip[] = [];
      for (let j = idxRef.current + 1; j < queue.current.length && out.length < n; j++) {
        const m = queue.current[j];
        if (bad.current.has(m.videoId) || formOf(m) !== 'audio') continue;
        const c = deckClipOf(m);
        if (c) out.push(c);
      }
      return out;
    };
    // Nach jedem erfüllten play() den Vorrat auffüllen (Brief 14, Schritt 2). Verdeckt tut das nichts.
    audioDeck.onPlayed = () => fillPoolRef.current();
    audioDeck.onRefused = (id, why) => refusedRef.current(id, why);
    audioDeck.onNeedFill = () => fillPoolRef.current();
    // Brief 22: jede neue Bereitschaft steht im Protokoll ("pool n/5 ready"). Ein vorgemerktes Weiter vom Sperrbildschirm wird eingelöst, sobald die App
    // sichtbar ist und ein Element bereit steht. Verdeckt bleibt es vorgemerkt (nie ein Netzstart verdeckt, Entscheidung 45).
    audioDeck.onReady = (n) => {
      diag.current.push(`pool ${n}/${POOL} ready`);
      // Runde 62: ein Ton ist bereit, sein Titelbild wird jetzt angefordert, falls er im Fenster steht
      preloadAheadRef.current();
      if (queuedNext.current && !isBackground(document.visibilityState)) lockNextRef.current(true);
    };
    // Kaltstart: auf die Blob-URL aus dem Vorrat warten statt vom Netz zu starten
    audioDeck.pending = (id, key) => pre?.pendingWarm(id, key) ?? null;
    // Zähler coldNetStarts: jeder Start einer Quelle vom Netz, pro Tag
    audioDeck.onMedia = (e) => lockHandlersRef.current(e);
    audioDeck.onStart = ({ clip, local }) => {
      if (local) return;
      let store: Storage | null = null;
      try {
        store = localStorage;
      } catch {
        store = null;
      }
      const day = dayKey(clockNow());
      const n = countColdStart(store, day);
      // Im Sync-Stand pro Tag (signals.days[Tag].coldNetStarts, Brief 03), der lokale Zähler bleibt für die Diagnose und die Tests
      update((st) => bumpColdNetStart(st, day));
      diag.current.push(`signals: coldNetStarts ${n} today (net start ${clip.id})`);
    };
    // Netzstart ohne Daten: Hinweis nach 500 ms, bis canplay kommt
    let waitTimer = 0;
    audioDeck.onLoading = (on) => {
      window.clearTimeout(waitTimer);
      if (on) waitTimer = window.setTimeout(() => setDeckWait(true), 500);
      else setDeckWait(false);
    };
    // Brief 14b, Schritt 1: kommt Vorrat dazu, wird einer warm oder fällt welcher weg, ordnet sich der Element-Vorrat neu (lokale zuerst). Sonst bliebe ein Vorrats-Moment, der erst
    // nach dem letzten Füllen ankam, bis zum nächsten Wisch im Netz. fillPool tut verdeckt nichts. Nur wenn sich die Zahl ändert, kurz gebündelt.
    const stockSig = () => (pre ? `${pre.stats().n}:${pre.warmCount()}` : '');
    let stockN = stockSig();
    let stockTimer = 0;
    const offStock = pre?.subscribe(() => {
      const n = stockSig();
      if (n === stockN) return;
      stockN = n;
      window.clearTimeout(stockTimer);
      stockTimer = window.setTimeout(() => fillPoolRef.current(), 250);
    });
    return () => {
      window.clearTimeout(waitTimer);
      window.clearTimeout(stockTimer);
      offStock?.();
      pre?.setDiag(null);
      audioDeck.release();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Wechsel in den Audio-Reiter: der Element-Vorrat füllt sich sofort (Brief 14, Schritt 2)
  useEffect(() => {
    if (active && form === 'audio') fillPoolRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  /**
   * Rest der Warteschlange ab from neu planen (Netz wurde schlecht): Die freigegebenen Momente stehen wieder zur Wahl,
   * nextMoment füllt mit Rang als Gewicht auf (vorgeladen und Text mal 3). Verlauf, Regeln, Anteile und Lernen bleiben wie sonst.
   */
  const replanTail = (fromAsked: number) => {
    // Verdeckt stecken die nächsten fünf Momente im Element-Vorrat des Decks: Neuplanen beginnt frühestens hinter ihnen (Entscheidung 42, Brief 14 Schritt 3)
    const from = form === 'audio' ? replanStart(fromAsked, idxRef.current, isBackground(document.visibilityState)) : fromAsked;
    const tail = queue.current.slice(from);
    if (!tail.length || !cursor.current) return;
    releaseTail(cursor.current, tail, clockNow().getTime());
    queue.current = queue.current.slice(0, from);
    for (const sl of slots.current) if (sl.index >= from) sl.index = -1;
    ensureQueue(from + tail.length);
    if (!single) for (const j of [idxRef.current + 1, idxRef.current + 2]) if (j >= from && j < queue.current.length && slotFor(j).index !== j) assign(slotFor(j), j, false);
    diag.current.push(`replan from ${from} poor=${poorRef.current}`);
    syncPre(idxRef.current);
    fillPoolRef.current();
    rerender();
  };
  /** Mitten in der Sitzung: nur neu mischen (siehe remixTail), die schon vorgeladenen Momente bleiben in der Warteschlange */
  const reorderTail = (fromAsked: number) => {
    if (!pre) return;
    const from = form === 'audio' ? replanStart(fromAsked, idxRef.current, isBackground(document.visibilityState)) : fromAsked;
    const tail = queue.current.slice(from);
    if (tail.length < 2) return;
    const s0 = stateRef.current;
    queue.current = [...queue.current.slice(0, from), ...remixTail(tail, historyBefore(queue.current, from, seedHist.current), { areaShares: s0.settings.areaShares, weights: s0.momentWeights, seen: s0.momentSeen, mutedChannels: s0.mutedChannels, now: clockNow().getTime(), rank: netRank(pre.has), ctx: ctxOf(s0) }, rng.current)];
    for (const sl of slots.current) if (sl.index >= from) sl.index = -1;
    if (!single) for (const j of [idxRef.current + 1, idxRef.current + 2]) if (j >= from && j < queue.current.length && slotFor(j).index !== j) assign(slotFor(j), j, false);
    diag.current.push(`reorder from ${from}`);
    syncPre(idxRef.current);
    fillPoolRef.current();
    rerender();
  };
  /**
   * Runde 47: Hinter dem laufenden Moment liegt nichts mehr (Endseite oder letzter Moment) und der Pool hat sich geändert (Fokus gesetzt, gewechselt, beendet):
   * die Warteschlange wird aus dem jetzt gültigen Pool neu aufgebaut. Steht die App auf der Endseite und es kommt ein Moment, verschwindet sie und der Moment
   * beginnt wie nach jedem Wechsel (Audio spielt, wenn die Geste-Regeln es erlauben, sonst "Tap to play"). Gibt es keinen, bleibt die Endseite.
   */
  const refillBehind = () => {
    const at = idxRef.current;
    const before = queue.current.length;
    ensureQueue(at + queueAhead(rateRef.current), at);
    if (queue.current.length > before) {
      if (at >= before && queue.current[at]) goTo(at, true);
      else {
        if (!single) for (const j of [at + 1, at + 2]) if (j < queue.current.length && slotFor(j).index !== j) assign(slotFor(j), j, false);
        syncPre(at);
        fillPoolRef.current();
      }
    }
    rerender();
  };
  const refillRef = useRef(refillBehind);
  refillRef.current = refillBehind;
  const replanRef = useRef(replanTail);
  replanRef.current = replanTail;
  const reorderRef = useRef(reorderTail);
  reorderRef.current = reorderTail;

  /** Nach dem Wechsel von Stub zu echter YouTube-API: gesperrte YouTube-Momente wieder zulassen, Player neu anlegen */
  const ytBack = () => {
    if (!ytStub.current) return;
    ytPending.current = true;
    tryYtRebuild();
  };
  /**
   * Der Neuaufbau zerstört alle Player und bringt neue Elemente, auf denen iOS den Ton nicht ohne neuen Tipp freigibt. Darum
   * wartet er, bis der Moment nicht mehr spielt (Pause, Ende, Text) oder ein YouTube-Moment dran ist, den der Ersatz ohnehin nicht spielen kann.
   * Der Moment läuft danach an derselben Stelle weiter (resume).
   */
  const tryYtRebuild = () => {
    if (!ytPending.current || !ytStub.current) return;
    const cs = current();
    const cm = queue.current[idxRef.current];
    const idle = !cm || textRef.current || cs.st === STATE.PAUSED || cs.st === STATE.ENDED || streamKind(cm) === 'youtube';
    if (!idle) return;
    ytPending.current = false;
    ytStub.current = false;
    if (cm && cs.mid === cm.id && cs.pos > cm.start) resume.current = { mid: cm.id, pos: cs.pos };
    for (const id of [...bad.current]) if (isYtId(id)) bad.current.delete(id);
    diag.current.push('net: players rebuilt');
    setYtEpoch((e) => e + 1);
  };
  const ytRebuildRef = useRef(tryYtRebuild);
  ytRebuildRef.current = tryYtRebuild;
  const ytBackRef = useRef(ytBack);
  ytBackRef.current = ytBack;

  /** Slot nach einem Netzfehler an derselben Stelle wieder aufnehmen: gleicher Moment, gleiches Cover, gleiche Untertitel, gleicher Ton */
  const recoverSlot = (slot: Slot, why: string) => {
    const n = slots.current.indexOf(slot);
    const m = queue.current[slot.index];
    if (!slot.player || !slot.ready || !m || m.form === 'text' || !slot.mid || slot.mid !== m.id) return;
    const isCur = slot.index === idxRef.current;
    const play = isCur && active && !userPaused.current && !textRef.current && !forYouRef.current && !recallRef.current;
    try {
      if (!slot.player.recoverAt) throw new Error('no recoverAt');
      if (play) applySound(slot.player);
      else slot.player.mute();
      slot.player.recoverAt(resumePos(slot.pos, m), play);
      slot.broken = false;
      diag.current.push(`net: recover slot${n} ${m.id} ok`);
      if (play) soundGuard(slot.index);
    } catch (e) {
      slot.broken = true;
      diag.current.push(`net: recover slot${n} ${m.id} fail`);
      diag.current.push(`recover cause ${why}: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  const recoverRef = useRef(recoverSlot);
  recoverRef.current = recoverSlot;

  // Player anlegen
  useEffect(() => {
    let cancelled = false;
    ensureQueue(queueAhead(rateRef.current));
    if (!queue.current.length) return;
    // Runde 81: Umfeld des Starts im Video-Reiter (Herkunft des Reiterwechsels, Geste, Aktivierung), reine Diagnose
    if (form === 'video') diag.current.push(videoCtxLine({ gestSeen: gestureSeen(), soundOff: !soundOn.current }));
    const begin = (YT: Awaited<ReturnType<typeof loadYT>>) => {
        if (cancelled) return;
        // Issue 22: Vorlade-Player warten, bis der aktuelle Moment spielt (höchstens GATE_MS), Messung Start bis erstes Bild
        gateOpen.current = false;
        gateWait.current.clear();
        window.clearTimeout(gateTimer.current);
        gateTimer.current = window.setTimeout(() => openGateRef.current('timeout'), GATE_MS);
        vstat.current = { j: idxRef.current, t0: performance.now(), readyAt: null, mode: 'cold start', done: false, start: true };
        // Brief 23: auf dem iPhone steht der iOS-Weg in der Diag, damit Max sieht, dass er aktiv ist
        if (IOS && !ytStub.current) diag.current.push('yt: ios mode (cue only, play in gesture)');
        const failedCurrent: number[] = [];
        for (let s = 0; s < SLOTS; s++) {
          const slot = slots.current[s];
          const base = idxRef.current;
          const j = single ? base : base + ((((s - base) % 3) + 3) % 3);
          const m = queue.current[j];
          // Runde 47: ein Slot, dessen Moment beim Start fehlt (Warteschlange kürzer als drei, z.B. kleiner Fokus), legt seinen Player an, sobald ihm assign einen Moment gibt
          // (lateMount). Sonst bliebe er für die Sitzung ohne Player und ein später nachgefüllter Moment spielte nie ("slot has no player").
          if (!slot.host) continue;
          slot.lateMount = null;
          if (m) {
            slot.index = j;
            slot.mid = '';
          }
          const mount = (id: string) => {
            const target = document.createElement('div');
            slot.host!.replaceChildren(target);
            const pl = createPlayer(YT, target, id, {
              onDiag: (line) => {
                // Issue 59: ein Slot ohne zugewiesenen Moment spielt nichts, seine Zeilen (leere Moment-ID) gehören nicht in die Diag
                if (slot.mid || /failed/.test(line)) diag.current.push(`slot${s} ${line}`);
                // Brief 12: erstes Bild eines vorgeladenen Stream-Nachbarn ist da (canplay), einmal je Moment
                if (line.startsWith('hls canplay') && slot.index !== idxRef.current && slot.cueAt && !slot.preloadLogged) {
                  slot.preloadLogged = true;
                  diag.current.push(`video: preload ${slot.mid} canplay after ${Math.round(performance.now() - slot.cueAt)} ms`);
                }
              },
              getRate: () => clampRate(rateRef.current),
              onTime: (t, rate, playing) => {
                if (slot.index === idxRef.current) clock.current.sample(t, performance.now(), rate, playing);
              },
              onSound: () => {
                if (slot.index === idxRef.current) syncHintRef.current();
              },
              // Runde 81: iOS lehnt den Start mit Ton ab (keine Aktivierung): aktiver Moment im Video-Reiter, Ton an, sichtbar. Dann Tippfläche statt stumm weiterzuspielen.
              onNoActivation: () => {
                const mm = queue.current[slot.index];
                if (form !== 'video' || !mm || slot.index !== idxRef.current || !soundOn.current || !activeRef.current || textRef.current || forYouRef.current || recallRef.current || isBackground(document.visibilityState)) return false;
                waitTapMid.current = slot.mid || mm.id;
                showTapMoment(slot.mid || mm.id, `video: waiting for tap ${mm.id} (play refused)`);
                return true;
              },
              onReady: () => {
                // Der Spieler kann vor onReady schon abgebaut sein (Reiterwechsel, Abrufkarte)
                if (!slot.player) return;
                slot.ready = true;
                const vsr = vstat.current;
                if (vsr && slot.index === vsr.j && vsr.readyAt === null) vsr.readyAt = Math.round(performance.now() - vsr.t0);
                slot.player!.mute();
                assign(slot, slot.index, slot.index === idxRef.current && !textRef.current);
                rerender();
              },
              onState: (st) => {
                if (slot.mid) diag.current.push(`slot${s} ${slot.mid} state ${st}`);
                slot.st = st;
                if (st !== STATE.BUFFERING) flushStall(slot);
                // Spielzeit des aktuellen Moments (Entscheidung 45)
                const pm = queue.current[slot.index];
                if (pm && slot.index === idxRef.current && !textRef.current) played.current.set(pm.id, st === STATE.PLAYING);
                // Runde 84: Deck-Modus, ein HLS-Moment direkt nach einem YouTube-Moment spielt (ein Tipp oder eine Geste hat beide Wege freigegeben)
                if (st === STATE.PLAYING && pm && slot.index === idxRef.current && prevWasYt.current && deckForm && pm.form !== 'text' && streamKind(pm) !== 'youtube') {
                  prevWasYt.current = false;
                  ytDeck().noteHls(pm.id, true);
                }
                if (st === STATE.PLAYING && pm && slot.index === idxRef.current && prevWasHls.current && deckForm && pm.form !== 'text' && !pm.audio && streamKind(pm) === 'youtube') {
                  prevWasHls.current = false;
                  ytDeck().noteYtAfterHls(pm.videoId, true);
                }
                // Vorschaubild bleibt bis zum ersten Bild: ohne Umweg über React, damit kein Frame der YouTube-Oberfläche durchrutscht
                slot.el?.toggleAttribute('data-live', st === STATE.PLAYING);
                // Issue 22: Bereitschaft des Zielmoments (erster Zustand nach dem Wisch), Gate der Vorlade-Player, Abdeckfläche, Puffer-Stopps
                const vs0 = vstat.current;
                if (vs0 && slot.index === vs0.j && vs0.readyAt === null && st !== STATE.UNSTARTED) vs0.readyAt = Math.round(performance.now() - vs0.t0);
                if (slot.index === idxRef.current) {
                  // Runde 46 (SYNC_AFTER_STABLE): der Sync sieht, ob der aktuelle Moment spielt, stockt oder nicht läuft
                  setPlayPhase(st === STATE.PLAYING ? 'playing' : st === STATE.BUFFERING ? 'stalled' : 'idle');
                  if (st === STATE.PLAYING) {
                    slot.playedAt ||= performance.now();
                    // Runde 16: Zeit seit dem letzten Eintritt in PLAYING ohne Unterbrechung (Nachbar-Sperre bei YouTube)
                    if (nbr.current.yt.id !== slot.mid || !nbr.current.yt.at) nbr.current.yt = { id: slot.mid, at: performance.now() };
                    openGate('first playing');
                    // Runde 12: der erste Sync-Upload nach dem Öffnen wartet auf dieses erste PLAYING
                    markFirstPlay();
                    // Runde 42: Zeit vom Öffnen des Reiters (bzw. App-Start) bis zum ersten Abspielen, mit der Wartezeit auf die YouTube-API darin
                    if (!startLogged.current && slot.mid) {
                      startLogged.current = true;
                      diag.current.push(`start: ${slot.mid} first sound ${Math.round(performance.now() - openAt.current)} ms after tab open (yt api waited ${apiWaited.current} ms)`);
                    }
                    startCover(slot);
                  } else {
                    if (nbr.current.yt.id === slot.mid) nbr.current.yt.at = 0;
                    syncCover(slot);
                    if (st === STATE.BUFFERING && slot.playedAt) {
                      slot.stalls++;
                      const ho = slot.player?.hlsObs?.();
                      if (!slot.stallAt) {
                        slot.stallAt = performance.now();
                        slot.stallNote = `#${slot.stalls} ${slot.mid} after ${Math.round((performance.now() - slot.playedAt) / 100) / 10}s, net ${netType()}${ho ? `, rs=${ho.rs} ahead=${ho.ahead.toFixed(1)}s` : ''}${document.visibilityState === 'hidden' ? ', app hidden' : ''}`;
                      }
                    }
                  }
                }
                if (st === STATE.PLAYING) {
                  everPlayed.current = true;
                  slot.broken = false;
                  slot.tries = 0;
                  // Brief 12: erstes Bild eines vorgeladenen YouTube-Nachbarn (stummer Warmlauf), einmal je Moment
                  if (slot.index !== idxRef.current && slot.cueAt && !slot.preloadLogged) {
                    slot.preloadLogged = true;
                    diag.current.push(`video: preload ${slot.mid} canplay after ${Math.round(performance.now() - slot.cueAt)} ms`);
                  }
                  if (slot.gestureAt && !slot.gestureLogged) {
                    // Brief 23: der Start aus dem Wisch-Handler ist angekommen (einmal je Moment)
                    slot.gestureLogged = true;
                    diag.current.push(`yt: playing after gesture ${slot.mid} ${Math.round(performance.now() - slot.gestureAt)} ms${slot.startRetried ? ' (after retry)' : ''}`);
                  }
                  // Issue 54: der Start ist da, die Startüberwachung endet
                  if (slot.startTimer || slot.startRetried) clearStartWatch(slot);
                  if (slot.resumeAt) {
                    // Brief 23 (Variante c): der eine Weiterstart nach der Selbstpause hat gegriffen
                    diag.current.push(`yt: resumed after self-pause ${slot.mid} ${Math.round(performance.now() - slot.resumeAt)} ms`);
                    slot.resumeAt = 0;
                    window.clearTimeout(slot.resumeTimer);
                    slot.resumeTimer = 0;
                  }
                  if (slot.index === idxRef.current && tapRef.current === slot.mid) clearTapPlay();
                  // sentPlayAt bleibt stehen: die Selbstpause kommt nach PLAYING (Max' Diag: state 1, dann 2), die Zeile braucht den Abstand zum Start
                }
                // Brief 23 (Issue 48, Issue 46): PAUSED ohne eigenen Pausebefehl ist eine Fremdpause des Players (iOS hält ein ohne Geste laut geschaltetes Video an).
                // Dann liegt unser Standbild über dem IFrame (data-hold wie bei unserer Pause), und die Diag zeigt, wie lange nach dem eigenen Start es kam.
                if (st === STATE.PAUSED && !slot.ownPause && pm && streamKind(pm) === 'youtube') {
                  slot.el?.setAttribute('data-hold', '');
                  const sinceStart = slot.sentPlayAt ? Math.round(performance.now() - slot.sentPlayAt) : -1;
                  const isCur = slot.index === idxRef.current;
                  diag.current.push(`yt: self-pause ${slot.mid}${sinceStart >= 0 ? ` after ${sinceStart} ms` : ''} (${slot.gestureAt ? 'started in gesture' : 'started without gesture'}${isCur ? '' : ', not current'})`);
                  slot.sentPlayAt = 0;
                  // Variante c (nur iOS, nur sichtbar, nur der aktuelle Moment kurz nach dem eigenen Start): ein Weiterstart ohne Tonänderung, dann die Tippfläche
                  if (IOS && isCur && sinceStart >= 0 && sinceStart < SELF_PAUSE_MS && !userPaused.current && !textRef.current && !forYouRef.current && !recallRef.current && document.visibilityState === 'visible') {
                    slot.selfPauses++;
                    if (slot.selfPauses === 1) {
                      diag.current.push(`yt: resume after self-pause ${slot.mid}`);
                      slot.resumeAt = performance.now();
                      const mid = slot.mid;
                      window.clearTimeout(slot.resumeTimer);
                      slot.resumeTimer = window.setTimeout(() => {
                        slot.resumeTimer = 0;
                        if (slot.mid !== mid || slot.index !== idxRef.current || slot.st === STATE.PLAYING || userPaused.current) return;
                        slot.resumeAt = 0;
                        showTapPlay(slot);
                      }, RESUME_MS);
                      try {
                        slot.player?.playVideo();
                      } catch {
                        /* Player nicht bereit */
                      }
                    } else {
                      slot.resumeAt = 0;
                      window.clearTimeout(slot.resumeTimer);
                      slot.resumeTimer = 0;
                      showTapPlay(slot);
                    }
                  }
                }
                // Der Warmlauf kam vor dem Ablauf der Zeit ans Ende des Ausschnitts: zurück auf den Start und fertig (Sicherheitsnetz, kurze Momente laufen nicht warm)
                if (st === STATE.ENDED && slot.index !== idxRef.current && slot.warm === 'running') {
                  window.clearTimeout(slot.warmTimer);
                  slot.warmTimer = 0;
                  slot.warm = 'done';
                  const mw = queue.current[slot.index];
                  try {
                    if (mw) slot.player?.seekTo?.(mw.start, true);
                    slot.player?.pauseVideo();
                  } catch {
                    /* Player nicht bereit */
                  }
                  diag.current.push(`video: warm ended early slot${s} ${slot.mid}`);
                }
                if (st === STATE.PLAYING && slot.index === idxRef.current) noteLoud(slot, s);
                if (st === STATE.PLAYING && slot.index === idxRef.current && isBackground(document.visibilityState) && !bgStarted.current.has(slot.mid)) {
                  bgStarted.current.add(slot.mid);
                  diag.current.push(`bg: started ${slot.mid}`);
                }
                if (slot.index === idxRef.current && msOnRef.current && 'mediaSession' in navigator) {
                  if (st === STATE.PLAYING) setPlaybackState('playing', 'player state playing');
                  else if (st === STATE.PAUSED || st === STATE.ENDED) setPlaybackState('paused', st === STATE.ENDED ? 'player state ended' : 'player state paused');
                }
                if (st === STATE.PLAYING) frameDone(slot);
                // Gespeichertes Tempo (Pfeiler 17) bei jedem Start, auch nach Neuaufbau oder Wiederaufnahme eines Players
                // Runde 19: auch der Nachbar, der im Wisch-Handler gestartet wurde und vor goTo PLAYING meldet (das Tempo ging beim Startbefehl nicht mehr mit)
                if (st === STATE.PLAYING && (slot.index === idxRef.current || (!!slot.gestureAt && performance.now() - slot.gestureAt < GESTURE_MS && Math.abs(slot.index - idxRef.current) === 1))) slot.player?.setPlaybackRate(clampRate(rateRef.current));
                if (slot.index === idxRef.current) syncHintRef.current();
                if (st === STATE.ENDED && slot.index === idxRef.current) finish();
                // Brief 23 (iOS): im Wisch-Handler gestartet, goTo kommt mit dem Ende der Feder. Bis dahin ist der Slot noch nicht der aktuelle, darf aber nicht anhalten.
                const pendingGesture = !!slot.gestureAt && performance.now() - slot.gestureAt < GESTURE_MS && Math.abs(slot.index - idxRef.current) === 1;
                if (st === STATE.PLAYING && !pendingGesture && (slot.index !== idxRef.current || forYouRef.current || textRef.current || recallRef.current)) {
                  // Der nächste Moment läuft stumm weiter (Warmlauf, bis die YouTube-Einblendung weg ist), jeder andere hält am ersten Bild
                  const role = roleOf(slot.index, idxRef.current);
                  if (slot.index !== idxRef.current && onNonCurrentPlaying(slot.warm, role, canWarm(role, warmCtxOf(slot.index))) === 'hold') startWarmTimer(slot);
                  else slot.player?.pauseVideo();
                }
                if (moving()) pendingRender.current = true;
                else rerender();
              },
              onError: (code) => {
                const m2 = queue.current[slot.index];
                diag.current.push(`slot${s} ${slot.mid} error ${code}`);
                if (!PERMANENT_ERRORS.has(code)) recheckNet('player error');
                // Netzfehler setzen den Slot nicht zurück und wechseln den Moment nie (Issue 9): warten oder an derselben Stelle weiter.
                // Nur Inhaltsfehler und wiederholtes Scheitern überspringen den Moment.
                const act = errorAction(code, isOnline(), slot.tries);
                if (act !== 'skip') {
                  slot.broken = true;
                  if (act === 'recover') {
                    slot.tries++;
                    const mid = slot.mid;
                    window.setTimeout(() => {
                      if (slot.mid === mid && slot.broken) recoverRef.current(slot, 'error');
                    }, 1000 * recoverDelay(slot.tries - 1));
                  }
                  return;
                }
                if (m2) bad.current.add(m2.videoId);
                fillPoolRef.current();
                // Einzelne Fehler überspringen nur. Die Fehlerseite gibt es erst, wenn nie ein Video lief und acht Momente scheiterten.
                if (!everPlayed.current && bad.current.size >= 8) setError(`YouTube spielt gerade keine Videos ab (Fehler ${code})`);
                else if (slot.index === idxRef.current) {
                  autoMove.current = true;
                  goTo(idxRef.current + 1);
                }
              },
            });
            // Das Vorschaubild liegt über dem IFrame in jedem Zustand außer PLAYING (Auftrag Max 29.10.2026). Der Zustandswechsel kommt
            // vom IFrame asynchron, also fällt data-live schon beim Befehl, der das Spielen beendet oder einen anderen Inhalt lädt.
            // Issue 46 (Brief 20): Nach einem Pausebefehl zeigt der IFrame auf dem iPhone seine eigene Pausenansicht (Logo, Titel, Avatar, nächste Folge) über dem Standbild,
            // denn sein Video-Layer liegt dort über dem DOM-Nachbarn. Darum ist der IFrame selbst unsichtbar (data-hold, CSS in feed.css), vom Pausebefehl bis zum nächsten
            // Befehl, der etwas abspielt oder lädt. Gesetzt wird es hier beim Befehl, ohne React-Umweg.
            // Brief 23: ownPause und sentPlayAt merken, welcher Befehl zuletzt von uns kam (Fremdpause erkennen, Zeile "yt: self-pause ... after N ms")
            for (const k of ['pauseVideo', 'loadVideoById', 'cueVideoById'] as const) {
              const f = pl[k].bind(pl) as (a?: never) => void;
              pl[k] = ((arg?: never) => {
                slot.el?.removeAttribute('data-live');
                if (k === 'pauseVideo') slot.el?.setAttribute('data-hold', '');
                else slot.el?.removeAttribute('data-hold');
                slot.ownPause = k === 'pauseVideo';
                slot.sentPlayAt = k === 'loadVideoById' ? performance.now() : 0;
                setCover(slot, false);
                f(arg);
              }) as never;
            }
            {
              const play = pl.playVideo.bind(pl);
              pl.playVideo = () => {
                slot.el?.removeAttribute('data-hold');
                slot.ownPause = false;
                slot.sentPlayAt = performance.now();
                play();
              };
            }
            return pl;
          };
          if (!m) {
            slot.lateMount = mount;
            continue;
          }
          try {
            slot.player = mount(m.videoId);
          } catch (e) {
            // Der Player eines Moments ließ sich nicht anlegen: Moment merken und überspringen, Slot neutral neu bauen
            diag.current.push(`slot${s} ${m.id} player failed ${e instanceof Error ? e.message : String(e)}`);
            bad.current.add(m.videoId);
            try {
              slot.player = mount('');
            } catch (e2) {
              slot.player = null;
              diag.current.push(`slot${s} player failed again ${e2 instanceof Error ? e2.message : String(e2)}`);
            }
            if (j === idxRef.current) failedCurrent.push(j);
          }
        }
        if (failedCurrent.length) {
          autoMove.current = true;
          goTo(idxRef.current + 1);
        }
        // Runde 65: die neuen Player haben ihre Elemente, die Geste (Reiterwechsel) ist höchstens UNLOCK_GESTURE_MS her: Nachbar-Elemente jetzt freischalten
        unlockVideoEls();
        fillPoolRef.current();
    };
    void (async () => {
      if (pre) {
        // Vorrat gelesen: war das Netz schon beim Start schlecht (offline), kommen Vorgeladene und Text zuerst
        await pre.whenReady();
        poorRef.current = pre.poor();
        if (poorRef.current && idxRef.current === 0) {
          // Entscheidung 42: Die Startreihenfolge aus dem Vorrat gilt vor dem Neuplanen. Ein erster Moment, der schon lokal liegt, bleibt stehen, solange nichts gespielt wurde.
          const first = queue.current[0];
          replanRef.current(first && (pre.held(first.id) || LOCAL.has(keyOf(first))) ? 1 : 0);
        }
        syncPre(idxRef.current);
        // Die nächsten Momente als Blob-URL bereit, bevor die Player ihre Quelle bekommen (höchstens 300 ms warten)
        await Promise.race([pre.warm(pre.warmSet(queue.current, idxRef.current, rateRef.current)), new Promise<void>((r) => window.setTimeout(r, 300))]);
      }
      if (cancelled) return;
      // Ohne erreichbare YouTube-API (offline, blockiert) laufen Streams, Podcasts und Text trotzdem. Es gibt keine Fehlerseite mehr.
      // Runde 46 (AUDIO_NO_YT): im Audio-Reiter mit reiner mp3- und Stream-Warteschlange wird die API nicht geladen und kein IFrame angelegt
      const noYt = audioNoYt(form, queue.current);
      // Runde 84 (Schalter ?yt=deck): kein Warten auf die API im Feed, das Deck legt IFrame und API schon beim Start der App an. Die Slots bekommen Stellvertreter.
      const useDeck = deckForm && !noYt;
      const ready: ReturnType<typeof loadYT> = noYt || useDeck ? new Promise(() => {}) : loadYT();
      const apiT0 = performance.now();
      let YT: Awaited<ReturnType<typeof loadYT>> | null = null;
      const cm0 = queue.current[idxRef.current];
      // Runde 42 (START_NO_YT_WAIT): nur ein aktiver YouTube-Moment wartet auf die API, und das höchstens YT_START_WAIT_MS (fest, ohne navigator.connection). Audio, HLS und Text starten sofort,
      // die Slots bekommen ihren IFrame später (lazyYT). Die API lädt weiter im Hintergrund.
      const waitYt = needsYtBeforeStart(cm0, form);
      if (useDeck) {
        const dk = ytDeck();
        YT = dk.namespace();
        dk.bind(deckBinderRef.current);
        void dk.ensure();
        diag.current.push(`video: youtube deck (${cm0 ? cm0.id : 'no moment'}, no api wait)`);
      } else if (noYt) {
        YT = lazyYT(false);
        diag.current.push(`video: audio tab without youtube (${cm0 ? cm0.id : 'no moment'}, no api, no iframe)`);
      } else if (START_NO_YT_WAIT) {
        if (window.YT?.Player) YT = window.YT;
        else if (!waitYt) {
          YT = lazyYT();
          diag.current.push(`video: start without youtube api (${cm0 ? cm0.id : 'no moment'} needs none)`);
        } else {
          let failed = false;
          try {
            YT = await Promise.race([ready, new Promise<null>((r) => window.setTimeout(() => r(null), YT_START_WAIT_MS))]);
          } catch {
            failed = true;
          }
          if (cancelled) return;
          if (!YT && !failed) {
            YT = lazyYT();
            diag.current.push(`video: youtube api late after ${YT_START_WAIT_MS} ms, start continues`);
          }
        }
        // Kommt die API nie (Skript blockiert), gilt wie offline: YouTube-Momente werden übersprungen, die Rückkehr des Netzes baut neu auf
        if (YT && !window.YT?.Player) {
          ready.catch(() => {
            if (cancelled) return;
            ytStub.current = true;
            diag.current.push('yt stub');
            recheckNet('youtube api');
            const cur = queue.current[idxRef.current];
            if (cur && streamKind(cur) === 'youtube') {
              bad.current.add(cur.videoId);
              window.setTimeout(() => skipRef.current(), 0);
            }
          });
        }
      } else {
        try {
          YT = poorRef.current ? await Promise.race([ready, new Promise<null>((r) => window.setTimeout(() => r(null), 4000))]) : await ready;
        } catch {
          YT = null;
        }
      }
      if (cancelled) return;
      // Runde 41: so lange hielt das Warten auf die YouTube-API den Start des Video-Reiters auf (auch wenn der erste Moment ein HLS-Stream ist). Nur eine Messung, kein Eingriff.
      // Runde 42: gilt als Wartezeit vor dem Start (apiWaited), "start:"-Zeile beim ersten Abspielen nennt sie.
      const apiMs = Math.round(performance.now() - apiT0);
      apiWaited.current = apiMs;
      if (apiMs > 300) diag.current.push(`video: youtube api ${window.YT?.Player || (!START_NO_YT_WAIT && YT) ? 'ready' : 'missing'} after ${apiMs} ms, net ${netType()}`);
      if (YT) ytStub.current = false;
      else {
        ytStub.current = true;
        diag.current.push('yt stub');
        YT = offlineYT();
        ready.then(() => !cancelled && ytBackRef.current(), () => {});
      }
      begin(YT);
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(gateTimer.current);
      gateWait.current.clear();
      for (const s of slots.current) {
        window.clearTimeout(s.warmTimer);
        window.clearTimeout(s.coverTimer);
        s.player?.destroy();
        s.el?.removeAttribute('data-live');
        s.el?.removeAttribute('data-hold');
        window.clearTimeout(s.startTimer);
        flushStall(s, true);
        Object.assign(s, { player: null, lateMount: null, ready: false, index: -1, st: STATE.UNSTARTED, mid: '', loadStart: -1, broken: false, tries: 0, pos: 0, warm: 'idle', warmTimer: 0, warmAt: 0, visited: false, coverMs: 0, coverEnd: 0, coverTimer: 0, stalls: 0, playedAt: 0, ownPause: false, sentPlayAt: 0, gestureAt: 0, stallAt: 0, stallNote: '', gestureLogged: false, selfPauses: 0, resumeAt: 0, resumeTimer: 0, bytesSeen: 0, bytesAt: 0, cueAt: 0, preloadLogged: false, stillLogged: false, startTimer: 0, startRetried: false, recoveries: 0, recoveredAt: 0 });
        if (s.cover) s.cover.style.visibility = 'hidden';
      }
      // Runde 84: Deck-Modus: das Deck pausiert und versteckt sich, der IFrame bleibt. Zusammenfassung in die Diagnose.
      if (deckForm) {
        const dk = ytDeck();
        dk.leave();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [single, pool.length > 0, ytEpoch]);

  // Netz: offline-Symbol, schlechtes Netz erkennen (offline oder die letzten Starts langsam), YouTube-API nachladen, sobald es wieder geht
  useEffect(() => {
    const check = () => {
      if (!pre) return;
      const poor = pre.poor();
      if (poor === poorRef.current) return;
      poorRef.current = poor;
      diag.current.push(`net poor=${poor}`);
      // Beim Wechsel ins schlechte Netz den Rest umsortieren, höchstens alle 20 s. Der Rückweg ändert nichts (kein Hin und Her).
      // Entscheidung 42: Der laufende Moment und die zwei nächsten bleiben stehen, neu gemischt wird erst ab idx+3 (Issue 9 und 31).
      if (poor && Date.now() - lastReplan.current > 20_000) {
        lastReplan.current = Date.now();
        reorderRef.current(idxRef.current + 3);
      }
    };
    const onNet = () => {
      const on = isOnline();
      setOnline(on);
      netAt.current = Date.now();
      check();
      if (!on) return;
      if (ytStub.current) loadYT().then(() => ytBackRef.current(), () => {});
      // Ein Slot mit Netzfehler läuft sofort an derselben Stelle weiter. Ein Slot, der nur stehen blieb (Puffern), bekommt kurz Zeit und wird dann angestoßen.
      for (const sl of slots.current) if (sl.broken) recoverRef.current(sl, 'online');
      for (const wait of [2000, 8000]) {
        window.setTimeout(() => {
          const cs = current();
          if (!isOnline() || userPaused.current || textRef.current || forYouRef.current || recallRef.current || !queue.current[idxRef.current]) return;
          if (cs.st !== STATE.PLAYING && cs.st !== STATE.ENDED && cs.st !== STATE.PAUSED) recoverRef.current(cs, 'stalled');
        }, wait);
      }
    };
    // Runde 99: das zentrale Netz-Urteil statt der rohen Browser-Ereignisse
    const offNet = onNetChange(onNet);
    // Ein Wechsel zwischen Aufbau und Abo (Netz-Probe) geht nicht verloren
    setOnline(isOnline());
    const off = pre?.subscribe(check);
    check();
    return () => {
      offNet();
      off?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pre]);

  // Runde 46: der Feed verschwindet (Reiterwechsel, Einstellungen): nichts spielt mehr, der Sync wartet nicht auf ihn
  useEffect(() => () => setPlayPhase('idle'), []);
  // Runde 90: Lesen im Text-Reiter (Vordergrund) zählt für den ersten Sync-Upload wie 20 s stabiles Spielen, nach 60 s ist er frei
  const [fgTick, setFgTick] = useState(() => document.visibilityState === 'visible');
  useEffect(() => {
    const on = () => setFgTick(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  useEffect(() => {
    setReading(form === 'text' && active && fgTick && !forYou);
    return () => setReading(false);
  }, [form, active, fgTick, forYou]);

  // Runde 15: Vorrang für den aktiven Stream-Moment, Nachbarn freigeben oder anhalten
  useEffect(() => {
    const t = window.setInterval(() => neighborTickRef.current(), 250);
    return () => window.clearInterval(t);
  }, []);

  // Ende genau bei end (Polling zusätzlich zu endSeconds), Fortschritt, Feed-Zeit
  useEffect(() => {
    let flushed = 0;
    const t = window.setInterval(() => {
      // Runde 18b: Merker "schwaches Netz" (Audio-Deck oder Video) an den Sync melden, nur dann drosselt er Uploads
      setWeakNet(weakNow());
      if (moving()) return;
      const sl = current();
      const p = sl.player;
      const m = queue.current[idxRef.current];
      // Runde 17: Takt des Audio-Decks (läuft-Ableitung, falsches Ende, Schnitt ohne timeupdate, stehende Zeit), nur sichtbar und nur im Audio-Reiter
      if (form === 'audio' && m && audioDeck.exists && audioDeck.holds(keyOf(m)) && !forYouRef.current && !textRef.current && !recallRef.current && !isBackground(document.visibilityState)) {
        audioDeck.heartbeat();
        // Runde 39 (RESCUE_RETRY): das Deck misst die Zeit ohne Ton selbst (Start des Moments, Hintergrund zählt mit). Ab RESCUE_MS geht es auf einen bereiten Moment, auch direkt nach der
        // Rückkehr und unabhängig von sl.broken und Netzwechsel (die setzen waitSince unten zurück, die Schwelle wurde dann nie erreicht).
        if (audioDeck.rescueRetry && !userPaused.current && audioDeck.silentFor() > RESCUE_MS && readyFirst(idxRef.current, 'rescue')) return;
        // Runde 46 (START_RACE): kein Ton seit dem Start und ein Vorrats-Element ist schon bereit: Wechsel sofort, ohne die Wartezeit der Rettung. Der übergangene Moment bleibt ungesehen und kein Skip.
        if (audioDeck.startRace && !userPaused.current && audioDeck.startRacing() && audioDeck.hasReady() && readyFirst(idxRef.current, 'race')) return;
        // Runde 43 (STALL_SWITCH): der Moment spielte schon, seine Zeit steht aber STALL_SWITCH_MS am Stück und ein Element ist bereit: Wechsel darauf, der verlassene Moment bleibt ungesehen, kein Skip.
        // Ohne bereites Element wird weiter gewartet (eine Zeile je Moment).
        if (!userPaused.current && audioDeck.stalledFor() >= STALL_SWITCH_MS) {
          const stalledS = Math.round(audioDeck.stalledFor() / 1000);
          const ok = audioDeck.hasReady() && readyFirst(idxRef.current, 'stall');
          if (ok) {
            audioDeck.stallHandled();
            diag.current.push(`deck: stall switch ${m.id} no progress ${stalledS} s, switched to ${queue.current[idxRef.current]?.id ?? '?'}`);
            return;
          }
          if (!stallWaitNoted.current.has(m.id)) {
            stallWaitNoted.current.add(m.id);
            diag.current.push(`deck: stall ${m.id} no progress ${stalledS} s, no ready element, waiting`);
          }
        }
      }
      if (!p || !sl.ready || !m || forYouRef.current || textRef.current || recallRef.current) {
        // Runde 18: kein Moment mit Player im Blick: nichts lädt, der Sync darf schreiben
        setFeedLoading(false);
        return;
      }
      const c = p.getCurrentTime?.() ?? 0;
      if (measuresWait(m)) measureWait(m.id, sl.st, c);
      // Gesehen: mindestens eine Sekunde gespielt (Entscheidung 45). Im Hintergrund zählt das Ende (finish) oder die Rückkehr.
      if (!isBackground(document.visibilityState) && !seenMarked.current.has(m.id) && played.current.enough(m.id)) {
        seenMarked.current.add(m.id);
        markSeenRef.current(m, 'poll');
      }
      // Laden sichtbar machen, hängende Momente überspringen. Brief 23 (iOS, Variante c): ein YouTube-Moment, der sich selbst angehalten hat,
      // wartet auf den Weiterstart oder auf den Tipp, er zählt nicht als hängend und wird nie übersprungen (gesehen erst nach Max' Wischen).
      // Issue 54: dasselbe für einen YouTube-Moment, der nach dem Start in der Geste nie auf PLAYING kam und die Tippfläche zeigt.
      // Issue 55: in einem anderen Reiter (Settings, Audio) ist der Moment angehalten, nicht hängend. Die Überwachung wartet auf die Rückkehr,
      // sonst sprang sie nach WATCHDOG_MS weiter und spielte den Pool ohne Max durch (jeder Moment ein Sync-Anstoß).
      if (sl.st === STATE.PLAYING || userPaused.current || !activeRef.current || (IOS && sl.selfPauses > 0) || tapRef.current === sl.mid) {
        waitSince.current = 0;
        setLoading(false);
        setFeedLoading(false);
        setNextReady(false);
      } else {
        waitSince.current ||= Date.now();
        // Ohne Netz, mit Netzfehler im Slot oder kurz nach einem Netzwechsel läuft die Hänge-Überwachung nicht: der Moment wartet, er wird nie übersprungen (Issue 9)
        if (!isOnline() || sl.broken || Date.now() - netAt.current < 20_000) waitSince.current = Date.now() - 1000;
        const waited = Date.now() - waitSince.current;
        setLoading(waited > 400);
        // Runde 18: lädt der Moment, startet der Sync keinen Upload (Bandbreite für den Ton)
        setFeedLoading(waited > 400);
        // Brief 12: Daten kommen an? Der Zähler des Players ändert sich nur, wenn Bytes ankommen (progress, Pufferende, geladener Anteil).
        const bytes = p.bytes?.() ?? 0;
        if (bytes !== sl.bytesSeen) {
          sl.bytesSeen = bytes;
          sl.bytesAt = Date.now();
        }
        const hidden = isBackground(document.visibilityState);
        // Runde 8: Rettung nach kaltem Start. Spielt der Moment nach 6 s nicht und steht ein anderer bereit im Vorrat, wechselt die App auf den bereiten.
        // Runde 73: ein angetippter Moment wird nicht gerettet (der Nutzer hat ihn gewählt)
        if (!hidden && tappedMid.current !== sl.mid && waited > RESCUE_MS && readyFirst(idxRef.current, 'rescue')) return;
        // Runde 41 (VIDEO_SWITCH): Video wartet nicht länger als SWITCH_MS auf einen Moment, der kein erstes Bild bekommt. Ist der nächste (oder übernächste) HLS-Moment bereit,
        // wechselt die App auf ihn (ohne Wertung als Skip, der verlassene Moment bleibt ungesehen). Ist keiner bereit, steht eine Zeile in der Diag, und der nächste Nachbar lädt (neighborTick).
        if (!hidden && form !== 'audio' && !m.audio && m.form !== 'text') {
          const waitedSw = Math.min(Date.now() - since.current, Date.now() - visAt.current);
          const readyAt = hlsReadyAt;
          const sw = switchCall({ tapped: tappedMid.current === sl.mid, waitedMs: waitedSw, playedBefore: sl.playedAt > 0, userPaused: userPaused.current, ready1: readyAt(idxRef.current + 1), ready2: readyAt(idxRef.current + 2), stream: streamKind(m) !== 'youtube', reach: reachVia.current, weakNet: poorRef.current || weakNow(), playerError: sl.broken });
          // Runde 84: ein vom Nutzer angesteuerter Moment, der noch lädt, wird nicht ersetzt. Der Ladezustand bleibt, nach USER_LOAD_GRACE_MS steht die Tippfläche (kein Skip).
          if (sw.call === 'hold' && !holdNoted.current.has(m.id)) {
            holdNoted.current.add(m.id);
            // Runde 114: eigene Medien mit Ladezustand und Host (YouTube hat kein Element, dort bleibt die Zeile wie bisher)
            const no = p.netObs?.();
            diag.current.push(`video: no skip while loading ${m.id} via=${reachVia.current} waited=${Math.round(waitedSw)}${no ? ` rs=${no.rs} ns=${no.ns} host=${no.host}` : ''}`);
          }
          if (sw.call === 'tap') {
            showTapMoment(sl.mid || m.id, `video: waiting for tap ${m.id} (slow start)`);
            return;
          }
          if (sw.call === 'go') {
            const to = queue.current[idxRef.current + sw.offset];
            diag.current.push(`video: switch ${m.id} -> ${to.id} after ${waitedSw} ms without first frame (${streamKind(m)}, next+${sw.offset} ready, net ${netType()})`);
            switchTo.current = { id: to.id, at: performance.now(), logged: false };
            silentLeave.current = true;
            autoMove.current = true;
            goTo(idxRef.current + sw.offset);
            return;
          }
          if (sw.call === 'no-ready' && !switchNoted.current.has(m.id)) {
            switchNoted.current.add(m.id);
            const n1 = queue.current[idxRef.current + 1];
            diag.current.push(`video: no ready neighbor after ${Math.round(waitedSw / 100) / 10} s ${m.id} (${streamKind(m)}), next ${n1 ? `${n1.id} ${n1.form === 'text' ? 'text' : HLS.has(n1.videoId) ? (nbr.current.wait.has(slotFor(idxRef.current + 1)) ? 'hls waiting' : 'hls loading') : 'youtube'}` : 'none'}`);
          }
          // Misserfolg des Wechsels: der Zielmoment hat auch nach SWITCH_MS kein Bild
          const st = switchTo.current;
          if (st && !st.logged && st.id === m.id && performance.now() - st.at > SWITCH_MS) {
            st.logged = true;
            diag.current.push(`video: switch target ${m.id} still no frame after ${Math.round((performance.now() - st.at) / 100) / 10} s`);
          }
        }
        // Brief 12: nach 6 s ohne erstes Bild zeigt der Moment sein Standbild mit Hook, darunter die Zeile "Loading" (22E). Der IFrame ist dabei unsichtbar (data-hold).
        if (!hidden && waited > STILL_MS && !sl.stillLogged) {
          sl.stillLogged = true;
          sl.el?.setAttribute('data-hold', '');
          // Runde 13: hat das aktive Audio-Element Daten (readyState 3 oder mehr) und spielt trotzdem nicht, liegt es nicht am Netz
          if (form === 'audio' && audioDeck.holds(keyOf(m)) && audioDeck.readyState() >= 3) {
            diag.current.push(`audio: ready but not playing, showing still ${m.id}, rs=${audioDeck.readyState()} paused=${audioDeck.paused()}`);
          } else {
            diag.current.push(`${m.audio || m.form === 'audio' ? 'audio' : 'video'}: slow net, showing still ${m.id}, net ${netType()}, ${sl.bytesAt ? 'bytes arriving' : 'no bytes yet'}`);
            // Runde 41: Vollbild-Ebenen im Zustand "Standbild bei schwachem Netz" messen (grauer Schleier, Geräteaufnahme 25.11.)
            window.setTimeout(() => auditCovers(`${formRef.current}/still`), 300);
            // Runde 19: Anlass für den Merker "schwaches Netz" im Video-Reiter
            if (!m.audio && m.form !== 'audio' && weakForm.current !== 'audio') markWeakVideo();
          }
        }
        // Runde 15: Erholung. Hängt der aktive Stream-Moment länger als 3 s in waiting, obwohl er schon gespielt hat, hilft die Überwachung einmal behutsam nach
        // (höchstens zweimal je Moment). Sie sitzt hier neben Standbild und Watchdog, kein zweiter Wächter.
        if (!hidden && sl.playedAt > 0 && activeIsStream()) {
          const o = p.hlsObs?.();
          if (o && recoverCall({ playedBefore: true, waitingMs: o.waitingMs, paused: o.paused, done: sl.recoveries, sinceLastMs: sl.recoveredAt ? Date.now() - sl.recoveredAt : Infinity, userPaused: userPaused.current }).call !== 'none' && p.nudge?.()) {
            sl.recoveries++;
            sl.recoveredAt = Date.now();
            diag.current.push(`video: stall recovery #${sl.recoveries} ${m.id} rs=${o.rs} buffered=${o.ahead.toFixed(1)}`);
          }
        }
        // Brief 12: hängt der aktuelle Moment und der nächste hat sein erstes Bild schon, bietet die Statuszeile "Next is ready" an (Tipp oder Wisch), kein Wechsel von selbst
        if (!hidden && waited > STILL_MS && !single) {
          const ns = slotFor(idxRef.current + 1);
          const nm = queue.current[idxRef.current + 1];
          const ready = !!nm && nm.form !== 'text' && ns.mid === nm.id && ns.ready && (ns.warm === 'done' || ns.st === STATE.PAUSED || (ns.st === STATE.CUED && !!ns.player?.isBuffered?.()));
          if (ready !== nextReadyRef.current) {
            nextReadyRef.current = ready;
            setNextReady(ready);
            if (ready) diag.current.push(`video: next ready ${nm.id} while ${m.id} loads`);
          }
        } else if (nextReadyRef.current) {
          nextReadyRef.current = false;
          setNextReady(false);
        }
        // Nur wenn in dieser Sitzung schon etwas lief (sonst blockiert z.B. der Stromsparmodus Autoplay und alles würde übersprungen)
        if (everPlayed.current && c < m.start + 1) {
          // Verdeckt nie überspringen (Brief 14b): tauschen auf ein bereites Element oder stehen bleiben, nächste Prüfung in 12 s
          if (hidden) {
            if (waited > WATCHDOG_HIDDEN_MS) {
              diag.current.push(`watchdog ${m.id} (hidden)`);
              waitSince.current = Date.now();
              hungHiddenRef.current(m);
            }
            return;
          }
          // Brief 12: sichtbar erst nach 25 s, und nur ohne ein einziges Byte in den letzten 25 s. Solange Bytes ankommen: Standbild, "Loading", kein Skip.
          const sinceBytes = sl.bytesAt ? Date.now() - sl.bytesAt : waited;
          if (waited > WATCHDOG_MS && sinceBytes > WATCHDOG_MS) {
            // Runde 7: ein Audio-Moment, dessen Element Daten hat, hängt nicht am Netz, ihm fehlt nur der Start. Tippfläche statt Überspringen.
            if (form === 'audio' && audioDeck.readyState() >= 2) {
              diag.current.push(`audio: needs tap ${m.id} (no start, rs ${audioDeck.readyState()})`);
              showTapMoment(sl.mid || m.id, null);
              return;
            }
            diag.current.push(`${m.audio || form === 'audio' ? 'audio' : 'video'}: gave up ${m.id} after ${Math.round(waited / 1000)} s, ${sl.bytesAt ? 'no new bytes' : 'no bytes'}`);
            diag.current.push(`watchdog ${m.id}`);
            // Nie als gesehen: der Moment bekommt nur die Sitzungs-Sperre und kommt wieder, sobald er lädt (Entscheidung 45)
            blockAfterLoadError(m, 'watchdog');
            noteUnplayed(m, false);
            waitSince.current = 0;
            autoMove.current = true;
            goTo(idxRef.current + 1);
            return;
          }
        }
      }
      // Eine Stelle vor dem Start des Moments ist eine Quelle, die gerade neu lädt: Untertitel und Fortschritt bleiben, wie sie waren
      if ((sl.st === STATE.PLAYING || sl.st === STATE.PAUSED) && c >= m.start - 0.5) {
        if (sl.st === STATE.PLAYING) sl.pos = c;
        setProgress(Math.min(1, Math.max(0, (c - m.start) / (m.end - m.start))));
        // Untertitel kommen aus der Uhr (rAF-Schleife unten). Die Abfrage misst nur nach, das ist für YouTube die einzige Quelle.
        // Audio-Reiter: nur das Deck misst (Elementzeit und echtes playbackRate, siehe onTime). Eine zweite Quelle mit dem Tempo der App würde beim Tempowechsel gegenhalten (Issue 15).
        if (!(form === 'audio' && audioDeck.holds(keyOf(m)))) clock.current.sample(c, performance.now(), clampRate(rateRef.current), sl.st === STATE.PLAYING);
      }
      ytRebuildRef.current();
      // Im Hintergrund wechselt im Audio-Reiter das Audio-Element selbst am Ende. Die Abfrage (gedrosselt) greift nur noch als Netz, wenn der Wechsel ausblieb.
      const deckBg = form === 'audio' && isBackground(document.visibilityState);
      if (sl.st === STATE.PLAYING && c >= (deckBg ? m.end + 0.5 : m.end - END_GUARD)) finish();
      if (sl.st === STATE.PLAYING && document.visibilityState === 'visible') {
        feedMs.current += POLL_MS;
        if (feedMs.current - flushed >= 10_000) {
          const add = feedMs.current - flushed;
          flushed = feedMs.current;
          update((s) => ({ ...s, feedTime: { ...s.feedTime, [today]: (s.feedTime[today] ?? 0) + add } }));
        }
      }
    }, POLL_MS);
    return () => {
      window.clearInterval(t);
      setFeedLoading(false);
      setWeakNet(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finish, today]);

  // Untertitel: Cue-Auswahl nur aus der Zeit des Elements, das Ton ausgibt (timeupdate-Messung plus Weiterrechnen mit playbackRate pro Bild), nie aus Date.now
  useEffect(() => {
    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      if (textRef.current || forYouRef.current || recallRef.current || moving()) return;
      const sl = current();
      const m = queue.current[idxRef.current];
      if (!m?.cues || !sl.player || !sl.ready || !clock.current.seen) return;
      if (sl.st !== STATE.PLAYING && sl.st !== STATE.PAUSED) return;
      const t = clock.current.now(performance.now());
      // Eine Stelle vor dem Start des Moments ist eine Quelle, die gerade neu lädt: Untertitel bleiben, wie sie waren
      if (t < m.start - 0.5) return;
      const i = cueIndexAt(m.cues, t - m.start);
      if (i === shownCue.current) return;
      shownCue.current = i;
      setCaption(i >= 0 ? m.cues[i][1] : '');
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!active) current().player?.pauseVideo();
    else if (!userPaused.current && !forYouRef.current && !textRef.current && !recallRef.current) current().player?.playVideo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  useEffect(() => onPausedChange(paused), [paused, onPausedChange]);
  // Offline Stufe 1: ein Neuladen nach einem Update wartet, solange der Player läuft (ein YouTube-IFrame ist von außen nicht zu sehen)
  const playingRef = useRef<() => boolean>(() => false);
  playingRef.current = () => {
    const st = current().st;
    return st === STATE.PLAYING || (st === STATE.BUFFERING && !userPaused.current);
  };
  useEffect(() => setPlayingProbe(() => playingRef.current()), []);

  // Formwechsel: Text hält den Player an, Video und Audio spielen weiter
  useEffect(() => {
    const p = current().player;
    if (form === 'text') {
      p?.pauseVideo();
      setCaption('');
      checkTextEnd();
    } else if (active && !userPaused.current && !forYouRef.current) {
      p?.playVideo();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form]);

  /** Textmodus: gesehen erst, wenn das Ende des Textes sichtbar ist */
  const markTextSeen = () => {
    if (textSeen.current === idxRef.current) return;
    textEnd.current = idxRef.current;
    bookText();
  };
  /** Runde 89: gebucht wird, wenn das Ende sichtbar war UND der Text TEXT_SEEN_MS im Vordergrund offen war (Messung der Lesezeit, ReadClock). */
  const bookText = (m: Moment | undefined = queue.current[idxRef.current], i = idxRef.current) => {
    if (!m || !textRef.current || textSeen.current === i || textEnd.current !== i) return;
    if (readClk.current.ms(m.id, Date.now()) < TEXT_SEEN_MS) return;
    textSeen.current = i;
    markSeen(m, 'text');
  };
  const checkTextEnd = () => {
    const el = textBox.current;
    if (!textRef.current || !el || textSeen.current === idxRef.current) return;
    // Handy: der Text steht auf einem Bildschirm. Das Ende ist sichtbar, wenn nichts gekürzt wurde, sonst erst am Ende des Blatts mit dem ganzen Text (Tipp auf den Text).
    // Desktop: der Text scrollt, gesehen am Ende des Scrollwegs.
    if (deskRef.current || phoneRef.current ? textEndReached(el.scrollTop, el.clientHeight, el.scrollHeight) : !truncRef.current) markTextSeen();
  };
  // Runde 89, Auflage des Prüfers: der Takt prüft auch das Textende neu (Layout kann sich ohne Scroll-Ereignis ändern: Schrift kommt nach, Stufe wechselt)
  bookTextRef.current = () => {
    checkTextEnd();
    bookText();
  };
  useEffect(() => {
    if (form !== 'text') return;
    const t = window.setTimeout(checkTextEnd, 50);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, form]);

  const setForm = (f: Form, via: 'tap' | 'swipe' | 'key' = 'tap', mouse = false) => {
    // Runde 74a: Herkunft des Wechsels ins Protokoll, rein diagnostisch (Tipp, Wisch oder Taste)
    if (f !== form) diag.current.push(`ui: tab switch ${form} to ${f} via ${via}`);
    // Der Tipp auf den Reiter ist die Geste, die das Audio-Element für späteres play() ohne Geste freischaltet (Hintergrund, Sperrbildschirm)
    // Runde 76: mouse (Wisch mit der Maus): ein Mausdruck ist am Desktop eine Aktivierung, das Deck bekommt wie vor Runde 76 'click', das Protokoll meldet weiter via swipe.
    // Runde 76: ein Wisch ist auf iOS keine Aktivierung. Er gibt dem Deck keine vor ('swipe'): ohne früher angenommenen Start wartet es mit der Tippfläche, statt ein play() zu versuchen, das iOS ablehnen muss. Die Taste ist ein keydown (aktivierend).
    // Runde 81: dasselbe für den Video-Reiter (videoActivation.ts): ein Wisch (Touch) auf iOS gibt keine Aktivierung, der aktuelle Moment wartet dort auf den Tipp
    markEntry(f, via, { mouse, ios: IOS });
    if (f === 'audio') audioDeck.unlock(via === 'swipe' && !mouse ? 'swipe' : via === 'key' ? 'keydown' : 'click');
    update((s) => ({ ...s, settings: { ...s.settings, form: f } }));
  };
  // Text: Wischen wechselt erst am Textende (oben am Anfang zurück), sonst scrollt der Text
  const tt = useRef({ x: 0, y: 0, top: false, end: false });

  // ---- Gesten ----
  const g = useRef({ x: 0, y: 0, t: 0, moved: false, axis: '' as '' | 'v' | 'h', base: 0, h: 0, long: 0, fired: false, tap: 0, lastUp: 0, dx: 0, dy: 0 });
  // ---- Wischübergang (Auftrag Max 29.10.2026) ----
  // Der Moment folgt dem Finger 1:1. Beim Loslassen entscheiden Strecke (25 Prozent der Höhe) und Tempo (0,4 px/ms), der Rest ist eine Feder mit
  // Geschwindigkeitsübernahme. Am Anfang und Ende des Feeds Gummiband. Animiert wird nur transform. Player-Arbeit (goTo: laden, cue, Vorladen)
  // läuft erst, wenn die Feder zur Ruhe kam, nie währenddessen.
  // Runde 89 (nur Handy-Ansicht im Hochformat): kein Tempo-Federn mehr. Die Karte folgt dem Finger 1:1 (Gummiband 0,35), beim Loslassen entscheiden 22 Prozent Strecke oder 0,45 px/ms
  // (Tempo aus den letzten 80 ms), die Schlussbewegung ist eine CSS-transition nur auf transform (seit Runde 90 per element.animate, Dauer aus glidePlan: 90 bis 140 ms, kürzer bei schnellem Finger). Die Vorschau der Nachbarkarte (.ph-ghost)
  // liegt in .vui, bewegt sich mit der Ebene und ändert nichts je Bild (keine Deckkraft, kein Versatz). goTo läuft erst nach transitionend (oder nach Dauer plus GLIDE_SAFETY_MS).
  const paint = (y: number) => {
    mot.current.y = y;
    const t = y || moving() ? `translate3d(0, ${y}px, 0)` : '';
    if (stageEl.current) stageEl.current.style.transform = t;
    if (uiEl.current) uiEl.current.style.transform = t;
    if (textWrapEl.current) textWrapEl.current.style.transform = t;
  };
  /** Ebenen nur bewegen, solange gewischt wird (will-change per Attribut, siehe index.css) */
  const setMoving = (on: boolean) => {
    if (on) dragEl.current?.setAttribute('data-moving', '');
    else dragEl.current?.removeAttribute('data-moving');
  };
  const stopMotion = () => {
    // Runde 89: eine laufende Schlussbewegung (transition) bleibt an der gezeigten Stelle stehen
    mot.current.stop?.();
    mot.current.stop = null;
    // Runde 89b: fängt der Finger die Karte, bleibt die alte Farbwelt (die Leisten laufen zurück)
    mot.current.undoWorld?.();
    mot.current.undoWorld = null;
    if (mot.current.raf > 0) window.cancelAnimationFrame(mot.current.raf);
    mot.current.raf = 0;
  };
  /**
   * Runde 89b: steht der Wechsel fest (Loslassen), wechselt die Farbwelt der festen Teile (Reiterleiste, untere Leiste, Fläche hinter der Statusleiste) sofort auf die der ankommenden Karte,
   * (Runde 90: die Variablen springen, die festen Teile blenden mit eigenen Übergängen, siehe phone.css). Die Karten selbst tragen ihre eigene Welt (data-world) und ändern sich nie. Bricht der Finger die Bewegung ab, kommt die alte Welt zurück.
   */
  const worldToward = (dir: 1 | -1) => {
    const feed = dragEl.current;
    const nb = queue.current[idxRef.current + dir];
    if (!feed || !nb || (nb.form === 'text' && form !== 'text') || feed.hasAttribute('data-recall')) return;
    const from = feed.getAttribute('data-area');
    if (!from || from === nb.area) return;
    feed.setAttribute('data-area', nb.area);
    mot.current.undoWorld = () => feed.setAttribute('data-area', from);
  };
  const canNext = () => idxRef.current < queue.current.length;
  const canPrev = () => idxRef.current > 0;
  /** Ruhe: Bühne auf 0, Ebenen frei geben, aufgeschobene Arbeit nachholen */
  const endMotion = () => {
    mot.current.busy = false;
    paint(0);
    setMoving(false);
    flushDeferred();
  };
  const flushDeferred = () => {
    saveGate.busy = false;
    if (pendingRender.current) {
      pendingRender.current = false;
      rerender();
    }
  };
  const springTo = (target: number, v0: number, sp: Spring, onEnd: () => void) => {
    stopMotion();
    mot.current.busy = true;
    saveGate.busy = true;
    let st: SpringState = { x: mot.current.y - target, v: v0 };
    let last = performance.now();
    const frame = (now: number) => {
      st = stepSpring(st, (now - last) / 1000, sp);
      last = now;
      if (atRest(st)) {
        mot.current.raf = 0;
        paint(target);
        onEnd();
        return;
      }
      paint(target + st.x);
      mot.current.raf = window.requestAnimationFrame(frame);
    };
    mot.current.raf = window.requestAnimationFrame(frame);
  };
  /**
   * Runde 90: Schlussbewegung der Handy-Ansicht. Bühne und Ebene fahren mit element.animate auf transform (Compositor, kein Eingriff pro Bild im Hauptthread).
   * Die Stützpunkte kommen aus einer Kurve (swipeMotion.ts), deren Starttempo gleich dem Tempo des Fingers ist und die mit Tempo 0 endet: kein Ruck beim Loslassen, kein Überschwingen.
   * Die Animation startet mit der gezeigten Lage (Offset 0 gleich from), darum braucht es keinen Style-Flush. v in px/ms, negativ nach oben.
   * Ende: finish der Bühnen-Animation oder nach Dauer plus GLIDE_SAFETY_MS. Reduzierte Bewegung: Dauer 0, direkter Wechsel.
   */
  const glideTo = (target: number, v: number, onEnd: () => void, onPlan?: () => void) => {
    stopMotion();
    const els = [stageEl.current, uiEl.current, textWrapEl.current].filter((e): e is HTMLDivElement => !!e);
    const from = mot.current.y;
    const rest = Math.abs(target - from);
    const toward = Math.max(0, target < from ? -v : v);
    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const plan = els.length && typeof els[0].animate === 'function' ? glidePlan(rest, toward, reduced) : { duration: 0, k: 0 };
    mot.current.busy = true;
    saveGate.busy = true;
    {
      const si = swipeInfo.current;
      const now = performance.now();
      si.on = plan.duration > 0;
      si.release = now;
      si.glideEnd = now + plan.duration;
      si.finger = toward;
      si.start = rest > 0 && plan.duration > 0 ? (plan.k * rest) / plan.duration : 0;
      si.dur = plan.duration;
    }
    onPlan?.();
    if (plan.duration <= 0) {
      paint(target);
      onEnd();
      return;
    }
    const frames = glideFrames(from, target, plan).map((f) => ({ offset: f.offset, transform: `translate3d(0, ${f.y}px, 0)` }));
    let finished = false;
    let timer = 0;
    let anims: Animation[] = [];
    const clear = () => {
      window.clearTimeout(timer);
      for (const a of anims) a.cancel();
    };
    const end = () => {
      if (finished) return;
      finished = true;
      mot.current.raf = 0;
      mot.current.stop = null;
      // erst die Endlage als Stil setzen, dann die Animationen entfernen (kein Bild ohne Transform)
      paint(target);
      clear();
      onEnd();
    };
    // Der Finger fängt die Karte: an der gezeigten Stelle einfrieren (erst lesen, dann die Animation entfernen)
    mot.current.stop = () => {
      if (finished) return;
      finished = true;
      const m = new DOMMatrixReadOnly(getComputedStyle(els[0]).transform);
      mot.current.raf = 0;
      paint(m.m42);
      clear();
    };
    mot.current.raf = -1;
    anims = els.map((e) => e.animate(frames, { duration: plan.duration, easing: 'linear', fill: 'forwards' }));
    anims[0].onfinish = end;
    timer = window.setTimeout(end, plan.duration + GLIDE_SAFETY_MS);
  };
  /** Seite wechseln (dir 1 nach oben, -1 nach unten) oder zurückfedern (0). v in px/ms, negativ nach oben. */
  const settle = (dir: 1 | -1 | 0, v: number) => {
    const H = g.current.h || dragEl.current?.clientHeight || window.innerHeight;
    const onBack = () => {
      endMotion();
      endMeter(true);
    };
    const onCommit = () => {
      const next = idxRef.current + dir;
      // Erst jetzt die Arbeit: Player laden, Nachbarn vorladen, Zustand schreiben. Die Bühne bleibt bis zur neuen Zeichnung am Ziel stehen.
      commitSwipe.current = true;
      // Runde 94: die Nachbarkarte stand schon als fertige Vorschau (Handy, Text-Reiter), das Einsetzen blendet nichts mehr ein
      previewCommitId.current = phoneRef.current ? (queue.current[next]?.id ?? null) : null;
      try {
        goTo(next);
      } finally {
        commitSwipe.current = false;
      }
      if (idxRef.current !== next) {
        // goTo hat abgelehnt (Ende der Liste): Bühne und Farbwelt zurück
        mot.current.undoWorld?.();
        mot.current.undoWorld = null;
        previewCommitId.current = null;
        endMotion();
      } else {
        // Auflage des Prüfers: goTo kann den Nachfolger getauscht haben (pruneBad, readyFirst). React schreibt data-area nur bei geändertem Wert, darum hier auf den Moment stellen, der wirklich steht.
        const undo = mot.current.undoWorld;
        mot.current.undoWorld = null;
        const nm = queue.current[next];
        if (undo && nm && (nm.form !== 'text' || form === 'text')) dragEl.current?.setAttribute('data-area', nm.area);
      }
      endMeter(true);
    };
    if (dir === 0) {
      // Brief 23 (iOS): ein im Wisch-Handler gestarteter Nachbar bleibt nicht laufen, wenn die Seite zurückfedert
      undoGesturePlay();
      if (phoneRef.current) return glideTo(0, v, onBack);
      // Mac und Querformat federn wie vor Runde 83
      springTo(0, v * 1000, SPRING_BACK_WIDE, onBack);
      return;
    }
    const target = -dir * H;
    if (phoneRef.current) return glideTo(target, v, onCommit, () => worldToward(dir));
    springTo(target, commitVelocity(mot.current.y - target, v * 1000, SPRING_COMMIT_WIDE), SPRING_COMMIT_WIDE, onCommit);
  };
  /** Wechsel ohne Finger (Moment zu Ende, Rückmeldung, For-you-Karte): mit derselben Feder, aus der Ruhe. Desktop, Text, Einzelplayer und reduzierte Bewegung wechseln sofort. */
  const navigate = (next: number) => {
    const cur = idxRef.current;
    const dir = next - cur;
    const still = !deskRef.current && !single && !textRef.current && !moving() && !(typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (!still || (dir !== 1 && dir !== -1)) return goTo(next);
    ensureQueue(cur + 5);
    if (dir === 1 ? cur >= queue.current.length : cur <= 0) return goTo(next);
    g.current.h = dragEl.current?.clientHeight || window.innerHeight;
    startMeter();
    settle(dir, 0);
  };
  navRef.current = navigate;

  // Messung: verlorene Frames von Aufsetzen bis 600 ms nach dem Loslassen (gleiches Fenster wie tests/e2e/swipe.mjs)
  // Runde 95: die rAF-Schleife misst nur den Hauptfaden. Die Schlussbewegung der Handy-Ansicht fährt per element.animate im Compositor (Kennung " c" in der Zeile),
  // verlorene Frames in der Fahrt heißen dort nicht, dass die Karte sichtbar ruckelt.
  const startMeter = () => {
    const m = meter.current;
    window.clearTimeout(m.tail);
    setMoving(true);
    if (m.on) return;
    m.on = true;
    m.last = 0;
    m.deltas = [];
    m.ts = [];
    swipeInfo.current.on = false;
    const loop = (t: number) => {
      if (!m.on) return;
      if (m.last) m.deltas.push(t - m.last);
      m.ts.push(t);
      m.last = t;
      m.raf = window.requestAnimationFrame(loop);
    };
    m.raf = window.requestAnimationFrame(loop);
  };
  const stopMeter = (keep: boolean) => {
    const m = meter.current;
    window.clearTimeout(m.tail);
    if (!dragging.current && !mot.current.busy) {
      setMoving(false);
      if (mot.current.y === 0) paint(0);
    }
    if (!m.on) return;
    m.on = false;
    window.cancelAnimationFrame(m.raf);
    // Hängt die Seite im Hintergrund (ein Abstand über 1 s), zählt die Messung nicht
    if (!keep || m.deltas.length < 10 || m.deltas.some((d) => d > 1000)) return;
    const sample = frameSample(m.deltas, Date.now());
    const si = swipeInfo.current;
    if (si.on && phoneRef.current) {
      si.on = false;
      si.n += 1;
      if (swipeLogged(si.n)) diag.current.push(swipeLine({ tab: formRef.current, ts: m.ts, release: si.release, glideEnd: si.glideEnd, finger: si.finger, start: si.start, dur: si.dur, compositor: true }));
    }
    later(() => updateRef.current((x) => ({ ...x, swipeFrames: addFrames(x.swipeFrames, sample) })));
  };
  const endMeter = (keep: boolean) => {
    window.clearTimeout(meter.current.tail);
    meter.current.tail = window.setTimeout(() => stopMeter(keep), 600);
  };

  const togglePlay = () => {
    if (textRef.current) return;
    const p = current().player;
    if (!p) return;
    if (!soundOn.current) {
      soundOn.current = true;
      unlockLevel();
      for (const s of slots.current) s.player?.unMute();
      p.playVideo();
      userPaused.current = false;
      setPaused(false);
      syncHint();
      return;
    }
    if (current().st === STATE.PLAYING) {
      p.pauseVideo();
      userPaused.current = true;
      setPaused(true);
    } else if (nextReadyRef.current && form === 'video' && !userPaused.current) {
      // Brief 12: der Moment hängt, der nächste ist bereit, der Tipp geht weiter (der hängende bleibt ungesehen, Entscheidung 45)
      const cm = queue.current[idxRef.current];
      diag.current.push(`video: tap on next ready, leaving ${cm?.id ?? '?'}`);
      goTo(idxRef.current + 1);
    } else {
      p.playVideo();
      userPaused.current = false;
      setPaused(false);
    }
  };

  const confirm = (name: string) => {
    setPulse(name);
    window.clearTimeout(pulseTimer.current);
    pulseTimer.current = window.setTimeout(() => setPulse(''), CONFIRM_MS);
  };

  /** Tipp bis Füllung: vom Ereignis bis zum ersten Bild nach dem Umschalten, Anzeige in Settings unter Player */
  const recordTap = (t0: number) =>
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const ms = Math.max(0, Math.round(performance.now() - t0));
        update((s) => ({ ...s, tapMs: addTap(s.tapMs, { ms, at: Date.now() }) }));
      }),
    );

  const showHeart = (x: number, y: number) => {
    window.clearTimeout(heartTimer.current);
    setHeart({ x, y, k: Date.now() });
    heartTimer.current = window.setTimeout(() => setHeart(null), HEART_MS);
  };

  /** More like this: Doppeltipp (Herz an der Tippstelle) und Knopf haben dieselbe Wirkung. Der Knopf schaltet um. */
  const like = (via: 'double' | 'button', at?: { x: number; y: number }) => {
    const m = queue.current[idxRef.current];
    if (!m) return;
    const was = !!stateRef.current.momentLiked?.[m.id];
    const on = nextLiked(was, via);
    if (at) showHeart(at.x, at.y);
    if (on === was) return;
    navigator.vibrate?.(on ? 15 : 8);
    update((s) => {
      const liked = { ...(s.momentLiked ?? {}) };
      if (on) liked[m.id] = Date.now();
      else delete liked[m.id];
      return { ...s, momentLiked: liked, momentWeights: signal(s.momentWeights, m, on ? SIGNAL.more : 1 / SIGNAL.more, clockNow().getTime()) };
    });
    if (on) log(m, { feedback: 'mehr' });
  };
  const likeAt = (clientX: number, clientY: number) => {
    const r = dragEl.current?.getBoundingClientRect();
    like('double', { x: clientX - (r?.left ?? 0), y: clientY - (r?.top ?? 0) });
  };

  /** Save nur über die Spalte. Der Knopf füllt sich, ein zweiter Tipp nimmt zurück. */
  const toggleSave = () => {
    const m = queue.current[idxRef.current];
    if (!m) return;
    navigator.vibrate?.(10);
    if (!stateRef.current.savedMoments[m.id]) {
      update((s) => bumpCell({ ...s, savedMoments: { ...s.savedMoments, [m.id]: newSaved(m, new Date().toISOString()) }, momentWeights: signal(s.momentWeights, m, SIGNAL.save, clockNow().getTime()) }, today, hourKey(clockNow()), m, 'saves'));
      return;
    }
    update((s) => {
      const x = { ...s.savedMoments };
      delete x[m.id];
      return { ...s, savedMoments: x };
    });
  };

  /**
   * Zurück auf Sperrbildschirm und Medientasten im Audio-Reiter (Entscheidung 24): Save (nie Rücknahme), Titel 2 s "Saved · Hook", kurzer Ton.
   * Ein zweiter Druck binnen 1,5 s ist More like this. Der Ton läuft über den Web-Audio-Kontext des Decks, ohne Kontext bleibt er aus.
   */
  lockPrevRef.current = () => {
    const m = queue.current[idxRef.current];
    if (!m) return;
    const now = Date.now();
    const kind = previousPress(now, lastBack.current);
    lastBack.current = now;
    let title = savedTitle(m.hook);
    if (kind === 'more') {
      like('double');
      title = `More like this · ${m.hook}`;
    } else if (!stateRef.current.savedMoments[m.id]) toggleSave();
    diag.current.push(`lock: back ${kind} ${m.id} tone=${beep(kind === 'more' ? 1175 : 880)}`);
    try {
      if ('mediaSession' in navigator && typeof MediaMetadata !== 'undefined') navigator.mediaSession.metadata = new MediaMetadata({ ...lockMeta(m, import.meta.env.BASE_URL, location.origin), title });
      window.setTimeout(() => {
        if (msOnRef.current) setMeta(queue.current[idxRef.current]);
      }, SAVED_TITLE_MS);
    } catch {
      /* Anzeige nicht möglich */
    }
  };

  /** Log-Eintrag je Effekt (Wochenrückblick zählt schwach und falsch) */
  const FEEDBACK_OF: Record<Effect, Feedback | null> = { known: 'kenne', wrong: 'falsch', notForMe: 'schwach', weak: 'schwach', mute: null };

  /**
   * Rückmeldung: ein Tipp auf einen Chip speichert und lernt sofort lokal (learn.ts). Das Blatt bleibt kurz offen und zeigt eine
   * Bestätigungszeile ("Less Barbell Medicine"), dann schließt es und der Feed geht zum nächsten Moment. Done speichert nur den Text
   * und schließt sofort. Es gibt keinen Netzwerkaufruf und keinen Send-Knopf.
   */
  const saveNote = (m: Moment, chip: Chip | null, text: string) => {
    const entry = makeEntry({ id: m.id, hook: m.hook, tab: FORM_LABEL[form], commit: __APP_COMMIT__ }, chip ? [chip] : [], text, Date.now());
    if (!chip) {
      setNote(null);
      if (!entry) return;
      navigator.vibrate?.(10);
      update((s) => ({ ...s, feedbackNotes: [...(s.feedbackNotes ?? []), entry] }));
      if (m === queue.current[idxRef.current]) navRef.current(idxRef.current + 1);
      return;
    }
    // Zweiter Tipp während die Bestätigung steht: nichts doppelt lernen
    if (confirmRef.current || !entry) return;
    navigator.vibrate?.(15);
    const fx = chipEffect(chip);
    const at = clockNow().getTime();
    // Entscheidung 38: jede Rückmeldung wirkt auf die kleinste Einheit, die sie erklärt (learn.ts). Known und Not for me werfen den Moment weg.
    update((s) => {
      const r = fx ? applyEffect({ weights: s.momentWeights, taps: s.tapLog ?? {} }, fx, m, at) : null;
      const next: AppState = { ...s, feedbackNotes: [...(s.feedbackNotes ?? []), entry], ...(r ? { momentWeights: r.weights, tapLog: r.taps } : {}) };
      return fx === 'known' || fx === 'notForMe' ? markRejected(next, m.id, at) : next;
    });
    if (fx && FEEDBACK_OF[fx]) log(m, { feedback: FEEDBACK_OF[fx]! });
    // Zahl der Momente, die mit dem Sprecher wegfallen (noch nicht gesehen, nicht abgelehnt), für die Bestätigungszeile
    const mutedCount = fx === 'mute' ? pool.filter((x) => x.channel === m.channel && !stateRef.current.momentSeen[x.id]).length : undefined;
    if (fx === 'mute') muteChannel(m);
    if (fx === 'notForMe') dropEpisode(m);
    setConfirm(confirmLine(fx, m, mutedCount));
    setUndo(fx === 'mute' ? m.channel : null);
    confirmRef.current = true;
    const done = () => {
      window.clearTimeout(confirmTimer.current);
      if (!confirmRef.current) return;
      confirmRef.current = false;
      setConfirm(null);
      setNote(null);
      if (m === queue.current[idxRef.current]) {
        silentLeave.current = true;
        navRef.current(idxRef.current + 1);
        window.setTimeout(() => { silentLeave.current = false; }, 1500);
      }
    };
    confirmDone.current = done;
    confirmTimer.current = window.setTimeout(done, fx === 'mute' ? MUTE_UNDO_MS : CONFIRM_SHEET_MS);
  };

  /** Mute speaker rückgängig (Entscheidung 38 e): der Sprecher ist wieder zugelassen, der Feed bleibt auf dem Moment */
  const undoMute = () => {
    const ch = undoChannel;
    if (!ch || !confirmRef.current) return;
    window.clearTimeout(confirmTimer.current);
    update((s) => {
      const x = { ...s.mutedChannels };
      delete x[ch];
      return { ...s, mutedChannels: x };
    });
    stateRef.current = { ...stateRef.current, mutedChannels: Object.fromEntries(Object.entries(stateRef.current.mutedChannels).filter(([k]) => k !== ch)) };
    confirmRef.current = false;
    setConfirm(null);
    setUndo(null);
    setNote(null);
  };

  /**
   * Source oder Topic (Entscheidung 20): Wert aus dem Textfeld wird eine Notiz mit Präfix "source:" bzw. "topic:", ohne Chip-Wirkung auf die Gewichte.
   * Das Blatt zeigt die Bestätigungszeile wie bei den anderen Chips und schließt dann. Der Feed bleibt auf dem Moment, die Notiz beurteilt ihn nicht.
   */
  const saveInput = (m: Moment, chip: InputChip, value: string) => {
    if (confirmRef.current) return;
    const entry = makeInputEntry({ id: m.id, hook: m.hook, tab: FORM_LABEL[form], commit: __APP_COMMIT__ }, chip, value, Date.now());
    if (!entry) return;
    navigator.vibrate?.(15);
    update((s) => ({ ...s, feedbackNotes: [...(s.feedbackNotes ?? []), entry] }));
    setConfirm(inputConfirm(chip));
    confirmRef.current = true;
    const done = () => {
      window.clearTimeout(confirmTimer.current);
      if (!confirmRef.current) return;
      confirmRef.current = false;
      setConfirm(null);
      setNote(null);
    };
    confirmDone.current = done;
    confirmTimer.current = window.setTimeout(done, CONFIRM_SHEET_MS);
  };

  /**
   * Share (Brief 05, Entscheidung 27): ein Tipp öffnet das Blatt mit Hook, Kanal und Link, der zweite ruft das Teilen des Systems.
   * Text in der Sprache des Tracks, Link zur öffentlichen Clip-Seite unter dem Basis-Pfad dieser App (Vorschau bleibt Vorschau). Ohne navigator.share: Zwischenablage mit Toast "Copied".
   */
  const openShare = () => {
    const m = queue.current[idxRef.current];
    if (!m || forYouRef.current || recallRef.current || noteRef.current) return;
    if (!payloadOf(m)) return show('Nothing to share');
    navigator.vibrate?.(10);
    setShare(m);
  };
  // Issue 52: der Link wird komprimiert (CompressionStream, asynchron), darum entsteht das Bündel im Effekt. Das Blatt erscheint, sobald der Link da ist.
  const [shareBundle, setShareBundle] = useState<ShareBundle | null>(null);
  useEffect(() => {
    let on = true;
    if (!share) {
      setShareBundle(null);
      return;
    }
    void shareOf(share, location.origin, import.meta.env.BASE_URL).then((b) => {
      if (on) setShareBundle(b);
    });
    return () => {
      on = false;
    };
  }, [share]);
  const copyShare = async () => {
    if (!shareBundle) return;
    try {
      await navigator.clipboard.writeText(shareBundle.textPlain);
      show('Copied');
      setShare(null);
    } catch {
      show('Copy failed');
    }
  };
  /** Runde 90: Hinweis im Teilen-Blatt, nachdem die Nachricht mit Link in der Zwischenablage liegt */
  const [shareHint, setShareHint] = useState('');
  useEffect(() => setShareHint(''), [share]);
  const systemShare = async () => {
    if (!shareBundle) return;
    if (typeof navigator.share !== 'function') return copyShare();
    // Runde 90: WhatsApp (iPhone) verwirft bei einer geteilten Datei den Text. Darum liegt die Nachricht mit Link zusätzlich in der Zwischenablage, im selben Tipp und vor navigator.share
    // (der Aufruf beginnt synchron, die Geste bleibt für das Teilen erhalten). Ein Fehler dabei verhindert das Teilen nie.
    try {
      void navigator.clipboard
        .writeText(shareClipboardText(shareBundle))
        .then(() => setShareHint('Link copied. Paste it as the caption.'))
        .catch(() => {});
    } catch {
      /* ohne Zwischenablage: nur teilen */
    }
    try {
      await navigator.share(shareData(shareBundle));
      setShare(null);
    } catch (e) {
      // Abbruch durch den Nutzer ist kein Fehler, alles andere fällt auf die Zwischenablage zurück
      if ((e as { name?: string })?.name !== 'AbortError') await copyShare();
    }
  };
  /** Runde 90: "Share link", nur Text mit Link (kein Bild), navigator.share({ title, text, url }) */
  const shareLink = async () => {
    if (!shareBundle) return;
    if (typeof navigator.share !== 'function') return copyShare();
    try {
      await navigator.share(shareLinkData(shareBundle));
      setShare(null);
    } catch (e) {
      if ((e as { name?: string })?.name !== 'AbortError') await copyShare();
    }
  };

  /** Blatt schließen (Tipp daneben, Esc): während die Bestätigung steht, geht der Feed trotzdem weiter */
  const cancelNote = () => {
    if (confirmRef.current) confirmDone.current();
    else setNote(null);
  };

  /**
   * Ein Tipp öffnet ein vorausgefülltes Issue in core-content. Zuerst das Sammel-Issue der normalen Rückmeldungen, danach je Source oder Topic ein eigenes Issue
   * (Label source bzw. topic). Die Zeile "N notes, send?" bleibt stehen, bis alles gesendet ist, denn der Browser öffnet pro Tipp nur ein Fenster.
   */
  const sendNotes = () => {
    const b = nextIssue(unsent(stateRef.current.feedbackNotes), today);
    if (!b) return;
    window.open(b.url, '_blank', 'noopener');
    update((s) => ({ ...s, feedbackNotes: markSent(s.feedbackNotes, b.keys, Date.now()) }));
  };

  /** Sprecher stumm: ab sofort nie mehr in der Warteschlange. Der Feed geht erst nach der Bestätigungszeile weiter (saveNote). */
  const muteChannel = (m: Moment) => {
    update((s) => ({ ...s, mutedChannels: { ...s.mutedChannels, [m.channel]: m.channel } }));
    stateRef.current = { ...stateRef.current, mutedChannels: { ...stateRef.current.mutedChannels, [m.channel]: m.channel } };
    const keep = queue.current.slice(0, idxRef.current + 1);
    queue.current = [...keep, ...queue.current.slice(idxRef.current + 1).filter((x) => x.channel !== m.channel)];
    for (const sl of slots.current) if (sl.index > idxRef.current) sl.index = -1;
  };

  /** Not for me: Momente derselben Folge fliegen sofort aus der tiefen Warteschlange, sonst hätte die Wertung viele Wischer lang keine Wirkung. Das Thema bleibt (Entscheidung 38). */
  const dropEpisode = (m: Moment) => {
    const keep = queue.current.slice(0, idxRef.current + 1);
    queue.current = [...keep, ...queue.current.slice(idxRef.current + 1).filter((x) => x.videoId !== m.videoId)];
    for (const sl of slots.current) if (sl.index > idxRef.current) sl.index = -1;
  };

  const openFull = () => {
    const m = queue.current[idxRef.current];
    if (!m) return;
    confirm('source');
    current().player?.pauseVideo();
    userPaused.current = true;
    setPaused(true);
    // Öffnet die Quelle (YouTube-App, Podcast-Seite oder Artikel). Ohne Quelle passiert nichts.
    const href = fullVideoUrl(m);
    if (href) window.open(href, '_blank', 'noopener');
  };

  /**
   * Ask (Entscheidung 18): öffnet claude.ai mit vorausgefülltem Prompt zu diesem Moment (iPhone: die Claude-App, falls installiert).
   * Zählt wie More (markAsked), setzt askedAt im Zustand (wandert per Sync) und schließt das Blatt. Der Moment bleibt stehen
   * und angehalten, wie bei Source, der Feed geht nicht weiter. Das Fenster öffnet im selben Klick, sonst blockt es der Browser.
   */
  const ask = (target?: Moment | null) => {
    const m = target ?? queue.current[idxRef.current];
    if (!m || forYouRef.current || recallRef.current || confirmRef.current) return;
    navigator.vibrate?.(10);
    window.open(askUrl(m), '_blank', 'noopener');
    update((s) => markAsked(s, m, Date.now(), clockNow().getTime()));
    if (m === queue.current[idxRef.current]) {
      current().player?.pauseVideo();
      userPaused.current = true;
      setPaused(true);
    }
    setNote(null);
  };

  /**
   * Brief 23 (iOS, Variante c): Tipp auf "Tap to play". Der Startbefehl geht synchron aus dem Handler der Berührung ab, damit die Geste über postMessage im IFrame ankommt.
   * Unverändert aus onUp herausgelöst (Runde 45), damit die Play-Taste der iPhone-Leiste denselben Weg geht wie ein Tipp auf die Fläche.
   */
  const startFromTap = () => {
    const au = form === 'audio';
    // Runde 84: Deck-Modus: der Tipp auf die Tippfläche startet das Deck in der Geste und misst die Freigabe
    if (!au && deckForm) {
      const tm = queue.current[idxRef.current];
      reachVia.current = 'tap';
      if (tm && streamKind(tm) === 'youtube') ytDeck().markTap(tm.videoId);
    }
    // Runde 8: der Kopf ist beim Tipp noch nicht da, ein anderer Moment liegt bereit im Vorrat: der bereite startet, im Tipp (Geste), der Kopf bleibt direkt dahinter
    if (au) readyFirst(idxRef.current, 'start');
    const sl = current();
    // Runde 73: der Nutzer hat diesen Moment gewählt, der Wechsel "ohne erstes Bild" ersetzt ihn nicht mehr (nur Video, Audio bleibt unverändert)
    // Runde 114: vor dem Startbefehl, damit auch ein sofortiges PLAYING den Tipp sieht
    if (!au) tappedMid.current = sl.mid;
    try {
      if (soundOn.current) sl.player?.unMute();
      sl.player?.playVideo();
      sl.gestureAt = performance.now();
      sl.gestureLogged = false;
    } catch {
      /* Player nicht bereit */
    }
    diag.current.push(au ? `audio: play in gesture ${sl.mid} (tap)` : `yt: play in gesture ${sl.mid} (tap)`);
    // Runde 81: der Tipp ist die Aktivierung, auf die der Video-Reiter gewartet hat (Wisch in den Reiter, Ablehnung mit Ton)
    if (!au) {
      const waited = waitTapMid.current === sl.mid;
      activateVideo();
      if (waited) {
        waitTapMid.current = '';
        diag.current.push(`video: start after tap ${sl.mid}`);
      }
    }
    clearTapPlay();
    startWait(queue.current[idxRef.current]);
    // Issue 54: auch dieser Start wird überwacht (ein Wiederholungsstart, dann wieder die Tippfläche), nie ein Watchdog-Skip.
    // Audio: lehnt das Element den Start ab, meldet das Deck es sofort wieder und die Tippfläche steht erneut.
    if (!au) watchStart(sl);
    userPaused.current = false;
    setPaused(false);
  };
  /** Der Griff begann auf der Infozeile (Hook): ein Tipp öffnet den Kontext, ein Wisch oder langes Drücken gilt wie überall */
  const infoDown = useRef(false);
  /** Der Griff begann auf der Steuerzeile des Audio-Reiters (Brief 17 legt sie in die Mitte der Spalte): Wisch und langes Drücken gelten wie überall,
   *  ein Tipp gehört der Taste. Ein Wisch oder langes Drücken löst die Taste nicht aus (gestureUsed, bis zum nächsten Griff). */
  const ctrlDown = useRef(false);
  const gestureUsed = useRef(false);
  const secondFinger = useRef(-1);
  const onDown = (e: React.PointerEvent) => {
    // Runde 103: der zweite Finger, der einen Griff abgebrochen hat, beginnt selbst keinen
    if (!e.isPrimary && e.pointerId === secondFinger.current) return;
    infoDown.current = false;
    ctrlDown.current = false;
    gestureUsed.current = false;
    const r = g.current;
    // Der Seitenwechsel wird gerade übernommen (eine Zeichnung lang): kein neuer Griff
    if (mot.current.busy && !mot.current.raf) return;
    // Der Finger fängt die laufende Feder, die Seite bleibt, wo sie ist
    const grabbed = !!mot.current.raf;
    if (grabbed) {
      stopMotion();
      mot.current.busy = false;
    }
    Object.assign(r, { x: e.clientX, y: e.clientY, t: Date.now(), moved: grabbed, axis: grabbed ? 'v' : '', base: mot.current.y, h: dragEl.current?.clientHeight || window.innerHeight, fired: false, dx: 0, dy: 0 });
    vel.current.reset();
    vel.current.push(e.timeStamp, e.clientY);
    vel89.current.reset();
    vel89.current.push(e.timeStamp, e.clientY);
    if (!single && !textRef.current) startMeter();
    if (grabbed) dragging.current = true;
    window.clearTimeout(r.long);
    r.long = window.setTimeout(() => {
      r.fired = true;
      gestureUsed.current = true;
      navigator.vibrate?.(10);
      // Abrufkarte, Text-Reiter und For-you-Karte bleiben unberührt (Pfeiler 17)
      if (textRef.current || recallRef.current || forYouRef.current) return;
      cycleRate();
    }, LONG_MS);
  };
  const cancelGesture = () => {
    infoDown.current = false;
    ctrlDown.current = false;
    g.current.fired = false;
    g.current.t = 0;
    window.clearTimeout(g.current.long);
    if (dragging.current) {
      dragging.current = false;
      settle(0, 0);
    } else stopMeter(false);
  };
  const onMove = (e: React.PointerEvent) => {
    const r = g.current;
    if (!r.t) return;
    r.dx = e.clientX - r.x;
    r.dy = e.clientY - r.y;
    vel.current.push(e.timeStamp, e.clientY);
    vel89.current.push(e.timeStamp, e.clientY);
    if (Math.abs(r.dy) > 10 || Math.abs(r.dx) > 10) {
      r.moved = true;
      gestureUsed.current = true;
      window.clearTimeout(r.long);
    }
    // Achse wird nach 4 px festgelegt. Senkrecht folgt die Seite dem Finger ab dem ersten Pixel, waagerecht verschiebt sie den Feed nicht (Reiterwechsel, Entscheidung 54).
    // Waagerecht heißt flacher als 30 Grad, alles Steilere ist senkrecht.
    if (!r.axis && (Math.abs(r.dy) > 4 || Math.abs(r.dx) > 4)) {
      r.axis = isFlat(r.dx, r.dy) ? 'h' : 'v';
      if (r.axis === 'v' && !single && !textRef.current) {
        dragging.current = true;
        saveGate.busy = true;
      }
    }
    if (dragging.current && r.axis === 'v') {
      saveGate.busy = true; // Runde 106: hält das Bewegungs-Signal frisch
      paint(phoneRef.current ? dragOffset(r.base + r.dy, r.h, canNext(), canPrev()) : dragY(r.base + r.dy, r.h, canNext(), canPrev()));
    }
  };
  const onUp = (e: React.PointerEvent) => {
    const r = g.current;
    window.clearTimeout(r.long);
    const wasDown = r.t;
    r.t = 0;
    if (r.fired) {
      r.fired = false;
      if (dragging.current) {
        dragging.current = false;
        paint(0);
        flushDeferred();
      }
      stopMeter(false);
      return;
    }
    if (!wasDown) return;
    // Ein Tipp auf die Steuerzeile gehört der Taste (onClick), die Gesten-Ebene tut nichts (kein Pausentipp, kein Doppeltipp-Herz)
    if (ctrlDown.current) {
      ctrlDown.current = false;
      if (!dragging.current && !r.moved) {
        stopMeter(false);
        return;
      }
    }
    // Jede erste Berührung (auch ein Wisch) gilt dem Browser als Geste: Ton sofort freischalten, damit nach einem
    // Neuladen der PWA nie ein Tipp nur für den Ton nötig ist und der Hinweis nicht zurückkommt (Max, 29.10.).
    // Die erste Geste irgendwo im Dokument hat den Ton schon freigeschaltet (gesture.ts). Dieselbe Berührung ist hier trotzdem kein Pausentipp.
    const firstTouch = !textRef.current && (!soundOn.current || e.pointerId === firstGesturePointer());
    if (e.pointerId === firstGesturePointer()) clearFirstGesturePointer();
    // Runde 76: ob die Tippfläche vor diesem Tipp stand, wird vor unlock gelesen. Startet unlock den Ton schon im pointerup, räumt der Zustand PLAYING die Tippfläche ab,
    // und der Tipp zählte danach als Pausentipp (Pause nach TAP_MS). So startet er über startFromTap und bleibt ein Start.
    const tapWas = !!tapRef.current && current().mid === tapRef.current;
    if (form === 'audio') audioDeck.unlock('pointerup');
    if (firstTouch) {
      soundOn.current = true;
      unlockLevel();
      for (const s of slots.current) s.player?.unMute();
      syncHint();
    }
    if (dragging.current) {
      dragging.current = false;
      if (r.moved) {
        vel.current.push(e.timeStamp, e.clientY);
        vel89.current.push(e.timeStamp, e.clientY);
        const ph89 = phoneRef.current;
        const v = ph89 ? vel89.current.at() : vel.current.at(e.timeStamp);
        const y = mot.current.y;
        const res = ph89 ? decideRelease(y, v, r.h, canNext(), canPrev()) : release(y, v, r.h, canNext(), canPrev());
        // Brief 23 (iOS): der Zielmoment startet jetzt, noch im Handler der Berührung, die Feder läuft derweil
        if (res === 'next') playInGesture(idxRef.current + 1);
        else if (res === 'prev') playInGesture(idxRef.current - 1);
        settle(res === 'next' ? 1 : res === 'prev' ? -1 : 0, v);
        return;
      }
      // Weniger als 10 px: ein Tipp, kein Wisch
      paint(0);
      flushDeferred();
    }
    if (r.moved) {
      stopMeter(false);
      // Waagerecht (Entscheidung 54, Brief 16): links nächster Reiter, rechts voriger. Das Blatt More kommt über die Leiste, nicht mehr per Wisch.
      // Runde 76: nur ein Zeiger vom Typ mouse gilt als Aktivierung, Touch, Stift und unbekannt bleiben 'swipe'
      if (swipeTab(r.dx, r.dy, e.pointerType === 'mouse')) return;
      const sw = swipeOf(r.dx, r.dy);
      if (sw === 'next') goTo(idxRef.current + 1);
      else if (sw === 'prev') goTo(idxRef.current - 1);
      return;
    }
    stopMeter(false);
    // Tipp auf die Tempo-Anzeige: die Anzeige selbst nimmt keine Zeiger an (CSS), damit Wische über ihr durchgehen. Der Tipp wird hier erkannt.
    const chipEl = document.querySelector('[data-testid=rate]');
    if (chipEl) {
      const b = chipEl.getBoundingClientRect();
      if (e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom) {
        cycleRate();
        return;
      }
    }
    // Ein Tipp, der nur den Ton freischaltet, pausiert nicht und zählt nicht als Doppeltipp (wie vor dem Freischalten bei jeder Berührung)
    if (firstTouch) {
      const p = current().player;
      if (p) p.playVideo();
      userPaused.current = false;
      setPaused(false);
      if (infoDown.current) {
        infoDown.current = false;
        setCapOpen(true);
      }
      return;
    }
    // Brief 23 (iOS, Variante c): Tipp auf "Tap to play". Der Startbefehl geht synchron hier ab, damit die Geste über postMessage im IFrame ankommt
    // (ein Zeitgeber wie beim Pausentipp trüge sie nicht). Kein Pausentipp, kein Doppeltipp.
    if (tapWas || (tapRef.current && current().mid === tapRef.current)) {
      startFromTap();
      infoDown.current = false;
      return;
    }
    if (infoDown.current) {
      infoDown.current = false;
      setCapOpen(true);
      return;
    }
    // Runde 19: Tipp auf ein Video, das stumm spielt, obwohl Ton gewünscht ist (play() mit Ton abgelehnt, stumm gestartet): Ton an heißt nur muted=false am laufenden Element,
    // im pointerup (Geste). Kein Pausentipp (er hielt das Video an und der nächste Tipp startete es wieder), kein Doppeltipp.
    const mp = current().player;
    if (soundOn.current && !textRef.current && !userPaused.current && mp && current().st === STATE.PLAYING && mp.isMuted?.()) {
      mp.unMute();
      diag.current.push('video: sound on in gesture pointerup (tap)');
      syncHint();
      return;
    }
    const t = Date.now();
    if (t - r.lastUp < TAP_MS) {
      window.clearTimeout(r.tap);
      r.lastUp = 0;
      likeAt(r.x, r.y);
      return;
    }
    r.lastUp = t;
    if (!soundOn.current) {
      togglePlay();
      return;
    }
    r.tap = window.setTimeout(togglePlay, TAP_MS);
  };

  upRef.current = onUp;
  const cancelRef = useRef(cancelGesture);
  cancelRef.current = cancelGesture;
  // Runde 103: ein zweiter Finger (nie isPrimary), egal wo er aufsetzt, bricht den laufenden Griff ab: die Karte geht in die Ruhelage, sein Loslassen beendet nichts mehr.
  useEffect(() => {
    const second = (e: PointerEvent) => {
      if (e.isPrimary) {
        secondFinger.current = -1;
        return;
      }
      // Nur ein Finger, der die Karte wirklich zieht, wird abgebrochen. Ruht der erste nur (Daumen am Rand), wischt der zweite wie bisher.
      if (!dragging.current) return;
      secondFinger.current = e.pointerId;
      // Text-Reiter (kein Zeiger-Griff): dort bricht der Touch-Effekt das Ziehen ab
      if (g.current.t) cancelRef.current();
    };
    window.addEventListener('pointerdown', second, true);
    return () => window.removeEventListener('pointerdown', second, true);
  }, []);
  // Der Griff endet immer: geht das Loslassen auf einer Ebene verloren, die es nicht weitergibt (Maus über einer Karte oder Schaltfläche, die sich unter den Zeiger geschoben hat),
  // bliebe der Wisch offen und der Feed hinge in der Mitte. Das Fenster sieht das Loslassen zuerst; onUp ist danach für dieselbe Geste wirkungslos (r.t ist null).
  useEffect(() => {
    const fin = (e: PointerEvent) => {
      if (g.current.t) upRef.current(e as unknown as React.PointerEvent);
    };
    window.addEventListener('pointerup', fin, true);
    return () => window.removeEventListener('pointerup', fin, true);
  }, []);

  /**
   * Waagerechter Wisch auf dem Moment wechselt den Reiter (Entscheidung 54, Brief 16): links der nächste, rechts der vorige, Reihenfolge wie die Kopfzeile.
   * Ab 60 px und flacher als 30 Grad. Am Rand der Reihe passiert nichts. Der Wechsel läuft über setForm, also mit derselben Überblendung wie der Tipp oben.
   * Gibt true zurück, wenn der Wisch waagerecht war (auch am Rand), damit kein senkrechter Wisch daraus wird.
   */
  const swipeTab = (dx: number, dy: number, mouse = false): boolean => {
    const sw = tabSwipe(dx, dy);
    if (!sw) return false;
    if (forYouRef.current || recallRef.current) return true;
    const f = tabAfterSwipe(FORMS, form, sw);
    if (f) {
      navigator.vibrate?.(10);
      setForm(f, 'swipe', mouse);
    }
    return true;
  };

  /** Blatt More für den aktuellen Moment (Knopf in der Leiste, Tastatur, Tests), nicht über Abrufkarte oder For-you-Karte */
  const openNote = () => {
    const m = queue.current[idxRef.current];
    if (!m || forYouRef.current || recallRef.current || noteRef.current) return;
    navigator.vibrate?.(10);
    setNote(m);
  };

  // Beim ersten Öffnen am Tag, wenn ungesendete Notizen vorliegen: Zeile "N notes, send?"
  useEffect(() => {
    if (!active || promptChecked.current) return;
    promptChecked.current = true;
    const s = stateRef.current;
    if (!firstOpenOfDay(s.notesPromptDay, today)) return;
    update((st) => ({ ...st, notesPromptDay: today }));
    if (unsent(s.feedbackNotes).length > 0) setPrompt(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  // ---- Desktop ab 1181 px (Auftrag 28.10.2026). Mobil ist alles unten ohne Wirkung, solange desk fehlt. ----
  const capRef = useRef(false);
  capRef.current = capOpen;
  /** Ergebnis der Untertitel-Regel für den laufenden Moment (für die Taste C, die sie umkehrt) */
  const deskCapsRule = useRef(false);

  /** Abspielen oder anhalten, ohne den Ton zu berühren (anders als der erste Tipp mobil) */
  const setPlaying = (want: boolean) => {
    if (textRef.current) return;
    const p = current().player;
    if (!p) return;
    if (want) {
      p.playVideo();
      userPaused.current = false;
      setPaused(false);
    } else {
      p.pauseVideo();
      userPaused.current = true;
      setPaused(true);
    }
  };
  playRef.current = setPlaying;
  const togglePause = () => {
    setPlaying(userPaused.current || current().st !== STATE.PLAYING);
    // Runde 41: Vollbild-Ebenen in der Pausen-Ansicht messen (grauer Schleier, Geräteaufnahme 25.11.)
    window.setTimeout(() => auditCovers(`${formRef.current}/pause`), 400);
  };

  /** Runde 44: Sprung im Ausschnitt (Pfeiltasten und Zeitleiste). Nur Player mit seekClip (YouTube, eigene Streams), das Audio-Deck springt nicht. */
  const seekTo = (pos: number) => {
    const m = queue.current[idxRef.current];
    const sl = current();
    if (textRef.current || !m || !sl.player?.seekClip || recallRef.current || noteRef.current) return;
    const at = seekPos(fracOf(pos, m.start, m.end), m.start, m.end);
    if (!sl.player.seekClip(at)) return;
    sl.pos = at;
    clock.current.sample(at, performance.now(), clampRate(rateRef.current), sl.st === STATE.PLAYING);
    setProgress(fracOf(at, m.start, m.end));
  };
  const seekDelta = (delta: number) => {
    const m = queue.current[idxRef.current];
    const p = current().player;
    if (!m || !p?.seekClip) return;
    seekTo(seekBy(p.getCurrentTime(), delta, m.start, m.end));
  };
  const seekFrac = (f: number) => {
    const m = queue.current[idxRef.current];
    if (m) seekTo(seekPos(f, m.start, m.end));
  };
  /** V: Vollbild des Video-Bereichs über die Fullscreen API (F bleibt die Rückmeldung) */
  const toggleFullscreen = () => {
    const el = dragEl.current as (HTMLElement & { webkitRequestFullscreen?: () => void }) | null;
    const doc = document as Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void };
    if (formRef.current !== 'video' || !el) return;
    if (document.fullscreenElement || doc.webkitFullscreenElement) void (document.exitFullscreen?.() ?? doc.webkitExitFullscreen?.());
    else void (el.requestFullscreen?.() ?? el.webkitRequestFullscreen?.());
  };
  useEffect(() => {
    const on = () => setFullscreen(!!document.fullscreenElement || !!(document as Document & { webkitFullscreenElement?: Element | null }).webkitFullscreenElement);
    document.addEventListener('fullscreenchange', on);
    document.addEventListener('webkitfullscreenchange', on);
    return () => {
      document.removeEventListener('fullscreenchange', on);
      document.removeEventListener('webkitfullscreenchange', on);
    };
  }, []);
  // Die Untertitel-Wahl (C) gilt für den Reiter, bei einem Reiterwechsel folgt wieder die Regel des Moments
  useEffect(() => setDeskCaps(null), [form]);

  // ---- Runde 45: iPhone-Ansicht. Die Tasten rufen nur vorhandene Funktionen, synchron im Klick (iOS wertet nur Klick und touchend als Geste für Ton). ----
  /** Die Berührung der Play-Taste war die erste Geste der Seite (gesetzt im pointerdown, gelesen im Klick) */
  const phoneFirst = useRef(false);
  const phonePlayDown = () => {
    phoneFirst.current = firstOpen.current;
  };
  /**
   * Play und Pause der Leiste. Dieselben Wege wie ein Tipp auf die Fläche (onUp), alles synchron im Klick:
   * steht "Tap to play", startet startFromTap den Moment in der Geste. War die Berührung die erste Geste der Seite, hat das Dokument den Ton schon freigeschaltet
   * (gesture.ts, der Deck-Unlock läuft über ytApi); sie pausiert dann nie, sie startet nur (wie firstTouch in onUp). Sonst schaltet togglePlay um.
   */
  const phonePlay = () => {
    if (textRef.current) return;
    const first = phoneFirst.current || firstOpen.current;
    phoneFirst.current = false;
    firstOpen.current = false;
    if (first) clearFirstGesturePointer();
    if (tapRef.current && current().mid === tapRef.current) {
      startFromTap();
      return;
    }
    if (first && !recallRef.current && !forYouRef.current) {
      const p = current().player;
      soundOn.current = true;
      unlockLevel();
      for (const sl of slots.current) sl.player?.unMute();
      p?.playVideo();
      userPaused.current = false;
      setPaused(false);
      syncHint();
      return;
    }
    togglePlay();
  };
  /** Voriger und Nächster: wie das Ende eines Wischs (der Zielmoment startet in der Geste, dann goTo) */
  const phoneGo = (to: number) => {
    if (to < 0) return;
    if (!textRef.current) playInGesture(to);
    goTo(to);
  };
  /** Taste CC: kehrt die Regel des Moments um (wie die Taste C am Desktop) */
  const toggleCaps = () => setDeskCaps((c) => !(c ?? deskCapsRule.current));

  /** M: Ton an oder aus. Die Taste ist selbst die Geste, die der Browser für den Ton verlangt. */
  const toggleMute = () => {
    if (textRef.current) return;
    const on = !soundOn.current;
    soundOn.current = on;
    if (on) unlockLevel();
    for (const sl of slots.current) {
      if (on) sl.player?.unMute();
      else sl.player?.mute();
    }
    syncHint();
    show(on ? 'Sound on' : 'Muted');
  };

  /** Esc schließt die oberste Ebene: Übersicht, Seitenblatt, Rückmeldung, Abrufkarte (ohne Wertung), Caption */
  const closeTop = () => {
    const d = deskRef.current;
    if (!d) return;
    if (d.help) d.onHelp();
    else if (d.sheet) d.onCloseSheet();
    else if (noteRef.current) cancelNote();
    else if (recallRef.current) closeRecall();
    else if (capRef.current) setCapOpen(false);
  };

  const run = (a: DeskAction) => {
    const d = deskRef.current;
    if (!d) return;
    if (a.startsWith('tab')) {
      const f = TAB_KEYS[Number(a.slice(3)) - 1];
      if (f && f !== form) setForm(f, 'key');
      return;
    }
    if (a.startsWith('chip')) return noteCtl.current?.chip(Number(a.slice(4)) - 1);
    if (a.startsWith('pick')) return recallCtl.current?.pick(Number(a.slice(4)) - 1);
    switch (a) {
      case 'next':
        return goTo(idxRef.current + 1);
      case 'prev':
        return goTo(idxRef.current - 1);
      case 'pause':
        return togglePause();
      case 'mute':
        return toggleMute();
      case 'like':
        return like('button');
      case 'save':
        return toggleSave();
      case 'source':
        return openFull();
      case 'note':
        return openNote();
      case 'ask':
        return ask(noteRef.current);
      case 'caption':
        return setDeskCaps((c) => !(c ?? deskCapsRule.current));
      case 'seekFwd':
        return seekDelta(SEEK_S);
      case 'seekBack':
        return seekDelta(-SEEK_S);
      case 'share':
        return openShare();
      case 'fullscreen':
        return toggleFullscreen();
      case 'tempo':
        if (textRef.current || recallRef.current) return;
        return cycleRate();
      case 'noteText':
        return noteCtl.current?.focusText();
      case 'recallNext':
        return closeRecall();
      case 'help':
        return d.onHelp();
      case 'close':
        return closeTop();
    }
  };
  actRef.current = run;

  useEffect(() => {
    const typingIn = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      return !!el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.isContentEditable);
    };
    const key = (e: KeyboardEvent) => {
      const d = deskRef.current;
      if (!d) {
        // Mobil mit Hardware-Tastatur wie bisher
        if (!active || noteRef.current) return;
        const el = e.target as HTMLElement | null;
        if (el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT')) return;
        if (e.key === 'ArrowDown' || e.key === 'j') { tapMove.current = true; goTo(idxRef.current + 1); }
        if (e.key === 'ArrowUp' || e.key === 'k') { tapMove.current = true; goTo(idxRef.current - 1); }
        if (e.key === ' ') togglePlay();
        return;
      }
      const a = deskKey(
        { typing: typingIn(e.target), help: d.help, sheet: d.sheet, note: !!noteRef.current, recall: recallRef.current ? (recallAnswered.current ? 'answered' : 'open') : null },
        { key: e.key, code: e.code, shift: e.shiftKey, ctrl: e.ctrlKey, meta: e.metaKey, alt: e.altKey },
      );
      if (!a) return;
      // Die Taste gehört dem Feed: kein Klick auf einen fokussierten Knopf, kein Scrollen
      e.preventDefault();
      if (a === 'pause' && e.code === 'Space') spaceHandled.current = true;
      if (e.repeat) return;
      actRef.current(a);
    };
    const up = (e: KeyboardEvent) => {
      if (!deskRef.current) return;
      if (e.code === 'Space' && spaceHandled.current) {
        spaceHandled.current = false;
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', key);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('keyup', up);
      };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, goTo]);

  // Trackpad und Mausrad: zwei Finger senkrecht blättert (ein Wisch, ein Schritt), zwei Finger nach links öffnet die Rückmeldung
  useEffect(() => {
    if (!desk) return;
    const wheel = createWheel();
    const onWheel = (e: WheelEvent) => {
      const d = deskRef.current;
      if (!d || e.ctrlKey) return;
      const target = e.target as HTMLElement | null;
      // Panel, Leiste, Seitenblatt und Übersicht scrollen selbst
      if (target?.closest?.('[data-nowheel]')) return;
      if (!active || d.help || d.sheet || noteRef.current || recallRef.current) return;
      const { dx, dy } = wheelPx(e, window.innerHeight);
      const box = textRef.current ? textBox.current : null;
      const edge = box ? { top: box.scrollTop <= 0, end: textEndReached(box.scrollTop, box.clientHeight, box.scrollHeight) } : undefined;
      const out = wheel.feed({ dx, dy, t: e.timeStamp }, edge);
      if (out.consume) e.preventDefault();
      else if (box && !box.contains(target)) {
        // Zeiger neben dem Text: der Text scrollt trotzdem
        box.scrollTop += dy;
        e.preventDefault();
      }
      if (out.act === 'next') goTo(idxRef.current + 1);
      else if (out.act === 'prev') goTo(idxRef.current - 1);
      else if (out.act === 'note') openNote();
    };
    window.addEventListener('wheel', onWheel, { passive: false });
    return () => window.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!desk, active, goTo]);

  // Desktop, Text-Reiter: weicher Auslauf am unteren Rand der Lesefläche, solange noch Text darunter liegt (data-end blendet ihn aus)
  useLayoutEffect(() => {
    const el = textBox.current;
    if (!(desk || ph) || form !== 'text' || !el) return;
    // Runde 90: am Handy braucht nur ein scrollender Text die Messung (die Auslaufmaske gilt nur dort). Ein Text ohne Scrollen ist am Ende, ohne scrollTop zu lesen (erzwang Layout beim Einrasten).
    const upd = () => (ph && !desk && el.dataset.tscroll !== 'yes' ? el.toggleAttribute('data-end', true) : el.toggleAttribute('data-end', scrolledToEnd(el.scrollTop, el.clientHeight, el.scrollHeight)));
    upd();
    el.addEventListener('scroll', upd, { passive: true });
    const mo = typeof MutationObserver === 'undefined' ? null : new MutationObserver(upd);
    mo?.observe(el, { attributes: true, attributeFilter: ['data-tscroll'] });
    if (typeof ResizeObserver === 'undefined') return () => { el.removeEventListener('scroll', upd); mo?.disconnect(); };
    const ro = new ResizeObserver(upd);
    ro.observe(el);
    for (const c of el.children) ro.observe(c);
    return () => {
      el.removeEventListener('scroll', upd);
      ro.disconnect();
      mo?.disconnect();
    };
  }, [!!desk, ph, form, queue.current[idx]?.id]);

  // Seite verlassen oder zurück (Entscheidung 13). Eigene Streams spielen weiter, YouTube und Text halten an.
  visRef.current = (vis) => {
    readTick();
    if (!active) return;
    const m = queue.current[idxRef.current];
    if (!m) return;
    if (isBackground(vis) && recallRef.current) {
      // Eine offene Karte hielte den Ton an, und im gesperrten Telefon beantwortet sie niemand: wie Wegwischen, frühestens morgen wieder, Ton läuft weiter
      postponeOpen();
      recallRef.current = false;
      recallAnswered.current = false;
      recallEntry.current = null;
      setRecall(null);
      if (!textRef.current && !userPaused.current && !forYouRef.current) current().player?.playVideo();
    }
    const playable = !textRef.current && !forYouRef.current && !recallRef.current;
    if (isBackground(vis)) {
      bgTouched.current.add(m.id);
      diag.current.push(`bg: left ${m.id}`);
      if (playable && onLeave(formOf(m), !HLS.has(m.videoId)) === 'pause' && !userPaused.current) {
        current().player?.pauseVideo();
        leftPaused.current = true;
      }
      return;
    }
    diag.current.push(`bg: back ${m.id}`);
    // Runde 34: bei der Rückkehr keine Karte, erst nach einem im Vordergrund gehörten Moment
    gate.current = gateBack(gate.current);
    heldLogged.current = false;
    // Issue 44: Zeigt die Oberfläche nicht den Moment, auf dem Deck und Index stehen (Rendern verdeckt nicht gelaufen), sofort nachziehen, noch vor dem ersten Bild nach dem Entsperren
    if (shownId.current && shownId.current !== m.id) {
      try {
        flushSync(() => setUiTick((n) => n + 1));
      } catch {
        setUiTick((n) => n + 1);
      }
      diag.current.push(`ui: synced to ${m.id} after swap (on return)`);
    }
    // Sichtbar: der Element-Vorrat füllt sich wieder (Brief 14, Schritt 2)
    fillPoolRef.current();
    // Brief 22: ein verdeckt vorgemerktes Weiter wird jetzt eingelöst, wenn ein Element schon bereit steht (sonst beim nächsten "pool n/5 ready")
    if (queuedNext.current && form === 'audio' && playable && !userPaused.current && audioDeck.poolReady()) {
      leftPaused.current = false;
      lockNextRef.current(true);
      return;
    }
    // Der laufende Moment ist jetzt zu sehen: gesehen (einmal), dann Karte oder Ton wieder aufnehmen
    if (!textRef.current && played.current.enough(m.id)) markSeen(m, 'return');
    const wasLeft = leftPaused.current;
    leftPaused.current = false;
    // Der Moment endete verdeckt ohne bereites Element: jetzt mit dem nächsten weiter, sichtbar und mit der normalen Ladeanzeige
    if (resumeNext.current) {
      resumeNext.current = false;
      if (playable && !userPaused.current) {
        navRef.current(idxRef.current + 1);
        return;
      }
    }
    if (!playable || userPaused.current || endedAt.current === idxRef.current) return;
    // Angehalten beim Verlassen, vom Betriebssystem pausiert oder im Hintergrund nicht gestartet: weiter am Stand
    // Runde 9: ein Start, der verdeckt ausblieb (nie gespielt), wird jetzt nachgeholt und steht in der Diag
    if (!wasLeft && form === 'audio' && current().st !== STATE.PLAYING) diag.current.push(`deck: start resumed after hidden ${m.id}`);
    if (wasLeft || current().st !== STATE.PLAYING) current().player?.playVideo();
    // Tempo nach Rückkehr erneut setzen, YouTube fällt nach App-Wechsel auf 1x zurück (Max 31.10.)
    applyRate();
  };
  useEffect(() => {
    const on = () => {
      visAt.current = Date.now();
      visRef.current(document.visibilityState);
      // Runde 62: zurück aus dem Hintergrund fehlende Titelbilder der nächsten Momente nachholen (verdeckt lief nichts)
      if (!isBackground(document.visibilityState)) preloadAheadRef.current();
      // Runde 97: nach Mitternacht zurück, der Haken "Done today" von gestern verschwindet
      if (!isBackground(document.visibilityState) && dayKey(clockNow()) !== shownDay.current) rerender();
    };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);

  // Erste Geste irgendwo im Dokument (auch auf den Reitern und der Leiste) schaltet den Ton frei, nicht nur ein Tipp im Feed (gesture.ts).
  // Jede weitere Geste hebt eine vom Browser verworfene Stummschaltung auf (iOS zählt erst touchend und click, pointerdown reicht dafür nicht).
  const gestureRef = useRef<(g: Gesture) => void>(() => {});
  // Brief 23 (iOS): pointerdown ist auf iOS keine Aktivierung für Ton. Ein unMute dort hielte den stumm laufenden Kaltstart-Moment an (Selbstpause).
  // Die erste Freischaltung wartet auf das Ende derselben Berührung (pointerup, touchend, click) oder eine Taste.
  const firstPending = useRef(false);
  /** Runde 45: die erste Geste dieser Seite läuft noch (ohne Uhr: sie endet mit dem nächsten Griff oder der nächsten Taste, nie nach einer Zeit). Die Play-Taste der iPhone-Leiste
   *  erkennt daran, dass ihr Tipp die erste Geste war, auch bei langem Drücken, langsamem Gerät, reinem Klick oder touchend plus Klick. */
  const firstOpen = useRef(false);
  gestureRef.current = (g) => {
    // Runde 81: auch das Loslassen eines Wischs (nach dem Reiterwechsel) wird hier als Nicht-Aktivierung erkannt
    noteVideoGesture(g.type);
    if (g.type !== 'pointerdown') unlockVideoEls();
    if (g.first) firstOpen.current = true;
    else if (g.type === 'pointerdown' || g.type === 'keydown') firstOpen.current = false;
    let first = g.first;
    if (IOS && first && g.type === 'pointerdown') {
      firstPending.current = true;
      return;
    }
    if (IOS && firstPending.current && g.type !== 'pointerdown') {
      firstPending.current = false;
      first = true;
    }
    if (first) {
      soundOn.current = true;
      unlockLevel();
      for (const sl of slots.current) sl.player?.unMute();
      const cs = current();
      if (cs.st !== STATE.PLAYING && !userPaused.current && !textRef.current && activeRef.current && !forYouRef.current && !recallRef.current) cs.player?.playVideo();
    } else if (soundOn.current && !(IOS && g.type === 'pointerdown')) {
      // Runde 19: nie im pointerdown auf iOS. Er gilt WebKit bei Berührung nicht als Geste (siehe oben, firstPending): ein Entstummen dort hält das stumm spielende Video an,
      // erst der folgende Tipp startete es wieder (Diag 16.11.: state 2, 0,9 s später play ohne Ton-Änderung). Entstummt wird erst im pointerup, am laufenden Element, ohne pause und ohne play.
      const cp = current().player;
      if (cp?.isMuted?.()) {
        cp.unMute();
        diag.current.push(`video: sound on in gesture ${g.type}`);
      }
    }
    syncHint();
  };
  useEffect(() => onGesture((g) => gestureRef.current(g)), []);

  // Fenstertitel (Desktop) und Medien-Anzeige des Betriebssystems: am Desktop immer, mobil im Audio-Reiter (Sperrbildschirm)
  const msOn = !!desk || form === 'audio';
  msOnRef.current = msOn;
  const curId = queue.current[idx]?.id;
  useEffect(() => {
    if (!msOn) return;
    const cur = queue.current[idx];
    if (desk) document.title = cur ? cur.hook : 'core';
    setMeta(cur);
    return () => {
      if (desk) document.title = 'core';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msOn, !!desk, curId]);

  // Medientasten und Sperrbildschirm: Pause, Weiter und Zurück (Weiter vom Sperrbildschirm zählt wie ein Wisch).
  // Issue 35: Die Handler werden einmal gesetzt und bleiben, solange msOn gilt. Ein Aufräumen auf null bei jeder neuen Identität von goTo ließ iOS auf die
  // 10-Sekunden-Sprünge zurückfallen. goTo und form kommen über Refs. Nach jedem playing und loadedmetadata des Deck-Elements wird alles neu gesetzt,
  // weil iOS Now Playing beim Quellwechsel zurücksetzt.
  const goToRef = useRef(goTo);
  goToRef.current = goTo;
  const formRef = useRef(form);
  formRef.current = form;
  const lockSet = useRef(new Set<string>());
  const setLockHandlers = (reason: string) => {
    if (!msOnRef.current || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const set = (a: MediaSessionAction, f: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(a, f);
        if (f) lockSet.current.add(a);
        else lockSet.current.delete(a);
      } catch {
        /* Aktion nicht unterstützt */
      }
    };
    // Jede Aktion vom Sperrbildschirm oder den Medientasten steht im Protokoll (Issue 13: kommt die Pause vom Betriebssystem?)
    const act = (a: string, f: () => void) => () => {
      diag.current.push(`bg: mediasession action ${a} hidden=${isBackground(document.visibilityState)}`);
      f();
    };
    set('play', act('play', () => playRef.current(true)));
    set('pause', act('pause', () => playRef.current(false)));
    set('nexttrack', act('nexttrack', () => lockNextRef.current()));
    // Audio-Reiter (Entscheidung 24): Zurück speichert, ein zweiter Druck binnen 1,5 s ist More like this. Sonst springt Zurück zum vorigen Moment.
    set('previoustrack', act('previoustrack', () => (formRef.current === 'audio' ? lockPrevRef.current() : goToRef.current(idxRef.current - 1))));
    // Keine Sprünge um 10 Sekunden: der Sperrbildschirm zeigt dann Weiter und Zurück
    for (const a of LOCK_UNREGISTERED) set(a as MediaSessionAction, null);
    if (reason !== 'mount') {
      setMeta(queue.current[idxRef.current]);
      setPlaybackState(userPaused.current ? 'paused' : 'playing', `handlers ${reason}`);
    }
    diag.current.push(`lock: handlers set (${reason})`);
  };
  const lockHandlersRef = useRef(setLockHandlers);
  lockHandlersRef.current = setLockHandlers;
  useEffect(() => {
    if (!msOn || !('mediaSession' in navigator)) return;
    lockHandlersRef.current('mount');
    return () => {
      // Nur beim Verlassen von Audio und Desktop (msOn wird false), nie dazwischen
      for (const a of ['play', 'pause', 'nexttrack', 'previoustrack'] as MediaSessionAction[]) {
        try {
          navigator.mediaSession.setActionHandler(a, null);
        } catch {
          /* Aktion nicht unterstützt */
        }
        lockSet.current.delete(a);
      }
    };
  }, [msOn]);
  useEffect(() => {
    if (msOn && 'mediaSession' in navigator) setPlaybackState(paused ? 'paused' : 'playing', `feed paused=${paused}`);
  }, [msOn, paused]);

  // Test-Hook für Playwright (liest nur App-Zustand, nicht den Cross-Origin-Player)
  useEffect(() => {
    (window as unknown as { __core?: unknown }).__core = {
      idx: () => idxRef.current,
      moment: () => queue.current[idxRef.current],
      /** Nur Tests (Issue 57): der Moment war spielbereit (PLAYING oder erstes Bild erreicht) */
      ready: (id: string) => played.current.ready(id),
      /** Nur Tests: erstes Bild gemeldet, ohne Spielzeit (Issue 57) */
      markReady: (id: string) => played.current.markReady(id),
      /** Nur Tests (lesend): Zustand eines Moments */
      probe: (id: string) => { const st = stateRef.current; return { seen: st.momentSeen[id] ?? null, swipes: st.momentSwipes?.[id] ?? null, rejected: st.momentRejected?.[id] ?? null, skips: st.momentSkips?.[id] ?? null, log: st.momentLog.filter((e) => e.id === id), cur: queue.current[idxRef.current]?.id ?? null, queue: queue.current.map((x) => x.id), end: !!document.querySelector('[data-testid=end-page]'), card: !!document.querySelector('[data-testid=recall-card]') }; },
      state: () => current().st,
      time: () => current().player?.getCurrentTime?.() ?? 0,
      forYou: () => forYouRef.current,
      next: () => goTo(idxRef.current + 1),
      /** Nur Tests (Runde 83): Wechsel zum nächsten Moment wie am Ende eines Moments (mit der Bewegung des Kartenwechsels) */
      advance: () => navRef.current(idxRef.current + 1),
      // Setzt die Schauzeit des laufenden Moments auf null (Tests prüfen die 3-Sekunden-Regel, ohne von der Geschwindigkeit des Runners abzuhängen)
      motion: () => ({ busy: mot.current.busy, drag: dragging.current, raf: mot.current.raf, y: mot.current.y }),
      markStart: () => { since.current = Date.now(); },
      /** Nur Tests (Runde 58): Nutzungszeit des Tages um ms erhöhen, wie ein Tick der Wiedergabe (ändert nur feedTime, kein Sync-relevanter Zustand) */
      addFeedTime: (ms: number) => update((s) => ({ ...s, feedTime: { ...s.feedTime, [dayKey(clockNow())]: (s.feedTime[dayKey(clockNow())] ?? 0) + ms } })),
      diag: () => diag.current.slice(-400),
      overlays: () => measureLayers().filter(isCover),
      /** Angewendete Lautheit je Slot (Tests, Entscheidung 16) */
      /** Nur Tests: der Web-Audio-Kontext, um ihn anzuhalten (iOS-Unterbrechung nachstellen) */
      ctx: () => contextForTest(),
      gain: () => slots.current.slice(0, SLOTS).map((x) => ({ index: x.index, loud: x.player?.loud?.() ?? null })),
      diagAll: () => diag.current.filter((x) => /^(replan|reorder|net poor|yt stub|first-frame|video:)/.test(x)),
      /** Nur Tests (Issue 22): Zeiten Wisch bis erstes Bild je YouTube-Moment, Warmlauf und Abdeckfläche je Slot, Gate der Vorlade-Player */
      video: () => ({
        frames: [...ytFrames.current],
        gate: gateOpen.current,
        slots: slots.current.slice(0, SLOTS).map((x) => ({ index: x.index, mid: x.mid, warm: x.warm, st: x.st, cover: x.cover?.style.visibility ?? null })),
      }),
      slots: () => slots.current.slice(0, SLOTS).map((x) => ({ st: x.st, index: x.index })),
      // Audio-Reiter: Schlüssel der Ausschnitte, die das eine Audio-Element geladen hat, und ob es vorhanden ist (Tests)
      deck: () => ({ history: [...audioDeck.history], exists: audioDeck.exists, pool: audioDeck.poolInfo(), ready: audioDeck.readyCount(), pos: audioDeck.lastPos }),
      /** Sperrbildschirm (Brief 02, Tests): Handler registriert, Metadaten, Positionsstatus, Zähler coldNetStarts des Tages */
      lock: () => {
        const ms = 'mediaSession' in navigator ? navigator.mediaSession : null;
        const md = ms?.metadata;
        return { title: md?.title ?? null, artist: md?.artist ?? null, album: md?.album ?? null, artwork: md ? md.artwork.map((a) => `${a.sizes} ${a.src}`) : [], state: ms?.playbackState ?? null, pos: audioDeck.lastPos, cold: coldToday(localStorage, dayKey(clockNow())), cloud: stateRef.current.signals?.days?.[dayKey(clockNow())]?.coldNetStarts ?? 0 };
      },
      /** Zurück vom Sperrbildschirm nachstellen (Tests) */
      lockBack: () => lockPrevRef.current(),
      /** Registrierte Sperrbildschirm-Aktionen (Issue 35, Tests) */
      lockHandlers: () => [...lockSet.current].sort(),
      /** Vorrat-Köpfe (Tests) */
      heads: () => pre?.startHeads() ?? [],
      /** Medien-Elemente mit gesetzter Quelle (Vorgabe höchstens 3) und der Hinweis "Ton aus" aus dem Zustand des Elements */
      media: () => mediaWithSrc(),
      /** Nur Tests (Issue 59): jedes Medien-Element mit Quelle, Besitzer und Host (für den Dump bei rotem Lauf) */
      mediaRows: () => mediaItems((e) => audioDeck.roleOf(e)).map((i) => ({ tag: i.tag.toLowerCase(), owner: i.owner, src: i.src.slice(0, 80) })),
      /** Untertitel (Issue 15): Index der gezeigten Cue, Index laut Elementzeit, Elementzeit und Tempo */
      cue: () => {
        const m = queue.current[idxRef.current];
        const t = current().player?.getCurrentTime?.() ?? 0;
        return { shown: shownCue.current, byElement: m ? cueIndexAt(m.cues, t - m.start) : -1, t, rel: m ? t - m.start : 0, rate: clampRate(rateRef.current) };
      },
      hint: () => hintVisible(slotFor(idxRef.current).player?.sound?.() ?? SOUND_NONE),
      slotInfo: () => slots.current.slice(0, SLOTS).map((x) => ({ index: x.index, mid: x.mid, st: x.st, muted: x.player?.isMuted?.() ?? null, t: x.player?.getCurrentTime?.() ?? 0 })),
      latency: () => stateRef.current.playLatency ?? [],
      seen: (id: string) => !!stateRef.current.momentSeen[id],
      rejected: (id: string) => !!stateRef.current.momentRejected?.[id],
      muted: (ch: string) => !!stateRef.current.mutedChannels[ch],
      liked: (id: string) => !!stateRef.current.momentLiked?.[id],
      asked: (id: string) => stateRef.current.momentAsked?.[id] ?? 0,
      saved: (id: string) => !!stateRef.current.savedMoments[id],
      tapMs: () => stateRef.current.tapMs ?? [],
      swipeFrames: () => stateRef.current.swipeFrames ?? [],
      skipRecall: () => closeRecall(),
      /** Nur Tests (Runde 34): Zähler der gespielten Momente seit der letzten Karte setzen */
      setRecallPlayed: (n: number) => { gate.current = { ...gate.current, played: n }; },
      /** Nur Tests (Runde 23): Abrufkarte zu einem Moment des Pools sofort zeigen */
      showRecall: (id: string, review = false) => { if (recallRef.current) return false; return openRecall({ id, review, dueAt: clockNow().getTime() }); },
      sound: () => soundOn.current,
      rate: () => rateRef.current,
      closeCaption: () => setCapOpen(false),
      notes: () => stateRef.current.feedbackNotes ?? [],
      weights: () => stateRef.current.momentWeights,
      taps: () => stateRef.current.tapLog ?? {},
      openNote: () => openNote(),
      recallQueue: () => stateRef.current.recallQueue ?? [],
      recall: () => ({ open: recallRef.current, state: stateRef.current.recall ?? {}, played: gate.current.played, hold: gate.current.hold }),
      queue: () => queue.current.map((x) => x.id),
      /** Nur Tests (Brief 14): die genannten Momente an idx+1, idx+2 ... legen und den Vorrat neu füllen */
      arrange: (ids: string[]) => {
        const at = idxRef.current;
        // Auch schon gespielte Momente (hinter idx) lassen sich wieder nach vorn holen: sie stehen dann als Kopie vor dem Rest
        const have = ids.filter((id) => queue.current.some((x) => x.id === id));
        const rest = queue.current.slice(at + 1).filter((x) => !have.includes(x.id));
        applyQueue([...queue.current.slice(0, at + 1), ...have.map((id) => queue.current.find((x) => x.id === id)!), ...rest]);
        fillPoolRef.current();
        return have.length;
      },
      preload: () => ({ ids: pre?.ids() ?? [], stats: pre?.stats() ?? { n: 0, bytes: 0 }, poor: poorRef.current, log: pre?.log.slice(-200) ?? [], net: pre?.netSamples() ?? [], local: slots.current.slice(0, SLOTS).map((x) => !!x.player?.isLocal?.()) }),
    };
  });

  if (pool.length && !queue.current.length) ensureQueue(queueAhead(rateRef.current));

  // Runde 84 (Deck-Modus): nach jedem Zeichnen (data-tap, data-hold, aria-hidden ändern sich mit React) Sichtbarkeit und Lage des Decks sofort neu bestimmen, vor dem nächsten Bild.
  // Sonst bliebe zwischen dem Wegfall der Tippfläche und dem nächsten Frame des Decks ein Bild ohne Standbild und ohne Deck.
  useLayoutEffect(() => {
    if (!deckForm) return;
    ytDeck().refresh();
  });
  // Runde 83 (Handy, Text-Reiter): der Text folgt nicht dem Finger (er scrollt). Beim Wechsel zu einem anderen Text ohne Vorschau blendet der neue Inhalt wie in Audio und Video ein:
  // Deckkraft 0,6 auf 1 und höchstens 12 px Versatz auf 0 (Weiter von unten), 120 ms (100 ms bei reduzierter Bewegung), nur opacity und transform.
  // Runde 94: Nach einem Wisch steht die Nachbarkarte seit Runde 90 schon als fertige Vorschau da (.vtext-page next bzw. prev). Dann kein Effekt, sonst fiele die sichtbare Karte auf 0,6 und spränge 12 px (Sprung am Ende).
  // Der Effekt läuft nur noch für Wechsel ohne Vorschau (Tippen auf Weiter, Sprung um einen Moment, Tastatur). Erster Aufbau, Reiterwechsel und Sprünge über mehr als einen Moment bleiben ohne Bewegung.
  const textSeen83 = useRef<{ id: string; idx: number } | null>(null);
  useLayoutEffect(() => {
    const mm = queue.current[idx];
    const cur = ph && !desk && form === 'text' && !forYou && !recall && mm ? { id: mm.id, idx } : null;
    const last = textSeen83.current;
    textSeen83.current = cur;
    const previewed = !!cur && previewCommitId.current === cur.id;
    previewCommitId.current = null;
    if (previewed || !cur || !last || last.id === cur.id || Math.abs(cur.idx - last.idx) !== 1) return;
    const col = textBox.current;
    if (!col || typeof col.animate !== 'function') return;
    const reduced = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const dir = cur.idx > last.idx ? 1 : -1;
    col.getAnimations().forEach((a) => a.cancel());
    col.animate(
      reduced ? [{ opacity: CARD_FADE }, { opacity: 1 }] : [{ opacity: CARD_FADE, transform: `translate3d(0, ${incomingShift(0, dir)}px, 0)` }, { opacity: 1, transform: 'translate3d(0, 0, 0)' }],
      { duration: reduced ? 100 : 120, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue.current[idx]?.id, form, ph, desk, forYou, !!recall]);

  // Neuer Index: die Seiten bekommen neue Versätze, die Bühne geht im selben Commit auf 0. Das Bild bleibt pixelgleich.
  useLayoutEffect(() => {
    if (mot.current.raf || dragging.current) return;
    endMotion();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx]);
  useEffect(
    () => () => {
      stopMotion();
      saveGate.busy = false;
      window.cancelAnimationFrame(meter.current.raf);
      window.clearTimeout(meter.current.tail);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Text-Reiter (Handy, Brief 18, Issue 41): der Text passt auf einen Bildschirm. Gemessen wird immer der volle Text in der unsichtbaren Messkopie (.vtext-measure),
  // die dieselbe Fläche und Schrift hat wie der sichtbare Text. Erst die drei Schriftstufen, passt keine, der Schnitt am letzten sichtbaren Satzende.
  // Kein Satzende sichtbar (ein einziger langer Satz): Notnagel per Zeilenzahl. Die Messung hängt nicht vom Ergebnis ab, darum keine Schleife.
  useLayoutEffect(() => {
    if (form !== 'text' || deskRef.current || phoneRef.current) {
      truncRef.current = false;
      setTextFit(FIT_FULL);
      return;
    }
    const col = textBox.current?.querySelector<HTMLElement>('.vtext-col');
    const meas = col?.querySelector<HTMLElement>('.vtext-measure');
    if (!col || !meas) return;
    let last: TextFit | null = null;
    let dead = false;
    const put = (f: TextFit) => {
      if (dead) return;
      col.dataset.step = String(f.step);
      truncRef.current = isTruncated(f);
      if (last && sameFit(last, f)) return;
      last = f;
      setTextFit(f);
    };
    /** Position eines Zeichens im Textknoten der Messkopie */
    const nodeAt = (offset: number): { node: Text; at: number } | null => {
      const walker = document.createTreeWalker(meas, NodeFilter.SHOW_TEXT);
      let seen = 0;
      for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
        const len = n.data.length;
        if (offset < seen + len) return { node: n, at: offset - seen };
        seen += len;
      }
      return null;
    };
    /** Unterkante der Zeile, in der das Zeichen vor end steht (Fensterkoordinaten), 0 wenn es nicht gerendert ist */
    const lineBottom = (end: number, lh: number): number => {
      const p = nodeAt(end - 1);
      if (!p) return 0;
      const r = document.createRange();
      r.setStart(p.node, p.at);
      r.setEnd(p.node, p.at + 1);
      const rr = r.getBoundingClientRect();
      // Das Zeichen misst nur seinen Schriftkasten, die Zeile ist höher: die ganze Zeile muss in die Fläche passen
      return rr.height > 0 ? rr.bottom + Math.max(0, (lh - rr.height) / 2) : 0;
    };
    const fit = () => {
      if (dead) return;
      // Issue 53: alle Stufen von groß nach klein messen, die größte passende nehmen
      const fits: boolean[] = [];
      for (let step = 0; step < TEXT_STEPS; step++) {
        col.dataset.step = String(step);
        fits.push(meas.scrollHeight <= meas.clientHeight + 1);
      }
      const whole = pickStep(fits);
      if (whole !== null) return put({ step: whole, cut: null, clamp: false });
      // Keine Stufe fasst den Text: Schnitt am letzten sichtbaren Satzende, je Stufe gemessen, Wahl nach Leerraum unter dem Schnitt (Issue 53)
      const full = meas.textContent ?? '';
      const ends = sentenceEnds(full);
      const cuts: (number | null)[] = [];
      const empty: number[] = [];
      const lhs: number[] = [];
      for (let step = 0; step < TEXT_STEPS; step++) {
        col.dataset.step = String(step);
        const box = meas.getBoundingClientRect();
        const lh = parseFloat(getComputedStyle(meas).lineHeight) || 23;
        lhs.push(lh);
        const cut = fitCut(ends, (end) => {
          const b = lineBottom(end, lh);
          return b > 0 && b <= box.bottom + 1;
        });
        cuts.push(cut);
        empty.push(cut === null ? Infinity : Math.max(0, box.bottom - lineBottom(cut, lh)));
      }
      const step = pickCutStep(empty, meas.clientHeight);
      col.dataset.step = String(step);
      const cut = cuts[step];
      if (cut !== null) return put({ step, cut, clamp: false });
      col.style.setProperty('--lines', String(Math.max(1, Math.floor(meas.clientHeight / lhs[step]))));
      put({ step, cut: null, clamp: true });
    };
    fit();
    // Die Lesefläche schrumpft, wenn der Hook nach dem Nachladen seiner Schrift (Source Serif 4) höher wird: dann noch einmal messen
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    ro?.observe(col);
    const read = col.querySelector<HTMLElement>('.vtext-read');
    if (read) ro?.observe(read);
    // Issue 53: der Block in der Messkopie ändert seine Höhe, sobald eine Schrift nachkommt (Noto Sans Arabic, Amiri) oder das Layout sich sonst bewegt. Dann noch einmal messen.
    const inner = meas.querySelector<HTMLElement>('.vtext-measure-in');
    if (inner) ro?.observe(inner);
    // Schriften kommen nachgeladen: nach document.fonts.ready und nach jeder weiteren Ladung noch einmal messen
    const fonts = document.fonts;
    fonts?.ready.then(fit).catch(() => {});
    fonts?.addEventListener?.('loadingdone', fit);
    return () => {
      dead = true;
      ro?.disconnect();
      fonts?.removeEventListener?.('loadingdone', fit);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue.current[idx]?.id, form, forYou]);
  // Runde 48: Text-Reiter am Handy, jeder Text auf eine Seite (Stufen, kein inneres Scrollen)
  usePhoneTextFit(textBox, ph && form === 'text' && !forYou, queue.current[idx]?.id, (l) => diag.current.push(l));
  // Runde 90: die Textkarten der Nachbarn werden schon im Stand gemessen (gleiche Fläche, gleiches Ergebnis), damit sie beim Wischen fertig gesetzt ankommen
  usePhoneTextFit(textGhostNext, ph && form === 'text' && !forYou, queue.current[idx + 1]?.id, noopLog, true);
  usePhoneTextFit(textGhostPrev, ph && form === 'text' && !forYou, queue.current[idx - 1]?.id, noopLog, true);
  // Runde 90: Text-Reiter am Handy, die Karte folgt dem Finger wie im Audio-Reiter. Inneres Scrollen eines langen Textes bleibt: der Kartenwechsel beginnt nur, wenn der Text beim Aufsetzen
  // schon am Ende (Wisch nach oben) oder am Anfang (Wisch nach unten) stand. Waagerecht wechselt der Reiter wie bisher. Berührungs-Ereignisse statt Zeiger, weil der Browser sonst das Scrollen übernimmt.
  const hasText = form === 'text' && !!queue.current[idx] && !forYou;
  // Die Handler des Effekts rufen immer die Fassung des jüngsten Renders (die Listener werden nur bei [ph, hasText] neu gebunden)
  const tx = useRef({ settle, swipeTab, startMeter, stopMeter, stopMotion, paint, canNext, canPrev });
  tx.current = { settle, swipeTab, startMeter, stopMeter, stopMotion, paint, canNext, canPrev };
  useEffect(() => {
    const el = textBox.current;
    if (!ph || !hasText || !el) return;
    const t = { x: 0, y: 0, mode: '' as '' | 'drag' | 'scroll' | 'h' | 'off', top: false, end: false, base: 0, h: 0, dx: 0, dy: 0 };
    let tap = false;
    const onStart = (e: TouchEvent) => {
      t.mode = 'off';
      if (e.touches.length !== 1) return;
      // Der Seitenwechsel wird gerade übernommen (eine Zeichnung lang): kein neuer Griff
      if (mot.current.busy && !mot.current.raf) return;
      const grabbed = !!mot.current.raf;
      if (grabbed) {
        tx.current.stopMotion();
        mot.current.busy = false;
      }
      const c = e.touches[0];
      // Runde 97: ein Griff auf einer eigenen Tippfläche (Haken) wird erst jenseits der Tipp-Schwelle zum Wisch
      tap = !grabbed && !!(e.target as Element).closest?.('[data-taptarget]');
      Object.assign(t, { x: c.clientX, y: c.clientY, mode: grabbed ? 'drag' : '', top: el.scrollTop <= 0, end: textEndReached(el.scrollTop, el.clientHeight, el.scrollHeight), base: mot.current.y, h: dragEl.current?.clientHeight || window.innerHeight, dx: 0, dy: 0 });
      vel89.current.reset();
      vel89.current.push(e.timeStamp, c.clientY);
      // eine Nachbarkarte, die der Leerlauf noch nicht gemessen hat, jetzt messen (vor dem ersten Bild der Bewegung)
      fitPhoneTextNow(textGhostNext.current);
      fitPhoneTextNow(textGhostPrev.current);
      tx.current.startMeter();
      if (grabbed) {
        dragging.current = true;
        saveGate.busy = true;
      }
    };
    const onMove = (e: TouchEvent) => {
      if (t.mode === 'off' || e.touches.length < 1) return;
      const c = e.touches[0];
      t.dx = c.clientX - t.x;
      t.dy = c.clientY - t.y;
      vel89.current.push(e.timeStamp, c.clientY);
      if (tap && !t.mode && Math.hypot(t.dx, t.dy) <= APPLY_TAP_SLOP) return;
      if (!t.mode && (Math.abs(t.dy) > 4 || Math.abs(t.dx) > 4)) {
        if (isFlat(t.dx, t.dy)) t.mode = 'h';
        else if ((t.dy < 0 && t.end && tx.current.canNext()) || (t.dy > 0 && t.top && tx.current.canPrev())) {
          t.mode = 'drag';
          dragging.current = true;
          saveGate.busy = true;
        } else t.mode = 'scroll';
      }
      // Runde 106: natives Scrollen zählt als Bewegung, der Sync wartet
      if (t.mode === 'scroll') scrollMoved(performance.now());
      if (t.mode === 'drag') {
        saveGate.busy = true;
        if (e.cancelable) e.preventDefault();
        tx.current.paint(dragOffset(t.base + t.dy, t.h, tx.current.canNext(), tx.current.canPrev()));
      }
    };
    const onEnd = (e: TouchEvent) => {
      const mode = t.mode;
      t.mode = 'off';
      if (mode === 'off') return;
      if (mode === 'scroll') scrollStopped(performance.now());
      if (mode === 'drag' && dragging.current) {
        dragging.current = false;
        const y = mot.current.y;
        const v = vel89.current.at();
        const res = decideRelease(y, v, t.h, tx.current.canNext(), tx.current.canPrev());
        tx.current.settle(res === 'next' ? 1 : res === 'prev' ? -1 : 0, v);
        return;
      }
      tx.current.stopMeter(false);
      if (mode === 'h' && e.type === 'touchend') tx.current.swipeTab(t.dx, t.dy);
    };
    const onCancel = (e: TouchEvent) => {
      const mode = t.mode;
      t.mode = 'off';
      if (mode === 'scroll') scrollStopped(performance.now());
      if (mode === 'drag' && dragging.current) {
        dragging.current = false;
        tx.current.settle(0, 0);
      } else tx.current.stopMeter(false);
      void e;
    };
    // Runde 103: ein zweiter Finger (auch neben der Textkarte) bricht wie touchcancel ab, sonst bliebe die Karte verschoben stehen
    const onSecond = (e: TouchEvent) => {
      if (e.touches.length > 1 && t.mode !== 'off') onCancel(e);
    };
    // Runde 107: ein langer Text (data-tscroll="yes") rollt nach dem Loslassen nativ weiter, jedes scroll-Ereignis frischt das Signal auf. Mit Finger auf der Karte gilt die lange Frist, ohne der Nachlauf.
    const onScroll = () => (t.mode === 'scroll' ? scrollMoved : scrollStopped)(performance.now());
    window.addEventListener('touchstart', onSecond, { capture: true, passive: true });
    el.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd, { passive: true });
    el.addEventListener('touchcancel', onCancel, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onSecond, { capture: true });
      el.removeEventListener('scroll', onScroll);
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onCancel);
      if (t.mode === 'scroll') scrollStopped(performance.now());
      // Endet der Effekt mitten im Ziehen (Drehen, Wechsel von ph, Reiter oder For-you): Bewegung sauber beenden, kein Kartenwechsel
      if (t.mode === 'drag' || dragging.current) {
        t.mode = 'off';
        const A = tx.current;
        A.stopMotion();
        mot.current.busy = false;
        dragging.current = false;
        saveGate.busy = false;
        A.paint(0);
        A.stopMeter(false);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ph, hasText]);
  // Runde 50: iPhone-App, Rückfall bei zu kurzem Fenster (data-ph-short), Abstand oben (--ph-clear), Diagnose-Zeile "vp: ..."
  usePhoneViewport(ph, (l) => diag.current.push(l));
  useLayoutEffect(() => {
    // Hook nie kürzen: mehr als drei Zeilen in Normalgröße, dann eine Stufe kleiner
    const el = hookEl.current;
    if (!el) return;
    el.dataset.step = '0';
    el.dataset.step = String(hookStep(Math.round(el.scrollHeight / HOOK_LINE_PT[0])));
  }, [queue.current[idx]?.id, form, forYou]);
  // Im Desktop-Modus bleibt die Caption im Panel offen, bis man sie schließt
  useEffect(() => {
    if (!deskRef.current) setCapOpen(false);
  }, [idx, form]);

  const focusOn = focusActive(focus, clockNow().getTime());
  // Runde 47: eine Zeile je Ankunft auf der Endseite (Zahlen für die Frage, warum nichts mehr kommt)
  const endShown = allPool.length > 0 && formPool.length > 0 && (!pool.length || !queue.current[idx]);
  const endKey = endShown ? `${form}|${idx}|${focusOn && focus ? focusLabel(focus) : ''}` : '';
  const endNoted = useRef('');
  useEffect(() => {
    // Der Fokus-Effekt davor kann die Warteschlange schon neu gefüllt haben: dann ist es keine Ankunft auf der Endseite
    const key = endKey && (!pool.length || !queue.current[idxRef.current]) ? endKey : '';
    if (endNoted.current === key) return;
    endNoted.current = key;
    if (!key) return;
    diag.current.push(
      endDiagLine(
        endStats({
          form,
          formAll: filterPool(rawPool, form),
          formPool,
          focused: pool,
          seen: stateRef.current.momentSeen,
          muted: stateRef.current.mutedChannels,
          rejected: stateRef.current.momentRejected,
          badVideos: bad.current,
          used: cursor.current?.used ?? new Set<string>(),
          focus: focusOn && focus ? focusLabel(focus) : null,
          queue: queue.current.length,
          idx,
        }),
      ),
    );
  });
  const headEl = (
    <Head form={form} setForm={setForm} rate={rateOf(state.settings)} onRate={cycleRate} focusText={focusOn && focus ? focusTabText(focus, clockNow().getTime()) : null} onClearFocus={() => clearFocus()} onFocusSheet={() => setFocusSheet(true)} phone={ph ? { text: `Today ${state.dayCount?.[today]?.seen ?? 0}`, line: todayLine(state.dayCount?.[today], true), onMenu: phone!.onMenu } : undefined} />
  );
  // Entscheidung 45: sind alle ungesehenen Momente der Form in dieser Sitzung gesperrt, wartet die Endseite aufs Netz (Video und Audio)
  const unseenHere = unseenCount(allPool, form, state.momentSeen, state.mutedChannels);
  const blockedHere = blockedCount(allPool, form, state.momentSeen, state.mutedChannels, bad.current);
  const waiting = blockedHere > 0 && blockedHere === unseenHere ? blockedHere : 0;
  const endCounts = Object.fromEntries(otherForms(form).map((f) => [f, unseenCount(allPool, f, state.momentSeen, state.mutedChannels)])) as Record<Form, number>;
  if (!allPool.length) return <Empty text="No moments in the pool yet. The daily run fills it." page />;
  if (!formPool.length)
    return (
      <div className="vfeed" ref={dragEl}>
        {headEl}
        <Empty text={emptyFormLine(form)} />
      </div>
    );
  // Leerer Fokus: sauberes Ende mit "Clear focus" (Entscheidung 39)
  if (!pool.length)
    return (
      <div className="vfeed" ref={dragEl}>
        {headEl}
        <EndPage form={form} counts={endCounts} waiting={waiting} setForm={setForm} focus onClearFocus={() => clearFocus()} />
      </div>
    );
  if (error) return <Empty text={`${error}. Moments need internet.`} page />;
  if (!queue.current.length)
    return (
      <div className="vfeed" ref={dragEl}>
        {headEl}
        <EndPage form={form} counts={endCounts} waiting={waiting} setForm={setForm} focus={focusOn} onClearFocus={() => clearFocus()} />
      </div>
    );

  const statusKind = statusOf({ offline: !online, syncError, loading: loading || (deckWait && form === 'audio'), nextReady: nextReady && form === 'video', background: bgShown && form === 'audio', muted: hint && form !== 'text' });
  const m = queue.current[idx];
  shownId.current = m?.id ?? '';
  const recallEl = recall ? <RecallCard key={recall.m.id + String(recall.review)} m={recall.m} review={recall.review} read={recall.read} rng={rng.current!} onAnswer={answerRecall} onClose={closeRecall} onSkip={skipRecallCard} onDiag={(line) => diag.current.push(line)} keys={!!desk} ctl={recallCtl} origin={!!desk && form !== 'text'} noImg={ph} /> : null;
  const saved = m && !!state.savedMoments[m.id];
  const liked = !!m && !!state.momentLiked?.[m.id];
  const captionsRule = !!m && form !== 'text' && captionsShown(form === 'audio' ? 'on' : state.settings.captionMode, m);
  deskCapsRule.current = captionsRule;
  // Mac-Ansicht: Taste C kehrt die Regel um (nur mit Cues)
  const captionsOn = desk || ph ? !!m && form !== 'text' && hasCues(m) && (deskCaps ?? captionsRule) : captionsRule;
  /** Audio-Reiter (Handy): Untertitel, Fortschritt, Transport, Quellzeile und Hook stehen in einer Spalte im Fluss, jede Ebene mit eigenem Platz (Brief 17, Issue 38) */
  const stackOn = form === 'audio' && !desk && !ph && !!m && !forYou;
  const audioRtl = form === 'audio' && !!m?.cues?.some((c) => isArabic(c[1]));

  const captionEl = !desk && captionsOn && caption && !forYou ? (

        <div className={`vcaption pointer-events-none ${m?.audio ? 'vcaption-audio' : form === 'audio' ? 'vcaption-big' : ''} ${isArabic(caption) ? 'vcaption-rtl' : ''}`} data-testid="caption">
          {captionLines(caption).map((line, k) => (
            <span key={k} dir={isArabic(line) ? 'rtl' : 'ltr'} lang={isArabic(line) ? 'ar' : 'en'} style={{ display: 'block' }}>{line}</span>
          ))}
        </div>
      
  ) : null;
  const ctrlEl = m && !forYou && form === 'audio' && !desk && !ph ? (

        <div
          className="vctrl"
          data-testid="audio-controls"
          onPointerDown={(e) => { onDown(e); ctrlDown.current = true; }}
          onPointerMove={onMove}
          onPointerCancel={cancelGesture}
        >
          <div className="vtimes">
            <span>{atTime(Math.round(progress * Math.max(0, m.end - m.start)))}</span>
            {rateOf(state.settings) > 1 && <span>{rateOf(state.settings)}x</span>}
            <span>{atTime(Math.max(0, m.end - m.start))}</span>
          </div>
          <div className="vtransport">
            <button type="button" aria-label="Previous moment" data-testid="ctl-prev" onClick={() => { if (!gestureUsed.current) { tapMove.current = true; goTo(idxRef.current - 1); } }}><Icon name="skip-back" size="var(--icon)" /></button>
            <button type="button" className="vplaybtn" aria-label={paused ? 'Play' : 'Pause'} data-testid="ctl-play" onClick={() => { if (!gestureUsed.current) togglePlay(); }}><Icon name={paused ? 'play' : 'pause'} size="var(--s-8)" /></button>
            <button type="button" aria-label="Next moment" data-testid="ctl-next" onClick={() => { if (!gestureUsed.current) { tapMove.current = true; goTo(idxRef.current + 1); } }}><Icon name="skip-forward" size="var(--icon)" /></button>
          </div>
        </div>
      
  ) : null;
  const infoEl = m && !forYou && form !== 'text' && !desk && !ph ? (

        <div className="vinfo pointer-events-none">
          <div
            className="vinfo-tap"
            data-testid="info-tap"
            onPointerDown={(e) => { onDown(e); infoDown.current = true; }}
            onPointerMove={onMove}
            onPointerCancel={cancelGesture}
          >
            <div className="vchannel" data-testid="speaker-line">
              <span className="vdot" aria-hidden="true" />
              <span style={{ color: AREA_COLOR[m.area] }}>{AREA_LABEL[m.area]}</span>
              <span className="vspeaker">{speakerLine(m.channel)}</span>
            </div>
            <div className="vtitle" data-testid="hook" ref={hookEl}>{m.hook}</div>
          </div>
        </div>
      
  ) : null;

  /** Runde 97: "Apply today" für den Tag des Tipps abhaken oder zurücknehmen. Die Protokollzeile nennt weder Moment noch Text.
   *  Während die Karte fährt, schaltet nichts. Ist seit dem Zeichnen ein neuer Tag angebrochen (shown), wird nur neu gezeichnet: der Tipp galt dem Stand von gestern. */
  const markApplied = (id: string, done: boolean, shown: string) => {
    if (moving()) return;
    const day = dayKey(clockNow());
    if (day !== shown) {
      rerender();
      diag.current.push('apply: day changed');
      return;
    }
    navigator.vibrate?.(done ? 10 : 8);
    update((s) => {
      const next = setApplied(s.applyDone, id, day, done, Date.now());
      return next === s.applyDone ? s : { ...s, applyDone: next };
    });
    diag.current.push(done ? 'apply: done' : 'apply: undone');
  };

  /** Runde 90: Inhalt einer Textkarte (echte Karte und Vorschau der Nachbarn teilen denselben Aufbau, damit beim Einrasten nichts umbricht) */
  const textBody = (m: Moment, ghost = false) => {
    // Runde 50: Takeaway am Handy, Zitat, eine Metazeile, eine Karte (kein excerpt mit allem, keine zweite Quellenzeile)
    const tk = ph && !desk && isTakeaway(m) ? takeawayParts(m, cleanText(momentText(m))) : null;
    // Runde 102: breite Ansicht, Takeaway mit Herkunft oder Anwendung im Fuß: der Zitatblock zeigt nur das Zitat ("" = kein Block, Runde 101)
    const dq = desk ? takeawayDeskQuote(m, cleanText(momentText(m))) : null;
    const t = cleanText(tk ? tk.body : (dq ?? momentText(m)));
    const ar = isArabic(t);
    const sl = desk || tk ? null : sourceLine(m);
    const deskText = !!desk || ph;
    const label = sl ? `${sl.prefix}${sl.text}` : '';
    // Arabisch (Entscheidung 22, Issue 43): Verse in { } in Amiri, Erklärtext in Noto Sans Arabic. Lateinisch bleibt ein Stück.
    const pieces = (txt: string) => (ar ? versePieces(txt).map((pc, k) => (pc.verse ? <span key={k} className="verse" data-testid={ghost ? undefined : 'verse'}>{pc.text}</span> : <Fragment key={k}>{pc.text}</Fragment>)) : txt);
    const bodyCls = `vtext-body ${ar ? 'vtext-rtl' : ''}`;
    const shown = deskText ? t : cutText(t, textFit.cut);
    // Runde 80: am Handy (nicht Mac) ein Absatzblock je Absatz der Daten, Sätze laufen im Fließtext hintereinander
    const body = t && ph && !desk ? (
      <div className={bodyCls} dir={ar ? 'rtl' : 'ltr'} lang={ar ? 'ar' : 'en'} data-testid={ghost ? undefined : 'text-body'}>
        {textParagraphs(t, !!tk).map((pp, k) => (
          <p key={k} className="ptx-para">{pieces(pp)}</p>
        ))}
      </div>
    ) : t ? (
      <p className={bodyCls} dir={ar ? 'rtl' : 'ltr'} lang={ar ? 'ar' : 'en'} data-cut={!deskText && isTruncated(textFit) ? '' : undefined} data-clamp={!deskText && textFit.clamp ? '' : undefined} data-testid={ghost ? undefined : 'text-body'}>
        {pieces(shown)}
      </p>
    ) : tk && (tk.meta || tk.apply) ? null : ( // Runde 96: kein Platzhalter, wenn der Takeaway-Fuß etwas zeigt
      <p className="vtext-body vtext-empty" data-testid={ghost ? undefined : 'text-body'}>No text for this moment yet.</p>
    );
    const content = (
      <>
        {!deskText && (
          <>
            <div className="vkicker">{AREA_LABEL[m.area]} · {topicLabel(m.topic)}</div>
            <h2 className="vtext-hook">{cleanText(m.hook)}</h2>
          </>
        )}
        {desk && <DeskTextHead m={m} speaker={speakerLine(m.channel)} />}
        {ph && <PhoneTextHead m={m} speaker={speakerLine(m.channel)} ghost={ghost} />}
        {deskText ? (
          dq !== '' && body && <div className="dtx-quote" dir={ar ? 'rtl' : 'ltr'} lang={ar ? 'ar' : 'en'}>{body}</div>
        ) : (
          /* Lesefläche: sichtbarer Text und darunter die unsichtbare Messkopie mit dem ganzen Text (gleiche Fläche, gleiche Stufe) */
          <div className="vtext-read">
            {body}
            {t && (
              <p className={`${bodyCls} vtext-measure`} dir={ar ? 'rtl' : 'ltr'} lang={ar ? 'ar' : 'en'} aria-hidden="true">
                <span className="vtext-measure-in">{pieces(t)}</span>
              </p>
            )}
          </div>
        )}
        {sl &&
          (sl.url ? (
            <a className="vtext-source" data-testid={ghost ? undefined : 'text-source'} href={sl.url} target="_blank" rel="noopener noreferrer">{label}</a>
          ) : (
            <p className="vtext-source" data-testid={ghost ? undefined : 'text-source'}>{label}</p>
          ))}
        {tk ? <PhoneTextFoot meta={tk.meta} apply={tk.apply} area={m.area} ghost={ghost} done={isApplied(state.applyDone, m.id, today)} onDone={ghost ? undefined : (next) => markApplied(m.id, next, today)} /> : deskText && <DeskTextFoot m={m} />}
      </>
    );
    return deskText ? content : <div className="vtext-col" data-step={textFit.step}>{content}</div>;
  };

  /** Runde 45: Kopf der iPhone-Ansicht (Chip, Kanal, Hook): ein Tipp öffnet den Kontext, Wisch und langes Drücken gelten wie überall (wie infoEl) */
  const phInfo = { onPointerDown: (e: React.PointerEvent) => { onDown(e); infoDown.current = true; }, onPointerMove: onMove, onPointerCancel: cancelGesture };
  const phNotes = ph && notesRow(prompt, form, !forYou, unsent(state.feedbackNotes).length);

  return (
    <div className="vfeed" ref={dragEl} data-form={form} data-phone={ph ? '' : undefined} data-area={ph && active && m ? m.area : undefined} data-recall={ph && active && m && recall && !desk ? '' : undefined} data-statusrow={ph && statusKind ? '' : undefined} data-rtl={audioRtl ? '' : undefined} data-notes={notesRow(prompt, form, !forYou, unsent(state.feedbackNotes).length) ? '' : undefined} data-surface={form === 'text' && !ph ? 'page' : 'media'} style={{ ['--area' as string]: m ? AREA_COLOR[m.area] : 'var(--on-media)' }}>
      <div className="vstage" ref={stageEl}>
      {slots.current.slice(0, SLOTS).map((slot, s) => {
        const j = slot.index;
        const mm = queue.current[j];
        const offset = single ? 0 : j - idx;
        const isCur = offset === 0;
        return (
          <div
            key={s}
            ref={(el) => (slot.el = el)}
            className="vslot"
            data-slot={s}
            // Runde 89b: jede Karte der Bühne trägt ihre eigene Farbwelt (Handy-Ansicht), sie wandert mit der Karte
            data-world={ph && mm && mm.form !== 'text' ? mm.area : undefined}
            style={{ ['--off' as string]: offset }}
            aria-hidden={!isCur}
            // Issue 46: Pausiert der YouTube-Player, zeigt iOS darüber Logo, Titel, Avatar und die nächste Folge. Das Standbild deckt die Karte dann ab, der Player pausiert darunter.
            data-paused={isCur && paused && !forYou && !desk && mm && mm.form !== 'text' && !mm.audio && streamKind(mm) === 'youtube' ? '' : undefined}
            // Brief 23 (iOS, Variante c): der Player hat sich selbst angehalten und der Weiterstart griff nicht. Standbild und Tippfläche, kein YouTube-Element.
            data-tap={isCur && !!tapPlay && !!mm && tapPlay === mm.id && !forYou ? '' : undefined}
          >
            <div className="vframe">
              <div ref={(el) => (slot.host = el)} />
            </div>
            {posterOf(mm, ph && form === 'audio' ? (offset === 0 || offset === 1 ? 'art' : 'none') : undefined, ph && offset !== 0)}
            <div
              ref={(el) => (slot.cover = el)}
              className="vcover"
              data-testid="vcover"
              aria-hidden="true"
              style={{
                position: 'absolute',
                zIndex: 2,
                pointerEvents: 'none',
                visibility: 'hidden',
              }}
            >
              <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: COVER_TOP, background: 'var(--tab-bg, #000)' }} />
              <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: COVER_BOTTOM, background: 'var(--tab-bg, #000)' }} />
            </div>
            {isCur && paused && !forYou && (
              <Icon name="play" size="var(--s-16)" className="vplay" label="Pausiert" />
            )}
            {isCur && !paused && !!mm && tapPlay === mm.id && !forYou && (
              <>
                <Icon name="play" size="var(--s-16)" className="vplay" label="Tap to play" />
                <div className="vtap" data-testid="tap-to-play" aria-hidden="true">Tap to play</div>
              </>
            )}
          </div>
        );
      })}
      {/* Geister: der vorige Moment (nur Vorschaubild, er wird erst beim Zurückwischen zum Player) und hinter dem letzten Moment die Endseite */}
      {!single && form !== 'text' && queue.current[idx - 1] && (
        <div className="vslot vghost" data-world={ph && queue.current[idx - 1].form !== 'text' ? queue.current[idx - 1].area : undefined} style={{ ['--off' as string]: -1 }} aria-hidden="true">
          {posterOf(queue.current[idx - 1], ph && form === 'audio' ? 'none' : undefined, ph)}
        </div>
      )}
      {!single && form !== 'text' && idx === queue.current.length - 1 && (
        <div className="vslot vghost" style={{ ['--off' as string]: 1 }} aria-hidden="true">
          <EndPage form={form} counts={endCounts} waiting={waiting} setForm={setForm} focus={focusOn} onClearFocus={() => clearFocus()} ghost />
        </div>
      )}
      </div>

      {!stackOn && !ph && <div className="vtrack" />}
      {headEl}
      {form === 'text' && m && !forYou && (ph ? (
        // Runde 90: am Handy eine Hülle mit drei Seiten (voriger, aktueller, nächster Text). Die Hülle bewegt sich beim Wischen mit dem Finger, die Nachbarkarten stehen fertig gesetzt eine Höhe darüber und darunter.
        <div className="vtext-wrap" ref={textWrapEl}>
          <div className="vtext-page" data-pos="cur">
            <div
            ref={textBox}
            tabIndex={desk ? 0 : undefined}
            className="vtext no-callout"
            data-area={m.area}
            data-world={ph ? m.area : undefined}
            data-testid="text-view"
            onScroll={checkTextEnd}
            onTouchStart={ph ? undefined : (e) => {
              const el = e.currentTarget;
              tt.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, top: !(desk || ph) || el.scrollTop <= 0, end: !(desk || ph) || textEndReached(el.scrollTop, el.clientHeight, el.scrollHeight) };
            }}
            onTouchEnd={ph ? undefined : (e) => {
              const dx = e.changedTouches[0].clientX - tt.current.x;
              const dy = e.changedTouches[0].clientY - tt.current.y;
              if (swipeTab(dx, dy)) return;
              const sw = swipeOf(dx, dy);
              if (sw === 'next' && tt.current.end) goTo(idxRef.current + 1);
              else if (sw === 'prev' && tt.current.top) goTo(idxRef.current - 1);
            }}
            onDoubleClick={(e) => {
              window.clearTimeout(textTap.current);
              likeAt(e.clientX, e.clientY);
            }}
            onClick={(e) => {
              // Gekürzter Text (Brief 18): ein Tipp auf den Text öffnet das Blatt mit dem ganzen Text. Der Doppeltipp (Herz) fängt ihn in den ersten 300 ms ab.
              // Die Quellenzeile (Link) und Knöpfe gehören sich selbst.
              if (desk || ph || !truncRef.current || (e.target as Element).closest('a, button')) return;
              window.clearTimeout(textTap.current);
              textTap.current = window.setTimeout(() => setCapOpen(true), 300);
            }}
        >
            {textBody(m)}
        </div>
          </div>
          {/* Runde 90: die echte Karte steht zuerst im DOM (Tests und Lesehilfen finden sie zuerst), die Vorschauen folgen */}
          {(['prev', 'next'] as const).map((side) => {
            const nb = queue.current[idx + (side === 'next' ? 1 : -1)];
            if (!nb) {
              return side === 'next' && idx === queue.current.length - 1 ? (
                <div key="end" className="vtext-page" data-pos="next" aria-hidden="true" {...({ inert: '' } as object)}>
                  <EndPage form={form} counts={endCounts} waiting={waiting} setForm={setForm} focus={focusOn} onClearFocus={() => clearFocus()} ghost />
                </div>
              ) : null;
            }
            return (
              <div key={`${side}${nb.id}`} className="vtext-page" data-pos={side} aria-hidden="true" {...({ inert: '' } as object)}>
                <div ref={side === 'next' ? textGhostNext : textGhostPrev} className="vtext no-callout" data-area={nb.area} data-world={nb.area}>
                  {textBody(nb, true)}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div
          ref={textBox}
          tabIndex={desk ? 0 : undefined}
          className="vtext no-callout"
          data-area={m.area}
          data-world={ph ? m.area : undefined}
          data-testid="text-view"
          onScroll={checkTextEnd}
          onTouchStart={ph ? undefined : (e) => {
            const el = e.currentTarget;
            tt.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, top: !(desk || ph) || el.scrollTop <= 0, end: !(desk || ph) || textEndReached(el.scrollTop, el.clientHeight, el.scrollHeight) };
          }}
          onTouchEnd={ph ? undefined : (e) => {
            const dx = e.changedTouches[0].clientX - tt.current.x;
            const dy = e.changedTouches[0].clientY - tt.current.y;
            if (swipeTab(dx, dy)) return;
            const sw = swipeOf(dx, dy);
            if (sw === 'next' && tt.current.end) goTo(idxRef.current + 1);
            else if (sw === 'prev' && tt.current.top) goTo(idxRef.current - 1);
          }}
          onDoubleClick={(e) => {
            window.clearTimeout(textTap.current);
            likeAt(e.clientX, e.clientY);
          }}
          onClick={(e) => {
            // Gekürzter Text (Brief 18): ein Tipp auf den Text öffnet das Blatt mit dem ganzen Text. Der Doppeltipp (Herz) fängt ihn in den ersten 300 ms ab.
            // Die Quellenzeile (Link) und Knöpfe gehören sich selbst.
            if (desk || ph || !truncRef.current || (e.target as Element).closest('a, button')) return;
            window.clearTimeout(textTap.current);
            textTap.current = window.setTimeout(() => setCapOpen(true), 300);
          }}
        >
          {textBody(m)}
        </div>
      ))}
      {ph && form === 'text' && m && !forYou && <AreaThemeColor area={m.area} live={active} />}
      {ph && form === 'text' && m && !forYou && <PhoneTextProgress box={textBox} id={m.id} />}
      {!forYou && !ph && !statusKind && !(prompt && unsent(state.feedbackNotes).length > 0) && (
        <div className="vtoday pointer-events-none" data-testid="today">
          {todayLine(state.dayCount?.[today], true)}
        </div>
      )}
      {!stackOn && !ph && <div className="vprogress" style={{ transform: `scaleX(${progress})` }} />}
      {!forYou && <Status kind={statusKind} form={form} />}

      <div
        className="vgesture no-callout"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={cancelGesture}
        onContextMenu={(e) => e.preventDefault()}
      />

      <div className="vui" ref={uiEl}>
      {m && !forYou && form === 'video' && !desk && !ph && (
        <div className="vsource pointer-events-none" data-testid="source-line">
          <span>{m.videoTitle}</span>
          <span>This cut {atTime(m.start)} to {atTime(m.end)}</span>
        </div>
      )}
      {ph ? null : stackOn ? (
        <div className="vaudio-stack" data-testid="audio-stack">
          <div className="vaudio-sub" data-testid="audio-sub">{captionEl}</div>
          <div className="vaudio-bar">
            <div className="vtrack" />
            <div className="vprogress" style={{ transform: `scaleX(${progress})` }} />
          </div>
          {ctrlEl}
          {infoEl}
        </div>
      ) : (
        <>
          {captionEl}
          {ctrlEl}
          {infoEl}
        </>
      )}

      {ph && m && !forYou && form === 'audio' && (
        <PhoneAudio
          m={m}
          live={active}
          speaker={speakerLine(m.channel)}
          info={phInfo}
          onSource={fullVideoUrl(m) ? openFull : undefined}
          captionsOn={captionsOn}
          hasCaptions={hasCues(m)}
          cueIdx={shownCue.current}
          fallbackText={hasCues(m) ? '' : momentText(m)}
          notes={phNotes}
          onCover={(l) => diag.current.push(l)}
        />
      )}
      {ph && m && !forYou && form === 'video' && (
        <PhoneVideo m={m} live={active} speaker={speakerLine(m.channel)} info={phInfo} onSource={fullVideoUrl(m) ? openFull : undefined} cues={m.cues ?? NO_CUES} cueIdx={shownCue.current} captionsOn={captionsOn && hasCues(m)} rate={rateOf(state.settings)} notes={phNotes} />
      )}
      {/* Runde 83: Vorschau der ankommenden Karte (voriger und nächster Moment) eine Höhe über und unter der echten Karte, sichtbar nur beim Kartenwechsel (data-moving am Feed).
          Runde 89: Aufbau wie die echte Karte (Quelle-Taste, Platz für die Notizzeile, Titelbild), damit beim Einrasten nichts umbricht oder nachrutscht. */}
      {ph && m && !forYou && (form === 'audio' || form === 'video') &&
        (['prev', 'next'] as const).map((side) => {
          const nb = queue.current[idx + (side === 'next' ? 1 : -1)];
          if (!nb || nb.form === 'text') return null;
          const caps = hasCues(nb) && (deskCaps ?? captionsShown(form === 'audio' ? 'on' : state.settings.captionMode, nb));
          return (
            <div key={`${side}${nb.id}`} className="ph-ghost" data-dir={side} data-world={nb.area} aria-hidden="true" {...({ inert: '' } as object)}>
              {form === 'audio' ? (
                <PhoneAudio ghost m={nb} live={false} speaker={speakerLine(nb.channel)} info={NO_INFO} onSource={fullVideoUrl(nb) ? noopSource : undefined} captionsOn={caps} hasCaptions={hasCues(nb)} cueIdx={startCue(nb)} fallbackText={hasCues(nb) ? '' : momentText(nb)} notes={phNotes} />
              ) : (
                <PhoneVideo ghost m={nb} live={false} speaker={speakerLine(nb.channel)} info={NO_INFO} onSource={fullVideoUrl(nb) ? noopSource : undefined} cues={nb.cues ?? NO_CUES} cueIdx={-2} captionsOn={caps} rate={rateOf(state.settings)} notes={phNotes} />
              )}
            </div>
          );
        })}

      {desk && m && !forYou && (
        <DeskCenter
          m={m}
          form={form}
          speaker={speakerLine(m.channel)}
          cover={form === 'audio' ? <Cover className="dc-cover-img" src={thumbOf(m)} fallback={<div className="dc-cover-ph" data-testid="desk-cover-ph" aria-hidden="true">{coverLetter(m.channel)}</div>} /> : null}
          captionsOn={captionsOn}
          hasCaptions={hasCues(m)}
          lyric={lyricLines(m.cues, shownCue.current)}
          fallbackText={hasCues(m) ? '' : momentText(m)}
          subtitle={caption}
          frac={progress}
          paused={paused}
          rate={rateOf(state.settings)}
          seekable={form === 'video'}
          canPrev={idx > 0}
          onPlay={togglePause}
          onPrev={() => { tapMove.current = true; goTo(idxRef.current - 1); }}
          onNext={() => { tapMove.current = true; goTo(idxRef.current + 1); }}
          onRate={cycleRate}
          onSeek={seekFrac}
          onCaptions={() => run('caption')}
        />
      )}

      {!forYou && !desk && !ph && (
        <div className="vactions">
          {/* Leiste (Entscheidung 50, 54): alle Knöpfe sind Pflicht-Tippziele (data-primary) und liegen in den unteren 65 Prozent. Das Blatt More öffnet der letzte Knopf,
              der Wisch nach links gehört seit Brief 16 dem Reiterwechsel. Herz heißt Like, damit More eindeutig das Blatt meint. */}
          <ActionButton testid="like" label="Like" icon="heart" on={liked} onClick={(e) => { const t0 = e.timeStamp; like('button'); recordTap(t0); }} />
          <ActionButton testid="save" label="Save" icon="bookmark-simple" on={saved} onClick={(e) => { const t0 = e.timeStamp; toggleSave(); recordTap(t0); }} />
          <ActionButton testid="share" label="Share" icon="export" on={!!share} fill={false} onClick={(e) => { const t0 = e.timeStamp; openShare(); recordTap(t0); }} />
          {m && fullVideoUrl(m) && <ActionButton testid="source" label="Source" icon="arrow-square-out" on={pulse === 'source'} fill={false} onClick={openFull} />}
          <ActionButton testid="more" label="More" aria="More options" icon="dots-three-circle" fill={false} onClick={() => openNote()} />
        </div>
      )}

      {!m && !forYou && idx >= queue.current.length && (
        <EndPage form={form} counts={endCounts} waiting={waiting} setForm={setForm} focus={focusOn} onClearFocus={() => clearFocus()} onBack={() => navRef.current(queue.current.length - 1)} />
      )}
      </div>

      {ph && m && !forYou && (
        <PhoneAudioBar
          m={m}
          showPlay={form !== 'text'}
          frac={progress}
          paused={paused || !!tapPlay}
          liked={liked}
          saved={!!saved}
          shared={!!share}
          onLike={(e) => { const t0 = e.timeStamp; like('button'); recordTap(t0); }}
          onSave={(e) => { const t0 = e.timeStamp; toggleSave(); recordTap(t0); }}
          onShare={(e) => { const t0 = e.timeStamp; openShare(); recordTap(t0); }}
          onMore={() => openNote()}
          onPlay={phonePlay}
          onPlayDown={phonePlayDown}
        />
      )}

      {capOpen && m && !forYou && !desk && <CaptionSheet m={m} speaker={speakerLine(m.channel)} onClose={() => setCapOpen(false)} onEnd={form === 'text' ? markTextSeen : undefined} flow={ph} />}

      {heart && (
        <svg key={heart.k} className="vheart pointer-events-none" data-testid="heart-burst" style={{ left: heart.x - 48, top: heart.y - 48 }} width="96" height="96" viewBox="0 0 24 24" fill="#fff" aria-hidden="true">
          <path d={HEART} />
        </svg>
      )}

      {ph && active && m && recall && !desk && <RecallThemeColor />}
      {recall && !desk && (() => {
        // Ergänzung 35 (Issue 42), Runde 24: in allen drei Reitern (Text, Video, Audio) ist die Abrufkarte ein eigener Vollbild-Moment unter der Reiterleiste, nie ein Overlay über dem Lesetext oder dem Bild.
        // Oben genau eine Kennzeile (Runde 67, keine zweite Beschriftung), darunter Frage und Antworten als Block senkrecht mittig, der Hook erscheint auf dem Handy nie (Runde 28, 35). Vor der Antwort schließt nur "Skip", nach der Antwort "Next" oder ein Wisch nach oben auf der Karte.
        const peek = formOf(recall.m) === 'text' ? cleanText(momentText(recall.m)) : '';
        return (
          <div className="vrecall-page" data-testid="recall-page" data-area={recall.m.area} style={{ ['--area' as string]: AREA_COLOR[recall.m.area] }}>
            <div className="vrecall-head">
              <RecallTag review={recall.review} day={recall.read} form={formOf(recall.m)} dir={isArabic(recall.m.recall?.question ?? '') ? 'rtl' : 'ltr'} />
              {peek && <RecallTextPeek key={recall.m.id} text={peek} dir={isArabic(peek) ? 'rtl' : 'ltr'} flow={ph} keepSingle={isTakeaway(recall.m)} />}
            </div>
            {recallEl}
          </div>
        );
      })()}
      {desk?.panel &&
        createPortal(
          <DeskSide
            m={m}
            form={form}
            liked={liked}
            saved={!!saved}
            fullscreen={fullscreen}
            hasCaptions={!!m && hasCues(m)}
            seekable={form === 'video'}
            recall={recall ? recallEl : null}
            onLike={() => like('button')}
            onSave={toggleSave}
            onShare={openShare}
            onMore={openNote}
            onOpen={openFull}
            onFullscreen={toggleFullscreen}
          />,
          desk.panel,
        )}
      {desk?.queue &&
        createPortal(
          <DeskQueue rows={upNext(queue.current, idx)} queued={queuedAfter(queue.current, idx)} nowLabel={form === 'text' ? 'reading' : 'playing'} todayText={todayLine(state.dayCount?.[today], true)} onGo={(i) => { tapMove.current = true; goTo(i); }} />,
          desk.queue,
        )}

      {forYou && (
        <div
          className="foryou no-callout"
          data-testid="foryou"
          onPointerUp={() => navRef.current(idxRef.current + 1)}
          style={{ ['--area' as string]: AREA_COLOR[forYou.area] }}
        >
          <div className="foryou-label">FOR YOU</div>
          <p className="foryou-text">{cleanText(forYou.forYou ?? '')}</p>
          <div className="foryou-foot">
            <span>Tap to continue</span>
            <span>6 s</span>
          </div>
        </div>
      )}


      {flash && (
        <div className="toast flash" role="status" data-testid="toast">
          <span>{flash}</span>
        </div>
      )}

      {prompt && !forYou && unsent(state.feedbackNotes).length > 0 && (
        <button type="button" className="vnotes" data-testid="notes-prompt" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onClick={sendNotes}>
          {promptLine(unsent(state.feedbackNotes).length)}
        </button>
      )}

      {share && shareBundle && <ShareSheet info={{ hook: share.hook, channel: share.channel, url: shareBundle.url }} onShare={() => void systemShare()} onShareLink={() => void shareLink()} onCopy={() => void copyShare()} onClose={() => setShare(null)} hint={shareHint} />}
      {focusSheet && <FocusSheet current={focus} now={clockNow().getTime()} onClose={() => setFocusSheet(false)} />}
      {note && <NoteSheet key={note.id} m={note} speaker={speakerLine(note.channel)} onChip={(c, t) => saveNote(note, c, t)} onInput={(c, v) => saveInput(note, c, v)} onDone={(t) => saveNote(note, null, t)} onAsk={() => ask(note)} onCancel={cancelNote} confirm={confirmText} onUndo={undoChannel ? undoMute : null} keys={!!desk} ctl={noteCtl} playback={ph ? { rate: form !== 'text' ? rateOf(state.settings) : undefined, onRate: form !== 'text' ? cycleRate : undefined, cc: form !== 'text' && hasCues(note) ? { on: captionsOn, onToggle: toggleCaps } : undefined, canPrev: idx > 0, onPrev: () => { cancelNote(); phoneGo(idxRef.current - 1); }, onNext: () => { cancelNote(); phoneGo(idxRef.current + 1); } } : undefined} />}
    </div>
  );
}

const HEART = 'M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z';

/** Knopf der Leiste: Kreis 48 px, Phosphor Regular, Zustand an in Akzentfarbe, Bestätigung am Knopf in 150 ms */
function ActionButton({ label, aria, testid, onClick, on, fill = true, icon, disabled }: { disabled?: boolean; label: string; aria?: string; testid: string; onClick: (e: React.MouseEvent) => void; on?: boolean; fill?: boolean; icon: IconName }) {
  return (
    <button
      aria-label={aria ?? label}
      aria-pressed={on === undefined || !fill ? undefined : on}
      data-testid={testid}
      data-on={on ? '1' : undefined}
      data-primary="true"
      disabled={disabled}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onClick={onClick}
      className="vbtn no-callout flex min-h-[var(--hit)] min-w-[var(--hit)] flex-col items-center justify-center"
    >
      <span className="vbtn-ring">
        <Icon name={icon} size="var(--rail-icon)" />
      </span>
      {label && <span className="vlabel">{label}</span>}
    </button>
  );
}

/** Runde 83: Vorschau der ankommenden Karte ist nicht bedienbar, diese Griffe tun nichts */
const NO_INFO = { onPointerDown: () => {}, onPointerMove: () => {}, onPointerCancel: () => {} };
const NO_CUES: readonly [number, string][] = [];
/** Runde 89: die Vorschau trägt die Quelle-Taste wie die echte Karte (gleicher Aufbau), sie tut nichts (inert, keine Zeiger) */
const noopSource = () => {};
const noopLog = (_l: string) => {};

/** Vorschaubild eines Moments: Video über dem IFrame, Audio mit Cover. Text hat keins. */
/** calm (Runde 83, Handy-Ansicht, Nachbarkarte): lädt das Standbild nicht, steht eine ruhige dunkle Fläche ohne Rahmen und ohne Bruchbild-Symbol */
function posterOf(mm: Moment | undefined, phoneAudio?: 'art' | 'none', calm?: boolean) {
  if (!mm || mm.form === 'text') return null;
  // Runde 51: iPhone-Ansicht, Audio: das Cover zeigt PhoneAudio selbst. Hier höchstens das Cover des aktiven und des nächsten Moments vorladen, nur mit echtem thumb (nie der Rückfall auf i.ytimg.com), sonst kein Bild.
  if (phoneAudio && mm.audio)
    return <div className="vaudio">{phoneAudio === 'art' && mm.thumb ? <Cover className="vaudio-art" src={coverSmall(mm.thumb.trim())} plain /> : null}</div>;
  if (!mm.audio)
    return (
      <>
        <Ambient src={thumbOf(mm)} />
        <Cover className="vposter" src={thumbOf(mm)} calm={calm} />
      </>
    );
  return (
    <div className="vaudio">
      <Cover className="vaudio-bg" src={thumbOf(mm)} />
      <Cover className="vaudio-art" src={thumbOf(mm)} />
    </div>
  );
}

/**
 * Cover: Ein Bild, das ohne Netz nicht kam, lädt bei der Rückkehr noch einmal (Issue 9). Bei neuer Adresse wird das Element neu aufgebaut (coverState),
 * sonst zeigte es das Bild des vorigen Moments, bis das neue geladen ist. Bei Ladefehler bleibt die Fläche neutral (leeres alt, die Hintergrundfarbe der Kachel, kein Bildsymbol; das Element bleibt, es deckt den Player ab).
 */
/** fallback (nur Desktop-Audio): nach einem Ladefehler statt der leeren Bildfläche, bei "online" wieder das Bild */
/** plain (Runde 62, verstecktes Titelbild der iPhone-Ansicht): referrerPolicy und decoding wie beim Vorladen und beim sichtbaren Bild, damit alle drei Anfragen gleich sind */
function Cover({ src, className, fallback, plain, calm }: { src: string; className: string; fallback?: ReactNode; plain?: boolean; calm?: boolean }) {
  const [st, setSt] = useState(() => coverStart(src));
  // Neue Adresse: sofort neuer Zustand, noch im selben Aufbau (kein Bild der alten Adresse im DOM)
  const cur = coverStep(st, { type: 'src', src });
  if (cur !== st) setSt(cur);
  useEffect(() => {
    return onNetChange((v) => {
      if (v) setSt((x) => coverStep(x, { type: 'online' }));
    });
  }, [src]);
  if (cur.bad && fallback) return <>{fallback}</>;
  // Runde 83: ohne Bild keine Bruchbild-Darstellung (Symbol, heller Rahmen), die Klasse behält Größe und Hintergrund
  if (cur.bad && calm) return <div className={className} data-bad aria-hidden="true" />;
  return <img key={coverKey(cur)} className={className} {...(plain ? { referrerPolicy: 'no-referrer' as const, decoding: 'async' as const } : {})} src={cur.src} alt="" draggable={false} onError={() => setSt((x) => coverStep(x, { type: 'error' }))} />;
}

/** Ruhige Endseite: Satz, zweiter Satz, zwei Knöpfe zu den anderen Reitern. Wisch nach unten geht zurück (nur hinter dem letzten Moment). */
function EndPage({ form, counts, waiting, setForm, onBack, ghost, focus, onClearFocus }: { form: Form; counts: Record<Form, number>; /** Zahl gesperrter Momente, wenn nur noch solche übrig sind (Entscheidung 45) */ waiting?: number; setForm: (f: Form) => void; onBack?: () => void; ghost?: boolean; /** Ein Fokus ist aktiv: Satz dazu und Knopf "Clear focus" (Entscheidung 39) */ focus?: boolean; onClearFocus?: () => void }) {
  const y0 = useRef<number | null>(null);
  return (
    <div
      className="vend"
      data-testid={ghost ? undefined : 'end-page'}
      data-endpage={ghost ? undefined : ''}
      {...(ghost ? ({ inert: '' } as object) : {})}
      onPointerDown={(e) => { y0.current = e.clientY; }}
      onPointerUp={(e) => { if (onBack && y0.current !== null && e.clientY - y0.current > 60) onBack(); y0.current = null; }}
    >
      <p className="vend-line" data-testid={ghost ? undefined : 'end-line'}>{focus ? 'Nothing left in your focus.' : waiting ? waitingLine(form, waiting) : endLine(form)}</p>
      {!waiting && <p className="vend-sub">{END_SUB}</p>}
      <div className="vend-btns">
        {focus && onClearFocus && (
          <button type="button" className="vend-btn" data-testid={ghost ? undefined : 'end-clear-focus'} onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onClick={onClearFocus}>
            Clear focus
          </button>
        )}
        {otherForms(form).map((f) => (
          <button key={f} type="button" className="vend-btn" data-testid={ghost ? undefined : `end-${f}`} disabled={!counts[f]} onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onClick={() => setForm(f)}>
            {endButtonLabel(f, counts[f])}
          </button>
        ))}
      </div>
    </div>
  );
}

/** page: die Seite steht allein (ohne Kopfleiste), das Band an der Oberkante ist dann schwarz (index.html, vblack) */
function Empty({ text, page }: { text: string; page?: boolean }) {
  return <div className={`${page ? 'vblack ' : ''}pad flex h-[100dvh] items-center bg-black text-[17px] leading-[25px] text-[#B3B3B3]`}>{text}</div>;
}
