import { describe, expect, test } from 'bun:test';
import {
  deltaPrefix,
  formatINR,
  formatINR2,
  formatPct,
  formatSignedINR,
  pnlTone,
  toNumber,
} from '../src/lib/format';

describe('toNumber', () => {
  test('passes numbers through and parses numeric strings', () => {
    expect(toNumber(12.5)).toBe(12.5);
    expect(toNumber('40')).toBe(40);
  });

  test('falls back for null, undefined, NaN and non-numeric strings', () => {
    expect(toNumber(null, 7)).toBe(7);
    expect(toNumber(undefined, 7)).toBe(7);
    expect(toNumber('abc', 7)).toBe(7);
    expect(toNumber(Number.NaN, 7)).toBe(7);
    expect(toNumber(null)).toBe(0);
  });
});

describe('INR formatters', () => {
  test('formats whole rupees in the Indian grouping', () => {
    expect(formatINR(1234567)).toBe('₹12,34,567');
  });

  test('formats with two decimals', () => {
    expect(formatINR2('1234.5')).toBe('₹1,234.50');
  });

  test('signed INR always carries an explicit sign', () => {
    expect(formatSignedINR(1200)).toBe('+₹1,200');
    expect(formatSignedINR(-800)).toBe('-₹800');
    expect(formatSignedINR(0)).toBe('+₹0');
  });

  test('percent formatting respects the digit count', () => {
    expect(formatPct(56.67)).toBe('56.7%');
    expect(formatPct(56.67, 2)).toBe('56.67%');
    expect(formatPct('bad')).toBe('0.0%');
  });
});

describe('delta helpers', () => {
  test('deltaPrefix only marks strictly positive values', () => {
    expect(deltaPrefix(5)).toBe('+');
    expect(deltaPrefix(0)).toBe('');
    expect(deltaPrefix(-5)).toBe('');
  });

  test('pnlTone classifies sign', () => {
    expect(pnlTone(10)).toBe('up');
    expect(pnlTone(-10)).toBe('down');
    expect(pnlTone(0)).toBe('flat');
    expect(pnlTone(null)).toBe('flat');
  });
});
