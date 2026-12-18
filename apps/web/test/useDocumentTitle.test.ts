import { describe, expect, test } from 'bun:test';
import { getPageTitle } from '../src/hooks/useDocumentTitle';

describe('getPageTitle', () => {
  test('resolves the root to the Dashboard', () => {
    expect(getPageTitle('/')).toBe('Dashboard');
  });

  test('resolves a top-level page', () => {
    expect(getPageTitle('/desk')).toBe('Trading Desk');
    expect(getPageTitle('/option-chain')).toBe('Option Chain');
  });

  test('prefers the longest matching prefix for nested routes', () => {
    expect(getPageTitle('/settings/appearance')).toBe('Appearance & Effects');
    expect(getPageTitle('/settings/risk')).toBe('Risk Guardrails');
    expect(getPageTitle('/academy/greeks')).toBe('Options Greeks');
  });

  test('falls back to the parent section for an unknown child', () => {
    expect(getPageTitle('/settings/unknown')).toBe('Settings');
  });

  test('does not confuse sibling prefixes', () => {
    // /trade-auditor must not match a hypothetical /trade prefix
    expect(getPageTitle('/trade-auditor')).toBe('Trade Auditor');
  });

  test('returns Not Found for unknown routes', () => {
    expect(getPageTitle('/does-not-exist')).toBe('Not Found');
  });
});
