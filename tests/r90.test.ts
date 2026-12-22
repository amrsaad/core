// Runde 90: Kartenwechsel (Text-Reiter bewegt sich, Vorschau gleich echte Karte, Einrasten entlastet) und Teilen mit Link. Reine Funktionen und Quelltext-Prüfungen, kein Browser.
// Die Messwerte (Bildfolgen, Hauptthread) liefern tests/e2e/r90-*.mjs, die Pixelgleichheit tests/e2e/r90-ghost.mjs.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { cardLink, CARD_LINK_MAX, linkSize } from '../src/share/card';
import { shareClipboardText, shareLinkData, type ShareBundle } from '../src/share/link';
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
    expect(feed).toContain('(t.dy < 0 && t.end && tx.current.canNext()) || (t.dy > 0 && t.top && tx.current.canPrev())');
    expect(feed).toContain("t.mode = 'scroll'");
    expect(feed).toContain("if (mode === 'h' && e.type === 'touchend') tx.current.swipeTab(t.dx, t.dy);");
    expect(feed).toContain('const res = decideRelease(y, v, t.h, tx.current.canNext(), tx.current.canPrev());');
  });
  it('Nachbarkarten werden im Leerlauf gemessen (kein Messen im Layout-Effekt des Wechsels), Schlüssel des Merkers ohne Layout-Lesen', () => {
    const fit = read('src/moments/phone/usePhoneTextFit.ts');
    expect(feed).toContain("queue.current[idx + 1]?.id, noopLog, true)");
    expect(fit).toContain('cancelIdle = idle(fitDeferred);');
    // Runde 90b: solange das verschobene Messen aussteht, misst der ResizeObserver nicht selbst
    expect(fit).toContain('if (pending) return;');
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
    expect(feed).toContain("window.addEventListener('pagehide', runLater, true);");
    // Der Medienstart bleibt in der Geste
    const up = feed.slice(feed.indexOf('const res = ph89'), feed.indexOf('settle(res ===', feed.indexOf('const res = ph89')));
    expect(up).toContain('playInGesture(idxRef.current + 1)');
  });
});

describe('Runde 90, Punkt 7: Teilen mit Link', () => {
  const b: ShareBundle = {
    title: 'Hook',
    text: 'Channel · Episode\nexample.org/core/clip/#sAb3x9Qz.Kd82mNq0PzLw71Xa',
    textPlain: 'Hook\nChannel · Episode\nexample.org/core/clip/#sAb3x9Qz.Kd82mNq0PzLw71Xa',
    url: 'example.org/core/clip/#sAb3x9Qz.Kd82mNq0PzLw71Xa',
    card: null,
  };
  it('Share link: Titel, Text ohne die Link-Zeile, Link nur im Feld url, keine Datei', () => {
    const d = shareLinkData(b);
    expect(d).toEqual({ title: 'Hook', text: 'Hook\nChannel · Episode', url: b.url });
    expect(d.files).toBeUndefined();
    expect(d.text).not.toContain(b.url);
  });
  it('Zwischenablage beim Teilen der Karte: die Nachricht mit Link (zwei Zeilen)', () => {
    expect(shareClipboardText(b)).toBe(b.text);
    expect(shareClipboardText(b).split('\n')).toHaveLength(2);
    expect(shareClipboardText(b)).toContain(b.url);
  });
  it('Karte: Link ohne Schema, nur wenn kurz, Schrift passt sich der Spalte an (22 bis 30 px)', () => {
    expect(cardLink('https://example.org/core/clip/#sAb3x9Qz.Kd82mNq0PzLw71Xa')).toBe('example.org/core/clip/#sAb3x9Qz.Kd82mNq0PzLw71Xa');
    expect(cardLink('http://x.org/a')).toBe('x.org/a');
    expect(cardLink(undefined)).toBe('');
    expect(cardLink(`https://example.org/${'a'.repeat(CARD_LINK_MAX)}`)).toBe('');
    expect(linkSize(500, 888)).toBe(30);
    expect(linkSize(960, 888)).toBe(27);
    expect(linkSize(5000, 888)).toBe(22);
  });
  it('Blatt: zwei klare Wahlen Share card und Share link, Copy bleibt, Hinweis in US English, Zwischenablage vor navigator.share', () => {
    const sheet = read('src/components/ShareSheet.tsx');
    expect(sheet).toMatch(/data-testid="share-system">\s*<Icon name="export" \/>\s*Share card/);
    expect(sheet).toMatch(/data-testid="share-link">\s*<Icon name="link" \/>\s*Share link/);
    expect(sheet).toMatch(/data-testid="share-copy">\s*<Icon name="copy" \/>\s*Copy\s/);
    expect(feed).toContain("'Link copied. Paste it as the caption.'");
    const sys = feed.slice(feed.indexOf('const systemShare = async'), feed.indexOf('const shareLink = async'));
    expect(sys.indexOf('shareClipboardText(shareBundle)')).toBeGreaterThan(-1);
    expect(sys.indexOf('shareClipboardText(shareBundle)')).toBeLessThan(sys.indexOf('navigator.share(shareData(shareBundle))'));
    expect(sys).toContain('.catch(() => {})');
    const link = feed.slice(feed.indexOf('const shareLink = async'), feed.indexOf('/** Blatt schließen'));
    expect(link).toContain('navigator.share(shareLinkData(shareBundle))');
    expect(link).not.toContain('files');
  });
});

