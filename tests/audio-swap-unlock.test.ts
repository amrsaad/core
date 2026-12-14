// Runde 82: Der Ton läuft nach dem ersten Tipp über beliebig viele Momentwechsel weiter, ohne weiteren Tipp.
// Nachbau von iOS: play() wird mit NotAllowedError abgelehnt, ausser (a) der Aufruf liegt in einer aktivierenden Geste (pointerup, touchend, click, keydown)
// oder (b) dieses Element hat zuvor in einer aktivierenden Geste ein NICHT stummes play() angenommen. Ein stummes play(), ein Wisch und pointerdown schalten nichts frei.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioDeck, type DeckClip, type DeckEl, type DeckSink } from '../src/video/audioDeck';

const ACTIVATING = new Set(['pointerup', 'touchend', 'click', 'keydown']);
/** Das Ereignis, das der Test gerade zustellt ('none': Zeitgeber oder Promise, keine Geste) */
let ev = 'none';
/** Ablehnungen durch den iOS-Nachbau (jedes play() auf einem gesperrten Element ausserhalb einer Geste) */
let iosRefusals = 0;

class El implements DeckEl {
  src = '';
  private t = 0;
  get currentTime() {
    return this.t;
  }
  set currentTime(v: number) {
    this.t = v;
    this.seeking = true;
    this.emit('seeking');
  }
  seeking = false;
  paused = true;
  ended = false;
  readyState = 0;
  duration = Number.NaN;
  muted = false;
  playbackRate = 1;
  defaultPlaybackRate = 1;
  error: { code: number } | null = null;
  buffered = { length: 0, start: () => 0, end: () => 0 };
  /** iOS-Zustand: dieses Element hat in einer aktivierenden Geste ein nicht stummes play() angenommen */
  allowed = false;
  private on = new Map<string, (() => void)[]>();
  addEventListener(type: string, fn: () => void) {
    this.on.set(type, [...(this.on.get(type) ?? []), fn]);
  }
  emit(type: string) {
    for (const f of this.on.get(type) ?? []) f();
  }
  play() {
    const act = ACTIVATING.has(ev);
    if (!act && !this.allowed) {
      iosRefusals++;
      const e = new Error('not allowed');
      e.name = 'NotAllowedError';
      return Promise.reject(e);
    }
    const real = act && !this.muted;
    this.paused = false;
    this.emit('play');
    if (!this.src.startsWith('data:')) this.emit('playing');
    return Promise.resolve().then(() => {
      if (real) this.allowed = true;
    });
  }
  pause() {
    if (this.paused) return;
    this.paused = true;
    this.emit('pause');
  }
  load() {
    this.t = 0;
    this.readyState = 0;
    this.seeking = false;
    this.duration = Number.NaN;
  }
  removeAttribute(n: string) {
    if (n === 'src') this.src = '';
  }
  meta(target: number) {
    this.duration = 600;
    this.buffered = { length: 1, start: () => target - 1, end: () => target + 4 };
    this.readyState = 4;
    this.emit('loadedmetadata');
  }
  seeked() {
    this.seeking = false;
    this.emit('seeked');
    this.emit('canplay');
    this.emit('canplaythrough');
  }
  ready(target: number) {
    this.meta(target);
    if (this.seeking) this.seeked();
    else this.emit('canplaythrough');
  }
}

const clip = (id: string): DeckClip => ({ key: `${id}|10|14`, id, url: `https://pod.test/${id}.mp3`, start: 10, end: 14 });
const ALL = 'abcdefghijklmnopqrstuvwxyz'.split('').map(clip);

function setup() {
  const els: El[] = [];
  const hid = { v: false };
  const net = { weak: false };
  const deck = new AudioDeck({
    standby: true,
    local: () => undefined,
    dropLocal: () => {},
    make: () => {
      const e = new El();
      els.push(e);
      return e;
    },
    hidden: () => hid.v,
  });
  const lines: string[] = [];
  deck.diag = (l) => lines.push(l);
  const refused: string[] = [];
  deck.onRefused = (id, why) => refused.push(`${id}:${why}`);
  const sink: DeckSink = { state: () => {}, error: () => {} };
  return { deck, els, lines, refused, sink, hid, net };
}
type T = ReturnType<typeof setup>;

const flush = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
const priv = (t: T) => t.deck as unknown as { unlockedEls: WeakSet<object> };
const real = (t: T, e: El) => priv(t).unlockedEls.has(e);
const active = (t: T) => t.deck.element as El;
const count = (t: T, re: RegExp) => t.lines.filter((l) => re.test(l)).length;

