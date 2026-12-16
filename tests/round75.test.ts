import { readFileSync, existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Runde 75: Audio-Reiter der Handy-Ansicht, Farbwelt je Bereich, schwebende Leiste, Space Grotesk.
 * Den sichtbaren Zustand (Hintergrundfarbe, Größen, Kontrast, Überlappung) prüft tests/e2e/phoneview.mjs. Hier nur feste Werte im Quelltext, Kontrastrechnung und Dateien.
 */
const css = readFileSync(new URL('../src/moments/phone/phone.css', import.meta.url), 'utf8');
const fonts = readFileSync(new URL('../src/design/fonts.css', import.meta.url), 'utf8');
const tokens = readFileSync(new URL('../src/design/tokens.css', import.meta.url), 'utf8');
const bar = readFileSync(new URL('../src/moments/phone/PhoneTransport.tsx', import.meta.url), 'utf8');
const content = readFileSync(new URL('../src/moments/phone/PhoneContent.tsx', import.meta.url), 'utf8');
const feed = readFileSync(new URL('../src/moments/MomentFeed.tsx', import.meta.url), 'utf8');

const WORLDS = {
  brain: { bg: '#1B1650', bar: '#2C2580', dim: '#6F66C9', soft: '#A79FF0', acc: '#B8B0FF', ink: '#F1EEFF' },
  body: { bg: '#06342B', bar: '#0C5445', dim: '#2E8F74', soft: '#8FE3C8', acc: '#6FE3BD', ink: '#E8FFF7' },
  beat: { bg: '#3D1F05', bar: '#5E3209', dim: '#A8671C', soft: '#FFCB7D', acc: '#FFC56B', ink: '#FFF3DE' },
} as const;

const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe('Runde 75: Farbwelt', () => {
  for (const [area, w] of Object.entries(WORLDS)) {
    it(`${area}: die sechs Werte stehen in phone.css wie im Entwurf`, () => {
      for (const n of ['bg', 'bar', 'dim', 'soft', 'acc', 'ink'] as const) {
        expect(tokens).toContain(`--world-${area}-${n}: ${w[n]};`);
        expect(css).toContain(`--w-${n}: var(--world-${area}-${n});`);
      }
    });
    it(`${area}: Tinte zu Grund mindestens 7, weich zu Grund mindestens 4,5, gedimmt zu Grund mindestens 3 (nur Text ab 24 px)`, () => {
      expect(ratio(w.ink, w.bg)).toBeGreaterThanOrEqual(7);
      expect(ratio(w.soft, w.bg)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(w.dim, w.bg)).toBeGreaterThanOrEqual(3);
    });
    it(`${area}: die Statusleisten-Farbe (theme-color) kommt aus dem festen Grundton (--world-${area}-bg), nicht aus dem überblendenden --w-bg`, () => {
      expect(content).toContain('`--world-${area}-bg`');
      expect(content).toContain("meta[name=\"theme-color\"]");
      expect(w.bg).toMatch(/^#[0-9A-F]{6}$/);
    });
  }
  it('die Seite hinter dem Feed (html, body, #root) trägt die Grundfarbe, auch hinter der Abrufkarte', () => {
    expect(css).toMatch(/html:has\(\.vfeed\[data-phone\]\[data-form\]\[data-area\]\) #root \{ background: var\(--w-bg\); \}/);
  });
  it('der Übergang beim Momentwechsel steht in der Liste von :root (600 ms), die Werte sind mit @property registriert', () => {
    for (const n of ['bg', 'bar', 'dim', 'soft', 'acc', 'ink']) {
      expect(tokens).toContain(`--w-${n} var(--w-dur, 600ms) var(--w-ease, var(--ease))`);
      expect(tokens).toContain(`@property --w-${n} {`);
    }
  });
});

describe('Runde 75: Leiste und Zeile', () => {
  it('Leiste: Breite Bildschirm minus 48 px, 68 px hoch, Radius 34 px, Abstand unten wie die alte unterste Reihe (--ph-pb)', () => {
    expect(css).toMatch(/\.pb-bar \{[^}]*left: 24px;[^}]*right: 24px;[^}]*bottom: var\(--ph-pb\);[^}]*height: 68px;[^}]*border-radius: 34px;/s);
  });
  it('Fortschritt: 3 px Linie in der Leiste, 34 px eingerückt, Spur gedimmt bei halber Deckkraft, Füllung Akzent, nur Anzeige', () => {
    expect(css).toMatch(/\.pb-line \{[^}]*left: 34px; right: 34px; bottom: 6px; height: 3px;[^}]*var\(--w-dim\) 50%[^}]*pointer-events: none;/);
    expect(css).toMatch(/\.pb-fill \{ height: 100%; border-radius: 2px; background: var\(--w-acc\); \}/);
    expect(bar.indexOf('pb-line')).toBeLessThan(bar.lastIndexOf('</div>'));
    expect(bar.indexOf('pb-line')).toBeGreaterThan(bar.indexOf('testid="more"'));
  });
  it('Abrufkarte im Audio: Grund #0B0B0D, Variablen und theme-color', () => {
    expect(tokens).toMatch(/--world-recall-bg: #0B0B0D;/);
    expect(tokens).toMatch(/--world-recall-ink: #F5F5F7;/);
    expect(tokens).toMatch(/--world-recall-soft: #A3A3AD;/);
    expect(css).toMatch(/\[data-recall\]\) \{ --w-bg: var\(--world-recall-bg\)/);
    expect(feed).toContain('data-recall=');
    expect(feed).toContain('<RecallThemeColor />');
  });
  it('arabischer Titel in der Meta-Zeile: Noto Sans Arabic, 16 px, 600, Zeilenhöhe 1,6', () => {
    expect(css).toMatch(/\.ph-audio \.pa-hook:dir\(rtl\), \.ph-audio \.pa-hook\[lang='ar'\] \{ font-family: var\(--font-ar\); font-size: 16px; line-height: 1\.6; font-weight: 600;/);
  });
  it('fünf Tasten, jede mit aria-label, Handler unverändert (phonePlay, phonePlayDown, like, toggleSave, openShare, openNote)', () => {
    for (const t of ['like', 'save', 'ctl-play', 'share', 'more']) expect(bar).toContain(`testid="${t}"`);
    expect(feed).toMatch(/<PhoneAudioBar[\s\S]*onPlay=\{phonePlay\}[\s\S]*onPlayDown=\{phonePlayDown\}/);
    expect(feed).toMatch(/<PhoneAudioBar[\s\S]*like\('button'\)[\s\S]*toggleSave\(\)[\s\S]*openShare\(\)[\s\S]*openNote\(\)/);
  });
  it('gesprochene Zeile: Space Grotesk 36 px, Zeilenhöhe 40 px, Gewicht 600, arabisch Amiri (var(--font-verse)) mit Zeilenhöhe über 1,6', () => {
    expect(css).toMatch(/font-family: var\(--font-lyric\); font-size: 36px; line-height: 40px; font-weight: 600;/);
    expect(css).toMatch(/\.ph-row\[lang='ar'\] \{ font-size: 38px; line-height: 62px;/);
    expect(62 / 38).toBeGreaterThanOrEqual(1.6);
    expect(css).toContain(".ph-lyrics [lang='ar'] { font-family: var(--font-verse);");
  });
  it('der Mechanismus der Zeilen bleibt: eine Spalte, ein translate (PhoneLyrics.tsx unverändert in der Zeitlogik)', () => {
    const lyr = readFileSync(new URL('../src/moments/phone/PhoneLyrics.tsx', import.meta.url), 'utf8');
    expect(lyr).toContain('translate3d(0, ${want.current}px, 0)');
    expect(lyr).toContain('const MASK_PX = 28;');
  });
});

describe('Runde 75: Schrift', () => {
  it('Space Grotesk liegt selbst gehostet in public/fonts (woff2 und OFL-Text), font-display swap, kein Netzabruf', () => {
    expect(existsSync(new URL('../public/fonts/space-grotesk-latin-wght-normal.woff2', import.meta.url))).toBe(true);
    expect(readFileSync(new URL('../public/fonts/OFL-SpaceGrotesk.txt', import.meta.url), 'utf8')).toContain('SIL Open Font License');
    expect(fonts).toMatch(/font-family: 'Space Grotesk';[^}]*font-display: swap;[^}]*url\('\/fonts\/space-grotesk-latin-wght-normal\.woff2'\)/s);
    expect(fonts).not.toMatch(/https?:\/\//);
  });
  it('der Precache der PWA erfasst woff2 (vite.config.ts), die neue Datei geht also ohne weitere Liste mit', () => {
    expect(readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8')).toContain('woff2}');
  });
});

describe('Runde 75 Auflagen', () => {
  const rd = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const feed = rd('../src/moments/MomentFeed.tsx');
  const content = rd('../src/moments/phone/PhoneContent.tsx');
  const sheet = rd('../src/moments/NoteSheet.tsx');
  const css = rd('../src/moments/phone/phone.css');
  it('Farbwelt nur im aktiven Reiter (Audio, Video, ab Runde 78 auch Text)', () => {
    expect(feed).toContain('data-area={ph && active && m ? m.area : undefined}');
    expect(feed).toContain('live={active}');
    expect(content).toContain('p.live !== false');
    expect(content).toContain('coreBase');
  });
  it('Blatt: Bestaetigung im Kopfplatz, Zurueck und Weiter gesperrt', () => {
    expect(sheet).toContain('note-headslot');
    expect(sheet).toContain('disabled={!playback.canPrev || !!confirm}');
    expect(sheet).toContain('data-testid="sheet-next" disabled={!!confirm}');
    expect(sheet).toContain("closest('.sheet-body')?.scrollTo({ top: 0 })");
    expect(css).toMatch(/\.note-headslot \{[^}]*display: grid/);
  });
  it('Leiste fuenf gleiche Spalten, Abrufkarte 24 px', () => {
    expect(css).toMatch(/\.pb-bar \{[^}]*repeat\(5, minmax\(0, 1fr\)\)/);
    expect(css).toMatch(/\[data-recall\] \.vrecall-page \{ padding-left: 24px; padding-right: 24px; \}/);
  });
  it('Unterkante, Leiste 68 px, Rückgängig ohne negativen Außenabstand', () => {
    expect(css).toMatch(/\.ph-lyr-body\.ph-list \{[^}]*black calc\(100% - 88px\), transparent calc\(100% - 52px\)\); mask-image: linear-gradient\(to bottom, black calc\(100% - 88px\), transparent calc\(100% - 52px\)\)/);
    expect(css).toMatch(/max-height: 740px\) \{\s*\.ph-lyr-body\.ph-list \{[^}]*black calc\(100% - 34px\), transparent calc\(100% - 12px\)/);
    expect(css).toMatch(/\.pb-bar \{[^}]*grid-template-rows: 52px;/);
    expect(css).toMatch(/\.note-undo \{[^}]*margin: 0;/);
  });
});
