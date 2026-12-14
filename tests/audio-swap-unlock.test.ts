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

/** Nur Test: die Proben (stille Quelle) antworten nie (Gerätelog: "timeout=5")*/
const hang = { v: false };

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
  /** Nur Test: iOS lehnt dieses Element immer ab, auch in der Geste (ein Element, dem es nie traut) */
  stubborn = false;
  private on = new Map<string, (() => void)[]>();
  addEventListener(type: string, fn: () => void) {
    this.on.set(type, [...(this.on.get(type) ?? []), fn]);
  }
  emit(type: string) {
    for (const f of this.on.get(type) ?? []) f();
  }
  play() {
    const act = ACTIVATING.has(ev);
    const silent = this.src.startsWith('data:');
    if (silent && hang.v) {
      this.paused = false;
      return new Promise<void>(() => {});
    }
    // stumm startet iOS immer, schaltet aber nichts frei. Nicht stumm nur in der Geste oder auf einem freigeschalteten Element.
    if (this.stubborn || (!this.muted && !act && !this.allowed)) {
      iosRefusals++;
      const e = new Error('not allowed');
      e.name = 'NotAllowedError';
      return Promise.reject(e);
    }
    const real = act && !this.muted;
    this.paused = false;
    this.emit('play');
    if (!silent) this.emit('playing');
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
  /** Zeitmarke des Elements (löst timeupdate aus) */
  tick(v: number) {
    this.t = v;
    this.emit('timeupdate');
  }
}

const clip = (id: string): DeckClip => ({ key: `${id}|10|14`, id, url: `https://pod.test/${id}.mp3`, start: 10, end: 14 });
const ALL = 'abcdefghijklmnopqrstuvwxyz'.split('').map(clip);

function setup() {
  const els: El[] = [];
  const hid = { v: false };
  const net = { weak: false };
  const adv: string[] = [];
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
  deck.onAdvance = (_f, to) => adv.push(to.id);
  let cur = 0;
  deck.nextClips = (n) => ALL.slice(cur + 1, cur + 1 + n);
  deck.onAdvance = (_f, to) => {
    cur = ALL.findIndex((c) => c.key === to.key);
    adv.push(to.id);
  };
  const sink: DeckSink = { state: () => {}, error: () => {} };
  return { deck, els, lines, refused, sink, hid, net, adv };
}
type T = ReturnType<typeof setup>;

const flush = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-13T12:00:00Z'));
  ev = 'none';
  iosRefusals = 0;
  hang.v = false;
});
afterEach(() => {
  vi.useRealTimers();
});

const priv = (t: T) => t.deck as unknown as { unlockedEls: WeakSet<object>; realEls: WeakSet<object> };
const real = (t: T, e: El) => priv(t).realEls.has(e);
const booked = (t: T, e: El) => priv(t).unlockedEls.has(e);
const active = (t: T) => t.deck.element as El;
const count = (t: T, re: RegExp) => t.lines.filter((l) => re.test(l)).length;
/** Das Element, das den Moment i im Vorrat hält */
const holder = (t: T, i: number) => t.els.find((e) => e.src.endsWith(`/${ALL[i].id}.mp3`) && e !== active(t))!;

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
  for (let i = 0; i < 4; i++) {
    await vi.advanceTimersByTimeAsync(300);
    await net(t);
  }
}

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
  expect(count(t, /^deck: waiting for tap/)).toBe(0);
  expect(count(t, /^audio: needs tap/)).toBe(0);
  expect(t.refused).toEqual([]);
};
/** Wisch-Eintritt, ein Tipp, der Vorrat steht (Moment 1 bis 5) */
async function boot(t: T) {
  await show(t, 0, 'swipe');
  expect(count(t, /^deck: waiting for tap/)).toBe(1);
  await tap(t);
  await settle(t);
  expect(plays(t, 0)).toBe(true);
  expect(t.deck.poolInfo().length).toBeGreaterThanOrEqual(3);
  t.refused.length = 0;
  t.lines.length = 0;
  iosRefusals = 0;
}

