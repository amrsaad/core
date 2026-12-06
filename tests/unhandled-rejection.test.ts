// Z8: unbehandelte Ablehnungen bekommen eine Diagnosezeile, der Listener unterdrückt nichts (kein preventDefault)
import { describe, expect, it } from 'vitest';
import { diagLog } from '../src/lib/diag';
import { rejectionLine, watchRejections } from '../src/lib/startDiag';

describe('Z8: unhandledrejection', () => {
  it('Zeile mit Name und auf 120 Zeichen gekürzter Meldung', () => {
    const e = new Error('x'.repeat(300));
    e.name = 'NetworkError';
    const l = rejectionLine(e);
    expect(l.startsWith('app: unhandled rejection NetworkError: x')).toBe(true);
    expect(l.length).toBeLessThanOrEqual('app: unhandled rejection NetworkError: '.length + 120);
    expect(rejectionLine('boom')).toBe('app: unhandled rejection string: boom');
  });
  it('Listener schreibt die Zeile und ruft preventDefault nicht auf', () => {
    let fn: ((e: unknown) => void) | undefined;
    watchRejections({ addEventListener: (_t: string, f: unknown) => { fn = f as (e: unknown) => void; } } as never);
    let prevented = false;
    diagLog.clear();
    fn!({ reason: Object.assign(new Error('A network error occurred.'), { name: 'NetworkError' }), preventDefault: () => { prevented = true; } });
    expect(prevented).toBe(false);
    expect(diagLog.raw().some((x) => /^app: unhandled rejection NetworkError: A network error occurred\.$/.test(x))).toBe(true);
  });
  it('Adressen werden maskiert, bevor gekürzt wird', () => {
    const l = rejectionLine(Object.assign(new Error('Load failed https://api.example.org/a/b?x=1 und http://x.test/y'), { name: 'TypeError' }));
    expect(l).toBe('app: unhandled rejection TypeError: Load failed <url> und <url>');
  });
  it('ein Grund ohne Prototyp wirft nicht', () => {
    let fn: ((e: unknown) => void) | undefined;
    watchRejections({ addEventListener: (_t: string, f: unknown) => { fn = f as (e: unknown) => void; } } as never);
    expect(() => fn!({ reason: Object.create(null) })).not.toThrow();
    expect(() => rejectionLine(Object.create(null))).not.toThrow();
  });
});
