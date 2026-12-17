// Runde 90: Kartenwechsel (Text-Reiter bewegt sich, Vorschau gleich echte Karte, Einrasten entlastet), Diagnosezeile und Teilen mit Link. Reine Funktionen und Quelltext-Prüfungen, kein Browser.
// Die Messwerte (Bildfolgen, Hauptthread) liefern tests/e2e/r90-*.mjs, die Pixelgleichheit tests/e2e/r90-ghost.mjs.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { createPreloader, isCoverReady, markCoverReady, type ImgLike } from '../src/moments/coverPreload';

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

describe('Runde 90, Punkt 4: Vorschau gleich echte Karte bei Audio', () => {
  it('Titelbild: vorgeladen und dekodiert gilt als bereit, die Karte startet sichtbar statt mit Platzhalter', () => {
    expect(isCoverReady('')).toBe(false);
    expect(isCoverReady('https://img.test/a.png')).toBe(false);
    markCoverReady('https://img.test/a.png');
    expect(isCoverReady('https://img.test/a.png')).toBe(true);
    const pc = read('src/moments/phone/PhoneContent.tsx');
    expect(pc).toContain("st.src === thumb ? st.p : isCoverReady(small) ? 'ready' : 'wait'");
    expect(pc).toContain("markCoverReady(el.getAttribute('src') ?? '')");
  });
  it('Vorladen: erst decode, dann bereit (Fehler beim Dekodieren zählt nicht als Ladefehler)', async () => {
    const imgs: ImgLike[] = [];
    let decoded = 0;
    const pre = createPreloader({
      make: () => {
        const i: ImgLike = { referrerPolicy: '', decoding: '', onload: null, onerror: null, src: '', decode: () => { decoded++; return Promise.resolve(); } };
        imgs.push(i);
        return i;
      },
      now: () => 0,
    });
    const done = vi.fn();
    pre.request('https://img.test/pre-1.png', done);
    imgs[0].onload?.({} as Event);
    await Promise.resolve();
    await Promise.resolve();
    expect(decoded).toBe(1);
    expect(done).toHaveBeenCalledWith(true, 0);
    expect(isCoverReady('https://img.test/pre-1.png')).toBe(true);
    // decode scheitert: Laden gilt trotzdem als gelungen, bereit wird es nicht
    pre.request('https://img.test/pre-2.png', done);
    imgs[1].decode = () => Promise.reject(new Error('x'));
    imgs[1].onload?.({} as Event);
    await Promise.resolve();
    await Promise.resolve();
    expect(done).toHaveBeenLastCalledWith(true, 0);
    expect(isCoverReady('https://img.test/pre-2.png')).toBe(false);
  });
  it('Vorschau und echte Karte starten mit derselben Untertitelzeile (startCue), nicht mehr mit -1', () => {
    expect(feed).toContain('cueIdx={startCue(nb)}');
    expect(feed).toContain('shownCue.current = startCue(queue.current[next]);');
    expect(feed).toContain('shownCue.current = startCue(nm);');
    expect(feed).toContain("formRef.current === 'audio' && nm?.cues ? Math.max(-2, cueIndexAt(nm.cues, 0)) : -2");
  });
});

describe('Runde 90, Punkt 5: Einrasten entlasten (Quelltext)', () => {
  it('keine erzwungenen Layouts im Wischpfad: kein offsetHeight in glideTo, worldBg aus der Tabelle, Ambient liest die Fläche einmal', () => {
    const glide = feed.slice(feed.indexOf('const glideTo = '), feed.indexOf('/** Seite wechseln (dir 1'));
    expect(glide).not.toContain('offsetHeight');
    const pc = read('src/moments/phone/PhoneContent.tsx');
    expect(pc).toContain('const worldBgTable = new Map<string, string>();');
    expect(pc).toContain('if (v === undefined) {');
    const amb = read('src/moments/Ambient.tsx');
    expect(amb).toContain('(hiddenKnown ??= getComputedStyle(cv).display ===');
    expect(amb).not.toMatch(/useEffect\(\(\) => \{\s*const cv = ref\.current;\s*if \(!cv \|\| !src\) return;[\s\S]{0,200}getComputedStyle\(cv\)/);
    const lyr = read('src/moments/phone/PhoneLyrics.tsx');
    expect(lyr.indexOf('if (instant || reduced) {')).toBeLessThan(lyr.indexOf('getComputedStyle(c).transform'));
  });
  it('Zustandsschreiben des Wechsels läuft hinter der Bewegung (Leerlauf, Rückfall 300 ms), nur Handy, beim Verdecken sofort', () => {
    expect(feed).toContain('const deferU = useRef(false);');
    expect(feed).toContain('idleId = w.requestIdleCallback(runLater, { timeout: 600 })');
    expect(feed).toContain('}, 300);');
    expect(feed).toContain('deferU.current = commitSwipe.current && phoneRef.current && !isBackground(document.visibilityState);');
    expect(feed).toContain('commitSwipe.current = true;');
    expect(feed).toContain("window.addEventListener('pagehide', runLater);");
    // Der Medienstart bleibt in der Geste
    const up = feed.slice(feed.indexOf('const res = ph89'), feed.indexOf('settle(res ===', feed.indexOf('const res = ph89')));
    expect(up).toContain('playInGesture(idxRef.current + 1)');
  });
});
