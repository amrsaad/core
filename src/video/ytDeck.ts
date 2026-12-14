// Runde 84: dauerhaftes YouTube-Fenster ("YouTube-Deck") hinter dem Schalter ?yt=deck (Standard: slots, das heutige Verhalten).
//
// Problem (Gerätelog 14.12.): jeder Reiterwechsel baut den Feed neu (App.tsx, key) und zerstört alle YouTube-IFrames. iOS erlaubt Ton nur nach einer Geste
// bzw. in einem IFrame, in dem schon einmal in einer Geste gespielt wurde. Mit jedem zerstörten IFrame ist diese Freigabe weg.
//
// Aufbau: Genau EIN YouTube-Player (ein IFrame) für die ganze Sitzung. Sein Container hängt direkt unter document.body, ausserhalb des per key neu gebauten Feeds.
// Er wird nie zerstört und nie umgehängt (ein Umhängen lädt den IFrame neu), nur verschoben (transform), in der Grösse angepasst und versteckt.
// Verstecken: visibility hidden plus pointer-events none, nie display none. In einem IFrame mit display none stoppt WebKit Layout und Medienwiedergabe, und die Freigabe
// durch eine Geste (Nutzeraktivierung des IFrame-Dokuments) bleibt dort nicht verlässlich erhalten. pointer-events ist immer none: der Tipp gehört der Gestenebene
// des Feeds, nie dem IFrame (wie bei den Slot-IFrames, feed.css).
//
// Die Slots behalten ihren createPlayer (ytApi.ts) und bekommen im Deck-Modus statt eines eigenen IFrames einen dünnen Stellvertreter (DeckProxy). Der reicht
// Aufrufe an das Deck weiter, solange sein Slot der aktive ist, und merkt sie sonst still. Vorladen (cue) darf nur der NÄCHSTE Moment und nur, wenn das Deck nichts spielt.
// Jeder Ladevorgang hat eine Kennung (seq): Ereignisse des Players gehören dem Stellvertreter, der den Ladevorgang hält, nie einem früheren.
//
// Im Modus slots legt dieses Modul nichts an: kein Element, keine API, keine Zeile. Alles hängt an deckOn().
import { diagLog } from '../lib/diag';
import { lsKey } from '../lib/ns';
import { activationAgeMs } from '../moments/gesture';
import { loadYT, PLAYER_VARS, STATE, type YTLoad, type YTNamespace, type YTPlayer } from './ytApi';

export type YtMode = 'deck' | 'slots';
export const YT_KEY = lsKey('yt');

/** Modus aus ?yt= (wird in localStorage gemerkt) oder dem gemerkten Wert, sonst slots. Reine Funktion, damit testbar. */
export function ytModeFrom(search: string, store: Pick<Storage, 'getItem' | 'setItem'> | null): YtMode {
  let q: string | null = null;
  try {
    q = new URLSearchParams(search).get('yt');
  } catch {
    /* ungültige Adresse */
  }
  if (q === 'deck' || q === 'slots') {
    try {
      store?.setItem(YT_KEY, q);
    } catch {
      /* Speicher gesperrt */
    }
    return q;
  }
  try {
    if (store?.getItem(YT_KEY) === 'deck') return 'deck';
  } catch {
    /* Speicher gesperrt */
  }
  return 'slots';
}
const safeStore = (): Storage | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};
let modeCache: YtMode | null = null;
export const ytMode = (): YtMode => (modeCache ??= ytModeFrom(typeof location === 'undefined' ? '' : location.search, safeStore()));
export const deckOn = (): boolean => ytMode() === 'deck';
/** Schalter aus den Einstellungen: speichern. Die Seite lädt danach neu (der Modus gilt je Sitzung). */
export function setYtMode(m: YtMode): void {
  modeCache = m;
  try {
    safeStore()?.setItem(YT_KEY, m);
  } catch {
    /* Speicher gesperrt */
  }
}
/** Nur Tests */
export const resetYtModeForTest = (): void => {
  modeCache = null;
};

/** Ein Start gilt als freigegeben, wenn PLAYING in so kurzer Zeit nach dem Tipp kommt. Sonst "unlock failed" (ms) */
export const UNLOCK_WINDOW_MS = 3000;
/** Pausezustand ohne eigenen Pausebefehl so kurz nach dem letzten Befehl gilt nicht als Selbstpause (ms) */
export const APP_PAUSE_GRACE_MS = 1000;
/** Erstes Bild später als das zählt in der Zusammenfassung als langsam (ms) */
export const SLOW_FIRST_MS = 3000;
/** Das Deck liegt erst deckungsgleich, wenn sich die Fläche so viele Frames nicht bewegt hat */
export const SETTLE_FRAMES = 2;
/** So lange nach dem Abgeben gilt ein Pausen- oder Ende-Ereignis noch dem vorigen Ladevorgang (ms) */
export const STALE_MS = 1200;

