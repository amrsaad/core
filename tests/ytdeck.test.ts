// Runde 84 Teil 2: YouTube-Deck (src/video/ytDeck.ts) mit nachgebautem Player, nachgebauter Fläche und nachgebautem Feed (Binder). Kein Browser.
import { describe, expect, it } from 'vitest';
import { DeckController, ytModeFrom, YT_KEY, type Binder, type DeckView, type Rect, type Via } from '../src/video/ytDeck';
import type { YTNamespace } from '../src/video/ytApi';

class FakeReal {
  cmds: string[] = [];
  muted = true;
  ev: Record<string, (e: { data: number }) => void>;
  constructor(_el: unknown, opts: { events: Record<string, (e: { data: number }) => void> }) {
    this.ev = opts.events;
    created.push(this);
    setTimeout(() => this.ev.onReady?.({ data: 0 }), 0);
  }
  loadVideoById(a: { videoId: string }) { this.cmds.push(`load ${a.videoId}`); }
  cueVideoById(a: { videoId: string }) { this.cmds.push(`cue ${a.videoId}`); }
  playVideo() { this.cmds.push('play'); }
  pauseVideo() { this.cmds.push('pause'); }
  mute() { this.muted = true; this.cmds.push('mute'); }
  unMute() { this.muted = false; this.cmds.push('unmute'); }
  isMuted() { return this.muted; }
  getCurrentTime() { return 1.5; }
  getDuration() { return 60; }
  setVolume(v: number) { this.cmds.push(`volume ${v}`); }
  setPlaybackRate(r: number) { this.cmds.push(`rate ${r}`); }
  seekTo(s: number) { this.cmds.push(`seek ${s}`); }
  emit(s: number) { this.ev.onStateChange({ data: s }); }
}
let created: FakeReal[] = [];
const NS = { Player: FakeReal, PlayerState: { ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 } } as unknown as YTNamespace;

interface SlotInfo { active: boolean; rank: number; rect: Rect | null; showable: boolean }

function setup() {
  created = [];
  let t = 1000;
  const timers: { at: number; fn: () => void; id: number }[] = [];
  let tid = 0;
  const lines: string[] = [];
  const view = { creates: 0, boxes: [] as Rect[], vis: [] as boolean[], frames: [] as (() => void)[] };
  const v: DeckView = {
    create: () => { view.creates += 1; return {}; },
    setBox: (r) => view.boxes.push(r),
    setVisible: (x) => view.vis.push(x),
    frame: (fn) => { view.frames.push(fn); return () => {}; },
  };
  let loads = 0;
  let gesture = 1e9;
  const deck = new DeckController({
    loadApi: () => { loads += 1; return Promise.resolve(NS); },
    view: v,
    now: () => t,
    gestureAge: () => gesture,
    visible: () => true,
    setTimer: (fn, ms) => { const id = ++tid; timers.push({ at: t + ms, fn, id }); return id; },
    clearTimer: (id) => { const i = timers.findIndex((x) => x.id === id); if (i >= 0) timers.splice(i, 1); },
  });
  deck.setSink((l) => lines.push(l));
  const slots = new Map<unknown, SlotInfo>();
  let via: Via = 'swipe';
  const refused: string[] = [];
  const binder: Binder = {
    isActive: (el) => !!slots.get(el)?.active,
    rank: (el) => slots.get(el)?.rank ?? -99,
    rect: (el) => slots.get(el)?.rect ?? null,
    showable: (el) => !!slots.get(el)?.showable,
    via: () => via,
    refused: (_el, why) => refused.push(why),
  };
  deck.bind(binder);
  const ns = deck.namespace();
  const mk = (info: Partial<SlotInfo> = {}) => {
    const el = {};
    slots.set(el, { active: false, rank: 0, rect: { x: 10, y: 20, w: 300, h: 170 }, showable: true, ...info });
    const events: number[] = [];
    const p = new ns.Player(el as unknown as HTMLElement, { events: { onReady: () => {}, onStateChange: (e: { data: number }) => events.push(e.data) } }) as unknown as import('../src/video/ytDeck').DeckProxy;
    return { el, p, events, info: slots.get(el)! };
  };
  const advance = (ms: number) => {
    t += ms;
    for (const x of [...timers].filter((y) => y.at <= t)) { timers.splice(timers.indexOf(x), 1); x.fn(); }
  };
  return { deck, view, lines, mk, advance, slots, refused, real: () => created[0], setVia: (x: Via) => { via = x; }, setGesture: (x: number) => { gesture = x; }, loads: () => loads, now: () => t };
}
const flush = async (s: ReturnType<typeof setup>) => {
  for (let i = 0; i < 5; i++) { await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); s.advance(1); }
};

