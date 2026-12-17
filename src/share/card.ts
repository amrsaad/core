import { atTime } from '../moments/hook';

/**
 * Zitatkarte fürs Teilen (Runde 66, Teil B): PNG 1080 x 1080, in der App per Canvas gezeichnet, nur Text auf der festen Fläche --clip-bg.
 * Kein Logo, kein Foto, kein Titelbild (fremde Bilder gehören nicht in die Karte), kein Verlauf, kein Rahmen, kein Schatten.
 * Die Regeln (Größe nach Länge, Umbruch, Kürzen) sind rein und mit einer Messfunktion testbar, das Zeichnen braucht den Canvas des Browsers.
 */
export const CARD_SIZE = 1080;
export const CARD_MARGIN = 96;
export const CARD_MAX_LINES = 7;
export const CARD_LINE_HEIGHT = 1.3;
export const AREA_NAME = { beat: 'Beat', body: 'Body', brain: 'Brain' } as const;
export type CardArea = keyof typeof AREA_NAME;

export interface CardInput {
  hook: string;
  channel: string;
  area: CardArea;
  /** Länge des Ausschnitts in Sekunden */
  seconds: number;
  rtl: boolean;
  /** Runde 90: kurzer Link, steht unter "<Länge> · core" (ohne https://). Fehlt er oder ist er länger als CARD_LINK_MAX Zeichen, bleibt die Zeile weg. */
  link?: string;
}

/** Runde 90: Link ohne Schema, für die Karte */
export const cardLink = (url: string | undefined): string => {
  const l = (url ?? '').trim().replace(/^https?:\/\//i, '');
  return l && Array.from(l).length <= CARD_LINK_MAX ? l : '';
};
export const CARD_LINK_MAX = 90;
/** Schriftgröße der Link-Zeile: 30 px, schmaler gerechnet, bis der Link in die Spalte passt, nie unter 22 px */
export const linkSize = (width30: number, maxWidth: number): number => Math.max(22, Math.min(30, Math.floor((30 * maxWidth) / Math.max(1, width30))));

/** Größe der Überschrift nach Länge: bis 60 Zeichen 76 px, bis 100 Zeichen 64 px, darüber 54 px */
export const hookSize = (chars: number): number => (chars <= 60 ? 76 : chars <= 100 ? 64 : 54);

/** Zeile 2 unten: "<Länge als m:ss> · core". Ohne Länge (Text-Moment) nur "core". */
export const metaLine = (seconds: number): string => (seconds >= 1 ? `${atTime(seconds)} · core` : 'core');

/** Kürzt mit "…", bis der Text in die Breite passt */
export function fitEllipsis(text: string, maxWidth: number, measure: (s: string) => number): string {
  if (measure(text) <= maxWidth) return text;
  const chars = Array.from(text);
  while (chars.length > 1 && measure(`${chars.join('').trimEnd()}…`) > maxWidth) chars.pop();
  return `${chars.join('').trimEnd()}…`;
}

/** Umbruch an Wortgrenzen. Ein einzelnes Wort, das breiter als die Zeile ist, bricht zeichenweise. Mehr als maxLines Zeilen: die letzte endet mit "…". */
export function wrapLines(text: string, maxWidth: number, measure: (s: string) => number, maxLines = CARD_MAX_LINES): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (measure(next) <= maxWidth) {
      cur = next;
      continue;
    }
    if (cur) lines.push(cur);
    cur = '';
    let rest = w;
    while (measure(rest) > maxWidth && Array.from(rest).length > 1) {
      const cs = Array.from(rest);
      let n = cs.length - 1;
      while (n > 1 && measure(cs.slice(0, n).join('')) > maxWidth) n--;
      lines.push(cs.slice(0, n).join(''));
      rest = cs.slice(n).join('');
    }
    cur = rest;
  }
  if (cur) lines.push(cur);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = fitEllipsis(`${kept[maxLines - 1]} ${lines.slice(maxLines).join(' ')}`, maxWidth, measure);
  return kept;
}

const FONT_UI = "-apple-system, BlinkMacSystemFont, 'SF Pro Text', system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif";
const FONT_AR = `'Noto Sans Arabic', 'Geeza Pro', ${FONT_UI}`;

export interface CardLayout {
  width: number;
  height: number;
  rtl: boolean;
  size: number;
  lines: string[];
  hookY: number;
  channel: string;
  meta: string;
  /** Runde 90: Link-Zeile (leer: keine) und ihre Schriftgröße */
  link: string;
  linkPx: number;
}

/** Schrift laden (nur Arabisch braucht die eigene Datei), höchstens zwei Sekunden warten */
async function loadFonts(rtl: boolean, sample: string): Promise<void> {
  if (!rtl || typeof document === 'undefined' || !document.fonts?.load) return;
  const t = new Promise<void>((r) => setTimeout(r, 2000));
  await Promise.race([Promise.all([document.fonts.load("600 76px 'Noto Sans Arabic'", sample), document.fonts.load("400 36px 'Noto Sans Arabic'", sample)]).then(() => undefined), t]).catch(() => undefined);
}

/** Farbe aus einem Token (tokens.css). Canvas kennt kein var(), darum wird der Wert gelesen. */
function tok(name: string): string {
  try {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  } catch {
    return '';
  }
}

