// Runde 65: Test-Hook ?uploadgap=N (testUploadGap in useSync.ts), wie ?now= in clock.ts
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { testUploadGap } from '../src/lib/sync/useSync';

const g = globalThis as unknown as Record<string, unknown>;
let store: Record<string, string>;
const setUrl = (search: string) => {
  g.location = { search };
};
beforeEach(() => {
  store = {};
  g.sessionStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
  setUrl('');
});
afterEach(() => {
  delete g.location;
  delete g.sessionStorage;
});

describe('testUploadGap', () => {
  it('ohne Parameter und ohne gespeicherten Wert: undefined', () => {
    expect(testUploadGap()).toBeUndefined();
  });
  it('?uploadgap=0 ergibt 0 und wird gemerkt', () => {
    setUrl('?now=2026-10-22&uploadgap=0');
    expect(testUploadGap()).toBe(0);
    setUrl('');
    expect(testUploadGap()).toBe(0);
  });
  it('?uploadgap=abc ergibt undefined', () => {
    setUrl('?uploadgap=abc');
    expect(testUploadGap()).toBeUndefined();
  });
  it('sieben Ziffern ergeben undefined', () => {
    setUrl('?uploadgap=1234567');
    expect(testUploadGap()).toBeUndefined();
  });
  it('sechs Ziffern gelten', () => {
    setUrl('?uploadgap=123456');
    expect(testUploadGap()).toBe(123456);
  });
});
