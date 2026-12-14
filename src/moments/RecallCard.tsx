import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { AREA_COLOR, AREA_LABEL } from '../lib/labels';
import { Icon } from '../components/Icon';
import { recallTag, shuffleOrder } from './recall';
import { formOf } from './form';
import { isArabic, thumbOf, type Moment } from './types';
import { sourceLine } from './source';
import { FIT_LEVELS, RECALL_TOP_MIN, RECALL_TOP_MIN_DONE, pickRecallFit, recallSwipe, recallTop, recallTopDone } from './recallfit';
import { cleanText, textParagraphs } from './textfit';

/** Bezug oben auf der Abrufkarte (Issue 42): Hook und Quelle des Ursprungs-Moments, Sprache und Richtung folgen dem Moment */
export function originOf(m: Moment): { hook: string; dir: 'rtl' | 'ltr'; source: string } {
  const src = sourceLine(m);
  return { hook: cleanText(m.hook), dir: isArabic(m.hook) ? 'rtl' : 'ltr', source: src ? `${src.prefix}${src.text}` : '' };
}

/** Kennzeichnungszeile: macht klar, dass die Karte eine Wiederholungsfrage zu früher Gelesenem ist */
export function RecallTag({ review, day, dir, form }: { review: boolean; day?: string | null; dir?: 'rtl' | 'ltr'; form?: 'text' | 'video' | 'audio' }) {
  return <div className="recall-tag" data-testid="recall-tag" dir={dir} lang="en">{recallTag(review, day, form)}</div>;
}

/** Hook des Ursprungs-Moments (Desktop-Panel). Auf dem Handy erscheint er nicht (nach der Antwort steht nur die Erklärung). */
export function RecallHook({ text, dir, className, as: Tag = 'p' }: { text: string; dir: string; className: string; as?: 'p' | 'h2' }) {
  return <Tag className={className} dir={dir} data-recall-hook="">{text}</Tag>;
}

/** Knopf "Show text". Der Ursprungstext öffnet als Überlagerung über der Abrufseite (eigener scrollbarer Bereich mit "Close"), nie im Fluss. Tipp und Wisch bleiben im Bereich. */
export function RecallTextPeek({ text, dir, flow, keepSingle }: { text: string; dir: 'rtl' | 'ltr'; /** Runde 83 (Handy-Ansicht): Fließtext statt eines Satzes je Zeile (textParagraphs), bei Takeaways (keepSingle) ist jeder Umbruch ein Absatz */ flow?: boolean; keepSingle?: boolean }) {
  const [open, setOpen] = useState(false);
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return (
    <div className="recall-peek" onPointerDown={stop} onPointerUp={stop} onTouchStart={stop} onTouchEnd={stop}>
      <button type="button" className="recall-showtext" data-testid="recall-showtext" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {open ? 'Hide text' : 'Show text'}
      </button>
      {open && (
        <div className="recall-peekov" data-testid="recall-peekov" role="dialog" aria-label="Text">
          <div className="recall-peekhead">
            <button type="button" className="recall-peekclose" data-testid="recall-peekclose" lang="en" onClick={() => setOpen(false)}>
              Close
            </button>
          </div>
          <div className={flow ? 'recall-peektext recall-peekflow' : 'recall-peektext'} data-testid="recall-peektext" dir={dir} lang={dir === 'rtl' ? 'ar' : 'en'} tabIndex={0}>
            {flow ? textParagraphs(text, !!keepSingle).map((pp, k) => <p key={k}>{pp}</p>) : text}
          </div>
        </div>
      )}
    </div>
  );
}

/** Höhe des Blocks (oberste Oberkante bis unterste Unterkante der Kinder im Fluss) */
function blockBox(root: HTMLElement): { top: number; bottom: number } {
  let top = Infinity;
  let bottom = -Infinity;
  for (const el of Array.from(root.children) as HTMLElement[]) {
    const c = getComputedStyle(el);
    if (c.display === 'none' || c.position === 'absolute' || c.position === 'fixed') continue;
    const r = el.getBoundingClientRect();
    top = Math.min(top, r.top);
    bottom = Math.max(bottom, r.bottom);
  }
  return bottom > top ? { top, bottom } : { top: 0, bottom: 0 };
}

