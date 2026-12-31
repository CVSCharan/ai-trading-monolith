import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export const CANONICAL_DOCS = [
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

export function validateDocs(rootDir: string): string[] {
  const errors: string[] = [];

  // 1. Required canonical files must exist and be non-empty
  for (const relPath of CANONICAL_DOCS) {
    const absPath = resolve(rootDir, relPath);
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
    const absPath = resolve(rootDir, relPath);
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

  // 3. Validate task IDs, statuses, dependencies, and evidence in docs/planning/current-sprint.md
  const sprintPath = resolve(rootDir, 'docs/planning/current-sprint.md');
  if (existsSync(sprintPath)) {
    const lines = readFileSync(sprintPath, 'utf8').split('\n');
    const seenIds = new Set<string>();
    const parsedTasks: Array<{ line: number; id: string; status: string; deps: string; evidence: string }> = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] ?? '';
      if (!line.startsWith('| S')) continue;
      const cells = line.split('|').map((c) => c.trim());
      // Format: | ID | Task | Owner | Status | Dependencies | Evidence |
      const id = (cells[1] ?? '').replace(/`/g, '');
      const rawStatus = (cells[4] ?? '').replace(/`/g, '');
      const deps = (cells[5] ?? '').replace(/`/g, '');
      const evidence = (cells[6] ?? '').replace(/`/g, '');

      if (seenIds.has(id)) {
        errors.push(`Duplicate task ID "${id}" at docs/planning/current-sprint.md:${i + 1}`);
      }
      seenIds.add(id);

      if (!VALID_STATUSES.has(rawStatus)) {
        errors.push(
          `Invalid task status "${rawStatus}" at docs/planning/current-sprint.md:${i + 1}`,
        );
      }

      if ((rawStatus === 'DONE' || rawStatus === 'VERIFIED') && (!evidence || evidence === '—' || evidence === '-')) {
        errors.push(
          `Completed task "${id}" is missing verification evidence at docs/planning/current-sprint.md:${i + 1}`,
        );
      }

      parsedTasks.push({ line: i + 1, id, status: rawStatus, deps, evidence });
    }

    for (const task of parsedTasks) {
      if (!task.deps || task.deps === '—' || task.deps === '-') continue;
      const depIds = task.deps.match(/S\d+-[A-Z0-9-]+/g) ?? [];
      for (const depId of depIds) {
        if (!seenIds.has(depId)) {
          errors.push(
            `Invalid dependency "${depId}" for task "${task.id}" at docs/planning/current-sprint.md:${task.line}`,
          );
        }
      }
    }
  }

  // 4. Required acceptance criteria / Definition of Done in AGENTS.md & AGENTS/CLAUDE consistency
  const agentsPath = resolve(rootDir, 'AGENTS.md');
  const claudePath = resolve(rootDir, 'CLAUDE.md');
  if (existsSync(agentsPath)) {
    const agents = readFileSync(agentsPath, 'utf8');
    if (!agents.includes('Definition of Done')) {
      errors.push('AGENTS.md must define "Definition of Done" acceptance criteria');
    }
    if (!agents.includes('CLAUDE.md')) {
      errors.push('AGENTS.md must cross-reference CLAUDE.md');
    }
  }
  if (existsSync(claudePath)) {
    const claude = readFileSync(claudePath, 'utf8');
    if (!claude.includes('AGENTS.md')) {
      errors.push('CLAUDE.md must cross-reference AGENTS.md');
    }
  }

  // 5. Release version reconciliation against docs/releases.json manifest
  const statusPath = resolve(rootDir, 'docs/PROJECT_STATUS.md');
  const releaseHistoryPath = resolve(rootDir, 'docs/deployment/release-history.md');
  const manifestPath = resolve(rootDir, 'docs/releases.json');
  if (existsSync(statusPath) && existsSync(releaseHistoryPath) && existsSync(manifestPath)) {
    const statusDoc = readFileSync(statusPath, 'utf8');
    const historyDoc = readFileSync(releaseHistoryPath, 'utf8');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
      canonicalReleaseCommits?: string[];
    };
    const releaseCommits = manifest.canonicalReleaseCommits ?? [];
    if (releaseCommits.length === 0) {
      errors.push('docs/releases.json must declare non-empty canonicalReleaseCommits');
    }
    for (const sha of releaseCommits) {
      if (!statusDoc.includes(sha) || !historyDoc.includes(sha)) {
        errors.push(
          `Release version "${sha}" from docs/releases.json must be reconciled in both docs/PROJECT_STATUS.md and docs/deployment/release-history.md`,
        );
      }
    }
  } else {
    errors.push('Missing docs/releases.json canonical release manifest');
  }

  return errors;
}

if (import.meta.main) {
  const root = resolve(import.meta.dir, '..');
  const errors = validateDocs(root);
  if (errors.length > 0) {
    console.error('❌ Documentation governance validation failed:\n');
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }
  console.log(`✅ Documentation governance validation passed (${CANONICAL_DOCS.length} canonical files checked).`);
}
