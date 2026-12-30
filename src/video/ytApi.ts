// YouTube IFrame Player API, Einbettung über youtube-nocookie.com. Kein API-Key.
import { skipPlay } from './playguard';
import { isYtId } from '../moments/contract';
import { formOf } from '../moments/form';
import { localKey } from '../moments/localKey';
import { audioRunning, breakLevel, chainFor, hostState, levelWanted, markHost, onContextState, onUnlock, settleStart, tempoNow, type Chain } from '../moments/audioGraph';
import { clampGain, laneFor, youtubeVolume, type LoudInfo } from '../moments/loudness';
import { AudioDeck, type DeckClip, type DeckSink } from './audioDeck';
import { isSilent, reduceSound, SOUND_NONE, type SoundObs } from '../moments/soundHint';
import { installGestures, onGesture } from '../moments/gesture';
import { netType } from '../lib/diag';
import { QUALITY_UP_MS, startQuality } from './warmup';
import { abortAction } from '../moments/slotplan';
import { aheadOf, GATE_FAIR_MS, GATE_OFF_AFTER, gateBudget, gateCounts, gateStrikes, gateWhy, skipsReload, startGateCall } from '../moments/neighborGate';

/** Runde 114: nur der Hostname einer Medienquelle für die Diagnose, nie die ganze Adresse */
export function mediaHost(url: string): string {
  if (url.startsWith('blob:')) return 'local';
  try {
    return new URL(url, typeof location === 'undefined' ? undefined : location.href).hostname || '?';
  } catch {
    return '?';
  }
}
/** Runde 114: ohne Metadaten so lange nach load() steht einmal "video: meta slow" im Protokoll */
export const META_SLOW_MS = 4000;

/** Runde 87: Zeitabläufe des Start-Gates in Folge in dieser Sitzung (nur Modulvariable, kein Speicher). Ab GATE_OFF_AFTER ist das Gate für die Sitzung aus. */
let gateStrikeCount = 0;
let gateOffForSession = false;
/** Runde 88: Moment (id), dessen Zeitablauf zuletzt gezählt wurde. Derselbe Moment zählt in Folge nicht noch einmal, ein Puffer-Erfolg löscht ihn. */
let lastStrikeId: string | null = null;
/** Nur für Tests: Gate-Zähler zurücksetzen */
export function resetStartGate(): void {
  gateStrikeCount = 0;
  gateOffForSession = false;
  lastStrikeId = null;
}

/** gainDb: Anpassung der Lautheit des Moments in dB (Entscheidung 16), fehlt sie, bleibt der Moment unverändert */
export type YTLoad = string | { videoId: string; startSeconds?: number; endSeconds?: number; gainDb?: number; suggestedQuality?: string };

/** Runde 65: Ergebnis von unlockMedia je Slot. n = angespielte Elemente, skipped = nicht freigeschaltet, aber mit Quelle (bleiben unberührt) */
export interface UnlockResult { n: number; ok: number; rejected: number; timeout: number; skipped: number; errs: Record<string, number> }

export interface YTPlayer {
  loadVideoById(arg: YTLoad): void;
  cueVideoById(arg: YTLoad): void;
  playVideo(): void;
  pauseVideo(): void;
  mute(): void;
  unMute(): void;
  isMuted(): boolean;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  setPlaybackRate(rate: number): void;
  /** Nur YouTube: aktuelles Tempo des Players, zur Nachprüfung (Issue 23) */
  getPlaybackRate?(): number;
  getAvailablePlaybackRates?(): number[];
  /** Nur YouTube: Lautstärke 0 bis 100 */
  setVolume?(volume: number): void;
  destroy(): void;
  /** Lautheit, die auf dem laufenden Moment wirklich angewendet ist (Diagnose, Tests) */
  loud?(): LoudInfo;
  /** Ton und Wiedergabe des Elements, das gerade spielt (Hinweis "Ton aus": nur aus diesem Zustand, nie aus einem Berührungs-Flag) */
  sound?(): SoundObs;
  /** Nur Stream-Player: Der angehaltene Moment hat schon Daten für das erste Bild (readyState 3 oder höher) */
  isBuffered?(): boolean;
  /** Nur Stream-Player: Der Moment kommt aus dem Offline-Vorrat (Blob-URL) */
  isLocal?(): boolean;
  /** Runde 114: nur eigenes Video-Element (Diagnose): readyState, networkState und Host der Quelle. null: YouTube, Deck oder ohne Quelle */
  netObs?(): { rs: number; ns: number; host: string } | null;
  /**
   * Brief 12: Zähler für angekommene Daten des geladenen Moments. Er wächst, solange Bytes ankommen (Stream: progress-Ereignisse und Pufferende,
   * YouTube: geladener Anteil). Der Feed vergleicht nur, ob sich der Wert ändert, nie die Höhe. 0 heißt: noch kein Byte.
   */
  bytes?(): number;
  /** Nur Stream-Player: Läuft der Moment unverändert, weil es noch keinen Web-Audio-Kontext gab, jetzt an die geregelte Spur hängen (erste Berührung) */
  relevel?(): void;
  /** YouTube-Player: an eine Stelle springen */
  seekTo?(seconds: number, allowSeekAhead?: boolean): void;
  /**
   * Runde 44 (Mac-Ansicht): im laufenden Ausschnitt an eine Quellzeit springen (der Aufrufer klemmt auf den Ausschnitt). YouTube und eigene Streams ohne Deck.
   * Das Audio-Deck hat keinen Sprung (audioDeck.ts bleibt unberührt): false, es geschieht nichts.
   */
  seekClip?(seconds: number): boolean;
  /** Nur YouTube: Qualität vorschlagen ('small', 'default' = Auto). YouTube darf den Vorschlag ignorieren (Issue 22). */
  setPlaybackQuality?(quality: string): void;
  /**
   * Nach einem Netzfehler an derselben Stelle weiter (Issue 9): Stream neu laden und bei pos ansetzen, YouTube springen und spielen.
   * Moment, Ton und Tempo bleiben, der Slot wird nicht neu gebaut. play false: nur bereitstellen (Vorlade-Slot).
   */
  recoverAt?(pos: number, play: boolean): void;
  /**
   * Runde 15, nur Stream-Player: was das Element des laufenden Moments gerade tut (Stabilität, Stockung). null, wenn der Player keinen Stream
   * (YouTube) oder das Audio-Element hält.
   */
  hlsObs?(): HlsObs | null;
  /**
   * Runde 15, nur Stream-Player: einen vorladenden Nachbarn entladen (Quelle weg, load()), damit die Leitung frei wird. Nur wenn das Element
   * nicht der laufende Moment ist. true, wenn etwas freigegeben wurde. Der Slot muss danach neu geladen werden (cue).
   */
  unloadPreload?(): boolean;
  /**
   * Runde 65 (nur Stream-Player): die Elemente dieses Slots, die noch keine Quelle tragen und nie in einer Geste gespielt haben, werden jetzt (in der Geste) einmal stumm mit
   * der Stille angespielt und wieder freigegeben. iOS erlaubt play() mit Ton ohne Geste nur Elementen, die schon durch eine Geste gespielt haben. Ohne das lehnt es den
   * automatischen Wechsel auf einen Nachbarn ab ("refused NotAllowedError", dann stumm). Elemente mit Quelle bleiben unberührt (skipped).
   */
  unlockMedia?(): Promise<UnlockResult> | null;
  /**
   * Runde 15, nur Stream-Player: einmal behutsam nachhelfen, wenn der laufende Moment in waiting hängt. Pausiert: play() erneut,
   * sonst die Position um 0,1 s vorsetzen. Gibt die Art zurück, null wenn nichts getan wurde.
   */
  nudge?(): 'play' | 'seek' | null;
}

/** Momentaufnahme des Stream-Elements (Runde 15) */
export interface HlsObs {
  rs: number;
  paused: boolean;
  playing: boolean;
  /** ms seit playing ohne waiting danach, sonst 0 */
  playingMs: number;
  /** ms seit waiting ohne playing danach, sonst 0 */
  waitingMs: number;
  /** Sekunden Puffer vor der Abspielposition */
  ahead: number;
  /** Das Element hat eine Quelle */
  loaded: boolean;
}

export interface YTNamespace {
  Player: new (el: HTMLElement, opts: Record<string, unknown>) => YTPlayer;
  PlayerState: { ENDED: 0; PLAYING: 1; PAUSED: 2; BUFFERING: 3; CUED: 5 };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export const STATE = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 } as const;

/**
 * iPhone und iPad (iPadOS meldet sich als Mac mit Touch). Brief 23 (Issue 48): WebKit auf iOS hält ein stumm gestartetes Video an, sobald
 * es ohne Nutzergeste laut geschaltet wird, und spielt ein lautes Video ohne Geste gar nicht. Die Geste kommt über postMessage nur mit,
 * wenn der Befehl synchron im Handler der Berührung abgeht. Der Feed wärmt YouTube-Momente darum auf iOS nicht stumm vor (nur cue) und
 * startet sie im Wisch-Handler. Playwright-Profile mit iPhone-Kennung zählen mit, damit die E2E-Läufe diesen Weg prüfen.
 */
let iosCached: boolean | null = null;
export const isIOS = (): boolean => {
  if (iosCached === null) iosCached = typeof navigator !== 'undefined' && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
  return iosCached;
};

/** Vorgaben aus dem Auftrag, unverändert */
export const PLAYER_VARS = { playsinline: 1, controls: 0, rel: 0, modestbranding: 1, iv_load_policy: 3, fs: 0, disablekb: 1, mute: 1, autoplay: 0, cc_load_policy: 0 };

let loading: Promise<YTNamespace> | null = null;