describe('Schalter ?yt=', () => {
  const mkStore = (init?: string) => { const m = new Map<string, string>(init ? [[YT_KEY, init]] : []); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
  it('Standard slots, ?yt=deck schaltet ein und wird gemerkt, ?yt=slots hebt es auf', () => {
    const st = mkStore();
    expect(ytModeFrom('', st)).toBe('slots');
    expect(ytModeFrom('?yt=deck', st)).toBe('deck');
    expect(ytModeFrom('', st)).toBe('deck');
    expect(ytModeFrom('?x=1', st)).toBe('deck');
    expect(ytModeFrom('?yt=slots', st)).toBe('slots');
    expect(ytModeFrom('', st)).toBe('slots');
  });
  it('unbekannter Wert und gesperrter Speicher: slots', () => {
    expect(ytModeFrom('?yt=foo', mkStore())).toBe('slots');
    expect(ytModeFrom('?yt=deck', null)).toBe('deck');
    expect(ytModeFrom('', { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } })).toBe('slots');
  });
});

describe('Modus slots: das Deck legt nichts an', () => {
  it('Konstruktor und namespace() legen weder Fläche noch API an', () => {
    const s = setup();
    expect(s.view.creates).toBe(0);
    expect(s.loads()).toBe(0);
    s.mk();
    expect(s.view.creates).toBe(0);
    expect(s.loads()).toBe(0);
    expect(s.lines).toEqual([]);
  });
});

describe('Aufbau', () => {
  it('ensure legt einmal an, lädt die API einmal und meldet bereit', async () => {
    const s = setup();
    void s.deck.ensure();
    void s.deck.ensure();
    await flush(s);
    expect(s.view.creates).toBe(1);
    expect(s.loads()).toBe(1);
    expect(created.length).toBe(1);
    expect(s.lines[0]).toBe('ytd: mode deck');
    expect(s.lines.some((l) => /^ytd: iframe ready after \d+ ms$/.test(l))).toBe(true);
  });
  it('ein Befehl vor der Bereitschaft wartet und läuft danach (der letzte gilt)', async () => {
    const s = setup();
    const a = s.mk({ active: true });
    a.p.loadVideoById({ videoId: 'aaa', startSeconds: 5 });
    expect(created.length).toBe(0);
    await flush(s);
    expect(s.real().cmds).toContain('load aaa');
  });
});

describe('Stellvertreter reicht nur für den aktiven Slot durch', () => {
  it('aktiver Slot lädt im Deck, nicht aktiver Slot nur als merken (CUED), kein Befehl an den Player', async () => {
    const s = setup();
    void s.deck.ensure();
    await flush(s);
    const a = s.mk({ active: true });
    const b = s.mk({ rank: 1 });
    b.p.loadVideoById({ videoId: 'bbb' });
    expect(s.real().cmds.filter((c) => /load|cue/.test(c))).toEqual([]);
    a.p.loadVideoById({ videoId: 'aaa', startSeconds: 3, endSeconds: 9 });
    expect(s.real().cmds.filter((c) => /load|cue/.test(c))).toEqual(['load aaa']);
    await flush(s);
    expect(b.events).toContain(5);
    expect(b.p.getPlayerState()).toBe(5);
  });
  it('play, pause, seek, Tempo: nur der Halter wirkt, ein anderer Stellvertreter ist still', async () => {
    const s = setup();
    void s.deck.ensure();
    await flush(s);
    const a = s.mk({ active: true });
    const b = s.mk({ rank: 1 });
    a.p.loadVideoById({ videoId: 'aaa' });
    s.real().cmds.length = 0;
    b.p.playVideo();
    b.p.pauseVideo();
    b.p.setPlaybackRate(1.5);
    b.p.seekTo(7);
    expect(s.real().cmds).toEqual([]);
    a.p.setPlaybackRate(1.5);
    a.p.seekTo(7);
    a.p.pauseVideo();
    expect(s.real().cmds).toEqual(['rate 1.5', 'seek 7', 'pause']);
  });
  it('Ton: mute und unMute vor dem Laden werden mit dem Laden angewendet (Reihenfolge wie im Slot)', async () => {
    const s = setup();
    void s.deck.ensure();
    await flush(s);
    const a = s.mk({ active: true });
    a.p.unMute();
    s.real().cmds.length = 0;
    a.p.loadVideoById({ videoId: 'aaa' });
    expect(s.real().cmds.slice(0, 2)).toEqual(['unmute', 'load aaa']);
    expect(a.p.isMuted()).toBe(false);
  });
});

