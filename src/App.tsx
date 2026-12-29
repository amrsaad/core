import { registerHls } from './video/ytApi';
import { deckOn, ytDeck } from './video/ytDeck';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { now as clockNow } from './lib/clock';
import { useAppState } from './lib/useAppState';
import { useSync } from './lib/sync/useSync';
import { decryptJson, unlockKey } from './lib/vault';
import { Locked, Unlock } from './screens/Unlock';
import { buildAliasIndex, migrateDoc, migrateState, NO_ALIASES } from './moments/aliases';
import { LEARN_VERSION, migrateWeights } from './moments/learn';
import { validateMoments } from './moments/contract';
import { MomentFeed } from './moments/MomentFeed';
import { DeskBar, DeskHelp, DeskSheet } from './moments/DeskShell';
import { deskHelpDue } from './moments/desktop';
import { useDesktop } from './moments/useDesktop';
import { usePhone } from './moments/phone/usePhone';
import { SavedMoments } from './moments/SavedMoments';
import type { MomentPool } from './moments/types';
import { Settings } from './screens/Settings';
import type { Form } from './moments/form';
import { diagLog } from './lib/diag';
import { keepPoolOffline } from './lib/offlinePool';
import { startAudioOffline } from './moments/audioOffline';
import { auditCovers } from './lib/overlayAudit';
import { countSlimmable, slimSaved } from './moments/saved';
import { takeawayCounts, takeawayLine } from './moments/takeaways';
import { isOnline } from './lib/net';
import { dayKey } from './lib/clock';
import { formOf } from './moments/form';
import { setTabCursor } from './moments/tabs';
import { parseSaved, queueKey } from './moments/queue';
import type { Moment } from './moments/types';
import { setLayout, useLayout } from './today/layout';
import { TodayApp, TodayLoading } from './today/TodayApp';
import { TodayBoundary } from './today/TodayBoundary';
import { writeStrikes } from './today/guard';
import { Icon } from './components/Icon';

// v1 (Karten) und v2 (Shorts) bleiben im Code, sind aber nicht mehr in der Navigation.
type Tab = 'feed' | 'saved' | 'settings';

const ICONS: Record<Tab, JSX.Element> = {
  feed: <path d="M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM10 9v6l5-3z" />,
  saved: <path d="M7 4h10v16l-5-4-5 4z" />,
  settings: <path d="M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4" />,
};
const NAMES: Record<Tab, string> = { feed: 'Feed', saved: 'Saved', settings: 'Settings' };
const NAV_H = 56;

type Vault = { status: 'loading' } | { status: 'locked' } | { status: 'error'; message: string; offline: boolean } | { status: 'open'; pool: MomentPool; skipped: number };