export function loadYT(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  loading ??= new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve(window.YT!);
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    s.onerror = () => {
      loading = null;
      reject(new Error('YouTube-Player nicht erreichbar'));
    };
    document.head.appendChild(s);
  });
  return loading;
}

/** Momente aus anderen Quellen (z.B. TED) mit eigenem HLS-Stream statt YouTube. Schlüssel ist videoId. */
export const HLS = new Map<string, string>();
export { isYtId } from '../moments/contract';
/** Momente der Audio-Form laufen auf dem dauerhaften <audio>-Element des audioDeck: iOS Safari spielt es bei gesperrtem Bildschirm weiter (Entscheidung 13, Issue 11) */
export const AUDIO_ONLY = new Set<string>();
/** Runde 41, Schalter: ein Slot mit Stream-Moment meldet sich sofort bereit, ohne auf onReady des YouTube-IFrames zu warten. Aus: false (Verhalten bis Runde 40). */
export const HLS_READY_NOW = true;
export const registerHls = (items: { videoId: string; hls?: string; audio?: boolean; form?: 'video' | 'audio' | 'text' }[]) => {
  for (const m of items) {
    if (!m.hls) continue;
    HLS.set(m.videoId, m.hls);
    if (formOf(m) === 'audio') AUDIO_ONLY.add(m.videoId);
    else AUDIO_ONLY.delete(m.videoId);
  }
};

/**
 * Ausschnitte aus dem Offline-Vorrat (Blob-URL), Schlüssel localKey(videoId, start, end).
 * offset ist die Tonzeit des ersten Bytes der Quelle: Zeit im Ausschnitt = Zeit in der Quelle minus offset.
 */
export interface LocalSrc { url: string; offset: number }
export const LOCAL = new Map<string, LocalSrc>();

/**
 * So lange wartet der erste Start auf den Lauf des Kontexts, den die Geste gerade angelegt hat (danach unverändert).
 * Läuft er in 400 ms nicht, kommt er in der Regel nicht mehr.
 */
const CONTEXT_SETTLE_MS = 400;
/**
 * Gemeinsame Frist des ersten Starts für Kontext und CORS-Probe des Hosts. Die Probe braucht bei einem Host ohne Freigabe zwei Abrufe nacheinander
 * (cors, dann no-cors) auf einer neuen Verbindung, im Mobilnetz rund 0,5 bis 0,7 s. 800 ms deckt das ab, bleibt unter HOLD_MS des Decks (1200 ms),
 * und ein Start hängt höchstens einmal je Host so lange (danach ist das Urteil gemerkt). Ohne Urteil gilt der Versuch mit Rückfall wie bisher.
 */
const SETTLE_MS = 800;
/**
 * Das Audio-Element des Audio-Reiters (Issue 11, Entscheidung 13). Es überlebt Reiterwechsel und wird nie ersetzt.
 * Mit Lautheit (Entscheidung 16) gibt es dazu höchstens ein zweites, fest stehendes für die geregelte Spur. Beide werden per Geste
 * freigeschaltet, der Wechsel zwischen ihnen geschieht wie jeder Quellwechsel synchron im Ereignis-Handler.
 */
export const audioDeck: AudioDeck = new AudioDeck({
  local: (key) => LOCAL.get(key),
  dropLocal: (key) => {
    LOCAL.delete(key);
  },
  lane: (clip, local, forcePlain) =>
    laneFor({ enabled: levelWanted(), rate: tempoNow(), running: audioRunning(), gainDb: clampGain(clip.gain), local, url: clip.url, host: local ? undefined : hostState(clip.url), forcePlain }),
  chain: (el, gainDb) => {
    const c = chainFor(el as unknown as HTMLMediaElement);
    if (!c) return null;
    c.setDb(clampGain(gainDb));
    return { linear: () => c.linear() };
  },
  host: (url, state) => markHost(url, state),
  running: audioRunning,
  settle: (clip, forcePlain) => {
    if (forcePlain || !levelWanted() || tempoNow() !== 1 || !clampGain(clip.gain)) return null;
    if (LOCAL.has(clip.key)) return settleStart(undefined, CONTEXT_SETTLE_MS, SETTLE_MS);
    return hostState(clip.url) === 'bad' ? null : settleStart(clip.url, CONTEXT_SETTLE_MS, SETTLE_MS);
  },
  broken: breakLevel,
  playbackState: (st, why) => setMediaState(st, why),
  // Zweites Element hält den nächsten Moment fertig, Weiter tauscht nur (Entscheidung 47)
  standby: true,
});

/** Media Session des Betriebssystems setzen. Im Hintergrund steht jede Änderung im Protokoll (Hintergrund-Diagnose, Frage 2). */
let msLast = '';
export function setMediaState(st: 'playing' | 'paused', why: string): void {
  try {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    if (navigator.mediaSession.playbackState !== st) navigator.mediaSession.playbackState = st;
    const line = `bg: ms playbackState ${st} (${why})`;
    if (line !== msLast && typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      msLast = line;
      audioDeck.diag(line);
    }
  } catch {
    /* Media Session nicht verfügbar */
  }
}
/**
 * Issue 59: das Audio-Deck wird nur im Audio-Reiter freigeschaltet. Vorher legte jede Geste in jedem Reiter bis zu zwölf Elemente an und setzte auf
 * jedes eine Stille als Quelle (unlock, prime). Im Video-Reiter kamen so zu den drei Slots noch Deck-Elemente mit Quelle dazu (Warnzeile "media: 8 elements").
 * Der Tipp auf den Audio-Reiter ruft unlock() selbst (MomentFeed setForm), der Audio-Feed bei jeder Berührung ebenfalls. Gesetzt vom Feed (null: kein Feed).
 */
let deckForm: string | null = null;
export const setDeckForm = (f: string | null): void => {
  deckForm = f;
};
/** type: das Ereignis der Geste (pointerdown, pointerup, touchend, click, keydown). Das Deck braucht es für die Freischaltung: pointerdown und ein Wisch sind auf iOS keine Aktivierung. */
export const deckGesture = (type?: string): void => {
  if (deckForm === 'audio') audioDeck.unlock(type);
};
export const deckPrime = (): void => {
  if (deckForm === 'audio' && levelWanted()) audioDeck.prime();
};
if (typeof window !== 'undefined') {
  // Jede erste Geste im Dokument schaltet das Deck-Element frei, aber nur, wenn der Audio-Reiter offen ist (deckGesture)
  installGestures();
  onGesture((g) => deckGesture(g.type));
  onUnlock(deckPrime);
  // iOS unterbricht den Kontext (Sperrbildschirm, Anruf): läuft er nicht mehr, spielt der Audio-Reiter unverändert weiter
  onContextState((s) => audioDeck.contextChanged(s));
  // Issue 13: jeder Seitenwechsel mit Zustand des Audio-Elements und der Media Session im Protokoll (Zeilen "bg: deck page ...")
  document.addEventListener('visibilitychange', () => audioDeck.pageEvent(document.visibilityState));
  window.addEventListener('pagehide', (e) => audioDeck.pageEvent(`pagehide persisted=${e.persisted}`));
  window.addEventListener('pageshow', (e) => audioDeck.pageEvent(`pageshow persisted=${e.persisted}`));
}

/** Ausschnitt eines Audio-Moments für das Element, null wenn der Moment nicht über das Audio-Element läuft */
export const deckClipOf = (m: { videoId: string; start: number; end: number; gainDb?: number }): DeckClip | null => {
  const url = HLS.get(m.videoId);
  return url && AUDIO_ONLY.has(m.videoId) ? { key: localKey(m.videoId, m.start, m.end), id: m.videoId, url, start: m.start, end: m.end, gain: clampGain(m.gainDb) } : null;
};

/**
 * Ersatz, wenn die YouTube-API nicht zu laden ist (offline, blockiert). Streams, Podcasts und Text laufen trotzdem,
 * YouTube-Momente tun nichts und werden im schlechten Netz ohnehin nach hinten gestellt.
 */
export function offlineYT(): YTNamespace {
  class Stub implements YTPlayer {
    constructor(_el: HTMLElement, opts: Record<string, unknown>) {
      const ev = (opts.events ?? {}) as { onReady?: () => void };
      setTimeout(() => ev.onReady?.(), 0);
    }
    loadVideoById() {}
    cueVideoById() {}
    playVideo() {}
    pauseVideo() {}
    mute() {}
    unMute() {}
    isMuted() { return true; }
    getCurrentTime() { return 0; }
    getDuration() { return 0; }
    getPlayerState() { return STATE.UNSTARTED; }
    setPlaybackRate() {}
    getPlaybackRate() { return 1; }
    getAvailablePlaybackRates() { return [1]; }
    setVolume() {}
    destroy() {}
  }
  return { Player: Stub, PlayerState: { ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 } };
}

/**
 * Runde 42 (Schalter START_NO_YT_WAIT, MomentFeed): YouTube-Namespace, der den Start nicht auf die IFrame-API warten lässt. Jeder Slot legt einen Player an, auch
 * ein Slot mit Audio- oder Stream-Moment (er braucht den IFrame nicht). Ist window.YT schon da, entsteht der echte Player sofort. Sonst ist der Player bis zur
 * API ein leerer Platzhalter (Methoden ohne Wirkung, Zustand UNSTARTED, onReady kommt nicht) und baut den echten IFrame in dasselbe Element, sobald loadYT fertig ist.
 * Ein YouTube-Moment, der vorher in den Slot kommt, wartet über ytLater (route) auf onReady des echten Players. Kommt die API nie, bleibt es beim Platzhalter.
 */