async function fire(t: T, type: string) {
  ev = type;
  t.deck.unlock(type);
  ev = 'none';
  await flush();
}
/** Ein Tipp: pointerdown, dann pointerup, touchend, click kurz nacheinander */
async function tap(t: T) {
  await fire(t, 'pointerdown');
  await fire(t, 'pointerup');
  await fire(t, 'touchend');
  await fire(t, 'click');
}
/** Netz antwortet: alle ladenden Elemente mit Netzquelle werden bereit (schwaches Netz: nicht) */
async function net(t: T) {
  if (t.net.weak) return;
  for (const e of t.els) if (e.src.startsWith('https://') && e.readyState === 0) e.ready(10);
  await flush();
}
async function settle(t: T) {
  for (let i = 0; i < 3; i++) {
    await vi.advanceTimersByTimeAsync(100);
    await net(t);
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-13T12:00:00Z'));
  ev = 'none';
  iosRefusals = 0;
});
afterEach(() => {
  vi.useRealTimers();
});

/** Wie MomentFeed: Moment i wird geladen, der Vorrat zeigt auf die nächsten fünf */
async function show(t: T, i: number, how: 'swipe' | 'auto') {
  if (how === 'swipe') {
    ev = 'swipe';
    t.deck.unlock('swipe');
    ev = 'none';
  } else await vi.advanceTimersByTimeAsync(400);
  t.deck.load(ALL[i], t.sink, { play: true, muted: false });
  t.deck.fill(ALL.slice(i + 1, i + 6));
  await flush();
  await settle(t);
}
const plays = (t: T, i: number) => {
  const a = active(t);
  return a.src.endsWith(`/${ALL[i].id}.mp3`) && !a.paused;
};
const noTapWanted = (t: T) => {
  expect(count(t, /^deck play refused/)).toBe(0);
  expect(count(t, /^deck: waiting for tap/)).toBe(0);
  expect(count(t, /^audio: needs tap/)).toBe(0);
  expect(t.refused).toEqual([]);
  expect(iosRefusals).toBe(0);
};

