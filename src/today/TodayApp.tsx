// Runde 111: Prototyp "Today" (Tagesblatt). Eigener Baum neben dem Feed: eine Karte je Seite, natives waagerechtes Scrollen mit scroll-snap,
// am Ende "Done for today". Vom Feed kommen nur Daten und reine Funktionen.
// Runde 112: Runden zu 10 Karten. Am Ende "Round done" mit der Tagessumme und dem Knopf für die nächste Runde.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../components/Icon';
import { dayKey, now as clockNow } from '../lib/clock';
import { lsKey } from '../lib/ns';
import { diagLog } from '../lib/diag';
import { AREA_LABEL, isArabic } from '../lib/labels';
import { dropBlocked, type AppState } from '../lib/state';
import { setReading } from '../lib/sync/firstPlay';
import { setMood } from '../design/mood';
import { isApplied } from '../moments/applydone';
import { makeCtx, newAttention, readConn } from '../moments/context';
import { focusFilter, readFocus } from '../moments/focus';
import { formOf } from '../moments/form';
import { isTakeaway, takeawayParts } from '../moments/phone/takeaway';
import { recentFromLog } from '../moments/queue';
import { readMinMs, wordCount } from '../moments/recall';
import { makeRng } from '../moments/rng';
import { savedView } from '../moments/saved';
import { sourceLine } from '../moments/source';
import { speakerLine } from '../moments/speaker';
import { cleanText, textParagraphs, versePieces } from '../moments/textfit';
import type { Moment } from '../moments/types';
import { applyToggled, logState, saveToggled, seenState } from './book';
import { todayRendered } from './guard';
import { cardText, dateLabel, durationLabel, hasApply, loadPlan, minutesFor, msToMidnight, nextRound, planFor, readMinutes, savePlan, type DayPlan, type PickInput } from './pick';
import { dwellMs, dwellStep, loadDwell, newDwell, saveDwell, seenMinMs } from './read';
import './today.css';

/** Nur für den e2e-Test der Fehlergrenze: steht dieser Schlüssel, wirft Today beim Rendern. Die App selbst setzt ihn nie. */
const CRASH_TEST_KEY = lsKey('e2e.today-crash');
const crashTest = (): boolean => {
  try {
    return localStorage.getItem(CRASH_TEST_KEY) === '1';
  } catch {
    return false;
  }
};

type Update = (fn: (s: AppState) => AppState, now?: boolean) => void;
type View = 'today' | 'library' | 'settings';

interface Props {
  state: AppState;
  update: Update;
  pool: Moment[];
  /** die bestehende Settings-Ansicht */
  settings: ReactNode;
  /** For later: diesen Moment im bisherigen Feed öffnen */
  onOpen: (m: Moment) => void;
  /** zurück zum bisherigen Feed als Hauptansicht */
  onClassic: () => void;
}

/** Arabisch, wenn das erste Schriftzeichen arabisch ist (passt zu dir="auto") */
const arLang = (t: string): 'ar' | undefined => (isArabic(t.match(/\p{L}/u)?.[0] ?? '') ? 'ar' : undefined);

const areaStyle = (m: Pick<Moment, 'area'>) => ({ ['--area' as string]: `var(--td-${m.area})` });

/** Runde 112: Eingaben der Auswahl aus dem Stand von jetzt, für die erste und jede weitere Runde */
function pickInput(s: AppState, pool: Moment[], day: string): PickInput {
  const at = clockNow().getTime();
  const free = focusFilter(dropBlocked(pool, s.momentSwipes, at), readFocus(at), at);
  const ctx = makeCtx({ signals: s.signals, today: day, hour: clockNow().getHours(), attention: newAttention(), position: () => 0, conn: readConn() });
  return {
    pool: free,
    prefs: { areaShares: s.settings.areaShares, weights: s.momentWeights, seen: s.momentSeen, mutedChannels: s.mutedChannels, now: at, ctx },
    history: recentFromLog(s.momentLog, free),
    firstOfDay: s.momentDay !== day,
    rng: makeRng(),
    all: pool,
  };
}

/** Ruhiger Platzhalter, solange Stand und Pool laden. Gleicher Aufbau wie die Ansicht, damit nichts springt. */
export function TodayLoading() {
  useEffect(() => {
    setMood('brain');
    return () => setMood(null);
  }, []);
  return (
    <div className="td" data-mood="brain" data-testid="today-loading">
      <header className="td-top">
        <span>{dateLabel(clockNow())}</span>
      </header>
    </div>
  );
}

