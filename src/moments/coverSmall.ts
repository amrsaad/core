// Runde 61: kleine Variante des Titelbilds, nur für den Server i1.sndcdn.com (dort gibt es -t500x500 zu jedem Bild).
// Alle anderen Adressen bleiben unverändert, es wird nichts erraten.
const SMALL = /^(https:\/\/i1\.sndcdn\.com\/[^?#]*?)-(?:original|t\d+x\d+)\.(jpg|png)([?#].*)?$/i;

export function coverSmall(url: string): string {
  const m = SMALL.exec(url);
  return m ? `${m[1]}-t500x500.${m[2]}${m[3] ?? ''}` : url;
}
