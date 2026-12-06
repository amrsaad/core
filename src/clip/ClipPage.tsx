import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { atTime } from '../moments/hook';
import { isYtId } from '../share/link';
import { CLIP_ERRORS } from '../share/clipsec';
import { cueAt, nextTempo, pageTitle, playRejectionFails, seekTo, tempoLabel, type ClipVM } from './vm';

/**
 * Clip-Seite (Runde 66): öffentlich, ohne Login, ohne Pool. Eine Spalte, höchstens 560 px, feste dunkle Fläche (--clip-bg).
 * Kopf mit Titelbild, Kanal und Folge, Bereich, Überschrift, Untertitel, Fortschritt nur des Ausschnitts, Bedienung, "Open full episode".
 * Das Medium bleibt beim Original-Host: Audio und eigene Videodateien über <audio> oder <video> ab start, Stopp bei end; YouTube über das IFrame
 * mit start und end (eigene Bedienelemente, dann entfallen Fortschritt und Bedienreihe); Text als Ausschnitt. Der erste Ton braucht eine Geste.
 */
const AREA_NAME = { beat: 'Beat', body: 'Body', brain: 'Brain' } as const;
const AREA_VAR = { beat: 'var(--c-beat-dk)', body: 'var(--c-body-dk)', brain: 'var(--c-brain-dk)' } as const;

export function ClipPage({ clip, error }: { clip: ClipVM | null; error?: 'notfound' | 'network' | 'decrypt' }) {
  // Issue 55: Schreibrichtung, Sprache und Titel stehen, bevor die Seite gezeichnet wird (Layout-Effekt).
  useLayoutEffect(() => {
    const html = document.documentElement;
    html.dir = clip?.dir ?? 'ltr';
    html.lang = clip?.lang ?? 'en';
    document.title = clip ? pageTitle(clip) : 'Core clip';
  }, [clip]);

  if (!clip) {
    const e = error ? CLIP_ERRORS[error] : { title: 'This link is incomplete.', note: 'Ask the sender to share the moment again.' };
    return (
      <main className="cp" data-testid={error ? 'clip-error' : 'clip-empty'} data-error={error}>
        <div className="cp-col">
          <h1 className="cp-hook">{e.title}</h1>
          <p className="cp-note">{e.note}</p>
        </div>
      </main>
    );
  }

  const rtl = clip.dir === 'rtl';
  const yt = clip.form === 'video' && isYtId(clip.src);
  const area = clip.area ?? 'body';
  return (
    <main className="cp" dir={clip.dir} data-testid="clip-view" data-form={clip.form} data-area={clip.area ?? ''} style={{ ['--area' as string]: AREA_VAR[area] }}>
      <div className="cp-col">
        {clip.channel && <Head clip={clip} />}
        {clip.form === 'video' && (yt ? <YouTubeClip id={clip.src} start={clip.start} end={clip.end} /> : null)}
        {clip.area && (
          <p className="cp-chip" data-testid="clip-chip">
            <span className="cp-dot" aria-hidden="true" />
            {AREA_NAME[clip.area]}
          </p>
        )}
        <h1 className="cp-hook" data-testid="clip-hook" lang={rtl ? 'ar' : undefined}>{clip.hook}</h1>
        {clip.form === 'text' ? (
          clip.text && (
            <div className="cp-text" data-testid="clip-text" lang={rtl ? 'ar' : undefined}>
              {clip.text.split('\n').map((l, i) => (
                <p key={i}>{l}</p>
              ))}
            </div>
          )
        ) : !yt ? (
          <ClipMedia clip={clip} />
        ) : null}
        <a className="cp-open" data-testid="clip-open" href={clip.openUrl} target="_blank" rel="noopener noreferrer">
          {clip.form === 'text' ? 'Open the source' : 'Open full episode'}
        </a>
        <p className="cp-foot" data-testid="clip-foot">Plays from the original source.</p>
      </div>
    </main>
  );
}

/** Kopf: Titelbild 56 px (fehlt es, Quadrat mit dem ersten Buchstaben des Kanals), Kanal, Folge */
function Head({ clip }: { clip: ClipVM }) {
  const [broken, setBroken] = useState(false);
  const letter = Array.from(clip.channel ?? '')[0]?.toUpperCase() ?? '';
  return (
    <header className="cp-head" data-testid="clip-header">
      {clip.thumb && !broken ? (
        <img className="cp-thumb" data-testid="clip-thumb" src={clip.thumb} alt="" width={56} height={56} referrerPolicy="no-referrer" onError={() => setBroken(true)} />
      ) : (
        <span className="cp-thumb cp-thumb-letter" data-testid="clip-thumb-letter" aria-hidden="true">{letter}</span>
      )}
      <span className="cp-head-text">
        <span className="cp-channel" data-testid="clip-channel">{clip.channel}</span>
        {clip.episode && <span className="cp-episode" data-testid="clip-episode">{clip.episode}</span>}
      </span>
    </header>
  );
}

