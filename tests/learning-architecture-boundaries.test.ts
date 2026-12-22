import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const SRC_ROOT = path.resolve(process.cwd(), 'src');

const KNOWN_RUNTIME_CYCLE_KEYS = new Set<string>();

function walkSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkSourceFiles(full, out);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function resolveRelativeImport(fromAbs: string, spec: string, allFiles: Set<string>): string | null {
  if (!spec.startsWith('.')) return null;
  const base = path.resolve(path.dirname(fromAbs), spec);
  for (const candidate of [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
  ]) {
    if (allFiles.has(candidate)) return candidate;
  }
  return null;
}

function collectRuntimeCycles(files: string[]): string[][] {
  const allAbs = new Set(files.map((f) => path.resolve(f)));
  const adj = new Map<string, string[]>();

  for (const file of files) {
    const abs = path.resolve(file);
    const content = fs.readFileSync(file, 'utf8');
    const deps = new Set<string>();
    const importRe = /^\s*(?:import|export)\s+(type\s+)?[\s\S]*?\s+from\s+['"]([^'"]+)['"]/gm;
    for (const match of content.matchAll(importRe)) {
      if (match[1]) continue; // skip type-only imports/exports
      const resolved = resolveRelativeImport(abs, match[2], allAbs);
      if (resolved) deps.add(resolved);
    }
    adj.set(abs, [...deps]);
  }

  const visited = new Set<string>();
  const stack = new Set<string>();
  const current: string[] = [];
  const seenKeys = new Set<string>();
  const cycles: string[][] = [];

  function dfs(node: string) {
    visited.add(node);
    stack.add(node);
    current.push(node);
    for (const next of adj.get(node) ?? []) {
      if (stack.has(next)) {
        const idx = current.indexOf(next);
        const cycle = current.slice(idx).map((p) => path.relative(process.cwd(), p).replace(/\\/g, '/'));
        const key = [...cycle].sort().join('->');
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          cycles.push(cycle);
        }
      } else if (!visited.has(next)) {
        dfs(next);
      }
    }
    current.pop();
    stack.delete(node);
  }

  for (const node of adj.keys()) {
    if (!visited.has(node)) dfs(node);
  }
  return cycles;
}

describe('Phase 0.5: Automated architecture boundaries & dependency graph checks', () => {
  it('keeps pure domain, learning, composition, audio, and midi core modules free of React and UI imports', () => {
    const pureDirs = [
      'types',
      'musicModel',
      'omr',
      'i18n',
      'ml',
      'audioAnalysis',
      'teacher',
      'engine',
      'storage',
      'utils',
      'data',
      'learning',
      'compositionIntelligence',
      'audio',
      'midi',
    ];
    const reactHookAllowlist = new Set([
      'src/midi/useWebMidi.ts',
      'src/midi/activeNotesStore.ts',
      'src/midi/lastMessageStore.ts',
    ]);
    const uiImportPattern = /from\s+['"]react(?:-dom)?['"]|from\s+['"](?:\.\.?\/)+components\//;

    for (const dir of pureDirs) {
      const files = walkSourceFiles(path.join(SRC_ROOT, dir));
      assert.ok(files.length > 0, `Expected files under src/${dir}`);
      for (const file of files) {
        const rel = path.relative(process.cwd(), file).replace(/\\/g, '/');
        if (reactHookAllowlist.has(rel)) continue;
        const content = fs.readFileSync(file, 'utf8');
        assert.equal(
          uiImportPattern.test(content),
          false,
          `Core module ${rel} must not import React or UI components`
        );
      }
    }
  });

  it('prevents deep imports into internal exercise validator submodules', () => {
    const files = walkSourceFiles(SRC_ROOT);
    const allowed = new Set(['src/learning/exercise/exerciseValidator.ts']);
    const deepValidatorRe = /from\s+['"][^'"]*validators\/(?:foundation|reading|harmonyAndCreative)Validators['"]/;

    for (const file of files) {
      const rel = path.relative(process.cwd(), file).replace(/\\/g, '/');
      if (allowed.has(rel) || rel.startsWith('src/learning/exercise/validators/')) continue;
      const content = fs.readFileSync(file, 'utf8');
      assert.equal(
        deepValidatorRe.test(content),
        false,
        `${rel} must import exerciseValidator.ts instead of internal validators/* submodules`
      );
    }
  });

  it('restricts direct localStorage access to src/storage/ and the documented flag helper', () => {
    const files = walkSourceFiles(SRC_ROOT);
    const allowedOutsideStorage = new Set(['src/learning/practiceNavigation.ts']);

    for (const file of files) {
      const rel = path.relative(process.cwd(), file).replace(/\\/g, '/');
      if (rel.startsWith('src/storage/') || allowedOutsideStorage.has(rel)) continue;
      const content = fs.readFileSync(file, 'utf8');
      assert.equal(
        /\blocalStorage\.(?:getItem|setItem|removeItem|clear)\b/.test(content),
        false,
        `${rel} must access persistence via src/storage/ APIs instead of direct localStorage calls`
      );
    }
  });

  it('prevents introducing any new runtime circular dependencies in src/', () => {
    const files = walkSourceFiles(SRC_ROOT);
    const cycles = collectRuntimeCycles(files);
    const unexpected = cycles.filter((cycle) => !KNOWN_RUNTIME_CYCLE_KEYS.has([...cycle].sort().join('->')));

    assert.deepEqual(
      unexpected,
      [],
      `Unexpected runtime circular dependencies detected:\n${unexpected.map((c) => `  - ${c.join(' -> ')}`).join('\n')}`
    );
  });
});
