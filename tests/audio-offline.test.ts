// Runde 98: Messung "wie viel Audio wäre speicherbar". Alles mit nachgebautem fetch, Uhr, Speicher und Sichtbarkeit, kein Netz.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { countLine, formatOf, probeSave, readVerdicts, runAudioOffline, SAVE_KEY, VERDICT_MS, type Deps } from '../src/moments/audioOffline';

const mk = (hls: string | undefined, form: 'audio' | 'video' = 'audio') => ({ form, hls, videoId: 'x' }) as Parameters<typeof formatOf>[0];

type Kind = 'ok' | 'len' | 'full' | 'nolength' | 'cors' | 'hang';
const answer = (k: Kind): Promise<Response> => {
  const head: Record<string, Record<string, string>> = { ok: { 'content-range': 'bytes 0-1/1000' }, len: { 'content-length': '2' }, full: { 'content-length': '900000' }, nolength: {} };
  if (k === 'cors') return Promise.reject(new TypeError('Load failed'));
  if (k === 'hang') return new Promise(() => {});
  return Promise.resolve({ status: k === 'full' ? 200 : 206, headers: new Headers(head[k]) } as Response);
};

/** Umgebung mit eigener Uhr: sleep stellt die Uhr vor, steps läuft bei jedem sleep */
function env(plan: (host: string) => Kind = () => 'ok') {
  const e = {
    t: 1_000_000,
    visible: true,
    online: true,
    busy: false,
    probe: true,
    store: new Map<string, string>(),
    calls: [] as { url: string; at: number; init: RequestInit }[],
    lines: [] as string[],
    onSleep: (() => {}) as () => void,
    onFetch: (() => {}) as () => void,
  };
  const d: Deps = {
    fetchFn: ((url: string, init: RequestInit) => {
      e.calls.push({ url, at: e.t, init });
      e.onFetch();
      return answer(plan(new URL(url).hostname));
    }) as unknown as typeof fetch,
    now: () => e.t,
    storage: { getItem: (k) => e.store.get(k) ?? null, setItem: (k, v) => void e.store.set(k, v) },
    visible: () => e.visible,
    online: () => e.online,
    busy: () => e.busy,
    sleep: async (ms) => {
      e.t += ms;
      e.onSleep();
    },
    log: (l) => void e.lines.push(l),
    get probe() {
      return e.probe;
    },
  };
  return { e, d };
}

const many = (n: number) => Array.from({ length: n }, (_, i) => mk(`https://h${i}.secret.test/a.mp3`));

afterEach(() => vi.useRealTimers());

describe('Zählung', () => {
  const pool = [
    mk('https://a.test/1.mp3'),
    mk('https://a.test/2.MP3?x=1'),
    mk('https://b.test/1.mp3'),
    mk('https://b.test/1.m4a'),
    mk('https://a.test/m.m3u8'),
    mk('https://c.test/play?id=3'),
    mk(undefined),
    mk('https://video.test/1.mp3', 'video'),
  ];

  it('Formate, Hosts, Urteile und savable im festen Zeilenformat', () => {
    const all = { 'a.test': { t: 0, v: 'ok' as const }, 'b.test': { t: 0, v: 'bad' as const, why: 'cors' as const } };
    expect(countLine(pool, all, 1000)).toBe('audio-offline: moments 7 mp3 3 m4a 1 hls 1 other 2 | hosts 3 ok 1 bad 1 unknown 1 | savable 2 of 7');
  });

  it('savable nur mit zerlegbarem Format und Urteil ok, ein altes Urteil zählt als unbekannt', () => {
    const all = { 'a.test': { t: 0, v: 'ok' as const } };
    expect(countLine([mk('https://a.test/1.m4a'), mk('https://a.test/1.m3u8')], all, 1)).toContain('savable 0 of 2');
    expect(countLine([mk('https://a.test/1.mp3')], all, VERDICT_MS)).toContain('ok 0 bad 0 unknown 1 | savable 0 of 1');
  });
});

describe('Probe', () => {
  it.each([
    ['ok', 'ok'],
    ['len', 'ok'],
    ['full', 'range'],
    ['nolength', 'length'],
    ['cors', 'cors'],
  ] as const)('Antwort %s ergibt %s', async (kind, want) => {
    expect(await probeSave('https://a.test/1.mp3', (() => answer(kind)) as unknown as typeof fetch)).toBe(want);
  });

  it('Zeitlimit 6 s: timeout und Abbruch, auch wenn der Abruf nie antwortet', async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const p = probeSave('https://a.test/1.mp3', ((_u: string, i: RequestInit) => ((signal = i.signal!), answer('hang'))) as unknown as typeof fetch);
    await vi.advanceTimersByTimeAsync(6000);
    expect(await p).toBe('timeout');
    expect(signal!.aborted).toBe(true);
  });

  it('kleinste Anfrage an die Abspieladresse, Rumpf wird abgebrochen', async () => {
    const { e, d } = env();
    await runAudioOffline([mk('https://a.test/track/redirect.mp3?src=1')], d);
    expect(e.calls).toHaveLength(1);
    expect(e.calls[0].url).toBe('https://a.test/track/redirect.mp3?src=1');
    expect(e.calls[0].init).toMatchObject({ method: 'GET', mode: 'cors', credentials: 'omit', cache: 'no-store', headers: { Range: 'bytes=0-1' } });
    expect(e.calls[0].init.signal!.aborted).toBe(true);
  });
});

