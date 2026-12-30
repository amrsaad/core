// Runde 113: das Aufräumen nimmt genau die Schlüssel des entfernten Prototyps
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dropTodayKeys } from '../src/lib/dropToday';

const GONE = ['core.layout', 'core.today.v1', 'core.today.v2', 'core.today.read.v1', 'core.today.boot.v1'];

afterEach(() => vi.unstubAllGlobals());

describe('dropTodayKeys', () => {
  it('entfernt nur die Schlüssel des Prototyps', () => {
    const data = new Map([...GONE, 'core.queue.v1.video', 'core.state', 'other'].map((k) => [k, 'x']));
    vi.stubGlobal('localStorage', { removeItem: (k: string) => void data.delete(k) });
    dropTodayKeys();
    expect([...data.keys()]).toEqual(['core.queue.v1.video', 'core.state', 'other']);
  });

  it('wirft nicht, wenn der Speicher gesperrt ist', () => {
    vi.stubGlobal('localStorage', {
      removeItem: () => {
        throw new Error('blocked');
      },
    });
    expect(() => dropTodayKeys()).not.toThrow();
  });
});