export function lazyYT(real = true): YTNamespace {
  class Lazy implements YTPlayer {
    private real: YTPlayer | null = null;
    private dead = false;
    constructor(el: HTMLElement, opts: Record<string, unknown>) {
      // Runde 46 (AUDIO_NO_YT): ohne real bleibt der Platzhalter dauerhaft, die API wird nie geladen und nie ein IFrame angelegt (Audio-Reiter, nur mp3 und Streams)
      if (!real) return;
      const make = (YT: YTNamespace) => {
        if (this.dead) return;
        try {
          this.real = new YT.Player(el, opts);
        } catch {
          /* Element schon abgebaut oder ungültige ID: der Platzhalter bleibt */
        }
      };
      if (window.YT?.Player) make(window.YT);
      else loadYT().then(make, () => {});
    }
    loadVideoById(a: YTLoad) { this.real?.loadVideoById?.(a); }
    cueVideoById(a: YTLoad) { this.real?.cueVideoById?.(a); }
    playVideo() { this.real?.playVideo?.(); }
    pauseVideo() { this.real?.pauseVideo?.(); }
    mute() { this.real?.mute?.(); }
    unMute() { this.real?.unMute?.(); }
    isMuted() { return this.real && typeof this.real.isMuted === 'function' ? this.real.isMuted() : true; }
    getCurrentTime() { return this.real && typeof this.real.getCurrentTime === 'function' ? this.real.getCurrentTime() : 0; }
    getDuration() { return this.real && typeof this.real.getDuration === 'function' ? this.real.getDuration() : 0; }
    getPlayerState() { return this.real && typeof this.real.getPlayerState === 'function' ? this.real.getPlayerState() : STATE.UNSTARTED; }
    setPlaybackRate(r: number) { this.real?.setPlaybackRate?.(r); }
    getPlaybackRate() { return this.real && typeof this.real.getPlaybackRate === 'function' ? this.real.getPlaybackRate() : 1; }
    getAvailablePlaybackRates() { return this.real && typeof this.real.getAvailablePlaybackRates === 'function' ? this.real.getAvailablePlaybackRates() : [1]; }
    setVolume(v: number) { this.real?.setVolume?.(v); }
    setPlaybackQuality(q: string) { this.real?.setPlaybackQuality?.(q); }
    destroy() {
      this.dead = true;
      try { this.real?.destroy?.(); } catch { /* IFrame noch nicht bereit */ }
      this.real = null;
    }
  }
  return { Player: Lazy, PlayerState: { ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 } };
}

function ytPlayer(YT: YTNamespace, el: HTMLElement, videoId: string | undefined, events: { onReady?: () => void; onState?: (s: number) => void; onError?: (code: number) => void; onRate?: (rate: number) => void }): YTPlayer {
  return new YT.Player(el, {
    host: 'https://www.youtube-nocookie.com',
    ...(videoId ? { videoId } : {}),
    width: '100%',
    height: '100%',
    // vq: bei schwachem Netz (3g, slow-2g) mit kleiner Qualität starten (Issue 22). Der Wert gilt nur für den ersten Moment des Players,
    // jeder weitere bekommt suggestedQuality beim Laden (route).
    playerVars: { ...PLAYER_VARS, origin: location.origin, playlist: undefined, ...(startQuality(netType()) ? { vq: 'small' } : {}) },
    events: {
      onReady: () => events.onReady?.(),
      onStateChange: (e: { data: number }) => events.onState?.(e.data),
      onError: (e: { data: number }) => events.onError?.(e.data),
      onPlaybackRateChange: (e: { data: number }) => events.onRate?.(e.data),
    },
  });
}

