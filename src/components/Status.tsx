import { Icon } from './Icon';
import { STATUS_ICON, STATUS_TESTID, statusText, type StatusKind } from './status';
import type { Form } from '../moments/form';

/** Die eine Status-Zeile. Rendert nichts ohne Zustand. */
export function Status({ kind, form }: { kind: StatusKind | null; form: Form }) {
  if (!kind) return null;
  const text = statusText(kind, form);
  return (
    <div className="status pointer-events-none" data-status={kind} data-testid={STATUS_TESTID[kind]} role="status" aria-live="polite">
      <Icon name={STATUS_ICON[kind]} size="var(--icon-sm)" />
      <span>{text}</span>
    </div>
  );
}