/** YouTube-IFrame mit Start und Ende, ohne Verwandte, ohne Cookies. Der Start braucht einen Tipp (iOS). 16:9 über der Überschrift. */
function YouTubeClip({ id, start, end }: { id: string; start: number; end: number }) {
  const q = new URLSearchParams({ start: String(Math.floor(start)), end: String(Math.ceil(end)), rel: '0', playsinline: '1', modestbranding: '1' });
  return (
    <div className="cp-media" data-testid="clip-media">
      <iframe
        data-testid="clip-youtube"
        src={`https://www.youtube-nocookie.com/embed/${id}?${q}`}
        title="Clip"
        allow="autoplay; encrypted-media; picture-in-picture"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </div>
  );
}

type Phase = 'idle' | 'playing' | 'paused' | 'done' | 'failed';

/**
 * Audio oder eigene Videodatei vom Original-Host. Play setzt currentTime auf start (vor den Metadaten als Startposition gemerkt, sonst als Sprung)
 * und hält bei end an, danach zeigt der Knopf Wiederholen. Der Balken zeigt nur den Ausschnitt und ist antippbar. Lädt der Host im Browser nicht,
 * steht der Hinweis mit Link zur Folge.
 */
function ClipMedia({ clip }: { clip: ClipVM }) {
  const { src, start, end, form } = clip;
  const len = Math.max(1, end - start);
  const el = useRef<HTMLMediaElement | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [t, setT] = useState(start);
  const [rate, setRate] = useState(1);
  // Position, ab der Play beginnt: start oder die per Tipp auf den Balken gewählte Stelle
  const from = useRef(start);
  const phaseRef = useRef<Phase>('idle');
  // false vom Start eines Sprungs bis "seeked": davor kann currentTime (WebKit) noch den alten Wert vom Ende des Ausschnitts zeigen und die Wiedergabe sofort beenden
  const settled = useRef(true);
  phaseRef.current = phase;

  useEffect(() => {
    const m = el.current;
    if (!m) return;
    let raf = 0;
    const tick = () => {
      raf = 0;
      if (!settled.current) {
        raf = requestAnimationFrame(tick);
        return;
      }
      setT(m.currentTime);
      if (m.currentTime >= end) {
        m.pause();
        setT(end);
        setPhase('done');
        raf = 0;
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    const onPlaying = () => {
      // Die Anzeige folgt dem Element: spielt es, steht die Phase auf "playing" (auch wenn das Versprechen von play() später oder gar nicht ankommt)
      setPhase((p) => (p === 'failed' ? p : 'playing'));
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    };
    const onMeta = () => {
      // Sprung erst mit Metadaten, iOS ignoriert ihn sonst
      if (Math.abs(m.currentTime - from.current) > 0.5 && m.paused && phaseRef.current !== 'playing') m.currentTime = from.current;
    };
    const onSeeked = () => {
      settled.current = true;
    };
    const onErr = () => setPhase('failed');
    const onPause = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      setPhase((p) => (p === 'playing' ? 'paused' : p));
    };
    m.addEventListener('playing', onPlaying);
    m.addEventListener('loadedmetadata', onMeta);
    m.addEventListener('error', onErr);
    m.addEventListener('seeked', onSeeked);
    m.addEventListener('pause', onPause);
    const onTimeUpdate = () => {
      setT(m.currentTime);
      if (settled.current && !m.paused && m.currentTime >= end) { m.pause(); setT(end); setPhase('done'); return; }
      // Headless WebKit meldet nach einem Sprung manchmal weder "playing" noch löst play() auf, obwohl das Element läuft. Die Anzeige folgt dem Element.
      if (!m.paused && !m.seeking && !m.ended) {
        setPhase((p) => (p === 'failed' || p === 'playing' ? p : 'playing'));
        if (!raf) raf = requestAnimationFrame(tick);
      }
    };
    m.addEventListener('timeupdate', onTimeUpdate);
    return () => {
      cancelAnimationFrame(raf);
      m.removeEventListener('playing', onPlaying);
      m.removeEventListener('loadedmetadata', onMeta);
      m.removeEventListener('error', onErr);
      m.removeEventListener('seeked', onSeeked);
      m.removeEventListener('pause', onPause);
      m.removeEventListener('timeupdate', onTimeUpdate);
    };
  }, [end]);

  const play = (at: number) => {
    const m = el.current;
    if (!m || phaseRef.current === 'failed') return;
    if (Math.abs(m.currentTime - at) > 0.05) {
      settled.current = false;
      // Kommt "seeked" nicht (Host ohne Sprung), gilt die Position nach einer Sekunde
      window.setTimeout(() => { settled.current = true; }, 1000);
    }
    m.currentTime = at;
    m.playbackRate = rate;
    m.play()
      .then(() => setPhase('playing'))
      // AbortError heißt nur: ein pause() kam dem Start zuvor. Das ist kein Fehler der Quelle, die Anzeige folgt weiter dem Element.
      .catch((e: unknown) => { if (playRejectionFails(e)) setPhase('failed'); });
  };
  const toggle = () => {
    const m = el.current;
    if (!m || phase === 'failed') return;
    if (phase === 'playing') {
      m.pause();
      return;
    }
    if (phase === 'paused') return play(m.currentTime);
    play(phase === 'done' ? start : from.current);
  };
  const repeat = () => {
    from.current = start;
    setT(start);
    play(start);
  };
  const cycleTempo = () => {
    const r = nextTempo(rate);
    setRate(r);
    if (el.current) el.current.playbackRate = r;
  };
  const onBar = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const at = seekTo((e.clientX - r.left) / r.width, start, end);
    from.current = at;
    setT(at);
    const m = el.current;
    if (!m) return;
    if (phase === 'done') setPhase('paused');
    if (m.readyState >= 1) m.currentTime = at;
  };

  const media =
    form === 'video' ? (
      <video ref={el as React.RefObject<HTMLVideoElement>} className="cp-video" data-testid="clip-video" src={src} preload="metadata" playsInline data-start={start} data-end={end} />
    ) : (
      <audio ref={el as React.RefObject<HTMLAudioElement>} data-testid="clip-audio" src={src} preload="metadata" data-start={start} data-end={end} />
    );

  if (phase === 'failed') {
    return (
      <div className="cp-fail" data-testid="clip-fail">
        {media}
        <Icon name="warning" />
        <p>This source does not play here.</p>
        <a href={clip.openUrl} target="_blank" rel="noopener noreferrer">
          Open at {atTime(start)}
        </a>
      </div>
    );
  }
  const elapsed = Math.min(len, Math.max(0, t - start));
  const cues = clip.cues && clip.cues.length ? cueAt(clip.cues, elapsed) : null;
  const icon = phase === 'playing' ? 'pause' : phase === 'done' ? 'arrow-clockwise' : 'play';
  return (
    <div className="cp-player" data-testid="clip-player" data-phase={phase} data-form={form}>
      {form === 'video' ? <div className="cp-media" data-testid="clip-media">{media}</div> : media}
      {cues && (
        <div className="cp-cues" data-testid="clip-cues" lang={clip.dir === 'rtl' ? 'ar' : undefined}>
          <p className="cp-cue cp-cue-now" data-testid="clip-cue-now">{cues.now}</p>
          <p className="cp-cue cp-cue-next" data-testid="clip-cue-next">{cues.next}</p>
        </div>
      )}
      <div className="cp-progress" dir="ltr">
        <div className="cp-bar-hit" data-testid="clip-bar" role="slider" aria-label="Position in the clip" aria-valuemin={0} aria-valuemax={Math.round(len)} aria-valuenow={Math.round(elapsed)} onPointerDown={onBar}>
          <div className="cp-bar"><div className="cp-bar-fill" data-testid="clip-bar-fill" style={{ width: `${(elapsed / len) * 100}%` }} /></div>
        </div>
        <div className="cp-times">
          <span data-testid="clip-elapsed">{atTime(elapsed)}</span>
          <span data-testid="clip-length">{atTime(len)}</span>
        </div>
      </div>
      <div className="cp-controls" dir="ltr">
        <button type="button" className="cp-btn cp-tempo" data-testid="clip-tempo" onClick={cycleTempo} aria-label={`Speed ${tempoLabel(rate)}`}>
          {tempoLabel(rate)}
        </button>
        <button type="button" className="cp-play" data-testid="clip-play" onClick={toggle} aria-label={phase === 'playing' ? 'Pause' : phase === 'done' ? 'Replay' : 'Play'}>
          <Icon name={icon} size="28px" />
        </button>
        <button type="button" className="cp-btn" data-testid="clip-repeat" onClick={repeat} aria-label="Repeat from the start of the clip">
          <Icon name="arrow-clockwise" size="24px" />
        </button>
      </div>
    </div>
  );
}
