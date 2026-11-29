#!/usr/bin/env bun
/**
 * Paginated NSE/BSE Historical Candle Backfill & Universe Exporter
 *
 * Fetches IST-aligned OHLCV candles in 1-month chunks (respecting Upstox API limits)
 * across Index, F&O, Equity, Penny/Smallcap, or Newly Listed IPO universes, and
 * exports clean CSV files ready for Kaggle Kronos Qlib conversion & LightGBM training.
 *
 * Usage:
 *   bun run scripts/backfill-nse-candles.ts --universe=indices --interval=15m --from=2022-01-01
 *   bun run scripts/backfill-nse-candles.ts --universe=penny --interval=1d --from=2023-01-01 --max-price=150
 *   bun run scripts/backfill-nse-candles.ts --symbols="NSE_INDEX|Nifty 50,NSE_INDEX|India VIX" --interval=15m
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { UpstoxClient } from '@groww-trading/shared';

type Interval = '1m' | '5m' | '15m' | '30m' | '1d';

interface CliOptions {
  universe: 'indices' | 'fno' | 'penny' | 'all_eq' | 'custom';
  symbols: string[];
  interval: Interval;
  from: string;
  to: string;
  outDir: string;
  limitSymbols: number;
  minPrice: number;
  maxPrice: number;
}

const DEFAULT_INDICES = [
  'NSE_INDEX|Nifty 50',
  'NSE_INDEX|Nifty Bank',
  'NSE_INDEX|Nifty Fin Service',
  'NSE_INDEX|India VIX',
];

const TOP_FNO_SYMBOLS = [
  'RELIANCE', 'HDFCBANK', 'ICICIBANK', 'INFY', 'TCS',
  'SBIN', 'AXISBANK', 'KOTAKBANK', 'LT', 'BHARTIARTL',
  'ITC', 'BAJFINANCE', 'MARUTI', 'TATAMOTORS', 'SUNPHARMA',
  'TITAN', 'ASIANPAINT', 'ULTRACEMCO', 'WIPRO', 'HCLTECH',
];

function parseArgs(): CliOptions {
  const args = process.argv.slice(2);
  const get = (key: string, fallback: string) => {
    const found = args.find((a) => a.startsWith(`--${key}=`));
    return found ? found.slice(key.length + 3) : fallback;
  };

  const today = new Date().toISOString().slice(0, 10);
  const rawSymbols = get('symbols', '');
  const universe = (rawSymbols ? 'custom' : get('universe', 'indices')) as CliOptions['universe'];

  return {
    universe,
    symbols: rawSymbols ? rawSymbols.split(',').map((s) => s.trim()).filter(Boolean) : [],
    interval: get('interval', '15m') as Interval,
    from: get('from', '2022-01-01'),
    to: get('to', today),
    outDir: get('out-dir', './data/nse'),
    limitSymbols: Number(get('limit', '50')),
    minPrice: Number(get('min-price', '5')),
    maxPrice: Number(get('max-price', '150')),
  };
}

/** Split [fromDate, toDate] into <= 28-day chunks to stay within Upstox 1-month intraday limit */
function buildMonthlyChunks(fromStr: string, toStr: string, interval: Interval): Array<{ from: string; to: string }> {
  const chunks: Array<{ from: string; to: string }> = [];
  const stepDays = interval === '1d' ? 365 : 28;

  let cursor = new Date(`${fromStr}T00:00:00Z`);
  const end = new Date(`${toStr}T00:00:00Z`);

  while (cursor <= end) {
    const chunkEnd = new Date(cursor);
    chunkEnd.setUTCDate(chunkEnd.getUTCDate() + stepDays);
    if (chunkEnd > end) chunkEnd.setTime(end.getTime());

    chunks.push({
      from: cursor.toISOString().slice(0, 10),
      to: chunkEnd.toISOString().slice(0, 10),
    });

    cursor = new Date(chunkEnd);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return chunks;
}

async function resolveUniverseKeys(opts: CliOptions): Promise<string[]> {
  if (opts.universe === 'custom' && opts.symbols.length > 0) {
    return opts.symbols;
  }
  if (opts.universe === 'indices') {
    return DEFAULT_INDICES;
  }

  console.log('Fetching Upstox NSE instrument master...');
  const res = await fetch('https://assets.upstox.com/market-quote/instruments/exchange/NSE.json.gz');
  if (!res.ok) {
    throw new Error(`Failed to fetch Upstox NSE instrument master: HTTP ${res.status}`);
  }
  const buf = await res.arrayBuffer();
  const decompressed = Bun.gunzipSync(new Uint8Array(buf));
  const instruments = JSON.parse(new TextDecoder().decode(decompressed)) as Array<{
    segment?: string;
    instrument_type?: string;
    trading_symbol?: string;
    instrument_key?: string;
    last_price?: number;
  }>;

  const equities = instruments.filter(
    (i) => i.segment === 'NSE_EQ' && i.instrument_type === 'EQ' && i.instrument_key && i.trading_symbol,
  );

  if (opts.universe === 'fno') {
    const wanted = new Set(TOP_FNO_SYMBOLS);
    const keys = equities
      .filter((i) => wanted.has(i.trading_symbol!))
      .map((i) => i.instrument_key!);
    return [...DEFAULT_INDICES, ...keys].slice(0, opts.limitSymbols);
  }

  if (opts.universe === 'penny') {
    return equities
      .filter((i) => {
        const ltp = Number(i.last_price ?? 0);
        return ltp >= opts.minPrice && ltp <= opts.maxPrice;
      })
      .slice(0, opts.limitSymbols)
      .map((i) => i.instrument_key!);
  }

  // all_eq: full NSE equity universe capped by --limit
  return equities.slice(0, opts.limitSymbols).map((i) => i.instrument_key!);
}

function sanitizeFilename(key: string): string {
  return key.replace(/[^a-zA-Z0-9_-]+/g, '_');
}

async function main() {
  const opts = parseArgs();
  const token = process.env['UPSTOX_ACCESS_TOKEN'] || process.env['UPSTOX_ANALYTICS_TOKEN'];
  if (!token) {
    console.error('❌ Missing UPSTOX_ACCESS_TOKEN or UPSTOX_ANALYTICS_TOKEN in .env');
    process.exit(1);
  }

  const client = new UpstoxClient({
    accessToken: process.env['UPSTOX_ACCESS_TOKEN'],
    analyticsToken: process.env['UPSTOX_ANALYTICS_TOKEN'],
  });

  const keys = await resolveUniverseKeys(opts);
  const chunks = buildMonthlyChunks(opts.from, opts.to, opts.interval);

  mkdirSync(opts.outDir, { recursive: true });
  console.log(`\nBackfilling ${keys.length} instrument(s) | interval=${opts.interval} | ${opts.from} → ${opts.to} (${chunks.length} chunk(s) each)\n`);

  for (const key of keys) {
    const allCandles: Array<{ timestamp: string; open: number; high: number; low: number; close: number; volume: number; oi: number }> = [];

    for (const chunk of chunks) {
      try {
        const rows = await client.getHistoricalCandles({
          symbol: key,
          interval: opts.interval,
          fromDate: chunk.from,
          toDate: chunk.to,
        });
        for (const r of rows) {
          allCandles.push({
            timestamp: r.timestamp,
            open: r.open,
            high: r.high,
            low: r.low,
            close: r.close,
            volume: r.volume,
            oi: r.oi ?? 0,
          });
        }
        // Polite rate-limit pause
        await Bun.sleep(150);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('401')) {
          console.error(`❌ Upstox returned 401 Unauthorized — refresh UPSTOX_ACCESS_TOKEN / complete KYC reactivation first.`);
          process.exit(1);
        }
        console.warn(`⚠️  Skipping chunk ${key} [${chunk.from}..${chunk.to}]: ${msg}`);
      }
    }

    // Deduplicate by timestamp & sort chronologically
    const unique = new Map<string, (typeof allCandles)[number]>();
    for (const c of allCandles) unique.set(c.timestamp, c);
    const sorted = Array.from(unique.values()).sort((a, b) => a.timestamp.localeCompare(b.timestamp));

    const outPath = join(opts.outDir, `${sanitizeFilename(key)}_${opts.interval}.csv`);
    const csvLines = [
      'timestamp,open,high,low,close,volume,amount',
      ...sorted.map((c) => `${c.timestamp},${c.open},${c.high},${c.low},${c.close},${c.volume},${(c.close * c.volume).toFixed(2)}`),
    ];
    writeFileSync(outPath, csvLines.join('\n'), 'utf8');
    console.log(`✅ ${key} → ${sorted.length} bars saved to ${outPath}`);
  }

  console.log('\nBackfill complete.');
}

main().catch((err) => {
  console.error('Backfill failed:', err);
  process.exit(1);
});
