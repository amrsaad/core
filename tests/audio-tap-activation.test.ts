// Runde 76: Ein Tipp startet den Ton genau einmal im ersten aktivierenden Ereignis (pointerup, touchend, click), ein pointerdown stößt nichts an.
// Ein Reiterwechsel per Wisch gibt dem Deck keine Aktivierung vor: ohne früher angenommenen Start geht es ohne play() in den Wartezustand (Tippfläche).
// Das Element folgt der iOS-Regel: play() wird nur in pointerup, touchend, click, keydown angenommen oder wenn das Element schon ein angenommenes play() hatte.
// Eine Verweigerung löscht die Freischaltung nur, wenn sie aus einem aktivierenden Ereignis stammt (oder das Element nur still freigeschaltet war).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioDeck, type DeckClip, type DeckEl, type DeckSink } from '../src/video/audioDeck';

const ACTIVATING = new Set(['pointerup', 'touchend', 'click', 'keydown']);
/** Das Ereignis, das der Test gerade zustellt ('none': Zeitgeber oder Promise, keine Geste) */
let ev = 'none';

class IosEl implements DeckEl {
  src = '';
  currentTime = 0;
  paused = true;
  ended = false;
  readyState = 4;
  duration = 600;
  muted = false;
  playbackRate = 1;
  defaultPlaybackRate = 1;
  /** Ein play() wurde angenommen und erfüllt: ab jetzt darf dieses Element auch ohne Geste starten */
  played = false;
  /** Nur Test: lehnt jedes play() ab (iOS verweigert trotz früherem Start) */
  refuse = false;
  /** Nur Test: Ereignistypen, in denen play() grundsätzlich verweigert wird, auch wenn sie sonst aktivierend sind */
  refuseOn = new Set<string>();
  /** Nur Test: die Verweigerung kommt erst, wenn der Test sie auflöst (Promise bleibt offen, paused ist wie im Browser sofort false) */
  defer: { rej: () => void } | null = null;
  deferOn = '';
  /** play() auf einer Netzquelle (die stillen Proben der Freischaltung zählen nicht) */
  playCalls = 0;
  private tok = 0;
  private on = new Map<string, (() => void)[]>();
  addEventListener(type: string, fn: () => void) {
    this.on.set(type, [...(this.on.get(type) ?? []), fn]);
  }
  emit(type: string) {
    for (const f of this.on.get(type) ?? []) f();
  }
  play() {
    if (this.src.startsWith('https://')) this.playCalls++;
    if (this.deferOn && ev === this.deferOn) {
      this.deferOn = '';
      this.paused = false;
      return new Promise<void>((_, reject) => {
        this.defer = {
          rej: () => {
            this.paused = true;
            this.defer = null;
            const e = new Error('not allowed');
            e.name = 'NotAllowedError';
            reject(e);
          },
        };
      });
    }
    if (this.refuse || this.refuseOn.has(ev) || (!this.played && !ACTIVATING.has(ev))) {
      const e = new Error('not allowed');
      e.name = 'NotAllowedError';
      return Promise.reject(e);
    }
    this.paused = false;
    const tok = ++this.tok;
    return Promise.resolve().then(() => {
      if (this.paused || tok !== this.tok) {
        const e = new Error('aborted');
        e.name = 'AbortError';
        throw e;
      }
      this.played = true;
      this.emit('playing');
    });
  }
  pause() {
    if (this.paused) return;
    this.paused = true;
    this.emit('pause');
  }
  load() {
    this.currentTime = 0;
  }
  removeAttribute(n: string) {
    if (n === 'src') this.src = '';
  }
}

const clip = (id: string): DeckClip => ({ key: `${id}|0|60`, id, url: `https://pod.test/${id}.mp3`, start: 0, end: 60 });
const flush = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};

