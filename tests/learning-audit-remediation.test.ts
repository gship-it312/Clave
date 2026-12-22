import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire';
import { analyzeComposition } from '../src/compositionIntelligence/index';
import {
  getOrAnalyzeComposition,
  loadCachedCompositionAnalysis,
} from '../src/compositionIntelligence/storage/analysisStore';
import {
  loadPreparationPlan,
  savePreparationPlan,
} from '../src/compositionIntelligence/storage/preparationPlanStore';
import { PREPARATION_PLAN_SCHEMA_VERSION, type PreparationPlan } from '../src/compositionIntelligence/types';
import {
  COMPOSITION_ANALYSIS_KEY,
  ONBOARDING_DISMISSED_KEY,
  PREPARATION_PLAN_KEY,
  exportProgressJson,
  hasDismissedOnboarding,
  importProgressJson,
  loadCustomPieces,
  loadSessions,
  markOnboardingDismissed,
  previewProgressBackupImport,
  saveCustomPiece,
  saveSession,
} from '../src/storage/progressStore';
import {
  exportProgressBackup,
  exportTextFile,
  sanitizeExportFilename,
} from '../src/utils/downloadBackup';
import { CHUNK_RELOAD_GUARD_KEY, isChunkLoadError, loadWithChunkRetry } from '../src/utils/lazyWithChunkRetry';
import {
  clearLocalDiagnostics,
  exportLocalDiagnosticsJson,
  getLocalDiagnostics,
  recordLocalDiagnostic,
} from '../src/utils/localDiagnostics';

const ROOT = process.cwd();

function createMockStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function withGlobalStorage<T>(storage: Storage, fn: () => T): T {
  const prev = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = storage;
  try {
    return fn();
  } finally {
    if (prev === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prev;
    }
  }
}