/** Zeichnet die Karte auf einen Canvas und gibt das Layout zurück (für die Prüfung). Nur im Browser. */
export function drawCard(canvas: HTMLCanvasElement, c: CardInput): CardLayout {
  const S = CARD_SIZE;
  const M = CARD_MARGIN;
  const W = S - 2 * M;
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  const fam = c.rtl ? FONT_AR : FONT_UI;
  const font = (px: number, weight = 600) => `${weight} ${px}px ${fam}`;
  const bg = tok('--clip-bg');
  const fg = tok('--clip-fg');
  const muted = tok('--clip-muted');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);
  ctx.direction = c.rtl ? 'rtl' : 'ltr';
  ctx.textAlign = c.rtl ? 'right' : 'left';
  ctx.textBaseline = 'top';
  const x = c.rtl ? S - M : M;
  const hook = c.hook.trim();
  const size = hookSize(Array.from(hook).length);
  ctx.font = font(size);
  const measureHook = (s: string) => ctx.measureText(s).width;
  const lines = wrapLines(hook, W, measureHook);
  const lh = size * CARD_LINE_HEIGHT;

  // Oben: Punkt 20 px in der Bereichsfarbe und Bereichsname 36 px. Arabisch: Punkt rechts außen, Name links davon.
  // Bereichsname und Meta-Zeile sind lateinisch und stehen immer in der UI-Schrift, damit die Grundlinie auf arabischen und lateinischen Karten gleich liegt
  ctx.font = `400 36px ${FONT_UI}`;
  const name = AREA_NAME[c.area];
  const topH = 36 * CARD_LINE_HEIGHT;
  const dotY = M + topH / 2;
  ctx.fillStyle = tok(`--c-${c.area}-dk`);
  ctx.beginPath();
  const dotX = c.rtl ? S - M - 10 : M + 10;
  ctx.arc(dotX, dotY, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = muted;
  ctx.fillText(name, c.rtl ? S - M - 20 - 16 : M + 20 + 16, M + (topH - 36) / 2);

  // Unten: Kanal 36 px weiß, darunter "<Länge> · core" 30 px
  ctx.font = font(36, 600);
  const channel = fitEllipsis(c.channel.trim(), W, (s) => ctx.measureText(s).width);
  const meta = metaLine(c.seconds);
  const link = cardLink(c.link);
  // Link-Zeile: in der UI-Schrift, links (lateinisch, auch auf der arabischen Karte), Breite auf die Spalte angepasst
  ctx.font = `400 30px ${FONT_UI}`;
  const linkPx = link ? linkSize(ctx.measureText(link).width, W) : 30;
  const linkH = link ? 8 + linkPx * CARD_LINE_HEIGHT : 0;
  const botH = 36 * CARD_LINE_HEIGHT + 8 + 30 * CARD_LINE_HEIGHT + linkH;
  const botY = S - M - botH;
  ctx.fillStyle = fg;
  ctx.fillText(channel, x, botY + (36 * CARD_LINE_HEIGHT - 36) / 2);
  ctx.font = `400 30px ${FONT_UI}`;
  ctx.fillStyle = muted;
  // "<Länge> · core" bleibt in dieser Reihenfolge lesbar, auch rechtsbündig auf der arabischen Karte
  ctx.direction = 'ltr';
  ctx.fillText(meta, x, botY + 36 * CARD_LINE_HEIGHT + 8 + (30 * CARD_LINE_HEIGHT - 30) / 2);
  if (link) {
    ctx.font = `400 ${linkPx}px ${FONT_UI}`;
    ctx.fillStyle = fg;
    ctx.fillText(link, x, botY + 36 * CARD_LINE_HEIGHT + 8 + 30 * CARD_LINE_HEIGHT + 8 + (linkPx * CARD_LINE_HEIGHT - linkPx) / 2);
  }
  ctx.direction = c.rtl ? 'rtl' : 'ltr';

  // Mitte: Überschrift, im Raum zwischen oberer und unterer Zeile senkrecht zentriert
  const top = M + topH;
  const hookH = lines.length * lh;
  const hookY = top + (botY - top - hookH) / 2;
  ctx.font = font(size);
  ctx.fillStyle = fg;
  lines.forEach((l, i) => ctx.fillText(l, x, hookY + i * lh + (lh - size) / 2));
  return { width: S, height: S, rtl: c.rtl, size, lines, hookY, channel, meta, link, linkPx };
}

/** Die Karte als PNG-Datei oder null (kein Canvas, Schrift oder Kodierung fehlt). Misst die Zeit als performance.measure("core-share-card"). */
export async function renderCard(c: CardInput): Promise<File | null> {
  if (typeof document === 'undefined') return null;
  try {
    const t0 = performance.now();
    await loadFonts(c.rtl, c.hook);
    const canvas = document.createElement('canvas');
    drawCard(canvas, c);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
    try {
      performance.measure('core-share-card', { start: t0, end: performance.now() });
    } catch {
      /* ohne User Timing */
    }
    return blob ? new File([blob], 'core-clip.png', { type: 'image/png' }) : null;
  } catch {
    return null;
  }
}
