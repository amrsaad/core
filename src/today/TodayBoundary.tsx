// Runde 111: Fehlergrenze um das Tagesblatt. Jeder Fehler beim Rendern oder in einem Effekt stellt die Wahl dauerhaft auf "classic" zurück.
import { Component, type ReactNode } from 'react';
import { diagLog } from '../lib/diag';
import { setLayout } from './layout';

/** Nur der Name der Fehlerart, nie Meldung, Text oder ID */
const errorName = (e: unknown): string => (e instanceof Error && /^\w{1,40}$/.test(e.name) ? e.name : 'Error');

export class TodayBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    diagLog.push(`today: crashed, back to classic (${errorName(error)})`);
    // derselbe Weg wie "Classic feed": App zeichnet danach den bisherigen Feed
    setLayout('classic');
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