describe('Clave Audit Remediation Verification (F-01 through F-15)', () => {
  test('F-02: Native Capacitor backup export writes strictly to backups/ cache and surfaces errors cleanly', async () => {
    assert.equal(sanitizeExportFilename('../../evil path/my backup?.json'), 'my-backup-.json');

    const written: Array<{ path: string; data: string }> = [];
    const shared: Array<{ title: string; files: string[] }> = [];

    const okResult = await exportTextFile('clave progress 2026.json', '{"hello":true}', 'application/json', {
      isNativePlatform: () => true,
      writeCacheFile: async (relPath, data) => {
        written.push({ path: relPath, data });
        return { uri: `file:///data/user/0/app.clave.piano/cache/${relPath}` };
      },
      shareFile: async (opts) => {
        shared.push(opts);
      },
    });

    assert.equal(okResult.ok, true);
    assert.equal(okResult.method, 'capacitor-share');
    assert.equal(written.length, 1);
    assert.match(written[0].path, /^backups\/clave-progress-2026\.json$/);
    assert.equal(shared.length, 1);
    assert.match(shared[0].files[0], /\/cache\/backups\/clave-progress-2026\.json$/);

    const cancelResult = await exportProgressBackup({
      isNativePlatform: () => true,
      exportProgress: () => '{"version":1}',
      writeCacheFile: async (relPath) => ({ uri: `file:///cache/${relPath}` }),
      shareFile: async () => {
        throw new Error('Share canceled by user');
      },
    });
    assert.equal(cancelResult.ok, false);
    assert.equal(cancelResult.cancelled, true);

    const errResult = await exportProgressBackup({
      isNativePlatform: () => true,
      exportProgress: () => '{"version":1}',
      writeCacheFile: async () => {
        throw new Error('ENOSPC: no space left');
      },
    });
    assert.equal(errResult.ok, false);
    assert.equal(errResult.cancelled, undefined);
    assert.match(errResult.error ?? '', /ENOSPC/);
  });

  test('F-03 & F-13: Backup export/import preserves analyses, plans & onboarding and supports merge vs replace modes', () => {
    const pieceA = BUILTIN_REPERTOIRE[0];
    const pieceB = BUILTIN_REPERTOIRE[1] ?? BUILTIN_REPERTOIRE[0];
    const sourceStorage = createMockStorage();

    withGlobalStorage(sourceStorage, () => {
      markOnboardingDismissed();
      saveSession({
        id: 'sess-src-1',
        pieceId: pieceA.id,
        pieceTitle: pieceA.title,
        category: pieceA.category,
        completedAt: '2026-12-10T10:00:00.000Z',
        durationSec: 120,
        tempoBpm: 80,
        handFilter: 'both',
        mode: 'wait',
        accuracyPct: 94,
        avgTimingOffsetMs: 8,
        maxStreak: 16,
        perfectCount: 16,
        earlyCount: 1,
        lateCount: 0,
        missCount: 1,
        weakNotes: {},
      });
      saveCustomPiece({
        ...pieceA,
        id: 'custom-src-piece',
        title: 'Custom Source Etude',
      });

      const { analysis } = getOrAnalyzeComposition(pieceA);
      const plan: PreparationPlan = {
        schemaVersion: PREPARATION_PLAN_SCHEMA_VERSION,
        pieceId: pieceA.id,
        pieceFingerprint: analysis.pieceFingerprint,
        pieceTitle: pieceA.title,
        intensity: 'balanced',
        status: 'active',
        createdAt: '2026-12-10T11:55:00.000Z',
        updatedAt: '2026-12-10T12:00:00.000Z',
        steps: [
          {
            id: 'step-1',
            kind: 'full-piece',
            title: 'Slow hands-together pass',
            reason: 'Verify steady tempo.',
            status: 'done',
          },
        ],
      };
      assert.equal(savePreparationPlan(plan), true);
    });

    const exportedJson = withGlobalStorage(sourceStorage, () => exportProgressJson());
    const exportedParsed = JSON.parse(exportedJson) as Record<string, unknown>;
    assert.equal(exportedParsed.onboardingDismissed, true);
    assert.ok(exportedParsed.compositionAnalyses);
    assert.ok(exportedParsed.preparationPlans);

    // Import in 'merge' mode onto a device that already has different sessions & pieces
    const targetStorage = createMockStorage();
    withGlobalStorage(targetStorage, () => {
      saveSession({
        id: 'sess-existing-1',
        pieceId: pieceB.id,
        pieceTitle: pieceB.title,
        category: pieceB.category,
        completedAt: '2026-12-11T10:00:00.000Z',
        durationSec: 90,
        tempoBpm: 72,
        handFilter: 'right',
        mode: 'wait',
        accuracyPct: 88,
        avgTimingOffsetMs: 12,
        maxStreak: 10,
        perfectCount: 10,
        earlyCount: 1,
        lateCount: 1,
        missCount: 1,
        weakNotes: {},
      });
      saveCustomPiece({
        ...pieceB,
        id: 'custom-existing-piece',
        title: 'Existing Custom Piece',
      });

      const mergeResult = importProgressJson(exportedJson, { mode: 'merge' });
      assert.equal(mergeResult.mode, 'merge');
      assert.equal(mergeResult.sessions.length, 2);
      assert.equal(mergeResult.customPieces.length, 2);
      assert.equal(mergeResult.onboardingDismissed, true);
      assert.equal(hasDismissedOnboarding(), true);
      assert.ok(loadCachedCompositionAnalysis(pieceA));
      assert.ok(loadPreparationPlan(pieceA));

      // Verify invalid backup payload rolls back cleanly without clobbering existing keys
      const snapshotBeforeInvalid = targetStorage.getItem(COMPOSITION_ANALYSIS_KEY);
      assert.throws(() =>
        importProgressJson(
          JSON.stringify({
            version: 1,
            compositionAnalyses: { schemaVersion: 999, entries: {} },
          })
        )
      );
      assert.equal(targetStorage.getItem(COMPOSITION_ANALYSIS_KEY), snapshotBeforeInvalid);

      // Verify malformed analysis entry inside backup throws cleanly
      assert.throws(() =>
        importProgressJson(
          JSON.stringify({
            version: 1,
            compositionAnalyses: { schemaVersion: 1, entries: { broken: { pieceId: '' } } },
          })
        )
      );
      assert.ok(targetStorage.getItem(PREPARATION_PLAN_KEY));
      assert.equal(targetStorage.getItem(ONBOARDING_DISMISSED_KEY), '1');

      // Import in 'replace' mode strips previous device items not in backup
      const replaceResult = importProgressJson(exportedJson, { mode: 'replace' });
      assert.equal(replaceResult.mode, 'replace');
      assert.equal(loadSessions().length, 1);
      assert.equal(loadSessions()[0].id, 'sess-src-1');
      assert.equal(loadCustomPieces().length, 1);
      assert.equal(loadCustomPieces()[0].id, 'custom-src-piece');

      const minimalAnalysis = analyzeComposition(pieceB);
      assert.ok(minimalAnalysis.pieceFingerprint);
    });
  });

  test('N-01: previewProgressBackupImport summarizes existing vs incoming counts and validates without mutating storage', () => {
    const pieceA = BUILTIN_REPERTOIRE[0];
    const targetStorage = createMockStorage();
    withGlobalStorage(targetStorage, () => {
      saveSession({
        id: 'existing-preview-1',
        pieceId: pieceA.id,
        pieceTitle: pieceA.title,
        category: pieceA.category,
        completedAt: '2026-12-12T10:00:00.000Z',
        durationSec: 60,
        tempoBpm: 80,
        handFilter: 'right',
        mode: 'wait',
        accuracyPct: 90,
        avgTimingOffsetMs: 5,
        maxStreak: 12,
        perfectCount: 12,
        earlyCount: 0,
        lateCount: 0,
        missCount: 0,
        weakNotes: {},
      });
      saveCustomPiece({
        ...pieceA,
        id: 'existing-custom-preview',
        title: 'Existing Custom Piece',
      });

      const incomingJson = JSON.stringify({
        version: 3,
        schemaVersion: 3,
        sessions: [
          {
            id: 'incoming-1',
            pieceId: pieceA.id,
            pieceTitle: pieceA.title,
            category: pieceA.category,
            completedAt: '2026-12-14T10:00:00.000Z',
            durationSec: 45,
            tempoBpm: 84,
            handFilter: 'both',
            mode: 'flow',
            accuracyPct: 96,
            avgTimingOffsetMs: 4,
            maxStreak: 20,
            perfectCount: 20,
            earlyCount: 0,
            lateCount: 0,
            missCount: 0,
            weakNotes: {},
          },
          {
            id: 'incoming-2',
            pieceId: pieceA.id,
            pieceTitle: pieceA.title,
            category: pieceA.category,
            completedAt: '2026-12-15T10:00:00.000Z',
            durationSec: 50,
            tempoBpm: 88,
            handFilter: 'both',
            mode: 'flow',
            accuracyPct: 95,
            avgTimingOffsetMs: 3,
            maxStreak: 18,
            perfectCount: 18,
            earlyCount: 0,
            lateCount: 0,
            missCount: 0,
            weakNotes: {},
          },
        ],
        customPieces: [],
        completedLessons: ['mc-lesson-1', 'mc-lesson-2'],
      });

      const preview = previewProgressBackupImport(incomingJson);
      assert.equal(preview.existing.sessions, 1);
      assert.equal(preview.existing.customPieces, 1);
      assert.equal(preview.incoming.sessions, 2);
      assert.equal(preview.incoming.customPieces, 0);
      assert.equal(preview.incoming.completedLessons, 2);

      // Previewing does not mutate existing storage
      assert.equal(loadSessions().length, 1);
      assert.equal(loadCustomPieces().length, 1);

      assert.throws(() => previewProgressBackupImport('{not-valid-json'));
      assert.equal(loadSessions().length, 1);
    });
  });

  test('F-04: Public web directory excludes internal spec PDFs and Markdown docs while docs/ archives them', () => {
    const publicDir = path.join(ROOT, 'public');
    const walkPublic = (dir: string): string[] => {
      const out: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walkPublic(full));
        else if (entry.isFile()) out.push(path.relative(publicDir, full));
      }
      return out;
    };
    const publicFiles = walkPublic(publicDir);
    assert.ok(!publicFiles.some((f) => /\.(pdf|md)$/i.test(f)), 'public/ must not contain .pdf or .md docs');
    assert.equal(fs.existsSync(path.join(publicDir, 'assets/aistudio')), false);
    assert.ok(fs.existsSync(path.join(publicDir, 'samples/piano/LICENSE.txt')));
    assert.ok(fs.existsSync(path.join(ROOT, 'docs/Clave_Full_Code_Audit_Report_2026-12-15_d3a994e0.pdf')));
    assert.ok(fs.existsSync(path.join(ROOT, 'docs/Clave_Audit_Follow-up_v28_2026-12-16_499e5514.pdf')));
    assert.equal(fs.existsSync(path.join(ROOT, 'CLAVE_V23_VERIFICATION_REPORT.txt')), false);
    assert.ok(fs.existsSync(path.join(ROOT, 'docs/CLAVE_V23_VERIFICATION_REPORT.txt')));
  });

  test('F-06, F-08, F-10, F-11, F-12, F-13, N-02 & N-03: Android, CI, modularity, headers, and README docs match audit controls', () => {
    const manifest = fs.readFileSync(path.join(ROOT, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
    assert.match(manifest, /android:allowBackup="false"/);
    assert.match(manifest, /android:dataExtractionRules="@xml\/data_extraction_rules"/);
    assert.match(manifest, /android:fullBackupContent="@xml\/backup_rules"/);

    const dataRules = fs.readFileSync(path.join(ROOT, 'android/app/src/main/res/xml/data_extraction_rules.xml'), 'utf8');
    const backupRules = fs.readFileSync(path.join(ROOT, 'android/app/src/main/res/xml/backup_rules.xml'), 'utf8');
    assert.match(dataRules, /<exclude domain="root"/);
    assert.match(backupRules, /<exclude domain="root"/);

    const filePaths = fs.readFileSync(path.join(ROOT, 'android/app/src/main/res/xml/file_paths.xml'), 'utf8');
    assert.match(filePaths, /<cache-path[^>]+path="backups\/"/);
    assert.doesNotMatch(filePaths, /path="\."/);

    assert.equal(
      fs.existsSync(path.join(ROOT, 'android/app/src/test/java/com/getcapacitor/myapp/ExampleUnitTest.java')),
      false
    );

    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as { version: string };
    const gradle = fs.readFileSync(path.join(ROOT, 'android/app/build.gradle'), 'utf8');
    assert.match(gradle, new RegExp(`versionName\\s+"${pkg.version}"`));

    const gitignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
    assert.match(gitignore, /android\/app\/src\/main\/assets\/public\//);
    assert.match(gitignore, /android\/app\/src\/main\/res\/xml\/config\.xml/);
    assert.match(gitignore, /^bun\.lock$/m);

    const headers = fs.readFileSync(path.join(ROOT, 'public/_headers'), 'utf8');
    assert.match(headers, /Content-Security-Policy:.*frame-ancestors 'none'/);
    assert.match(headers, /img-src 'self' data: blob:/);
    assert.match(headers, /X-Content-Type-Options:\s*nosniff/);
    assert.match(headers, /Referrer-Policy:\s*strict-origin-when-cross-origin/);
    assert.match(headers, /Permissions-Policy:.*midi=\(self\).*microphone=\(self\).*camera=\(\).*geolocation=\(\)/);
    assert.doesNotMatch(headers, /\*\//, 'public/_headers must not contain stray comment terminator */');

    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const inlineScriptMatch = indexHtml.match(/<script>([\s\S]*?)<\/script>/);
    assert.ok(inlineScriptMatch, 'index.html must contain the theme/uiStyle bootstrap inline script');
    const expectedScriptHash = `sha256-${crypto
      .createHash('sha256')
      .update(inlineScriptMatch[1], 'utf8')
      .digest('base64')}`;
    assert.ok(
      headers.includes(`'${expectedScriptHash}'`),
      `public/_headers CSP must match index.html inline script digest (${expectedScriptHash})`
    );

    const viteConfig = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');
    assert.match(viteConfig, /hmr:\s*process\.env\.DISABLE_HMR\s*!==\s*'true'/);
    assert.match(viteConfig, /watch:\s*process\.env\.DISABLE_HMR\s*===\s*'true'\s*\?\s*null\s*:\s*\{\}/);
    assert.match(viteConfig, /process\.env\.ALLOW_PREVIEW_HOSTS\s*===\s*'true'/);

    const ci = fs.readFileSync(path.join(ROOT, '.github/workflows/ci.yml'), 'utf8');
    assert.match(ci, /npm run test:browser/);
    assert.match(ci, /npm run cap:sync/);
    assert.match(ci, /assembleDebug/);

    const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    assert.match(readme, /existing device preferences take precedence/i);
    assert.match(readme, /Confirm|confirm/);
    assert.match(readme, /resets back to \*\*Merge\*\*/i);

    const modularizedFiles = [
      'src/storage/progressStore.ts',
      'src/storage/normalizers.ts',
      'src/storage/collectionsStore.ts',
      'src/utils/scoreImporters.ts',
      'src/components/ExerciseRunner.tsx',
    ];
    for (const rel of modularizedFiles) {
      const lineCount = fs.readFileSync(path.join(ROOT, rel), 'utf8').split(/\r?\n/).length;
      assert.ok(lineCount <= 1000, `${rel} should stay <= 1000 lines after modularization (got ${lineCount})`);
    }
  });

  test('F-07: Chunk-load recovery reloads once within cooldown window and clears guard on success', async () => {
    clearLocalDiagnostics();
    assert.equal(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: /assets/Foo.js')), true);
    assert.equal(isChunkLoadError(new Error('Regular logic error')), false);

    const sess = createMockStorage();
    let reloadCount = 0;
    let nowMs = 1_000_000;

    // First chunk failure triggers bounded reload (and stays pending while reloading)
    let firstSettled = false;
    const firstAttempt = loadWithChunkRetry(
      async () => {
        throw new TypeError('Failed to fetch dynamically imported module');
      },
      {
        storage: sess,
        reload: () => {
          reloadCount += 1;
        },
        now: () => nowMs,
      }
    ).finally(() => {
      firstSettled = true;
    });
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(firstSettled, false);
    assert.equal(reloadCount, 1);
    assert.equal(sess.getItem(CHUNK_RELOAD_GUARD_KEY), String(nowMs));
    void firstAttempt;

    // Second chunk failure inside 15s cooldown rethrows to ErrorBoundary instead of reload-looping
    nowMs += 2_000;
    await assert.rejects(
      () =>
        loadWithChunkRetry(
          async () => {
            throw new TypeError('Failed to fetch dynamically imported module');
          },
          {
            storage: sess,
            reload: () => {
              reloadCount += 1;
            },
            now: () => nowMs,
          }
        ),
      /dynamically imported module/i
    );
    assert.equal(reloadCount, 1);

    // Successful load clears guard
    const okMod = await loadWithChunkRetry(async () => ({ ok: true }), {
      storage: sess,
      now: () => nowMs,
    });
    assert.equal(okMod.ok, true);
    assert.equal(sess.getItem(CHUNK_RELOAD_GUARD_KEY), null);
  });

  test('F-09: Local diagnostics caps at 100 entries, sanitizes text, and never calls console.error', () => {
    clearLocalDiagnostics();
    const originalConsoleError = console.error;
    let errorCalls = 0;
    console.error = () => {
      errorCalls += 1;
    };

    try {
      const snap0 = getLocalDiagnostics();
      assert.equal(getLocalDiagnostics(), snap0);

      for (let i = 0; i < 115; i += 1) {
        recordLocalDiagnostic({
          kind: 'audio',
          location: 'testSuite\nline2',
          message: `Diagnostic #${i}\r\n\tdetails`,
        });
      }

      const snap1 = getLocalDiagnostics();
      assert.equal(snap1.length, 100);
      assert.equal(snap1[0].message, 'Diagnostic #15 details');
      assert.equal(snap1[0].location, 'testSuite line2');
      assert.equal(snap1[99].message, 'Diagnostic #114 details');

      const exported = JSON.parse(exportLocalDiagnosticsJson()) as {
        entryCount: number;
        entries: Array<{ message: string }>;
      };
      assert.equal(exported.entryCount, 100);
      assert.equal(exported.entries.length, 100);
      assert.equal(errorCalls, 0);

      clearLocalDiagnostics();
      assert.equal(getLocalDiagnostics().length, 0);
    } finally {
      console.error = originalConsoleError;
      clearLocalDiagnostics();
    }
  });
});
