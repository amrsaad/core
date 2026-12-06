import { describe, expect, it } from 'vitest';
import { formatReadDay, lastReadDay, recallTag } from '../src/moments/recall';

describe('Kennzeichnungszeile der Abrufkarte', () => {
  it('Datum kurz formatiert, ohne führende Null', () => {
    expect(formatReadDay('2026-11-12')).toBe('12 Nov');
    expect(formatReadDay('2026-01-05')).toBe('5 Jan');
  });
  it('ungültiges oder fehlendes Datum ergibt null', () => {
    expect(formatReadDay(null)).toBeNull();
    expect(formatReadDay('')).toBeNull();
    expect(formatReadDay('2026-13-01')).toBeNull();
    expect(formatReadDay('gestern')).toBeNull();
  });
  it('erste Abfrage, Wiederholung und ohne Datum', () => {
    expect(recallTag(false, '2026-11-12')).toBe('Recall · read 12 Nov');
    expect(recallTag(true, '2026-11-12')).toBe('Recall again · read 12 Nov');
    expect(recallTag(false, '2026-11-12', 'video')).toBe('Recall · watched 12 Nov');
    expect(recallTag(true, '2026-11-12', 'audio')).toBe('Recall again · heard 12 Nov');
    expect(recallTag(false, null)).toBe('Recall');
    expect(recallTag(true, undefined)).toBe('Recall again');
  });
  it('lastReadDay nimmt den jüngsten Logeintrag mit Wiedergabe vor heute, nie heute, sonst null', () => {
    const log = [
      { id: 'a', day: '2026-11-03', ended: true, watched: 20 },
      { id: 'a', day: '2026-11-10', ended: false, watched: 5 },
      { id: 'a', day: '2026-11-12', ended: false, watched: 0 },
      { id: 'a', day: '2026-11-16', ended: true, watched: 9 },
      { id: 'b', day: '2026-11-15', ended: true, watched: 9 },
      { id: 'r', day: '2026-11-09', ended: false, watched: 0, read: true as const },
    ];
    expect(lastReadDay(log, 'a', '2026-11-16')).toBe('2026-11-10');
    expect(lastReadDay(log, 'a', '2026-11-17')).toBe('2026-11-16');
    expect(lastReadDay(log, 'r', '2026-11-16')).toBe('2026-11-09');
    expect(lastReadDay(log, 'a', '2026-11-03')).toBeNull();
    expect(lastReadDay(log, 'c', '2026-11-16')).toBeNull();
  });
});
