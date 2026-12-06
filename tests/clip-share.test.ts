import { describe, expect, it } from 'vitest';
import { clipIdOf, loadClip, openClip, parseShortHash, payloadOfRecord, shardName, shortHash, validateRecord } from '../src/share/clipsec';
import { decodePayload, encodePayload, payloadOf, shareOf } from '../src/share/link';
import type { Moment } from '../src/moments/types';

// Dieselben Vektoren wie tests/clip-share.test.ts in core-content (Pipeline-Seite, Testschlüssel mit festem Bytewert). Beide Seiten prüfen gegen denselben Wert.
const MOMENT_ID = 'pod-example:120';
const VECTOR = {
  sk: 'mRIuyul8tBgkmQxc',
  cid: '3kYaz-g',
  sealed:
    'O5T5NApBm8XXH5dX0M4uT0TSbjfmnllInDTnnCJFXFGEfZgAaCS3CZzQJwLV37QYSNqcm1Uj3rRBprOnNdaK7a8UtKXb1-KuJbNO3HqqJyy4ByjQjZwHpSy8VYcMP4-eccrFQ_oMp5ErBc5yorP0fIVvcLYDq5lPEjsE0ostkgAOKeQF4ifiCLgvBzSYgp5HnHzk5tVbMY44Rbsi-3h4oHilj3mVF3pswwWVyULdwUIEqIVN1RW4chXG6lNWNQP6fwg5Lcy9Te5CREpgYbu3zgEI4uM_J7h1V3pgq0kZZK99p2b2Pla84Z2JUo-QsFz5IYb6Pk-fTaEOGcGDzuP0VdOkctG5qUM9FEsJcfFcb1ueJMNlmoJM',
};
const REC = { v: 2, f: 'audio', s: 'https://cdn.example.org/ep1.mp3', a: 120, b: 185.5, l: 'ar', d: 'rtl', h: 'العين لا تنام', c: 'Example Channel', e: 'Episode 1', u: 'https://podcast.example.org/ep1', r: 'brain', q: [[0, 'Line one'], [3.2, 'Line two']] };

const base: Moment = {
  id: MOMENT_ID, videoId: 'pod-example', start: 120, end: 185, channel: 'Example Channel', videoTitle: 'Episode 1', area: 'brain', topic: 'augen', hook: 'العين لا تنام',
  kind: 'regel', createdAt: '2026-10-20T00:00:00Z', form: 'audio', audio: true, hls: 'https://cdn.example.org/ep1.mp3', url: 'https://podcast.example.org/ep1', lang: 'ar',
};

describe('clip-share (App): Entschlüsseln gegen den festen Vektor', () => {
  it('cid aus der Moment-ID, Teildatei aus dem ersten Byte', async () => {
    expect(await clipIdOf(MOMENT_ID)).toBe(VECTOR.cid);
    expect(shardName(VECTOR.cid)).toBe('de');
  });
  it('das Chiffrat der Pipeline ergibt denselben Inhalt', async () => {
    expect(await openClip(VECTOR.sk, VECTOR.sealed)).toEqual(REC);
  });
  it('falsches oder verstümmeltes Geheimnis und beschädigtes Chiffrat ergeben null', async () => {
    expect(await openClip('AAAAAAAAAAAAAAAA', VECTOR.sealed)).toBeNull();
    expect(await openClip('kurz', VECTOR.sealed)).toBeNull();
    expect(await openClip(VECTOR.sk, VECTOR.sealed.slice(0, -3) + 'AAA')).toBeNull();
    expect(await openClip(VECTOR.sk, 'AAAA')).toBeNull();
  });
  it('Datensatz mit fremder Quelle (javascript:) wird abgelehnt', () => {
    expect(validateRecord({ ...REC, s: 'javascript:alert(1)' })).toBeNull();
    expect(validateRecord({ ...REC, v: 1 })).toBeNull();
    expect(validateRecord({ ...REC, u: 'javascript:x' })!.u).toBeUndefined();
    expect(payloadOfRecord(validateRecord(REC)!)).toMatchObject({ form: 'audio', channel: 'Example Channel', episode: 'Episode 1', start: 120, end: 185, dir: 'rtl' });
  });
});

