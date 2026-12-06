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

/** Z8: Zeile zu einer unbehandelten Ablehnung, Name und Meldung auf 120 Zeichen gekürzt */
export function rejectionLine(reason: unknown): string {
  const r = reason as { name?: unknown; message?: unknown } | null | undefined;
  const name = typeof r?.name === 'string' && r.name ? r.name : typeof reason;
  let raw = '';
  try {
    raw = String(typeof r?.message === 'string' ? r.message : reason ?? '');
  } catch {
    raw = '';
  }
  const msg = raw.replace(/\s+/g, ' ').replace(/https?:\/\/\S+/g, '<url>');
  return `app: unhandled rejection ${name}: ${msg.length > 120 ? `${msg.slice(0, 117)}...` : msg}`;
}

/** Z8, nur Diagnose: schreibt je unbehandelter Ablehnung eine Zeile. Kein preventDefault, der Fehler bleibt sichtbar. */
export function watchRejections(target: Pick<Window, 'addEventListener'> = window): void {
  target.addEventListener('unhandledrejection', (e) => {
    try {
      diagLog.push(rejectionLine((e as PromiseRejectionEvent).reason));
    } catch {
      /* Diagnose darf nie werfen */
    }
  });
}