/** Höhe des Blocks nach der Antwort, auch vor der Antwort: Unterkante der letzten Antwort, dann Erklärung, Hook und "Next" aus der unsichtbaren Messkopie (.recall-probe, aus dem Fluss, ohne Höhe) */
function doneHeight(root: HTMLElement, askBox: { top: number; bottom: number }): number {
  const probe = root.querySelector<HTMLElement>('.recall-probe');
  if (!probe) return askBox.bottom - askBox.top;
  const optBox = root.querySelector<HTMLElement>('.recall-options');
  const lastOpt = optBox ? optBox.getBoundingClientRect().bottom : askBox.bottom;
  let h = lastOpt - askBox.top;
  for (const el of Array.from(probe.children) as HTMLElement[]) h += parseFloat(getComputedStyle(el).marginTop) + el.getBoundingClientRect().height;
  return h;
}

/**
 * Stufe wählen: jede Stufe setzen, Block vor und nach der Antwort messen, die kleinste nehmen, bei der beide in die Fläche passen (ab from).
 * Setzt außerdem die Oberkante des Blocks (--rc-top an der Seite): beim ersten Anzeigen 40 Prozent des freien Platzes, nach der Antwort unverändert, nur so weit nach oben, wie nötig.
 * top ist die beim ersten Anzeigen gemessene Oberkante (null: erstes Anzeigen).
 */
export function fitRoot(root: HTMLElement, answered = false, from = 0, top: number | null = null): { level: number; top: number } {
  const ask: number[] = [];
  const done: number[] = [];
  const head: number[] = [];
  const cs = getComputedStyle(root);
  const room = root.clientHeight - parseFloat(cs.paddingBottom);
  const phone = !!root.closest('.vfeed[data-phone]');
  const rec = root.querySelector<HTMLElement>('.recall');
  // Handy (Runde 67): Kopfzeile fest oben, Frage und Antworten als Block senkrecht mittig im freien Bereich darunter (--rc-mt am Block). Gemessen wird mit mt 0.
  if (phone) root.style.setProperty('--rc-mt', '0px');
  for (let lv = 0; lv < FIT_LEVELS; lv++) {
    root.dataset.fit = String(lv);
    const box = blockBox(root);
    ask.push(box.bottom - box.top);
    done.push(doneHeight(root, box));
    head.push(phone && rec ? Math.max(0, rec.getBoundingClientRect().top - box.top) : 0);
  }
  // Nach der Antwort zählt nur noch der Block nach der Antwort (die Oberkante ist schon festgelegt), samt 8 px Mindestabstand oben
  // Handy: die Seite hat 16 px Rand oben (24 pt unter der Reiterleiste, wie der Chip der anderen Reiter), der Block nach der Antwort braucht dann 16 statt 8 px oben.
  const level = pickRecallFit(answered ? [] : ask, phone ? done.map((d) => d + RECALL_TOP_MIN - RECALL_TOP_MIN_DONE) : done, room, from);
  root.dataset.fit = String(level);
  if (answered) root.setAttribute('data-answered', '');
  if (phone) {
    // Freier Bereich unter der Kopfzeile, Block mittig. Nach der Antwort bleibt er stehen und rückt nur so weit nach oben, wie der längere Block es braucht.
    const areaH = room - RECALL_TOP_MIN - head[level];
    const mt0 = Math.round(Math.max(0, (areaH - (ask[level] - head[level])) / 2));
    const mt = answered ? recallTopDone(top ?? mt0, areaH, done[level] - head[level]) : mt0;
    root.style.setProperty('--rc-top', `${RECALL_TOP_MIN}px`);
    root.style.setProperty('--rc-mt', `${mt}px`);
    // Vor der Antwort gilt immer der frisch gemessene Wert (Schrift geladen, Größe geändert), nach der Antwort der zuletzt vor der Antwort gemessene
    return { level, top: answered ? top ?? mt0 : mt0 };
  }
  const t0 = answered && top !== null ? top : recallTop(room, ask[level]);
  const t = answered ? recallTopDone(t0, room, done[level]) : t0;
  root.style.setProperty('--rc-top', `${t}px`);
  return { level, top: t0 };
}

/** Wahl "Don't know" unter den Antworten (B3, Runde 67) */
export const DONT_KNOW = -1;

/** Steuerung von außen, nur im Desktop-Modus: Antwort nach angezeigter Stelle (0 bis 2) wählen */
export interface RecallCtl {
  pick: (shown: number) => void;
}

