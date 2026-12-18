import { memo, useLayoutEffect, useRef } from 'react';
import { isArabic } from '../types';
import { FitMemo, cancelDeferredFit, clearAllFitMemos, deferFit, memoKey, sigOf, type Box } from './fitMemo';

/**
 * Runde 51e: mitlaufender Text der iPhone-Ansicht als starre Spalte (wie bei Songtexten).
 * Alle Zeilen stehen in EINER Spalte im normalen Fluss untereinander, jede Zeile hat immer dieselbe Höhe (eine Klemmung K für alle: die größte Zeilenzahl, die in die Fläche passt, mindestens 2),
 * dieselbe Schrift und denselben Abstand, egal ob vorige, aktuelle oder folgende Zeile. K steht als --clamp am Feld und ändert sich nur, wenn sich die Fläche ändert, nie bei einem Zeilenwechsel.
 * Die aktuelle Zeile steht am Anker (Oberkante der Fläche): ein einziges translateY an der Spalte (minus offsetTop der aktuellen Zeile). Ein Zeilenwechsel ändert nur diesen Wert und die Rolle (data-role) der Zeilen,
 * kein Layout ändert sich. Bewegung: nur transform an der Spalte (250 ms bis 120 px Weg, darüber Weg mal 2,2 ms, höchstens 420 ms), Deckkraft je Zeile in CSS. Ein Wechsel mitten in der Bewegung setzt nur ein neues Ziel
 * (die Transition läuft vom aktuellen Stand weiter). Weiter als das 1,5-fache der Fläche: nicht fahren, Spalte in 80 ms aus, ohne Transition umsetzen, in 160 ms ein.
 */
const lineProps = (s: string) => ({ dir: isArabic(s) ? ('rtl' as const) : ('ltr' as const), lang: isArabic(s) ? 'ar' : 'en' });
/** Weg (px), bis zu dem die Bewegung 250 ms dauert */
const NEAR_PX = 120;
/** Höhe der Ausblendung am unteren Rand der Fläche (phone.css, mask-image): die aktuelle Zeile endet immer darüber */
const MASK_PX = 28;
const DUR_MIN = 250;
const DUR_MAX = 420;
/**
 * Runde 91a: Klemmung K und Zeilenlage (Versatz y) werden je Moment, Zeilen, Größe der Fläche (und Nummer der Zeile) gemerkt. Die Vorschaukarte misst im Leerlauf,
 * die echte Karte setzt beim Einrasten beide Werte aus dem Merker, ohne getComputedStyle, clientHeight und offsetTop (jedes erzwang Layout im Kartenwechsel).
 * Die Größe kommt aus dem ResizeObserver (Vorschau und echte Karte haben dieselbe Fläche), die erste Meldung der neuen Karte prüft sie gegen die angenommene.
 */
const clampMemo = new FitMemo<number>();
const shiftMemo = new FitMemo<number>();
let lyrKnown: Box | null = null;

export interface PhoneLyricsProps {
  /** Moment-ID (neuer Moment: neuer Aufbau, die Ansicht wird je Moment neu eingehängt) */
  id: string;
  cues: readonly [number, string][];
  /** Nummer des aktuellen Cues, kleiner als 0: noch keiner */
  idx: number;
  /** Runde 83: Vorschau der ankommenden Karte, ohne data-testid */
  ghost?: boolean;
}