describe('Ladevorgang, Freigabe und Messzeilen', () => {
  it('Zeile load mit via, gestureAge, unlocked, cued und first playing mit muted', async () => {
    const s = setup();
    void s.deck.ensure();
    await flush(s);
    s.setVia('tab');
    const a = s.mk({ active: true });
    a.p.unMute();
    a.p.loadVideoById({ videoId: 'aaa' });
    expect(s.lines).toContain('ytd: load aaa via=tab gestureAge=n/a unlocked=0 cued=0');
    s.advance(700);
    s.real().emit(1);
    expect(s.lines.some((l) => /^ytd: first playing aaa after 700 ms muted=0$/.test(l))).toBe(true);
    expect(s.deck.unlocked).toBe(true);
  });
  it('Tipp: unlock tap, danach unlock ok nach dem ersten Bild, Deck freigegeben', async () => {
    const s = setup();
    void s.deck.ensure();
    await flush(s);
    s.setVia('tap');
    s.setGesture(12);
    const a = s.mk({ active: true });
    a.p.unMute();
    s.deck.markTap('aaa');
    a.p.loadVideoById({ videoId: 'aaa' });
    s.advance(400);
    s.real().emit(1);
    expect(s.lines).toContain('ytd: unlock tap aaa gestureAge=12');
    expect(s.lines.some((l) => /^ytd: unlock ok after 400 ms$/.test(l))).toBe(true);
    expect(s.deck.unlocked).toBe(true);
  });
  it('Tippfläche: der aktive Moment wird nur vorbereitet (cue), der Tipp startet ihn mit playVideo: Zeile load via=tap mit cued=1, Zählung, unlock ok', async () => {
    const s = setup();
    void s.deck.ensure();
    await flush(s);
    s.setVia('tap');
    s.setGesture(5);
    const a = s.mk({ active: true });
    a.p.cueVideoById({ videoId: 'aaa', startSeconds: 2 });
    expect(s.real().cmds.some((c) => c === 'cue aaa')).toBe(true);
    s.advance(900);
    a.p.unMute();
    s.deck.markTap('aaa');
    a.p.playVideo();
    s.advance(250);
    s.real().emit(1);
    expect(s.lines).toContain('ytd: load aaa via=tap gestureAge=5 unlocked=0 cued=1');
    expect(s.lines.some((l) => /^ytd: unlock ok after 250 ms$/.test(l))).toBe(true);
    expect(s.deck.stats.n).toBe(1);
    expect(s.deck.stats.tap_ok).toBe(1);
  });
  it('Tipp ohne Bild: nach 3 s unlock failed mit Zustand, Deck nicht freigegeben', async () => {
    const s = setup();
    void s.deck.ensure();
    await flush(s);
    const a = s.mk({ active: true });
    s.deck.markTap('aaa');
    a.p.loadVideoById({ videoId: 'aaa' });
    s.real().emit(3);
    s.real().emit(-1);
    s.advance(3100);
    expect(s.lines.some((l) => /^ytd: unlock failed st=-1 after 3\d{3} ms$/.test(l))).toBe(true);
    expect(s.deck.unlocked).toBe(false);
  });
  it('Selbstpause ohne eigenen Pausebefehl: Zeile, nicht freigegeben, der Feed zeigt die Tippfläche', async () => {
    const s = setup();
    void s.deck.ensure();
    await flush(s);
    const a = s.mk({ active: true });
    a.p.unMute();
    a.p.loadVideoById({ videoId: 'aaa' });
    s.advance(300);
    s.real().emit(1);
    expect(s.deck.unlocked).toBe(true);
    s.advance(1500);
    s.real().emit(2);
    expect(s.lines.some((l) => /^ytd: self-pause aaa st=2 after 1\d{3} ms$/.test(l))).toBe(true);
    expect(s.deck.unlocked).toBe(false);
    expect(s.refused).toEqual(['self-pause']);
    expect(s.deck.stats.taps_needed).toBe(1);
  });
  it('eigene Pause ist keine Selbstpause', async () => {
    const s = setup();
    void s.deck.ensure();
    await flush(s);
    const a = s.mk({ active: true });
    a.p.loadVideoById({ videoId: 'aaa' });
    s.real().emit(1);
    s.advance(3000);
    a.p.pauseVideo();
    s.real().emit(2);
    expect(s.lines.some((l) => /self-pause/.test(l))).toBe(false);
    expect(s.refused).toEqual([]);
  });
  it('Zusammenfassung zählt Starts nach Herkunft, langsame und übersprungene', async () => {
    const s = setup();
    void s.deck.ensure();
    await flush(s);
    const a = s.mk({ active: true });
    const b = s.mk({ active: false });
    s.setVia('auto');
    a.p.loadVideoById({ videoId: 'aaa' });
    s.advance(500);
    s.real().emit(1);
    // zweiter Start per Wisch, erstes Bild nach 3,5 s (langsam)
    a.info.active = false;
    b.info.active = true;
    s.setVia('swipe');
    b.p.loadVideoById({ videoId: 'bbb' });
    s.advance(3500);
    s.real().emit(1);
    // dritter Start (Reiter), verlassen ohne Bild: übersprungen
    a.info.active = true;
    b.info.active = false;
    s.setVia('tab');
    a.p.loadVideoById({ videoId: 'ccc' });
    a.p.destroy();
    s.deck.logSummary();
    expect(s.lines[s.lines.length - 1]).toBe('ytd: summary n=3 auto_ok=1 swipe_ok=1 tab_ok=0 taps_needed=0 slow=1 skipped=1 tap_ok=0');
  });
});

