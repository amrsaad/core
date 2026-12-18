import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Icon } from '../../components/Icon';
import { AREA_COLOR, AREA_LABEL } from '../../lib/labels';
import { isArabic, type Moment } from '../types';
import { PhoneLyrics } from './PhoneLyrics';
import { PhoneVideoCaps } from './PhoneVideoCaps';
import { cleanText } from '../textfit';
import { FitMemo, cancelDeferredFit, clearAllFitMemos, deferFit, memoKey, sameBox, sigOf, type Box } from './fitMemo';
import { coverSmall } from '../coverSmall';
import { isCoverReady, markCoverReady } from '../coverPreload';

/**
 * Runde 75: Farbwelt je Bereich im Audio-Reiter der Handy-Ansicht. Die Werte stehen in tokens.css (--world-<bereich>-bg und Verwandte), phone.css reicht sie an --w-bg weiter.
 * Hier nur der Grundton für die Statusleisten-Farbe (theme-color), gelesen aus dem festen Wert (nicht aus --w-bg, der beim Wechsel 600 ms überblendet).
 */
const worldBgTable = new Map<string, string>();
const readWorldBg = (area: string): string => (typeof document === 'undefined' ? '' : getComputedStyle(document.documentElement).getPropertyValue(`--world-${area}-bg`).trim());
/** Runde 90: feste Tabelle statt getComputedStyle im Layout-Effekt jedes Kartenwechsels (erzwang Style-Berechnung). Die Werte werden einmal gelesen (im Leerlauf nach dem Start, spätestens beim ersten Aufruf) und gemerkt. */
export const worldBg = (area: string): string => {
  let v = worldBgTable.get(area);
  if (v === undefined) {
    v = readWorldBg(area);
    if (v) worldBgTable.set(area, v);
  }
  return v;
};
if (typeof window !== 'undefined') {
  const warm = () => { for (const a of ['beat', 'brain', 'body', 'recall']) worldBg(a); };
  const ric = (window as unknown as { requestIdleCallback?: (f: () => void) => void }).requestIdleCallback;
  if (ric) ric(warm);
  else window.setTimeout(warm, 1500);
}

/**
 * Runde 75: theme-color. Der Ausgangswert steht genau einmal in meta.dataset.coreBase (nur gesetzt, wenn leer). Farbwelt (Stufe 1) und Abrufkarte (Stufe 2) tragen sich mit einer Marke ein,
 * die höchste Stufe gewinnt. Räumen beide auf, ist die Liste leer: der Ausgangswert kommt zurück und das dataset wird gelöscht (kein Rennen zwischen den beiden Aufräumschritten).
 */
