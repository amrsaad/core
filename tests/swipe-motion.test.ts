// Runde 89: Rechenregeln des Kartenwechsels in der Handy-Ansicht (swipeMotion.ts) und ihre Verdrahtung im Feed (Quelltext-Prüfung, kein Browser).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COMMIT_FRACTION, COMMIT_VELOCITY, decideRelease, dragOffset, FingerVelocity, GLIDE_K_MIN, GLIDE_MAX_MS, GLIDE_MIN_MS, GLIDE_REST_PX, GLIDE_SAFETY_MS, GLIDE_FLOOR_MS, glideFrames, glidePlan, glideProgress, RUBBER_FACTOR, VELOCITY_WINDOW_MS } from '../src/moments/swipeMotion';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const H = 956;

describe('Runde 89: Ziehen', () => {
  it('folgt dem Finger 1:1, höchstens eine Höhe', () => {
    expect(dragOffset(-123, H, true, true)).toBe(-123);
    expect(dragOffset(88, H, true, true)).toBe(88);
    expect(dragOffset(-5000, H, true, true)).toBe(-H);
    expect(dragOffset(5000, H, true, true)).toBe(H);
    expect(dragOffset(0, H, true, true)).toBe(0);
  });
  it('am Listenanfang und -ende Gummiband mit Faktor 0,35', () => {
    expect(RUBBER_FACTOR).toBe(0.35);
    expect(dragOffset(200, H, true, false)).toBeCloseTo(70, 6);
    expect(dragOffset(-200, H, false, true)).toBeCloseTo(-70, 6);
    // nur die Seite ohne Nachbar ist gebremst
    expect(dragOffset(-200, H, true, false)).toBe(-200);
  });
});

describe('Runde 89: Loslassen', () => {
  it('Schwellen: 22 Prozent der Höhe, 0,45 px/ms', () => {
    expect(COMMIT_FRACTION).toBe(0.22);
    expect(COMMIT_VELOCITY).toBe(0.45);
  });
  it('Strecke über 22 Prozent wechselt, darunter ohne Tempo nicht', () => {
    expect(decideRelease(-0.23 * H, 0, H, true, true)).toBe('next');
    expect(decideRelease(0.23 * H, 0, H, true, true)).toBe('prev');
    expect(decideRelease(-0.21 * H, 0, H, true, true)).toBe('stay');
    expect(decideRelease(0.21 * H, -0.1, H, true, true)).toBe('stay');
  });
  it('Tempo über 0,45 px/ms in Wischrichtung wechselt, auch über kurze Strecke', () => {
    expect(decideRelease(-60, -0.46, H, true, true)).toBe('next');
    expect(decideRelease(60, 0.46, H, true, true)).toBe('prev');
    expect(decideRelease(-60, -0.44, H, true, true)).toBe('stay');
    expect(decideRelease(60, 0.44, H, true, true)).toBe('stay');
  });
  it('Zittern blättert nie (unter 10 px), Tempo gegen die Zugrichtung lässt die Karte stehen', () => {
    expect(decideRelease(-4, -2, H, true, true)).toBe('stay');
    expect(decideRelease(-0.5 * H, 0.6, H, true, true)).toBe('stay');
    expect(decideRelease(0, 0, H, true, true)).toBe('stay');
  });
  it('ohne Nachbarkarte bleibt sie immer', () => {
    expect(decideRelease(-0.5 * H, -2, H, false, true)).toBe('stay');
    expect(decideRelease(0.5 * H, 2, H, true, false)).toBe('stay');
  });
});

describe('Runde 89: Tempo aus den letzten 80 ms', () => {
  it('rechnet nur mit Punkten im Fenster', () => {
    expect(VELOCITY_WINDOW_MS).toBe(80);
    const v = new FingerVelocity();
    // langsam bis t=100 (0,1 px/ms), dann schnell (1 px/ms) in den letzten 60 ms
    for (let t = 0; t <= 100; t += 20) v.push(t, -0.1 * t);
    for (let t = 120; t <= 160; t += 20) v.push(t, -10 - (t - 100));
    // Fenster 80..160: Punkte t=80 (y -8) bis t=160 (y -70): 62 px in 80 ms
    expect(v.at()).toBeCloseTo(-62 / 80, 6);
  });
  it('Finger stand still: nur der letzte Punkt im Fenster ergibt 0', () => {
    const v = new FingerVelocity();
    v.push(0, 0);
    v.push(10, -50);
    v.push(200, -50);
    expect(v.at()).toBe(0);
  });
  it('weniger als zwei Punkte: 0, reset leert', () => {
    const v = new FingerVelocity();
    expect(v.at()).toBe(0);
    v.push(0, 0);
    expect(v.at()).toBe(0);
    v.push(16, 8);
    expect(v.at()).toBeCloseTo(0.5, 6);
    v.reset();
    expect(v.at()).toBe(0);
  });
});

