import { Icon } from '../../components/Icon';
import type { IconName } from '../../components/icons';
import { atTime } from '../hook';
import type { Moment } from '../types';
import { clipLen, inClip } from '../desk/model';

const stop = { onPointerDown: (e: React.PointerEvent) => e.stopPropagation(), onPointerUp: (e: React.PointerEvent) => e.stopPropagation() };

/**
 * Runde 75: schwebende Leiste des Audio-Reiters (Handy). Eine Leiste mit fünf Tasten: Like, Save, Play oder Pause, Share, Mehr (öffnet das Blatt More).
 * Nur Symbole, jede Taste mit aria-label. Die Handler sind like, toggleSave, openShare, openNote, phonePlay und phonePlayDown,
 * jeder läuft im Klick bzw. im pointerdown der Taste selbst. Darunter an der Unterkante der Fortschrittsstrich (nur Anzeige wie die alte Zeitleiste, kein Springen).
 */
export interface PhoneAudioBarProps {
  m: Moment;
  /** Runde 78: false im Text-Reiter. Dieselbe Leiste ohne Play-Taste: die Mitte bleibt frei, keine Fortschrittslinie (Lücke wie in der Vorlage, showPlay false). Standard true. */
  showPlay?: boolean;
  /** Anteil 0 bis 1 im Ausschnitt */
  frac: number;
  paused: boolean;
  liked: boolean;
  saved: boolean;
  shared: boolean;
  onLike: (e: React.MouseEvent) => void;
  onSave: (e: React.MouseEvent) => void;
  onShare: (e: React.MouseEvent) => void;
  onMore: () => void;
  onPlay?: () => void;
  onPlayDown?: () => void;
}

function Key({ testid, label, icon, iconOn, on, pressed, onClick, className }: { testid: string; label: string; icon: IconName; iconOn?: IconName; on?: boolean; pressed?: boolean; onClick: (e: React.MouseEvent) => void; className?: string }) {
  return (
    <button
      type="button"
      className={`pb-key no-callout${className ? ` ${className}` : ''}`}
      data-testid={testid}
      data-primary="true"
      data-on={on ? '1' : undefined}
      aria-label={label}
      aria-pressed={pressed === undefined ? undefined : pressed}
      {...stop}
      onClick={onClick}
    >
      <Icon name={on && iconOn ? iconOn : icon} size="var(--icon)" />
    </button>
  );
}

export function PhoneAudioBar(p: PhoneAudioBarProps) {
  const showPlay = p.showPlay !== false;
  const len = clipLen(p.m);
  const now = inClip(p.frac, p.m);
  const pct = `${(Math.min(1, Math.max(0, p.frac)) * 100).toFixed(2)}%`;
  return (
    <>
      <div className="pb-bar" data-testid="ph-bar" data-play={showPlay ? undefined : 'none'} role="group" aria-label={showPlay ? 'Playback and actions' : 'Actions'}>
        <Key testid="like" label="Like" icon="heart" iconOn="heart-fill" on={p.liked} pressed={p.liked} onClick={p.onLike} />
        <Key testid="save" label="Save" icon="bookmark-simple" iconOn="bookmark-simple-fill" on={p.saved} pressed={p.saved} onClick={p.onSave} />
        {showPlay ? (
          <button
            type="button"
            className="pb-key pb-play no-callout"
            data-testid="ctl-play"
            data-primary="true"
            aria-label={p.paused ? 'Play' : 'Pause'}
            onPointerDown={(e) => {
              e.stopPropagation();
              p.onPlayDown?.();
            }}
            onPointerUp={(e) => e.stopPropagation()}
            onClick={() => p.onPlay?.()}
          >
            <Icon name={p.paused ? 'play' : 'pause'} size="var(--icon)" />
          </button>
        ) : (
          <span className="pb-gap" data-testid="ph-bar-gap" aria-hidden="true" />
        )}
        <Key testid="share" label="Share" icon="export" on={p.shared} onClick={p.onShare} />
        <Key testid="more" label="More options" icon="dots-three-circle" onClick={() => p.onMore()} />
        {showPlay && (
          <div className="pb-line" data-testid="ph-timeline" role="progressbar" aria-label="Position in this clip" aria-valuemin={0} aria-valuemax={Math.round(len)} aria-valuenow={now} aria-valuetext={`${atTime(now)} of ${atTime(len)}`}>
            <div className="pb-fill" data-testid="ph-fill" style={{ width: pct }} />
          </div>
        )}
      </div>
    </>
  );
}
