// Runde 81: Video-Reiter nach einem Wisch (iOS). Ein Wisch ist keine aktivierende Geste: der aktuelle Moment wartet mit der Tippfläche auf den ersten Tipp,
// es gibt keinen Startversuch, den iOS ablehnen müsste, keinen stummen Start als Ausweg und keine Uhr, die den Moment überspringt.
// Belegt mit einer Nachbildung, die play() mit NotAllowedError ablehnt, solange keine aktivierende Geste gemeldet wurde (Chromium tut das nicht, WebKit und iPhone nicht geprüft).
// MomentFeed selbst läuft hier nicht (kein DOM): die Verdrahtung ist über die Quelle geprüft, das Verhalten im Browser prüft tests/e2e/phoneview.mjs (Runde 81).
import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPlayer, registerHls } from '../src/video/ytApi';
import { switchCall, SWITCH_MS } from '../src/moments/neighborGate';
import { activate, ctxLine, markEntry, needsTap, noteGesture, resetVideoActivationForTest, SWIPE_GUARD_MS } from '../src/moments/videoActivation';

const feed = readFileSync(new URL('../src/moments/MomentFeed.tsx', import.meta.url), 'utf8');

class FakeMedia {
  tagName = 'VIDEO';
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  attrs = new Map<string, string>();
  ls: { type: string; f: () => void; once: boolean }[] = [];
  readyState = 0;
  networkState = 0;
  paused = true;
  ended = false;
  currentTime = 0;
  duration = 600;
  muted = true;
  defaultMuted = true;
  playsInline = false;
  preload = '';
  preservesPitch = true;
  crossOrigin: string | null = null;
  defaultPlaybackRate = 1;
  playbackRate = 1;
  error = null;
  textTracks = { length: 0, addEventListener() {} };
  buffered = { length: 0, end: () => 0 };
  playCalls = 0;
  private pending: { rej: (e: unknown) => void } | null = null;
  get src() {
    return this.attrs.get('src') ?? '';
  }
  set src(v: string) {
    this.attrs.set('src', v);
  }
  getAttribute(n: string) {
    return this.attrs.get(n) ?? null;
  }
  setAttribute(n: string, v: string) {
    this.attrs.set(n, v);
  }
  removeAttribute(n: string) {
    this.attrs.delete(n);
  }
  addEventListener(type: string, f: () => void, o?: { once?: boolean }) {
    this.ls.push({ type, f, once: !!o?.once });
  }
  removeEventListener(type: string, f: () => void) {
    this.ls = this.ls.filter((l) => !(l.type === type && l.f === f));
  }
  emit(type: string) {
    for (const l of [...this.ls]) {
      if (l.type !== type) continue;
      if (l.once) this.ls = this.ls.filter((x) => x !== l);
      l.f();
    }
  }
  /** iOS: ohne aktivierende Geste lehnt play() mit Ton ab */
  activated = false;
  play() {
    if (!this.activated && !this.muted) {
      this.playCalls++;
      return Promise.reject(Object.assign(new Error("play() needs a user gesture"), { name: "NotAllowedError" }));
    }
    this.playCalls++;
    this.paused = false;
    return new Promise<void>((_res, rej) => {
      this.pending = { rej };
    });
  }
  /** Wie ein Browser: ein ausstehendes play() lehnt mit AbortError ab, wenn pause() oder load() dazwischenkommt */
  private abort() {
    const p = this.pending;
    this.pending = null;
    p?.rej(Object.assign(new Error('The play() request was interrupted'), { name: 'AbortError' }));
  }
  pause() {
    if (!this.paused) {
      this.paused = true;
      this.abort();
    }
  }
  load() {
    this.abort();
    this.paused = true;
    this.readyState = 0;
  }
  /** iOS verwirft ein play() vor den Metadaten still: das Element steht wieder, das Versprechen bleibt offen */
  silentDrop() {
    this.paused = true;
  }
  /** Das play() scheitert von außen (Browser bricht ab) */
  browserAbort() {
    this.paused = true;
    this.abort();
  }
  remove() {}
}

const made: FakeMedia[] = [];
const host = { style: {} as Record<string, string>, kids: [] as FakeMedia[], appendChild(e: FakeMedia) { this.kids.push(e); }, querySelector: () => null };

