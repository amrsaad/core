import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { AREA_COLOR } from '../lib/labels';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import type { IconName } from '../components/icons';
import { CHIPS, INPUT_BUTTON, INPUT_CHIPS, INPUT_HINT, INPUT_LABEL, INPUT_MAX, TEXT_MAX, type Chip, type InputChip } from './note';
import type { Moment } from './types';

const CHIP_ICON: Record<string, IconName> = { 'Already known': 'check', 'Not for me': 'eye-slash', Weak: 'warning', Wrong: 'question', 'Bad cut': 'timer', 'Mute speaker': 'speaker-slash', Source: 'arrow-square-out', Topic: 'stack' };

/** Steuerung von außen, nur im Desktop-Modus: Chip nach Nummer wählen, ins Textfeld springen */
export interface NoteCtl {
  chip: (index: number) => void;
  focusText: () => void;
}

/**
 * Rückmeldung in einer Ebene. Oben der Knopf Ask (Claude mit Prompt zu diesem Moment, Taste A). Ein Tipp auf einen Chip speichert sofort (mit dem Text, falls schon einer im Feld steht) und
 * schließt das Blatt. Done speichert nur den Text. Ein Tipp neben das Blatt schließt es ohne Notiz. Kein Send-Knopf.
 * Desktop (keys): die Chips tragen die Nummern 1 bis 6, Enter springt ins Textfeld, Enter im Textfeld speichert (Shift+Enter
 * macht eine neue Zeile).
 * Source und Topic (Entscheidung 20): zwei weitere Chips. Ein Tipp öffnet ein einzeiliges Textfeld (Link oder Name bzw. Thema), Add (oder Enter) speichert
 * die Notiz mit dem Präfix "source:" bzw. "topic:", die Bestätigungszeile steht wie bei den anderen Chips. Back kehrt zu den Chips zurück.
 */
/**
 * Runde 75: Zeilen für das Selten-Gebrauchte des Audio-Reiters (Handy), oben im Blatt: Tempo, Untertitel, Voriger, Nächster.
 * Tempo und Untertitel lassen das Blatt offen (der Wert in der Zeile ändert sich sofort), Voriger und Nächster schließen es und wechseln den Moment im selben Klick.
 */
export interface NotePlayback {
  /** Runde 78: im Text-Reiter ohne Tempo (nur Voriger und Nächster) */
  rate?: number;
  onRate?: () => void;
  /** nur, wenn der Moment Untertitel hat */
  cc?: { on: boolean; onToggle: () => void };
  canPrev: boolean;
  onPrev: () => void;
  onNext: () => void;
}

