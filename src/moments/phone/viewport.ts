/**
 * Runde 50c: Rückfall für das zu kurze Layout-Fenster der installierten iPhone-App (WebKit-Fehler 301108).
 * Befund vom Gerät (393x852, Sicherheitsrand oben 59): innerHeight ist 793, also screen.height minus die obere Sicherheitsrand-Höhe, solange die Seite kürzer als der Bildschirm ist.
 * Die Hauptabhilfe steht in phone.css (html min-height). Greift sie nicht, erkennt die Funktion unten genau diesen Fall, damit die untere Leiste nicht angeschnitten wird.
 * Rein, ohne Browser, damit sie in Node getestet wird.
 */
export interface PhoneViewportInput {
  /** installierte Web-App (navigator.standalone oder display-mode standalone) */
  standalone: boolean;
  /** Hochformat */
  portrait: boolean;
  screenH: number;
  innerH: number;
  /** obere Sicherheitsrand-Höhe in px */
  safeT: number;
}

/** Fenster kürzer als der Bildschirm um genau die Statusleiste? Bedingungen: Standalone, Hochformat, Differenz 20 bis 80 px, Differenz höchstens 4 px von der oberen Sicherheitsrand-Höhe entfernt. */
export function phoneShortWindow(i: PhoneViewportInput): boolean {
  if (!i.standalone || !i.portrait) return false;
  if (![i.screenH, i.innerH, i.safeT].every((n) => Number.isFinite(n) && n >= 0)) return false;
  const diff = i.screenH - i.innerH;
  if (diff < 20 || diff > 80) return false;
  return Math.abs(diff - i.safeT) <= 4;
}

const r = (n: number | undefined): string => (n === undefined || !Number.isFinite(n) ? '?' : String(Math.round(n * 10) / 10));
const pair = (t?: number, b?: number): string => (t === undefined ? 'none' : `${r(t)},${r(b)}`);

export interface PhoneViewportReading {
  iw: number; ih: number; vvh?: number; ch: number; sw: number; sh: number; st: number; sb: number;
  standalone: boolean; ios: string;
  head?: [number, number]; bar?: [number, number]; feed?: [number, number];
  /** Wert von document.documentElement.scrollHeight */
  dh: number;
  /** window.scrollY */
  sy: number;
  /** Element an (Breite/2, 2): tagName.ersteKlasse oder none */
  top: string;
  /** Höhe des festen Bandes #ios-edge-band in px oder none (nicht angezeigt) */
  band?: number;
  /** Erstes Element mit position fixed in der Kette des Elements am Punkt (Breite/2, 4): tagName.id oder tagName.ersteKlasse oder none */
  pt?: string;
  /** Rückfall aktiv (data-ph-short) */
  short: boolean;
  /** Wert der Meta-Angabe apple-mobile-web-app-status-bar-style oder none (Runde 54) */
  sbs?: string;
  /** Wirksamer Wert von --ph-clear in px (Runde 58b) */
  clear?: number;
}

/** Diag-Zeile "vp: ..." (keine personenbezogenen Daten, vom User-Agent nur die Hauptversion) */
export function phoneViewportLine(v: PhoneViewportReading): string {
  return `vp: iw=${r(v.iw)} ih=${r(v.ih)} vvh=${r(v.vvh)} ch=${r(v.ch)} sw=${r(v.sw)} sh=${r(v.sh)} st=${r(v.st)} sb=${r(v.sb)} standalone=${v.standalone ? 'yes' : 'no'} ios=${v.ios} head=${pair(v.head?.[0], v.head?.[1])} bar=${pair(v.bar?.[0], v.bar?.[1])} feed=${pair(v.feed?.[0], v.feed?.[1])} dh=${r(v.dh)} sy=${r(v.sy)} top=${v.top} band=${v.band === undefined ? 'none' : r(v.band)} pt=${v.pt ?? 'none'} short=${v.short ? 'yes' : 'no'} sbs=${v.sbs ?? 'none'} clear=${v.clear === undefined ? 'none' : r(v.clear)}`;
}