describe('Kennung je Ladevorgang', () => {
  it('Ereignisse gehen nur an den Halter, ein Wechsel setzt den früheren auf CUED', async () => {
    const s = setup();
    void s.deck.ensure();
    await flush(s);
    const a = s.mk({ active: true });
    const b = s.mk({ active: false });
    a.p.loadVideoById({ videoId: 'aaa' });
    s.real().emit(1);
    expect(a.p.getPlayerState()).toBe(1);
    a.info.active = false;
    b.info.active = true;
    b.p.loadVideoById({ videoId: 'bbb' });
    await flush(s);
    expect(a.p.getPlayerState()).toBe(5);
    a.events.length = 0;
    b.events.length = 0;
    s.real().emit(3);
    s.real().emit(1);
    expect(a.events).toEqual([]);
    expect(b.events).toEqual([3, 1]);
  });
  it('ein spätes Pausen-Ereignis des vorigen Moments wird dem neuen nicht zugeschrieben', async () => {
    const s = setup();
    void s.deck.ensure();
    await flush(s);
    const a = s.mk({ active: true });
    const b = s.mk({ active: false });
    a.p.loadVideoById({ videoId: 'aaa' });
    s.real().emit(1);
    a.info.active = false;
    b.info.active = true;
    b.p.loadVideoById({ videoId: 'bbb' });
    b.events.length = 0;
    s.real().emit(2); // Pause des alten Moments, kommt nach dem neuen Befehl
    expect(b.events).toEqual([]);
    expect(b.p.getPlayerState()).not.toBe(2);
    s.real().emit(3);
    s.real().emit(2); // jetzt eine echte Pause des neuen
    expect(b.events).toEqual([3, 2]);
  });
});

