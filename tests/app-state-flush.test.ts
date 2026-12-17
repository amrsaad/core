// Runde 90, Prüferfund 3: aufgeschobene Schreibvorgänge landen vor dem Speichern im Stand (visibilitychange, pagehide).
import { beforeEach, describe, expect, it, vi } from 'vitest';

const saved: unknown[] = [];
const handlers: Record<string, () => void> = {};
const cleanups: (() => void)[] = [];

vi.mock('react', () => {
  const cells: unknown[] = [];
  let i = 0;
  return {
    useState: (init: unknown) => {
      const k = i++;
      if (!(k in cells)) cells[k] = init;
      return [cells[k], (v: unknown) => { cells[k] = typeof v === 'function' ? (v as (p: unknown) => unknown)(cells[k]) : v; }];
    },
    useRef: (init: unknown) => {
      const k = i++;
      if (!(k in cells)) cells[k] = { current: init };
      return cells[k];
    },
    useCallback: (f: unknown) => f,
    useEffect: (f: () => void | (() => void)) => {
      const c = f();
      if (c) cleanups.push(c);
    },
    __reset: () => { i = 0; },
  };
});
vi.mock('../src/lib/db', async () => {
  const { emptyState } = await import('../src/lib/state');
  return { loadState: async () => emptyState(), saveState: (s: unknown) => { saved.push(s); }, requestPersistence: () => {} };
});

describe('useAppState: Flush enthält aufgeschobene Einträge', () => {
  beforeEach(() => {
    saved.length = 0;
    const g = globalThis as unknown as Record<string, unknown>;
    g.document = { addEventListener: (n: string, f: () => void) => { handlers[n] = f; }, removeEventListener: () => {}, visibilityState: 'hidden' };
    g.window = { addEventListener: (n: string, f: () => void) => { handlers[n] = f; }, removeEventListener: () => {}, setTimeout: () => 0, clearTimeout: () => {} };
  });
  it('zwei aufgeschobene Einträge, dann Flush: gespeicherter Stand enthält beide', async () => {
    const react = (await import('react')) as unknown as { __reset: () => void };
    const { useAppState } = await import('../src/lib/useAppState');
    react.__reset();
    useAppState();
    await new Promise((r) => setTimeout(r, 0));
    react.__reset();
    const [, update] = useAppState();
    // zwei Einträge wie runLater sie nacheinander anwendet, ohne dass dazwischen gerendert wird
    update((s) => ({ ...s, mutedChannels: { ...s.mutedChannels, 'Kanal A': 'x' } }));
    update((s) => ({ ...s, mutedChannels: { ...s.mutedChannels, 'Kanal B': 'x' } }));
    handlers.visibilitychange();
    const last = saved.at(-1) as { mutedChannels: Record<string, string> };
    expect(Object.keys(last.mutedChannels)).toEqual(['Kanal A', 'Kanal B']);
    saved.length = 0;
    handlers.pagehide();
    expect(Object.keys((saved.at(-1) as { mutedChannels: Record<string, string> }).mutedChannels)).toEqual(['Kanal A', 'Kanal B']);
  });
});
