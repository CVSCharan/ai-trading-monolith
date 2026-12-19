import { describe, expect, test } from 'bun:test';
import { getFlashDirection } from '../src/components/ui/flash-number';

describe('getFlashDirection (UX-02 tick flash)', () => {
  test('returns up when numeric value increases', () => {
    expect(getFlashDirection(100, 100.25)).toBe('up');
    expect(getFlashDirection(-500, -250)).toBe('up');
  });

  test('returns down when numeric value decreases', () => {
    expect(getFlashDirection(100.25, 100)).toBe('down');
    expect(getFlashDirection(250, -50)).toBe('down');
  });

  test('returns null when unchanged or non-finite', () => {
    expect(getFlashDirection(100, 100)).toBeNull();
    expect(getFlashDirection(null, 100)).toBeNull();
    expect(getFlashDirection(100, null)).toBeNull();
    expect(getFlashDirection(Number.NaN, 100)).toBeNull();
  });
});