describe('Vorladen nur wenn das Deck frei ist', () => {
  it('der nächste Moment wird vorbereitet (cue), wenn kein aktiver Moment auf das Deck wartet, und startet dann ohne neues Laden', async () => {
    const s = setup();
    void s.deck.ensure();
    await flush(s);
    const n = s.mk({ rank: 1 });
    n.p.cueVideoById({ videoId: 'nnn', startSeconds: 4 });
    expect(s.real().cmds).toContain('cue nnn');
    n.info.rank = 0;
    n.info.active = true;
    n.p.loadVideoById({ videoId: 'nnn', startSeconds: 4 });
    expect(s.real().cmds.filter((c) => /^load/.test(c))).toEqual([]);
    expect(s.real().cmds[s.real().cmds.length - 1]).toBe('play');
    expect(s.lines.some((l) => /^ytd: load nnn via=swipe .* cued=1$/.test(l))).toBe(true);
  });
  it('spielt das Deck einen YouTube-Moment (aktiv), wird der nächste nicht vorbereitet', async () => {
    const s = setup();
    void s.deck.ensure();
    await flush(s);
    const a = s.mk({ active: true });
    const n = s.mk({ rank: 1 });
    a.p.loadVideoById({ videoId: 'aaa' });
    s.real().emit(1);
    n.p.cueVideoById({ videoId: 'nnn' });
    expect(s.real().cmds.some((c) => c === 'cue nnn')).toBe(false);
    expect(a.p.getPlayerState()).toBe(1);
  });
  it('nur der nächste (Rang 1) bereitet vor, nicht der übernächste', async () => {
    const s = setup();
    void s.deck.ensure();
    await flush(s);
    const n2 = s.mk({ rank: 2 });
    n2.p.cueVideoById({ videoId: 'n22' });
    expect(s.real().cmds.some((c) => /cue/.test(c))).toBe(false);
  });
  it('der aktive Moment übernimmt das Deck von einem Vorbereiteten eines anderen Moments und ein späterer Vorbereiter stört den aktiven nicht', async () => {
    const s = setup();
    void s.deck.ensure();
    await flush(s);
    const n = s.mk({ rank: 1 });
    n.p.cueVideoById({ videoId: 'nnn' });
    const a = s.mk({ active: true });
    a.p.loadVideoById({ videoId: 'aaa' });
    expect(s.real().cmds[s.real().cmds.length - 1]).toBe('load aaa');
    expect(s.deck.owner).toBe(a.p);
  });
});

describe('Reiterwechsel', () => {
  it('Abbau des Halters pausiert das Deck und versteckt es, der IFrame bleibt (kein zweiter Player)', async () => {
    const s = setup();
    void s.deck.ensure();
    await flush(s);
    const a = s.mk({ active: true });
    a.p.loadVideoById({ videoId: 'aaa' });
    s.real().emit(1);
    expect(s.deck.isShown).toBe(true);
    a.p.destroy();
    expect(s.real().cmds[s.real().cmds.length - 1]).toBe('pause');
    expect(s.deck.isShown).toBe(false);
    expect(created.length).toBe(1);
    expect(s.view.creates).toBe(1);
  });
  it('Rückkehr: neuer Stellvertreter lädt via tab, Zeile tab back mit unlocked', async () => {
    const s = setup();
    void s.deck.ensure();
    await flush(s);
    const a = s.mk({ active: true });
    a.p.unMute();
    a.p.loadVideoById({ videoId: 'aaa' });
    s.real().emit(1);
    a.p.destroy();
    s.deck.leave();
    s.deck.bind({ isActive: (el) => !!s.slots.get(el)?.active, rank: () => 0, rect: () => ({ x: 0, y: 0, w: 1, h: 1 }), showable: () => true, via: () => 'tab' });
    const b = s.mk({ active: true });
    b.p.loadVideoById({ videoId: 'aaa' });
    expect(s.lines).toContain('ytd: tab back aaa unlocked=1');
    expect(s.lines.some((l) => /^ytd: load aaa via=tab /.test(l))).toBe(true);
    expect(s.lines.filter((l) => l.startsWith('ytd: summary')).length).toBe(1);
  });
});

