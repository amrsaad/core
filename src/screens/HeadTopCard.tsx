import { useState } from 'react';
import { diagLog } from '../lib/diag';
import { headSetLine } from '../lib/startDiag';
import { HEAD_TOP_KEY, HEAD_TOP_MAX_PX, HEAD_TOP_MIN_PX, IOS_BLUR_PX, clampHeadTop, stepHeadTop } from '../moments/phone/viewport';

const stored = (): number => {
  try {
    return clampHeadTop(window.localStorage.getItem(HEAD_TOP_KEY)) ?? IOS_BLUR_PX;
  } catch {
    return IOS_BLUR_PX;
  }
};

/** Settings: Höhe der obersten Bedienzeile in der installierten App einstellen (Runde 59). Nur sichtbar, wenn die App den iOS-Weichzeichner umgeht (data-ph-blur am Wurzelelement). */
export function HeadTopCard() {
  const [show] = useState(() => typeof document !== 'undefined' && document.documentElement.hasAttribute('data-ph-blur'));
  const [n, setN] = useState(stored);
  if (!show) return null;
  const move = (dir: -1 | 1) => {
    const next = stepHeadTop(n, dir);
    setN(next);
    if (next !== n) diagLog.push(headSetLine(next, n));
    try {
      window.localStorage.setItem(HEAD_TOP_KEY, String(next));
    } catch {
      // Speicher gesperrt: der Wert gilt nur bis zum Neuladen
    }
    window.dispatchEvent(new Event(HEAD_TOP_KEY));
  };
  return (
    <section className="grp" data-testid="head-top-card">
      <span className="grp-title">Header position</span>
      <span className="grp-row" data-testid="head-top-value">Top edge at {n} px</span>
      <div className="grp-btns">
        <button className="grp-btn" onClick={() => move(-1)} disabled={n <= HEAD_TOP_MIN_PX} data-testid="head-top-up">Higher</button>
        <button className="grp-btn" onClick={() => move(1)} disabled={n >= HEAD_TOP_MAX_PX} data-testid="head-top-down">Lower</button>
      </div>
      <p className="grp-note">Move the header up until the top row starts to look washed out, then go one step back. The value is saved on this device.</p>
    </section>
  );
}