describe('Runde 90, Punkt 6: eine Diagnosezeile je Wisch', () => {
  const ts = (n: number, step: number, from = 1000) => Array.from({ length: n }, (_, i) => from + i * step);
  it('zählt verlorene Frames je Phase und den längsten Abstand, ohne Moment-ID', async () => {
    const { swipeLine, swipePhases } = await import('../src/moments/swipeDiag');
    // 60 Hz: Ziehen 10 Frames, bei 1200 eine Lücke von 50 ms (2 verloren), Gleiten bis 1500, danach ein Abstand von 33 ms
    const a = ts(12, 16.67);
    const b = [a[a.length - 1] + 50, a[a.length - 1] + 66.7, a[a.length - 1] + 83.4];
    const t = [...a, ...b];
    const rel = a[a.length - 1] + 40;
    const end = b[2];
    const i = { tab: 'audio' as const, ts: [...t, end + 16.67, end + 50, end + 66.7], release: rel, glideEnd: end, finger: 1.2, start: 1.18, dur: 300 };
    const p = swipePhases(i);
    expect(p.hz).toBe(60);
    expect(p.drag).toBe(0);
    expect(p.glide).toBe(2);
    expect(p.after).toBe(1);
    expect(p.gap).toBe(50);
    const line = swipeLine(i);
    expect(line).toBe('swipe: audio v 1.20 s0 1.18 d 300ms lost 0/2/1 gap 50ms 60Hz raf 17/17ms');
    // Runde 95: Kennung für die Fahrt im Compositor, ganz hinten
    expect(swipeLine({ ...i, compositor: true })).toBe(`${line} c`);
    expect(line).not.toMatch(/\d{4}-\d|shar|mom/i);
  });
  it('120 Hz wird erkannt', async () => {
    const { swipePhases } = await import('../src/moments/swipeDiag');
    expect(swipePhases({ ts: ts(30, 8.33), release: 1100, glideEnd: 1200 }).hz).toBe(120);
  });
  it('die ersten 40 Wische je Sitzung alle, danach jeder dritte', async () => {
    const { swipeLogged } = await import('../src/moments/swipeDiag');
    const n = Array.from({ length: 100 }, (_, i) => i + 1).filter(swipeLogged).length;
    expect(swipeLogged(1) && swipeLogged(40)).toBe(true);
    expect(swipeLogged(41) || swipeLogged(42)).toBe(false);
    expect(swipeLogged(43)).toBe(true);
    expect(n).toBe(40 + 20);
  });
  it('Verdrahtung: eine Zeile je Wisch aus stopMeter, nur Handy, über diag.current.push', () => {
    const body = feed.slice(feed.indexOf('const stopMeter'), feed.indexOf('const endMeter'));
    expect(body).toContain('si.on && phoneRef.current');
    expect(body).toContain('diag.current.push(swipeLine(');
    expect(body).toContain('swipeLogged(si.n)');
  });
});

describe('Runde 90, Prüferfunde (Quelltext)', () => {
  it('Text-Touch-Effekt: Handler über Ref auf den jüngsten Render, Cleanup beendet eine laufende Geste ohne Kartenwechsel', () => {
    const a = feed.indexOf('const tx = useRef({ settle,');
    const eff = feed.slice(a, feed.indexOf('}, [ph, hasText]);', a));
    expect(eff).toContain('tx.current = { settle,');
    expect(eff).toContain('tx.current.settle(res ===');
    expect(eff).not.toMatch(/[^.\w]settle\(res/);
    const clean = eff.slice(eff.indexOf("el.removeEventListener('touchcancel', onCancel);"));
    expect(clean).toContain('saveGate.busy = false;');
    expect(clean).toContain('dragging.current = false;');
    expect(clean).toContain('A.paint(0);');
    expect(clean).not.toContain('settle');
  });
  it('glideTo-Bewegung endet beim Unmount ohne onEnd', () => {
    expect(feed).toContain('mot.current.stop?.();\n      } catch {\n        /* Elemente schon weg */');
  });
  it('useAppState wendet Updater sofort auf latest an', () => {
    const u = read('src/lib/useAppState.ts');
    expect(u).toContain('const prev = latest.current;');
    expect(u).not.toContain('setState((prev) => {\n      if (!prev) return prev;\n      // Zeitstempel');
  });
});