describe('Fläche: deckungsgleich, ruhig, nur bei spielendem aktivem Moment', () => {
  it('sichtbar erst mit PLAYING, mit der Fläche des Slots; bei Pause oder wenn der Feed es verbietet versteckt', async () => {
    const s = setup();
    void s.deck.ensure();
    await flush(s);
    const a = s.mk({ active: true, rect: { x: 8, y: 100, w: 377, h: 212 } });
    a.p.loadVideoById({ videoId: 'aaa' });
    expect(s.deck.isShown).toBe(false);
    s.real().emit(3);
    expect(s.deck.isShown).toBe(false);
    s.real().emit(1);
    expect(s.deck.isShown).toBe(true);
    expect(s.view.boxes[s.view.boxes.length - 1]).toEqual({ x: 8, y: 100, w: 377, h: 212 });
    a.info.showable = false; // Standbild, Tippfläche oder Pause
    s.real().emit(2);
    expect(s.deck.isShown).toBe(false);
  });
  it('bewegt sich die Fläche (Kartenwechsel), versteckt der Frame das Deck und zeigt es erst nach zwei ruhigen Frames wieder', async () => {
    const s = setup();
    void s.deck.ensure();
    await flush(s);
    const a = s.mk({ active: true });
    a.p.loadVideoById({ videoId: 'aaa' });
    s.real().emit(1);
    expect(s.deck.isShown).toBe(true);
    a.info.rect = { x: 10, y: 60, w: 300, h: 170 };
    s.deck.tick();
    expect(s.deck.isShown).toBe(false);
    s.deck.tick();
    expect(s.deck.isShown).toBe(false);
    s.deck.tick();
    expect(s.deck.isShown).toBe(true);
    expect(s.view.boxes[s.view.boxes.length - 1].y).toBe(60);
  });
  it('kein aktiver Slot (andere Reiter, HLS-Moment): nie sichtbar', async () => {
    const s = setup();
    void s.deck.ensure();
    await flush(s);
    const a = s.mk({ active: true });
    a.p.loadVideoById({ videoId: 'aaa' });
    s.real().emit(1);
    a.info.active = false;
    s.deck.tick();
    expect(s.deck.isShown).toBe(false);
  });
});

describe('HLS direkt nach YouTube', () => {
  it('eine Zeile je Ergebnis', () => {
    const s = setup();
    s.deck.noteHls('h1', true);
    s.deck.noteHls('h1', true);
    s.deck.noteHls('h2', false);
    expect(s.lines).toEqual(['ytd: hls after yt h1 ok', 'ytd: hls after yt h2 refused']);
  });
});

describe('Standbild bleibt, solange das Deck nicht über der Fläche liegt', () => {
  it('Bewegung der Fläche: Standbild an (cover), nach zwei ruhigen Frames Deck an und Standbild frei', async () => {
    const s = setup();
    const covers: boolean[] = [];
    void s.deck.ensure();
    await flush(s);
    const a = s.mk({ active: true });
    const b = (s.deck as unknown as { binder: Binder }).binder;
    b.cover = (_el, on) => covers.push(on);
    a.p.loadVideoById({ videoId: 'aaa' });
    s.real().emit(1);
    expect(s.deck.isShown).toBe(true);
    expect(covers).toEqual([]);
    a.info.rect = { x: 10, y: 80, w: 300, h: 170 };
    s.deck.tick();
    expect(s.deck.isShown).toBe(false);
    expect(covers).toEqual([true]);
    s.deck.tick();
    s.deck.tick();
    expect(s.deck.isShown).toBe(true);
    expect(covers).toEqual([true, false]);
  });
  it('Pause oder Tippfläche (nicht showable): kein cover, das übernimmt das Standbild des Feeds', async () => {
    const s = setup();
    const covers: boolean[] = [];
    void s.deck.ensure();
    await flush(s);
    const a = s.mk({ active: true });
    (s.deck as unknown as { binder: Binder }).binder.cover = (_el, on) => covers.push(on);
    a.p.loadVideoById({ videoId: 'aaa' });
    s.real().emit(1);
    a.info.showable = false;
    s.real().emit(2);
    expect(covers).toEqual([]);
  });
});