describe('Runde 90: Schlussbewegung mit dem Tempo des Fingers', () => {
  it('Grenzen', () => {
    expect(GLIDE_MIN_MS).toBe(110);
    expect(GLIDE_MAX_MS).toBe(180);
    expect(GLIDE_K_MIN).toBe(3);
    expect(GLIDE_FLOOR_MS).toBe(90);
    expect(GLIDE_SAFETY_MS).toBe(250);
  });
  it('Dauer aus Reststrecke und Tempo, 110 bis 180 ms bei normalem Tempo', () => {
    for (const [rest, speed] of [[380, 1.38], [700, 1.9], [600, 0.5], [300, 0.1], [500, 2.5], [700, 0]] as const) {
      const d = glidePlan(rest, speed).duration;
      expect(d).toBeGreaterThanOrEqual(GLIDE_MIN_MS);
      expect(d).toBeLessThanOrEqual(GLIDE_MAX_MS);
    }
    // schneller Finger über kurzer Reststrecke: kürzer als 110, nie unter 90
    const fast = glidePlan(40, 3);
    expect(fast.duration).toBeLessThan(GLIDE_MIN_MS);
    expect(fast.duration).toBeGreaterThanOrEqual(GLIDE_FLOOR_MS);
  });
  it('reduzierte Bewegung und nichts zu fahren: Dauer 0', () => {
    expect(glidePlan(500, 1, true).duration).toBe(0);
    expect(glidePlan(0, 1).duration).toBe(0);
    expect(glidePlan(GLIDE_REST_PX, 1).duration).toBe(0);
  });
  it('Starttempo mindestens Fingertempo, zügiger Anlauf (Runde 92)', () => {
    for (const [rest, speed] of [[380, 1.38], [717, 1.91], [600, 0.8], [90, 2.5], [250, 4.8]] as const) {
      const plan = glidePlan(rest, speed);
      // Runde 92: Anfangssteigung nie unter GLIDE_K_MIN, das Starttempo liegt beim Fingertempo oder darüber (die Karte springt los, sie zögert nie)
      expect(plan.k).toBeGreaterThanOrEqual(GLIDE_K_MIN);
      expect((plan.k * rest) / plan.duration).toBeGreaterThanOrEqual(speed - 0.05);
      const at = (ms: number) => rest * glideProgress(ms / plan.duration, plan.k);
      const v17 = (at(17) - at(0)) / 17;
      expect(v17 / speed).toBeGreaterThan(0.8);
      // nach 40 Prozent der Dauer sind mindestens 78 Prozent der Strecke gefahren
      expect(glideProgress(0.4, plan.k)).toBeGreaterThanOrEqual(0.78);
    }
  });
  it('kein Überschwingen: monoton gegen das Ziel, nie über das Ziel hinaus, Endtempo 0, letzter Punkt genau im Ziel', () => {
    for (const k of [0, 0.3, 1, 1.5, 2.9, 3, 4, 6]) {
      let prev = 0;
      for (let i = 1; i <= 200; i++) {
        const p = glideProgress(i / 200, k);
        expect(p).toBeGreaterThanOrEqual(prev - 1e-12);
        expect(p).toBeLessThanOrEqual(1 + 1e-12);
        prev = p;
      }
      expect(glideProgress(0, k)).toBe(0);
      expect(glideProgress(1, k)).toBeCloseTo(1, 10);
      expect((glideProgress(1, k) - glideProgress(1 - 1e-6, k)) / 1e-6).toBeLessThan(1e-3);
    }
    for (const [from, target, v] of [[-380, 0, 1.38], [-717, 0, 3], [-60, 0, 2.5], [200, 0, -2], [-100, -956, -1.5], [-300, -956, 0]] as const) {
      const rest = Math.abs(target - from);
      const plan = glidePlan(rest, Math.max(0, target > from ? v : -v));
      const f = glideFrames(from, target, plan);
      const sgn = Math.sign(from - target);
      let prev = Math.abs(from - target);
      for (const p of f) {
        const d = (p.y - target) * sgn;
        expect(d).toBeGreaterThanOrEqual(-1e-9);
        expect(d).toBeLessThanOrEqual(prev + 1e-9);
        prev = d;
      }
      expect(f[0].offset).toBe(0);
      expect(f[f.length - 1].offset).toBe(1);
      expect(f[f.length - 1].y).toBe(target);
      expect(f[0].y).toBeCloseTo(from, 6);
    }
  });
  it('Tempo gegen die Bewegungsrichtung zählt als 0 (kein Rückwärtsstart)', () => {
    const plan = glidePlan(400, 0);
    expect(plan.k).toBe(GLIDE_K_MIN);
    const f = glideFrames(-400, 0, plan);
    expect(f[1].y).toBeGreaterThanOrEqual(f[0].y - 1e-9);
  });
});

