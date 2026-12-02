// Runde 61: kleine Titelbild-Variante (coverSmall) und Vorlade-Logik (coverPreload)
import { describe, expect, it } from 'vitest';
import { coverSmall } from '../src/moments/coverSmall';
import { createPreloader, type ImgLike } from '../src/moments/coverPreload';

describe('coverSmall', () => {
  it('sndcdn original wird t500x500', () => {
    expect(coverSmall('https://i1.sndcdn.com/artworks-abc-original.jpg')).toBe('https://i1.sndcdn.com/artworks-abc-t500x500.jpg');
  });
  it('sndcdn t3000x3000 wird t500x500', () => {
    expect(coverSmall('https://i1.sndcdn.com/artworks-abc-t3000x3000.jpg')).toBe('https://i1.sndcdn.com/artworks-abc-t500x500.jpg');
  });
  it('png bleibt png', () => {
    expect(coverSmall('https://i1.sndcdn.com/artworks-abc-original.png')).toBe('https://i1.sndcdn.com/artworks-abc-t500x500.png');
    expect(coverSmall('https://i1.sndcdn.com/artworks-abc-t300x300.png')).toBe('https://i1.sndcdn.com/artworks-abc-t500x500.png');
  });
  it('fremder Host bleibt unverändert', () => {
    const u = 'https://img.example.test/artworks-abc-original.jpg';
    expect(coverSmall(u)).toBe(u);
    const v = 'https://i2.sndcdn.com/artworks-abc-original.jpg';
    expect(coverSmall(v)).toBe(v);
  });
  it('Adresse mit Query bleibt unverändert, wenn das Muster nicht passt', () => {
    const u = 'https://i1.sndcdn.com/artworks-abc.jpg?v=3';
    expect(coverSmall(u)).toBe(u);
    const w = 'https://i1.sndcdn.com/artworks-abc-original.webp';
    expect(coverSmall(w)).toBe(w);
  });
});

function fake() {
  const made: (ImgLike & { fire: (ok: boolean) => void })[] = [];
  let t = 0;
  const p = createPreloader({
    now: () => t,
    make: () => {
      const im = {
        referrerPolicy: '', decoding: '', onload: null as ImgLike['onload'], onerror: null as ImgLike['onerror'], src: '',
        fire(ok: boolean) { (ok ? this.onload : this.onerror)?.(new Event(ok ? 'load' : 'error')); },
      };
      made.push(im);
      return im;
    },
  });
  return { p, made, tick: (ms: number) => { t += ms; } };
}

describe('Vorladen', () => {
  it('fordert jede Adresse nur einmal an', () => {
    const { p, made } = fake();
    p.request('https://x.test/a.jpg');
    p.request('https://x.test/a.jpg');
    expect(made.length).toBe(1);
    made[0].fire(true);
    p.request('https://x.test/a.jpg');
    expect(made.length).toBe(1);
  });
  it('setzt Referrer-Regel und Dekodierung wie das sichtbare Bild', () => {
    const { p, made } = fake();
    p.request('https://x.test/a.jpg');
    expect(made[0].referrerPolicy).toBe('no-referrer');
    expect(made[0].decoding).toBe('async');
    expect(made[0].src).toBe('https://x.test/a.jpg');
  });
  it('höchstens 2 laufen gleichzeitig, die Schlange läuft nach', () => {
    const { p, made } = fake();
    for (const n of ['a', 'b', 'c', 'd']) p.request(`https://x.test/${n}.jpg`);
    expect(made.length).toBe(2);
    expect(p.active()).toBe(2);
    expect(p.waiting()).toBe(2);
    made[0].fire(true);
    expect(made.length).toBe(3);
    expect(p.active()).toBe(2);
    made[1].fire(false);
    expect(made.length).toBe(4);
    expect(p.waiting()).toBe(0);
  });
  it('meldet Erfolg mit Zeit, Fehler als ok=false', () => {
    const { p, made, tick } = fake();
    const got: [boolean, number][] = [];
    p.request('https://x.test/a.jpg', (ok, ms) => got.push([ok, ms]));
    p.request('https://x.test/b.jpg', (ok, ms) => got.push([ok, ms]));
    tick(120);
    made[0].fire(true);
    tick(30);
    made[1].fire(false);
    expect(got).toEqual([[true, 120], [false, 150]]);
  });
  it('meldet je Bild nur einmal', () => {
    const { p, made } = fake();
    let n = 0;
    p.request('https://x.test/a.jpg', () => n++);
    made[0].fire(true);
    made[0].fire(false);
    expect(n).toBe(1);
  });
});