function PhoneLyricsView({ id, cues, idx, ghost }: PhoneLyricsProps) {
  const body = useRef<HTMLDivElement>(null);
  const col = useRef<HTMLDivElement>(null);
  const want = useRef(0);
  const jump = useRef<{ out?: Animation; inn?: Animation; tok: number }>({ tok: 0 });
  const seenCues = useRef<unknown>(null);
  /** Runde 91a: verdeckt gemessen oder gesetzt, die Rückkehr holt es nach */
  const dirty = useRef(false);

  const cueSig = useRef<{ cues: unknown; sig: string }>({ cues: null, sig: '' });
  const sigNow = () => {
    if (cueSig.current.cues !== cues) cueSig.current = { cues, sig: sigOf(cues.map((q) => q[1])) };
    return cueSig.current.sig;
  };
  const sizeNow = (): Box => {
    const b = body.current;
    return lyrKnown ?? { w: Math.round(b?.clientWidth ?? 0), h: Math.round(b?.clientHeight ?? 0) };
  };
  const clampKey = (bx: Box) => memoKey([id, sigNow(), bx.w, bx.h]);

  /** Klemmung K: größte Zeilenzahl, die in die Fläche passt (mindestens 2), mit der größten Zeilenhöhe der Zeilen (arabisch höher). Aus dem Merker, wenn schon gemessen. */
  const fit = (force = false) => {
    const b = body.current;
    const c = col.current;
    if (!b || !c) return;
    const hit = force ? undefined : clampMemo.get(clampKey(sizeNow()));
    if (hit !== undefined) {
      c.style.setProperty('--clamp', String(hit));
      return;
    }
    // Runde 91a (Auflage des Prüfers): verdeckt (Höhe 0) wird nicht gemessen und nichts gemerkt, die Rückkehr misst einmal nach
    if (b.clientHeight === 0) {
      dirty.current = true;
      return;
    }
    const lh = (e: Element | null) => (e ? parseFloat(getComputedStyle(e).lineHeight) || 0 : 0);
    const l = Math.max(lh(c.firstElementChild), lh(c.querySelector('[lang=ar]'))) || 30;
    const k = Math.max(2, Math.floor((b.clientHeight - MASK_PX) / l));
    c.style.setProperty('--clamp', String(k));
    // gemerkt wird unter der wirklichen Größe (clientHeight wurde eben gelesen, das Layout steht)
    const real: Box = { w: Math.round(b.clientWidth), h: Math.round(b.clientHeight) };
    lyrKnown = real;
    clampMemo.set(clampKey(real), k);
  };

  const place = (instant: boolean, force = false) => {
    const b = body.current;
    const c = col.current;
    const cur = c?.children[idx] as HTMLElement | undefined;
    if (!b || !c || !cur) return;
    const reducedNow = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    // Runde 91a: Lage aus dem Merker, wenn sofort gesetzt wird (erster Aufbau, Größenänderung, reduzierte Bewegung) und diese Zeile bei dieser Klemmung und Größe schon gemessen ist
    const kNow = c.style.getPropertyValue('--clamp');
    const shiftKey = (bx: Box) => memoKey([id, sigNow(), bx.w, bx.h, idx, kNow]);
    const hitY = (instant || reducedNow) && !force ? shiftMemo.get(shiftKey(sizeNow())) : undefined;
    let y: number;
    if (hitY !== undefined) y = hitY;
    else {
      y = -Math.round(cur.offsetTop * 100) / 100;
      // Runde 91a (Auflage des Prüfers): verdeckt ist die Lage 0 und gilt nicht, nichts merken, die Rückkehr setzt neu
      if (b.clientHeight === 0) dirty.current = true;
      else shiftMemo.set(shiftKey({ w: Math.round(b.clientWidth), h: Math.round(b.clientHeight) }), y);
    }
    const reduced = reducedNow;
    const j = jump.current;
    j.tok++;
    j.out?.cancel();
    j.inn?.cancel();
    want.current = y;
    const set = (ms: number) => {
      c.style.transitionDuration = `${ms}ms`;
      c.style.transform = `translate3d(0, ${want.current}px, 0)`;
    };
    // Runde 90: sofort setzen (erster Aufbau, Größenänderung, reduzierte Bewegung) braucht die gezeigte Lage nicht, also kein getComputedStyle (erzwang Style-Berechnung beim Einrasten)
    if (instant || reduced) {
      set(0);
      return;
    }
    const m = getComputedStyle(c).transform;
    const now = m && m !== 'none' ? new DOMMatrixReadOnly(m).m42 : 0;
    const dist = Math.abs(y - now);
    if (dist < 0.5) {
      set(0);
    } else if (dist > 1.5 * b.clientHeight && typeof c.animate === 'function') {
      const tok = j.tok;
      j.out = c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 80, fill: 'forwards' });
      j.out.finished
        .then(() => {
          if (tok !== jump.current.tok) return;
          set(0);
          jump.current.inn = c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
          jump.current.out?.cancel();
        })
        .catch(() => {});
    } else {
      set(Math.min(DUR_MAX, Math.max(DUR_MIN, dist > NEAR_PX ? dist * 2.2 : DUR_MIN)));
    }
  };
  const placeRef = useRef(place);
  placeRef.current = place;
  const fitRef = useRef(fit);
  fitRef.current = fit;

  // Runde 91a: Vorschaukarte, deren Messung im Leerlauf aussteht (der ResizeObserver misst dann nicht selbst)
  const waiting = useRef(false);
  const dead = useRef(false);
  // Fläche: K neu und sofort setzen, nur bei echter Größenänderung oder wenn Schriften nachgeladen sind (ein ResizeObserver je Moment)
  useLayoutEffect(() => {
    const b = body.current;
    if (!b) return;
    // Runde 91a: Größe aus dem Merker des ResizeObservers statt clientWidth und clientHeight (kein Layout beim Einrasten), die erste Meldung der Karte prüft sie
    const start = sizeNow();
    let w = start.w;
    let h = start.h;
    const again = () => {
      fitRef.current();
      placeRef.current(true);
    };
    const ro = typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => {
          const nw = Math.round(b.clientWidth);
          const nh = Math.round(b.clientHeight);
          // Runde 91a: verdeckte Fläche (Settings offen, Größe 0): nichts merken und nicht messen. Sonst misst die Rückkehr neu und ändert im Beobachter die Größe beobachteter Flächen (ResizeObserver-Schleife, in WebKit ein Seitenfehler)
          if (nw === 0 || nh === 0) return;
          const redo = dirty.current;
          dirty.current = false;
          lyrKnown = { w: nw, h: nh };
          if (nw === w && nh === h && !redo) return;
          w = nw;
          h = nh;
          // die ausstehende Messung der Vorschau nimmt die neue Größe selbst
          if (waiting.current) return;
          again();
        });
    ro?.observe(b);
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    // Schriften nachgeladen: alle gemerkten Ergebnisse verfallen, dann neu messen
    const refit = () => {
      clearAllFitMemos();
      fitRef.current(true);
      placeRef.current(true, true);
    };
    fonts?.addEventListener?.('loadingdone', refit);
    return () => {
      ro?.disconnect();
      fonts?.removeEventListener?.('loadingdone', refit);
    };
  }, [id]);

  useLayoutEffect(() => {
    dead.current = false;
    const b = body.current;
    return () => {
      dead.current = true;
      if (b) cancelDeferredFit(b);
    };
  }, []);

  const had = useRef(false);
  useLayoutEffect(() => {
    // Spalte neu im DOM (erste Zeile, erster Aufbau): sofort setzen. K nur neu, wenn die Zeilen andere sind (nie bei einem Zeilenwechsel).
    const now = !!col.current;
    const first = !had.current;
    const build = () => {
      waiting.current = false;
      if (dead.current) return;
      if (col.current && (first || seenCues.current !== cues)) fit();
      seenCues.current = cues;
      place(first);
      had.current = !!col.current;
    };
    // Runde 91a: Vorschaukarte ohne gemerktes Ergebnis misst im Leerlauf (oder wenn die Vorschau sichtbar wird), nicht beim Kartenwechsel
    const b = body.current;
    if (ghost && now && first && b && (clampMemo.get(clampKey(sizeNow())) === undefined)) {
      waiting.current = true;
      deferFit(b, build);
      return;
    }
    if (now && (first || seenCues.current !== cues)) fit();
    seenCues.current = cues;
    place(first);
    had.current = now;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, idx, cues]);

  if (idx < 0) return <div className="ph-lyr-body ph-list" ref={body} />;
  return (
    <div className="ph-lyr-body ph-list" ref={body}>
      <div className="ph-col" ref={col}>
        {cues.map((q, i) => {
          const d = i - idx;
          const role = d === 0 ? 'cur' : d === 1 ? 'next' : d > 1 ? 'later' : d === -1 ? 'out' : 'past';
          const tid = ghost ? undefined : role === 'cur' ? 'caption' : role === 'next' ? 'ph-lyric-next' : role === 'out' ? 'ph-lyric-out' : undefined;
          const text = q[1].trim();
          return (
            <p key={i} className="ph-row" data-i={i} data-role={role} data-testid={tid} {...lineProps(text)}>
              {role === 'cur' ? <span>{text}</span> : text}
            </p>
          );
        })}
      </div>
    </div>
  );
}

export const PhoneLyrics = memo(PhoneLyricsView);