describe('Runde 82: ein Tipp, dann läuft der Ton über beliebig viele Wechsel', () => {
  it('Ablauf aus dem Geräteprotokoll: Wisch-Eintritt, ein Tipp, 12 Wechsel aus Wisch und Clip-Ende, dazwischen neue Elemente und schwaches Netz', async () => {
    const t = setup();
    // Wisch-Eintritt in den Audio-Reiter: keine Aktivierung, nichts darf freigeschaltet gelten
    await show(t, 0, 'swipe');
    expect(t.els.every((e) => !real(t, e))).toBe(true);
    expect(count(t, /^deck: waiting for tap/)).toBe(1);
    expect(t.refused).toHaveLength(1);
    // ein Tipp
    await tap(t);
    await settle(t);
    expect(plays(t, 0)).toBe(true);
    t.refused.length = 0;
    t.lines.length = 0;
    iosRefusals = 0;
    const order: ('swipe' | 'auto')[] = ['swipe', 'swipe', 'auto', 'swipe', 'auto', 'auto', 'swipe', 'auto', 'swipe', 'swipe', 'auto', 'swipe'];
    for (let n = 1; n <= 12; n++) {
      if (n === 4) {
        // Vorrat erneuert ("pool dropped", neue Elemente): sie haben noch nie in einer Geste gespielt
        for (const e of t.els) if (e !== active(t) && !e.paused === false) {
          e.allowed = false;
          priv(t).unlockedEls.delete(e);
        }
      }
      t.net.weak = n === 7 || n === 8;
      await show(t, n, order[n - 1]);
      if (t.net.weak) {
        // das Netz antwortet spät: der Moment lädt, dann spielt er ohne Tipp
        await vi.advanceTimersByTimeAsync(1500);
        t.net.weak = false;
        await net(t);
        await settle(t);
      }
      expect(plays(t, n), `Moment ${n} (${order[n - 1]}) spielt`).toBe(true);
      noTapWanted(t);
    }
    expect(count(t, /^deck: swap target /)).toBeGreaterThanOrEqual(1);
  });

  it('Wisch-Elemente zählen nicht: ein Wisch schaltet nichts frei, ein stummes play() ebenso', async () => {
    const t = setup();
    await fire(t, 'swipe');
    await fire(t, 'pointerdown');
    t.deck.load(ALL[0], t.sink, { play: false, muted: false });
    await flush();
    await settle(t);
    expect(t.els.some((e) => real(t, e))).toBe(false);
    expect(count(t, /deck: all unlocked/)).toBe(0);
  });

  it('ein Tipp (auch auf eine Taste der Leiste) schaltet neue Elemente im selben Tick frei', async () => {
    const t = setup();
    await show(t, 0, 'swipe');
    await tap(t);
    await settle(t);
    // der Vorrat wird verworfen, zwei freie Elemente sind danach neu (noch nie in einer Geste gespielt)
    t.deck.fill([]);
    const fresh = t.els.filter((e) => e !== active(t) && e.src === '').slice(0, 2);
    expect(fresh).toHaveLength(2);
    for (const e of fresh) {
      e.allowed = false;
      priv(t).unlockedEls.delete(e);
    }
    expect(fresh.every((e) => !real(t, e))).toBe(true);
    // Tipp auf eine Taste: pointerup in der Leiste, kein Wechsel
    await fire(t, 'pointerup');
    expect(fresh.every((e) => real(t, e))).toBe(true);
    expect(fresh.every((e) => e.allowed)).toBe(true);
  });

  it('Ausweg: ist das Ziel nicht freigeschaltet und kein freigeschaltetes Element frei, trägt das spielende Element den neuen Moment, ohne Tipp', async () => {
    const t = setup();
    await show(t, 0, 'swipe');
    await tap(t);
    await settle(t);
    t.refused.length = 0;
    // der Vorrat hält Moment 1 auf einem Element, das iOS nicht kennt, und kein anderes Element ist frei und freigeschaltet
    const cur = active(t);
    for (const e of t.els) {
      if (e === cur) continue;
      e.allowed = false;
      priv(t).unlockedEls.delete(e);
    }
    t.lines.length = 0;
    iosRefusals = 0;
    await show(t, 1, 'auto');
    expect(plays(t, 1)).toBe(true);
    expect(active(t).allowed).toBe(true);
    // das Ziel wird erkannt, der Tausch findet nicht statt, das spielende Element trägt
    expect(count(t, /^deck: swap target \S+ real=0 via=\S+ carrier=pending$/)).toBe(1);
    expect(count(t, /^deck: swap b ready/)).toBe(0);
    expect(count(t, /^deck: carrier fallback b \(target not unlocked\)$/)).toBe(1);
    expect(count(t, /^deck: swap target \S+ real=1 via=gesture carrier=same$/)).toBe(1);
    noTapWanted(t);
  });

  it('echte Ablehnung (lange Pause im Hintergrund): die Tippfläche erscheint, ein Tipp heilt alle Elemente, danach laufen die Wechsel wieder ohne Tipp', async () => {
    const t = setup();
    await show(t, 0, 'swipe');
    await tap(t);
    await settle(t);
    expect(plays(t, 0)).toBe(true);
    // iOS hat alle Freigaben vergessen, das Deck weiss es noch nicht
    for (const e of t.els) e.allowed = false;
    await show(t, 1, 'auto');
    expect(count(t, /^deck play refused/)).toBeGreaterThanOrEqual(1);
    expect(t.refused.length).toBeGreaterThanOrEqual(1);
    expect(active(t).paused).toBe(true);
    // ein Tipp schaltet alles wieder frei
    await tap(t);
    await settle(t);
    expect(plays(t, 1)).toBe(true);
    expect(t.els.every((e) => real(t, e) === e.allowed)).toBe(true);
    t.refused.length = 0;
    t.lines.length = 0;
    iosRefusals = 0;
    await show(t, 2, 'auto');
    await show(t, 3, 'swipe');
    await show(t, 4, 'auto');
    expect(plays(t, 4)).toBe(true);
    noTapWanted(t);
  });

  it('die Buchführung: "unlockedAll" und die Diag-Zeilen nennen nur echte Freischaltungen', async () => {
    const t = setup();
    await show(t, 0, 'swipe');
    expect(count(t, /^deck: gesture swipe unlocked [1-9]/)).toBe(0);
    await tap(t);
    await settle(t);
    t.refused.length = 0;
    expect(t.els.every((e) => e === active(t) || real(t, e))).toBe(true);
    expect(t.els.every((e) => real(t, e) === e.allowed)).toBe(true);
    await show(t, 1, 'auto');
    expect(count(t, /^deck: swap target \S+ real=1 via=gesture carrier=pool$/)).toBeGreaterThanOrEqual(1);
  });
});
