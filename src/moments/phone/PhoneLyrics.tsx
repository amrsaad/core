import { memo, useLayoutEffect, useRef } from 'react';
import { isArabic } from '../types';
import { lineMeter } from './lineDiag';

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
  // Runde 109: Messung je Zeilenwechsel. drawn: zuletzt gesetzte Zeile, t0: Beginn des Renderns mit der neuen Zeile
  const drawn = useRef(-1);
  const t0 = useRef(0);
  if (!ghost && idx !== drawn.current) t0.current = performance.now();

  /** Klemmung K: größte Zeilenzahl, die in die Fläche passt (mindestens 2), mit der größten Zeilenhöhe der Zeilen (arabisch höher) */
  const fit = () => {
    const b = body.current;
    const c = col.current;
    if (!b || !c) return;
    const lh = (e: Element | null) => (e ? parseFloat(getComputedStyle(e).lineHeight) || 0 : 0);
    const l = Math.max(lh(c.firstElementChild), lh(c.querySelector('[lang=ar]'))) || 30;
    c.style.setProperty('--clamp', String(Math.max(2, Math.floor((b.clientHeight - MASK_PX) / l))));
  };

  const place = (instant: boolean) => {
    const b = body.current;
    const c = col.current;
    const cur = c?.children[idx] as HTMLElement | undefined;
    if (!b || !c || !cur) return;
    const y = -Math.round(cur.offsetTop * 100) / 100;
    const reduced = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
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

  // Fläche: K neu und sofort setzen, nur bei echter Größenänderung oder wenn Schriften nachgeladen sind (ein ResizeObserver je Moment)
  useLayoutEffect(() => {
    const b = body.current;
    if (!b) return;
    let w = b.clientWidth;
    let h = b.clientHeight;
    // Runde 93: bei verdeckter Fläche (Größe 0) wird nicht gemessen. dirty sagt dem Beobachter, dass die Rückkehr einmal messen muss
    let dirty = false;
    const again = () => {
      if (b.clientWidth === 0 || b.clientHeight === 0) {
        dirty = true;
        return;
      }
      dirty = false;
      fitRef.current();
      placeRef.current(true);
    };
    const ro = typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => {
          // Runde 93: verdeckte Fläche (Settings offen, Größe 0) nicht messen. Sonst misst die Rückkehr neu und ändert im Beobachter die Größe beobachteter Flächen (ResizeObserver-Schleife, in WebKit ein Seitenfehler)
          if (b.clientWidth === 0 || b.clientHeight === 0) return;
          if (b.clientWidth === w && b.clientHeight === h && !dirty) return;
          w = b.clientWidth;
          h = b.clientHeight;
          again();
        });
    ro?.observe(b);
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    fonts?.addEventListener?.('loadingdone', again);
    return () => {
      ro?.disconnect();
      fonts?.removeEventListener?.('loadingdone', again);
    };
  }, [id]);

  const had = useRef(false);
  useLayoutEffect(() => {
    // Spalte neu im DOM (erste Zeile, erster Aufbau): sofort setzen. K nur neu, wenn die Zeilen andere sind (nie bei einem Zeilenwechsel).
    const now = !!col.current;
    // Runde 109: nur ein echter Zeilenwechsel zählt (nicht erster Aufbau, nicht andere Zeilen, nicht die Vorschau)
    const change = !ghost && now && had.current && seenCues.current === cues && drawn.current !== idx;
    drawn.current = idx;
    if (now && (!had.current || seenCues.current !== cues)) fit();
    seenCues.current = cues;
    place(!had.current);
    had.current = now;
    if (change) lineMeter.add(performance.now() - t0.current, cues.length);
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