describe('Runde 82: Ablehnung eines Tauschs wird sofort geheilt (carrier fallback)', () => {
  it('(a) Ablauf vom Gerät: Wisch-Eintritt, ein Tipp, 12 Wechsel aus Wisch und Clip-Ende, Ziele 4 und 6 lehnt iOS ab: jeder Moment spielt, ohne Tippfläche', async () => {
    const t = setup();
    await boot(t);
    const order: ('swipe' | 'auto')[] = ['swipe', 'swipe', 'auto', 'swipe', 'auto', 'auto', 'swipe', 'auto', 'swipe', 'swipe', 'auto', 'swipe'];
    for (let n = 1; n <= 12; n++) {
      if (n === 4 || n === 6) {
        const h = holder(t, n);
        expect(h, `Vorrat hält Moment ${n}`).toBeDefined();
        h.allowed = false;
        h.stubborn = true;
      }
      t.net.weak = n === 8;
      await show(t, n, order[n - 1]);
      if (t.net.weak) {
        await vi.advanceTimersByTimeAsync(1500);
        t.net.weak = false;
        await net(t);
        await settle(t);
      }
      expect(plays(t, n), `Moment ${n} (${order[n - 1]}) spielt`).toBe(true);
      noTapWanted(t);
    }
    expect(count(t, /^deck play refused NotAllowedError \(swap\)/)).toBe(2);
    expect(count(t, /^deck: carrier fallback \S+ \(swap refused\)$/)).toBe(2);
    expect(count(t, /^deck: swap target \S+ real=\d via=\S+ carrier=same$/)).toBe(2);
    expect(count(t, /^deck: swap target \S+ real=\d via=\S+ carrier=pool$/)).toBeGreaterThanOrEqual(10);
  });

  it('(b) Hintergrund: Clip-Ende, das Ziel lehnt iOS ab, der nächste Moment spielt trotzdem, onAdvance läuft genau einmal', async () => {
    const t = setup();
    await boot(t);
    t.hid.v = true;
    const h = holder(t, 1);
    h.allowed = false;
    h.stubborn = true;
    const a = active(t);
    a.tick(14);
    await flush();
    await settle(t);
    expect(t.adv).toEqual(['b']);
    expect(count(t, /^deck: carrier fallback b \(swap refused\)$/)).toBe(1);
    expect(plays(t, 1)).toBe(true);
    expect(active(t)).toBe(a);
    expect(t.refused).toEqual([]);
    expect(count(t, /^audio: needs tap/)).toBe(0);
    // der Vorratseintrag des abgelehnten Ziels ist frei, seine Buchung weg
    expect(booked(t, h)).toBe(false);
    expect(real(t, h)).toBe(false);
  });

  it('(c) Hintergrund Gutfall: das Ziel wird angenommen, Tausch wie bisher, kein Ausweg', async () => {
    const t = setup();
    await boot(t);
    t.hid.v = true;
    const a = active(t);
    const h = holder(t, 1);
    a.tick(14);
    await flush();
    await settle(t);
    expect(t.adv).toEqual(['b']);
    expect(count(t, /carrier fallback/)).toBe(0);
    expect(count(t, /^deck play refused/)).toBe(0);
    expect(active(t)).toBe(h);
    expect(plays(t, 1)).toBe(true);
    expect(count(t, /^deck: swap target \S+ real=1 via=\S+ carrier=pool$/)).toBe(1);
  });

  it('(d) alle Proben laufen ins Zeitlimit: der Vorrat füllt wie vor Runde 82, der Wechsel tauscht normal', async () => {
    const t = setup();
    hang.v = true;
    await show(t, 0, 'swipe');
    await tap(t);
    await settle(t);
    await vi.advanceTimersByTimeAsync(2000);
    await net(t);
    expect(count(t, /^deck: gesture unlock \d+ elements ok=0 rejected=0 timeout=\d+ /)).toBeGreaterThanOrEqual(1);
    expect(plays(t, 0)).toBe(true);
    t.lines.length = 0;
    hang.v = false;
    await show(t, 1, 'swipe');
    expect(plays(t, 1)).toBe(true);
    expect(count(t, /carrier fallback/)).toBe(0);
    expect(count(t, /^deck play refused/)).toBe(0);
  });

  it('(e) auch der Ausweg wird abgelehnt: Tippfläche, ein Tipp heilt, danach Wechsel ohne Tipp', async () => {
    const t = setup();
    await boot(t);
    const h = holder(t, 1);
    h.allowed = false;
    h.stubborn = true;
    const a = active(t);
    a.allowed = false;
    a.stubborn = true;
    await show(t, 1, 'auto');
    expect(count(t, /^deck: carrier fallback b \(swap refused\)$/)).toBe(1);
    expect(t.refused.length).toBeGreaterThanOrEqual(1);
    expect(plays(t, 1)).toBe(false);
    // iOS nimmt wieder an (der Tipp), das Deck heilt alle Elemente
    a.stubborn = false;
    h.stubborn = false;
    await tap(t);
    await settle(t);
    expect(plays(t, 1)).toBe(true);
    t.refused.length = 0;
    t.lines.length = 0;
    iosRefusals = 0;
    await show(t, 2, 'auto');
    await show(t, 3, 'swipe');
    await show(t, 4, 'auto');
    expect(plays(t, 4)).toBe(true);
    noTapWanted(t);
    expect(iosRefusals).toBe(0);
  });

  it('(f) nach einer Ablehnung bleiben die Buchungen der anderen Elemente erhalten', async () => {
    const t = setup();
    await boot(t);
    const others = [holder(t, 2), holder(t, 3), holder(t, 4)];
    expect(others.every((e) => booked(t, e) && real(t, e))).toBe(true);
    const h = holder(t, 1);
    h.allowed = false;
    h.stubborn = true;
    await show(t, 1, 'swipe');
    expect(count(t, /carrier fallback/)).toBe(1);
    expect(others.every((e) => booked(t, e) && real(t, e))).toBe(true);
    expect(booked(t, h)).toBe(false);
    expect(count(t, /unlock reset/)).toBe(0);
  });

  it('(g) nach dem Ausweg schalten späte Ereignisse des alten Moments nicht weiter und werden dem neuen Moment nicht zugeschrieben', async () => {
    const t = setup();
    await boot(t);
    t.hid.v = true;
    const h = holder(t, 1);
    h.allowed = false;
    h.stubborn = true;
    const a = active(t);
    a.tick(14);
    await flush();
    await settle(t);
    expect(t.adv).toEqual(['b']);
    const ends = count(t, /^bg: deck clip end /);
    // späte Ereignisse des alten Moments auf demselben Element: Position am Ende des alten Moments, pause, timeupdate
    // (das Element wurde neu geladen, seine Position gehört dem neuen Moment)
    a.emit('pause');
    a.emit('timeupdate');
    a.emit('ended');
    a.emit('pause');
    await flush();
    await vi.advanceTimersByTimeAsync(500);
    expect(t.adv).toEqual(['b']);
    expect(count(t, /^bg: deck clip end /)).toBe(ends);
    expect(t.deck.element).toBe(a);
    expect(a.src.endsWith('/b.mp3')).toBe(true);
  });
});