function Text({ text, takeaway }: { text: string; takeaway: boolean }) {
  return (
    <div className="td-text" dir="auto" lang={arLang(text)} data-testid="td-text">
      {textParagraphs(text, takeaway).map((p, i) => (
        <p key={i}>
          {versePieces(p).map((x, k) =>
            x.verse ? (
              <span key={k} className="td-verse">
                {x.text}
              </span>
            ) : (
              x.text
            ),
          )}
        </p>
      ))}
    </div>
  );
}

function ApplyRow({ m, done, onToggle, lead }: { m: Moment; done: boolean; onToggle: () => void; lead: boolean }) {
  const text = cleanText(m.apply ?? '').trim();
  return (
    <button type="button" className="td-apply" aria-pressed={done} onClick={onToggle} data-testid={lead ? 'td-apply' : 'td-task'}>
      <span className="td-check" aria-hidden="true">
        <Icon name="check" />
      </span>
      <span dir="auto">
        {lead && <b>Apply today: </b>}
        {text}
      </span>
    </button>
  );
}

function Card({ m, done, onToggle }: { m: Moment; done: boolean; onToggle: () => void }) {
  const tk = isTakeaway(m);
  const text = cardText(m);
  const src = sourceLine(m);
  const meta = tk ? takeawayParts(m, text).meta : '';
  const origin = meta || (src ? `${src.prefix}${src.text}` : speakerLine(m.channel));
  return (
    <article className="td-card" style={areaStyle(m)}>
      <div className="td-area">{AREA_LABEL[m.area]}</div>
      <Text text={text} takeaway={tk} />
      <p className="td-meta" data-testid="td-meta">
        {!meta && src?.url ? (
          <a href={src.url} target="_blank" rel="noopener noreferrer" dir="auto">
            {origin}
          </a>
        ) : (
          <span dir="auto">{origin}</span>
        )}
        <span> · {minutesFor(wordCount(text))} min</span>
      </p>
      {hasApply(m) && <ApplyRow m={m} done={done} onToggle={onToggle} lead />}
    </article>
  );
}