class StubYT {
  constructor(_el: unknown, o: { events?: { onReady?: () => void } }) {
    setTimeout(() => o.events?.onReady?.(), 0);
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
  getPlayerState() { return -1; }
  setPlaybackRate() {}
  destroy() {}
}
const YT = { Player: StubYT, PlayerState: { ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 } } as never;

const g = globalThis as unknown as Record<string, unknown>;
const saved: Record<string, unknown> = {};
beforeAll(() => {
  for (const k of ['window', 'document', 'location']) saved[k] = g[k];
});
beforeEach(() => {
  vi.useFakeTimers();
  made.length = 0;
  host.kids = [];
  g.window = globalThis;
  g.location = { origin: 'http://app.test' };
  g.document = {
    visibilityState: 'visible',
    createElement: () => {
      const e = new FakeMedia();
      made.push(e);
      return e;
    },
  };
  registerHls([{ videoId: 'vid-h1', hls: 'https://stream.test/h1.m3u8', form: 'video' }]);
});
afterEach(() => {
  vi.useRealTimers();
  for (const k of ['window', 'document', 'location']) g[k] = saved[k];
});

const flush = async () => {
  await vi.advanceTimersByTimeAsync(0);
};

const mk = (diag: string[], extra: { onNoActivation?: () => boolean } = {}) => createPlayer(YT, { parentElement: host } as never, 'vid-h1', { onDiag: (l) => diag.push(l), ...extra });
const srcEl = () => made.find((m) => m.getAttribute('src'))!;

describe('Runde 81: Wisch in den Video-Reiter (kalte Sitzung)', () => {
  beforeEach(() => resetVideoActivationForTest());

  it('(a) iOS, Wisch mit Touch: der Moment wartet auf den Tipp, das Loslassen des Wischs aktiviert nicht, auch nach 10 s nicht', () => {
    markEntry('video', 'swipe', { ios: true, now: 1000 });
    expect(needsTap()).toBe(true);
    expect(noteGesture('pointerup', 1010)).toBe(false);
    expect(noteGesture('touchend', 1020)).toBe(false);
    expect(needsTap()).toBe(true);
    // falsche Uhr: zehn Sekunden später ohne neue Geste hat sich nichts geändert
    expect(needsTap()).toBe(true);
  });

  it('(a) kein Startversuch: der Moment wird nur gecued (play() wird nicht aufgerufen), der Zustand ist "wartet"', async () => {
    const diag: string[] = [];
    const p = mk(diag);
    markEntry('video', 'swipe', { ios: true, now: 1000 });
    // Verhalten von assign bei needsTap(): cue statt load
    p.mute();
    p.unMute();
    p.cueVideoById({ videoId: 'vid-h1', startSeconds: 10 });
    await flush();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(made.every((m) => m.playCalls === 0)).toBe(true);
    expect(diag.some((l) => /refused|play#/.test(l))).toBe(false);
    expect(needsTap()).toBe(true);
  });

  it('(a) auch nach 10 s kein Wechsel: der Wechsel "ohne erstes Bild" ersetzt nur einen Moment, den der Nutzer nicht schon durch die Tippfläche gewählt hat', () => {
    // Die Uhr "kein erstes Bild" läuft in der Hänge-Überwachung nicht, solange tapRef den Moment hält (Quelle, siehe unten). Zusätzlich: wäre sie gelaufen, hätte switchCall nach SWITCH_MS gewechselt.
    expect(switchCall({ waitedMs: SWITCH_MS + 7000, playedBefore: false, userPaused: false, ready1: true, ready2: false })).toEqual({ call: 'go', offset: 1 });
    expect(feed).toMatch(/tapRef\.current === sl\.mid\) \{\n\s+waitSince\.current = 0;/);
  });

  it('Wisch mit der Maus, Tipp und Taste auf den Reiter sind Aktivierungen: Start wie bisher', () => {
    markEntry('video', 'swipe', { ios: true, mouse: true, now: 1 });
    expect(needsTap()).toBe(false);
    markEntry('video', 'tap', { ios: true, now: 2 });
    expect(needsTap()).toBe(false);
    markEntry('video', 'key', { ios: true, now: 3 });
    expect(needsTap()).toBe(false);
  });

  it('nicht auf iOS und nicht in andere Reiter: keine Änderung', () => {
    markEntry('video', 'swipe', { ios: false, now: 1 });
    expect(needsTap()).toBe(false);
    markEntry('audio', 'swipe', { ios: true, now: 2 });
    expect(needsTap()).toBe(false);
    markEntry('text', 'swipe', { ios: true, now: 3 });
    expect(needsTap()).toBe(false);
  });

  it('(b) ein pointerup nach einem neuen pointerdown zählt als Geste, beendet das Warten aber nicht (es kann das Loslassen eines senkrechten Wischs sein): das Warten endet erst mit dem Start im Tipp', () => {
    markEntry('video', 'swipe', { ios: true, now: 1000 });
    expect(noteGesture('pointerdown', 1500)).toBe(false);
    expect(noteGesture('pointerup', 1560)).toBe(true);
    expect(needsTap()).toBe(true);
    // senkrechter Wisch zum nächsten Moment: auch der wartet auf den Tipp
    expect(noteGesture('pointerdown', 3000)).toBe(false);
    expect(noteGesture('pointerup', 3300)).toBe(true);
    expect(noteGesture('click', 3310)).toBe(true);
    expect(needsTap()).toBe(true);
    activate(4000);
    expect(needsTap()).toBe(false);
  });

  it('der Schutz endet auch nach SWIPE_GUARD_MS, und keydown aktiviert sofort', () => {
    markEntry('video', 'swipe', { ios: true, now: 1000 });
    expect(noteGesture('click', 1000 + SWIPE_GUARD_MS + 1)).toBe(true);
    expect(needsTap()).toBe(true);
    markEntry('video', 'swipe', { ios: true, now: 5000 });
    expect(noteGesture('keydown', 5100)).toBe(true);
    expect(needsTap()).toBe(false);
  });

  it('(b) startFromTap meldet die Aktivierung (activate)', () => {
    markEntry('video', 'swipe', { ios: true, now: 1000 });
    activate(1200);
    expect(needsTap()).toBe(false);
  });

  it('Diagnosezeile "video: start ctx" nach dem Muster von Runde 76', () => {
    markEntry('video', 'swipe', { ios: true, now: 1000 });
    expect(ctxLine({ gestSeen: true, soundOff: false, now: 1050 })).toBe('video: start ctx via=swipe gestSeen=1 soundOff=0 unlocked=0 lastGesture=swipe actAge=n/a');
    resetVideoActivationForTest();
    markEntry('video', 'tap', { ios: true, now: 1000 });
    expect(ctxLine({ gestSeen: true, soundOff: false, now: 1050 })).toBe('video: start ctx via=tap gestSeen=1 soundOff=0 unlocked=1 lastGesture=click actAge=50');
    expect(ctxLine({ gestSeen: false, soundOff: true, now: 9000 })).toMatch(/^video: start ctx via=auto gestSeen=0 soundOff=1 unlocked=1 /);
  });
});

describe('Runde 81: Start mit Ton wird abgelehnt (NotAllowedError), Nachbildung von iOS', () => {
  it('(c) aktiver Moment: kein stummer Start, Tippfläche (Rückmeldung an den Feed), der nächste Tipp startet mit Ton', async () => {
    const diag: string[] = [];
    let taps = 0;
    const p = mk(diag, { onNoActivation: () => { taps++; return true; } });
    p.cueVideoById({ videoId: 'vid-h1', startSeconds: 10 });
    p.unMute();
    p.playVideo();
    await flush();
    await vi.advanceTimersByTimeAsync(2000);
    const v = srcEl();
    expect(taps).toBe(1);
    expect(v.playCalls).toBe(1);
    expect(v.muted).toBe(false);
    expect(diag.some((l) => /muted-retry/.test(l))).toBe(false);
    expect(p.sound?.()?.muted).toBe(false);
    // nächster Tipp: Aktivierung da, Start mit Ton
    v.activated = true;
    p.playVideo();
    await flush();
    expect(v.playCalls).toBe(2);
    expect(v.muted).toBe(false);
    expect(v.paused).toBe(false);
    expect(diag.filter((l) => /play#\d+ refused/.test(l)).length).toBe(1);
  });

  it('(f) ohne Übernahme durch den Feed (Nachbar, Ton aus, verdeckt) bleibt der stumme Zweitversuch wie bisher', async () => {
    const diag: string[] = [];
    const p = mk(diag, { onNoActivation: () => false });
    p.cueVideoById({ videoId: 'vid-h1', startSeconds: 10 });
    p.unMute();
    p.playVideo();
    await flush();
    const v = srcEl();
    expect(diag.some((l) => /muted-retry/.test(l))).toBe(true);
    expect(v.muted).toBe(true);
    expect(v.playCalls).toBe(2);
    // ohne Rückruf ebenso (Spieler ohne Feed)
    const d2: string[] = [];
    const p2 = mk(d2);
    p2.cueVideoById({ videoId: 'vid-h1', startSeconds: 10 });
    p2.unMute();
    p2.playVideo();
    await flush();
    expect(d2.some((l) => /muted-retry/.test(l))).toBe(true);
  });

  it('(f) Vorladen der Nachbarn bleibt stumm erlaubt: ein stummes Element startet ohne Aktivierung und ohne Rückruf', async () => {
    const diag: string[] = [];
    let taps = 0;
    const p = mk(diag, { onNoActivation: () => { taps++; return true; } });
    p.mute();
    p.cueVideoById({ videoId: 'vid-h1', startSeconds: 10 });
    p.playVideo();
    await flush();
    expect(taps).toBe(0);
    expect(srcEl().playCalls).toBe(1);
    expect(diag.some((l) => /refused/.test(l))).toBe(false);
  });
});

describe('Runde 81: Verdrahtung im Feed (Quelle)', () => {
  it('(d) der Reiterwechsel meldet Herkunft und Zeiger an videoActivation, vor dem Audio-Unlock', () => {
    expect(feed).toMatch(/markEntry\(f, via, \{ mouse, ios: IOS \}\);\n\s+if \(f === 'audio'\) audioDeck\.unlock/);
  });
  it('jede Geste des Dokuments geht an noteVideoGesture, bevor sie sonst etwas auslöst', () => {
    expect(feed).toMatch(/gestureRef\.current = \(g\) => \{\n.*\n\s+noteVideoGesture\(g\.type\);/);
  });
  it('assign: der aktuelle Moment wird bei Warten nur gecued, zeigt sofort die Tippfläche und schreibt "waiting for tap"', () => {
    expect(feed).toContain('const hold = play && holdForTap(j);');
    expect(feed).toContain('if (hold) slot.player.cueVideoById(arg);');
    expect(feed).toContain('`video: waiting for tap ${m.id} (no activation)`');
    expect(feed).toMatch(/waitTapMid\.current = m\.id;\n\s+showTapMoment\(m\.id,/);
  });
  it('(e) startFromTap schreibt "video: start after tap", meldet die Aktivierung und lässt die Weiterschaltung wie bisher laufen (watchStart, tappedMid)', () => {
    expect(feed).toContain('`video: start after tap ${sl.mid}`');
    expect(feed).toContain('activateVideo();');
    expect(feed).toMatch(/if \(!au\) tappedMid\.current = sl\.mid;/);
    expect(feed).toMatch(/if \(!au\) watchStart\(sl\);/);
  });
  it('ein Wisch zum nächsten Moment startet in der Wartezeit nichts (playInGesture), der Nutzer-Wisch wertet sich wie bisher', () => {
    expect(feed).toContain("if (form === 'video' && videoNeedsTap()) return;");
  });
  it('die Hänge-Überwachung ignoriert einen Moment mit Tippfläche (keine Uhr, kein Wechsel, kein skip)', () => {
    expect(feed).toMatch(/tapRef\.current === sl\.mid\) \{\n\s+waitSince\.current = 0;\n\s+setLoading\(false\);/);
  });
  it('ein abgelehnter Start mit Ton im aktiven Moment geht über onNoActivation, nur sichtbar, nur Ton an, nur der aktuelle Slot', () => {
    expect(feed).toMatch(/onNoActivation: \(\) => \{[\s\S]*?slot\.index !== idxRef\.current[\s\S]*?!soundOn\.current[\s\S]*?isBackground\(document\.visibilityState\)\) return false;/);
  });
  it('Diagnosezeile beim Reiterwechsel in Video', () => {
    expect(feed).toContain("if (form === 'video') diag.current.push(videoCtxLine({ gestSeen: gestureSeen(), soundOff: !soundOn.current }));");
  });
});
