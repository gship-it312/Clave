import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  exportProgressJson,
  importProgressJson,
} from '../src/storage/backup';
import {
  TEACHER_WORKSPACE_KEY,
  UI_ACCESSIBILITY_KEY,
} from '../src/storage/storageKeys';
import {
  loadTeacherWorkspace,
  normalizeTeacherWorkspace,
  saveTeacherWorkspace,
} from '../src/storage/teacherWorkspaceStore';
import {
  loadUiAccessibilityPrefs,
  saveUiAccessibilityPrefs,
} from '../src/storage/uiPreferencesStore';
import {
  addAssignment,
  addGroup,
  addMeasureNoteComment,
  createEmptyTeacherWorkspace,
  type TeacherWorkspaceState,
} from '../src/teacher';
import {
  calibrateNoiseFloor,
  estimateMonophonicPitch,
} from '../src/audioAnalysis';

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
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
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  return { store, mockStorage };
}

describe('CLAVE v33 Remediation: STORAGE-001/002/003 & AUDIO-001', () => {
  it('STORAGE-001: exports and restores uiAccessibility and teacherWorkspace inside backup without losing data', () => {
    const { store } = installMemoryLocalStorage();

    saveUiAccessibilityPrefs({
      schemaVersion: 1,
      locale: 'de',
      textScalePercent: 125,
      highContrast: true,
      nonColorSymbols: true,
      tactileFeedback: false,
    });

    let ws: TeacherWorkspaceState = { ...createEmptyTeacherWorkspace(), activeRole: 'teacher' };
    ws = addGroup(ws, { name: 'Conservatory Group' });
    ws = addAssignment(ws, { title: 'Scales', targetSkillIds: ['scales-major'] });
    ws = addMeasureNoteComment(ws, {
      authorName: 'Prof',
      targetPieceId: 'piece-1',
      measureNumber: 5,
      noteId: 'n-2',
      body: 'Smooth legato.',
    });
    assert.equal(saveTeacherWorkspace(ws), true);

    const backupJson = exportProgressJson();
    const parsed = JSON.parse(backupJson) as Record<string, unknown>;
    assert.ok(parsed.uiAccessibility);
    assert.ok(parsed.teacherWorkspace);

    // Wipe and restore
    store.clear();
    assert.equal(loadUiAccessibilityPrefs().locale, 'en');
    assert.equal(loadTeacherWorkspace().groups.length, 0);

    importProgressJson(backupJson, { mode: 'replace' });
    const restoredUi = loadUiAccessibilityPrefs();
    assert.equal(restoredUi.locale, 'de');
    assert.equal(restoredUi.textScalePercent, 125);
    assert.equal(restoredUi.highContrast, true);

    const restoredWs = loadTeacherWorkspace();
    assert.equal(restoredWs.groups.length, 1);
    assert.equal(restoredWs.groups[0].name, 'Conservatory Group');
    assert.equal(restoredWs.assignments.length, 1);
    assert.equal(restoredWs.comments[0].measureNumber, 5);

    // Reject invalid backup shapes without corrupting existing data
    assert.throws(() =>
      importProgressJson(JSON.stringify({ version: 3, sessions: [], uiAccessibility: 'bad' }), {
        mode: 'replace',
      })
    );
    assert.throws(() =>
      importProgressJson(JSON.stringify({ version: 3, sessions: [], teacherWorkspace: { schemaVersion: 99 } }), {
        mode: 'replace',
      })
    );
    assert.equal(loadUiAccessibilityPrefs().locale, 'de');
    assert.equal(loadTeacherWorkspace().groups.length, 1);
  });

  it('STORAGE-003: sanitizes malformed teacher workspace items and quarantines corrupt raw JSON', () => {
    const { store } = installMemoryLocalStorage();
    const corruptRaw = '{not-valid-json';
    store.set(TEACHER_WORKSPACE_KEY, corruptRaw);

    const recovered = loadTeacherWorkspace();
    assert.equal(recovered.activeRole, 'student');
    assert.equal(store.get(`${TEACHER_WORKSPACE_KEY}__corrupt`), corruptRaw);

    const sanitized = normalizeTeacherWorkspace({
      schemaVersion: 1,
      activeRole: 'super-admin-invalid',
      groups: [null, { id: '', name: 'missing-id' }, { id: 'g1', name: 'Valid Group', studentIds: ['s1', 42] }],
      assignments: [{ id: 'a1', title: 'Drill', status: 'bogus-status', studentIds: ['s1'] }],
      comments: [{ id: 'c1', body: '   ', measureNumber: -4 }, { id: 'c2', body: 'Check beat 2', measureNumber: -3 }],
    });
    assert.equal(sanitized.activeRole, 'student');
    assert.equal(sanitized.groups.length, 1);
    assert.equal(sanitized.groups[0].studentIds.length, 1);
    assert.equal(sanitized.assignments[0].status, 'assigned');
    assert.equal(sanitized.comments.length, 1);
    assert.equal(sanitized.comments[0].measureNumber, 1);
  });

  it('STORAGE-002: reports write failure and preserves existing data on quota error during backup replace', () => {
    const { store, mockStorage } = installMemoryLocalStorage();
    saveUiAccessibilityPrefs({
      schemaVersion: 1,
      locale: 'fr',
      textScalePercent: 112,
      highContrast: false,
      nonColorSymbols: true,
      tactileFeedback: false,
    });
    const backup = exportProgressJson();

    const originalSetItem = mockStorage.setItem.bind(mockStorage);
    let failOnTeacher = true;
    mockStorage.setItem = (k: string, v: string) => {
      if (failOnTeacher && k === TEACHER_WORKSPACE_KEY) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      originalSetItem(k, v);
    };

    const incoming = JSON.parse(backup) as Record<string, unknown>;
    incoming.uiAccessibility = {
      schemaVersion: 1,
      locale: 'es',
      textScalePercent: 100,
      highContrast: false,
      nonColorSymbols: true,
      tactileFeedback: false,
    };
    incoming.teacherWorkspace = {
      ...createEmptyTeacherWorkspace(),
      activeRole: 'teacher',
    };

    assert.throws(() => importProgressJson(JSON.stringify(incoming), { mode: 'replace' }), /quota/i);
    failOnTeacher = false;

    // Rolled back cleanly to original French 112% prefs
    const after = JSON.parse(store.get(UI_ACCESSIBILITY_KEY)!) as { locale: string; textScalePercent: number };
    assert.equal(after.locale, 'fr');
    assert.equal(after.textScalePercent, 112);
  });

  it('AUDIO-001: refuses to report exact single-note pitch for a dense polyphonic piano-like chord', () => {
    const sampleRate = 44100;
    const len = 4096;
    const chord = new Float32Array(len);
    // Dense 4-note chord with inharmonic/detuned partials (C4, Eb4, F#4, Bb4)
    const freqs = [261.63, 311.13, 369.99, 466.16, 554.37];
    for (let i = 0; i < len; i++) {
      let s = 0;
      for (const f of freqs) {
        s += Math.sin((2 * Math.PI * f * i) / sampleRate) * 0.14;
      }
      chord[i] = s;
    }
    const cal = calibrateNoiseFloor([new Float32Array(1024).fill(0.001)], sampleRate);
    const est = estimateMonophonicPitch(chord, sampleRate, { calibration: cal });
    assert.equal(est.reliable, false);
    assert.equal(est.midiNote, null);
    assert.equal(est.centsDeviation, null);
    assert.ok(est.quality === 'polyphonic-suspect' || est.quality === 'noisy');
  });

  it('STORAGE-001 (P2 regression): accepts uiAccessibility-only and teacherWorkspace-only backups', () => {
    installMemoryLocalStorage();

    importProgressJson(
      JSON.stringify({
        version: 3,
        uiAccessibility: {
          schemaVersion: 1,
          locale: 'es',
          textScalePercent: 112,
          highContrast: true,
          nonColorSymbols: true,
          tactileFeedback: false,
        },
      }),
      { mode: 'merge' }
    );
    assert.equal(loadUiAccessibilityPrefs().locale, 'es');
    assert.equal(loadUiAccessibilityPrefs().highContrast, true);

    let ws: TeacherWorkspaceState = { ...createEmptyTeacherWorkspace(), activeRole: 'teacher' };
    ws = addGroup(ws, { name: 'Solo Studio' });
    importProgressJson(JSON.stringify({ version: 3, teacherWorkspace: ws }), { mode: 'merge' });
    assert.equal(loadTeacherWorkspace().groups.length, 1);
    assert.equal(loadTeacherWorkspace().groups[0].name, 'Solo Studio');
  });
});
