import { Icon } from './Icon';
import { Sheet } from './Sheet';
import { shortLink } from '../share/link';
import { cleanText } from '../moments/textfit';

export interface ShareInfo {
  hook: string;
  channel: string;
  /** Der Link, den Brief 05 baut. Ohne ihn zeigt das Blatt die Platzhalterzeile. */
  url?: string;
}

/**
 * Share-Blatt (Brief 06, Board "Share-Sheet"): nur Darstellung. Hook und Kanal oben, darunter der Link, drei Zeilen (Karte teilen, Link teilen, kopieren, Runde 90).
 * Die Logik (navigator.share, Zwischenablage, Link bauen) gehört zu Brief 05 und kommt über onShare und onCopy. Ohne Handler sind die Zeilen aus.
 */
export function ShareSheet({ info, onShare, onShareLink, onCopy, onClose, hint }: { info: ShareInfo; onShare?: () => void; onShareLink?: () => void; onCopy?: () => void; onClose: () => void; /** Runde 90: Hinweis nach dem Kopieren der Nachricht, steht über den Tasten */ hint?: string }) {
  return (
    <Sheet testid="share-sheet" label="Share" onClose={onClose}>
        <h2 className="sheet-title">
          Share
          <small>{info.channel}</small>
        </h2>
        <p className="share-hook">{cleanText(info.hook)}</p>
        {/* Der Hash trägt den ganzen Moment, darum steht hier nur der Anfang, der volle Link in data-url (Brief 05) */}
        <p className="share-url" data-testid="share-url" data-url={info.url} title={info.url}>
          {info.url ? shortLink(info.url) : 'The link appears here once sharing is on.'}
        </p>
        {hint && (
          <p className="share-hint" data-testid="share-hint" role="status">
            {hint}
          </p>
        )}
        <div className="note-chips">
          <button type="button" className="note-chip" disabled={!onShare} onClick={onShare} data-testid="share-system">
            <Icon name="export" />
            Share card
          </button>
          <button type="button" className="note-chip" disabled={!onShareLink} onClick={onShareLink} data-testid="share-link">
            <Icon name="link" />
            Share link
          </button>
          <button type="button" className="note-chip" disabled={!onCopy} onClick={onCopy} data-testid="share-copy">
            <Icon name="copy" />
            Copy
          </button>
        </div>
        <button type="button" className="note-chip share-close" onClick={onClose}>
          <Icon name="x" />
          Close
        </button>
    </Sheet>
  );
}
