// Runde 83: ruhiger Kartenwechsel, Untertitelfeld im Video-Reiter, Fließtext im Untertitel-Blatt und in der Textvorschau. Prüft die Quellen und die reinen Regeln, nicht die Darstellung (die prüft phoneview.mjs, Abschnitt Runde 83).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { needsSmaller, CAPS_MS, CAPS_RISE_PX, CAPS_FROM } from '../src/moments/phone/PhoneVideoCaps';
import { textParagraphs } from '../src/moments/textfit';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const css = read('src/moments/phone/phone.css');
const feed = read('src/moments/MomentFeed.tsx');
const content = read('src/moments/phone/PhoneContent.tsx');
const sheet = read('src/moments/CaptionSheet.tsx');
const recall = read('src/moments/RecallCard.tsx');
const sheetsCss = read('src/components/sheets.css');
const feedCss = read('src/components/feed.css');
const swipeSrc = read('src/moments/swipe.ts');

describe('Runde 83 Teil A: Kartenwechsel', () => {
  it('Federn: Seitenwechsel und Zurückschnappen kritisch gedämpft (damping 1), Mac und Querformat unverändert (swipe.ts); die Handy-Ansicht nutzt seit Runde 89 swipeMotion.ts', () => {
    expect(swipeSrc).toMatch(/SPRING_COMMIT: Spring = \{ response: 0\.2, damping: 1 \}/);
    expect(swipeSrc).toMatch(/SPRING_BACK: Spring = \{ response: 0\.26, damping: 1 \}/);
    expect(swipeSrc).toMatch(/SPRING_COMMIT_WIDE: Spring = \{ response: 0\.28, damping: 1 \}/);
    expect(swipeSrc).toMatch(/SPRING_BACK_WIDE: Spring = \{ response: 0\.36, damping: 0\.86 \}/);
    expect(feed).toContain('springTo(0, v * 1000, SPRING_BACK_WIDE, onBack);');
  });
  it('Runde 89: die Überblendung der Karten ist weg, die Vorschau schreibt je Bild nichts (kein paintCards, keine Deckkraft)', () => {
    expect(feed).not.toContain('const paintCards');
    const paint = feed.slice(feed.indexOf('const paint = '), feed.indexOf('/** Ebenen nur bewegen'));
    expect(paint).not.toMatch(/opacity|ghost|querySelector/);
  });
  it('Leisten und Reiterleiste liegen außerhalb der bewegten Ebenen (.vstage, .vui), die Vorschau liegt in .vui', () => {
    const ui = feed.indexOf('<div className="vui" ref={uiEl}>');
    const bar = feed.indexOf('<PhoneAudioBar');
    const ghost = feed.indexOf('className="ph-ghost"');
    expect(ui).toBeGreaterThan(0);
    expect(ghost).toBeGreaterThan(ui);
    expect(ghost).toBeLessThan(bar);
  });
  it('Vorschau: eine Höhe über und unter der Karte, nur beim Wischen sichtbar (data-moving), ohne Skalierung', () => {
    expect(css).toContain('.ph-ghost { position: absolute; inset: 0; visibility: hidden; pointer-events: none; }');
    expect(css).toContain('.vfeed[data-moving] .ph-ghost { visibility: visible; }');
    expect(css).toContain(".ph-ghost[data-dir='next'] { transform: translate3d(0, 100%, 0); }");
    expect(css).toContain(".ph-ghost[data-dir='prev'] { transform: translate3d(0, -100%, 0); }");
    const r83 = css.slice(css.indexOf('Runde 83: Video mit Untertiteln'), css.indexOf('Runde 83: Vorschau der ankommenden Karte'));
    expect(r83).not.toMatch(/scale\(|rotate\(|zoom/);
  });
  it('Text-Reiter: Einblenden (Web-Animation, nur Deckkraft und Verschiebung) nur ohne Vorschau, nach einem Wisch mit Vorschau (Runde 94) ausgelassen', () => {
    const fn = feed.slice(feed.indexOf('const textSeen83'), feed.indexOf('// Neuer Index: die Seiten bekommen neue Versätze'));
    expect(fn).toContain('opacity: CARD_FADE');
    expect(fn).toContain("transform: `translate3d(0, ${incomingShift(0, dir)}px, 0)`");
    expect(fn).toContain('reduced ? 100 : 120');
    expect(fn).not.toMatch(/scale|rotate/);
    // Runde 94: settle (onCommit) merkt sich den Moment, der mit Vorschau ankommt, der Effekt lässt ihn aus und löscht die Marke
    expect(feed).toContain('previewCommitId.current = phoneRef.current ? (queue.current[next]?.id ?? null) : null;');
    expect(fn).toContain('const previewed = !!cur && previewCommitId.current === cur.id;');
    expect(fn).toMatch(/if \(previewed \|\| !cur/);
    expect(feed).not.toContain('300 ms, nur opacity');
  });
  it('Vorschau trägt keine data-testid (die echte Karte ist die einzige mit Kennung)', () => {
    expect(content).toContain('const T = (id: string) => (p.ghost ? undefined : id);');
    expect(content).not.toMatch(/data-testid="(ph-audio|ph-video|pa-meta|pv-meta|hook|ph-lyrics|rate|source)"/);
  });
});

describe('Runde 83 Teil B: Untertitelfeld im Video-Reiter', () => {
  it('Stufe: 21 px genau dann, wenn die aktuelle Zeile bei 24 px mehr als zwei Zeilen braucht', () => {
    expect(needsSmaller(64, 32)).toBe(false);
    expect(needsSmaller(32, 32)).toBe(false);
    expect(needsSmaller(96, 32)).toBe(true);
    expect(needsSmaller(97, 32)).toBe(true);
    expect(needsSmaller(0, 0)).toBe(false);
    // arabisch: Zeilenhöhe 1,6
    expect(needsSmaller(76.8, 38.4)).toBe(false);
    expect(needsSmaller(115.2, 38.4)).toBe(true);
  });
  it('Zeilenwechsel: 200 ms, 8 px Aufstieg, Deckkraft ab 0,55', () => {
    expect(CAPS_MS).toBe(200);
    expect(CAPS_RISE_PX).toBeLessThanOrEqual(12);
    expect(CAPS_FROM).toBeGreaterThanOrEqual(0.5);
  });
  it('Titel klein (17/22, höchstens zwei Zeilen), das Feld hat eine feste Höhe, kein Rahmen, keine Karte, keine Linie', () => {
    expect(css).toMatch(/\.ph-video\[data-caps\] \.pv-hook \{ font-size: 17px; line-height: 22px;[^}]*-webkit-line-clamp: 2;/);
    expect(css).toMatch(/\.pvc \{[^}]*height: calc\(var\(--pvc-cur\) \+ 2 \* var\(--pvc-dim\) \+ 2 \* var\(--pvc-gap\)\);[^}]*overflow: hidden;/);
    const block = css.slice(css.indexOf('Runde 83: Video mit Untertiteln'), css.indexOf('Runde 83: Vorschau der ankommenden Karte'));
    expect(block.replace(/box-sizing: border-box/g, '')).not.toMatch(/border|box-shadow|background|outline/);
  });
  it('aktuelle Zeile 24/32 in Tinte, vorige und kommende gedämpft (--w-soft), Stufe 21/26, arabisch rechtsbündig mit Zeilenhöhe 1,6', () => {
    expect(css).toMatch(/\.pvc-row\[data-role='cur'\] \{[^}]*font-size: 24px; line-height: 32px; color: var\(--w-ink\);/);
    expect(css).toMatch(/\.pvc-row\[data-role='prev'\], \.pvc-row\[data-role='next'\] \{[^}]*color: var\(--w-soft\);/);
    expect(css).toMatch(/\.pvc-row\[data-role='cur'\]\[data-step='1'\] \{ font-size: 21px; line-height: 26px;/);
    expect(css).toMatch(/\.pvc-row\[lang='ar'\] \{ font-family: var\(--font-ar\); letter-spacing: 0; text-align: right; \}/);
    expect(css).toMatch(/\.pvc-row\[lang='ar'\]\[data-role='cur'\] \{ font-size: 24px; line-height: 1\.6; \}/);
  });
  it('kleine Geräte: die vorige Zeile entfällt, das Feld schrumpft', () => {
    expect(css).toMatch(/@media \(max-height: 700px\) \{\s*\.pvc \{ height: calc\(var\(--pvc-cur\) \+ var\(--pvc-dim\) \+ var\(--pvc-gap\)\); \}/);
    expect(css).toContain(".pvc-row[data-role='prev'] { display: none; }");
  });
  it('Meta-Zeile: Bereich und Quelle links, Tempo-Taste ganz rechts hinter der Quelle-Taste', () => {
    // Die Tippfläche der Info bleibt so breit wie ihr Text (ein Tipp rechts daneben öffnet kein Untertitel-Blatt), die Gruppe rechts rückt über margin-right auto nach aussen
    expect(css).toContain('.pv-meta > .ph-tap { flex: 0 1 auto; min-width: 0; margin-right: auto; }');
    const src = content.indexOf('className="ph-src"', content.indexOf('export function PhoneVideo'));
    const rate = content.indexOf('className="pv-rate"');
    expect(src).toBeGreaterThan(0);
    expect(rate).toBeGreaterThan(src);
  });
  it('Reihenfolge im Video: Meta-Zeile, Titel, Untertitelfeld; ohne Untertitel Titel groß wie bisher (Stufen 32, 28, 24)', () => {
    const v = content.slice(content.indexOf('export function PhoneVideo'));
    expect(v.indexOf('pv-meta')).toBeLessThan(v.indexOf('pv-hook'));
    expect(v.indexOf('pv-hook')).toBeLessThan(v.indexOf('<PhoneVideoCaps'));
    expect(v).toContain('useHookFit(box, hook, 0, p.m.id, 0, true, p.captionsOn)');
    expect(css).toMatch(/\.ph-video \.pv-hook \{[^}]*font-size: 32px; line-height: 36px/);
  });
  it('Wiedergabe, Vorladen und Videofläche unberührt: kein Eingriff in die Startlogik', () => {
    const r83 = css.slice(css.indexOf('Runde 83: Video mit Untertiteln'), css.indexOf('Runde 83: Vorschau der ankommenden Karte'));
    expect(r83).not.toMatch(/\.(vframe|vposter|vcover|vgesture|vslot)\b/);
  });
});

describe('Runde 83 Teil C: Fließtext an den zwei Reststellen', () => {
  const four = 'Satz eins.\nSatz zwei.\nSatz drei.\nSatz vier.';
  it('ein einfacher Umbruch in den Daten läuft als Fließtext weiter (ein Absatz), eine Leerzeile gibt Absätze, Takeaway: jeder Umbruch ein Absatz', () => {
    expect(textParagraphs(four)).toEqual(['Satz eins. Satz zwei. Satz drei. Satz vier.']);
    expect(textParagraphs('A.\nB.\n\nC.\nD.')).toEqual(['A. B.', 'C. D.']);
    expect(textParagraphs(four, true)).toEqual(['Satz eins.', 'Satz zwei.', 'Satz drei.', 'Satz vier.']);
  });
  it('Untertitel-Blatt und Textvorschau rendern nur mit flow als Absätze (Mac-Ansicht und Querformat unverändert)', () => {
    expect(sheet).toContain('t && flow ? (');
    expect(sheet).toContain("textParagraphs(t, m.kind === 'takeaway')");
    expect(recall).toContain('flow ? textParagraphs(text, !!keepSingle)');
    expect(feed).toContain('flow={ph} />}');
    expect(feed).toContain('flow={ph} keepSingle={isTakeaway(recall.m)}');
    // die bisherigen Regeln (pre-line) bleiben für alle anderen Fälle
    expect(sheetsCss).toMatch(/\.vcap-text \{[^}]*white-space: pre-line;/);
    expect(feedCss).toMatch(/\.recall-peektext \{[^}]*white-space: pre-line;/);
  });
  it('Fließtext: normaler Umbruch, Absätze mit Abstand', () => {
    expect(sheetsCss).toContain('.vcap-text.vcap-flow { white-space: normal;');
    expect(feedCss).toContain('.recall-peektext.recall-peekflow { white-space: normal;');
  });
});

describe('Runde 83 Nachbesserung: Meta-Gruppe und ruhige Vorschau', () => {
  it('Tempo-Taste: Breite nach Inhalt, Quelle-Taste stößt daran (kein Überdecken), Symbol direkt links von "2x"', () => {
    // Trefferfläche reicht über den freien rechten Rand (24 px), der Text bleibt bündig mit dem Inhaltsrand
    expect(css).toMatch(/\.pv-meta \.pv-rate \{[^}]*width: auto;[^}]*margin: -10px -24px -10px 0; padding: 0 24px 0 0;/);
    expect(css).toContain('.pv-meta .ph-src:has(+ .pv-rate) { margin-right: -8px; }');
  });
  it('Nachbarkarte ohne Standbild: ruhige Fläche statt Bruchbild (nur Handy-Ansicht, nicht der aktuelle Slot)', () => {
    expect(feed).toContain('data-bad aria-hidden="true"');
    expect(feed).toContain('ph && offset !== 0');
    expect(feed).toContain('calm={calm}');
  });
});