/** Runde 54: Abstand der Kopfleiste zur Oberkante in der installierten App ohne black-translucent (Statusleiste über dem Fenster, Sicherheitsrand oben 0): mindestens 12 px, so hoch wie das Band #ios-edge-band (index.html). */
export const EDGE_MIN_PX = 12;
/** Runde 58b: iOS 27 zeichnet in installierten Web-Apps mit durchscheinender Statusleiste (Sicherheitsrand oben größer 0, Max' Gerät: 59 pt) die obersten rund 105 pt weich (Foto von Max, Reiterleiste verwaschen, die Zeile ab rund 127 pt scharf).
 *  Dort beginnt die oberste Bedienzeile erst bei 112 px ab Bildschirmoberkante (105 pt Weichzeichner plus Luft). Am echten Gerät unbelegt. */
export const IOS_BLUR_PX = 112;
/** Runde 59: Höhe der obersten Bedienzeile einstellbar (Settings, Karte "Header position"), Bereich 60 bis 140 px in Schritten von 4, gespeichert unter HEAD_TOP_KEY. */
export const HEAD_TOP_MIN_PX = 60;
export const HEAD_TOP_MAX_PX = 140;
export const HEAD_TOP_STEP_PX = 4;
export const HEAD_TOP_KEY = 'core-head-top';

/** Ganze Zahl im Bereich 60 bis 140 oder undefined, wenn n keine endliche Zahl ist (Zeichenketten wie "96" zählen als Zahl, leer und null nicht) */
export function clampHeadTop(n: unknown): number | undefined {
  if (n === null || n === undefined || typeof n === 'boolean') return undefined;
  if (typeof n === 'string' && n.trim() === '') return undefined;
  if (typeof n !== 'number' && typeof n !== 'string') return undefined;
  const v = Number(n);
  if (!Number.isFinite(v)) return undefined;
  return Math.min(HEAD_TOP_MAX_PX, Math.max(HEAD_TOP_MIN_PX, Math.round(v)));
}

/** Ein Schritt höher (dir -1) oder tiefer (dir 1), begrenzt auf 60 bis 140 */
export function stepHeadTop(current: number, dir: -1 | 1): number {
  return Math.min(HEAD_TOP_MAX_PX, Math.max(HEAD_TOP_MIN_PX, current + dir * HEAD_TOP_STEP_PX));
}

export const edgeClear = (standalone: boolean, safeT: number, headTop?: number): number => {
  if (!standalone || !Number.isFinite(safeT) || safeT < 0) return 0;
  if (safeT > 0) {
    const own = clampHeadTop(headTop);
    // Eigener Wert: mindestens 1, damit data-ph-blur und damit die Karte in Settings nie entfallen (Sicherheitsrand 62 und Wert 60 ergäben sonst 0, der Nutzer könnte nicht mehr zurückstellen)
    if (own !== undefined) return Math.max(1, own - safeT);
    return Math.max(0, IOS_BLUR_PX - safeT);
  }
  return EDGE_MIN_PX;
};

/** Hauptversion von iOS aus dem User-Agent oder "?" */
export function iosMajor(ua: string): string {
  const m = /OS (\d+)[_.]/.exec(ua) ?? /Version\/(\d+)\./.exec(ua);
  return m ? m[1] : '?';
}

/** Höchstens eine Zeile je 2 s (gap überschreibt den Abstand, z. B. für die Wiederholung nach 1,5 s) und fünf je Sitzung */
export function makeVpLimiter(minGapMs = 2000, max = 5) {
  let n = 0;
  let last = -Infinity;
  return (now: number, gap = minGapMs): boolean => {
    if (n >= max || now - last < gap) return false;
    n++;
    last = now;
    return true;
  };
}
