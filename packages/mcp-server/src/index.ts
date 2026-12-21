#!/usr/bin/env bun
/**
 * AI Trader MCP Server (Model Context Protocol over stdio, JSON-RPC 2.0).
 * Connects OpenBot, Google ADK, OpenCode, Claude, and Antigravity to apps/api
 * using a scoped service-account Bearer token (never broker keys or live orders).
 */

import * as readline from 'node:readline';

const API_BASE = (process.env['AI_TRADER_API_URL'] ?? 'http://localhost:3000').replace(/\/+$/, '');
const BOT_TOKEN = process.env['AI_TRADER_BOT_TOKEN']?.trim() ?? '';

interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

interface McpToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export const MCP_TOOLS: McpToolDef[] = [
  {
    name: 'get_market_regime',
    description: 'Fetch current NIFTY/market regime, volatility, and trend classification.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_news_brief',
    description: 'Fetch today’s AI Market Brief and latest watchlist-filtered market news.',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'number', description: 'Max news items (1-50, default 15)' },
      },
    },
  },
  {
    name: 'get_option_chain',
    description: 'Fetch live Option Chain (CE/PE OI, IV, Greeks, PCR) for NIFTY or BANKNIFTY.',
    inputSchema: {
      type: 'object',
      properties: {
        instrumentKey: { type: 'string', description: 'e.g. NSE_INDEX|Nifty 50 or NSE_INDEX|Nifty Bank' },
        expiryDate: { type: 'string', description: 'Optional YYYY-MM-DD expiry date' },
      },
      required: ['instrumentKey'],
    },
  },
  {
    name: 'get_recent_trades',
    description: 'Fetch recent closed trades and portfolio analytics for EOD review & move attribution.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'run_backtest',
    description: 'Run a historical backtest for an existing strategy ID and date range.',
    inputSchema: {
      type: 'object',
      properties: {
        strategyId: { type: 'string' },
        startDate: { type: 'string', description: 'YYYY-MM-DD' },
        endDate: { type: 'string', description: 'YYYY-MM-DD' },
      },
      required: ['strategyId', 'startDate', 'endDate'],
    },
  },
  {
    name: 'run_walk_forward',
    description: 'Run out-of-sample Walk-Forward validation for a strategy ID.',
    inputSchema: {
      type: 'object',
      properties: {
        strategyId: { type: 'string' },
        startDate: { type: 'string', description: 'YYYY-MM-DD' },
        endDate: { type: 'string', description: 'YYYY-MM-DD' },
      },
      required: ['strategyId', 'startDate', 'endDate'],
    },
  },
  {
    name: 'save_strategy_draft',
    description: 'Save a new PAPER-only inactive strategy draft for human review (never activates live).',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        underlyingSymbol: { type: 'string', description: 'e.g. NIFTY or BANKNIFTY' },
        timeframe: { type: 'string', description: 'e.g. 5m or 15m' },
        lots: { type: 'number', description: 'Default 1' },
      },
      required: ['name', 'underlyingSymbol'],
    },
  },
];

async function callApi(path: string, init?: RequestInit): Promise<unknown> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(BOT_TOKEN ? { Authorization: `Bearer ${BOT_TOKEN}` } : {}),
  };
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { ...headers, ...(init?.headers as Record<string, string> | undefined) },
    signal: AbortSignal.timeout(25_000),
  });
  const text = await res.text();
  let data: unknown = text;
  try {
    data = JSON.parse(text);
  } catch {
    // keep raw text
  }
  if (!res.ok) {
    throw new Error(`API ${res.status} on ${path}: ${typeof data === 'string' ? data : JSON.stringify(data)}`);
  }
  return data;
}

export async function executeTool(name: string, args: Record<string, unknown>): Promise<unknown> {
  switch (name) {
    case 'get_market_regime':
      return callApi('/api/market/regime');
    case 'get_news_brief': {
      const limit = Math.min(Math.max(Number(args['limit'] ?? 15), 1), 50);
      const [brief, news] = await Promise.all([
        callApi('/api/news/brief'),
        callApi(`/api/news?limit=${limit}`),
      ]);
      return { brief, news };
    }
    case 'get_option_chain': {
      const qs = new URLSearchParams({
        instrumentKey: String(args['instrumentKey'] ?? 'NSE_INDEX|Nifty 50'),
      });
      if (args['expiryDate']) qs.set('expiryDate', String(args['expiryDate']));
      return callApi(`/api/upstox/option-chain?${qs.toString()}`);
    }
    case 'get_recent_trades': {
      const [recent, analytics] = await Promise.all([
        callApi('/api/trades/recent'),
        callApi('/api/trades/analytics'),
      ]);
      return { recent, analytics };
    }
    case 'run_backtest':
      return callApi('/api/backtest/run', {
        method: 'POST',
        body: JSON.stringify({
          strategyId: args['strategyId'],
          startDate: args['startDate'],
          endDate: args['endDate'],
        }),
      });
    case 'run_walk_forward':
      return callApi('/api/backtest/walk-forward', {
        method: 'POST',
        body: JSON.stringify({
          strategyId: args['strategyId'],
          startDate: args['startDate'],
          endDate: args['endDate'],
        }),
      });
    case 'save_strategy_draft':
      return callApi('/api/strategies', {
        method: 'POST',
        body: JSON.stringify({
          name: String(args['name']),
          underlyingSymbol: String(args['underlyingSymbol']).toUpperCase(),
          timeframe: String(args['timeframe'] ?? '5m'),
          lots: Math.max(1, Number(args['lots'] ?? 1)),
          executionMode: 'PAPER',
          isActive: false,
        }),
      });
    default:
      throw new Error(`Unknown MCP tool: ${name}`);
  }
}

function send(msg: Record<string, unknown>) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

export function startStdioServer() {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let req: JsonRpcRequest;
    try {
      req = JSON.parse(trimmed) as JsonRpcRequest;
    } catch {
      return;
    }

    if (req.id === undefined || req.id === null) return;

    try {
      if (req.method === 'initialize') {
        send({
          jsonrpc: '2.0',
          id: req.id,
          result: {
            protocolVersion: '2024-11-05',
            capabilities: { tools: {} },
            serverInfo: { name: 'ai-trader-mcp', version: '1.0.0' },
          },
        });
        return;
      }

      if (req.method === 'tools/list') {
        send({ jsonrpc: '2.0', id: req.id, result: { tools: MCP_TOOLS } });
        return;
      }

      if (req.method === 'tools/call') {
        const name = String(req.params?.['name'] ?? '');
        const args = (req.params?.['arguments'] as Record<string, unknown> | undefined) ?? {};
        const result = await executeTool(name, args);
        send({
          jsonrpc: '2.0',
          id: req.id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
          },
        });
        return;
      }

      send({
        jsonrpc: '2.0',
        id: req.id,
        error: { code: -32601, message: `Method not found: ${req.method}` },
      });
    } catch (err) {
      send({
        jsonrpc: '2.0',
        id: req.id,
        error: { code: -32000, message: err instanceof Error ? err.message : 'Tool error' },
      });
    }
  });
}

if (import.meta.main) {
  startStdioServer();
}