/** Eine Sekunde Stille als WAV. Entsperrt die geregelten Elemente in der ersten Berührung (iOS erlaubt Ton nur für Elemente, die eine Geste gestartet hat). */
let silentUrl: string | null = null;
function silentWav(): string {
  if (silentUrl) return silentUrl;
  const n = 8000;
  const b = new Uint8Array(44 + n);
  const v = new DataView(b.buffer);
  const tag = (o: number, t: string) => [...t].forEach((c, i) => (b[o + i] = c.charCodeAt(0)));
  tag(0, 'RIFF');
  v.setUint32(4, 36 + n, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true);
  v.setUint32(28, 8000, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  tag(36, 'data');
  v.setUint32(40, n, true);
  b.fill(128, 44);
  silentUrl = URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
  return silentUrl;
}

/**
 * Ein Player pro Slot, der je nach Moment YouTube (IFrame), einen HLS-Stream (<video>, iOS spielt HLS nativ) oder das gemeinsame
 * Audio-Element des Audio-Reiters (audioDeck) nutzt. Nach außen dieselbe Schnittstelle wie der YouTube-Player, damit Feed und Modal unverändert bleiben.
 * Audio-Momente haben hier kein eigenes Element: cueVideoById merkt sich nur den Ausschnitt, erst loadVideoById oder playVideo
 * übernimmt das gemeinsame Element (src und play, synchron).
 *
 * Lautheit (Entscheidung 16): Für Streams mit Bild gibt es zwei Elemente. Die unveränderte Spur (video) spielt wie bisher.
 * Die geregelte Spur (videoL) hängt über Web Audio an einem GainNode mit Begrenzer. Welche Spur ein Moment bekommt,
 * entscheidet laneFor (loudness.ts). Jeder Fehler der geregelten Spur führt zurück auf die unveränderte, nie zu Stille.
 * Für Audio-Momente gilt dasselbe im audioDeck.
 */
export function createPlayer(YT: YTNamespace, el: HTMLElement, videoId: string, events: { onReady?: () => void; onState?: (s: number) => void; onError?: (code: number) => void; onDiag?: (line: string) => void; /** Tempo, das ein neu gestarteter Moment sofort bekommt */ getRate?: () => number; /** Ton oder Wiedergabe des Elements hat sich geändert */ onSound?: () => void; /** Runde 81: ein Start mit Ton wurde abgelehnt (NotAllowedError). true: der Feed wartet auf den Tipp (Tippfläche), dann kein stummer Zweitversuch. false oder fehlend: wie bisher stumm weiter. */ onNoActivation?: () => boolean; /** Messung am Element, das Ton ausgibt (Untertitel, Issue 15): Quellzeit, Tempo, Ton läuft */ onTime?: (t: number, rate: number, playing: boolean) => void }): YTPlayer {
  const host = el.parentElement!;
  host.style.position = 'relative';
  const mkVideo = (level: boolean) => {
    const video = document.createElement('video');
    // iOS entscheidet über Autoplay an den Attributen, die vor dem Setzen von src stehen: muted und playsinline als Attribut, nicht nur als Eigenschaft
    video.setAttribute('muted', '');
    video.defaultMuted = true;
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.preservesPitch = true;
    (video as unknown as { webkitPreservesPitch?: boolean }).webkitPreservesPitch = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    // Nur die geregelte Spur fordert CORS an, sonst gäbe Web Audio für Quellen ohne Freigabe Stille aus
    if (level) video.crossOrigin = 'anonymous';
    Object.assign(video.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', objectFit: 'contain', background: '#000', display: 'none', pointerEvents: 'none' });
    host.appendChild(video);
    return video;
  };
  const video = mkVideo(false);
  const videoL = mkVideo(true);
  const all = [video, videoL];
  /** Runde 65: Elemente, die gerade die Stille zum Freischalten spielen: ihre Ereignisse (play, pause, waiting) sind kein Zustand des Moments */
  const probing = new Set<HTMLMediaElement>();
  /** Runde 65: Elemente, deren play() einmal in einer Geste angenommen wurde */
  const unlockedEls = new WeakSet<HTMLMediaElement>();
  const isLevel = (e: HTMLMediaElement) => e === videoL;
  /** Das Element des laufenden HLS-Moments. Die anderen sind angehalten. */
  let media: HTMLMediaElement = video;
  const hideNativeCaptions = (v: HTMLVideoElement) => () => {
    for (let i = 0; i < v.textTracks.length; i++) v.textTracks[i].mode = 'disabled';
  };
  for (const v of [video, videoL]) {
    v.textTracks.addEventListener?.('addtrack', hideNativeCaptions(v));
    v.addEventListener('loadedmetadata', hideNativeCaptions(v));
  }

  let mode: 'yt' | 'hls' = HLS.has(videoId) ? 'hls' : 'yt';
  let hlsState: number = STATE.UNSTARTED;
  let endAt = Infinity;
  /** Tonzeit des ersten Bytes, wenn der Moment aus dem Vorrat kommt (sonst 0) */
  let offset = 0;
  let lastArgs: { id: string; start: number; end: number | undefined; play: boolean; gain: number; from: number } | null = null;
  let readyFired = false;
  /** Der laufende Moment ist ein Audio-Moment und gehört dem gemeinsamen Audio-Element */
  let deckMode = false;
  let deckClip: DeckClip | null = null;
  /** Ton gewünscht (mute und unMute), gilt für das Element, sobald dieser Player es besitzt */
  let wantMuted = true;
  /** Lautheit des laufenden Moments, je nach Weg (HLS-Stream oder YouTube) */
  let hlsLoud: LoudInfo = { db: 0, how: 'unchanged: no value' };
  let ytLoud: LoudInfo = { db: 0, how: 'unchanged: no value' };
  /** Quelle, die in der geregelten Spur nicht lud. Lädt sie danach unverändert, gilt der Host als ohne CORS. */
  let trialFailed: string | null = null;
  /** Ton und Wiedergabe des laufenden Stream-Elements (volumechange, playing, pause), YouTube liest den Hinweis aus dem Player */
  let hlsSnd: SoundObs = SOUND_NONE;
  /** Brief 12: progress-Ereignisse des laufenden Stream-Elements seit dem letzten Laden (Daten kommen an) */
  let hlsProgress = 0;
  /** Runde 15: Zeitpunkt des letzten playing (ohne waiting danach) und des letzten waiting (ohne playing danach), 0: nicht in diesem Zustand */
  let playingAt = 0;
  let waitingAt = 0;
  const soundChanged = () => events.onSound?.();
  const setHlsState = (st: number) => {
    hlsState = st;
    if (mode === 'hls') events.onState?.(st);
  };
  const diag = (line: string) => events.onDiag?.(line);
  // Schwaches Netz (Issue 22): der Moment wurde mit kleiner Qualität geladen, nach QUALITY_UP_MS stabilem Spiel zurück auf Auto
  let lowQuality = false;
  let qualityTimer = 0;
  // Gewünschtes Tempo für den YouTube-Pfad und Nachprüfung in Stufen (300, 1000, 2500 ms), weil setPlaybackRate vor dem ersten Bild verworfen wird
  let wantRate: number | null = null;
  let rateTimers: ReturnType<typeof setTimeout>[] = [];
  let ratesLogged = false;
  const verifyYtRate = () => {
    rateTimers.forEach(clearTimeout);
    rateTimers = [];
    if (wantRate === null) return;
    const want = wantRate;
    const tick = (attempt: number) => {
      try {
        if (!ratesLogged && typeof yt.getAvailablePlaybackRates === 'function') {
          ratesLogged = true;
          diag(`yt rates ${(yt.getAvailablePlaybackRates() ?? []).join(',')}`);
        }
        const cur = typeof yt.getPlaybackRate === 'function' ? yt.getPlaybackRate() : null;
        if (cur === want) return;
        // Runde 19: kein Tempobefehl, solange der Player nicht spielt (Start in der Geste, Zustand 3 oder -1): Verdacht: er fiel dabei auf -1 zurück. Mit PLAYING setzt der Feed das Tempo.
        if (ytState() !== STATE.PLAYING) return;
        yt.setPlaybackRate(want);
        if (attempt === 2) diag(`yt rate stuck at ${cur}, want ${want}`);
      } catch {
        /* noch nicht bereit */
      }
    };
    [300, 1000, 2500].forEach((ms, i) => rateTimers.push(setTimeout(() => tick(i), ms)));
  };
  const sink: DeckSink = {
    state: (st) => setHlsState(st),
    error: () => {
      if (mode === 'hls') events.onError?.(-1);
    },
    // Runde 24: Schleife aus falschem Ende trotz Neuaufbau: Code 150 gilt im Feed als Inhaltsfehler, der Moment wird übersprungen (Netzfehler -1 überspringt nie)
    broken: () => {
      if (mode === 'hls') events.onError?.(150);
    },
    sound: () => {
      if (mode === 'hls' && deckMode) soundChanged();
    },
    time: (t, rate, playing) => {
      if (mode === 'hls' && deckMode) events.onTime?.(t, rate, playing);
    },
  };
  const leaveDeck = () => {
    if (!deckMode) return;
    audioDeck.drop(sink);
    deckMode = false;
    deckClip = null;
  };
  for (const el of all) {
    // Ereignisse der gerade nicht benutzten Elemente zählen nicht, im Audio-Reiter gehört der Ton dem audioDeck
    const mine = () => !probing.has(el) && !deckMode && el === media;
    // Messung für die Untertitel: Zeit des Elements, das Ton ausgibt (Video-Reiter: der Slot)
    const tick = () => {
      if (mine() && mode === 'hls') events.onTime?.(el.currentTime + offset, el.playbackRate || 1, !el.paused && el.readyState >= 3);
    };
    el.addEventListener('timeupdate', tick);
    el.addEventListener('playing', tick);
    el.addEventListener('waiting', tick);
    el.addEventListener('pause', tick);
    el.addEventListener('volumechange', () => {
      if (!mine()) return;
      hlsSnd = reduceSound(hlsSnd, 'volumechange', el);
      soundChanged();
    });
    el.addEventListener('playing', () => {
      if (!mine()) return;
      playingAt = performance.now();
      waitingAt = 0;
      hlsSnd = reduceSound(hlsSnd, 'playing', el);
      setHlsState(STATE.PLAYING);
      soundChanged();
      // Web Audio läuft nicht (iOS hat den Kontext unterbrochen): die geregelte Spur wäre stumm, darum zurück auf die unveränderte
      if (isLevel(el)) window.setTimeout(() => mine() && !el.paused && !audioRunning() && (breakLevel('context not running'), bail('context not running')), 700);
    });
    el.addEventListener('pause', () => {
      if (!mine()) return;
      playingAt = 0;
      hlsSnd = reduceSound(hlsSnd, 'pause', el);
      setHlsState(el.ended ? STATE.ENDED : STATE.PAUSED);
      soundChanged();
    });
    el.addEventListener('waiting', () => {
      if (!mine()) return;
      waitingAt ||= performance.now();
      playingAt = 0;
      setHlsState(STATE.BUFFERING);
    });
    el.addEventListener('ended', () => mine() && setHlsState(STATE.ENDED));
    el.addEventListener('progress', () => { if (mine()) hlsProgress++; });
    el.addEventListener('timeupdate', () => {
      if (mine() && mode === 'hls' && el.currentTime >= endAt && !el.paused) {
        wantPlay = false;
        killedBy = 'clip end';
        el.pause();
        setHlsState(STATE.ENDED);
      }
    });
    el.addEventListener('error', () => {
      if (!mine() || mode !== 'hls') return;
      // Ausschnitt aus dem Vorrat nicht abspielbar: einmal vom Netz laden statt zu überspringen
      if (el.dataset.local === '1' && lastArgs) {
        const a = lastArgs;
        LOCAL.delete(localKey(a.id, a.start, a.end));
        delete el.dataset.src;
        prepareHls(a.id, a.start, a.end, a.play, a.gain, false, a.from);
        return;
      }
      // Geregelte Spur, Quelle aus dem Netz: meist fehlt die CORS-Freigabe. Dieser Moment läuft unverändert weiter, nie ein Überspringen.
      if (isLevel(el) && lastArgs) {
        const a = lastArgs;
        trialFailed = el.dataset.src ?? null;
        diag(`loud: level lane failed (code ${el.error?.code ?? '?'}), playing unchanged`);
        delete el.dataset.src;
        prepareHls(a.id, a.start, a.end, a.play, a.gain, true, a.from, 'skipped cors');
        return;
      }
      events.onError?.(-1);
    });
  }

  // Nur echte YouTube-IDs an den IFrame-Player. Text- und Podcast-IDs ohne Stream werfen sonst "Invalid video id".
  /** Der YouTube-IFrame hat onReady gemeldet (erst dann hat er Methoden). Ein Laden, das davor kam, wartet in ytLater. */
  let ytReady = false;
  let ytLater: { arg: YTLoad; play: boolean } | null = null;
  const fireReady = () => {
    if (!readyFired) {
      readyFired = true;
      events.onReady?.();
    }
  };
  const yt = ytPlayer(YT, el, mode === 'yt' && isYtId(videoId) ? videoId : undefined, {
    onReady: () => {
      ytReady = true;
      fireReady();
      const later = ytLater;
      ytLater = null;
      if (later) route(later.arg, later.play);
    },
    onState: (st) => {
      if (mode === 'yt') events.onState?.(st);
      // YouTube setzt das Tempo bei jedem neuen Video und auf iOS oft beim ersten Start auf 1x zurück (Max 31.10.): nach PLAYING nachprüfen
      if (mode === 'yt' && st === STATE.PLAYING) verifyYtRate();
      if (mode === 'yt') {
        // Jeder Zustandswechsel unterbricht das "stabile Spiel": die fünf Sekunden zählen neu, sobald es wieder läuft
        window.clearTimeout(qualityTimer);
        if (st === STATE.PLAYING && lowQuality) {
          qualityTimer = window.setTimeout(() => {
            lowQuality = false;
            try {
              yt.setPlaybackQuality?.('default');
              diag(`video: quality auto after ${QUALITY_UP_MS / 1000} s stable`);
            } catch {
              /* Player nicht bereit */
            }
          }, QUALITY_UP_MS);
        }
      }
    },
    onRate: (r) => {
      if (mode !== 'yt') return;
      diag(`yt rate ${r}${wantRate !== null && r !== wantRate ? ` (want ${wantRate})` : ''}`);
      if (wantRate !== null && r !== wantRate) verifyYtRate();
    },
    onError: (code) => {
      if (mode === 'yt') events.onError?.(code);
    },
  });
  // Ein Audio-Moment läuft im Audio-Deck und braucht den IFrame nicht. Wird die App während des Starts verdeckt, kommt sein onReady oft nie
  // (iOS lädt den IFrame nicht): der Slot bliebe ohne Start und ohne Zeile in der Diag. Darum gilt der Player sofort als bereit.
  // Runde 41 (Schalter HLS_READY_NOW): dasselbe für jeden Stream-Moment mit Bild (TED). Sein <video> braucht den IFrame nicht, der Slot wartete aber auf dessen onReady
  // (Gerätediag 25.11.: 1,6 s zwischen "yt: ios mode" und "hls load play" beim ersten Moment im Mobilnetz). Ein YouTube-Moment, der später in diesen Slot kommt,
  // wartet über ytLater auf die Methoden des IFrames (route).
  if (mode === 'hls' && (AUDIO_ONLY.has(videoId) || HLS_READY_NOW)) setTimeout(fireReady, 0);
  const iframe = () => host.querySelector('iframe') as HTMLElement | null;
  const show = (m: 'yt' | 'hls') => {
    mode = m;
    for (const v of [video, videoL]) v.style.display = m === 'hls' && !deckMode && media === v ? 'block' : 'none';
    const f = iframe();
    if (f) f.style.visibility = m === 'yt' ? 'visible' : 'hidden';
  };

  const vstate = () => `rs=${media.readyState} ns=${media.networkState} muted=${media.muted} t=${media.currentTime.toFixed(1)}${media.error ? ` err=${media.error.code}` : ''}`;
  let attemptNo = 0;
  // Ein Startversuch mit Ergebnis im Protokoll. Verweigert der Browser den Ton (NotAllowedError), läuft das Bild stumm weiter, statt zu stehen.
  // Runde 81: außer der Feed übernimmt (onNoActivation): aktiver Moment mit Ton wartet dann auf den Tipp.
  let playInflightAt = 0;
  /** Issue 59: der Feed will, dass dieser Moment spielt (playVideo oder Laden mit play), bis pauseVideo, Cue oder das Ende kommt. Das Laden des Cues kennt es nur beim Laden, nicht danach. */
  let wantPlay = false;
  /** Wiederholungsstarts nach AbortError seit dem letzten Laden (höchstens einer) und wer das Element zuletzt angehalten oder neu geladen hat (Ursache des AbortError in der Diag) */
  let abortRetries = 0;
  let killedBy = '';
  /** Runde 87: laufendes Start-Gate und Messung "hls start" des aktiven Moments. Genau eins je Player, killStart räumt beide ab (neuer Moment, pause, Freigabe, destroy). */
  let stopGate: (() => void) | null = null;
  let stopLog: (() => void) | null = null;
  const killStart = () => {
    stopGate?.();
    stopLog?.();
    stopGate = null;
    stopLog = null;
  };
  const tryPlay = (why: string) => {
    if (skipPlay({ paused: media.paused, inflightAt: playInflightAt }, performance.now(), why)) return;
    playInflightAt = performance.now();
    const n = ++attemptNo;
    diag(`hls play#${n} ${why} ${vstate()}`);
    let p: Promise<void> | undefined;
    try {
      p = media.play();
    } catch (e) {
      playInflightAt = 0;
      diag(`hls play#${n} threw ${e instanceof Error ? e.name : String(e)}`);
      setHlsState(STATE.PAUSED);
      return;
    }
    p?.then(
      () => {
        playInflightAt = 0;
        diag(`hls play#${n} ok ${vstate()}`);
      },
      (e: unknown) => {
        playInflightAt = 0;
        const name = e instanceof Error ? e.name : String(e);
        diag(`hls play#${n} refused ${name} ${vstate()}`);
        // Runde 73b: Umfeld der Verweigerung für die Ursachenklärung (war das Element freigeschaltet, in der Probe, gab es eine Geste?)
        try {
          const ua = (navigator as Navigator & { userActivation?: { isActive?: boolean } }).userActivation;
          diag(`hls refused ctx unlocked=${unlockedEls.has(media)} probing=${probing.has(media)} activation=${ua?.isActive ?? 'n/a'}`);
        } catch { /* reine Diagnose darf den Ablauf nicht stören */ }
        if (name === 'NotAllowedError') {
          hlsSnd = reduceSound(hlsSnd, 'refused', media);
          soundChanged();
        }
        // Die geregelte Spur ist nie entsperrt worden: auf die unveränderte wechseln, die den bewährten Weg hat
        if (name === 'NotAllowedError' && isLevel(media) && lastArgs) bail('play refused');
        else if (name === 'NotAllowedError' && !media.muted && events.onNoActivation?.()) {
          // Runde 81: aktiver Moment, Ton gewünscht, keine Aktivierung: kein stummer Start. Der Feed zeigt die Tippfläche, der nächste Tipp startet mit Ton.
          // Der stumme Zweitversuch bleibt für alles, was der Feed nicht übernimmt (Nachbarn, Ton aus, verdeckt).
          setHlsState(STATE.PAUSED);
        } else if (name === 'NotAllowedError' && !media.muted) {
          media.muted = true;
          tryPlay('muted-retry');
        } else if (name === 'AbortError') {
          // Issue 59: ein Abbruch durch load, src-Wechsel oder pause() auf demselben Element. Wollte der Feed weiter spielen, kommt ein einziger neuer Start.
          const el = media;
          if (abortAction({ wantPlay, current: el === media && !deckMode && mode === 'hls', paused: el.paused, retries: abortRetries }) === 'retry') {
            abortRetries++;
            diag(`hls play#${n} aborted by ${killedBy || 'unknown'}, retry once`);
            window.setTimeout(() => {
              if (wantPlay && media === el && el.paused && !deckMode) tryPlay('abort-retry');
            }, 250);
          } else diag(`hls play#${n} aborted by ${killedBy || 'unknown'}`);
        } else setHlsState(STATE.PAUSED);
      },
    );
  };

  /** Von der geregelten Spur zurück auf die unveränderte, an der aktuellen Stelle */
  const bail = (why: string) => {
    const a = lastArgs;
    if (!a || !isLevel(media) || mode !== 'hls') return;
    diag(`loud: level lane abandoned (${why}), playing unchanged`);
    const at = media.currentTime + offset;
    const running = !media.paused || a.play;
    delete media.dataset.src;
    reloadWhy = `bail: ${why}`;
    prepareHls(a.id, a.start, a.end, running, a.gain, true, Math.max(a.start, at), why);
  };

  /** Quelle freigeben und load(), damit der Speicher frei wird. Nie src = '' (löst einen Fehler aus). */
  const releaseEl = (e: HTMLMediaElement) => {
    killStart();
    if (!e.getAttribute('src')) return;
    killedBy = 'release';
    e.pause();
    e.removeAttribute('src');
    delete e.dataset.src;
    delete e.dataset.local;
    e.load();
  };
  /** Tempo nur auf ein Element mit Quelle schreiben und nur, wenn es abweicht. load() setzt es auf den Standard zurück, darum beides. */
  const applyRateTo = (e: HTMLMediaElement, rate = events.getRate?.() ?? 1) => {
    if (!e.getAttribute('src')) return;
    if (e.defaultPlaybackRate !== rate) e.defaultPlaybackRate = rate;
    if (e.playbackRate !== rate) e.playbackRate = rate;
  };

  /**
   * Runde 65: ein Element ohne Quelle einmal stumm mit der Stille anspielen (play in der Geste hebt auf iOS die Sperre für Ton auf), danach anhalten und Quelle wieder freigeben.
   * Übernimmt prepareHls das Element währenddessen (dataset.src), bleibt dessen Quelle unberührt. Ereignisse des Elements gelten in dieser Zeit nicht als Zustand des Moments (probing).
   */
  const probeUnlock = (e: HTMLMediaElement, errNames: string[]): Promise<'ok' | 'rejected' | 'timeout'> =>
    new Promise((resolve) => {
      const wasMuted = e.muted;
      let done = false;
      let timer = 0;
      // Runde 73b: Name dessen, was als "timeout" zählt (alles außer NotAllowedError, die 1000-ms-Uhr als 'timer', ein synchroner Wurf), nur der erste Ausgang zählt
      const end = (r: 'ok' | 'rejected' | 'timeout', why?: string) => {
        if (done) return;
        done = true;
        if (r === 'timeout') errNames.push((why || 'unknown').replace(/[^\w-]/g, '_').slice(0, 40));
        window.clearTimeout(timer);
        if (!e.dataset.src) {
          try { e.pause(); } catch { /* kein Medium */ }
          e.removeAttribute('src');
          e.load();
          e.muted = wasMuted;
          // Die Ereignisse von pause und load kommen noch an: erst danach zählt das Element wieder
          window.setTimeout(() => probing.delete(e), 150);
        }
        if (r === 'ok') unlockedEls.add(e);
        resolve(r);
      };
      probing.add(e);
      timer = window.setTimeout(() => end('timeout', 'timer'), 1000);
      try {
        e.muted = true;
        e.src = silentWav();
        const p = e.play();
        if (p) p.then(() => end('ok'), (err: unknown) => end((err instanceof Error ? err.name : '') === 'NotAllowedError' ? 'rejected' : 'timeout', err instanceof Error && err.name ? err.name : 'nonerror'));
        else end('ok');
      } catch (err) {
        end('timeout', err instanceof Error && err.name ? `sync-${err.name}` : 'sync-nonerror');
      }
    });

  const pending = new WeakMap<HTMLMediaElement, () => void>();
  /** Runde 114: laufender Zeitgeber "meta slow" je Element */
  const metaSlow = new WeakMap<HTMLMediaElement, number>();
  /** Runde 15: Grund für ein gewolltes erneutes Laden des Moments (Netzfehler, Spurwechsel), gesetzt unmittelbar vor prepareHls, für die Zeile "hls reload" */
  let reloadWhy = '';

  const prepareHls = (id: string, start: number, end: number | undefined, play: boolean, gain: number, forcePlain = false, seekTo = start, forceWhy?: string) => {
    try { yt.pauseVideo(); } catch { /* noch nicht bereit */ }
    leaveDeck();
    const why0 = reloadWhy;
    reloadWhy = '';
    const prevArgs = lastArgs;
    const hadSrc = !!media.getAttribute('src');
    const loc = LOCAL.get(localKey(id, start, end));
    const src = loc?.url ?? HLS.get(id)!;
    // Spurwahl: geregelte Spur nur, wenn Web Audio läuft und die Quelle sicher durchgelassen wird (laneFor)
    const pick = laneFor({ enabled: levelWanted(), rate: tempoNow(), running: audioRunning(), gainDb: gain, local: !!loc, url: src, host: loc ? undefined : hostState(src), forcePlain });
    let next = pick.lane === 'level' ? videoL : video;
    let chain: Chain | null = null;
    let why = forcePlain && forceWhy ? forceWhy : pick.why;
    if (pick.lane === 'level') {
      chain = chainFor(next);
      if (!chain) {
        next = video;
        why = 'no audio graph';
      } else chain.setDb(gain);
    }
    hlsLoud = chain ? { db: gain, how: 'web audio', linear: chain.linear() } : { db: 0, how: `unchanged: ${why}` };
    // Runde 15: ein vorgeladener Nachbar wird nicht erneut geladen oder neu positioniert (vorher: erneuter cue nach der ersten Berührung rief onMeta
    // und setzte currentTime, die Nachbarn meldeten loadedmetadata je zweimal). Gleiche Quelle, gleiches Element, gleicher Ausschnitt, kein Abspielwunsch.
    const nextArgs = { id, start, end };
    if (skipsReload(prevArgs, nextArgs, { sameEl: next === media, sameSrc: media.dataset.src === src, play, wantPlay, rs: media.readyState })) return;
    // Runde 87: ein Start des vorigen Moments (Gate, Messung) endet hier, bevor Element oder Quelle wechseln
    killStart();
    // Zeile "hls reload": die Quelle dieses Moments war schon geladen und wird erneut gesetzt. Im Normalfall erscheint sie nie.
    if (hadSrc && prevArgs && prevArgs.id === id && (why0 || (prevArgs.start === start && prevArgs.end === end))) {
      diag(`hls reload ${id} reason=${why0 || (next !== media ? 'lane switch' : 'same source again')}`);
    }
    if (next !== media) {
      // Elementwechsel (Reiterwechsel oder Spurwechsel): das alte Element anhalten, Ton und Tempo übernehmen
      const old = media;
      media = next;
      killedBy = 'lane switch';
      old.pause();
      media.muted = old.muted;
      media.defaultPlaybackRate = old.defaultPlaybackRate;
      media.playbackRate = old.playbackRate;
      // Das alte Element gibt seine Quelle frei (Issue 13): höchstens ein Element mit Quelle je Slot, sonst halten drei Slots sechs Puffer
      pending.get(old)?.();
      pending.delete(old);
      delete old.dataset.src;
      old.removeAttribute('src');
      old.load();
      hlsSnd = { muted: isSilent(media), playing: false, refused: false };
    }
    show('hls');
    lastArgs = { id, start, end, play, gain, from: seekTo };
    wantPlay = play;
    offset = loc?.offset ?? 0;
    media.dataset.local = loc ? '1' : '0';
    endAt = (end ?? Infinity) - offset;
    const el = media;
    let sought = false;
    const seekTarget = Math.max(0, seekTo - offset);
    let metaMs = -1;
    let canplayMs = -1;
    const seek = () => {
      if (!sought) {
        try {
          el.currentTime = Math.max(0, seekTo - offset);
          sought = el.readyState >= 1;
        } catch { /* iOS setzt erst nach loadedmetadata */ }
      }
    };
    const loadedAt = performance.now();
    const aheadNow = (): string => {
      try {
        const r: [number, number][] = [];
        for (let i = 0; i < el.buffered.length; i++) r.push([el.buffered.start(i), el.buffered.end(i)]);
        return aheadOf(r, el.currentTime).toFixed(1);
      } catch { return '?'; }
    };
    /** Runde 87: Puffer in Sekunden an der Zielposition (nach dem Seek currentTime, davor das Ziel) */
    const aheadAtTarget = (): number => {
      try {
        const r: [number, number][] = [];
        for (let i = 0; i < el.buffered.length; i++) r.push([el.buffered.start(i), el.buffered.end(i)]);
        return aheadOf(r, sought ? el.currentTime : seekTarget);
      } catch { return 0; }
    };
    /** Runde 87: Start des aktiven Moments erst bei genug Puffer, spätestens START_GATE_MAX_MS nach loadedmetadata. */
    const startGated = (): void => {
      const t0 = performance.now();
      // Auflage des Prüfers: kam loadedmetadata spät, wartet das Gate entsprechend kürzer (Laden plus Gate unter START_TOTAL_MS)
      const maxMs = gateBudget(t0 - loadedAt);
      let stopped = false;
      let timer = 0;
      // Runde 88: war das Dokument beim Start oder zwischendurch verborgen, zählt ein Zeitablauf nicht
      let hidden = document.visibilityState === 'hidden';
      const onVis = () => { if (document.visibilityState === 'hidden') hidden = true; };
      document.addEventListener?.('visibilitychange', onVis);
      const evs = ['progress', 'canplay', 'seeked'] as const;
      const stop = () => {
        stopped = true;
        window.clearInterval(timer);
        document.removeEventListener?.('visibilitychange', onVis);
        for (const e of evs) el.removeEventListener(e, check);
        if (stopGate === stop) stopGate = null;
      };
      // Prüft bei jedem Anlass, ob dieses Gate noch das gültige ist (kein play() auf einem inzwischen anderen Moment)
      function check(): boolean {
        if (stopped) return false;
        if (stopGate !== stop || el !== media || deckMode || mode !== 'hls' || el.dataset.src !== src) {
          stop();
          return false;
        }
        if (document.visibilityState === 'hidden') hidden = true;
        const since = performance.now() - t0;
        const rs = el.readyState;
        const ahead = aheadAtTarget();
        if (startGateCall({ rs, ahead, sinceMetaMs: since, disabled: gateOffForSession, maxMs }) === 'wait') return true;
        stop();
        const why = gateWhy({ rs, ahead, disabled: gateOffForSession });
        diag(`hls gate open ${id} rs=${rs} ahead=${ahead.toFixed(1)}s after ${Math.round(since)} ms (why: ${why})`);
        // Zeitablauf zählt nicht bei stark gekürzter Frist, bei derselben Quelle wie der zuletzt gezählte und bei verborgenem Dokument (Runde 88)
        const counts = gateCounts({ why, fair: maxMs >= GATE_FAIR_MS, sameAsLast: lastStrikeId === id, hidden });
        const g = gateStrikes(gateStrikeCount, counts ? why : 'off');
        gateStrikeCount = g.strikes;
        if (why === 'ahead') lastStrikeId = null;
        else if (why === 'timeout' && counts) lastStrikeId = id;
        if (g.off && !gateOffForSession) {
          gateOffForSession = true;
          diag(`hls gate off for this session (${GATE_OFF_AFTER} timeouts in a row)`);
        }
        if (wantPlay) tryPlay('loadedmetadata');
        return false;
      }
      stopGate = stop;
      if (!check()) return;
      for (const e of evs) el.addEventListener(e, check);
      timer = window.setInterval(check, 100);
    };
    const onMeta = () => {
      if (el !== media || el.dataset.src !== src) return; // inzwischen auf das andere Element oder eine andere Quelle gewechselt (Runde 87: auch freigegeben oder zerstört)
      metaMs = Math.round(performance.now() - loadedAt);
      // Runde 114: mit Host, für Messungen je Quelle
      diag(`hls loadedmetadata ${vstate()} +${Math.round(performance.now() - loadedAt)}ms host=${mediaHost(src)}`);
      // Die Quelle lud in der geregelten Spur: der Host erlaubt CORS. Lud sie erst nach einem Fehler dort unverändert: er erlaubt es nicht.
      if (!loc) {
        if (isLevel(el)) markHost(src, 'ok');
        else if (trialFailed === src) markHost(src, 'bad');
      }
      trialFailed = null;
      seek();
      // Issue 59: wantPlay statt nur play beim Laden. Ein Cue-Nachbar, dem der Wisch danach playVideo gab, wartete sonst auf einen Start, der nie kam (CUED statt Spielen). Runde 87, Auflage des Prüfers: nur wantPlay. Es startet mit play und fällt bei pauseVideo auf false, eine Pause vor dem Start bleibt so eine Pause.
      if (wantPlay) {
        // Runde 87: Messzeile je Start, sobald playing kommt (Millisekunden seit load)
        if (el.paused) {
          const onPlaying = () => {
            stopLog = null;
            if (el !== media || deckMode) return;
            diag(`hls start ${id} meta ${metaMs} ms, seek ${seekTarget > 0.05 ? 'yes' : 'no'}, canplay ${canplayMs < 0 ? '-' : canplayMs} ms, playing ${Math.round(performance.now() - loadedAt)} ms, ahead ${aheadNow()}s`);
          };
          el.addEventListener('playing', onPlaying, { once: true });
          stopLog = () => el.removeEventListener('playing', onPlaying);
        }
        // Ein Element mit Ton, das noch nie in einer Geste gespielt hat (nicht freigeschaltet), darf nur im Fenster der Geste starten (iOS: etwa 1 s).
        // Ein Warten im Gate risse das Fenster und der Start würde abgelehnt (Tippfläche). Darum dort kein Gate, der Start läuft wie vor Runde 87.
        if (!el.muted && !unlockedEls.has(el)) {
          diag(`hls gate skipped ${id} (element not unlocked)`);
          tryPlay('loadedmetadata');
        } else startGated();
      } else setHlsState(STATE.CUED);
    };
    // Zweiter Anstoß, wenn Daten da sind und das erste play() nichts bewirkt hat (iOS verwirft play() vor den Metadaten manchmal still)
    const onCanPlay = () => {
      // Runde 87: ein nie gestartetes Gate liess das Element pausiert zurück, ein später canplay des alten Ladens startete dann einen freigegebenen oder zerstörten Moment
      if (el !== media || el.dataset.src !== src) return;
      if (canplayMs < 0) canplayMs = Math.round(performance.now() - loadedAt);
      diag(`hls canplay ${vstate()} +${Math.round(performance.now() - loadedAt)}ms ahead=${aheadNow()}s`);
      seek();
      // Runde 87: solange das Gate wartet, entscheidet es (es prüft auch bei canplay)
      if (wantPlay && el.paused && hlsState !== STATE.PAUSED && !stopGate) tryPlay('canplay');
    };
    // Listener eines früheren, nie abgeschlossenen Ladens (Fehler, Rückfall) entfernen, sonst feuern sie beim nächsten Laden mit alten Argumenten
    pending.get(el)?.();
    pending.delete(el);
    if (el.dataset.src !== src) {
      el.dataset.src = src;
      // Runde 65: ein laufendes Freischalten dieses Elements endet hier, ab jetzt gelten seine Ereignisse wieder
      probing.delete(el);
      hlsProgress = 0;
      playingAt = 0;
      waitingAt = 0;
      abortRetries = 0;
      killedBy = 'load';
      el.addEventListener('loadedmetadata', onMeta, { once: true });
      el.addEventListener('canplay', onCanPlay, { once: true });
      pending.set(el, () => {
        el.removeEventListener('loadedmetadata', onMeta);
        el.removeEventListener('canplay', onCanPlay);
      });
      el.src = src;
      el.load();
      // Runde 114: nur Messung. Gilt, solange dasselbe Element dieselbe Quelle ohne Metadaten hält
      window.clearTimeout(metaSlow.get(el));
      metaSlow.set(el, window.setTimeout(() => {
        if (el.dataset.src === src && el.readyState < 1) diag(`video: meta slow ${mediaHost(src)} ${META_SLOW_MS} ms rs=${el.readyState} ns=${el.networkState}`);
      }, META_SLOW_MS));
      applyRateTo(el);
      diag(`hls load ${play ? 'play' : 'cue'} start=${start} lane=${isLevel(el) ? 'level' : 'plain'} ${vstate()}`);
    } else onMeta();
  };

  /** Audio-Moment: Ausschnitt merken. Mit play übernimmt dieser Player das gemeinsame Element, ohne play bleibt es unberührt. */
  const prepareDeck = (id: string, start: number, end: number | undefined, play: boolean, gain: number) => {
    try { yt.pauseVideo(); } catch { /* noch nicht bereit */ }
    for (const e of all) releaseEl(e);
    wantPlay = false;
    deckMode = true;
    show('hls');
    lastArgs = { id, start, end, play, gain, from: start };
    deckClip = { key: localKey(id, start, end), id, url: HLS.get(id)!, start, end, gain };
    if (play) deckLoad(true);
    else setHlsState(STATE.CUED);
  };
  const deckLoad = (play: boolean) => {
    if (!deckClip) return;
    // Das Tempo steht vor dem Start fest, das Element bekommt es mit der Quelle (nie danach per Neuladen)
    if (events.getRate) audioDeck.setRate(events.getRate());
    audioDeck.load(deckClip, sink, { play, muted: wantMuted });
  };
  const deckPlay = () => {
    if (!deckClip) return;
    // Läuft der Ausschnitt schon in diesem Element, geht es dort weiter. Sonst wird er geladen (Wisch auf einen vorgemerkten Moment).
    if (audioDeck.owns(sink) && audioDeck.holds(deckClip.key)) audioDeck.play(sink);
    else deckLoad(true);
  };

  /** YouTube kann nur absenken. Bei Anhebung bleibt es bei 100. */
  const applyYtVolume = (gain: number) => {
    ytLoud = gain < 0 ? { db: gain, how: 'youtube volume' } : { db: 0, how: gain > 0 ? 'unchanged: youtube cannot raise' : 'unchanged: no value' };
    try { yt.setVolume?.(youtubeVolume(gain)); } catch { /* Player noch nicht bereit */ }
  };

  const route = (arg: YTLoad, play: boolean) => {
    killStart();
    // Runde 88: ein aufgeschobener YouTube-Moment gilt nur, bis der Slot etwas anderes bekommt
    ytLater = null;
    const id = typeof arg === 'string' ? arg : arg.videoId;
    const gain = typeof arg === 'string' ? 0 : clampGain(arg.gainDb);
    if (HLS.has(id)) {
      const o = typeof arg === 'string' ? { startSeconds: 0, endSeconds: undefined } : arg;
      if (AUDIO_ONLY.has(id)) prepareDeck(id, o.startSeconds ?? 0, o.endSeconds, play, gain);
      else prepareHls(id, o.startSeconds ?? 0, o.endSeconds, play, gain);
    } else if (!isYtId(id)) {
      // Kein Stream und keine YouTube-ID (Text-Moment oder Podcast ohne hls): nichts laden, nichts werfen
      wantPlay = false;
      for (const e of all) releaseEl(e);
      leaveDeck();
      try { yt.pauseVideo(); } catch { /* noch nicht bereit */ }
      show('yt');
    } else {
      // Ein Slot, der früher als Audio-Slot bereit gemeldet hat, bekommt den YouTube-Moment erst, wenn der IFrame Methoden hat
      if (!ytReady) {
        // Runde 88: das alte Stream-Element räumen, sonst läuft es oder startet per spätem canplay, obwohl der Nutzer schon beim YouTube-Moment ist (ohne yt.*, der IFrame hat noch keine Methoden)
        wantPlay = false;
        for (const e of all) releaseEl(e);
        leaveDeck();
        show('yt');
        ytLater = { arg, play };
        return;
      }
      wantPlay = false;
      for (const e of all) releaseEl(e);
      leaveDeck();
      show('yt');
      applyYtVolume(gain);
      // gainDb gehört nicht an die YouTube-API
      const yarg0 = typeof arg === 'string' ? arg : { videoId: arg.videoId, startSeconds: arg.startSeconds, endSeconds: arg.endSeconds };
      // Schwaches Netz (3g, 2g, slow-2g): mit kleiner Qualität starten, nach 5 s stabilem Spiel auf Auto (onState). YouTube darf den Vorschlag ignorieren.
      const q = startQuality(netType());
      window.clearTimeout(qualityTimer);
      lowQuality = !!q;
      const yarg = q ? { ...(typeof yarg0 === 'string' ? { videoId: yarg0 } : yarg0), suggestedQuality: q } : yarg0;
      if (q) diag(`video: start quality ${q} (net ${netType()})`);
      if (play) yt.loadVideoById(yarg);
      else yt.cueVideoById(yarg);
    }
  };

  // Erste Berührung: die geregelten Elemente einmal mit Stille starten, damit iOS ihnen später Ton erlaubt
  const prime = () => {
    for (const e of [videoL]) {
      if (e === media || e.dataset.primed || e.dataset.src) continue;
      e.dataset.primed = '1';
      try {
        e.muted = false;
        e.src = silentWav();
        const p = e.play();
        const done = () => {
          window.clearTimeout(t);
          if (e === media || e.dataset.src || e.src !== silentWav()) return;
          e.pause();
          e.removeAttribute('src');
        };
        // Issue 59: ein play(), das nie erfüllt oder abgelehnt wird, ließe die Stille als Quelle stehen und zählte als Element mit Quelle: nach 1,5 s weg
        const t = window.setTimeout(done, 1500);
        p?.then(done, done);
      } catch { /* kein Entsperren nötig oder möglich */ }
    }
  };
  const offUnlock = onUnlock(prime);
  // iOS unterbricht den Kontext (Anruf, Sperrbildschirm): erst fortsetzen lassen, läuft er danach nicht, zurück auf die unveränderte Spur
  const offState = onContextState((s) => {
    if (s === 'running') return;
    window.setTimeout(() => {
      if (!deckMode && isLevel(media) && !media.paused && !audioRunning()) {
        breakLevel(`context ${s}`);
        bail(`context ${s}`);
      }
    }, 1500);
  });

  // Die echte YouTube-API hat ihre Methoden erst nach onReady, vorher wirft getPlayerState (Seitenfehler im Keyrestore-E2E, 30.10.)
  const ytState = (): number => { try { return typeof yt.getPlayerState === 'function' ? yt.getPlayerState() : STATE.UNSTARTED; } catch { return STATE.UNSTARTED; } };
  return {
    loadVideoById: (arg) => route(arg, true),
    cueVideoById: (arg) => route(arg, false),
    playVideo: () => {
      if (mode !== 'hls') {
        // Runde 88: IFrame hat noch keine Methoden, den Wunsch merken, das aufgeschobene route startet damit
        if (ytLater) ytLater.play = true;
        else yt.playVideo();
      } else if (deckMode) deckPlay();
      // Issue 59: ein Slot ohne Quelle spielt nichts (noch nicht zugewiesen). Der Aufruf gäbe nur "play#1 playVideo rs=0 ns=0" und state 3 ohne Moment in die Diag.
      else if (!media.src) return;
      else {
        wantPlay = true;
        // Runde 87: ein Start wartet im Gate, das Gate startet ihn (sonst umgingen Wiederholungsanstöße des Feeds den Puffer)
        if (!stopGate) tryPlay('playVideo');
      }
    },
    pauseVideo: () => {
      if (mode !== 'hls') {
        if (ytLater) ytLater.play = false;
        else yt.pauseVideo();
      } else if (deckMode) audioDeck.pause(sink);
      else {
        wantPlay = false;
        killStart();
        killedBy = 'pauseVideo';
        media.pause();
      }
    },
    // Nur YouTube (Warmlauf, Issue 22): zurück auf den Start des Ausschnitts. Eigene Streams laufen nicht warm und brauchen es nicht.
    seekTo: (seconds, allowSeekAhead) => {
      if (mode !== 'hls') yt.seekTo?.(seconds, allowSeekAhead ?? true);
    },
    seekClip: (seconds) => {
      try {
        if (mode === 'yt') {
          yt.seekTo?.(seconds, true);
          return true;
        }
        if (!deckMode) {
          media.currentTime = Math.max(0, seconds - offset);
          return true;
        }
      } catch {
        /* Player noch nicht bereit */
      }
      return false;
    },
    mute: () => {
      for (const e of all) if (!e.muted) e.muted = true;
      wantMuted = true;
      audioDeck.setMuted(sink, true);
      try { yt.mute(); } catch { /* IFrame noch nicht bereit */ }
      soundChanged();
    },
    unMute: () => {
      for (const e of all) if (e.muted) e.muted = false;
      wantMuted = false;
      audioDeck.setMuted(sink, false);
      try { yt.unMute(); } catch { /* IFrame noch nicht bereit */ }
      soundChanged();
    },
    sound: () => {
      if (mode === 'yt') {
        let muted = true;
        try { muted = yt.isMuted(); } catch { /* Player noch nicht bereit */ }
        return { muted, playing: ytState() === STATE.PLAYING, refused: false };
      }
      if (deckMode) return audioDeck.sound(sink) ?? { muted: wantMuted, playing: false, refused: false };
      return hlsSnd;
    },
    isMuted: () => (mode === 'hls' ? (deckMode ? wantMuted : media.muted) : yt.isMuted()),
    getCurrentTime: () => (mode === 'hls' ? (deckMode ? audioDeck.time(sink) ?? deckClip?.start ?? 0 : media.currentTime + offset) : yt.getCurrentTime()),
    getDuration: () => (mode === 'hls' ? (deckMode ? audioDeck.duration(sink) ?? 0 : (media.duration || 0) + offset) : yt.getDuration()),
    isBuffered: () => mode === 'hls' && hlsState === STATE.CUED && (deckMode ? !!deckClip && LOCAL.has(deckClip.key) : media.readyState >= 3),
    isLocal: () => mode === 'hls' && (deckMode ? audioDeck.local(sink) : media.dataset.local === '1'),
    netObs: () => (mode === 'hls' && !deckMode && media.dataset.src ? { rs: media.readyState, ns: media.networkState, host: mediaHost(media.dataset.src) } : null),
    bytes: () => {
      if (mode === 'hls') {
        // Runde 18: auch das Audio-Deck meldet ankommende Daten, sonst sieht der Hänge-Wächter des Feeds im schwachen Netz nie ein Byte und springt nach 25 s weiter
        if (deckMode) return audioDeck.bytes(sink);
        // Pufferende in Zehntelsekunden plus Zahl der progress-Ereignisse: beides wächst nur, wenn Daten ankommen
        let end = 0;
        try { for (let i = 0; i < media.buffered.length; i++) end = Math.max(end, media.buffered.end(i)); } catch { /* kein Medium */ }
        return hlsProgress + Math.round(end * 10) + (media.readyState >= 2 ? 1 : 0);
      }
      try {
        const f = (yt as unknown as { getVideoLoadedFraction?: () => number }).getVideoLoadedFraction?.() ?? 0;
        return Math.round(f * 10_000);
      } catch { return 0; }
    },
    relevel: () => {
      if (mode !== 'hls') return;
      if (deckMode) {
        if (audioDeck.owns(sink)) audioDeck.relevel();
        return;
      }
      const a = lastArgs;
      if (!a || isLevel(media) || hlsLoud.how !== 'unchanged: no audio context') return;
      const loc = LOCAL.get(localKey(a.id, a.start, a.end));
      const src = loc?.url ?? HLS.get(a.id)!;
      const pick = laneFor({ enabled: levelWanted(), rate: tempoNow(), running: audioRunning(), gainDb: a.gain, local: !!loc, url: src, host: loc ? undefined : hostState(src) });
      if (pick.lane !== 'level') return;
      const at = media.currentTime + offset;
      if (a.end !== undefined && a.end - at < 4) return;
      diag(`loud: attaching running moment at ${at.toFixed(1)} s (${pick.why})`);
      reloadWhy = 'level lane';
      prepareHls(a.id, a.start, a.end, !media.paused || a.play, a.gain, false, Math.max(a.start, at));
    },
    recoverAt: (pos, play) => {
      const a = lastArgs;
      if (mode === 'hls' && deckMode) {
        // Audio-Reiter: das gemeinsame Element macht dort weiter, wo der Ausschnitt steht (kein eigener Start bei pos, E2E deckt diesen Weg nicht ab)
        deckLoad(play);
      } else if (mode === 'hls' && a) {
        // Nach einem Netzfehler (Issue 9): Quelle neu setzen, ein Element mit Netzfehler lädt nur nach load() wieder. Ton (muted) und Tempo hängen am Element und bleiben.
        delete media.dataset.src;
        reloadWhy = 'recover';
        prepareHls(a.id, a.start, a.end, play, a.gain, false, Math.min(Math.max(pos, a.start), a.end ?? pos));
      } else if (mode === 'yt') {
        try {
          yt.seekTo?.(pos, true);
          if (play) yt.playVideo();
        } catch {
          /* noch nicht bereit */
        }
      }
    },
    hlsObs: () => {
      if (mode !== 'hls' || deckMode) return null;
      const el = media;
      const now = performance.now();
      let ahead = 0;
      try {
        const r: [number, number][] = [];
        for (let i = 0; i < el.buffered.length; i++) r.push([el.buffered.start(i), el.buffered.end(i)]);
        ahead = aheadOf(r, el.currentTime);
      } catch { /* kein buffered */ }
      const playing = !el.paused && playingAt > 0;
      return { rs: el.readyState, paused: el.paused, playing, playingMs: playing ? Math.round(now - playingAt) : 0, waitingMs: waitingAt ? Math.round(now - waitingAt) : 0, ahead, loaded: !!el.getAttribute('src') };
    },
    unlockMedia: () => {
      if (deckMode) return null;
      const todo: HTMLMediaElement[] = [];
      let skipped = 0;
      for (const e of all) {
        if (unlockedEls.has(e) || probing.has(e)) continue;
        if (e.dataset.src || e.getAttribute('src')) skipped++;
        else todo.push(e);
      }
      if (!todo.length && !skipped) return null;
      const errNames: string[] = [];
      return Promise.all(todo.map((e) => probeUnlock(e, errNames))).then((rs) => ({ errs: errNames.reduce<Record<string, number>>((a, k) => ({ ...a, [k]: (a[k] ?? 0) + 1 }), {}), n: todo.length, ok: rs.filter((r) => r === 'ok').length, rejected: rs.filter((r) => r === 'rejected').length, timeout: rs.filter((r) => r === 'timeout').length, skipped }));
    },
    unloadPreload: () => {
      // Nur ein Element, das nicht spielt und nichts abspielen soll. Quelle freigeben (removeAttribute und load()) beendet die Anfragen sicher,
      // preload auf none hält ein schon laufendes natives HLS nicht zuverlässig an.
      if (mode !== 'hls' || deckMode || wantPlay || !media.getAttribute('src') || !media.paused) return false;
      killStart();
      const el = media;
      pending.get(el)?.();
      pending.delete(el);
      releaseEl(el);
      hlsState = STATE.UNSTARTED;
      lastArgs = null;
      playingAt = 0;
      waitingAt = 0;
      return true;
    },
    nudge: () => {
      if (mode !== 'hls' || deckMode || !wantPlay) return null;
      const el = media;
      if (el.paused) {
        tryPlay('stall recovery');
        return 'play';
      }
      try {
        el.currentTime = Math.min(el.currentTime + 0.1, Number.isFinite(el.duration) && el.duration > 0 ? el.duration : el.currentTime + 0.1);
      } catch { /* nicht setzbar */ }
      return 'seek';
    },
    getPlayerState: () => (mode === 'hls' ? hlsState : ytState()),
    loud: () => {
      if (mode !== 'hls') return ytLoud;
      if (deckMode) return audioDeck.loud(sink) ?? hlsLoud;
      const c = isLevel(media) ? chainFor(media) : null;
      return c ? { ...hlsLoud, db: c.db(), linear: c.linear() } : hlsLoud;
    },
    setPlaybackRate: (rate: number) => {
      // defaultPlaybackRate zuerst: load() setzt playbackRate darauf zurück, sonst startet jeder neue Moment mit 1x (Issue 13)
      // Nur schreiben, was abweicht: jeder Schreibzugriff löst ratechange aus, auf allen sechs Elementen pro Tempowechsel
      for (const e of all) {
        if (e.defaultPlaybackRate !== rate) e.defaultPlaybackRate = rate;
        if (e.playbackRate !== rate) e.playbackRate = rate;
      }
      audioDeck.setRate(rate);
      // Tempo ungleich 1x nie über Web Audio (Issue 13): ein laufender Ausschnitt wechselt an der Stelle auf die unveränderte Spur
      if (rate !== 1 && mode === 'hls' && isLevel(media)) bail('tempo');
      if (mode === 'hls') return;
      wantRate = rate;
      try {
        yt.setPlaybackRate(rate);
      } catch {
        /* noch nicht bereit */
      }
      verifyYtRate();
    },
    destroy: () => {
      wantPlay = false;
      killStart();
      rateTimers.forEach(clearTimeout);
      window.clearTimeout(qualityTimer);
      offUnlock();
      offState();
      leaveDeck();
      for (const e of all) {
        pending.get(e)?.();
        pending.delete(e);
        e.pause();
        e.removeAttribute('src');
        e.load();
        e.remove();
      }
      try { yt.destroy(); } catch { /* IFrame noch nicht bereit */ }
    },
  };
}
