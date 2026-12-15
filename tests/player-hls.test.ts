// Issue 59, 56, 54: Player-Slot mit eigenem Stream (createPlayer) gegen einen Nachbau von document und <video>.
// Der Nachbau verhält sich wie ein Browser, wo es zählt: pause() und load() lehnen ein ausstehendes play() mit AbortError ab,
// src ist nur mit gesetztem Attribut eine Quelle, Ereignisse kommen nur durch emit.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPlayer, deckGesture, deckPrime, audioDeck, registerHls, resetStartGate, setDeckForm } from '../src/video/ytApi';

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
  play() {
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
  resetStartGate();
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

const mk = (diag: string[]) => createPlayer(YT, { parentElement: host } as never, 'vid-h1', { onDiag: (l) => diag.push(l) });
const flush = async () => {
  await vi.advanceTimersByTimeAsync(0);
};

describe('Slot ohne Quelle spielt nicht (Issue 59, Ziel 5)', () => {
  it('playVideo auf einem noch nicht zugewiesenen Slot ruft play() nicht auf und schreibt keine Zeile', () => {
    const diag: string[] = [];
    const p = mk(diag);
    p.playVideo();
    expect(made.every((m) => m.playCalls === 0)).toBe(true);
    expect(diag.filter((l) => /play#/.test(l))).toEqual([]);
  });
});

describe('Slot hat zu jeder Zeit höchstens ein Element mit Quelle (Issue 59, Ziel 1)', () => {
  it('Cue, Spiel, Cue eines zweiten Moments: nur ein Element mit Quelle je Slot', () => {
    registerHls([{ videoId: 'vid-h2', hls: 'https://stream.test/h2.m3u8', form: 'video' }]);
    const p = mk([]);
    p.cueVideoById({ videoId: 'vid-h1', startSeconds: 10 });
    expect(made.filter((m) => m.getAttribute('src')).length).toBe(1);
    p.loadVideoById({ videoId: 'vid-h2', startSeconds: 5 });
    expect(made.filter((m) => m.getAttribute('src')).length).toBe(1);
    p.destroy();
    expect(made.filter((m) => m.getAttribute('src')).length).toBe(0);
  });
});

describe('AbortError danach kein Bild (Issue 59, Ziel 3)', () => {
  it('Cue, dann Wisch (playVideo), Browser bricht das play() ab: genau ein Wiederholungsstart, in der Diag mit Ursache', async () => {
    const diag: string[] = [];
    const p = mk(diag);
    p.cueVideoById({ videoId: 'vid-h1', startSeconds: 10 });
    const v = made.find((m) => m.getAttribute('src'))!;
    p.playVideo();
    expect(v.playCalls).toBe(1);
    v.browserAbort();
    await flush();
    await vi.advanceTimersByTimeAsync(300);
    expect(v.playCalls).toBe(2);
    expect(diag.some((l) => /aborted by .*retry once/.test(l))).toBe(true);
    // ein zweiter Abbruch bleibt ohne weiteren Versuch
    v.browserAbort();
    await flush();
    await vi.advanceTimersByTimeAsync(600);
    expect(v.playCalls).toBe(2);
  });
  it('eigenes pauseVideo während des ausstehenden play(): kein Wiederholungsstart', async () => {
    const diag: string[] = [];
    const p = mk(diag);
    p.cueVideoById({ videoId: 'vid-h1', startSeconds: 10 });
    const v = made.find((m) => m.getAttribute('src'))!;
    p.playVideo();
    p.pauseVideo();
    await flush();
    await vi.advanceTimersByTimeAsync(600);
    expect(v.playCalls).toBe(1);
    expect(diag.some((l) => /aborted by pauseVideo$/.test(l))).toBe(true);
  });
  it('ein Cue, dem der Wisch danach playVideo gab: ein still verworfenes play() wird bei canplay wiederholt (vorher stand der Slot ohne Bild)', async () => {
    const p = mk([]);
    p.cueVideoById({ videoId: 'vid-h1', startSeconds: 10 });
    const v = made.find((m) => m.getAttribute('src'))!;
    p.playVideo();
    expect(v.playCalls).toBe(1);
    v.silentDrop();
    await vi.advanceTimersByTimeAsync(2000);
    v.readyState = 3;
    v.emit('canplay');
    expect(v.playCalls).toBe(2);
  });
  it('ein Cue ohne playVideo startet bei canplay nicht', async () => {
    const p = mk([]);
    p.cueVideoById({ videoId: 'vid-h1', startSeconds: 10 });
    const v = made.find((m) => m.getAttribute('src'))!;
    v.readyState = 3;
    v.emit('loadedmetadata');
    v.emit('canplay');
    expect(v.playCalls).toBe(0);
  });
});

describe('Audio-Deck nur im Audio-Reiter freischalten (Issue 59, Ziel 1)', () => {
  it('Video-Reiter und Text-Reiter: die Geste ruft unlock und prime nicht', () => {
    const unlock = vi.spyOn(audioDeck, 'unlock').mockImplementation(() => {});
    const prime = vi.spyOn(audioDeck, 'prime').mockImplementation(() => {});
    for (const f of ['video', 'text', null]) {
      setDeckForm(f);
      deckGesture();
      deckPrime();
    }
    expect(unlock).not.toHaveBeenCalled();
    expect(prime).not.toHaveBeenCalled();
    unlock.mockRestore();
    prime.mockRestore();
  });
  it('Audio-Reiter: die Geste ruft unlock', () => {
    const unlock = vi.spyOn(audioDeck, 'unlock').mockImplementation(() => {});
    setDeckForm('audio');
    deckGesture();
    expect(unlock).toHaveBeenCalledTimes(1);
    setDeckForm(null);
    unlock.mockRestore();
  });
});

describe('Runde 65: Freischalten je Element höchstens einmal', () => {
  it('die zweite Geste spielt kein Element noch einmal an (keine weitere Probe, kein Laden)', async () => {
    const p = mk([]);
    for (const m of made) m.play = function (this: FakeMedia) { this.playCalls++; this.paused = false; return Promise.resolve(); };
    const first = await p.unlockMedia!();
    expect(first && first.n).toBeGreaterThan(0);
    expect(first && first.ok).toBe(first && first.n);
    await vi.advanceTimersByTimeAsync(300);
    const plays = made.reduce((a, m) => a + m.playCalls, 0);
    const loads = made.map((m) => m.ls.length);
    expect(await p.unlockMedia!()).toBeNull();
    await vi.advanceTimersByTimeAsync(300);
    expect(made.reduce((a, m) => a + m.playCalls, 0)).toBe(plays);
    expect(made.map((m) => m.ls.length)).toEqual(loads);
  });
  it('Runde 73b: Fehlernamen außer NotAllowedError landen in errs, die Uhr als timer', async () => {
    const p = mk([]);
    const els = made.slice();
    els.forEach((m, i) => {
      m.play = function (this: FakeMedia) {
        this.playCalls++;
        if (i === 0) return Promise.reject(Object.assign(new Error('x'), { name: 'NotSupportedError' }));
        if (i === 1) return Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' }));
        return new Promise<void>(() => {});
      };
    });
    const pr = p.unlockMedia!()!;
    await vi.advanceTimersByTimeAsync(1100);
    const r = await pr;
    expect(r.rejected).toBe(1);
    expect(r.errs.NotSupportedError).toBe(1);
    expect(r.errs.NotAllowedError).toBeUndefined();
    expect(r.errs.timer ?? 0).toBe(r.timeout - 1);
  });
});

// Runde 87: Start-Gate vor dem ersten play() des aktiven Moments
describe('Runde 87: Start-Gate', () => {
  const buf = (v: FakeMedia, end: number) => {
    (v as unknown as { buffered: unknown }).buffered = { length: end > 0 ? 1 : 0, start: () => 0, end: () => end };
  };
  const active = (p: ReturnType<typeof mk>, id = 'vid-h1') => {
    p.loadVideoById({ videoId: id, startSeconds: 10 });
    return made.find((m) => m.getAttribute('src') === `https://stream.test/${id.replace('vid-', '')}.m3u8`)!;
  };

  it('Puffer unter 2 s: play() kommt nicht bei loadedmetadata, erst nach 800 ms (Zeitablauf, Zeile why: timeout)', async () => {
    const diag: string[] = [];
    const p = mk(diag);
    const v = active(p);
    v.readyState = 2;
    buf(v, 11);
    v.emit('loadedmetadata');
    expect(v.playCalls).toBe(0);
    await vi.advanceTimersByTimeAsync(700);
    expect(v.playCalls).toBe(0);
    await vi.advanceTimersByTimeAsync(100);
    expect(v.playCalls).toBe(1);
    expect(diag.some((l) => /^hls gate open vid-h1 rs=2 ahead=1\.0s after 8\d\d ms \(why: timeout\)$/.test(l))).toBe(true);
  });

  it('ausreichender Puffer (rs 3, 2 s oder mehr an der Zielposition): play() sofort, why: ahead', () => {
    const diag: string[] = [];
    const p = mk(diag);
    const v = active(p);
    v.readyState = 3;
    buf(v, 13);
    v.emit('loadedmetadata');
    expect(v.playCalls).toBe(1);
    expect(diag.some((l) => /^hls gate open vid-h1 rs=3 ahead=3\.0s after 0 ms \(why: ahead\)$/.test(l))).toBe(true);
  });

  it('wachsender Puffer öffnet bei progress, nicht erst nach 800 ms', async () => {
    const p = mk([]);
    const v = active(p);
    v.readyState = 2;
    buf(v, 10.5);
    v.emit('loadedmetadata');
    await vi.advanceTimersByTimeAsync(300);
    expect(v.playCalls).toBe(0);
    v.readyState = 3;
    buf(v, 14);
    v.emit('progress');
    expect(v.playCalls).toBe(1);
  });

  it('Puffer reicht, aber rs unter 3: Gate wartet bis zur Frist', async () => {
    const p = mk([]);
    const v = active(p);
    v.readyState = 2;
    buf(v, 20);
    v.emit('loadedmetadata');
    expect(v.playCalls).toBe(0);
    await vi.advanceTimersByTimeAsync(800);
    expect(v.playCalls).toBe(1);
  });

  it('Element mit Ton, nie freigeschaltet: kein Gate (das Fenster der Geste bliebe sonst nicht offen), play() sofort', () => {
    const diag: string[] = [];
    const p = mk(diag);
    const v = active(p);
    v.muted = false;
    v.readyState = 2;
    buf(v, 10.2);
    v.emit('loadedmetadata');
    expect(v.playCalls).toBe(1);
    expect(diag.some((l) => /^hls gate skipped vid-h1 \(element not unlocked\)$/.test(l))).toBe(true);
  });

  it('Wiederholungsanstoß playVideo() während das Gate wartet umgeht es nicht', async () => {
    const p = mk([]);
    const v = active(p);
    v.readyState = 2;
    buf(v, 10.2);
    v.emit('loadedmetadata');
    p.playVideo();
    expect(v.playCalls).toBe(0);
    await vi.advanceTimersByTimeAsync(800);
    expect(v.playCalls).toBe(1);
  });

  it('Slotwechsel während das Gate wartet: kein play() für den alten Moment', async () => {
    registerHls([{ videoId: 'vid-h2', hls: 'https://stream.test/h2.m3u8', form: 'video' }]);
    const p = mk([]);
    const v1 = active(p);
    v1.readyState = 2;
    buf(v1, 10.2);
    v1.emit('loadedmetadata');
    p.cueVideoById({ videoId: 'vid-h2', startSeconds: 5 });
    await vi.advanceTimersByTimeAsync(2000);
    for (const m of made) expect(m.playCalls).toBe(0);
  });

  it('pauseVideo, Neuladen und destroy räumen das Gate ab', async () => {
    const p = mk([]);
    const v = active(p);
    v.readyState = 2;
    buf(v, 10.2);
    v.emit('loadedmetadata');
    p.pauseVideo();
    await vi.advanceTimersByTimeAsync(2000);
    expect(v.playCalls).toBe(0);
    const p2 = mk([]);
    const w = active(p2);
    w.readyState = 2;
    w.emit('loadedmetadata');
    p2.destroy();
    await vi.advanceTimersByTimeAsync(2000);
    expect(w.playCalls).toBe(0);
    // keine übrigen Listener auf progress, canplay, seeked
    expect(w.ls.filter((l) => ['progress', 'seeked'].includes(l.type) && l.f.name === 'check').length).toBe(0);
  });

  it('Pause während das Gate wartet: ein spätes canplay startet nichts, playVideo danach startet wieder', async () => {
    const p = mk([]);
    const v = active(p);
    v.readyState = 2;
    v.emit('loadedmetadata');
    p.pauseVideo();
    v.readyState = 4;
    buf(v, 30);
    v.emit('canplay');
    await vi.advanceTimersByTimeAsync(2000);
    expect(v.playCalls).toBe(0);
    p.playVideo();
    await vi.advanceTimersByTimeAsync(50);
    expect(v.playCalls).toBe(1);
  });

  it('spätes canplay des alten Ladens nach destroy oder Wechsel auf einen YouTube-Moment startet nichts', async () => {
    const p = mk([]);
    const v = active(p);
    v.readyState = 2;
    v.emit('loadedmetadata');
    p.destroy();
    v.readyState = 4;
    v.emit('canplay');
    await vi.advanceTimersByTimeAsync(2000);
    expect(v.playCalls).toBe(0);
    registerHls([{ videoId: 'vid-h3', hls: 'https://stream.test/h3.m3u8', form: 'video' }]);
    const p2 = mk([]);
    await vi.advanceTimersByTimeAsync(10); // IFrame meldet bereit, sonst wartet der YouTube-Moment (ytLater) und gibt das Element nicht frei
    p2.loadVideoById({ videoId: 'vid-h3', startSeconds: 0 });
    const w = made.find((m) => m.getAttribute('src') === 'https://stream.test/h3.m3u8')!;
    w.readyState = 2;
    w.emit('loadedmetadata');
    p2.loadVideoById({ videoId: 'dQw4w9WgXcQ', startSeconds: 0 });
    w.readyState = 4;
    w.emit('canplay');
    await vi.advanceTimersByTimeAsync(2000);
    expect(w.playCalls).toBe(0);
  });

  it('Runde 88: YouTube-Moment vor onReady des IFrames räumt den Stream ab, späte Ereignisse starten nichts, danach läuft das aufgeschobene route', async () => {
    const loadSpy = vi.spyOn((YT as unknown as { Player: { prototype: { loadVideoById: (a: unknown) => void } } }).Player.prototype, 'loadVideoById');
    const p = mk([]);
    const v = active(p);
    v.readyState = 2;
    v.emit('loadedmetadata'); // Gate wartet
    // IFrame ist noch nicht bereit (kein Timer gelaufen), der Nutzer wechselt auf einen YouTube-Moment
    loadSpy.mockClear();
    p.loadVideoById({ videoId: 'dQw4w9WgXcQ', startSeconds: 0 });
    expect(v.getAttribute('src')).toBeNull();
    v.readyState = 4;
    buf(v, 30);
    v.emit('canplay');
    v.emit('progress');
    expect(v.playCalls).toBe(0);
    expect(v.paused).toBe(true);
    expect(loadSpy).not.toHaveBeenCalled(); // wartet auf onReady
    await vi.advanceTimersByTimeAsync(2000); // onReady kommt, aufgeschobenes route läuft
    expect(loadSpy).toHaveBeenCalledTimes(1);
    expect(v.playCalls).toBe(0);
    loadSpy.mockRestore();
  });

  it('Runde 88, Auflage des Prüfers: playVideo und pauseVideo vor onReady gehen nicht an den IFrame, der letzte Wunsch entscheidet über load oder cue', async () => {
    const proto = (YT as unknown as { Player: { prototype: Record<string, (a?: unknown) => void> } }).Player.prototype;
    const load = vi.spyOn(proto, 'loadVideoById');
    const cue = vi.spyOn(proto, 'cueVideoById');
    const play = vi.spyOn(proto, 'playVideo');
    const pause = vi.spyOn(proto, 'pauseVideo');
    // cue, dann Abspielwunsch: nach onReady wird geladen
    const p1 = mk([]);
    active(p1);
    for (const s of [load, cue, play, pause]) s.mockClear();
    p1.cueVideoById({ videoId: 'dQw4w9WgXcQ', startSeconds: 0 });
    p1.playVideo();
    expect(play).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2000);
    expect(load).toHaveBeenCalledTimes(1);
    expect(cue).not.toHaveBeenCalled();
    // load, dann Pause (Nutzer wischt weg): nach onReady wird nur gecuet
    const p2 = mk([]);
    active(p2);
    for (const s of [load, cue, play, pause]) s.mockClear();
    p2.loadVideoById({ videoId: 'dQw4w9WgXcQ', startSeconds: 0 });
    p2.pauseVideo();
    expect(pause).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2000);
    expect(cue).toHaveBeenCalledTimes(1);
    expect(load).not.toHaveBeenCalled();
    for (const s of [load, cue, play, pause]) s.mockRestore();
  });

  it('Runde 88, Auflage des Prüfers: YouTube-Moment, dann wieder Stream, dann onReady: der Stream bleibt, das alte YouTube-Laden verfällt', async () => {
    const proto = (YT as unknown as { Player: { prototype: Record<string, (a?: unknown) => void> } }).Player.prototype;
    const load = vi.spyOn(proto, 'loadVideoById');
    const cue = vi.spyOn(proto, 'cueVideoById');
    const p = mk([]);
    active(p);
    load.mockClear();
    cue.mockClear();
    p.loadVideoById({ videoId: 'dQw4w9WgXcQ', startSeconds: 0 });
    p.loadVideoById({ videoId: 'vid-h1', startSeconds: 10 });
    const v = made.find((m) => m.getAttribute('src'))!;
    await vi.advanceTimersByTimeAsync(2000);
    expect(load).not.toHaveBeenCalled();
    expect(cue).not.toHaveBeenCalled();
    expect(v.getAttribute('src')).not.toBeNull();
    load.mockRestore();
    cue.mockRestore();
  });

  it('Runde 88: kurz verborgen und vor dem Zeitablauf wieder sichtbar zählt nicht, der Listener wird entfernt', async () => {
    registerHls([{ videoId: 'vid-h2', hls: 'https://stream.test/h2.m3u8', form: 'video' }]);
    const ls = new Set<() => void>();
    const doc = g.document as { visibilityState: string; addEventListener?: (t: string, f: () => void) => void; removeEventListener?: (t: string, f: () => void) => void };
    doc.addEventListener = (t, f) => { if (t === 'visibilitychange') ls.add(f); };
    doc.removeEventListener = (t, f) => { if (t === 'visibilitychange') ls.delete(f); };
    const diag: string[] = [];
    const p = mk(diag);
    for (const id of ['vid-h1', 'vid-h2']) {
      const v = active(p, id);
      v.readyState = 2;
      buf(v, 10.2);
      v.emit('loadedmetadata');
      expect(ls.size).toBe(1);
      doc.visibilityState = 'hidden';
      for (const f of [...ls]) f();
      doc.visibilityState = 'visible';
      for (const f of [...ls]) f();
      await vi.advanceTimersByTimeAsync(800);
      expect(v.playCalls).toBe(1);
      expect(ls.size).toBe(0);
      v.playCalls = 0;
      p.pauseVideo();
      await flush();
      delete v.dataset.src;
      v.removeAttribute('src');
    }
    expect(diag.some((l) => /hls gate off/.test(l))).toBe(false);
  });

  it('Nachbar-Cue ruft nie play(), auch nicht nach Ablauf der Gate-Frist', async () => {
    const p = mk([]);
    p.cueVideoById({ videoId: 'vid-h1', startSeconds: 10 });
    const v = made.find((m) => m.getAttribute('src'))!;
    v.readyState = 3;
    buf(v, 30);
    v.emit('loadedmetadata');
    v.emit('canplay');
    await vi.advanceTimersByTimeAsync(2000);
    expect(v.playCalls).toBe(0);
  });

  it('zwei Zeitabläufe zweier verschiedener Momente in Folge schalten das Gate ab (einmalige Zeile), danach play() sofort wie vorher', async () => {
    registerHls([{ videoId: 'vid-h2', hls: 'https://stream.test/h2.m3u8', form: 'video' }]);
    const diag: string[] = [];
    const p = mk(diag);
    for (const id of ['vid-h1', 'vid-h2']) {
      const v = active(p, id);
      v.readyState = 2;
      buf(v, 10.2);
      v.emit('loadedmetadata');
      await vi.advanceTimersByTimeAsync(800);
      expect(v.playCalls).toBe(1);
      v.playCalls = 0;
      p.pauseVideo();
      await flush();
      delete v.dataset.src;
      v.removeAttribute('src');
    }
    expect(diag.filter((l) => l === 'hls gate off for this session (2 timeouts in a row)').length).toBe(1);
    const v = active(p);
    v.readyState = 2;
    buf(v, 10.2);
    v.emit('loadedmetadata');
    expect(v.playCalls).toBe(1);
    expect(diag.some((l) => /\(why: off\)$/.test(l))).toBe(true);
    expect(diag.filter((l) => /gate off for this session/.test(l)).length).toBe(1);
  });

  it('Runde 88: derselbe Moment läuft zweimal in den Zeitablauf, das Gate bleibt an', async () => {
    const diag: string[] = [];
    const p = mk(diag);
    for (let i = 0; i < 3; i++) {
      const v = active(p);
      v.readyState = 2;
      buf(v, 10.2);
      v.emit('loadedmetadata');
      await vi.advanceTimersByTimeAsync(800);
      expect(v.playCalls).toBe(1);
      v.playCalls = 0;
      p.pauseVideo();
      await flush();
      delete v.dataset.src;
      v.removeAttribute('src');
    }
    expect(diag.some((l) => /hls gate off/.test(l))).toBe(false);
    expect(diag.filter((l) => /\(why: timeout\)$/.test(l)).length).toBe(3);
  });

  it('Runde 88: Zeitablauf bei verborgenem Dokument zählt nicht', async () => {
    registerHls([{ videoId: 'vid-h2', hls: 'https://stream.test/h2.m3u8', form: 'video' }]);
    const diag: string[] = [];
    const p = mk(diag);
    const doc = g.document as { visibilityState: string };
    for (const id of ['vid-h1', 'vid-h2']) {
      const v = active(p, id);
      v.readyState = 2;
      buf(v, 10.2);
      v.emit('loadedmetadata');
      doc.visibilityState = 'hidden';
      await vi.advanceTimersByTimeAsync(800);
      doc.visibilityState = 'visible';
      expect(v.playCalls).toBe(1);
      v.playCalls = 0;
      p.pauseVideo();
      await flush();
      delete v.dataset.src;
      v.removeAttribute('src');
    }
    expect(diag.some((l) => /hls gate off/.test(l))).toBe(false);
  });

  it('Messzeile je Start, sobald playing kam, ohne URL', async () => {
    const diag: string[] = [];
    const p = mk(diag);
    const v = active(p);
    v.readyState = 1;
    await vi.advanceTimersByTimeAsync(120);
    v.emit('loadedmetadata');
    v.readyState = 3;
    buf(v, 14);
    v.emit('canplay');
    expect(v.playCalls).toBe(1);
    await vi.advanceTimersByTimeAsync(50);
    v.emit('playing');
    const l = diag.filter((x) => x.startsWith('hls start '));
    expect(l.length).toBe(1);
    expect(l[0]).toMatch(/^hls start vid-h1 meta 120 ms, seek yes, canplay 120 ms, playing 170 ms, ahead \d+\.\ds$/);
    expect(l[0]).not.toMatch(/https?:|stream\.test/);
    v.emit('playing');
    expect(diag.filter((x) => x.startsWith('hls start ')).length).toBe(1);
  });
});