const themeUsers = new Map<symbol, { level: number; color: string }>();
function paintTheme() {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) return;
  if (themeUsers.size === 0) {
    const base = (meta as HTMLElement).dataset.coreBase;
    if (base !== undefined) meta.setAttribute('content', base);
    delete (meta as HTMLElement).dataset.coreBase;
    return;
  }
  if ((meta as HTMLElement).dataset.coreBase === undefined) (meta as HTMLElement).dataset.coreBase = meta.getAttribute('content') ?? '';
  let top: { level: number; color: string } | null = null;
  for (const u of themeUsers.values()) if (!top || u.level >= top.level) top = u;
  if (top) meta.setAttribute('content', top.color);
}
function useThemeUser(level: number, color: () => string, live: boolean, key: string) {
  useLayoutEffect(() => {
    if (!live) return;
    const c = color();
    if (!c) return;
    const id = Symbol('theme');
    themeUsers.set(id, { level, color: c });
    paintTheme();
    return () => {
      themeUsers.delete(id);
      paintTheme();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, key, level]);
}
/** Runde 75: Grundton des Bereichs, nur solange dieser Feed der sichtbare Reiter der App ist (live) */
function useThemeColor(area: string, live: boolean) {
  useThemeUser(1, () => worldBg(area), live, area);
}

/** Runde 78: Text-Reiter, gleicher Eintrag wie in Audio und Video (Stufe 1, Grundton des Bereichs, nur im sichtbaren Reiter der App) */
export function AreaThemeColor({ area, live }: { area: string; live: boolean }) {
  useThemeColor(area, live);
  return null;
}

/** Runde 75: solange die Abrufkarte im Audio-Reiter steht, ist theme-color das Schwarz der Karte */
export function RecallThemeColor() {
  useThemeUser(2, () => getComputedStyle(document.documentElement).getPropertyValue('--world-recall-bg').trim(), true, 'recall');
  return null;
}

/**
 * Runde 45: Inhalt der iPhone-Ansicht zwischen Reiterleiste und Leiste (Audio und Video). Chip, Kanal, Hook, im Audio das Feld mit dem mitlaufenden Text.
 * Reine Anzeige. Die Berührung des Kopfs (Tipp öffnet den Kontext) steuert der Feed über info.
 */

const lineProps = (s: string) => ({ dir: isArabic(s) ? ('rtl' as const) : ('ltr' as const), lang: isArabic(s) ? 'ar' : 'en' });

/**
 * Der Hook wird nie gekürzt (im Audio und Video nur auf die verfügbaren ganzen Zeilen geklemmt, mit Auslassung, wenn auch die kleinste Stufe nicht passt). Er steht in der größten von drei Stufen (28, 24, 21 px im Audio, 32, 28, 24 px im Video), die in den Platz passt.
 * Platz = Höhe des Blocks minus Chip-Zeile, Abstände und der Mindestplatz darunter (reserve). Passt auch die kleinste nicht, bleibt sie und der Platz darunter schrumpft.
 */
/** Runde 91a: Ergebnis der Titelstufe je Moment, Inhalt, Größe und Einstellungen (beim Kartenwechsel nicht neu messen) */
interface HookFit {
  step: number;
  lines: number | null;
}
const hookMemo = new FitMemo<HookFit>();
/** Runde 91a: Größe der Karte, wie der ResizeObserver sie zuletzt gemeldet hat (Vorschau und echte Karte haben dieselbe Fläche) */
let hookKnown: Box | null = null;

function useHookFit(box: RefObject<HTMLElement>, hook: RefObject<HTMLElement>, reserve: number, key: string, fallback = reserve, clamp = false, off = false, extra = '', ghost = false) {
  useLayoutEffect(() => {
    const b = box.current;
    const h = hook.current;
    if (!b || !h) return;
    // Runde 83: aus (Video mit Untertiteln): Stufe und Klemmung weg, die Größe steht in der CSS
    if (off) {
      h.style.removeProperty('--hook-lines');
      delete h.dataset.clamp;
      delete h.dataset.step;
      return;
    }
    let dead = false;
    const apply = (r: HookFit) => {
      h.dataset.step = String(r.step);
      if (r.lines !== null) {
        h.style.setProperty('--hook-lines', String(r.lines));
        h.dataset.clamp = '';
      } else {
        h.style.removeProperty('--hook-lines');
        delete h.dataset.clamp;
      }
    };
    /** die eigentliche Messung (unverändert seit Runde 83): schreibt und liest abwechselnd, darum erzwingt sie Layout */
    const measure = (): HookFit => {
      h.style.removeProperty('--hook-lines');
      delete h.dataset.clamp;
      const cs = getComputedStyle(b);
      const gap = parseFloat(cs.rowGap) || 0;
      const pad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      // Audio (clamp): die Chip-Zeile liegt vor dem Tipp-Umschlag des Hooks, nicht vor dem Hook selbst (sonst fehlen ihre 24 px in der Rechnung)
      const row = (clamp ? h.closest('.ph-hooktap')?.previousElementSibling : h.previousElementSibling) as HTMLElement | null;
      const avail = b.clientHeight - pad - (row?.offsetHeight ?? 0) - gap;
      // Erst mit der Reserve für das Titelbild: die größte Stufe, bei der es Platz hat. Gibt es keine (kleine Karte), gilt die Reserve ohne Bild (das Bild entfällt dann per CSS), der Hook schrumpft nicht umsonst.
      const pick = (r: number): number | null => {
        for (let s = 0; s <= 2; s++) {
          h.dataset.step = String(s);
          if (h.scrollHeight <= avail - r - (clamp ? gap : 0)) return s;
        }
        return null;
      };
      const s = pick(reserve) ?? pick(fallback) ?? 2;
      h.dataset.step = String(s);
      let lines: number | null = null;
      // Runde 50b (nur Audio): passt auch die kleinste Stufe nicht, werden die Hook-Zeilen geklemmt (Auslassung), damit die Karte ihre Mindesthöhe behält und nie die Leiste berührt
      if (clamp) {
        const room = avail - reserve - gap;
        const lhh = parseFloat(getComputedStyle(h).lineHeight) || 0;
        if (lhh && h.scrollHeight > room + 0.5) lines = Math.max(1, Math.floor((room + 0.5) / lhh));
      }
      return { step: s, lines };
    };
    // Schlüssel: Moment, Text, Größe der Karte, Einstellungen. Die Größe kommt aus dem ResizeObserver (kein clientWidth und clientHeight beim Einrasten, beides erzwingt Layout).
    let used: Box | null = null;
    let dirty = false;
    const keyOf = (bx: Box) => memoKey([key, sigOf([h.textContent ?? '']), bx.w, bx.h, reserve, fallback, clamp, extra]);
    const sizeNow = (): Box => hookKnown ?? { w: Math.round(b.clientWidth), h: Math.round(b.clientHeight) };
    const fit = (force = false) => {
      if (dead) return;
      const bx = sizeNow();
      used = bx;
      const hit = force ? undefined : hookMemo.get(keyOf(bx));
      if (hit) return apply(hit);
      // Gemessen wird mit der wirklichen Größe (das Layout steht dann ohnehin an), nie unter einer gemerkten, die veraltet sein könnte
      const real: Box = { w: Math.round(b.clientWidth), h: Math.round(b.clientHeight) };
      // Runde 91a (Auflage des Prüfers): verdeckt (Höhe 0) wird nicht gemessen und nichts gemerkt, die Rückkehr misst einmal nach
      if (real.w === 0 || real.h === 0) {
        dirty = true;
        return;
      }
      used = real;
      hookKnown = real;
      const r = measure();
      hookMemo.set(keyOf(real), r);
      apply(r);
    };
    // Vorschaukarte: gemessen wird im Leerlauf (oder wenn die Vorschau sichtbar wird), nicht im Layout-Effekt des Kartenwechsels
    let waiting = false;
    const run = () => {
      waiting = false;
      fit();
    };
    if (ghost && !hookMemo.get(keyOf(sizeNow()))) {
      waiting = true;
      deferFit(b, run);
    } else fit();
    let seen: Box | null = null;
    const ro =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            const now: Box = { w: Math.round(b.clientWidth), h: Math.round(b.clientHeight) };
            // Runde 91a: verdeckte Fläche (Settings offen, Größe 0): nichts merken und nicht messen. Sonst misst die Rückkehr neu und ändert im Beobachter die Größe beobachteter Flächen (ResizeObserver-Schleife, in WebKit ein Seitenfehler)
            if (now.w === 0 || now.h === 0) return;
            const redo = dirty;
            dirty = false;
            hookKnown = now;
            const first = seen === null;
            const same = sameBox(seen, now);
            seen = now;
            if (waiting) return;
            // Runde 91a: erster Aufruf nach dem Anhängen mit der Größe, mit der schon gemessen oder aus dem Merker gesetzt wurde: nichts zu tun
            if (first && sameBox(used, now) && !redo) return;
            if (same && !first && !redo) return;
            fit();
          });
    ro?.observe(b);
    const again = () => {
      hookMemo.clear();
      fit(true);
    };
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    // Schriften kommen nachgeladen: gemerkte Ergebnisse gelten nicht mehr (Runde 91a: gilt für alle Merker)
    const refit = () => {
      clearAllFitMemos();
      again();
    };
    fonts?.addEventListener?.('loadingdone', refit);
    return () => {
      dead = true;
      cancelDeferredFit(b);
      ro?.disconnect();
      fonts?.removeEventListener?.('loadingdone', refit);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, reserve, off, extra]);
}

