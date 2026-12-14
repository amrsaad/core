// Runde 81: Video-Reiter nach einem Wisch (iOS). Ein Wisch zur Seite ist für iOS keine aktivierende Geste (aktivierend sind pointerup, touchend, click, keydown eines Tipps).
// Der erste Moment im Video-Reiter kann ohne Tipp nicht mit Ton starten. Dieses Modul merkt sich, WIE der Reiter erreicht wurde und ob seitdem ein Tipp kam.
// Der Feed (je Reiter neu gebaut, darum Modulzustand wie gesture.ts) fragt beim Zuweisen des aktuellen Moments: wartet er auf den Tipp (Tippfläche, kein Startversuch)?
// Dasselbe Muster wie audioDeck (Runde 76: viaSwipe, swipeGuardAt), nur ohne Element: hier gibt es keine Freischaltung, die einen späteren Start ohne Geste erlaubte
// (der YouTube-IFrame und jedes neu gebaute Video-Element brauchen nach einem Reiterwechsel wieder eine Geste).

export type EntryVia = 'tap' | 'swipe' | 'key';

/** So lange nach einem Reiterwechsel per Wisch gelten pointerup, touchend und click desselben Griffs nicht als Aktivierung (ein neuer pointerdown oder keydown beendet das früher) */
export const SWIPE_GUARD_MS = 1500;
/** Ein Start gilt in der Diagnose als "auto", wenn der Reiterwechsel länger als so viele ms zurückliegt */
export const ENTRY_CTX_MS = 3000;

const ACTIVATING = new Set(['pointerup', 'touchend', 'click', 'keydown']);

interface State {
  /** Reiterwechsel in den Video-Reiter per Wisch (Touch), seitdem noch keine gültige Aktivierung */
  pending: boolean;
  /** Beginn des Wischs, dessen eigenes Loslassen nicht zählt (0: kein Schutz) */
  guardAt: number;
  entryVia: EntryVia | 'none';
  entryAt: number;
  lastGesture: string;
  /** Zeitpunkt der letzten gültigen Aktivierung (0: keine) */
  actAt: number;
}

const fresh = (): State => ({ pending: false, guardAt: 0, entryVia: 'none', entryAt: 0, lastGesture: 'none', actAt: 0 });
let st: State = fresh();

/**
 * Reiterwechsel melden (setForm). Nur ein Wisch mit Touch, Stift oder unbekanntem Zeiger in den Video-Reiter gibt keine Aktivierung (mouse: ein Mausdruck ist am Desktop eine).
 * ios: die Regel gilt nur auf iOS, anderswo bleibt alles wie vor Runde 81.
 */
export function markEntry(target: string, via: EntryVia, o: { mouse?: boolean; ios?: boolean; now?: number } = {}): void {
  const now = o.now ?? Date.now();
  st.entryVia = via;
  st.entryAt = now;
  const swipe = via === 'swipe' && !o.mouse;
  st.pending = !!o.ios && swipe && target === 'video';
  st.guardAt = swipe ? now : 0;
  // Ein Tipp oder eine Taste auf den Reiter ist selbst die Aktivierung
  if (!swipe) st.actAt = now;
  st.lastGesture = swipe ? 'swipe' : via === 'key' ? 'keydown' : 'click';
}

/** Jede Geste des Dokuments (gesture.ts) melden. Gibt true zurück, wenn dieses Ereignis eine gültige Aktivierung war. */
export function noteGesture(type: string, now = Date.now()): boolean {
  if (type === 'pointerdown' || type === 'keydown') st.guardAt = 0;
  else if (st.guardAt && now - st.guardAt > SWIPE_GUARD_MS) st.guardAt = 0;
  // Das Loslassen des Wischs, der den Reiter gewechselt hat, ist keine Aktivierung (iOS zählt ein Loslassen nach einer Bewegung nicht)
  const guarded = !!st.guardAt && (type === 'pointerup' || type === 'touchend' || type === 'click');
  st.lastGesture = guarded ? 'swipe' : type;
  if (!ACTIVATING.has(type) || guarded) return false;
  st.actAt = now;
  // Das Warten auf den Tipp endet NICHT durch pointerup, touchend oder click: auch das Loslassen eines senkrechten Wischs meldet sie, startet aber nichts.
  // Es endet nur durch activate() (Start in einem echten Tipp, startFromTap), eine Taste oder einen Reiterwechsel per Tipp (markEntry).
  if (type === 'keydown') st.pending = false;
  return true;
}

/** Wartet der aktuelle Moment auf einen Tipp? Nur auf iOS nach einem Wisch in den Video-Reiter und ohne Aktivierung seitdem. */
export const needsTap = (): boolean => st.pending;

/** Ein Start in einer echten Geste (startFromTap) ist geschehen */
export function activate(now = Date.now()): void {
  st.pending = false;
  st.actAt = now;
}

/** Herkunft für die Diagnosezeile: "auto", wenn kein Reiterwechsel in den letzten ENTRY_CTX_MS lag */
export function entryVia(now = Date.now()): EntryVia | 'auto' {
  return st.entryVia !== 'none' && now - st.entryAt <= ENTRY_CTX_MS ? st.entryVia : 'auto';
}

/** Diagnosezeile beim Reiterwechsel in Video (reine Diagnose) */
export function ctxLine(o: { gestSeen: boolean; soundOff: boolean; now?: number }): string {
  const now = o.now ?? Date.now();
  return `video: start ctx via=${entryVia(now)} gestSeen=${o.gestSeen ? 1 : 0} soundOff=${o.soundOff ? 1 : 0} unlocked=${st.pending ? 0 : st.actAt ? 1 : 0} lastGesture=${st.lastGesture} actAge=${st.actAt ? Math.round(now - st.actAt) : 'n/a'}`;
}

/** Nur Tests: Zustand zurücksetzen */
export function resetVideoActivationForTest(): void {
  st = fresh();
}
