// Runde 90: Kartenwechsel (Text-Reiter bewegt sich, Vorschau gleich echte Karte, Einrasten entlastet), Diagnosezeile und Teilen mit Link. Reine Funktionen und Quelltext-Prüfungen, kein Browser.
// Die Messwerte (Bildfolgen, Hauptthread) liefern tests/e2e/r90-*.mjs, die Pixelgleichheit tests/e2e/r90-ghost.mjs.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const feed = read('src/moments/MomentFeed.tsx');
const css = read('src/moments/phone/phone.css');

describe('Runde 90, Punkt 3: Text-Reiter bewegt sich wie Audio (Quelltext)', () => {
  it('Hülle mit drei Seiten: voriger und nächster Text als Vorschau (ohne Test-Kennungen), echte Karte in der Mitte', () => {
    expect(feed).toContain('<div className="vtext-wrap" ref={textWrapEl}>');
    expect(feed).toContain('data-pos={side}');
    expect(feed).toContain('data-pos="cur"');
    expect(feed).toContain('{textBody(nb, true)}');
    expect(feed).toContain("data-testid={ghost ? undefined : 'text-body'}");
    expect(feed).toContain("data-testid={ghost ? undefined : 'text-source'}");
  });
  it('die Hülle bewegt sich mit paint und glideTo, jede Karte trägt ihre Farbwelt', () => {
    expect(feed).toContain('if (textWrapEl.current) textWrapEl.current.style.transform = t;');
    expect(feed).toContain('[stageEl.current, uiEl.current, textWrapEl.current]');
    expect(feed).toContain('data-world={ph ? m.area : undefined}');
    expect(feed).toContain('data-world={nb.area}');
    expect(css).toContain(".vfeed[data-phone] .vtext[data-world] { --stage: var(--w-bg); }");
    expect(css).toContain(".vfeed[data-moving] .vtext-page[data-pos] { visibility: visible; }");
  });
  it('Wischen: Berührungs-Ereignisse mit decideRelease, Kartenwechsel erst am Textende (Wisch nach oben) oder Textanfang (nach unten), waagerecht bleibt der Reiterwechsel', () => {
    expect(feed).toContain("el.addEventListener('touchmove', onMove, { passive: false })");
    expect(feed).toContain('(t.dy < 0 && t.end && canNext()) || (t.dy > 0 && t.top && canPrev())');
    expect(feed).toContain("t.mode = 'scroll'");
    expect(feed).toContain("if (mode === 'h' && e.type === 'touchend') swipeTab(t.dx, t.dy);");
    expect(feed).toContain('const res = decideRelease(y, v, t.h, canNext(), canPrev());');
  });
  it('Nachbarkarten werden im Leerlauf gemessen (kein Messen im Layout-Effekt des Wechsels), Schlüssel des Merkers ohne Layout-Lesen', () => {
    const fit = read('src/moments/phone/usePhoneTextFit.ts');
    expect(feed).toContain("queue.current[idx + 1]?.id, noopLog, true)");
    expect(fit).toContain('if (defer) cancelIdle = idle(() => fit());');
    expect(fit).toContain('known ? known.w : Math.round(el.clientWidth)');
    const prog = read('src/moments/phone/PhoneText.tsx');
    expect(prog).toContain("if (el.dataset.tscroll !== 'yes') {");
  });
});