export interface PhoneInfoHandlers {
  onPointerDown: (e: React.PointerEvent) => void;
  onPointerMove: (e: React.PointerEvent) => void;
  onPointerCancel: () => void;
}

/** Titelbild des Audio-Moments (Runde 48, ab Runde 49 groß oben in der Karte, ab Runde 50 als Quadrat): Adresse beim Originalanbieter, nur wenn das Feld thumb eine https-Adresse ist */
export const coverUrl = (thumb?: string): string => (thumb && /^https:\/\//i.test(thumb.trim()) ? thumb.trim() : '');

export interface PhoneAudioProps {
  m: Moment;
  /** Runde 75: dieser Feed ist der sichtbare Reiter der App (sonst bleibt theme-color unberührt) */
  live?: boolean;
  speaker: string;
  info: PhoneInfoHandlers;
  onSource?: () => void;
  /** Untertitel sind an (Regel des Moments oder Taste CC) */
  captionsOn: boolean;
  hasCaptions: boolean;
  /** Nummer des aktuellen Cues (kleiner als 0: noch keiner) */
  cueIdx: number;
  /** Ohne Untertitel: der Auszug des Moments */
  fallbackText: string;
  /** Platz unter der Zeile der Rückmeldung ("N notes, send?") */
  notes: boolean;
  /** Diagnose-Zeile "cover: <id> ok|late 600ms|arrived <ms>ms|error|none" (ohne Adresse und Quellenname) */
  onCover?: (line: string) => void;
  /** Runde 83: Vorschau der ankommenden Karte beim Kartenwechsel (siehe GhostCard in MomentFeed). Gleiche Darstellung, aber ohne data-testid, ohne Statusleistenfarbe, ohne Diagnose, nicht bedienbar. */
  ghost?: boolean;
}

/** Ab wann ein Titelbild in der Diagnose als verspätet gilt (ms nach dem Wechsel zum Moment). Das Bild wird trotzdem eingeblendet, sobald es da ist, es gibt keine Zeitgrenze. */
export const COVER_WAIT_MS = 600;
/** Kleinere Bilder (zum Beispiel ein durchsichtiges 1x1) gelten als Fehler */
const COVER_MIN_PX = 16;
type CoverPhase = 'wait' | 'ready' | 'error';

/** Audio: Chip, Kanal, Hook, darunter das Feld mit dem mitlaufenden Text (durchgehende Liste, siehe PhoneLyrics) */
export function PhoneAudio(p: PhoneAudioProps) {
  useThemeColor(p.m.area, p.live !== false && !p.ghost);
  /** Vorschau: keine Test-Kennung (die echte Karte ist die einzige mit data-testid) */
  const T = (id: string) => (p.ghost ? undefined : id);
  // Titelbild nur im aktiven Moment (diese Ansicht steht nur für ihn). Das Quadrat ist immer da (Runde 55, die Karte ist nie leer; Runde 50c: keine Layoutverschiebung):
  // solange kein Bild sichtbar ist (lädt ohne Zeitgrenze, fehlt oder Ladefehler) steht dort das Kopfhörer-Symbol auf der ruhigen Fläche in der Bereichsfarbe, das Bild blendet in 200 ms darüber ein.
  const thumb = coverUrl(p.m.thumb);
  // Runde 61: zuerst die kleine Variante (coverSmall), bei Fehler einmal die Originaladresse
  const small = coverSmall(thumb);
  const [st, setSt] = useState<{ src: string; p: CoverPhase; orig: boolean }>({ src: '', p: 'wait', orig: false });
  // Runde 90: ein vorgeladenes und dekodiertes Bild (Vorschau, Vorladen) steht sofort sichtbar da, ohne Platzhalter und ohne Einblenden
  const phase: CoverPhase = thumb ? (st.src === thumb ? st.p : isCoverReady(small) ? 'ready' : 'wait') : 'error';
  const orig = st.src === thumb && st.orig;
  const src = thumb && phase !== 'error' ? (orig ? thumb : small) : '';
  const ready = !!src && phase === 'ready';
  const img = useRef<HTMLImageElement>(null);
  const t0 = useRef(0);
  const logged = useRef('');
  const note = (id: string, ph: string) => {
    if (logged.current === `${id}|${ph}`) return;
    logged.current = `${id}|${ph}`;
    p.onCover?.(`cover: ${id} ${ph}`);
  };
  // Diagnose: nur das erste Urteil je Moment zählt (ok: kam innerhalb COVER_WAIT_MS, late: kam später oder war nach COVER_WAIT_MS noch nicht da, error: Ladefehler)
  const settled = useRef('');
  const verdictText = useRef('');
  const arrivedFor = useRef('');
  const verdict = (v: string) => {
    if (settled.current === `${p.m.id}|${thumb}`) return;
    settled.current = `${p.m.id}|${thumb}`;
    verdictText.current = v;
    note(p.m.id, v);
  };
  const fail = () => {
    // Kleine Variante gescheitert und anders als das Original: einmal das Original versuchen, noch kein Urteil
    if (!orig && small !== thumb) { setSt({ src: thumb, p: 'wait', orig: true }); return; }
    verdict('error');
    setSt({ src: thumb, p: 'error', orig });
  };
  const judge = (el: HTMLImageElement) => {
    if (!(el.naturalWidth >= COVER_MIN_PX && el.naturalHeight >= COVER_MIN_PX)) return fail();
    setWide(Math.abs(el.naturalWidth / el.naturalHeight - 1) > 0.02 ? (el.getAttribute('src') ?? '') : '');
    const ms = performance.now() - t0.current;
    verdict(ms <= COVER_WAIT_MS ? 'ok' : `late ${COVER_WAIT_MS}ms`);
    // Runde 55: kam das Bild nach dem Urteil "late", steht die Wartezeit in einer zweiten Zeile (ohne Adresse und Quellenname)
    // Runde 63: nur nach einem Urteil "late" und höchstens einmal je Moment (ein erneutes onLoad, zum Beispiel nach CC an und aus, schreibt nichts mehr)
    if (ms > COVER_WAIT_MS && verdictText.current.startsWith('late') && arrivedFor.current !== `${p.m.id}|${thumb}`) {
      arrivedFor.current = `${p.m.id}|${thumb}`;
      note(p.m.id, `arrived ${Math.round(ms)}ms`);
    }
    markCoverReady(el.getAttribute('src') ?? '');
    setSt({ src: thumb, p: 'ready', orig });
  };
  useLayoutEffect(() => {
    if (!thumb) {
      note(p.m.id, 'none');
      return;
    }
    t0.current = performance.now();
    const timer = window.setTimeout(() => verdict(`late ${COVER_WAIT_MS}ms`), COVER_WAIT_MS);
    // Ein Bild aus dem Cache kann geladen sein, bevor der Handler hängt
    const el = img.current;
    if (el?.complete) {
      window.clearTimeout(timer);
      judge(el);
      return;
    }
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [thumb, p.m.id]);
  // Ohne Untertitel zum Anzeigen (CC aus, kein Text): das Bild steht als größtmögliches Quadrat mittig in der Karte
  const fill = !!thumb && (p.hasCaptions ? !p.captionsOn : !p.fallbackText);
  // Ton lädt, Untertitel an, noch keine Zeile fällig: die Fläche unter dem Quadrat bleibt frei, das Quadrat muss auch in kleinen Karten stehen (nie eine leere Karte)
  const idle = p.hasCaptions && p.captionsOn && p.cueIdx < 0;
  // Nicht quadratisches Bild: ganz sichtbar (contain) auf der Quadratfläche statt beschnitten (cover)
  const [wide, setWide] = useState('');
  const cues = p.m.cues ?? [];
  // Runde 57: die Richtung der Zeilenfläche (Zeilenhöhe, Platzbedarf, ob das Quadrat Platz bekommt) folgt der ersten Zeile des Moments und wechselt nicht mit der laufenden Zeile
  const sample = cues[0]?.[1] || p.fallbackText || p.m.hook;
  const head = p.hasCaptions && p.captionsOn;
  const lines =
    !p.hasCaptions && !p.fallbackText ? (
      <div className="ph-lyr-body"><p className="ph-lyric-note">No captions for this moment.</p></div>
    ) : !p.hasCaptions ? (
      <div className="ph-lyr-body">
        <p className="ph-lyric-text" data-testid={T('ph-lyric-text')} {...lineProps(p.fallbackText)}>
          {p.fallbackText}
        </p>
      </div>
    ) : !p.captionsOn ? (
      <div className="ph-lyr-body"><p className="ph-lyric-note">Captions are off. Turn them on in the menu.</p></div>
    ) : (
      <PhoneLyrics key={`l${p.m.id}`} id={p.m.id} cues={cues} idx={p.cueIdx} ghost={p.ghost} />
    );
  // Runde 63: solange Untertitel laufen, steht das Titelbild fest als 40-px-Quadrat in der Zeile mit Chip und Kanal (jeder Moment, jede Hook-Länge, jede Größe), die Karte hat ihre volle Fläche.
  // Sonst (CC aus, kein Text) wie vorher: Quadrat in der Karte (siehe phone.css).
  const art = (
    <div className={head ? 'ph-art ph-art-head' : 'ph-art'} data-testid={T('ph-cover-slot')} data-state={phase} data-where={head ? 'head' : 'card'}>
      <Icon name="headphones" size={head ? '24px' : '40px'} className="ph-art-sym" />
      {/* Runde 89: auch die Vorschau der Nachbarkarte zeigt ihr Titelbild (die kleine Variante ist idx+1 vorgeladen, siehe coverAhead), sonst erschiene es erst beim Einrasten. Kein Diagnose-Eintrag (onCover fehlt). */}
      {src && (
        <img
          key={`c${p.m.id}${orig ? 'o' : ''}`}
          ref={img}
          className="ph-art-img"
          data-testid={T('ph-cover')}
          data-ready={ready ? 'yes' : 'no'}
          data-fit={wide === src ? 'contain' : 'cover'}
          decoding="async"
          referrerPolicy="no-referrer"
          src={src}
          alt=""
          width={128}
          height={128}
          onLoad={(e) => judge(e.currentTarget)}
          onError={fail}
        />
      )}
    </div>
  );
  // Runde 75: Meta-Zeile (Bereich, Kanal, Hook), Zeilenfläche. Der Hook steht in der Meta-Zeile, ohne Untertitel (fill) unter dem großen Titelbild. Er wird nie gekürzt außer auf zwei Zeilen mit Auslassung (CSS).
  const hookEl = (
    <div className="ph-tap ph-hooktap" {...p.info}>
      <h1 className="ph-hook pa-hook" data-testid={T('hook')} dir="auto">
        {cleanText(p.m.hook)}
      </h1>
    </div>
  );
  return (
    <div className="ph-audio" data-world={p.m.area} data-testid={T('ph-audio')} data-ghost={p.ghost ? '' : undefined} data-notes={p.notes ? '' : undefined} style={{ ['--ad' as string]: AREA_COLOR[p.m.area] }}>
      <div className="pa-meta" data-testid={T('pa-meta')} data-fill={fill ? '' : undefined}>
        {head && art}
        <div className="pa-text">
          <div className="ph-tap" data-testid={T('info-tap')} {...p.info}>
            <div className="pa-kicker" data-testid={T('speaker-line')}>
              <span className="pa-area">{AREA_LABEL[p.m.area]}</span>
              <span className="pa-sep" aria-hidden="true"> · </span>
              <span className="ph-speaker" dir="auto">
                {p.speaker}
              </span>
            </div>
          </div>
          {!fill && hookEl}
        </div>
        {p.onSource && (
          <button type="button" className="ph-src" data-testid={T('source')} data-primary={p.ghost ? undefined : 'true'} aria-label="Source" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onClick={p.onSource}>
            <Icon name="arrow-square-out" size="var(--icon)" />
          </button>
        )}
      </div>
      <section className="ph-lyrics" data-testid={T('ph-lyrics')} aria-label="Captions" aria-live="off" data-art={fill ? 'fill' : 'top'} data-head={head ? '' : undefined} data-idle={idle ? '' : undefined} data-dir={lineProps(sample).dir}>
        {!head && art}
        {fill && hookEl}
        {!fill && (
          <span className="ph-idle-sym" data-testid={T('ph-idle-sym')} aria-hidden="true">
            <Icon name="headphones" size="40px" />
          </span>
        )}
        {fill ? null : lines}
      </section>
    </div>
  );
}

export interface PhoneVideoProps {
  m: Moment;
  /** Runde 77: dieser Feed ist der sichtbare Reiter der App (sonst bleibt theme-color unberührt) */
  live?: boolean;
  speaker: string;
  info: PhoneInfoHandlers;
  onSource?: () => void;
  /** Runde 83: Zeilen des Moments (Zeit, Text) und Nummer der aktuellen Zeile (kleiner als 0: noch keine). Die Zeile steht unter dem Titel in einem festen Feld (PhoneVideoCaps). */
  cues: readonly [number, string][];
  cueIdx: number;
  /** Untertitel sind an und der Moment hat welche: der Titel steht dann klein, die Zeilen sind die Hauptsache. Sonst steht der Titel groß wie bisher. */
  captionsOn: boolean;
  /** Tempo; bei etwas anderem als 1 zeigt die Meta-Zeile es an (ganz rechts). Ein Tipp auf die Anzeige schaltet weiter (der Feed erkennt ihn in onUp über data-testid=rate, die Anzeige selbst nimmt keine Zeiger an) */
  rate?: number;
  notes: boolean;
  /** Runde 83: Vorschau der ankommenden Karte beim Kartenwechsel, ohne data-testid, ohne Statusleistenfarbe */
  ghost?: boolean;
}

/**
 * Runde 77: Video im Aufbau des Audio-Reiters. Unter dem randlosen Player Meta-Zeile (Bereich, Kanal, Quelle, Tempo ganz rechts), Titel (Space Grotesk) und Untertitel
 * in der Schrift und den Farben der Farbwelt. Reine Anzeige, die Berührung des Kopfs (Tipp öffnet den Kontext) steuert der Feed über info.
 * Runde 83: mit Untertiteln steht der Titel klein (17 px, höchstens zwei Zeilen) und die gesprochene Zeile ist die Hauptsache (PhoneVideoCaps, festes Feld). Ohne Untertitel
 * bleibt der Titel groß (Stufen 32, 28, 24 px, geklemmt) und füllt die Fläche wie vor Runde 83.
 */
export function PhoneVideo(p: PhoneVideoProps) {
  useThemeColor(p.m.area, p.live !== false && !p.ghost);
  const T = (id: string) => (p.ghost ? undefined : id);
  const box = useRef<HTMLDivElement>(null);
  const hook = useRef<HTMLHeadingElement>(null);
  // Mit Untertiteln keine Größenstufen für den Titel (klein, fest, zwei Zeilen per CSS), ohne wie bisher
  useHookFit(box, hook, 0, p.m.id, 0, true, p.captionsOn, `${p.notes ? 'n' : ''}${p.rate !== undefined && p.rate !== 1 ? 'r' : ''}${p.onSource ? 's' : ''}`, !!p.ghost);
  return (
    <div className="ph-video" ref={box} data-world={p.m.area} data-testid={T('ph-video')} data-ghost={p.ghost ? '' : undefined} data-notes={p.notes ? '' : undefined} data-caps={p.captionsOn ? '' : undefined} style={{ ['--ad' as string]: AREA_COLOR[p.m.area] }}>
      <div className="pv-meta" data-testid={T('pv-meta')}>
        <div className="ph-tap" data-testid={T('info-tap')} {...p.info}>
          <div className="pa-kicker" data-testid={T('speaker-line')}>
            <span className="pa-area">{AREA_LABEL[p.m.area]}</span>
            <span className="pa-sep" aria-hidden="true"> · </span>
            <span className="ph-speaker" dir="auto">
              {p.speaker}
            </span>
          </div>
        </div>
        {p.onSource && (
          <button type="button" className="ph-src" data-testid={T('source')} data-primary={p.ghost ? undefined : 'true'} aria-label="Source" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onClick={p.onSource}>
            <Icon name="arrow-square-out" size="var(--icon)" />
          </button>
        )}
        {p.rate !== undefined && p.rate !== 1 && (
          <span className="pv-rate" data-testid={T('rate')} role="status" aria-label={`Speed ${p.rate}x, tap to change`}>
            {p.rate}x
          </span>
        )}
      </div>
      <div className="ph-tap ph-hooktap" {...p.info}>
        <h1 className="ph-hook pv-hook" data-testid={T('hook')} ref={hook} dir="auto">
          {cleanText(p.m.hook)}
        </h1>
      </div>
      {p.captionsOn ? <PhoneVideoCaps id={p.m.id} cues={p.cues} idx={p.cueIdx} ghost={p.ghost} /> : <div className="ph-cap" />}
    </div>
  );
}
