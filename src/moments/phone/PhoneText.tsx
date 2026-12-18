import { useLayoutEffect, useRef, type RefObject } from 'react';
import { AREA_LABEL } from '../../lib/labels';
import type { Moment } from '../types';
import { cleanText } from '../textfit';

/**
 * Runde 78: Kopf des Lesetexts der iPhone-Ansicht (Text-Reiter) im Aufbau von Audio und Video: Meta-Zeile "Bereich · Kanal" (gleiche Klassen wie dort), darunter der Titel in der Leseschrift.
 * Die Maße stehen in phone.css.
 */
export function PhoneTextHead({ m, speaker, ghost }: { m: Moment; speaker: string; ghost?: boolean }) {
  return (
    <header className="ptx-head" data-testid={ghost ? undefined : 'ph-textmeta'}>
      <div className="pa-kicker" data-testid={ghost ? undefined : 'speaker-line'}>
        <span className="pa-area">{AREA_LABEL[m.area]}</span>
        <span className="pa-sep" aria-hidden="true"> · </span>
        <span className="ph-speaker" dir="auto">
          {speaker}
        </span>
      </div>
      <h1 className="ptx-hook" data-testid={ghost ? undefined : 'hook'} dir="auto">
        {cleanText(m.hook)}
      </h1>
    </header>
  );
}

/**
 * Runde 78: Lesefortschritt am rechten Rand des Textfelds: Strich 3 px, 14 px vom Rand, über die Höhe des Textfelds. Er zeigt den Scrollstand des Textes (derselbe Wert, an dem die Gelesen-Zählung hängt,
 * scrollTop gegen scrollHeight). Einen anderen messbaren Fortschritt gibt es im Text-Reiter nicht (keine Lesezeit): passt der Text auf einen Bildschirm (kein Scrollen), steht der Strich nicht da (data-show).
 * Lage und Höhe wie das Textfeld (phone.css, gleiche Ränder). Reine Anzeige, hört nur auf das Textfeld (scroll, Größe, Stufenwechsel), keine eigene Logik für Gesten.
 */
export function PhoneTextProgress({ box, id }: { box: RefObject<HTMLElement>; id: string }) {
  const track = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    const t = track.current;
    const f = fill.current;
    if (!el || !t || !f) return;
    const upd = () => {
      // Runde 90: ein Text ohne Scrollen braucht keine Messung (scrollHeight und clientHeight erzwängen Layout mitten im Kartenwechsel)
      if (el.dataset.tscroll !== 'yes') {
        t.dataset.show = 'no';
        f.style.transform = 'scaleY(0)';
        t.setAttribute('aria-valuenow', '0');
        return;
      }
      const max = el.scrollHeight - el.clientHeight;
      const scrolls = el.dataset.tscroll === 'yes' && max > 1;
      t.dataset.show = scrolls ? 'yes' : 'no';
      const frac = scrolls ? Math.min(1, Math.max(0, el.scrollTop / max)) : 0;
      f.style.transform = `scaleY(${frac.toFixed(4)})`;
      t.setAttribute('aria-valuenow', String(Math.round(frac * 100)));
    };
    // Runde 91a: beim Anhängen (Kartenwechsel) nicht messen: Stufe und Scroll-Zustand sind noch die des vorigen Textes und usePhoneTextFit setzt sie erst danach.
    // Ein Messen hier erzwänge Layout und gleich darauf noch einmal (neue Stufe). Der Strich steht zunächst aus, die Messung kommt im nächsten Bild, vor dem Zeichnen.
    t.dataset.show = 'no';
    f.style.transform = 'scaleY(0)';
    t.setAttribute('aria-valuenow', '0');
    const first = window.requestAnimationFrame(upd);
    el.addEventListener('scroll', upd, { passive: true });
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(upd);
    ro?.observe(el);
    for (const c of el.children) ro?.observe(c);
    // die Stufe (data-tfit, data-tscroll) setzt usePhoneTextFit nach dem Messen
    const mo = typeof MutationObserver === 'undefined' ? null : new MutationObserver(upd);
    mo?.observe(el, { attributes: true, attributeFilter: ['data-tscroll', 'data-tfit'] });
    return () => {
      window.cancelAnimationFrame(first);
      el.removeEventListener('scroll', upd);
      ro?.disconnect();
      mo?.disconnect();
    };
  }, [box, id]);
  return (
    <div ref={track} className="ptx-prog" data-testid="ph-textprog" data-show="no" role="progressbar" aria-label="Reading progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={0}>
      <div ref={fill} className="ptx-prog-fill" data-testid="ph-textprog-fill" />
    </div>
  );
}

/** Runde 50: Fuß des Takeaway-Textes am Handy. Metazeile (Herkunft und Nummer, einmal) und der Absatz "Apply today" (einmal, Runde 78 ohne Karte). Gleiche Abstände wie der Rest der Seite (--fgap aus phone.css). */
export function PhoneTextFoot({ meta, apply, area, ghost }: { meta: string; apply: string; area: Moment['area']; ghost?: boolean }) {
  if (!meta && !apply) return null;
  return (
    <>
      {meta && (
        <p className="dtx-origin ptx-meta" data-testid={ghost ? undefined : 'ph-origin'} dir="auto">
          {cleanText(meta)}
        </p>
      )}
      {apply && (
        <section className="dtx-apply" data-testid={ghost ? undefined : 'ph-apply'} data-area={area}>
          <h2>Apply today</h2>
          <p dir="auto">{cleanText(apply)}</p>
        </section>
      )}
    </>
  );
}
