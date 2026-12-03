import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Icon } from '../../components/Icon';
import { AREA_COLOR, AREA_LABEL } from '../../lib/labels';
import { isArabic, type Moment } from '../types';
import { PhoneLyrics, MASK_PX } from './PhoneLyrics';
import { cleanText } from '../textfit';
import { coverSmall } from '../coverSmall';

/**
 * Runde 45: Inhalt der iPhone-Ansicht zwischen Reiterleiste und Aktionsreihe (Audio und Video). Chip, Kanal, Hook, im Audio das Feld mit dem mitlaufenden Text.
 * Reine Anzeige. Die Berührung des Kopfs (Tipp öffnet den Kontext) steuert der Feed über info.
 */

const lineProps = (s: string) => ({ dir: isArabic(s) ? ('rtl' as const) : ('ltr' as const), lang: isArabic(s) ? 'ar' : 'en' });

/**
 * Der Hook wird nie gekürzt. Er steht in der größten von drei Stufen (28, 24, 21 px im Audio, 24, 21, 18 px im Video), die in den Platz passt.
 * Platz = Höhe des Blocks minus Chip-Zeile, Abstände und der Mindestplatz darunter (reserve). Passt auch die kleinste nicht, bleibt sie und der Platz darunter schrumpft.
 */
function useHookFit(box: RefObject<HTMLElement>, hook: RefObject<HTMLElement>, reserve: number, key: string, fallback = reserve, clamp = false) {
  useLayoutEffect(() => {
    const b = box.current;
    const h = hook.current;
    if (!b || !h) return;
    const fit = () => {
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
      // Runde 50b (nur Audio): passt auch die kleinste Stufe nicht, werden die Hook-Zeilen geklemmt (Auslassung), damit die Karte ihre Mindesthöhe behält und nie die Aktionsreihe berührt
      if (clamp) {
        const room = avail - reserve - gap;
        const lhh = parseFloat(getComputedStyle(h).lineHeight) || 0;
        if (lhh && h.scrollHeight > room + 0.5) {
          h.style.setProperty('--hook-lines', String(Math.max(1, Math.floor((room + 0.5) / lhh))));
          h.dataset.clamp = '';
        }
      }
    };
    fit();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    ro?.observe(b);
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    fonts?.addEventListener?.('loadingdone', fit);
    return () => {
      ro?.disconnect();
      fonts?.removeEventListener?.('loadingdone', fit);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, reserve]);
}

export interface PhoneInfoHandlers {
  onPointerDown: (e: React.PointerEvent) => void;
  onPointerMove: (e: React.PointerEvent) => void;
  onPointerCancel: () => void;
}

/** Titelbild des Audio-Moments (Runde 48, ab Runde 49 groß oben in der Karte, ab Runde 50 als Quadrat): Adresse beim Originalanbieter, nur wenn das Feld thumb eine https-Adresse ist */
export const coverUrl = (thumb?: string): string => (thumb && /^https:\/\//i.test(thumb.trim()) ? thumb.trim() : '');

/** cover (Runde 63): Titelbild als 40-px-Quadrat in der Zeile mit Chip und Kanal, vor dem Öffnen-Symbol (nur Audio, wenn die Karte kein 56-px-Quadrat samt zwei Untertitelzeilen aufnimmt) */
export function PhoneInfo({ m, speaker, info, onSource, hookRef, cover }: { m: Moment; speaker: string; info: PhoneInfoHandlers; onSource?: () => void; hookRef: RefObject<HTMLHeadingElement>; cover?: ReactNode }) {
  return (
    <>
      <div className="ph-chiprow">
        <div className="ph-tap" data-testid="info-tap" {...info}>
          <div className="ph-chips" data-testid="speaker-line" style={{ ['--ad' as string]: AREA_COLOR[m.area] }}>
            <span className="ph-chip">
              <i aria-hidden="true" />
              {AREA_LABEL[m.area]}
            </span>
            <span className="ph-speaker" dir="auto">
              {speaker}
            </span>
          </div>
        </div>
        {cover}
        {onSource && (
          <button type="button" className="ph-src" data-testid="source" data-primary="true" aria-label="Source" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onClick={onSource}>
            <Icon name="arrow-square-out" size="var(--icon)" />
          </button>
        )}
      </div>
      <div className="ph-tap ph-hooktap" {...info}>
        <h1 className="ph-hook" data-testid="hook" ref={hookRef} dir="auto">
          {cleanText(m.hook)}
        </h1>
      </div>
    </>
  );
}

export interface PhoneAudioProps {
  m: Moment;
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
}

/** Ab wann ein Titelbild in der Diagnose als verspätet gilt (ms nach dem Wechsel zum Moment). Das Bild wird trotzdem eingeblendet, sobald es da ist, es gibt keine Zeitgrenze. */
export const COVER_WAIT_MS = 600;
/** Kleinere Bilder (zum Beispiel ein durchsichtiges 1x1) gelten als Fehler */
const COVER_MIN_PX = 16;
type CoverPhase = 'wait' | 'ready' | 'error';
/** Runde 63: Kantenlänge des Titelbilds in der Karte (phone.css) und Zeilenhöhen der Untertitel (lateinisch 30 px, arabisch 46 px) */
const ART_PX = 56;
const ROW_LH = 30;
const ROW_LH_AR = 46;

/** Audio: Chip, Kanal, Hook, darunter das Feld mit dem mitlaufenden Text (durchgehende Liste, siehe PhoneLyrics) */
export function PhoneAudio(p: PhoneAudioProps) {
  const box = useRef<HTMLDivElement>(null);
  const hook = useRef<HTMLHeadingElement>(null);
  // Titelbild nur im aktiven Moment (diese Ansicht steht nur für ihn). Das Quadrat ist immer da (Runde 55, die Karte ist nie leer; Runde 50c: keine Layoutverschiebung):
  // solange kein Bild sichtbar ist (lädt ohne Zeitgrenze, fehlt oder Ladefehler) steht dort das Kopfhörer-Symbol auf der ruhigen Fläche in der Bereichsfarbe, das Bild blendet in 200 ms darüber ein.
  const thumb = coverUrl(p.m.thumb);
  // Runde 61: zuerst die kleine Variante (coverSmall), bei Fehler einmal die Originaladresse
  const small = coverSmall(thumb);
  const [st, setSt] = useState<{ src: string; p: CoverPhase; orig: boolean }>({ src: '', p: 'wait', orig: false });
  const phase: CoverPhase = thumb ? (st.src === thumb ? st.p : 'wait') : 'error';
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
  const verdict = (v: string) => {
    if (settled.current === `${p.m.id}|${thumb}`) return;
    settled.current = `${p.m.id}|${thumb}`;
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
    if (ms > COVER_WAIT_MS) note(p.m.id, `arrived ${Math.round(ms)}ms`);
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
  // Reserve unter dem Hook: wie ohne Bild. Der Hook wird wegen des Bildes nicht kleiner (Runde 50, gemessen): das Bild nimmt nur Platz, der übrig ist, und entfällt sonst.
  const cues = p.m.cues ?? [];
  // Runde 57: die Richtung der Karte (Zeilenhöhe, Platzbedarf, ob das Quadrat Platz bekommt) folgt der ersten Zeile des Moments und wechselt nicht mit der laufenden Zeile
  const sample = cues[0]?.[1] || p.fallbackText || p.m.hook;
  // Mindesthöhe der Karte ohne Bild: drei Zeilen der aktuellen Zeile samt Innenabstand und Rand (arabisch höhere Zeilen)
  useHookFit(box, hook, lineProps(sample).dir === 'rtl' ? 180 : 132, p.m.id, undefined, true);
  // Runde 63: bei Untertiteln steht das Titelbild immer da. Zuerst als 56-px-Quadrat in der Kopfzeile der Karte (siehe phone.css). Reicht die Karte dafür nicht (Innenabstand, Quadrat, Abstand, dazu zwei Untertitelzeilen
  // und die Ausblendung unten), sitzt es als 40-px-Quadrat in der Zeile mit Chip und Kanal. Die Kartenhöhe hängt nicht vom Quadrat ab (die Karte füllt den Rest), die Entscheidung kippt also nicht hin und her.
  // Sie hängt nur von Kartenhöhe und Richtung ab, nicht von der laufenden Zeile (Runde 57: Richtung folgt der ersten Zeile).
  const card = useRef<HTMLElement>(null);
  const [inHead, setInHead] = useState(false);
  const rtl = lineProps(sample).dir === 'rtl';
  const head = inHead && !fill;
  useLayoutEffect(() => {
    const c = card.current;
    if (!c || fill) return;
    const decide = () => {
      const cs = getComputedStyle(c);
      const room = c.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0) - ART_PX - (parseFloat(cs.rowGap) || 0);
      setInHead(room < 2 * (rtl ? ROW_LH_AR : ROW_LH) + MASK_PX);
    };
    decide();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(decide);
    ro?.observe(c);
    return () => ro?.disconnect();
  }, [fill, rtl, p.m.id]);
  const lines =
    !p.hasCaptions && !p.fallbackText ? (
      <div className="ph-lyr-body"><p className="ph-lyric-note">No captions for this moment.</p></div>
    ) : !p.hasCaptions ? (
      <div className="ph-lyr-body">
        <p className="ph-lyric-text" data-testid="ph-lyric-text" {...lineProps(p.fallbackText)}>
          {p.fallbackText}
        </p>
      </div>
    ) : !p.captionsOn ? (
      <div className="ph-lyr-body"><p className="ph-lyric-note">Captions are off. Tap CC to show them.</p></div>
    ) : (
      <PhoneLyrics key={`l${p.m.id}`} id={p.m.id} cues={cues} idx={p.cueIdx} />
    );
  const art = (
    <div className={head ? 'ph-art ph-art-head' : 'ph-art'} data-testid="ph-cover-slot" data-state={phase} data-where={head ? 'head' : 'card'}>
      <Icon name="headphones" size={head ? '22px' : '28px'} className="ph-art-sym" />
      {src && (
        <img
          key={`c${p.m.id}${orig ? 'o' : ''}`}
          ref={img}
          className="ph-art-img"
          data-testid="ph-cover"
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
  return (
    <div className="ph-audio" ref={box} data-testid="ph-audio" data-notes={p.notes ? '' : undefined} style={{ ['--ad' as string]: AREA_COLOR[p.m.area] }}>
      <PhoneInfo m={p.m} speaker={p.speaker} info={p.info} onSource={p.onSource} hookRef={hook} cover={head ? art : undefined} />
      <section className="ph-lyrics" ref={card} data-testid="ph-lyrics" aria-label="Captions" aria-live="off" data-art={fill ? 'fill' : 'top'} data-idle={idle ? '' : undefined} data-dir={lineProps(sample).dir}>
        {!head && art}
        {fill ? null : lines}
      </section>
    </div>
  );
}

export interface PhoneVideoProps {
  m: Moment;
  speaker: string;
  info: PhoneInfoHandlers;
  onSource?: () => void;
  /** Untertitel im Bild wie bisher (Element des Feeds, data-testid=caption) */
  caption: ReactNode;
  notes: boolean;
}

/** Video: unter dem randlosen Player Chip, Kanal, Hook (höchstens drei Zeilen in der größten passenden Stufe) und die Untertitel */
export function PhoneVideo(p: PhoneVideoProps) {
  const box = useRef<HTMLDivElement>(null);
  const hook = useRef<HTMLHeadingElement>(null);
  useHookFit(box, hook, 64, p.m.id);
  return (
    <div className="ph-video" ref={box} data-testid="ph-video" data-notes={p.notes ? '' : undefined} style={{ ['--ad' as string]: AREA_COLOR[p.m.area] }}>
      <PhoneInfo m={p.m} speaker={p.speaker} info={p.info} onSource={p.onSource} hookRef={hook} />
      <div className="ph-cap">{p.caption}</div>
    </div>
  );
}