const differs = (a: Rect, b: Rect): boolean => Math.abs(a.x - b.x) > 0.5 || Math.abs(a.y - b.y) > 0.5 || Math.abs(a.w - b.w) > 0.5 || Math.abs(a.h - b.h) > 0.5;
export type Via = 'tap' | 'swipe' | 'auto' | 'tab';
/** radius: berechneter Eckenradius der Videofläche (px), das Deck übernimmt ihn, damit es nie eckiger oder runder als die Fläche ist */
export interface Rect { x: number; y: number; w: number; h: number; radius?: number }

interface Norm { videoId: string; startSeconds?: number; endSeconds?: number; suggestedQuality?: string }
const norm = (a: YTLoad): Norm => (typeof a === 'string' ? { videoId: a } : { videoId: a.videoId, startSeconds: a.startSeconds, endSeconds: a.endSeconds, ...(a.suggestedQuality ? { suggestedQuality: a.suggestedQuality } : {}) });

/** Was der Feed dem Deck über seine Slots sagt (der Feed setzt es beim Aufbau und löscht es beim Abbau) */
export interface Binder {
  /** Gehört das Element einem Slot, der gerade der aktive Moment im sichtbaren Video-Reiter ist? */
  isActive(el: unknown): boolean;
  /** Abstand des Slots zum aktuellen Moment (1: der nächste) */
  rank(el: unknown): number;
  /** Fläche des Videos des Slots (Rechteck im Fenster), null wenn es keine gibt */
  rect(el: unknown): Rect | null;
  /** Darf das Deck für diesen Slot sichtbar sein (kein Standbild, keine Pause, keine Tippfläche, nicht verdeckt)? */
  showable(el: unknown): boolean;
  /** Wie der aktuelle Moment angesteuert wurde */
  via(): Via;
  /** Das Deck liegt gerade nicht über der Fläche, obwohl der Player spielt (Kartenwechsel): das Standbild muss sichtbar bleiben (on) und kann wieder weichen (off) */
  cover?(el: unknown, on: boolean): void;
  /** Das Deck wurde vom Player abgelehnt (Selbstpause, Start abgelehnt): der Feed zeigt die Tippfläche */
  refused?(el: unknown, why: string): void;
}

/** Die Fläche, in der das Deck lebt. Im Browser ein fester Container unter body, in Tests ein Nachbau. */
export interface DeckView {
  /** Legt Container und Platzhalter an (einmal) und gibt den Platzhalter zurück, aus dem die API den IFrame baut */
  create(): unknown;
  setBox(r: Rect): void;
  setVisible(v: boolean): void;
  frame(fn: () => void): () => void;
}

export interface DeckOpts {
  loadApi: () => Promise<YTNamespace>;
  view: DeckView;
  now?: () => number;
  /** ms seit der letzten aktivierenden Geste (n/a: sehr gross) */
  gestureAge?: () => number;
  /** Seite sichtbar? */
  visible?: () => boolean;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (t: unknown) => void;
}

interface RealPlayer extends YTPlayer { getVideoLoadedFraction?: () => number }

interface Session {
  id: string;
  via: Via;
  at: number;
  playedAt: number;
  tapped: boolean;
  counted: boolean;
}