/**
 * Abrufkarte: Cover, Sprecher und Bereich, darunter die Frage, darunter die drei Antworten in zufälliger Reihenfolge.
 * Erst nach dem Tipp: richtige Antwort grün, falsch gewählte rot, dann recall.why und "Next".
 * Die Wertung zählt beim Tipp. Arabisch läuft rechtsläufig.
 * Runde 28: auf dem Handy (alle drei Reiter) kein Kasten. Die Seite unter der Reiterleiste trägt einen Block: Kennzeile, Bereich, Quelle, Frage, Antworten, "Skip".
 * Der Hook steht erst nach der Antwort, unter der Erklärung. Der Block sitzt 40 zu 60 über der Mitte, seine Oberkante wird beim ersten Anzeigen gemessen und bleibt nach der Antwort stehen.
 * Die Stufe (recallfit.ts, data-fit) wird so gewählt, dass der Block vor und nach der Antwort passt. Nichts scrollt.
 * Weiter geht es vor der Antwort nur über "Skip" (ohne Wertung), nach der Antwort über "Next" oder einen Wisch nach oben.
 */
export function RecallCard({ m, review, read, rng, onAnswer, onClose, onSkip, onDiag, keys, ctl, origin = true, noImg = false }: { m: Moment; noImg?: boolean; review: boolean; read?: string | null; origin?: boolean; rng: () => number; onAnswer: (got: boolean) => void; onClose: () => void; onSkip?: () => void; onDiag?: (line: string) => void; keys?: boolean; ctl?: MutableRefObject<RecallCtl | null> }) {
  const r = m.recall!;
  const order = useMemo(() => shuffleOrder(r.options.length, rng), [m.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [chosen, setChosen] = useState<number | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const y = useRef<number | null>(0);
  const blocked = useRef(false);
  const level = useRef<number | null>(null);
  const floor = useRef(0);
  const top0 = useRef<number | null>(null);
  const diagRef = useRef(onDiag);
  diagRef.current = onDiag;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const speaker = m.channel.replace(/^(.*?)\s*\((.+)\)$/, '$1 · $2');
  const ar = isArabic(r.question);
  const dir = ar ? 'rtl' : 'ltr';
  const answered = chosen !== null;
  /** i = Index in options, DONT_KNOW = "Don't know": zählt als nicht gewusst (wie eine falsche Antwort), zeigt die richtige Antwort */
  const pick = (i: number) => {
    if (chosen !== null) return;
    setChosen(i);
    if (i === DONT_KNOW) diagRef.current?.(`recall: dontknow ${m.id}`);
    onAnswer(i === r.correct);
  };
  useEffect(() => {
    if (!ctl) return;
    ctl.current = { pick: (shown) => order[shown] !== undefined && pick(order[shown]) };
    return () => {
      ctl.current = null;
    };
  });
  // Stufe messen, bevor etwas gezeichnet wird: beim Öffnen, nach der Antwort, bei jeder Größenänderung (Leisten von Safari, Drehen, Schrift geladen). Desktop (keys) hat Platz im Panel.
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card || keys) return;
    const root = (card.closest('.vrecall-page') as HTMLElement | null) ?? card;
    const fit = () => {
      const res = fitRoot(root, answered, answered ? floor.current : 0, top0.current);
      const lv = res.level;
      if (!answered) top0.current = res.top;
      if (level.current === null) diagRef.current?.(`recall: shown ${m.id} fit=${lv} h=${window.innerHeight}`);
      else if (lv !== level.current) diagRef.current?.(`recall: refit ${m.id} fit=${lv} h=${window.innerHeight}`);
      level.current = lv;
      if (!answered) floor.current = lv;
    };
    fit();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => fit()) : null;
    ro?.observe(root);
    let live = true;
    void document.fonts?.ready.then(() => live && fit());
    return () => {
      live = false;
      ro?.disconnect();
    };
  }, [answered, keys, m.id]);
  // Runde 51b: Wisch auf der ganzen Seite (nicht nur auf dem Block). Ist die Seite scrollbar und steht nicht am Ende, scrollt ein Wisch nur und schließt nie.
  // Geschlossen wird nur, wenn beim Aufsetzen nichts zu scrollen war oder die Seite schon am Ende stand. Vor der Antwort bleibt jeder Wisch gesperrt.
  const answeredRef = useRef(answered);
  answeredRef.current = answered;
  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const page = (card.closest('.vrecall-page') as HTMLElement | null) ?? card;
    let canScroll = false;
    const down = (e: TouchEvent) => {
      if ((e.target as Element | null)?.closest?.('.recall-peek, .recall-peekov')) { y.current = null; return; }
      y.current = e.touches[0].clientY;
      canScroll = page.scrollHeight - page.clientHeight > 2 && page.scrollTop + page.clientHeight < page.scrollHeight - 2;
    };
    const up = (e: TouchEvent) => {
      if (y.current === null) return;
      const dy = e.changedTouches[0].clientY - y.current;
      y.current = null;
      if (canScroll && answeredRef.current) return;
      const v = recallSwipe(answeredRef.current, dy);
      if (v === 'close') onCloseRef.current();
      else if (v === 'blocked' && !blocked.current) {
        blocked.current = true;
        diagRef.current?.(`recall: swipe blocked ${m.id}`);
      }
    };
    const scr = () => { if (page.scrollTop > 0) page.setAttribute('data-scrolled', ''); else page.removeAttribute('data-scrolled'); };
    page.addEventListener('touchstart', down, { passive: true });
    page.addEventListener('touchend', up, { passive: true });
    page.addEventListener('scroll', scr, { passive: true });
    return () => {
      page.removeEventListener('touchstart', down);
      page.removeEventListener('touchend', up);
      page.removeEventListener('scroll', scr);
      page.removeAttribute('data-scrolled');
    };
  }, [m.id]);
  return (
    <div
      ref={cardRef}
      className="recall no-callout"
      data-testid="recall-card"
      dir={dir}
      lang={ar ? 'ar' : 'en'}
      style={{ ['--area' as string]: AREA_COLOR[m.area] }}
      onPointerDown={stop}
      onPointerUp={stop}
    >
      <div className="recall-source">
        {!noImg && <img src={thumbOf(m)} alt="" draggable={false} />}
        <div>
          <div className="recall-area" style={{ color: AREA_COLOR[m.area] }}>{AREA_LABEL[m.area]}</div>
          <div className="recall-speaker">{speaker}{review ? ' · again' : ''}</div>
        </div>
      </div>
      {origin && <RecallTag review={review} day={read} form={formOf(m)} dir={dir} />}
      {origin && (
        <div className="recall-origin" data-testid="recall-hook">
          <RecallHook className="recall-hook" dir={originOf(m).dir} text={originOf(m).hook} />
          {originOf(m).source && <p className="recall-hooksrc" dir="auto">{originOf(m).source}</p>}
        </div>
      )}
      <h2 className="recall-q" data-testid="recall-question">{cleanText(r.question)}</h2>
      <div className="recall-options">
        {order.map((i, shown) => {
          const state = chosen === null ? '' : i === r.correct ? 'right' : i === chosen ? 'wrong' : 'rest';
          return (
            <button key={i} className={`recall-option ${state}`} data-testid="recall-option" data-correct={i === r.correct ? '1' : '0'} data-state={state} disabled={chosen !== null && state === 'rest' ? true : undefined} aria-pressed={chosen === i} onClick={() => pick(i)}>
              <span>{cleanText(r.options[i])}</span>
              {/* Runde 24: jede Option hält den Platz des Hakens frei, damit der Text nach der Antwort nicht anders umbricht und die Antworten nicht springen */}
              {state === 'right' ? <Icon name="check" size="var(--icon-sm)" /> : state === 'wrong' ? <Icon name="x" size="var(--icon-sm)" /> : !keys && <span className="recall-tick" aria-hidden="true" />}
              {keys && <kbd className="recall-key" aria-hidden="true">{shown + 1}</kbd>}
            </button>
          );
        })}
        {/* B3: vierte, zurückgenommene Wahl. Zählt als nicht gewusst, zeigt die richtige Antwort. */}
        <button type="button" className={`recall-dontknow${chosen === DONT_KNOW ? ' picked' : ''}`} data-testid="recall-dontknow" data-state={chosen === null ? '' : chosen === DONT_KNOW ? 'picked' : 'rest'} lang="en" aria-pressed={chosen === DONT_KNOW} disabled={chosen !== null && chosen !== DONT_KNOW ? true : undefined} onClick={() => pick(DONT_KNOW)}>
          {"Don't know"}
        </button>
      </div>
      {/* Runde 28: kein Platzhalter im Fluss. Die Messkopie hat keine Höhe und liegt nicht im Fluss, sie dient nur der Stufenwahl (Erklärung und "Next" nach der Antwort). */}
      {chosen === null && !keys && (
        <div className="recall-probe" aria-hidden="true">
          <p className="recall-why">{cleanText(r.why)}</p>
          <div className="recall-primary">Next</div>
        </div>
      )}
      {chosen === null && !keys && onSkip && (
        <button type="button" className="recall-skip" data-testid="recall-skip" lang="en" onClick={onSkip}>
          Skip
        </button>
      )}
      {chosen !== null && (
        <>
          <p className="recall-why" data-testid="recall-why">{cleanText(r.why)}</p>
          <button className="recall-primary" data-testid="recall-next" onClick={onClose}>
            Next
            {keys && <kbd className="recall-key" aria-hidden="true">Enter</kbd>}
          </button>
        </>
      )}
    </div>
  );
}
