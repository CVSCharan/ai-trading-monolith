/** Shared number/date formatters so every page renders money the same way. */

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const inr2 = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const plain2 = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function toNumber(value: unknown, fallback = 0): number {
  // Nullish must take the fallback: Number(null) === 0 and Number('') === 0
  // would silently turn missing data into a real zero.
  if (value === null || value === undefined || value === '') return fallback;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** ₹1,23,456 (no decimals) */
export function formatINR(value: unknown): string {
  return inr.format(toNumber(value));
}

/** ₹1,23,456.78 */
export function formatINR2(value: unknown): string {
  return inr2.format(toNumber(value));
}

/** 1,23,456.78 */
export function formatNumber2(value: unknown): string {
  return plain2.format(toNumber(value));
}

/** +₹1,200 / -₹800 with an explicit sign */
export function formatSignedINR(value: unknown): string {
  const n = toNumber(value);
  return `${n >= 0 ? '+' : '-'}${inr.format(Math.abs(n))}`;
}

/** 56.7% */
export function formatPct(value: unknown, digits = 1): string {
  return `${toNumber(value).toFixed(digits)}%`;
}

/** '+' for positive deltas; negatives already carry their minus sign. */
export function deltaPrefix(value: unknown): string {
  return toNumber(value) > 0 ? '+' : '';
}

export function pnlTone(value: unknown): 'up' | 'down' | 'flat' {
  const n = toNumber(value);
  return n > 0 ? 'up' : n < 0 ? 'down' : 'flat';
}
