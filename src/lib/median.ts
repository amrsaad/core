/** Median (bei gerader Anzahl der Mittelwert der beiden mittleren Werte), leere Liste ergibt 0 */
export function median(values: readonly number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
