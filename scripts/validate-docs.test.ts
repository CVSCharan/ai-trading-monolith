import { afterEach, describe, expect, it } from 'bun:test';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { CANONICAL_DOCS, validateDocs } from './validate-docs';

const REPO_ROOT = resolve(import.meta.dir, '..');
const tempDirs: string[] = [];

function createTempDocTree(): string {
  const dir = mkdtempSync(join(tmpdir(), 'validate-docs-test-'));
  tempDirs.push(dir);
  for (const rel of CANONICAL_DOCS) {
    const src = resolve(REPO_ROOT, rel);
    const dst = resolve(dir, rel);
    cpSync(src, dst, { recursive: true });
  }
  // Copy referenced directories/files needed by local markdown links
  for (const extra of ['docs/progress/sprints/sprint-30.md', 'docs/audits/s29-f', 'docs/releases.json']) {
    const src = resolve(REPO_ROOT, extra);
    const dst = resolve(dir, extra);
    cpSync(src, dst, { recursive: true });
  }
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('validateDocs', () => {
  it('passes on the canonical repository docs', () => {
    expect(validateDocs(REPO_ROOT)).toEqual([]);
  });

  it('detects duplicate task IDs in current-sprint.md', () => {
    const dir = createTempDocTree();
    const sprintFile = resolve(dir, 'docs/planning/current-sprint.md');
    const content = readFileSync(sprintFile, 'utf8');
    writeFileSync(
      sprintFile,
      `${content}\n| S29-A | Duplicate test | Eng | \`DONE\` | — | test |\n`,
    );
    const errors = validateDocs(dir);
    expect(errors.some((e) => e.includes('Duplicate task ID "S29-A"'))).toBe(true);
  });

  it('detects invalid task dependencies in current-sprint.md', () => {
    const dir = createTempDocTree();
    const sprintFile = resolve(dir, 'docs/planning/current-sprint.md');
    const content = readFileSync(sprintFile, 'utf8');
    writeFileSync(
      sprintFile,
      `${content}\n| S30-99 | Bad dep test | Eng | \`READY\` | S99-99 | — |\n`,
    );
    const errors = validateDocs(dir);
    expect(errors.some((e) => e.includes('Invalid dependency "S99-99"'))).toBe(true);
  });

  it('requires verification evidence on DONE tasks', () => {
    const dir = createTempDocTree();
    const sprintFile = resolve(dir, 'docs/planning/current-sprint.md');
    const content = readFileSync(sprintFile, 'utf8');
    writeFileSync(
      sprintFile,
      `${content}\n| S30-98 | Missing evidence test | Eng | \`DONE\` | — | — |\n`,
    );
    const errors = validateDocs(dir);
    expect(errors.some((e) => e.includes('missing verification evidence'))).toBe(true);
  });

  it('detects secret patterns in canonical docs', () => {
    const dir = createTempDocTree();
    const handoff = resolve(dir, 'docs/context/latest-handoff.md');
    const content = readFileSync(handoff, 'utf8');
    writeFileSync(handoff, `${content}\npostgresql://neondb_owner:secret@host/db\n`);
    const errors = validateDocs(dir);
    expect(errors.some((e) => e.includes('Potential secret'))).toBe(true);
  });

  it('reconciles canonical release manifest entries with docs', () => {
    const dir = createTempDocTree();
    const manifestPath = resolve(dir, 'docs/releases.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    manifest.canonicalReleaseCommits = [...manifest.canonicalReleaseCommits, 'deadbeef'];
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
    const errors = validateDocs(dir);
    expect(errors.some((e) => e.includes('deadbeef'))).toBe(true);
  });
});
