// Runde 111: Schutz beim Start. Eine installierte App hat kein Adressfeld: bleibt Today weiß, muss sie von selbst zum bisherigen Feed zurückfinden,
// auch bei Fehlern, die die Fehlergrenze nicht sieht. Jeder Start in Today zählt einen Strich, ein Start, der trägt, löscht die Striche.
// Nach zwei Strichen hintereinander startet die App in Classic. Nur localStorage.
import { lsKey } from '../lib/ns';

export const STRIKES_KEY = lsKey('today.boot.v1');
export const MAX_STRIKES = 2;
/** So lange (ms) nach dem ersten Rendern muss die App stehen, außer sie wird vorher normal verlassen */
export const ALIVE_MS = 10_000;

/** Start in Today mit `strikes` offenen Strichen: zurück nach Classic oder einen Strich dazu */
export const bootDecision = (strikes: number): { classic: boolean; strikes: number } => (strikes >= MAX_STRIKES ? { classic: true, strikes: 0 } : { classic: false, strikes: strikes + 1 });

export function readStrikes(): number {
  try {
    const n = Number(localStorage.getItem(STRIKES_KEY));
    return Number.isInteger(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function writeStrikes(n: number): void {
  try {
    if (n > 0) localStorage.setItem(STRIKES_KEY, String(n));
    else localStorage.removeItem(STRIKES_KEY);
  } catch {
    /* gesperrt: ohne Speicher kein Zähler, dann gibt es auch keine dauerhafte Wahl */
  }
}

let armed = false;

/**
 * Today hat zum ersten Mal gerendert. Die Striche fallen nach ALIVE_MS oder beim normalen Verlassen davor, beides nur, wenn dann noch etwas
 * auf dem Schirm steht (nach einem Absturz ist #root leer). So zählt auch ein Fehler, der erst kurz nach dem ersten Bild zuschlägt.
 */
export function todayRendered(): void {
  if (armed) return;
  armed = true;
  const ok = () => {
    if (document.getElementById('root')?.childElementCount) writeStrikes(0);
  };
  window.setTimeout(ok, ALIVE_MS);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && ok());
  window.addEventListener('pagehide', ok);
}