export function NoteSheet({ m, speaker, onChip, onInput, onDone, onAsk, onCancel, confirm, onUndo, keys, ctl, playback }: { m: Moment; speaker: string; onChip: (chip: Chip, text: string) => void; /** Source oder Topic: Wert aus dem Textfeld */ onInput: (chip: InputChip, value: string) => void; onDone: (text: string) => void; /** Ask: öffnet Claude mit vorausgefülltem Prompt, schließt das Blatt */ onAsk: () => void; onCancel: () => void; /** Bestätigungszeile nach einem Chip (z.B. "Less Barbell Medicine"), solange sie steht sind die Chips gesperrt */ confirm?: string | null; /** Rückgängig zur Bestätigungszeile (Mute speaker, 5 s) */ onUndo?: (() => void) | null; keys?: boolean; ctl?: MutableRefObject<NoteCtl | null>; /** Handy, Audio-Reiter */ playback?: NotePlayback }) {
  const [text, setText] = useState('');
  /** Source oder Topic: Textfeld statt Chips */
  const [mode, setMode] = useState<InputChip | null>(null);
  const [value, setValue] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const inputField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (mode) inputField.current?.focus();
  }, [mode]);
  const slot = useRef<HTMLDivElement>(null);
  // Runde 75: im Audio-Blatt (Zeilen für Tempo usw.) wird der Inhalt wegen der Tippfläche oft um ein paar Pixel verschoben, die Bestätigung stünde dann außerhalb. Beim Erscheinen nach oben holen (Blatt selbst bleibt gleich hoch).
  useEffect(() => {
    if (confirm && playback) slot.current?.closest('.sheet-body')?.scrollTo({ top: 0 });
  }, [confirm, playback]);
  const submit = () => {
    if (!mode || confirm || !value.trim()) return;
    onInput(mode, value);
  };
  useEffect(() => {
    if (!ctl) return;
    ctl.current = { chip: (i) => CHIPS[i] && !confirm && onChip(CHIPS[i], text), focusText: () => field.current?.focus() };
    return () => {
      ctl.current = null;
    };
  });
  return (
    <Sheet testid="note-sheet" label="More" onClose={onCancel}>
        <div className="note-headslot" ref={slot} data-confirming={confirm ? '' : undefined}>
          <div className="sheet-head">
            <span className="vdot" style={{ background: AREA_COLOR[m.area] }} aria-hidden="true" />
            <span>{speaker}</span>
          </div>
          <div className="note-confirm" data-testid="note-confirm" role="status" aria-live="polite">{confirm ?? ''}</div>
          {confirm && onUndo && (
            <button type="button" className="note-chip note-undo" data-testid="note-undo" onClick={onUndo}>
              Undo
            </button>
          )}
        </div>
        {mode ? (
          <div className="note-input" data-testid="note-input-panel">
            <div className="note-input-label" data-testid="note-input-label">{INPUT_LABEL[mode]}</div>
            <input
              ref={inputField}
              className="note-text"
              data-testid="note-input"
              type="text"
              enterKeyHint="done"
              autoCapitalize="off"
              autoCorrect="off"
              maxLength={INPUT_MAX}
              placeholder={INPUT_HINT[mode]}
              value={value}
              disabled={!!confirm}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  submit();
                }
              }}
            />
            <button type="button" className="note-done" data-testid="note-input-send" disabled={!!confirm || !value.trim()} onClick={submit}>
              {INPUT_BUTTON}
            </button>
            <button type="button" className="note-back" data-testid="note-input-back" disabled={!!confirm} onClick={() => { setMode(null); setValue(''); }}>
              Back
            </button>
          </div>
        ) : (
          <>
          {playback && (
            <div className="note-chips note-playback" role="group" aria-label="Playback" data-testid="note-playback">
              {playback.rate !== undefined && (
                <button type="button" className="note-chip" data-testid="sheet-rate" aria-label={`Speed ${playback.rate}x, tap to change`} onClick={playback.onRate}>
                  <Icon name="timer" size="var(--icon)" />
                  <span>Speed</span>
                  <span className="note-value" data-testid="sheet-rate-value">{playback.rate}x</span>
                </button>
              )}
              {playback.cc && (
                <button type="button" className="note-chip" data-testid="sheet-cc" aria-label="Captions" aria-pressed={playback.cc.on} onClick={playback.cc.onToggle}>
                  <Icon name="text-align-left" size="var(--icon)" />
                  <span>Captions</span>
                  <span className="note-value" data-testid="sheet-cc-value">{playback.cc.on ? 'On' : 'Off'}</span>
                </button>
              )}
              <button type="button" className="note-chip" data-testid="sheet-prev" disabled={!playback.canPrev || !!confirm} onClick={playback.onPrev}>
                <Icon name="skip-back" size="var(--icon)" />
                <span>Previous moment</span>
              </button>
              <button type="button" className="note-chip" data-testid="sheet-next" disabled={!!confirm} onClick={playback.onNext}>
                <Icon name="skip-forward" size="var(--icon)" />
                <span>Next moment</span>
              </button>
            </div>
          )}
          <button type="button" className="note-ask" data-testid="note-ask" disabled={!!confirm} onClick={onAsk}>
            <Icon name="chat-circle" size="var(--icon)" />
            <span>Ask</span>
            {keys && <kbd className="note-key" aria-hidden="true">A</kbd>}
          </button>
          <div className="note-chips" role="group" aria-label="Feedback">
            {CHIPS.map((c, i) => (
              <button key={c} type="button" className="note-chip" data-testid={`note-chip-${c}`} disabled={!!confirm} onClick={() => onChip(c, text)}>
                <Icon name={CHIP_ICON[c] ?? 'check'} size="var(--icon)" />
                <span>{c}</span>
                {keys && <kbd className="note-key" aria-hidden="true">{i + 1}</kbd>}
              </button>
            ))}
            {INPUT_CHIPS.map((c) => (
              <button key={c} type="button" className="note-chip" data-testid={`note-chip-${c}`} disabled={!!confirm} onClick={() => { setValue(''); setMode(c); }}>
                <Icon name={CHIP_ICON[c] ?? 'check'} size="var(--icon)" />
                <span>{c}</span>
              </button>
            ))}
          </div>
          <textarea
            ref={field}
            className="note-text"
            data-testid="note-text"
            rows={2}
            maxLength={TEXT_MAX}
            placeholder="Note"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (keys && e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                onDone(text);
              }
            }}
          />
          <button type="button" className="note-done" data-testid="note-done" onClick={() => onDone(text)}>
            Done
            {keys && <kbd className="note-key" aria-hidden="true">Enter</kbd>}
          </button>
          </>
        )}
    </Sheet>
  );
}