describe('Runde 89: Verdrahtung (Quelltext)', () => {
  const feed = read('src/moments/MomentFeed.tsx');
  const css = read('src/moments/phone/phone.css');
  const fn = feed.slice(feed.indexOf('const glideTo = '), feed.indexOf('/** Seite wechseln (dir 1'));
  it('Schlussbewegung: element.animate nur auf transform (linear, Stützpunkte aus der Feder), Ende über finish mit Sicherheits-Timeout, kein Style-Flush', () => {
    expect(fn).toContain('e.animate(frames, { duration: plan.duration, easing: \'linear\', fill: \'forwards\' })');
    expect(fn).toContain('transform: `translate3d(0, ${f.y}px, 0)`');
    expect(fn).toContain('anims[0].onfinish = end');
    expect(fn).toContain('window.setTimeout(end, plan.duration + GLIDE_SAFETY_MS)');
    expect(fn).not.toContain('offsetHeight');
    expect(fn).not.toContain('.style.transition');
    expect(fn).not.toMatch(/opacity|scale|\.style\.(top|left|height|width|margin|filter|boxShadow)/);
  });
  it('die Phone-Ansicht nutzt die neuen Regeln, Mac und Querformat die Feder', () => {
    expect(feed).toContain('phoneRef.current ? dragOffset(');
    expect(feed).toContain('ph89 ? decideRelease(');
    expect(feed).toContain('ph89 ? vel89.current.at() :');
    expect(feed).toContain('if (phoneRef.current) return glideTo(target, v, onCommit, () => worldToward(dir));');
    expect(feed).toContain('springTo(target, commitVelocity(mot.current.y - target, v * 1000, SPRING_COMMIT_WIDE), SPRING_COMMIT_WIDE, onCommit);');
  });
  it('goTo (Laden, Starten des neuen Moments) läuft erst im Ende-Rückruf der Schlussbewegung, playInGesture bleibt synchron im Loslassen', () => {
    const settle = feed.slice(feed.indexOf('const settle = '), feed.indexOf('/** Wechsel ohne Finger'));
    expect(settle.indexOf('goTo(next)')).toBeGreaterThan(settle.indexOf('const onCommit'));
    const up = feed.slice(feed.indexOf('const res = ph89'), feed.indexOf('settle(res ===', feed.indexOf('const res = ph89')));
    expect(up).toContain('playInGesture(idxRef.current + 1)');
    expect(up).toContain('playInGesture(idxRef.current - 1)');
  });
  it('die Vorschau bewegt sich nicht je Bild: keine Deckkraft, kein Versatz, nur sichtbar solange data-moving steht', () => {
    expect(feed).not.toContain('paintCards');
    expect(css).toContain('.ph-ghost { position: absolute; inset: 0; visibility: hidden; pointer-events: none; }');
    expect(css).toContain('.vfeed[data-moving] .ph-ghost { visibility: visible; }');
    expect(css).not.toMatch(/will-change: opacity/);
  });
});

describe('Runde 89b: Farbwelt wandert mit der Karte (Quelltext)', () => {
  const css = read('src/moments/phone/phone.css');
  const tokens = read('src/design/tokens.css');
  const feed = read('src/moments/MomentFeed.tsx');
  const content = read('src/moments/phone/PhoneContent.tsx');
  it('die Werte der drei Welten gelten am html-Element und an jeder Karte mit data-world, ohne Verdopplung', () => {
    for (const a of ['brain', 'body', 'beat']) {
      expect(css).toContain(`:is(html:has(.vfeed[data-phone][data-form][data-area='${a}']), [data-world='${a}']) { --w-bg: var(--world-${a}-bg);`);
      expect(css.split(`--w-bg: var(--world-${a}-bg)`).length).toBe(2);
    }
  });
  it('Slot der Bühne, Vorschau und Kartenwurzeln tragen data-world', () => {
    expect(feed).toContain("data-world={ph && mm && mm.form !== 'text' ? mm.area : undefined}");
    expect(feed).toContain('data-dir={side} data-world={nb.area}');
    expect(content).toContain('className="ph-audio" data-world={p.m.area}');
    expect(content).toContain('className="ph-video" ref={box} data-world={p.m.area}');
    expect(css).toContain('.vslot[data-world] { --stage: var(--w-bg); }');
    expect(css).toMatch(/\.vslot\[data-world\]::before \{ content: ''; position: absolute; inset: 0; background: var\(--w-bg\);/);
  });
  it('Runde 90: kein Übergang der Farbwelt-Variablen am Wurzelelement, die festen Teile blenden mit eigenen Übergängen, der Feed setzt keine Dauer mehr', () => {
    for (const k of ['bg', 'bar', 'dim', 'soft', 'acc', 'ink']) expect(tokens).not.toContain(`--w-${k} var(--w-dur`);
    // Stimmungs-Überblendung nur ohne Handy-Feed
    expect(tokens).toContain(':root:not(:has(.vfeed[data-phone])) {');
    expect(css).toMatch(/\.vfeed\[data-phone\]\[data-form\]\[data-area\] :is\(\.head\.ph-head[^)]*\.pb-bar\) \{ transition: background-color/);
    const fn = feed.slice(feed.indexOf('const worldToward = '), feed.indexOf('const canNext'));
    expect(fn).not.toContain('setProperty');
    expect(fn).toContain("hasAttribute('data-recall')");
    expect(feed).toContain('() => worldToward(dir)');
    // Abbruch: alte Welt zurück
    expect(feed).toContain('mot.current.undoWorld?.();');
  });
});