describe('clip-share (App): Link', () => {
  it('kurzer Link hat höchstens 70 Zeichen bei der Basis https://amrsaad.github.io/core, und die Seite liest ihn zurück', async () => {
    const b = (await shareOf({ ...base, sk: VECTOR.sk }, 'https://amrsaad.github.io', '/core/'))!;
    expect(b.url).toBe(`https://amrsaad.github.io/core/clip/#${shortHash(VECTOR.cid, VECTOR.sk)}`);
    expect(b.url.length).toBeLessThanOrEqual(70);
    expect(b.url).not.toContain('pod-example');
    expect(parseShortHash(b.url.split('#')[1]!)).toEqual({ cid: VECTOR.cid, sk: VECTOR.sk });
  });
  it('ohne sk bleibt der lange Link, alte Links (z, j, lang) werden weiter gelesen', async () => {
    const b = (await shareOf(base, 'https://amrsaad.github.io', '/core/'))!;
    expect(b.url.length).toBeGreaterThan(100);
    expect(b.url.split('#')[1]![0]).toMatch(/[zj]/);
    const p = payloadOf(base)!;
    expect(await decodePayload(`#${await encodePayload(p)}`)).toMatchObject({ form: 'audio', hook: p.hook, start: 120 });
    expect(await decodePayload(b.url.split('#')[1]!)).toMatchObject({ hook: p.hook });
    // ein ungültiges sk fällt auf den langen Link zurück
    expect((await shareOf({ ...base, sk: 'zu-kurz' }, 'https://amrsaad.github.io', '/core/'))!.url.length).toBeGreaterThan(100);
  });
  it('die Clip-Seite liest die kurze Form nicht als alten Link', async () => {
    expect(await decodePayload(`#${shortHash(VECTOR.cid, VECTOR.sk)}`)).toBeNull();
  });
});

describe('clip-share (App): Laden', () => {
  const shardRes = (o: unknown, status = 200) => async () => new Response(JSON.stringify(o), { status });
  const hash = `#${shortHash(VECTOR.cid, VECTOR.sk)}`;
  it('findet den Datensatz in der Teildatei und fragt den richtigen Pfad', async () => {
    let asked = '';
    const f = (async (u: string) => { asked = u; return new Response(JSON.stringify({ [VECTOR.cid]: VECTOR.sealed, other: 'x' })); }) as unknown as typeof fetch;
    const r = await loadClip(hash, '/core/', f);
    expect(asked).toBe('/core/moments/clips/de.json');
    expect(r).toEqual({ ok: true, rec: REC });
  });
  it('Fehlerfälle: nicht gefunden (404 oder cid fehlt), Netzfehler, Entschlüsselung', async () => {
    expect(await loadClip(hash, '/core/', shardRes({}, 404) as unknown as typeof fetch)).toEqual({ ok: false, error: 'notfound' });
    expect(await loadClip(hash, '/core/', shardRes({ other: 'x' }) as unknown as typeof fetch)).toEqual({ ok: false, error: 'notfound' });
    expect(await loadClip(hash, '/core/', (async () => { throw new TypeError('offline'); }) as unknown as typeof fetch)).toEqual({ ok: false, error: 'network' });
    expect(await loadClip(hash, '/core/', shardRes({}, 500) as unknown as typeof fetch)).toEqual({ ok: false, error: 'network' });
    expect(await loadClip(`#${shortHash(VECTOR.cid, 'AAAAAAAAAAAAAAAA')}`, '/core/', shardRes({ [VECTOR.cid]: VECTOR.sealed }) as unknown as typeof fetch)).toEqual({ ok: false, error: 'decrypt' });
    expect(await loadClip(hash, '/core/', (async () => new Response('<!doctype html>')) as unknown as typeof fetch)).toEqual({ ok: false, error: 'notfound' });
    expect(await loadClip('#zabc', '/core/')).toBeNull();
  });
});
