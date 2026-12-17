// Runde 78: Text-Reiter der Handy-Ansicht im Aufbau von Audio und Video (Farbwelt, Meta-Zeile, Lesetext in Source Serif 4, Lesefortschritt, gleiche Leiste ohne Play). Prüft die Quellen, nicht die Darstellung (die prüft phoneview.mjs, PV_ONLY=78).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/moments/phone/phone.css', import.meta.url), 'utf8');
const feed = readFileSync(new URL('../src/moments/MomentFeed.tsx', import.meta.url), 'utf8');
const text = readFileSync(new URL('../src/moments/phone/PhoneText.tsx', import.meta.url), 'utf8');
const bar = readFileSync(new URL('../src/moments/phone/PhoneTransport.tsx', import.meta.url), 'utf8');
const sheet = readFileSync(new URL('../src/moments/NoteSheet.tsx', import.meta.url), 'utf8');
const content = readFileSync(new URL('../src/moments/phone/PhoneContent.tsx', import.meta.url), 'utf8');

describe('Runde 78: Text-Reiter', () => {
  it('Farbwelt, Abrufkarte und theme-color gelten in allen drei Reitern, theme-color hat weiter einen Schreiber', () => {
    expect(feed).toContain('data-area={ph && active && m ? m.area : undefined}');
    expect(feed).toContain("data-recall={ph && active && m && recall && !desk ? '' : undefined}");
    expect(feed).toContain("{ph && form === 'text' && m && !forYou && <AreaThemeColor area={m.area} live={active} />}");
    expect(content).toContain('export function AreaThemeColor');
    // nur eine Stelle schreibt theme-color
    expect(content.match(/meta\.setAttribute\('content'/g)).toHaveLength(2);
    expect(content.match(/function paintTheme/g)).toHaveLength(1);
  });
  it('Audio und Video bleiben im Aussehen: ihre Selektoren und Werte sind unverändert, die Tippfläche bleibt Audio vorbehalten', () => {
    expect(css).toMatch(/\.pa-kicker \{[^}]*font-size: 13px;[^}]*font-weight: 500;/);
    expect(css.match(/\[data-form='audio'\]\[data-area/g)).toHaveLength(1);
    expect(css).toContain(".vfeed[data-phone][data-form='audio'], .vfeed[data-phone][data-form='video'][data-area] { --ph-status: 0px; }");
  });
  it('dieselbe Leiste, Dock-Höhe wie Audio und Video, ohne Play-Taste und ohne Fortschrittslinie', () => {
    expect(feed).toMatch(/\{ph && m && !forYou && \(\s*<PhoneAudioBar\s+m=\{m\}\s+showPlay=\{form !== 'text'\}/);
    expect(feed).not.toContain('PhoneTextBar');
    expect(feed).not.toContain('<PhoneActions');
    expect(css).toMatch(/\.vfeed\[data-phone\]\[data-form='audio'\],\s*\.vfeed\[data-phone\]\[data-form='video'\],\s*\.vfeed\[data-phone\]\[data-form='text'\] \{\s*--ph-act-h: 0px;\s*--ph-bar-h: calc\(68px \+ var\(--ph-pb\)\);/);
    expect(bar).toContain('const showPlay = p.showPlay !== false;');
    expect(bar).toContain('{showPlay && (\n          <div className="pb-line"');
    // Runde 80: ohne Play keine Lücke, vier gleich breite Spalten
    expect(bar).not.toContain('pb-gap');
    expect(css).toContain(".pb-bar[data-play='none'] { grid-template-columns: repeat(4, minmax(0, 1fr)); }");
  });
  it('Meta-Zeile wie in Audio und Video (gleiche Klassen), Titel in Source Serif 4 mit Gewicht 600', () => {
    // Runde 90: die Kennung fehlt nur an der Vorschau (ghost), die echte Karte trägt sie weiter
    expect(text).toContain("className=\"pa-kicker\" data-testid={ghost ? undefined : 'speaker-line'}");
    expect(css).toMatch(/\.ptx-hook \{[^}]*font-family: var\(--font-brain\);[^}]*font-weight: 600;/);
  });
  it('Runde 89: vier feste Stufen für Lesetext und Titel (0 bis 3), keine Längenstufen des Titels', () => {
    expect(css.match(/\.vtext\[data-tfit='\d'\]/g)).toHaveLength(3);
    expect(css).not.toContain("[data-tfit='4']");
    expect(css).not.toContain(".ptx-hook[data-size=");
    expect(css).toMatch(/\.vtext \{\s*--fh: 25px; --fq: 20px; --fql: 29px; --fa: 20px; --fal: 35px; --fha: 25px; --fap: 20px; --fapl: 29px; --fgap: 20px;/);
    expect(css).toMatch(/\[data-tfit='1'\] \{[^}]*--fh: 23px; --fq: 18px; --fql: 26px; --fa: 18px; --fal: 31px; --fha: 23px; --fap: 18px; --fapl: 26px; --fgap: 18px;/);
    expect(css).toMatch(/\[data-tfit='2'\] \{[^}]*--fh: 21px; --fq: 17px; --fql: 24px; --fa: 17px; --fal: 30px; --fha: 21px; --fap: 17px; --fapl: 24px; --fgap: 18px;/);
    expect(css).toMatch(/\[data-tfit='3'\] \{[^}]*--fh: 19px; --fq: 15px; --fql: 21px; --fa: 16px; --fal: 26px;/);
    expect(css).toMatch(/\.vfeed\[data-phone\] \.vtext-body \{[^}]*font-family: var\(--font-brain\); font-weight: 400;[^}]*color: var\(--w-ink\);/);
    expect(css).toMatch(/\.vfeed\[data-phone\] \.vtext-rtl \{ font-family: var\(--font-ar\);/);
  });
  it('Runde 80: Lesetext als Fließtext mit text-wrap pretty, Titel balance, Absatzabstand eine halbe Zeilenhöhe', () => {
    expect(css).toMatch(/\.vfeed\[data-phone\] \.vtext-body \{[^}]*white-space: normal; text-wrap: pretty;/);
    expect(css).toMatch(/\.ptx-hook \{[^}]*text-wrap: balance;/);
    expect(css).toContain('.vfeed[data-phone] .vtext-body .ptx-para + .ptx-para { margin-top: calc(var(--fql) / 2); }');
    expect(feed).toContain('textParagraphs(t, !!tk)');
  });
  it('Rand links 24 px, rechts 36 px, keine Rahmen, keine Karten', () => {
    expect(css).toMatch(/padding: var\(--fpt\) 36px var\(--fpb\) 24px;/);
    expect(css).toMatch(/\.vfeed\[data-phone\] \.dtx-quote \{ margin: 0; padding: 0; border: 0; \}/);
    expect(css).toMatch(/\.vfeed\[data-phone\] \.dtx-apply \{ margin: 0; padding: 0; border: 0; border-radius: 0; background: none;/);
  });
  it('Lesefortschritt: Strich 3 px, 14 px vom rechten Rand, Grund Leistenfarbe, Füllung Akzent, nur bei scrollendem Text', () => {
    expect(css).toMatch(/\.ptx-prog \{[^}]*right: 14px; width: 3px; top: var\(--ph-top\);[^}]*background: var\(--w-bar\);/);
    expect(css).toMatch(/\.ptx-prog-fill \{[^}]*background: var\(--w-acc\);/);
    expect(css).toContain(".ptx-prog[data-show='no'] { display: none; }");
    expect(text).toContain("el.dataset.tscroll === 'yes' && max > 1");
    expect(text).toContain('el.scrollTop / max');
    // über dem Textfeld (z-index 12 in feed.css)
    expect(css).toMatch(/\.ptx-prog \{[^}]*z-index: 13;/);
  });
  it('Titel nie kleiner als der Lesetext (vier Pixel darüber, auch in der Ausweichstufe)', () => {
    expect(css).toMatch(/\.ptx-hook \{[^}]*font-size: var\(--fh\);/);
    expect(css).toMatch(/\.ptx-hook\[lang='ar'\], \.ptx-hook:dir\(rtl\) \{[^}]*font-size: var\(--fha\);/);
  });
  it('weicher Übergang unter dem festen Kopf bei scrollendem Text, Leiste ohne Play mittig', () => {
    expect(css).toContain("padding: var(--fpt) 0 0; margin-bottom: var(--s-3); background: var(--stage); }");
    expect(css).toContain(".ptx-head::after { content: ''; position: absolute; left: 0; right: 0; top: 100%; height: calc(var(--s-3) + var(--fgap));");
    expect(css).toContain(".pb-bar[data-play='none'] { padding-top: 8px; }");
  });
  it('Abrufkarte bleibt im Text-Reiter bei 20 px Rand, schwarz kommt aus der Farbwelt Abruf', () => {
    expect(css).toMatch(/\.vfeed\[data-phone\]\[data-form='text'\]\[data-area\]\[data-recall\] \.vrecall-page \{ padding-left: var\(--s-5\); padding-right: var\(--s-5\); \}/);
    expect(css).toContain('--w-bg: var(--world-recall-bg)');
  });
  it('Blatt Mehr im Text: Voriger und Nächster statt der alten Tasten, kein Tempo, keine Untertitel', () => {
    expect(feed).toContain("playback={ph ? { rate: form !== 'text' ? rateOf(state.settings) : undefined");
    expect(feed).toContain("cc: form !== 'text' && hasCues(note)");
    expect(sheet).toContain('{playback.rate !== undefined && (');
  });
  it('Wisch- und Gestenlogik des Textfelds bleibt (Touch, Doppeltipp, Gelesen-Zählung)', () => {
    // Runde 90: am Handy steuern native Berührungs-Ereignisse den Wechsel (die Karte folgt dem Finger), die React-Handler gelten für den Rest
    expect(feed).toContain('onTouchEnd={ph ? undefined : (e) => {');
    expect(feed).toContain("el.addEventListener('touchend', onEnd");
    expect(feed).toContain('onDoubleClick={(e) => {');
    expect(feed).toContain('onScroll={checkTextEnd}');
    expect(feed).toContain('usePhoneTextFit(textBox, ph && form === \'text\' && !forYou');
  });
});