export class DeckProxy implements YTPlayer {
  st: number = STATE.UNSTARTED;
  arg: Norm | null = null;
  wantMuted = true;
  vol: number | null = null;
  rate: number | null = null;
  quality: string | null = null;
  /** Kennung des Ladevorgangs, den dieser Stellvertreter im Deck hält (0: keinen) */
  seq = 0;
  role: 'active' | 'preload' = 'active';
  session: Session | null = null;
  alive = true;
  /** Seit dem Ladevorgang kam ein Zustand dieses Moments (PLAYING, BUFFERING, CUED) */
  saw = false;
  constructor(
    readonly deck: DeckController,
    readonly el: unknown,
    readonly ev: { onReady?: () => void; onStateChange?: (e: { data: number }) => void; onError?: (e: { data: number }) => void; onPlaybackRateChange?: (e: { data: number }) => void },
  ) {}
  isActive = (): boolean => this.deck.binder?.isActive(this.el) ?? false;
  loadVideoById(a: YTLoad): void { this.deck.load(this, norm(a), true); }
  cueVideoById(a: YTLoad): void { this.deck.load(this, norm(a), false); }
  playVideo(): void { this.deck.play(this); }
  pauseVideo(): void { this.deck.pause(this); }
  mute(): void { this.wantMuted = true; this.deck.audio(this); }
  unMute(): void { this.wantMuted = false; this.deck.audio(this); }
  isMuted(): boolean { return this.deck.owns(this) ? this.deck.real('isMuted', this.wantMuted) as boolean : this.wantMuted; }
  getCurrentTime(): number { return this.deck.owns(this) ? (this.deck.real('getCurrentTime', 0) as number) : this.arg?.startSeconds ?? 0; }
  getDuration(): number { return this.deck.owns(this) ? (this.deck.real('getDuration', 0) as number) : 0; }
  getPlayerState(): number { return this.st; }
  setPlaybackRate(r: number): void { this.rate = r; if (this.deck.owns(this)) this.deck.call('setPlaybackRate', r); }
  getPlaybackRate(): number { return this.deck.owns(this) ? (this.deck.real('getPlaybackRate', this.rate ?? 1) as number) : this.rate ?? 1; }
  getAvailablePlaybackRates(): number[] { return this.deck.owns(this) ? (this.deck.real('getAvailablePlaybackRates', [1]) as number[]) : [1]; }
  setVolume(v: number): void { this.vol = v; if (this.deck.owns(this)) this.deck.call('setVolume', v); }
  setPlaybackQuality(q: string): void { this.quality = q; if (this.deck.owns(this)) this.deck.call('setPlaybackQuality', q); }
  seekTo(s: number, ahead?: boolean): void { if (this.deck.owns(this)) this.deck.call('seekTo', s, ahead ?? true); else if (this.arg) this.arg.startSeconds = s; }
  getVideoLoadedFraction(): number { return this.deck.owns(this) ? (this.deck.real('getVideoLoadedFraction', 0) as number) : 0; }
  destroy(): void { this.alive = false; this.deck.drop(this); }
}

export class DeckController {
  binder: Binder | null = null;
  /** Diagnosezeilen: gehen an die Senke, solange keine da ist, in den Puffer */
  private buf: string[] = [];
  private sink: ((l: string) => void) | null = null;
  readonly proxies = new Set<DeckProxy>();
  private player: RealPlayer | null = null;
  private ready = false;
  private initAt = 0;
  private starting: Promise<void> | null = null;
  private pending: (() => void) | null = null;
  private pendingFor: DeckProxy | null = null;
  /** Platzhalter des Containers: bei einem Fehlversuch der API wird er wiederverwendet, nie ein zweiter Container angelegt */
  private host: unknown = null;
  owner: DeckProxy | null = null;
  private seqN = 0;
  private cued: { owner: DeckProxy; id: string; start: number } | null = null;
  unlocked = false;
  private tryTap: { id: string; at: number; timer: unknown } | null = null;
  private appPauseAt = -1e9;
  private cmdAt = 0;
  private leftAt = 0;
  private lastYtNote = '';
  private shown = false;
  private lastRect: Rect | null = null;
  private still = 0;
  private cancelFrame: (() => void) | null = null;
  private covered: unknown = null;
  private lastHlsNote = '';
  /** Letzter Zustand des echten Players und Zeitpunkt, bis zu dem ein Pausen- oder Ende-Ereignis noch zum vorigen Ladevorgang gehört (kein Ereignis eines früheren Moments für den neuen) */
  private realSt = -1;
  private staleAt = 0;
  readonly stats = { n: 0, auto_ok: 0, swipe_ok: 0, tab_ok: 0, tap_ok: 0, taps_needed: 0, slow: 0, skipped: 0 };
  private readonly now: () => number;
  private readonly gestureAge: () => number;
  private readonly visible: () => boolean;
  private readonly setT: (fn: () => void, ms: number) => unknown;
  private readonly clrT: (t: unknown) => void;

