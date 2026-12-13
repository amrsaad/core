// Runde 77: Video-Reiter der Handy-Ansicht im Aufbau des Audio-Reiters (Farbwelt, Meta-Zeile, Titel, gleiche Leiste, Abrufkarte). Prüft die Quellen, nicht die Darstellung (die prüft phoneview.mjs).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/moments/phone/phone.css', import.meta.url), 'utf8');
const feed = readFileSync(new URL('../src/moments/MomentFeed.tsx', import.meta.url), 'utf8');
const barSrc = readFileSync(new URL('../src/moments/phone/PhoneTransport.tsx', import.meta.url), 'utf8');
const content = readFileSync(new URL('../src/moments/phone/PhoneContent.tsx', import.meta.url), 'utf8');

describe('Runde 77: Video-Reiter', () => {
  it('Farbwelt, Abrufkarte und theme-color gelten für Audio und Video (ab Runde 78 auch für Text, siehe round78.test.ts)', () => {
    expect(feed).toContain('data-area={ph && active && m ? m.area : undefined}');
    expect(feed).toContain("data-recall={ph && active && m && recall && !desk ? '' : undefined}");
    expect(feed).toContain('{ph && active && m && recall && !desk && <RecallThemeColor />}');
    // nur die Tippfläche .vtap bleibt Audio vorbehalten
    expect(css.match(/\[data-form='audio'\]\[data-area/g)).toHaveLength(1);
  });
  it('dieselbe schwebende Leiste wie im Audio-Reiter (ab Runde 78 auch im Text, ohne Play), keine Aktionsreihe mehr', () => {
    expect(feed).toMatch(/\{ph && m && !forYou && \(\s*<PhoneAudioBar/);
    expect(feed).not.toContain('<PhoneTransport');
    // Runde 79: die alte Abspielleiste und Aktionsreihe sind samt Regeln entfernt
    expect(barSrc).not.toContain('PhoneTransport');
    expect(css).not.toMatch(/\.ph-(actions|act|bar|time|ctl|pill|round|wide)\b/);
    expect(css).toMatch(/\.vfeed\[data-phone\]\[data-form='audio'\],\s*\.vfeed\[data-phone\]\[data-form='video'\],\s*\.vfeed\[data-phone\]\[data-form='text'\] \{\s*--ph-act-h: 0px;\s*--ph-bar-h: calc\(68px \+ var\(--ph-pb\)\);/);
    expect(css).toContain(".vfeed[data-phone][data-form='audio'], .vfeed[data-phone][data-form='video'][data-area] { --ph-status: 0px; }");
  });
  it('Tempo, Untertitel, Notiz und Quelle liegen im Blatt Mehr', () => {
    expect(feed).toContain("playback={ph ? { rate: form !== 'text' ? rateOf(state.settings) : undefined");
  });
  it('Titel in Space Grotesk 600 mit drei Stufen, Meta-Zeile 13/16', () => {
    expect(css).toMatch(/\.ph-video \.pv-hook \{[^}]*font-family: var\(--font-lyric\);[^}]*font-weight: 600;[^}]*font-size: 32px; line-height: 36px/);
    expect(css).toMatch(/\.pv-hook\[data-step='1'\] \{ font-size: 28px; line-height: 32px; \}/);
    expect(css).toMatch(/\.pv-hook\[data-step='2'\] \{ font-size: 24px; line-height: 28px; \}/);
    expect(css).toMatch(/\.pv-meta \.pa-kicker \{ line-height: 16px; \}/);
    expect(css).toMatch(/\.pa-kicker \{[^}]*font-size: 13px;[^}]*font-weight: 500;/);
  });
  it('Rand 24 px und Abrufkarte 24 px im Video', () => {
    expect(css).toMatch(/\.ph-video \{ top: calc\(var\(--ph-top\) \+ var\(--band-h\)\); padding: 16px 24px 20px; gap: 4px; \}/);
    expect(css).toMatch(/\[data-form\]\[data-area\]\[data-recall\] \.vrecall-page \{ padding-left: 24px; padding-right: 24px; \}/);
  });
  it('die Tippfläche der Wiedergabe bleibt im Video unverändert (nur Audio verschiebt .vtap)', () => {
    expect(css).toContain(".vfeed[data-phone][data-form='audio'][data-area] .vtap {");
    expect(css).not.toMatch(/\[data-form\]\[data-area\] \.vtap/);
  });
  it('keine neuen Regeln für die Geometrie des Videobildes', () => {
    const r77 = css.slice(css.indexOf('Runde 77: Video, Meta-Zeile'));
    expect(r77).not.toMatch(/\.(vframe|vposter|vcover|vgesture)\b/);
  });
  it('Video-Ansicht zeigt das Tempo nur bei einem anderen Wert als 1x', () => {
    expect(content).toContain('p.rate !== undefined && p.rate !== 1');
  });
});
