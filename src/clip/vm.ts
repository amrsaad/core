import { episodeUrlOf, isYtId, type ClipPayload } from '../share/link';
import { payloadOfRecord, type ClipArea, type ClipRecord } from '../share/clipsec';

/** Was die Clip-Seite zeigt, aus einem Datensatz (kurzer Link) oder aus einem alten Link (z, j, lang). Reine Regeln, geprüft in tests/clip-page.test.ts. */
export interface ClipVM {
  form: 'audio' | 'video' | 'text';
  src: string;
  start: number;
  end: number;
  hook: string;
  channel?: string;
  episode?: string;
  /** Ziel von "Open full episode" bzw. "Open the source" */
  openUrl: string;
  thumb?: string;
  area?: ClipArea;
  lang: 'ar' | 'de' | 'en';
  dir: 'ltr' | 'rtl';
  cues?: [number, string][];
  text?: string;
}

export function vmOfRecord(r: ClipRecord): ClipVM {
  const p = payloadOfRecord(r);
  const yt = r.f === 'video' && isYtId(r.s);
  return {
    form: r.f,
    src: r.s,
    start: r.a,
    end: r.b,
    hook: r.h,
    channel: r.c || undefined,
    episode: r.e,
    openUrl: episodeUrlOf({ ...p, start: Math.floor(r.a) }),
    thumb: r.i ?? (yt ? `https://i.ytimg.com/vi/${r.s}/hqdefault.jpg` : undefined),
    area: r.r,
    lang: r.l,
    dir: r.d,
    cues: r.f === 'text' ? undefined : r.q,
    text: r.f === 'text' ? r.x : undefined,
  };
}

/** Alte Links tragen weder Bereich noch Untertitel. Kanal und Folge gibt es nur im ganz alten Format, der Hostname wird nie als Kopf gezeigt. */
export function vmOfPayload(p: ClipPayload): ClipVM {
  return {
    form: p.form,
    src: p.src,
    start: p.start,
    end: p.end,
    hook: p.hook,
    channel: p.channel,
    episode: p.episode,
    openUrl: episodeUrlOf(p),
    thumb: p.form === 'video' && isYtId(p.src) ? `https://i.ytimg.com/vi/${p.src}/hqdefault.jpg` : undefined,
    lang: p.lang,
    dir: p.dir,
    text: p.form === 'text' ? p.context : undefined,
  };
}

/** Zeile der Untertitel zur Abspielzeit: aktuelle und nächste Zeile. Vor der ersten Zeile ist die aktuelle leer. */
export function cueAt(cues: [number, string][], elapsed: number): { now: string; next: string } {
  let i = -1;
  for (let k = 0; k < cues.length; k++) if (cues[k]![0] <= elapsed + 0.05) i = k;
  return { now: i >= 0 ? cues[i]![1] : '', next: cues[i + 1]?.[1] ?? '' };
}

export const TEMPOS = [1, 1.5, 2] as const;
export const nextTempo = (r: number): number => TEMPOS[(TEMPOS.indexOf(r as (typeof TEMPOS)[number]) + 1) % TEMPOS.length]!;
export const tempoLabel = (r: number): string => `${r}x`;

/** Position aus einem Tipp auf den Balken: Anteil 0 bis 1 des Ausschnitts */
export const seekTo = (frac: number, start: number, end: number): number => start + Math.min(1, Math.max(0, frac)) * Math.max(0, end - start);

/** Kopfzeile des Titels der Seite */
export const pageTitle = (v: ClipVM): string => (v.channel ? `${v.hook} · ${v.channel}` : v.hook);

// Abgelehntes play(): AbortError heißt nur, dass ein pause() dem Start zuvorkam. Das ist kein Fehler der Quelle. Alles andere (NotSupportedError, NotAllowedError, Netz) gilt als Fehler.
export function playRejectionFails(e: unknown): boolean {
  return (e as { name?: string } | null)?.name !== 'AbortError';
}
