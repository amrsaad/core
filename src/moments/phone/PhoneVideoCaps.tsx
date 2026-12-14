import { memo, useLayoutEffect, useRef } from 'react';
import { isArabic } from '../types';

/**
 * Runde 83: Untertitelfeld im Video-Reiter der Handy-Ansicht. Die gesprochene Zeile ist die Hauptsache unter dem Video (wie im Audio-Reiter, gleiche Schrift und Farben der Farbwelt).
 * Das Feld hat eine feste Höhe (CSS, --pvc-h) und drei Plätze: vorige Zeile gedimmt (eine Zeile, Auslassung), aktuelle Zeile groß und hell (bricht um, höchstens
 * zwei Zeilen in 24 px, braucht sie mehr, steht sie in 21 px mit Platz für drei), kommende Zeile gedimmt (eine Zeile, Auslassung).
 * Ein Zeilenwechsel ändert nur den Text und die Rolle, nie die Höhe. Die Bewegung (200 ms) ist ein kurzes Aufsteigen der drei Plätze: nur transform und opacity.
 */
const lineProps = (s: string) => ({ dir: isArabic(s) ? ('rtl' as const) : ('ltr' as const), lang: isArabic(s) ? 'ar' : 'en' });
/** Dauer des Zeilenwechsels in ms */
export const CAPS_MS = 200;
/** Weg des Aufsteigens beim Zeilenwechsel in px */
export const CAPS_RISE_PX = 8;
/** Deckkraft zu Beginn des Zeilenwechsels */
export const CAPS_FROM = 0.55;
const clean = (s: string | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim();

/** Ob die aktuelle Zeile bei einer Zeilenhöhe lh in mehr als zwei Zeilen umbricht (dann eine Stufe kleiner) */
export const needsSmaller = (contentHeight: number, lh: number): boolean => lh > 0 && contentHeight > 2 * lh + 1;

export interface PhoneVideoCapsProps {
  id: string;
  cues: readonly [number, string][];
  /** Nummer der aktuellen Zeile, kleiner als 0: noch keine */
  idx: number;
  /** Vorschau der ankommenden Karte (ohne data-testid) */
  ghost?: boolean;
}

function PhoneVideoCapsView({ id, cues, idx, ghost }: PhoneVideoCapsProps) {
  const field = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const cur = useRef<HTMLParagraphElement>(null);
  const seen = useRef<{ id: string; idx: number } | null>(null);
  const prev = clean(cues[idx - 1]?.[1]);
  const now = clean(cues[idx]?.[1]);
  const next = clean(cues[idx + 1]?.[1]);
  // Richtung des Feldes (Zeilenhöhe, Platz): folgt der ersten Zeile des Moments, nicht der laufenden
  const sample = cues.some((q) => isArabic(q[1])) ? 'ا' : clean(cues[0]?.[1]);

  // Stufe der aktuellen Zeile: 24 px, braucht sie mehr als zwei Zeilen, 21 px (Platz für drei). Gemessen an der echten Breite, nie an Zeichenzahlen.
  const fit = () => {
    const e = cur.current;
    if (!e) return;
    e.dataset.step = '0';
    // ohne Klemmung messen (data-measure), sonst sieht man nur die ersten zwei Zeilen
    e.dataset.measure = '';
    const lh = parseFloat(getComputedStyle(e).lineHeight) || 0;
    const h = e.offsetHeight;
    delete e.dataset.measure;
    if (needsSmaller(h, lh)) e.dataset.step = '1';
  };
  useLayoutEffect(() => {
    fit();
    const f = field.current;
    const ro = typeof ResizeObserver === 'undefined' || !f ? null : new ResizeObserver(() => fit());
    if (f) ro?.observe(f);
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    fonts?.addEventListener?.('loadingdone', fit);
    return () => {
      ro?.disconnect();
      fonts?.removeEventListener?.('loadingdone', fit);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, idx]);

  // Zeilenwechsel im selben Moment: kurzes Aufsteigen (transform, opacity). Erster Aufbau, anderer Moment und Vorschau: ohne Bewegung.
  useLayoutEffect(() => {
    const el = inner.current;
    const last = seen.current;
    seen.current = { id, idx };
    if (!el || ghost || !last || last.id !== id || last.idx === idx || typeof el.animate !== 'function') return;
    const reduced = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.getAnimations().forEach((a) => a.cancel());
    el.animate(
      reduced ? [{ opacity: CAPS_FROM }, { opacity: 1 }] : [{ opacity: CAPS_FROM, transform: `translate3d(0, ${CAPS_RISE_PX}px, 0)` }, { opacity: 1, transform: 'translate3d(0, 0, 0)' }],
      { duration: reduced ? 150 : CAPS_MS, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
  }, [id, idx, ghost]);

  const T = (t: string) => (ghost ? undefined : t);
  return (
    <div className="pvc" ref={field} data-testid={T('pvc')} data-dir={lineProps(sample).dir} data-empty={idx < 0 ? '' : undefined}>
      <div className="pvc-in" ref={inner}>
        <p className="pvc-row" data-role="prev" aria-hidden="true" {...lineProps(prev)}>{prev}</p>
        <p className="pvc-row" data-role="cur" ref={cur} data-testid={T('caption')} {...lineProps(now)}>
          <span>{now}</span>
        </p>
        <p className="pvc-row" data-role="next" aria-hidden="true" data-testid={T('pvc-next')} {...lineProps(next)}>{next}</p>
      </div>
    </div>
  );
}

export const PhoneVideoCaps = memo(PhoneVideoCapsView);
