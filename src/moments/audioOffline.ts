// Runde 98: NUR MESSEN. Wie viele Audio-Momente ließen sich für offline speichern? Gespeichert wird hier kein Ton.
// Einmal je App-Start eine Zeile ins Protokoll, danach eine gedrosselte Probe je unbekanntem Host und eine zweite Zeile.
// Die Zeilen enthalten nur Zahlen, nie Hostnamen, IDs oder Texte.
//
// Das Urteil "speicherbar" steht getrennt vom CORS-Urteil der Lautheitsregelung (audioGraph.ts, level.cors): deren "ok" heißt nur
// "Antwort lesbar", der Vorlader (preloader.ts) braucht zusätzlich Status 206. Die Lautheitsregelung wird hier weder gelesen noch geschrieben.
import { diagLog } from '../lib/diag';
import { lsKey } from '../lib/ns';
import { formOf } from './form';
import { streamKind } from './preload';
import type { Moment } from './types';
import { isOnline } from '../lib/net';

/** Ausschalter der Hintergrund-Probe. false: keine Abrufe, die Zählzeile bleibt. */
export const AUDIO_PROBE = true;
export const SAVE_KEY = lsKey('audio.save');
/** Frühestens so lange nach dem Laden des Pools */
export const START_DELAY_MS = 5000;
/** Höchstens so viele Hosts je App-Start */
export const PROBE_MAX = 6;
/** Abstand zwischen dem Ende einer Probe und dem Beginn der nächsten */
export const PROBE_GAP_MS = 3000;
export const PROBE_TIMEOUT_MS = 6000;
/** So lange gilt ein Urteil, und so selten wird ein Host höchstens geprobt */
export const VERDICT_MS = 7 * 24 * 3600_000;
/** Nachsehen, ob die App wieder sichtbar, online und ruhig ist */
export const RECHECK_MS = 1000;

export type Fail = 'cors' | 'range' | 'length' | 'timeout';
export type Format = 'mp3' | 'm4a' | 'hls' | 'other';
/** t: Zeitpunkt der letzten Probe. Ohne v ist sie ohne Ergebnis geblieben. */
export interface Verdict {
  t: number;
  v?: 'ok' | 'bad';
  why?: Fail;
}
export type Verdicts = Record<string, Verdict>;
type Item = Pick<Moment, 'form' | 'audio' | 'hls' | 'videoId'>;

export interface Deps {
  fetchFn: typeof fetch;
  now: () => number;
  storage: { getItem(k: string): string | null; setItem(k: string, v: string): void } | null;
  visible: () => boolean;
  online: () => boolean;
  /** Ton startet oder eine Karte fährt */
  busy: () => boolean;
  sleep: (ms: number) => Promise<void>;
  log: (line: string) => void;
  /** false: nur zählen */
  probe: boolean;
}

const urlOf = (u: string | undefined): URL | null => {
  try {
    return u ? new URL(u) : null;
  } catch {
    return null;
  }
};
const hostOf = (m: Item): string => urlOf(m.hls)?.hostname ?? '';

/** mp3 ist genau das, was der Vorlader zerlegen kann (streamKind) */
export function formatOf(m: Item): Format {
  if (streamKind(m) === 'mp3') return 'mp3';
  const path = urlOf(m.hls)?.pathname.toLowerCase() ?? '';
  return path.endsWith('.m4a') ? 'm4a' : path.endsWith('.m3u8') ? 'hls' : 'other';
}

export function readVerdicts(storage: Deps['storage']): Verdicts {
  try {
    const x = JSON.parse(storage?.getItem(SAVE_KEY) ?? '{}') as unknown;
    return x && typeof x === 'object' && !Array.isArray(x) ? (x as Verdicts) : {};
  } catch {
    return {};
  }
}

const fresh = (e: Verdict | undefined, now: number) => !!e && now - e.t < VERDICT_MS;
const verdictOf = (all: Verdicts, host: string, now: number) => (fresh(all[host], now) ? all[host].v : undefined);

export function countLine(moments: Item[], all: Verdicts, now: number): string {
  const audio = moments.filter((m) => formOf(m) === 'audio');
  const f: Record<Format, number> = { mp3: 0, m4a: 0, hls: 0, other: 0 };
  const hosts = new Set<string>();
  let savable = 0;
  for (const m of audio) {
    const format = formatOf(m);
    f[format]++;
    const h = hostOf(m);
    if (!h) continue;
    hosts.add(h);
    if (format === 'mp3' && verdictOf(all, h, now) === 'ok') savable++;
  }
  const v = [...hosts].map((h) => verdictOf(all, h, now));
  const ok = v.filter((x) => x === 'ok').length;
  const bad = v.filter((x) => x === 'bad').length;
  return `audio-offline: moments ${audio.length} mp3 ${f.mp3} m4a ${f.m4a} hls ${f.hls} other ${f.other} | hosts ${hosts.size} ok ${ok} bad ${bad} unknown ${hosts.size - ok - bad} | savable ${savable} of ${audio.length}`;
}