function setup() {
  const els: IosEl[] = [];
  const hid = { v: false };
  const deck = new AudioDeck({
    standby: true,
    local: () => undefined,
    dropLocal: () => {},
    make: () => {
      const e = new IosEl();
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
  return { deck, els, lines, refused, sink, hid };
}
type T = ReturnType<typeof setup>;

async function fire(t: T, type: string) {
  ev = type;
  t.deck.unlock(type);
  ev = 'none';
  await flush();
}
/** Ein Ereignis, das das Deck als Aktivierung kennt, das iOS aber nicht gelten lässt (wie der bisherige Aufruf unlock() beim Reiterwechsel) */
async function seen(t: T) {
  t.deck.unlock('click');
  await flush();
}
const net = (t: T) => t.els.filter((e) => e.src.startsWith('https://'));
const netCalls = (t: T) => net(t).reduce((n, e) => n + e.playCalls, 0);
const active = (t: T) => t.deck.element as IosEl;
const unlockedHas = (t: T, e: IosEl) => (t.deck as unknown as { unlockedEls: WeakSet<object> }).unlockedEls.has(e);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-10T12:00:00Z'));
  ev = 'none';
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Runde 76: ein Tipp startet den Ton einmal, im ersten aktivierenden Ereignis', () => {
  it('(a) pointerdown stößt kein play() an, pointerup startet, touchend und click wiederholen nichts, die Freischaltung bleibt', async () => {
    const t = setup();
    // Das Deck hat eine Aktivierung gesehen, die iOS nicht gelten ließ (Nachbau: Ereignis ohne Erlaubnis), alle Elemente bleiben gesperrt
    await seen(t);
    // Start ohne Ereignis: iOS lehnt ab (Stand nach dem Reiterwechsel)
    t.deck.load(clip('a'), t.sink, { play: true, muted: false });
    await flush();
    const a = active(t);
    expect(a.playCalls).toBe(1);
    expect(a.paused).toBe(true);
    expect(t.lines.filter((l) => l.startsWith('deck play refused'))).toHaveLength(1);
    // Der Tipp folgt gleich (innerhalb des Gestenfensters): pointerdown darf nichts versuchen
    await fire(t, 'pointerdown');
    expect(a.playCalls).toBe(1);
    // Erstes aktivierendes Ereignis: genau ein Versuch, angenommen
    await fire(t, 'pointerup');
    expect(a.playCalls).toBe(2);
    expect(a.paused).toBe(false);
    expect(a.played).toBe(true);
    // touchend und click desselben Tipps ändern nichts
    await fire(t, 'touchend');
    await fire(t, 'click');
    expect(a.playCalls).toBe(2);
    expect(a.paused).toBe(false);
    expect(unlockedHas(t, a)).toBe(true);
    expect(t.lines.filter((l) => l.startsWith('deck play refused'))).toHaveLength(1);
    expect(netCalls(t)).toBe(2);
  });

  it('(a2) verweigert iOS im ersten aktivierenden Ereignis, versucht das nächste aktivierende desselben Tipps es erneut', async () => {
    const t = setup();
    await seen(t);
    t.deck.load(clip('a'), t.sink, { play: true, muted: false });
    await flush();
    const a = active(t);
    await fire(t, 'pointerdown');
    expect(a.playCalls).toBe(1);
    // pointerup zählt auf diesem Gerät nicht (Nachbau: verweigert), touchend gilt
    a.refuse = true;
    await fire(t, 'pointerup');
    expect(a.playCalls).toBe(2);
    a.refuse = false;
    await fire(t, 'touchend');
    expect(a.playCalls).toBe(3);
    expect(a.paused).toBe(false);
    await fire(t, 'click');
    expect(a.playCalls).toBe(3);
  });
});

describe('Runde 76: Verweigerung löscht die Freischaltung nur aus einem aktivierenden Ereignis', () => {
  it('(b) Verweigerung ohne Geste lässt die Freischaltung stehen, Verweigerung im aktivierenden Ereignis löscht sie', async () => {
    const t = setup();
    await seen(t);
    t.deck.load(clip('a'), t.sink, { play: true, muted: false });
    await flush();
    await fire(t, 'pointerup');
    const a = active(t);
    expect(a.played).toBe(true);
    expect(unlockedHas(t, a)).toBe(true);
    t.deck.pause(t.sink);
    await vi.advanceTimersByTimeAsync(2000);
    // Zeitgeber, keine Geste: iOS lehnt trotzdem ab
    a.refuse = true;
    t.deck.play(t.sink);
    await flush();
    expect(a.playCalls).toBeGreaterThanOrEqual(3);
    expect(t.lines.some((l) => l.startsWith('deck play refused'))).toBe(true);
    expect(unlockedHas(t, a)).toBe(true);
    // Verweigerung im aktivierenden Ereignis: nachweislich wertlos
    ev = 'click';
    t.deck.unlock('click');
    ev = 'none';
    await flush();
    expect(unlockedHas(t, a)).toBe(false);
  });
});

describe('Runde 76: Wisch ohne früheren Start versucht kein play()', () => {
  it('(c) nach unlock(swipe) ohne angenommenen Start: kein play() auf der Netzquelle, Wartezustand, Tippfläche, danach startet der Tipp', async () => {
    const t = setup();
    t.deck.unlock('swipe');
    // Der Wisch endet mit pointerup und touchend desselben Griffs: das ist keine Aktivierung
    ev = 'pointerup';
    t.deck.unlock('pointerup');
    t.deck.unlock('touchend');
    ev = 'none';
    await flush();
    t.deck.load(clip('a'), t.sink, { play: true, muted: false });
    await flush();
    const a = active(t);
    expect(netCalls(t)).toBe(0);
    expect(a.paused).toBe(true);
    expect(t.lines.filter((l) => l.startsWith('deck play refused'))).toEqual([]);
    expect(t.lines.filter((l) => l.startsWith('deck: waiting for tap a'))).toHaveLength(1);
    expect(t.refused).toEqual(['a:tap (start)']);
    expect(t.lines.filter((l) => l.startsWith('deck: start ctx'))).toEqual(['deck: start ctx via=swipe gestSeen=0 soundOff=0 unlocked=0 lastGesture=swipe actAge=n/a']);
    // Tipp auf die Tippfläche
    await fire(t, 'pointerdown');
    expect(netCalls(t)).toBe(0);
    await fire(t, 'pointerup');
    expect(a.playCalls).toBe(1);
    expect(a.paused).toBe(false);
    expect(a.played).toBe(true);
    await fire(t, 'touchend');
    await fire(t, 'click');
    expect(a.playCalls).toBe(1);
    expect(t.lines.filter((l) => l.startsWith('deck play refused'))).toEqual([]);
  });

  it('(c2) mit früherer Aktivierung, aber ohne angenommenen Start: der Wisch versucht ebenfalls kein play()', async () => {
    const t = setup();
    await seen(t);
    t.deck.unlock('swipe');
    t.deck.load(clip('a'), t.sink, { play: true, muted: false });
    await flush();
    expect(netCalls(t)).toBe(0);
    expect(t.lines.filter((l) => l.startsWith('deck: waiting for tap a'))).toHaveLength(1);
    expect(t.lines.some((l) => l.startsWith('deck: start ctx via=swipe gestSeen=1'))).toBe(true);
    await fire(t, 'pointerdown');
    await fire(t, 'pointerup');
    expect(active(t).paused).toBe(false);
  });

  it('(d) mit früher angenommenem Start versucht der Wisch das play() wie bisher', async () => {
    const t = setup();
    t.deck.load(clip('a'), t.sink, { play: true, muted: false });
    await flush();
    await fire(t, 'pointerup');
    expect(active(t).played).toBe(true);
    await vi.advanceTimersByTimeAsync(2000);
    t.deck.unlock('swipe');
    t.lines.length = 0;
    t.deck.load(clip('b'), t.sink, { play: true, muted: false });
    await flush();
    const b = active(t);
    expect(b.src).toContain('/b.mp3');
    expect(b.playCalls).toBeGreaterThanOrEqual(1);
    expect(b.paused).toBe(false);
    expect(t.lines.filter((l) => l.startsWith('deck: waiting for tap'))).toEqual([]);
    expect(t.lines.filter((l) => l.startsWith('deck: start ctx'))).toHaveLength(1);
    expect(t.lines.find((l) => l.startsWith('deck: start ctx'))).toMatch(/^deck: start ctx via=swipe gestSeen=1 soundOff=0 unlocked=1 lastGesture=swipe actAge=\d+$/);
  });

  it('(e) verdeckt (Sperrbildschirm, Rückkehr aus dem Hintergrund) versucht der Start nach einem Wisch weiter wie bisher', async () => {
    const t = setup();
    await seen(t);
    t.deck.unlock('swipe');
    t.hid.v = true;
    t.deck.load(clip('a'), t.sink, { play: true, muted: false });
    await flush();
    expect(netCalls(t)).toBe(1);
    expect(t.lines.filter((l) => l.startsWith('deck: waiting for tap'))).toEqual([]);
  });

  it('Zeile "start ctx": Taste und Tipp, ohne Geste "auto"', async () => {
    const t = setup();
    await fire(t, 'keydown');
    t.deck.load(clip('a'), t.sink, { play: true, muted: false });
    await flush();
    expect(t.lines.find((l) => l.startsWith('deck: start ctx'))).toMatch(/via=key gestSeen=1/);
    await vi.advanceTimersByTimeAsync(10000);
    t.lines.length = 0;
    t.deck.load(clip('b'), t.sink, { play: true, muted: false });
    await flush();
    expect(t.lines.find((l) => l.startsWith('deck: start ctx'))).toMatch(/via=auto /);
    await fire(t, 'click');
    t.lines.length = 0;
    t.deck.load(clip('c'), t.sink, { play: true, muted: false });
    await flush();
    expect(t.lines.find((l) => l.startsWith('deck: start ctx'))).toMatch(/via=tap /);
  });
});

describe('Runde 76: Geräte, auf denen pointerup nicht gilt', () => {
  it('(f) pointerup wird grundsätzlich verweigert, touchend gilt: der Start gelingt im touchend, genau ein angenommener play, Tippfläche weg, Freischaltung gesetzt', async () => {
    const t = setup();
    t.deck.unlock('swipe');
    t.deck.load(clip('a'), t.sink, { play: true, muted: false });
    await flush();
    const a = active(t);
    a.refuseOn.add('pointerup');
    expect(netCalls(t)).toBe(0);
    expect(t.refused).toEqual(['a:tap (start)']);
    await fire(t, 'pointerdown');
    expect(a.playCalls).toBe(0);
    await fire(t, 'pointerup');
    expect(a.playCalls).toBe(1);
    expect(a.paused).toBe(true);
    await fire(t, 'touchend');
    expect(a.playCalls).toBe(2);
    expect(a.paused).toBe(false);
    expect(a.played).toBe(true);
    await fire(t, 'click');
    expect(a.playCalls).toBe(2);
    expect(unlockedHas(t, a)).toBe(true);
    // Die Tippfläche steht nicht mehr: der Wunsch ist erfüllt, keine offene Verweigerung
    expect((t.deck as unknown as { needTapKey: string }).needTapKey).toBe('');
  });

  it('(g) touchend kommt, bevor die Ablehnung des pointerup-play aufgelöst ist: der click des Tipps startet', async () => {
    const t = setup();
    t.deck.unlock('swipe');
    t.deck.load(clip('a'), t.sink, { play: true, muted: false });
    await flush();
    const a = active(t);
    a.deferOn = 'pointerup';
    await fire(t, 'pointerdown');
    await fire(t, 'pointerup');
    expect(a.playCalls).toBe(1);
    expect(a.defer).not.toBeNull();
    // touchend, Ablehnung noch offen
    await fire(t, 'touchend');
    const afterTouchend = a.playCalls;
    t.lines.push(`# nach touchend: playCalls=${afterTouchend} paused=${a.paused}`);
    // jetzt löst sich die Ablehnung auf, danach kommt der click
    a.refuseOn.add('pointerup');
    a.defer?.rej();
    await flush();
    await fire(t, 'click');
    // Befund: wie viele Versuche und ob der Tipp im Ganzen gestartet hat
    expect({ calls: a.playCalls, paused: a.paused, played: a.played }).toEqual({ calls: 2, paused: false, played: true });
    expect(afterTouchend).toBe(1);
  });
});