describe('Prüferauflagen Runde 84', () => {
  it('A2: der Schlüssel läuft über den Kanal-Namensraum (Release: core.yt)', () => {
    expect(YT_KEY).toBe('core.yt');
  });
  it('A3: zwei Fehlversuche der API legen genau einen Container an', async () => {
    const s = setup();
    let n = 0;
    const view = s.view;
    const deck = new DeckController({
      loadApi: () => { n += 1; return n <= 2 ? Promise.reject(new Error('x')) : Promise.resolve(NS); },
      view: { create: () => { view.creates += 1; return {}; }, setBox: () => {}, setVisible: () => {}, frame: () => () => {} },
      now: () => 0,
      gestureAge: () => 1e9,
      visible: () => true,
      setTimer: () => 0,
      clearTimer: () => {},
    });
    await deck.ensure();
    await deck.ensure();
    await deck.ensure();
    expect(n).toBe(3);
    expect(view.creates).toBe(1);
  });
  it('A4: Reiterwechsel vor "iframe ready": danach wird nichts geladen und nichts gespielt', async () => {
    const s = setup();
    const a = s.mk({ active: true });
    a.p.loadVideoById({ videoId: 'aaa' });
    expect(s.lines).toContain('ytd: wait for iframe aaa');
    a.p.destroy();
    await flush(s);
    expect(created.length).toBe(1);
    expect(s.real().cmds.some((c) => c.startsWith('load') || c === 'play')).toBe(false);
    expect(s.deck.owner).toBeNull();
  });
  it('A4: ist der Stellvertreter beim Ablauf nicht mehr aktiv, startet er nicht', async () => {
    const s = setup();
    const a = s.mk({ active: true });
    a.p.loadVideoById({ videoId: 'aaa' });
    a.info.active = false;
    await flush(s);
    expect(s.real().cmds.some((c) => c.startsWith('load'))).toBe(false);
  });
  it('A4/H7: bleibt der Start gültig, steht die Wartezeit im Protokoll', async () => {
    const s = setup();
    const a = s.mk({ active: true });
    a.p.loadVideoById({ videoId: 'aaa' });
    await flush(s);
    expect(s.lines.some((l) => /^ytd: iframe wait aaa \d+$/.test(l))).toBe(true);
    expect(s.real().cmds).toContain('load aaa');
  });
  it('A6: stummes Autoplay gibt das Deck nicht frei, Wiedergabe mit Ton schon', async () => {
    const s = setup();
    void s.deck.ensure();
    await flush(s);
    const a = s.mk({ active: true });
    a.p.mute();
    a.p.loadVideoById({ videoId: 'aaa' });
    s.real().emit(1);
    expect(s.deck.unlocked).toBe(false);
    const b = s.mk({ active: true });
    b.p.unMute();
    b.p.loadVideoById({ videoId: 'bbb' });
    s.real().emit(1);
    expect(s.deck.unlocked).toBe(true);
  });
  it('A5: der Radius der Videofläche kommt mit dem Rechteck zur Fläche des Decks', async () => {
    const s = setup();
    void s.deck.ensure();
    await flush(s);
    const a = s.mk({ active: true, rect: { x: 0, y: 10, w: 300, h: 170, radius: 12 } });
    a.p.loadVideoById({ videoId: 'aaa' });
    s.real().emit(1);
    expect(s.view.boxes[s.view.boxes.length - 1].radius).toBe(12);
  });
  it('H7: Rückkehr in den Reiter nach einem HLS-Moment meldet tab back beim nächsten YouTube-Start', async () => {
    const s = setup();
    void s.deck.ensure();
    await flush(s);
    s.deck.leave();
    s.deck.bind({ isActive: (el) => !!s.slots.get(el)?.active, rank: () => 0, rect: () => ({ x: 0, y: 0, w: 1, h: 1 }), showable: () => true, via: () => 'tab' });
    const b = s.mk({ active: true });
    b.p.loadVideoById({ videoId: 'bbb' });
    expect(s.lines.some((l) => /^ytd: tab back bbb unlocked=0$/.test(l))).toBe(true);
  });
  it('H7: yt after hls, eine Zeile je Ergebnis', () => {
    const s = setup();
    s.deck.noteYtAfterHls('y1', true);
    s.deck.noteYtAfterHls('y1', true);
    s.deck.noteYtAfterHls('y2', false);
    expect(s.lines).toEqual(['ytd: yt after hls y1 ok', 'ytd: yt after hls y2 needs tap']);
  });
});