  constructor(private readonly o: DeckOpts) {
    this.now = o.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    this.gestureAge = o.gestureAge ?? activationAgeMs;
    this.visible = o.visible ?? (() => typeof document === 'undefined' || document.visibilityState !== 'hidden');
    this.setT = o.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clrT = o.clearTimer ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>));
  }

  // ---------- Diagnose ----------
  log(line: string): void {
    if (this.sink) this.sink(line);
    else {
      this.buf.push(line);
      if (this.buf.length > 60) this.buf.shift();
    }
  }
  /** Senke der Diagnose setzen. Zeilen, die vorher entstanden, kommen zuerst. */
  setSink(f: ((l: string) => void) | null): void {
    this.sink = f;
    if (f) for (const l of this.buf.splice(0)) f(l);
  }

  // ---------- Aufbau ----------
  /** Container, IFrame und API anlegen (App-Start, auch im Audio- oder Text-Reiter). Mehrfacher Aufruf ist harmlos, die API lädt höchstens einmal. */
  ensure(): Promise<void> {
    if (this.starting) return this.starting;
    this.initAt = this.now();
    this.log('ytd: mode deck');
    const host = (this.host ??= this.o.view.create());
    this.starting = this.o
      .loadApi()
      .then((YT) => {
        const ready = new Promise<void>((res) => {
          this.player = new YT.Player(host as HTMLElement, {
            host: 'https://www.youtube-nocookie.com',
            width: '100%',
            height: '100%',
            playerVars: { ...PLAYER_VARS, origin: typeof location === 'undefined' ? '' : location.origin, playlist: undefined },
            events: {
              onReady: () => res(),
              onStateChange: (e: { data: number }) => this.onReal(e.data),
              onError: (e: { data: number }) => this.onRealError(e.data),
              onPlaybackRateChange: (e: { data: number }) => this.owner?.ev.onPlaybackRateChange?.(e),
            },
          }) as RealPlayer;
        });
        return ready;
      })
      .then(() => {
        this.ready = true;
        this.log(`ytd: iframe ready after ${Math.round(this.now() - this.initAt)} ms`);
        const p = this.pending;
        this.pending = null;
        this.pendingFor = null;
        p?.();
      })
      .catch(() => {
        this.starting = null;
        this.log('ytd: iframe failed (youtube api not reachable)');
      });
    return this.starting;
  }

  /** Namespace für createPlayer: jeder "Player" ist ein Stellvertreter. Er ist sofort bereit, das Deck stellt Befehle zurück, bis sein IFrame bereit ist. */
  namespace(): YTNamespace {
    const deck = this;
    class P extends DeckProxy {
      constructor(el: unknown, opts: Record<string, unknown>) {
        super(deck, el, (opts.events ?? {}) as DeckProxy['ev']);
        deck.proxies.add(this);
        deck.setT(() => {
          if (this.alive) this.ev.onReady?.();
        }, 0);
      }
    }
    return { Player: P as unknown as YTNamespace['Player'], PlayerState: { ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 } };
  }

  bind(b: Binder | null): void {
    this.binder = b;
    if (b) this.frameLoop();
  }

  // ---------- Zugriff des Stellvertreters ----------
  owns(p: DeckProxy): boolean {
    return this.owner === p && p.seq > 0 && this.player !== null && this.ready;
  }
  real(k: keyof RealPlayer, fallback: unknown): unknown {
    try {
      const f = this.player?.[k] as unknown;
      return typeof f === 'function' ? (f as () => unknown).call(this.player) : fallback;
    } catch {
      return fallback;
    }
  }
  call(k: keyof RealPlayer, ...a: unknown[]): void {
    try {
      const f = this.player?.[k] as unknown;
      if (typeof f === 'function') (f as (...x: unknown[]) => void).apply(this.player, a);
    } catch {
      /* Player noch nicht bereit */
    }
  }

  /** Das Deck spielt oder lädt gerade für den aktiven Moment, oder ein aktiver Stellvertreter hat einen Moment, den das Deck bald zeigt: kein Vorladen */
  busy(): boolean {
    for (const p of this.proxies) if (p.alive && p.arg && p.isActive()) return true;
    return false;
  }

  audio(p: DeckProxy): void {
    if (!this.owns(p)) return;
    try {
      if (p.wantMuted) this.player!.mute();
      else this.player!.unMute();
    } catch {
      /* Player noch nicht bereit */
    }
  }

  load(p: DeckProxy, a: Norm, play: boolean): void {
    p.arg = a;
    if (!p.alive) return;
    if (!p.isActive()) {
      // Nicht der aktive Moment: nur merken. Der nächste Moment darf vorbereitet werden, wenn das Deck nichts spielt.
      if (!play && this.binder?.rank(p.el) === 1 && !this.busy() && (!this.owner || this.owner.role === 'preload' || !this.owner.isActive() || this.owner === p)) this.start(p, false);
      else this.virtual(p);
      return;
    }
    this.start(p, play);
  }

  play(p: DeckProxy): void {
    if (!p.alive || !p.arg || !p.isActive()) return;
    if (this.owns(p)) {
      const wasCued = !!this.cued && this.cued.owner === p;
      p.role = 'active';
      this.markCmd();
      this.audio(p);
      // Vorbereitet (cue, z. B. Tippfläche) und jetzt gestartet: das ist der Start dieses Moments, mit Zeile und Zählung
      if (!p.session && p.arg) this.begin(p, p.arg, wasCued);
      this.call('playVideo');
      return;
    }
    // Der Stellvertreter hält den Moment nicht mehr im Deck (ein anderer hat es übernommen): neu laden
    this.start(p, true);
  }

  pause(p: DeckProxy): void {
    if (!this.owns(p)) return;
    this.appPauseAt = this.now();
    this.call('pauseVideo');
    this.refresh();
  }

  /** Ein Stellvertreter ohne Deck: Zustand CUED melden, damit der Slot ihn wie einen vorbereiteten Moment behandelt */
  private virtual(p: DeckProxy): void {
    if (p.seq === 0) p.st = STATE.CUED;
    this.setT(() => {
      if (p.alive && this.owner !== p && p.st === STATE.CUED) p.ev.onStateChange?.({ data: STATE.CUED });
    }, 0);
  }

  private start(p: DeckProxy, play: boolean): void {
    const a = p.arg!;
    if (!this.ready || !this.player) {
      // Runde 84: der Stellvertreter kann bis zum Ablauf abgebaut oder nicht mehr der aktive sein (Reiterwechsel): dann nichts laden, nichts spielen
      const t0 = this.now();
      const wid = a.videoId;
      this.log(`ytd: wait for iframe ${wid}`);
      this.pending = () => {
        this.log(`ytd: iframe wait ${wid} ${Math.round(this.now() - t0)}`);
        if (p.alive && p.isActive()) this.start(p, play);
      };
      this.pendingFor = p;
      void this.ensure();
      return;
    }
    const prev = this.owner;
    if (this.realSt === STATE.PLAYING || this.realSt === STATE.BUFFERING) this.staleAt = this.now();
    const reuse = !!this.cued && this.cued.owner === p && this.cued.id === a.videoId && this.cued.start === (a.startSeconds ?? 0) && prev === p;
    if (prev && prev !== p) this.detach(prev);
    this.owner = p;
    this.seqN += 1;
    p.seq = this.seqN;
    p.saw = false;
    p.role = play ? 'active' : 'preload';
    this.markCmd();
    this.audio(p);
    if (p.vol !== null) this.call('setVolume', p.vol);
    if (play) {
      this.begin(p, a, reuse);
      this.cued = null;
      p.st = STATE.BUFFERING;
      if (reuse) this.call('playVideo');
      else this.call('loadVideoById', { ...a });
    } else {
      this.cued = { owner: p, id: a.videoId, start: a.startSeconds ?? 0 };
      p.st = STATE.UNSTARTED;
      this.call('cueVideoById', { ...a });
    }
    this.refresh();
  }

  /** Ein Start eines Moments im Deck: Sitzung, Zählung und die Zeilen load (und tab back) */
  private begin(p: DeckProxy, a: Norm, cued: boolean): void {
    const via = this.binder?.via() ?? 'auto';
    const sess: Session = { id: a.videoId, via, at: this.now(), playedAt: 0, tapped: false, counted: false };
    this.closeSession(p, 'replaced');
    p.session = sess;
    this.stats.n += 1;
    const ageRaw = this.gestureAge();
    const age = ageRaw > 1e6 ? 'n/a' : String(Math.round(ageRaw));
    this.log(`ytd: load ${a.videoId} via=${via} gestureAge=${age} unlocked=${this.unlocked ? 1 : 0} cued=${cued ? 1 : 0}`);
    if (via === 'tab' && this.leftAt) this.log(`ytd: tab back ${a.videoId} unlocked=${this.unlocked ? 1 : 0}`);
    if (this.tryTap && this.tryTap.id === a.videoId) sess.tapped = true;
  }

  private markCmd(): void {
    this.cmdAt = this.now();
  }

  /** Der Stellvertreter gibt das Deck ab (ein anderer übernimmt): Zustand CUED, kein Ereignis eines früheren Ladevorgangs mehr */
  private detach(p: DeckProxy): void {
    this.closeSession(p, 'left');
    if (p.st === STATE.PLAYING || p.st === STATE.BUFFERING) {
      this.appPauseAt = this.now();
      this.staleAt = this.now();
      this.call('pauseVideo');
    }
    p.seq = 0;
    p.st = STATE.CUED;
    this.setT(() => {
      if (p.alive && p.seq === 0 && p.st === STATE.CUED) p.ev.onStateChange?.({ data: STATE.CUED });
    }, 0);
  }

  /** Eine Sitzung (ein Moment im Deck) endet, ohne dass ein Bild kam: gilt in der Zusammenfassung als übersprungen */
  private closeSession(p: DeckProxy, _why: string): void {
    const s = p.session;
    p.session = null;
    if (s && !s.playedAt && !s.counted) {
      s.counted = true;
      this.stats.skipped += 1;
    }
  }

  /** Slot abgebaut (Reiterwechsel, Neuaufbau): ein haltender Stellvertreter pausiert das Deck und versteckt es, der IFrame bleibt */
  drop(p: DeckProxy): void {
    this.proxies.delete(p);
    if (this.pendingFor === p) {
      this.pending = null;
      this.pendingFor = null;
    }
    if (this.owner !== p) return;
    if (this.player && this.ready && (p.st === STATE.PLAYING || p.st === STATE.BUFFERING)) {
      this.appPauseAt = this.now();
      this.call('pauseVideo');
    }
    this.closeSession(p, 'destroyed');
    this.owner = null;
    this.cued = null;
    p.seq = 0;
    this.leftAt = this.now();
    this.refresh();
  }

  // ---------- Ereignisse des echten Players ----------
  private onReal(state: number): void {
    this.realSt = state;
    const p = this.owner;
    if (!p || !p.alive || p.seq === 0) return;
    const at = this.now();
    // Pausen- und Ende-Ereignis des vorigen Ladevorgangs, das nach dem neuen Befehl ankommt: gehört nicht dem neuen Moment
    if (state === STATE.PLAYING || state === STATE.BUFFERING || state === STATE.CUED) p.saw = true;
    else if (!p.saw && (state === STATE.PAUSED || state === STATE.ENDED) && this.staleAt && at - this.staleAt < STALE_MS) return;
    const prev = p.st;
    p.st = state;
    const s = p.session;
    if (state === STATE.PLAYING && s && !s.playedAt) {
      s.playedAt = at;
      const ms = Math.round(at - s.at);
      let muted = 1;
      try {
        muted = this.player?.isMuted() ? 1 : 0;
      } catch {
        /* Player nicht bereit */
      }
      this.log(`ytd: first playing ${s.id} after ${ms} ms muted=${muted}`);
      if (!s.counted) {
        s.counted = true;
        if (s.via === 'auto') this.stats.auto_ok += 1;
        else if (s.via === 'swipe') this.stats.swipe_ok += 1;
        else if (s.via === 'tab') this.stats.tab_ok += 1;
        else this.stats.tap_ok += 1;
        if (ms > SLOW_FIRST_MS) this.stats.slow += 1;
      }
      if (muted === 0) {
        if (this.tryTap && this.tryTap.id === s.id) {
          this.log(`ytd: unlock ok after ${Math.round(at - this.tryTap.at)} ms`);
          this.clrT(this.tryTap.timer);
          this.tryTap = null;
        }
        this.unlocked = true;
      }
    }
    // Selbstpause: der Player hält an, ohne dass die App es wollte (iOS ohne Freigabe). Nur nach einem Start des aktiven Moments.
    if (state === STATE.PAUSED && prev !== STATE.PAUSED && s && p.role === 'active' && at - this.appPauseAt > APP_PAUSE_GRACE_MS && this.visible()) {
      this.log(`ytd: self-pause ${s.id} st=${state} after ${Math.round(at - this.cmdAt)} ms`);
      this.unlocked = false;
      this.refused(p, 'self-pause');
    }
    p.ev.onStateChange?.({ data: state });
    this.refresh();
  }

  private onRealError(code: number): void {
    const p = this.owner;
    if (!p || !p.alive || p.seq === 0) return;
    p.ev.onError?.({ data: code });
  }

  private refused(p: DeckProxy, why: string): void {
    this.stats.taps_needed += 1;
    this.binder?.refused?.(p.el, why);
  }

  // ---------- Meldungen des Feeds ----------
  /** Tipp auf die Tippfläche (startFromTap) im Deck-Modus: er startet das Deck in der Geste. Misst die Freigabe. */
  markTap(id: string): void {
    if (this.tryTap) this.clrT(this.tryTap.timer);
    const ageRaw = this.gestureAge();
    this.log(`ytd: unlock tap ${id} gestureAge=${ageRaw > 1e6 ? 'n/a' : Math.round(ageRaw)}`);
    const at = this.now();
    const timer = this.setT(() => {
      const t = this.tryTap;
      if (!t || t.id !== id) return;
      this.tryTap = null;
      const o = this.owner;
      if (o?.session?.playedAt) return;
      this.unlocked = false;
      this.log(`ytd: unlock failed st=${o ? o.st : 'n/a'} after ${Math.round(this.now() - at)} ms`);
    }, UNLOCK_WINDOW_MS);
    this.tryTap = { id, at, timer };
  }
  /** Eine Tippfläche steht für einen YouTube-Moment im Deck-Modus */
  noteTapNeeded(): void {
    this.stats.taps_needed += 1;
  }
  /** Ein HLS-Moment folgt direkt auf einen YouTube-Moment: ok oder abgelehnt (einmal je Moment) */
  noteHls(id: string, ok: boolean): void {
    const k = `${id}:${ok ? 1 : 0}`;
    if (this.lastHlsNote === k) return;
    this.lastHlsNote = k;
    this.log(`ytd: hls after yt ${id} ${ok ? 'ok' : 'refused'}`);
  }
  /** Ein YouTube-Moment folgt direkt auf einen HLS-Moment (nach einem Tipp auf diesen): spielt ohne neuen Tipp (ok) oder braucht eine Tippfläche */
  noteYtAfterHls(id: string, ok: boolean): void {
    const k = `${id}:${ok ? 1 : 0}`;
    if (this.lastYtNote === k) return;
    this.lastYtNote = k;
    this.log(`ytd: yt after hls ${id} ${ok ? 'ok' : 'needs tap'}`);
  }
  summary(): string {
    const s = this.stats;
    return `ytd: summary n=${s.n} auto_ok=${s.auto_ok} swipe_ok=${s.swipe_ok} tab_ok=${s.tab_ok} taps_needed=${s.taps_needed} slow=${s.slow} skipped=${s.skipped} tap_ok=${s.tap_ok}`;
  }
  logSummary(): void {
    this.log(this.summary());
  }

  // ---------- Fläche ----------
  /** Sichtbarkeit und Lage sofort neu bestimmen (synchron im Ereignis, damit Standbild und Deck im selben Zug wechseln) */
  refresh(): void {
    const p = this.owner;
    const b = this.binder;
    const want = !!p && !!b && p.seq > 0 && p.role === 'active' && p.st === STATE.PLAYING && b.isActive(p.el) && b.showable(p.el);
    if (!want || !p || !b) {
      this.hide();
      this.syncCover();
      return;
    }
    const r = b.rect(p.el);
    if (!r) {
      this.hide();
      this.syncCover();
      return;
    }
    // Die Fläche hat sich bewegt (Kartenwechsel): erst zeigen, wenn sie wieder steht (tick), bis dahin trägt das Standbild
    if (this.lastRect && differs(this.lastRect, r)) {
      this.hide();
      this.lastRect = r;
      this.still = 0;
      this.syncCover();
      return;
    }
    this.o.view.setBox(r);
    this.lastRect = r;
    this.still = SETTLE_FRAMES;
    if (!this.shown) {
      this.shown = true;
      this.o.view.setVisible(true);
    }
    this.syncCover();
  }
  /** Das Standbild bleibt über der Fläche, solange der Player spielt, das Deck aber (noch) nicht darüber liegt, und der Feed das Bild des Moments zeigen will */
  private syncCover(): void {
    const p = this.owner;
    const b = this.binder;
    const on = !!p && !!b && p.seq > 0 && p.role === 'active' && p.st === STATE.PLAYING && !this.shown && b.isActive(p.el) && b.showable(p.el);
    if (on) {
      if (this.covered !== p!.el) {
        if (this.covered) b!.cover?.(this.covered, false);
        this.covered = p!.el;
        b!.cover?.(p!.el, true);
      }
    } else if (this.covered) {
      const el = this.covered;
      this.covered = null;
      this.binder?.cover?.(el, false);
    }
  }
  private hide(): void {
    if (!this.shown) return;
    this.shown = false;
    this.o.view.setVisible(false);
  }
  /** Ein Frame: die Fläche folgt dem Slot. Bewegt sie sich (Kartenwechsel), ist das Deck verborgen, bis sie wieder steht (Standbild trägt die Bewegung). */
  tick(): void {
    const p = this.owner;
    const b = this.binder;
    const off = (): void => {
      this.hide();
      this.syncCover();
    };
    if (!p || !b || p.seq === 0 || p.role !== 'active' || p.st !== STATE.PLAYING) return off();
    if (!b.isActive(p.el) || !b.showable(p.el)) return off();
    const r = b.rect(p.el);
    if (!r) return off();
    const l = this.lastRect;
    const moved = !l || differs(l, r);
    if (moved) {
      this.hide();
      this.lastRect = r;
      this.still = 0;
      this.syncCover();
      return;
    }
    if (this.still < SETTLE_FRAMES) this.still += 1;
    if (!this.shown && this.still >= SETTLE_FRAMES) {
      this.o.view.setBox(r);
      this.shown = true;
      this.o.view.setVisible(true);
    }
    this.syncCover();
  }
  private frameLoop(): void {
    if (this.cancelFrame) return;
    const loop = (): void => {
      this.tick();
      this.cancelFrame = this.binder ? this.o.view.frame(loop) : null;
    };
    this.cancelFrame = this.o.view.frame(loop);
  }
  /** Der Feed ist abgebaut (Reiterwechsel): Summe ausgeben, Deck versteckt */
  leave(): void {
    if (this.covered) this.binder?.cover?.(this.covered, false);
    this.covered = null;
    this.binder = null;
    // Reiter verlassen (auch bei einem HLS-Moment): die Rückkehr wird als "tab back" ausgewiesen
    this.leftAt = this.now();
    this.cancelFrame?.();
    this.cancelFrame = null;
    this.hide();
    this.logSummary();
  }
  /** Die App geht in den Hintergrund */
  background(): void {
    this.logSummary();
  }

  /** Nur Tests */
  get isShown(): boolean {
    return this.shown;
  }
  /** Nur Tests (lesend): Zustand des Decks */
  debug(): { shown: boolean; covered: boolean; unlocked: boolean; st: number | null; role: string | null; seq: number | null; id: string | null; stats: DeckController['stats'] } {
    const p = this.owner;
    return { shown: this.shown, covered: !!this.covered, unlocked: this.unlocked, st: p ? p.st : null, role: p ? p.role : null, seq: p ? p.seq : null, id: p?.arg?.videoId ?? null, stats: { ...this.stats } };
  }
}

