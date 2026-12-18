import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { LESSONS_CURRICULUM, LESSON_TRACKS } from '../src/data/lessons';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire';

const ROOT = process.cwd();

function collectSrcFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSrcFiles(full));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

test('Phase 11 Regression & static safety checks across source codebase (no dist required)', () => {
  // Lesson curriculum & built-in repertoire integrity
  assert.equal(LESSON_TRACKS.length, 6);
  assert.ok(LESSONS_CURRICULUM.length >= 33);
  assert.ok(BUILTIN_REPERTOIRE.length >= 8);

  // Static safety check: no dynamic code evaluation, raw HTML injection, or blocking popups
  const srcFiles = collectSrcFiles(path.join(ROOT, 'src'));
  assert.ok(srcFiles.length > 0);
  const forbiddenPatterns = [
    /\beval\s*\(/,
    /\bnew\s+Function\s*\(/,
    /dangerouslySetInnerHTML/,
    /window\.alert\s*\(/,
    /window\.open\s*\(/,
  ];

  for (const file of srcFiles) {
    const content = fs.readFileSync(file, 'utf8');
    for (const pattern of forbiddenPatterns) {
      assert.equal(
        pattern.test(content),
        false,
        `Forbidden pattern ${pattern} found in ${path.relative(ROOT, file)}`
      );
    }
  }
});
