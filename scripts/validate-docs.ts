import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '..');

const CANONICAL_DOCS = [
  'AGENTS.md',
  'CLAUDE.md',
  'docs/README.md',
  'docs/CONTEXT.md',
  'docs/PROJECT_STATUS.md',
  'docs/ROADMAP.md',
  'docs/BACKLOG.md',
  'docs/planning/current-sprint.md',
  'docs/planning/risk-register.md',
  'docs/deployment/release-history.md',
  'docs/deployment/environment-matrix.md',
  'docs/context/latest-handoff.md',
  'docs/context/execution-log.md',
];

const SECRET_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: 'Neon connection string', regex: /postgresql:\/\/neondb_owner:/ },
  { name: 'Neon API/DB token', regex: /npg_[A-Za-z0-9]{8,}/ },
  { name: 'GitHub PAT', regex: /ghp_[A-Za-z0-9]{20,}/ },
  { name: 'Private key block', regex: /BEGIN PRIVATE KEY/ },
];

const VALID_STATUSES = new Set([
  'BACKLOG',
  'READY',
  'IN_PROGRESS',
  'BLOCKED',
  'IN_REVIEW',
  'VERIFIED',
  'DONE',
]);

const errors: string[] = [];

// 1. Required canonical files must exist and be non-empty
for (const relPath of CANONICAL_DOCS) {
  const absPath = resolve(ROOT, relPath);
  if (!existsSync(absPath)) {
    errors.push(`Missing required canonical file: ${relPath}`);
    continue;
  }
  const content = readFileSync(absPath, 'utf8').trim();
  if (content.length === 0) {
    errors.push(`Canonical file is empty: ${relPath}`);
  }
}

// 2. Check local Markdown links & secret patterns across canonical docs
const mdLinkRegex = /\[[^\]]+\]\(([^)]+)\)/g;

for (const relPath of CANONICAL_DOCS) {
  const absPath = resolve(ROOT, relPath);
  if (!existsSync(absPath)) continue;
  const content = readFileSync(absPath, 'utf8');

  for (const { name, regex } of SECRET_PATTERNS) {
    if (regex.test(content)) {
      errors.push(`Potential secret (${name}) detected in ${relPath}`);
    }
  }

  for (const match of content.matchAll(mdLinkRegex)) {
    const rawTarget = match[1]?.trim() ?? '';
    if (
      !rawTarget ||
      rawTarget.startsWith('http://') ||
      rawTarget.startsWith('https://') ||
      rawTarget.startsWith('#') ||
      rawTarget.startsWith('mailto:')
    ) {
      continue;
    }
    const targetPathOnly = rawTarget.split('#')[0] ?? '';
    if (!targetPathOnly) continue;
    const resolvedTarget = resolve(dirname(absPath), targetPathOnly);
    if (!existsSync(resolvedTarget)) {
      errors.push(`Broken local link in ${relPath}: (${rawTarget}) -> ${resolvedTarget}`);
    }
  }
}

// 3. Validate task status vocabulary in docs/planning/current-sprint.md
const sprintPath = resolve(ROOT, 'docs/planning/current-sprint.md');
if (existsSync(sprintPath)) {
  const lines = readFileSync(sprintPath, 'utf8').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (!line.startsWith('| S')) continue;
    const cells = line.split('|').map((c) => c.trim());
    // Format: | ID | Task | Owner | Status | Dependencies | Evidence |
    const rawStatus = (cells[4] ?? '').replace(/`/g, '');
    if (!VALID_STATUSES.has(rawStatus)) {
      errors.push(
        `Invalid task status "${rawStatus}" at docs/planning/current-sprint.md:${i + 1}`,
      );
    }
  }
}

if (errors.length > 0) {
  console.error('❌ Documentation governance validation failed:\n');
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(`✅ Documentation governance validation passed (${CANONICAL_DOCS.length} canonical files checked).`);