// ---------- Die echte Fläche im Browser ----------
export function browserView(): DeckView {
  let box: HTMLDivElement | null = null;
  return {
    create() {
      box = document.createElement('div');
      box.setAttribute('data-testid', 'yt-deck');
      box.setAttribute('aria-hidden', 'true');
      // Fest über dem Fenster, ausserhalb des Feeds. Nur Lage (transform) und Grösse ändern sich, der Container hängt nie um.
      box.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;border-radius:0;visibility:hidden;pointer-events:none;z-index:5;background:black;transform:translate3d(0,0,0)';
      const host = document.createElement('div');
      host.style.cssText = 'width:100%;height:100%';
      box.appendChild(host);
      document.body.appendChild(box);
      return host;
    },
    setBox(r) {
      if (!box) return;
      box.style.width = `${r.w}px`;
      box.style.height = `${r.h}px`;
      box.style.borderRadius = `${r.radius ?? 0}px`;
      box.style.transform = `translate3d(${r.x}px,${r.y}px,0)`;
    },
    setVisible(v) {
      if (box) box.style.visibility = v ? 'visible' : 'hidden';
    },
    frame(fn) {
      const id = requestAnimationFrame(fn);
      return () => cancelAnimationFrame(id);
    },
  };
}

let singleton: DeckController | null = null;
/** Das Deck der Sitzung. Im Modus slots wird es nie angelegt (ytDeck() nur nach deckOn() aufrufen). */
export function ytDeck(): DeckController {
  if (!singleton) {
    singleton = new DeckController({ loadApi: loadYT, view: browserView() });
    // Die Zeilen des Decks gehen in dieselbe Diagnose wie die des Feeds, auch wenn gerade kein Feed steht (App-Start, Audio- und Text-Reiter)
    singleton.setSink((l) => diagLog.push(l));
    // Nur Tests (lesend), wie window.__core
    if (typeof window !== 'undefined') (window as unknown as { __ytdeck?: () => unknown }).__ytdeck = () => singleton!.debug();
  }
  return singleton;
}
