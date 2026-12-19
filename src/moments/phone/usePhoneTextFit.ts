import { useLayoutEffect, type RefObject } from 'react';
import { PHONE_TEXT_STEPS, phoneFitLine, pickPhoneStep } from '../textfit';

/**
 * Runde 48: Text-Reiter der iPhone-Ansicht, jeder Text auf eine Seite. Ein Messschritt nach dem Layout: Runde 89: vier feste Stufen 0 bis 3 (data-tfit am Textbereich, Größen in phone.css), von groß nach klein gemessen,
 * die erste, bei der der Inhalt ohne Scrollen passt. Passt keine, bleibt Stufe 3 und data-tscroll="yes" (Überschrift bleibt oben stehen, siehe phone.css).
 * Das Ergebnis wird je Moment-ID, Breite und Höhe gemerkt: beim Wischen wird nicht neu gemessen. Neu gemessen wird nur, wenn sich die Fläche ändert oder eine Schrift nachkommt.
 */
const memo = new Map<string, { step: number; scroll: boolean }>();

/** Runde 90: Größe der Textfläche, aus dem ResizeObserver gemerkt. Der Schlüssel des Merkers braucht so beim Einrasten kein clientWidth und clientHeight (beides erzwingt Layout mitten im Kartenwechsel). */
let known: { w: number; h: number } | null = null;
const fitNow = new WeakMap<HTMLElement, () => void>();
/** Runde 90: ein verschobenes Messen (Nachbarkarte) sofort nachholen, zum Beispiel wenn der Finger aufsetzt, bevor der Leerlauf kam */
export function fitPhoneTextNow(el: HTMLElement | null): void {
  if (el) fitNow.get(el)?.();
}
const idle = (f: () => void): (() => void) => {
  const w = window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (n: number) => void };
  if (w.requestIdleCallback) {
    const n = w.requestIdleCallback(f, { timeout: 600 });
    return () => w.cancelIdleCallback?.(n);
  }
  const n = window.setTimeout(f, 300);
  return () => window.clearTimeout(n);
};

/**
 * defer: die Karte steht außerhalb des Bildes (Nachbarkarte beim Wischen). Gemessen wird im Leerlauf, nicht im Layout-Effekt des Kartenwechsels.
 */
export function usePhoneTextFit(box: RefObject<HTMLElement>, enabled: boolean, id: string | undefined, log: (line: string) => void, defer = false) {
  useLayoutEffect(() => {
    const el = box.current;
    if (!enabled || !el || !id) return;
    let dead = false;
    let lastLine = '';
    const apply = (r: { step: number; scroll: boolean }) => {
      el.dataset.tfit = String(r.step);
      el.dataset.tscroll = r.scroll ? 'yes' : 'no';
      const line = phoneFitLine(id, r.step, r.scroll);
      if (line !== lastLine) {
        lastLine = line;
        log(line);
      }
    };
    // Runde 93: bei verdeckter Fläche (Größe 0) wird nicht gemessen und nichts gemerkt. dirty sagt dem Beobachter, dass die Rückkehr einmal messen muss
    let dirty: false | 'fit' | 'force' = false;
    const fit = (force = false) => {
      if (dead) return;
      if (el.clientWidth === 0 || el.clientHeight === 0) {
        dirty = force || dirty === 'force' ? 'force' : 'fit';
        return;
      }
      if (dirty === 'force') force = true;
      dirty = false;
      const key = `${id}|${known ? known.w : Math.round(el.clientWidth)}|${known ? known.h : Math.round(el.clientHeight)}`;
      const hit = force ? undefined : memo.get(key);
      if (hit) return apply(hit);
      const fits: boolean[] = [];
      // Beim Messen scrollt der Bereich nie von selbst: die Höhe des Inhalts ist scrollHeight
      el.dataset.tscroll = 'no';
      for (let s = 0; s < PHONE_TEXT_STEPS; s++) {
        el.dataset.tfit = String(s);
        const ok = el.scrollHeight <= el.clientHeight + 1;
        fits.push(ok);
        if (ok) break;
      }
      while (fits.length < PHONE_TEXT_STEPS) fits.push(false);
      const r = pickPhoneStep(fits);
      if (memo.size > 300) memo.clear();
      memo.set(key, r);
      apply(r);
    };
    // Runde 90b: solange das verschobene Messen einer Nachbarkarte noch aussteht, misst der ResizeObserver nicht selbst (sein erster Aufruf kommt gleich nach dem Anhängen,
    // das Messen darin änderte die Größe schon beobachteter Flächen und WebKit meldete eine ResizeObserver-Schleife als Seitenfehler)
    let pending = false;
    const fitDeferred = () => {
      pending = false;
      fit();
    };
    fitNow.set(el, () => {
      cancelIdle();
      fitDeferred();
    });
    let cancelIdle = () => {};
    if (defer) {
      pending = true;
      cancelIdle = idle(fitDeferred);
    } else fit();
    let seen: { w: number; h: number } | null = null;
    const ro =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            const w = Math.round(el.clientWidth);
            const h = Math.round(el.clientHeight);
            // Runde 93: verdeckte Fläche (Settings offen, Größe 0) nicht messen. Sonst misst die Rückkehr neu und ändert im Beobachter die Größe beobachteter Flächen (ResizeObserver-Schleife, in WebKit ein Seitenfehler)
            if (w === 0 || h === 0) return;
            const changed = !known || known.w !== w || known.h !== h;
            if (changed) known = { w, h };
            const first = seen === null;
            const same = !!seen && seen.w === w && seen.h === h;
            seen = { w, h };
            // Nachbarkarte, Messen steht noch aus: der Leerlauf (oder der aufsetzende Finger) misst
            if (pending) return;
            // Gleiche Größe wie beim letzten Aufruf: nichts zu tun (verhindert, dass das Messen sich über die eigene Fläche selbst wieder auslöst)
            if (same && !first && !dirty) return;
            // Die Größe ändert sich nur bei Drehen oder Fenstergröße: dann gelten alle gemerkten Ergebnisse nicht mehr (Schlüssel enthält die Größe, ohnehin getrennt)
            fit();
          });
    ro?.observe(el);
    // Schriften kommen nachgeladen: gemerkte Ergebnisse gelten dann nicht mehr
    const refit = () => {
      memo.clear();
      fit(true);
    };
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    // Runde 90: nur wenn die Schriften noch laden. Sind sie da, gilt der Merker, und ein Leeren samt Neumessen bei jedem Kartenwechsel (jede neue Karte hängt diesen Haken neu an) kostete bis 40 ms beim Einrasten.
    if (fonts && fonts.status !== 'loaded') fonts.ready.then(refit).catch(() => {});
    fonts?.addEventListener?.('loadingdone', refit);
    return () => {
      dead = true;
      cancelIdle();
      fitNow.delete(el);
      ro?.disconnect();
      fonts?.removeEventListener?.('loadingdone', refit);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, id]);
}