export function TodayApp({ state, update, pool, settings, onOpen, onClassic }: Props) {
  if (crashTest()) throw new Error('today crash test');
  /** Fehler aus dem Zeitgeber der Auswahl: beim Rendern weiterwerfen, damit die Fehlergrenze ihn sieht */
  const [fatal, setFatal] = useState<{ error: unknown } | null>(null);
  if (fatal) throw fatal.error;
  const [view, setView] = useState<View>('today');
  const [day, setDay] = useState(() => dayKey(clockNow()));
  const [visible, setVisible] = useState(() => document.visibilityState !== 'hidden');
  const [plan, setPlan] = useState<DayPlan | null>(null);
  const [page, setPage] = useState(0);
  const stateRef = useRef(state);
  stateRef.current = state;
  const scroller = useRef<HTMLDivElement>(null);
  /** Ziel eines laufenden "Next", damit zwei schnelle Tipps zwei Seiten weit gehen */
  const target = useRef<number | null>(null);
  /** zusammengezählte Zeit je Karte als sichtbare Seite */
  const [firstMs] = useState(loadDwell);
  const dwell = useRef(newDwell(firstMs));
  const byId = useMemo(() => new Map(pool.map((m) => [m.id, m])), [pool]);

  useEffect(() => {
    setMood('brain');
    return () => setMood(null);
  }, []);

  // Eine installierte App bleibt über Nacht im Speicher: beim Zurückkommen den Tag neu lesen
  useEffect(() => {
    const on = () => {
      const v = document.visibilityState !== 'hidden';
      setVisible(v);
      if (v) setDay(dayKey(clockNow()));
    };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);

  // Bleibt die App über Mitternacht offen: neuer Tag, neue Auswahl
  useEffect(() => {
    let t = 0;
    const arm = () => {
      t = window.setTimeout(() => {
        setDay(dayKey(clockNow()));
        arm();
      }, msToMidnight(clockNow()) + 500);
    };
    arm();
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!pool.length) return;
    // Nach den Effekten der App (Umstellen alter IDs), darum einen Takt später
    const t = window.setTimeout(() => {
      try {
        const next = planFor(loadPlan(), day, pickInput(stateRef.current, pool, day));
        savePlan(next);
        diagLog.push(`today: plan round ${next.round}, ${next.text.length} text, ${next.audio.length} audio, ${next.video.length} video`);
        setPlan(next);
        setPage(next.page);
        target.current = null;
        // Lesezeiten nur zu Karten dieses Plans behalten
        dwell.current = { ...dwell.current, ms: Object.fromEntries(Object.entries(dwell.current.ms).filter(([id]) => next.text.includes(id))) };
      } catch (error) {
        setFatal({ error });
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, [pool, day]);

  const resolve = useCallback((ids: string[]) => ids.map((id) => byId.get(id)).filter((m): m is Moment => !!m), [byId]);
  const cards = useMemo(() => resolve(plan?.text ?? []), [plan, resolve]);
  const later = useMemo(() => resolve([...(plan?.audio ?? []), ...(plan?.video ?? [])]), [plan, resolve]);
  const n = cards.length;
  const onCard = !!plan && view === 'today' && page < n;

  /** Karte lang genug die sichtbare Seite? Dann gesehen (einmal) und ins Leselog, sonst nichts */
  const book = useCallback(
    (m: Moment) => {
      const ms = dwellMs(dwell.current, m.id, Date.now());
      const words = wordCount(cardText(m));
      if (ms < seenMinMs(words)) return;
      if (!stateRef.current.momentSeen[m.id]) diagLog.push(`seen: ${m.id} via today`);
      const at = clockNow();
      // sofort speichern: die Buchung kommt oft beim Verlassen der App
      update((s) => logState(seenState(s, m, dayKey(at), at), m, dayKey(at), Math.round(ms / 1000), ms >= readMinMs(words)), true);
    },
    [update],
  );

  // Die Zeit läuft nur, solange die App sichtbar und diese Karte die aktive Seite ist
  const current = onCard ? cards[page] : undefined;
  useEffect(() => {
    if (!current || !visible) return;
    dwell.current = dwellStep(dwell.current, current.id, Date.now());
    const rest = seenMinMs(wordCount(cardText(current))) - (dwell.current.ms[current.id] ?? 0);
    const t = window.setTimeout(() => book(current), Math.max(0, rest) + 20);
    const leave = () => {
      if (dwell.current.id !== current.id) return;
      dwell.current = dwellStep(dwell.current, null, Date.now());
      saveDwell(dwell.current.ms);
      book(current);
    };
    // direkt am Ereignis: ein eingefrorenes Gerät zeichnet vielleicht erst beim Zurückkommen neu, die Zeit dazwischen zählt nicht
    const hide = () => {
      if (document.visibilityState === 'hidden') leave();
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', leave);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, [current, visible, book]);

  // Schutz beim Start (guard.ts): Today steht
  const rendered = !!plan || !pool.length;
  useEffect(() => {
    if (rendered) todayRendered();
  }, [rendered]);

  // Wie beim Lesen im Text-Reiter: nach einer Weile darf der Sync hochladen
  useEffect(() => {
    setReading(onCard && visible);
    return () => setReading(false);
  }, [onCard, visible]);

  useEffect(() => {
    if (plan && plan.page !== page) {
      const next = { ...plan, page };
      savePlan(next);
      setPlan(next);
    }
  }, [plan, page]);

  // Beim Aufbau (Start, Rückkehr aus der Library) an die gemerkte Seite, vor dem Beobachter
  const pageRef = useRef(page);
  pageRef.current = page;
  const ready = !!plan && view === 'today';
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!ready || !el) return;
    el.scrollLeft = pageRef.current * el.clientWidth;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting || e.intersectionRatio < 0.6) continue;
          const i = Number((e.target as HTMLElement).dataset.page);
          if (target.current === i) target.current = null;
          setPage(i);
        }
      },
      { root: el, threshold: 0.6 },
    );
    for (const c of el.children) io.observe(c);
    // Drehen oder neue Breite: wieder genau auf der Seite
    const snap = () => {
      el.scrollLeft = pageRef.current * el.clientWidth;
    };
    window.addEventListener('resize', snap);
    return () => {
      io.disconnect();
      window.removeEventListener('resize', snap);
    };
  }, [ready, n, plan?.day, plan?.round]);

  // Runde 112: die nächste Runde erst ab der letzten Karte berechnen, und erst nach der Bewegung (die Auswahl geht bis zu 40 mal über den Pool,
  // im Rendern mitten im Blättern würde das ruckeln). Der Knopf zeigt genau die Karten, die der Tipp dann bringt.
  // undefined: noch nicht berechnet, null: nichts Neues mehr.
  const nearEnd = !!plan && (n > 0 || plan.earlier.length > 0) && page >= n - 1;
  const [ahead, setAhead] = useState<{ day: string; round: number; text: string[]; plan: DayPlan | null } | null>(null);
  const planRef = useRef(plan);
  planRef.current = plan;
  useEffect(() => {
    if (!nearEnd) return;
    const t = window.setTimeout(() => {
      const p = planRef.current;
      if (!p) return;
      try {
        setAhead({ day: p.day, round: p.round, text: p.text, plan: nextRound(p, pickInput(stateRef.current, pool, p.day)) });
      } catch (error) {
        setFatal({ error });
      }
    }, 300);
    return () => window.clearTimeout(t);
    // nicht `plan` selbst: es wird bei jedem Seitenwechsel neu
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nearEnd, plan?.day, plan?.round, plan?.text, pool, state.momentSeen, state.momentSwipes, state.momentWeights, state.mutedChannels, state.settings.areaShares]);
  const following = plan && nearEnd && ahead && ahead.day === plan.day && ahead.round === plan.round && ahead.text === plan.text ? ahead.plan : undefined;
  const more = () => {
    if (!plan || !following) return;
    // Nach Mitternacht, bevor der Zeitgeber lief: erst der neue Tag
    if (dayKey(clockNow()) !== plan.day) {
      setDay(dayKey(clockNow()));
      return;
    }
    savePlan(following);
    diagLog.push(`today: round ${following.round}, ${following.text.length} text`);
    target.current = null;
    // Eine noch offene Buchung der letzten Karte löst der Wechsel der Karte aus (Effekt der Lesezeit), wie beim Blättern
    setPlan(following);
    setPage(0);
  };

  const next = () => {
    const el = scroller.current;
    if (!el) return;
    const from = target.current ?? page;
    const to = Math.min(n, from + 1);
    target.current = to;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ left: to * el.clientWidth, behavior: reduced ? 'auto' : 'smooth' });
  };

  const today = dayKey(clockNow());
  const applied = (m: Moment) => isApplied(state.applyDone, m.id, today);
  const toggleApply = (m: Moment) => update((s) => applyToggled(s, m.id, dayKey(clockNow())));
  const card = page < n ? cards[page] : undefined;
  const saved = !!card && !!state.savedMoments[card.id];
  // Runde 112: Aufgaben und Summe über alle Runden des Tages
  const tasks = resolve([...(plan?.earlier ?? []), ...(plan?.text ?? [])]).filter(hasApply);
  const total = (plan?.earlier.length ?? 0) + n;

  const savedList = Object.entries(state.savedMoments)
    .filter(([, e]) => !!e)
    .sort((a, b) => b[1].savedAt.localeCompare(a[1].savedAt))
    .map(([id, e]) => {
      const v = savedView(e, id, byId);
      const line = v.moment && formOf(v.moment) === 'text' ? cardText(v.moment).split('\n')[0] : cleanText(v.hook);
      return { id, line, area: v.area as Moment['area'] | undefined };
    });

  return (
    <div className="td" data-mood="brain" data-testid="today-view">
      {view === 'today' && (
        <>
          <header className="td-top">
            <span data-testid="td-date">{dateLabel(clockNow())}</span>
            {card && (
              <span data-testid="td-count">
                {page + 1} of {n} · {readMinutes(cards)} min
              </span>
            )}
          </header>
          <div className="td-prog" data-testid="td-progress" aria-hidden="true">
            {cards.map((m, i) => (
              <i key={m.id} data-state={i < page ? 'past' : i === page ? 'cur' : 'ahead'} style={areaStyle(m)} />
            ))}
          </div>
          {!plan ? (
            <div className="td-main" data-testid="td-wait" />
          ) : (
            <div
              // Runde 112: je Runde ein frisches Element, sonst hält scroll-snap die Endseite fest
              key={`${plan.day}:${plan.round}`}
              className="td-main td-scroller"
              ref={scroller}
              data-testid="td-scroller"
              onTouchStart={() => {
                target.current = null;
              }}
            >
              {cards.map((m, i) => (
                <section key={m.id} className="td-page" data-page={i} data-testid="td-page" data-id={m.id}>
                  <Card m={m} done={applied(m)} onToggle={() => toggleApply(m)} />
                </section>
              ))}
              <section className="td-page td-end" data-page={n} data-testid="td-end">
                <div className="td-done">
                  <span className="td-done-mark" aria-hidden="true">
                    <Icon name="check" />
                  </span>
                  {total ? (
                    <>
                      <h1>Round done</h1>
                      <p data-testid="td-total">
                        {total} {total === 1 ? 'card' : 'cards'} today
                      </p>
                      {/* fester Platz: der Knopf kommt erst nach der Berechnung, darunter darf nichts springen */}
                      <div className="td-more-slot">
                        {following && (
                          <button type="button" className="td-more" data-testid="td-more" onClick={more}>
                            {following.text.length} more
                          </button>
                        )}
                        {following === null && (
                          <p className="td-none" data-testid="td-none">
                            Nothing new left for today
                          </p>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <h1>Done for today</h1>
                      <p>Nothing new today</p>
                    </>
                  )}
                </div>
                {tasks.length > 0 && (
                  <>
                    <h2>Apply today</h2>
                    {tasks.map((m) => (
                      <ApplyRow key={m.id} m={m} done={applied(m)} onToggle={() => toggleApply(m)} lead={false} />
                    ))}
                  </>
                )}
                {later.length > 0 && (
                  <>
                    <h2>For later</h2>
                    {later.map((m) => {
                      // Der Feed zeigt Gesehenes nie wieder: ein schon gespielter Eintrag lässt sich dort nicht öffnen
                      const played = !!state.momentSeen[m.id];
                      const title = cleanText(m.hook || m.videoTitle);
                      return (
                        <button key={m.id} type="button" className="td-row" disabled={played} onClick={() => onOpen(m)} data-testid="td-later" data-id={m.id}>
                          <Icon name={formOf(m) === 'audio' ? 'headphones' : 'video'} />
                          <span className="td-row-title" dir="auto">
                            {title}
                          </span>
                          <span className="td-row-note">{played ? 'Played' : durationLabel(m)}</span>
                        </button>
                      );
                    })}
                  </>
                )}
              </section>
            </div>
          )}
          {n > 0 && (
            <div className="td-actions" data-off={card ? undefined : ''}>
              <button
                type="button"
                className="td-save"
                aria-label={saved ? 'Remove from saved' : 'Save'}
                aria-pressed={saved}
                data-testid="td-save"
                onClick={() => card && update((s) => saveToggled(s, card, dayKey(clockNow()), clockNow()))}
              >
                <Icon name={saved ? 'bookmark-simple-fill' : 'bookmark-simple'} />
              </button>
              <button type="button" className="td-next" data-testid="td-next" onClick={next}>
                {page >= n - 1 ? 'Finish' : 'Next'}
              </button>
            </div>
          )}
        </>
      )}
      {view === 'library' && (
        <>
          <header className="td-top">
            <h1>Library</h1>
          </header>
          <div className="td-main td-list" data-testid="td-library">
            {!savedList.length && <p className="td-empty">Nothing saved yet.</p>}
            {savedList.map((x) => (
              <div key={x.id} className="td-saved" data-testid="td-saved" data-id={x.id} style={x.area ? areaStyle({ area: x.area }) : undefined}>
                <span className="td-area">{x.area ? AREA_LABEL[x.area] : 'Saved'}</span>
                <span className="td-saved-line" dir="auto">
                  {x.line}
                </span>
              </div>
            ))}
            <div className="td-menu">
              <button type="button" className="td-row" data-testid="td-classic" onClick={onClassic}>
                <span className="td-row-title">Classic feed</span>
                <Icon name="caret-right" />
              </button>
              <button type="button" className="td-row" data-testid="td-settings" onClick={() => setView('settings')}>
                <span className="td-row-title">Settings</span>
                <Icon name="caret-right" />
              </button>
            </div>
          </div>
        </>
      )}
      {view === 'settings' && <div className="td-main td-settings">{settings}</div>}
      <nav className="td-nav" aria-label="Main">
        <button type="button" className="td-tab" data-testid="td-nav-today" aria-current={view === 'today' ? 'page' : undefined} onClick={() => setView('today')}>
          Today
        </button>
        <button type="button" className="td-tab" data-testid="td-nav-library" aria-current={view !== 'today' ? 'page' : undefined} onClick={() => setView('library')}>
          Library
        </button>
      </nav>
    </div>
  );
}
