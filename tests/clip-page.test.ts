import { describe, expect, it } from 'vitest';
import { cueAt, nextTempo, pageTitle, playRejectionFails, seekTo, tempoLabel, vmOfPayload, vmOfRecord } from '../src/clip/vm';
import type { ClipRecord } from '../src/share/clipsec';

// Regeln der Clip-Seite (Runde 66, Teil C). Die Gestaltung prüft tests/e2e/clippage.mjs in WebKit bei 393 x 852.
const rec: ClipRecord = { v: 2, f: 'audio', s: 'https://cdn.example.org/ep1.mp3', a: 120, b: 185.5, l: 'en', d: 'ltr', h: 'Example hook', c: 'Example Channel', e: 'Episode 1', u: 'https://podcast.example.org/ep1', r: 'beat', q: [[0, 'one'], [3, 'two'], [6, 'three']] };

describe('Clip-Seite: Datensatz zur Anzeige', () => {
  it('Audio: Kanal, Folge, Bereich, Untertitel, Link zur Folge', () => {
    const v = vmOfRecord(rec);
    expect(v).toMatchObject({ form: 'audio', channel: 'Example Channel', episode: 'Episode 1', area: 'beat', openUrl: 'https://podcast.example.org/ep1', cues: rec.q });
    expect(v.text).toBeUndefined();
    expect(pageTitle(v)).toBe('Example hook · Example Channel');
  });
  it('Text: Ausschnitt statt Untertitel, YouTube: Titelbild und Link mit Zeitstempel', () => {
    const t = vmOfRecord({ ...rec, f: 'text', s: 'https://example.org/a', u: undefined, x: 'One.\nTwo.', q: undefined });
    expect(t).toMatchObject({ text: 'One.\nTwo.', openUrl: 'https://example.org/a' });
    expect(t.cues).toBeUndefined();
    const y = vmOfRecord({ ...rec, f: 'video', s: 'dQw4w9WgXcQ', u: undefined });
    expect(y.thumb).toBe('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
    expect(y.openUrl).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=120');
  });
  it('alter Link: weder Hostname als Kanal noch Bereich', () => {
    const v = vmOfPayload({ v: 1, form: 'audio', src: 'https://cdn.example.org/ep1.mp3', start: 3, end: 7, hook: 'Old', lang: 'en', dir: 'ltr' });
    expect(v.channel).toBeUndefined();
    expect(v.area).toBeUndefined();
    expect(pageTitle(v)).toBe('Old');
    expect(v.openUrl).toBe('https://cdn.example.org/ep1.mp3#t=3');
  });
});

describe('Clip-Seite: Untertitel, Tempo, Springen', () => {
  const q: [number, string][] = [[0, 'one'], [3, 'two'], [6, 'three']];
  it('Zeile wechselt mit der Zeit ab Ausschnittsanfang, die nächste steht darunter', () => {
    expect(cueAt(q, 0)).toEqual({ now: 'one', next: 'two' });
    expect(cueAt(q, 2.9)).toEqual({ now: 'one', next: 'two' });
    expect(cueAt(q, 3)).toEqual({ now: 'two', next: 'three' });
    expect(cueAt(q, 99)).toEqual({ now: 'three', next: '' });
    expect(cueAt([[2, 'late']], 0)).toEqual({ now: '', next: 'late' });
  });
  it('Tempo schaltet 1x, 1.5x, 2x, 1x durch', () => {
    expect([1, 1.5, 2].map(nextTempo)).toEqual([1.5, 2, 1]);
    expect(tempoLabel(1.5)).toBe('1.5x');
  });
  it('Tipp auf den Balken bleibt im Ausschnitt', () => {
    expect(seekTo(0.5, 10, 20)).toBe(15);
    expect(seekTo(-1, 10, 20)).toBe(10);
    expect(seekTo(2, 10, 20)).toBe(20);
  });
});

describe('Clip-Seite: abgelehnter Start', () => {
  it('AbortError (pause kam dem Start zuvor) zeigt keinen Fehler, alles andere schon', () => {
    expect(playRejectionFails(new DOMException('interrupted', 'AbortError'))).toBe(false);
    expect(playRejectionFails({ name: 'AbortError' })).toBe(false);
    expect(playRejectionFails(new DOMException('no source', 'NotSupportedError'))).toBe(true);
    expect(playRejectionFails(new DOMException('gesture', 'NotAllowedError'))).toBe(true);
    expect(playRejectionFails(undefined)).toBe(true);
  });
});
