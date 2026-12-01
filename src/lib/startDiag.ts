// Runde 60: Diagnosezeilen zum Start (Build) und zur Kopfleistenhöhe. Alles geht über diagLog, also in denselben Puffer wie die sync-Zeilen.
import { diagLog } from './diag';
import { HEAD_TOP_KEY, clampHeadTop } from '../moments/phone/viewport';

/** "build: <Kennung> <Zeit ISO>": belegt nach einem Deploy, welche Version das Gerät wirklich geladen hat */
export const buildLine = (commit: string, builtAt: string): string => `build: ${commit} ${builtAt}`;

/** Start: "head: top <n> px (own)" bei gespeichertem gültigem Wert, sonst "head: top default" */
export function headStartLine(raw: unknown): string {
  const own = clampHeadTop(raw);
  return own === undefined ? 'head: top default' : `head: top ${own} px (own)`;
}

/** Änderung über Higher und Lower */
export const headSetLine = (n: number, was: number): string => `head: top set ${n} px (was ${was})`;

/** Einmal beim App-Start (main.tsx) */
export function logStartup(): void {
  diagLog.push(buildLine(__APP_COMMIT__, __APP_BUILT__));
  let raw: string | null = null;
  try { raw = window.localStorage.getItem(HEAD_TOP_KEY); } catch { raw = null; }
  diagLog.push(headStartLine(raw));
}