export default function App() {
  const [state, update, replace, access] = useAppState();
  const [vault, setVault] = useState<Vault>({ status: 'loading' });
  const [tab, setTab] = useState<Tab>('feed');
  const [paused, setPaused] = useState(false);
  const [review, setReview] = useState<boolean | null>(null);
  // Desktop-Modus ab 1181 px: Leiste oben, Panel rechts, Settings und Saved als Seitenblatt
  const desk = useDesktop();
  // Runde 45: iPhone-Ansicht unter 768 px (Schalter in moments/phone/flags.ts). Im Feed ersetzt die Abspielleiste die untere Navigation, Settings und Saved liegen hinter der Taste oben rechts.
  const phone = usePhone() && !desk;
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  // Runde 44: linke Spalte der Mac-Ansicht (Up next), der Feed zeichnet sie per Portal
  const [queueEl, setQueueEl] = useState<HTMLElement | null>(null);
  const [help, setHelp] = useState(false);
  // Runde 111: Hauptansicht (lokale Wahl). "For later" öffnet aus Today den Feed (peek): er ist dann eingehängt, bis "Back to Today".
  const layout = useLayout();
  const [peek, setPeek] = useState<{ n: number; open: boolean; form: Form | undefined } | null>(null);
  const today = layout === 'today' && !peek?.open;
  useEffect(() => {
    // Wahl in den Settings geändert: kein offener Ausflug mehr, der Feed beginnt wieder beim ersten Reiter der Leiste
    setPeek(null);
    setTab('feed');
  }, [layout]);
  // Geräte-Sync: sobald Zustand und Pool-Schlüssel da sind
  // Alte Moment-IDs (aliases im Pool) auf aktuelle umstellen: Saves, Gesehen, Protokoll, Herzen, Notizen, Abrufplan. Auch für den Stand vom anderen Gerät.
  const aliases = useMemo(() => (vault.status === 'open' ? buildAliasIndex(vault.pool.moments) : NO_ALIASES), [vault]);
  // Gemerkte Momente nur als Verweis: der Pool kennt die Fassung, der Eintrag braucht keine Kopie (slimSaved, Runde 11)
  const slimDoc = useCallback(
    (d: Parameters<typeof migrateDoc>[0]) => {
      const sv = slimSaved(d.state.savedMoments, aliases.byId);
      return sv === d.state.savedMoments ? d : { ...d, state: { ...d.state, savedMoments: sv } };
    },
    [aliases],
  );
  // Auch für den Stand vom anderen Gerät, vor dem Zusammenführen: so bringt ein alter Stand das volle moment nicht zurück
  const resolveDoc = useCallback((d: Parameters<typeof migrateDoc>[0]) => slimDoc(migrateDoc(d, aliases)), [aliases, slimDoc]);
  const sync = useSync(state, access, !!state && vault.status === 'open', resolveDoc);
  const stateReady = !!state;
  useEffect(() => {
    // Einmal pro Pool, ohne neue Zeitstempel (adopt). Danach ist der Stand migriert und die Funktion tut nichts mehr.
    if (stateReady) access.adopt((s) => migrateState(s, aliases));
  }, [stateReady, aliases, access]);

  const savedNow = state?.savedMoments;
  useEffect(() => {
    // Nach dem Laden des Pools und nach jeder Übernahme vom Sync: Altformat verkleinern. Ohne Änderung tut es nichts (gleicher Verweis, kein Schreiben).
    if (!savedNow || vault.status !== 'open') return;
    const next = slimSaved(savedNow, aliases.byId);
    if (next === savedNow) return;
    diagLog.push(`saved: slimmed ${countSlimmable(savedNow, aliases.byId)} of ${Object.keys(savedNow).length}`);
    access.adopt((s) => (s.savedMoments === savedNow ? { ...s, savedMoments: next } : s));
  }, [savedNow, vault.status, aliases, access]);

  // Runde 24: beim Start eine Zeile, wie viele Kernaussagen (takeaway) im Pool stehen und wie viele ihrer Abrufkarten fällig sind
  const takeawayNoted = useRef(false);
  const recallNow = state?.recall;
  useEffect(() => {
    if (takeawayNoted.current || vault.status !== 'open' || !stateReady) return;
    takeawayNoted.current = true;
    diagLog.push(takeawayLine(takeawayCounts(vault.pool.moments, recallNow, clockNow().getTime())));
  }, [vault, stateReady, recallNow]);

  useEffect(() => {
    // Einmalig auf die Regeln von Entscheidung 38 (Issue 28): niedrige Kanal- und Themagewichte aus Not for me und Skips anheben.
    // Über update, damit die geänderten Gewichte neue Zeitstempel bekommen und die alten Werte vom anderen Gerät nicht zurückkehren.
    if (stateReady && (state?.learnVersion ?? 0) < LEARN_VERSION) update((s) => ({ ...s, momentWeights: migrateWeights(s.momentWeights), learnVersion: LEARN_VERSION }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stateReady, state?.learnVersion]);

  useEffect(() => {
    (async () => {
      try {
        const key = await unlockKey();
        if (!key) return setVault({ status: 'locked' });
        const poolUrl = `${import.meta.env.BASE_URL}moments/pool.enc`;
        const pool = await decryptJson<MomentPool>(key, poolUrl);
        // Vertragsprüfung: ungültige Momente werden aussortiert und gezählt, nie geworfen
        const check = validateMoments(pool?.moments);
        if (check.skipped) console.warn('Moments skipped', check.skipped, check.reasons);
        registerHls(check.moments);
        setVault({ status: 'open', skipped: check.skipped, pool: { updatedAt: pool?.updatedAt ?? '', lastRun: pool?.lastRun ?? null, moments: check.moments } });
        // Offline Stufe 1: nach erfolgreichem Entschlüsseln den Pool im Cache sichern, ohne den Start aufzuhalten
        if (pool) void keepPoolOffline(poolUrl);
        // Runde 98: nur Messung fürs Protokoll, frühestens nach 5 s
        startAudioOffline(check.moments);
      } catch (e) {
        setVault({ status: 'error', message: e instanceof Error ? e.message : String(e), offline: !isOnline() });
      }
    })();
  }, []);

  // Sonntags beim ersten Öffnen: Wochenrückblick
  useEffect(() => {
    // Alter Wochenrückblick (alle Saves einzeln abhaken) abgeschafft (Max 01.11.): der Digest sortiert, die Wochenkarte im Saved-Reiter fragt nur bei Actions und Widersprüchen
    if (state && review === null) setReview(false);
  }, [state, review]);

  const onPausedChange = useCallback((p: boolean) => setPaused(p), []);

  // Runde 40: nach jedem Reiterwechsel (Video, Audio, Text, Saved, Settings) protokollieren, welche Vollbild-Ebenen sichtbar stehen ("ui: overlay ..."), erst nach der Überblendung (400 ms)
  const formKey = state?.settings.form ?? 'video';
  useEffect(() => {
    const t = window.setTimeout(() => auditCovers(`${tab}/${formKey}`), 500);
    return () => window.clearTimeout(t);
  }, [tab, formKey]);

  // Runde 84 (Schalter ?yt=deck): das YouTube-Deck legt Container, IFrame und API schon beim Start der App an (auch im Audio- und Text-Reiter), damit der erste Start nicht auf den Aufbau wartet.
  // Im Modus slots geschieht hier nichts. Geht die App in den Hintergrund, kommt die Zusammenfassung der YouTube-Starts in die Diagnose.
  useEffect(() => {
    if (!deckOn()) return;
    void ytDeck().ensure();
    const onHide = () => {
      if (document.visibilityState === 'hidden') ytDeck().background();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, []);

  // Übersicht der Tasten genau einmal, beim ersten Start im Desktop-Modus (nicht über Entsperren oder Wochenrückblick)
  const helpDue = !today && !!state && vault.status === 'open' && review === false && desk && deskHelpDue(state.deskHelpSeen);
  useEffect(() => {
    if (!helpDue) return;
    setHelp(true);
    update((s) => ({ ...s, deskHelpSeen: true }), true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [helpDue]);
  useEffect(() => {
    if (!desk) setHelp(false);
  }, [desk]);

  // Nach "Back to Today": der Feed stand kurz pausiert (active false) und wird dann ausgehängt
  const leaving = !!peek && !peek.open;
  useEffect(() => {
    if (!leaving) return;
    const t = window.setTimeout(() => {
      const before = peek?.form;
      update((s) => (s.settings.form === before ? s : { ...s, settings: { ...s.settings, form: before } }));
      setPeek(null);
    }, 250);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaving]);

  if (today && (!state || vault.status === 'loading' || review === null))
    return (
      <TodayBoundary>
        <TodayLoading />
      </TodayBoundary>
    );
  if (!state || vault.status === 'loading' || review === null) return <div className="vload h-[100dvh]" style={{ background: 'var(--stage)' }} />;
  // Gesperrt oder ohne Pool kommt Today nie zum Rendern: das ist kein Absturz (Schutz beim Start, today/guard.ts)
  if (vault.status === 'locked' || vault.status === 'error') writeStrikes(0);
  if (vault.status === 'locked') return <Unlock />;
  if (vault.status === 'error')
    return <Locked text={vault.offline ? 'Offline and nothing saved yet. Open once with internet.' : `Could not load the pool (${vault.message}). The first start needs internet.`} />;

  /** For later: der Feed öffnet im Reiter des Moments mit ihm als erstem, auf demselben Weg wie nach einem Neustart (Ablage der Warteschlange und Reiterposition) */
  const openInFeed = (m: Moment) => {
    const f = formOf(m);
    const day = dayKey(clockNow());
    try {
      const old = parseSaved(localStorage.getItem(queueKey(f)));
      const rest = old && old.day === day ? old.ids.filter((id) => id !== m.id) : [];
      localStorage.setItem(queueKey(f), JSON.stringify({ day, ids: [m.id, ...rest] }));
    } catch {
      /* ohne Speicher öffnet der Feed im richtigen Reiter, nicht sicher an diesem Moment */
    }
    update((s) => setTabCursor({ ...s, settings: { ...s.settings, form: f } }, f, m.id, day));
    setTab('feed');
    setPeek({ n: (peek?.n ?? 0) + 1, open: true, form: state.settings.form });
  };
  const showBar = tab === 'feed' ? paused : true;
  const dark = tab === 'feed';
  const form: Form = state.settings.form ?? 'video';
  const setForm = (f: Form) => update((s) => ({ ...s, settings: { ...s.settings, form: f } }));
  const feedActive = tab === 'feed' && (layout === 'classic' || !!peek?.open);
  const classic = (
    <div key={peek?.n ?? 0} className={desk ? 'desk' : 'relative h-[100dvh] overflow-hidden'} data-form={desk ? form : undefined} style={{ ['--nav-h' as string]: !desk && !phone && tab === 'feed' && showBar ? `${NAV_H}px` : '0px' }}>
      {desk && <DeskBar form={form} setForm={setForm} tab={tab} setTab={setTab} onHelp={() => setHelp((h) => !h)} />}
      {desk && <aside ref={setQueueEl} className="dq" data-testid="desk-queue-aside" data-nowheel aria-label="Up next" />}
      <div className={desk ? 'dmain' : tab === 'feed' ? '' : 'hidden'}>
        <MomentFeed
          key={state.settings.form ?? 'video'}
          pool={vault.pool.moments}
          state={state}
          update={update}
          active={feedActive}
          onPausedChange={onPausedChange}
          syncError={sync.status.error}
          desk={desk ? { panel, queue: queueEl, help, sheet: tab !== 'feed', onHelp: () => setHelp((h) => !h), onCloseSheet: () => setTab('feed') } : undefined}
          phone={phone ? { onMenu: () => setTab('settings') } : undefined}
        />
      </div>
      {desk && <aside ref={setPanel} className="dpanel" data-testid="desk-aside" data-nowheel aria-label="Source and actions" />}
      {!desk && tab === 'saved' && <SavedMoments state={state} update={update} pool={vault.pool.moments} />}
      {!desk && tab === 'settings' && <Settings state={state} update={update} replace={replace} moments={vault.pool} skipped={vault.skipped} sync={sync} />}
      {desk && tab !== 'feed' && (
        <DeskSheet title={NAMES[tab]} onClose={() => setTab('feed')}>
          {tab === 'saved' ? <SavedMoments state={state} update={update} pool={vault.pool.moments} /> : <Settings state={state} update={update} replace={replace} moments={vault.pool} skipped={vault.skipped} sync={sync} />}
        </DeskSheet>
      )}
      {desk && help && <DeskHelp onClose={() => setHelp(false)} />}
      {!desk && !(phone && tab === 'feed') && (
        <nav
          className={`absolute inset-x-0 bottom-0 z-[60] flex justify-around border-t transition-transform duration-200 ${showBar ? '' : 'translate-y-full'} ${dark ? 'border-[var(--hairline)] bg-[var(--stage)]' : 'border-[var(--line)] bg-[var(--bg)]'}`}
          style={{ paddingBottom: 'var(--safe-b)' }}
        >
          {(Object.keys(ICONS) as Tab[]).map((t) => (
            <button
              key={t}
              aria-label={NAMES[t]}
              onClick={() => setTab(t)}
              className={`flex flex-1 justify-center py-3 ${tab === t ? (dark ? 'text-[var(--on-media)]' : 'text-[var(--fg)]') : dark ? 'text-[var(--muted)]' : 'text-muted'}`}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                {ICONS[t]}
              </svg>
            </button>
          ))}
        </nav>
      )}
    </div>
  );
  if (layout === 'classic') return classic;
  return (
    <>
      {peek && <div className={peek.open ? undefined : 'hidden'}>{classic}</div>}
      {peek?.open && (
        <button
          type="button"
          className="td-back"
          data-testid="td-back"
          aria-label="Back to Today"
          onClick={() => {
            setTab('feed');
            setPeek({ ...peek, open: false });
          }}
        >
          <Icon name="caret-right" />
          Today
        </button>
      )}
      {!peek?.open && (
        <TodayBoundary>
          <TodayApp
            state={state}
            update={update}
            pool={vault.pool.moments}
            onOpen={openInFeed}
            onClassic={() => setLayout('classic')}
            settings={<Settings state={state} update={update} replace={replace} moments={vault.pool} skipped={vault.skipped} sync={sync} />}
          />
        </TodayBoundary>
      )}
    </>
  );
}