describe('Drosselung', () => {
  it('erst nach 5 s, höchstens 6 Hosts, mindestens 3 s Abstand, zweite Zeile ohne Hostnamen', async () => {
    const plan: Kind[] = ['ok', 'ok', 'cors', 'full', 'nolength', 'ok'];
    const { e, d } = env((h) => plan[Number(/^h(\d+)/.exec(h)![1])] ?? 'ok');
    const t0 = e.t;
    await runAudioOffline(many(9), d);
    expect(e.calls).toHaveLength(6);
    expect(e.calls[0].at - t0).toBeGreaterThanOrEqual(5000);
    for (let i = 1; i < 6; i++) expect(e.calls[i].at - e.calls[i - 1].at).toBeGreaterThanOrEqual(3000);
    expect(e.lines).toEqual([
      'audio-offline: moments 9 mp3 9 m4a 0 hls 0 other 0 | hosts 9 ok 0 bad 0 unknown 9 | savable 0 of 9',
      'audio-offline: probed 6 ok 3 bad 3 (cors 1 range 1 length 1 timeout 0)',
    ]);
    expect(e.lines.join()).not.toMatch(/secret|\.test|h0/);
  });

  it('Zeitlimit wird als timeout gezählt', async () => {
    vi.useFakeTimers();
    const { e, d } = env(() => 'hang');
    const p = runAudioOffline(many(1), d);
    await vi.advanceTimersByTimeAsync(6000);
    await p;
    expect(e.lines[1]).toBe('audio-offline: probed 1 ok 0 bad 1 (cors 0 range 0 length 0 timeout 1)');
  });

  it('je Host höchstens einmal pro 7 Tage, danach wieder', async () => {
    const { e, d } = env();
    const pool = many(8);
    await runAudioOffline(pool, d);
    await runAudioOffline(pool, d);
    expect(e.calls).toHaveLength(8);
    await runAudioOffline(pool, d);
    expect(e.calls).toHaveLength(8);
    expect(e.lines.at(-1)).toContain('ok 8 bad 0 unknown 0 | savable 8 of 8');
    e.t += VERDICT_MS;
    await runAudioOffline(pool, d);
    expect(e.calls).toHaveLength(14);
  });

  it.each(['visible', 'online', 'busy'] as const)('wartet, solange %s nicht passt', async (key) => {
    const { e, d } = env();
    e[key] = key === 'busy';
    let sleeps = 0;
    e.onSleep = () => {
      if (++sleeps < 10) return;
      expect(e.calls).toHaveLength(0);
      e[key] = key !== 'busy';
    };
    await runAudioOffline(many(1), d);
    expect(sleeps).toBeGreaterThanOrEqual(10);
    expect(e.calls).toHaveLength(1);
  });

  it('Netz weg während der Probe: kein Urteil, nichts gemerkt', async () => {
    const { e, d } = env(() => 'cors');
    e.onFetch = () => (e.online = false);
    await runAudioOffline(many(1), d);
    expect(readVerdicts(d.storage)).toEqual({});
    expect(e.lines[1]).toContain('probed 0 ok 0 bad 0');
  });

  it('verdeckt während der Probe: kein Urteil, aber 7 Tage kein zweiter Abruf', async () => {
    const { e, d } = env(() => 'cors');
    e.onFetch = () => (e.visible = false);
    e.onSleep = () => (e.visible = true);
    await runAudioOffline(many(1), d);
    await runAudioOffline(many(1), d);
    expect(e.calls).toHaveLength(1);
    expect(countLine(many(1), readVerdicts(d.storage), e.t)).toContain('unknown 1');
  });

  it('Ausschalter: Zählzeile ja, Abrufe nein', async () => {
    const { e, d } = env();
    e.probe = false;
    await runAudioOffline(many(3), d);
    expect(e.calls).toHaveLength(0);
    expect(e.lines).toHaveLength(1);
    expect(e.store.has(SAVE_KEY)).toBe(false);
  });

  it('der Speicher der Lautheitsregelung bleibt unberührt', async () => {
    const { e, d } = env(() => 'full');
    e.store.set('core.level.cors', '{"h0.secret.test":"ok"}');
    await runAudioOffline(many(1), d);
    expect(e.store.get('core.level.cors')).toBe('{"h0.secret.test":"ok"}');
  });
});
