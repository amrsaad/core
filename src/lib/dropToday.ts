// Runde 113: Der Prototyp "Today" ist entfernt. Seine lokalen Schlüssel werden beim Start vom Gerät genommen, nur genau diese.
import { lsKey } from './ns';

export const TODAY_KEYS = ['layout', 'today.v1', 'today.v2', 'today.read.v1', 'today.boot.v1'].map(lsKey);

export function dropTodayKeys(): void {
  try {
    for (const k of TODAY_KEYS) localStorage.removeItem(k);
  } catch {
    /* Speicher gesperrt: dann gibt es auch nichts aufzuräumen */
  }
}
