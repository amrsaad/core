import { cleanText } from '../textfit';
import type { Moment } from '../types';

/**
 * Runde 50: Text-Reiter der iPhone-Ansicht, Takeaway-Momente (kind takeaway).
 * Befund vom Gerät: der Textkörper war der rohe excerpt. Der enthält schon Zitat, Herkunft, die Zeile "Heute anwenden" und den Anwendungssatz. Darunter kamen Herkunft und Anwendung
 * noch einmal aus den Feldern origin und apply (Fuß des Lesebereichs) und die Quellenzeile (Kanal, Nummer) zusätzlich zum Kanal-Chip. Alles stand doppelt.
 * Jetzt: mit Feld quote zeigt der Textkörper nur das Zitat. Ohne quote (ältere Pools) der excerpt, aus dem Herkunft, Anwendungssatz und die Zeile "Heute anwenden" entfernt werden, wenn sie darunter stehen.
 * Runde 96: ohne quote bleibt oft nichts Eigenes übrig (excerpt ist nur Herkunft, "Heute anwenden", Anwendungssatz). Dann ist der Textkörper leer, nicht wieder der ganze excerpt.
 */
const LABEL = /(?:^|\n)\s*(?:heute anwenden|apply today)\s*:?\s*(?=\n|$)/gi;
/** Zeile ohne eigenen Inhalt: nur Leerraum, Satzzeichen (auch Anführungs- und Trennzeichen) oder "|" */
const REST = /^[\s\p{P}|]*$/u;

export interface TakeawayParts {
  /** Text des Zitatblocks */
  body: string;
  /** Metazeile: Herkunft und Nummer, einmal ("" wenn beides fehlt) */
  meta: string;
  /** Anwendungssatz für die Karte "Apply today" ("" wenn keiner) */
  apply: string;
}

export const isTakeaway = (m: Pick<Moment, 'kind'>): boolean => m.kind === 'takeaway';

export function takeawayParts(m: Pick<Moment, 'quote' | 'origin' | 'apply' | 'takeawayNr' | 'excerpt' | 'cues'>, text: string): TakeawayParts {
  const origin = (m.origin ?? '').trim();
  const apply = (m.apply ?? '').trim();
  const nr = typeof m.takeawayNr === 'number' && m.takeawayNr > 0 ? `Nr. ${m.takeawayNr}` : '';
  const meta = [origin, nr].filter(Boolean).join(' · ');
  const quote = (m.quote ?? '').trim();
  if (quote) return { body: quote, meta, apply };
  let t = text;
  let removed = false;
  for (const part of [apply, origin]) {
    // der Text kommt bereinigt (cleanText) an, die Felder werden gleich behandelt
    const p = cleanText(part);
    if (p && t.includes(p)) {
      t = t.split(p).join('');
      removed = true;
    }
  }
  t = t.replace(LABEL, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{2,}/g, '\n').trim();
  // Nach dem Entfernen fallen Zeilen weg, die nur aus Leerraum, Trennzeichen, Anführungszeichen oder Satzzeichen bestehen. Emoji und Zeichen wie U+FDFA sind Inhalt
  if (removed) return { body: t.split('\n').filter((l) => !REST.test(l)).join('\n'), meta, apply };
  return { body: t || text, meta, apply };
}

/**
 * Runde 102: breite Ansicht. Text des Zitatblocks, wenn Herkunft oder "Apply today" als Felder darunter stehen: nur das Zitat (body), "" = kein Zitatblock.
 * null = Anzeige wie bisher mit dem ganzen Text (andere Art, keine Felder, ohne quote im Text nichts von den Feldern erkannt).
 */
export function takeawayDeskQuote(m: Parameters<typeof takeawayParts>[0] & Pick<Moment, 'kind'>, text: string): string | null {
  const fields = [m.origin, m.apply].map((f) => (f ?? '').trim()).filter(Boolean);
  if (!isTakeaway(m) || !fields.length) return null;
  if (!m.quote?.trim() && text && !fields.some((f) => text.includes(cleanText(f)))) return null;
  return takeawayParts(m, text).body;
}
