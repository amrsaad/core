/**
 * Runde 91a: gemeinsame Hilfen für die Messungen der Handy-Karten (Titelstufe im Video, Zeilenklemmung und Zeilenlage im Audio).
 * Ziel: im Fenster "Einrasten bis 300 ms danach" kein erzwungenes Layout mehr durch Karten, deren Ergebnis schon bekannt ist.
 * Die Vorschaukarten (.ph-ghost) messen im Leerlauf, die echte Karte holt das Ergebnis aus dem Merker. Der Schlüssel enthält Inhalt, Größe und Einstellungen,
 * Schriften, die nachladen, leeren den Merker (siehe clearAllFitMemos).
 */

/** Kurze Kennung eines Inhalts (FNV-1a, 32 Bit, hex): ändert sich der Text, ändert sich der Schlüssel */
export function sigOf(parts: readonly string[]): string {
  let h = 0x811c9dc5;
  for (const p of parts) {
    for (let i = 0; i < p.length; i++) {
      h ^= p.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    // Trenner, damit ["ab","c"] und ["a","bc"] verschieden sind
    h ^= 0x1f;
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

/** Schlüssel aus Teilen (Moment, Inhaltskennung, Größe, Einstellungen) */
export const memoKey = (parts: readonly (string | number | boolean)[]): string => parts.map((p) => (typeof p === 'boolean' ? (p ? '1' : '0') : String(p))).join('|');

/** Größe einer Fläche, wie sie der ResizeObserver zuletzt gemeldet hat (beim Einrasten kein clientWidth und clientHeight lesen müssen) */
export interface Box {
  w: number;
  h: number;
}
export const sameBox = (a: Box | null, b: Box | null): boolean => !!a && !!b && a.w === b.w && a.h === b.h;

const ALL: FitMemo<unknown>[] = [];
/** Merker mit Obergrenze: ist er voll, wird er geleert (wenige hundert Einträge, jeder ist klein) */
export class FitMemo<T> {
  private m = new Map<string, T>();
  constructor(private max = 300) {
    ALL.push(this as FitMemo<unknown>);
  }
  get(k: string): T | undefined {
    return this.m.get(k);
  }
  set(k: string, v: T): void {
    if (this.m.size >= this.max) this.m.clear();
    this.m.set(k, v);
  }
  clear(): void {
    this.m.clear();
  }
  get size(): number {
    return this.m.size;
  }
}
/** Schriften sind nachgeladen: alle gemerkten Ergebnisse gelten nicht mehr */
export function clearAllFitMemos(): void {
  for (const m of ALL) m.clear();
}

// ---- Aufgeschobenes Messen der Vorschaukarten ----
const pending = new Map<object, () => void>();
let idleCancel: null | (() => void) = null;
const runPending = () => {
  idleCancel?.();
  idleCancel = null;
  const todo = [...pending.values()];
  pending.clear();
  for (const f of todo) {
    try {
      f();
    } catch {
      /* eine fehlgeschlagene Messung verhindert die übrigen nicht */
    }
  }
};
/** Wartezeit, bevor der Leerlauf abgewartet wird: die ersten 300 ms nach dem Einrasten bleiben frei von dieser Arbeit (das Messen schreibt und liest abwechselnd und erzwingt Layout) */
export const DEFER_MS = 350;
/**
 * f nach DEFER_MS im Leerlauf ausführen (spätestens 600 ms später), je Besitzer höchstens eine Messung. Alle ausstehenden laufen in einem Aufruf.
 * Wird die Vorschau vorher sichtbar (Finger setzt auf), holt flushDeferredFits sie sofort nach.
 */
export function deferFit(owner: object, f: () => void): void {
  pending.set(owner, f);
  if (idleCancel) return;
  const w = window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (n: number) => void };
  let idleId = 0;
  const t = window.setTimeout(() => {
    if (w.requestIdleCallback) idleId = w.requestIdleCallback(runPending, { timeout: 600 });
    else runPending();
  }, DEFER_MS);
  idleCancel = () => {
    window.clearTimeout(t);
    if (idleId) w.cancelIdleCallback?.(idleId);
  };
}
export function cancelDeferredFit(owner: object): void {
  pending.delete(owner);
}
/** Ausstehende Messungen sofort nachholen, zum Beispiel wenn der Finger aufsetzt und die Vorschau sichtbar wird */
export function flushDeferredFits(): void {
  if (pending.size) runPending();
}

// Runde 91a (Auflage des Prüfers): Schriften können fertig laden, während keine Karte mit eigenem Hörer eingehängt ist (Text-Reiter, Video mit Untertiteln).
// Ein Hörer auf Modulebene leert die Merker darum immer. Er hängt vor den Hörern der Karten, die danach neu messen.
if (typeof document !== 'undefined') {
  (document as Document & { fonts?: FontFaceSet }).fonts?.addEventListener?.('loadingdone', clearAllFitMemos);
}
