import { useEffect, useRef, useState } from 'react';
import qrcode from 'qrcode-generator';
import { keyBackups, unlockLink } from '../lib/vault';

/** Settings: weiteres Gerät freischalten, per QR-Code oder Teilen des Links (Max, 26.10.2026) */
export function UnlockDevice({ tokenKey }: { tokenKey?: boolean }) {
  const [link, setLink] = useState<string | null | undefined>(undefined);
  const [backups, setBackups] = useState<{ idb: boolean; cache: boolean } | null>(null);
  const [qr, setQr] = useState(false);
  const [msg, setMsg] = useState('');

  // Der QR-Code trägt das Sync-Token mit (verschlüsselt mit dem Pool-Schlüssel), der geteilte Link nicht
  const [qrLink, setQrLink] = useState<string | null>(null);
  useEffect(() => {
    unlockLink().then(setLink).catch(() => setLink(null));
    unlockLink(true).then(setQrLink).catch(() => setQrLink(null));
    keyBackups().then(setBackups).catch(() => {});
  }, [tokenKey]);

  const svg = (() => {
    if (!qrLink || !qr) return '';
    const q = qrcode(0, 'M');
    q.addData(qrLink);
    q.make();
    return q.createSvgTag({ cellSize: 6, margin: 4, scalable: true });
  })();

  const share = async () => {
    if (!link) return;
    try {
      if (navigator.share) await navigator.share({ title: 'Unlock Core', url: link });
      else {
        await navigator.clipboard.writeText(link);
        setMsg('Link copied.');
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setMsg('Sharing failed. Use the QR code.');
    }
  };

  // Runde 54c: ein Einfügen genügt auf dem neuen Gerät. Der Link mit Schlüssel und Token liegt in der Zustandsvariable qrLink, solange die Karte offen ist (nicht im DOM, außer als QR-Code, nicht in Diag oder Sync).
  // Kopiert wird eine frisch gebaute Fassung. Schlägt das Kopieren fehl, steht sie höchstens 60 s in einem markierten Textfeld (verschwindet auch beim Schließen der Karte).
  const [manual, setManual] = useState<string | null>(null);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  const copyFull = async () => {
    const full = await unlockLink(true);
    if (!full) return;
    try {
      await navigator.clipboard.writeText(full);
      setManual(null);
      setMsg('Full link copied.');
      timers.current.push(window.setTimeout(() => setMsg((m) => (m === 'Full link copied.' ? '' : m)), 3000));
    } catch {
      setMsg('');
      setManual(full);
      timers.current.push(window.setTimeout(() => setManual(null), 60_000));
    }
  };

  const btn = 'grp-btn';
  return (
    <section className="grp" data-testid="unlock-device">
      <span className="grp-title">Unlock another device</span>
      {link === null && <p className="grp-note">This device only has the old key format. Open your unlock link here once more, then you can share it.</p>}
      {link && (
        <>
          <button className={btn} onClick={() => setQr(!qr)}>{qr ? 'Hide QR code' : 'Show QR code'}</button>
          {svg && <div className="qr-box" data-testid="unlock-qr" dangerouslySetInnerHTML={{ __html: svg }} />}
          <button className={btn} onClick={share}>Share unlock link</button>
          {qrLink?.includes('&t=') && (
            <>
              <button className={btn} onClick={copyFull} data-testid="copy-full-link">Copy full link</button>
              {manual && (
                <>
                <p className="grp-err">Copying failed. Press and hold the link to copy it.</p>
                <input
                  className="grp-input"
                  data-testid="copy-full-fallback"
                  readOnly
                  value={manual}
                  aria-label="Full link"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  onFocus={(e) => e.currentTarget.select()}
                  ref={(el) => el?.select()}
                />
                </>
              )}
            </>
          )}
          <p className="grp-note">
            {qrLink?.includes('&t=')
              ? 'Share unlock link sends only the key. Copy full link and the QR code also carry your sync token, so use them only on your own devices.'
              : 'Anyone with this link can open your moments. Only send it to your own devices.'}
          </p>
        </>
      )}
      {backups && (
        <p className="grp-note" data-testid="key-backups">
          Key saved in IndexedDB {backups.idb ? 'yes' : 'no'} · in offline cache {backups.cache ? 'yes' : 'no'}
        </p>
      )}
      {msg && <p className="grp-note">{msg}</p>}
    </section>
  );
}