/** Hosts ohne Probe in den letzten 7 Tagen: zuerst die mit mp3, darin die mit den meisten Momenten. url ist eine Adresse, die auch abgespielt wird. */
export function probeTargets(moments: Item[], all: Verdicts, now: number): { host: string; url: string }[] {
  const by = new Map<string, { host: string; url: string; mp3: number; n: number }>();
  for (const m of moments) {
    if (formOf(m) !== 'audio') continue;
    const host = hostOf(m);
    if (!host || fresh(all[host], now)) continue;
    const mp3 = formatOf(m) === 'mp3' ? 1 : 0;
    const e = by.get(host);
    if (!e) by.set(host, { host, url: m.hls!, mp3, n: 1 });
    else {
      if (mp3 && !e.mp3) e.url = m.hls!;
      e.mp3 += mp3;
      e.n++;
    }
  }
  return [...by.values()].sort((a, b) => b.mp3 - a.mp3 || b.n - a.n).map(({ host, url }) => ({ host, url }));
}

/** Eine Anfrage über zwei Bytes. Nur die Kopfzeilen zählen, der Rest wird abgebrochen. */
export async function probeSave(url: string, fetchFn: typeof fetch, timeoutMs = PROBE_TIMEOUT_MS): Promise<'ok' | Fail> {
  const ac = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Eigenes Ende, auch falls der Abruf auf den Abbruch nicht reagiert
  const late = new Promise<'timeout'>((res) => {
    timer = setTimeout(() => res('timeout'), timeoutMs);
  });
  const ask = (async (): Promise<'ok' | Fail> => {
    try {
      const res = await fetchFn(url, { method: 'GET', mode: 'cors', credentials: 'omit', cache: 'no-store', headers: { Range: 'bytes=0-1' }, signal: ac.signal });
      if (res.status !== 206) return 'range';
      // Content-Range ist nur mit Access-Control-Expose-Headers lesbar, Content-Length immer (der Vorlader prüft damit auf Abbruch)
      const ranged = /^bytes \d+-\d+\/(\d+|\*)$/.test(res.headers.get('content-range') ?? '');
      return ranged || Number(res.headers.get('content-length')) > 0 ? 'ok' : 'length';
    } catch {
      return 'cors';
    }
  })();
  try {
    return await Promise.race([ask, late]);
  } finally {
    clearTimeout(timer);
    ac.abort();
  }
}

export async function runAudioOffline(moments: Item[], d: Deps): Promise<void> {
  await d.sleep(START_DELAY_MS);
  while (!d.visible()) await d.sleep(RECHECK_MS);
  d.log(countLine(moments, readVerdicts(d.storage), d.now()));
  // Ohne Speicher ließe sich "einmal pro 7 Tage" nicht halten
  if (!d.probe || !d.storage) return;

  const write = (host: string, e: Verdict | null): boolean => {
    const all = readVerdicts(d.storage);
    if (e) all[host] = e;
    else delete all[host];
    try {
      d.storage!.setItem(SAVE_KEY, JSON.stringify(all));
      return true;
    } catch {
      return false;
    }
  };
  const n: Record<'ok' | Fail, number> = { ok: 0, cors: 0, range: 0, length: 0, timeout: 0 };
  let sent = 0;
  for (const { host, url } of probeTargets(moments, readVerdicts(d.storage), d.now())) {
    if (sent >= PROBE_MAX) break;
    if (sent > 0) await d.sleep(PROBE_GAP_MS);
    while (!d.visible() || !d.online() || d.busy()) await d.sleep(RECHECK_MS);
    const t = d.now();
    // Vor dem Abruf merken: auch ein Neustart mitten in der Probe fragt denselben Host nicht noch einmal
    if (!write(host, { t })) break;
    sent++;
    const r = await probeSave(url, d.fetchFn);
    // Netz weg: der Host wurde nicht erreicht, neuer Versuch beim nächsten Start
    if (r !== 'ok' && !d.online()) {
      write(host, null);
      continue;
    }
    // Verdeckt hält iOS das Netz an: ein Fehlschlag sagt dann nichts über den Host
    if (r !== 'ok' && !d.visible()) continue;
    n[r]++;
    write(host, r === 'ok' ? { t, v: 'ok' } : { t, v: 'bad', why: r });
  }
  const bad = n.cors + n.range + n.length + n.timeout;
  if (sent > 0) d.log(`audio-offline: probed ${n.ok + bad} ok ${n.ok} bad ${bad} (cors ${n.cors} range ${n.range} length ${n.length} timeout ${n.timeout})`);
}

// ---- Browser-Einbindung ----

/** Nach einer Berührung oder einem play() so lange keine Probe */
export const QUIET_MS = 2000;
let started = false;

/** Einmal je App-Start, blockiert nichts */
export function startAudioOffline(moments: Moment[]): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  let touched = 0;
  const touch = () => {
    touched = performance.now();
  };
  for (const type of ['play', 'pointerdown', 'pointerup', 'keydown']) document.addEventListener(type, touch, { capture: true, passive: true });
  let storage: Deps['storage'] = null;
  try {
    storage = localStorage;
  } catch {
    /* gesperrt: nur zählen */
  }
  void runAudioOffline(moments, {
    fetchFn: (...a) => fetch(...a),
    now: () => Date.now(),
    storage,
    visible: () => document.visibilityState === 'visible',
    online: () => isOnline(),
    busy: () =>
      performance.now() - touched < QUIET_MS ||
      !!document.querySelector('[data-moving]') ||
      [...document.querySelectorAll<HTMLMediaElement>('audio, video')].some((e) => !e.paused && (e.seeking || e.readyState < 3)),
    sleep: (ms) => new Promise((res) => window.setTimeout(res, ms)),
    log: (l) => diagLog.push(l),
    // Unter Automatisierung (e2e, navigator.webdriver) geht keine Anfrage an fremde Hosts
    probe: AUDIO_PROBE && !navigator.webdriver,
  }).catch(() => {});
}
