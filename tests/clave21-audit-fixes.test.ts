import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { zipSync } from 'fflate';
import {
  exportClavePack,
  importClavePack,
  resolveNonCollidingClavePackImport,
  safeSampleFileName,
} from '../src/audio/clavePack.ts';
import { resetSampleBlobDbForTests, getSampleBlob, putSampleBlob, listStoredSampleBlobIds } from '../src/audio/sampleBlobStore.ts';
import {
  MAX_CLAVEPACK_METADATA_BYTES,
  type CustomInstrument,
  type SampleAssetRecord,
} from '../src/audio/sampleInstrumentTypes.ts';
import { computeSha256Hex, createMinimalWavBytes } from '../src/audio/sampleValidator.ts';
import { PolyphonicCounterpointExerciseView } from '../src/components/PolyphonicCounterpointExerciseView.tsx';
import { TwoHandExerciseView } from '../src/components/TwoHandExerciseView.tsx';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';
import { deleteCustomPieceWithActiveFallback } from '../src/hooks/useAppPersistence.ts';
import { MetricsDashboard } from '../src/components/MetricsDashboard.tsx';
import {
  evaluatePolyphonicCounterpointPerformance,
  evaluateTwoHandPerformance,
} from '../src/learning/exercise/exerciseEvaluator.ts';
import type {
  GeneratedExercise,
  PolyphonicCounterpointAnswerPayload,
  TwoHandCoordinationAnswerPayload,
} from '../src/learning/exercise/exerciseTypes.ts';
import { defaultExerciseRegistry } from '../src/learning/exercise/exerciseRegistry.ts';
import {
  POLYPHONIC_COUNTERPOINT_GENERATOR_ID,
  TWO_HAND_COORDINATION_GENERATOR_ID,
  createDefaultGeneratorConfig,
} from '../src/learning/exercise/generators/index.ts';
import { MultiSourceNoteTracker } from '../src/midi/activeNotesCore.ts';
import { MidiInputTracker, parseMidiMessage } from '../src/midi/midiEventNormalizer.ts';
import {
  exportProgressJson,
  importProgressBackupAndSyncBlobs,
  loadActivePieceId,
  loadCustomPieces,
  saveActivePieceId,
  saveCustomPiece,
} from '../src/storage/progressStore.ts';
import {
  createBlankCustomInstrument,
  createEmptySampleLibraryState,
  createSampleZoneFromAsset,
  loadSampleLibraryState,
  saveSampleLibraryState,
} from '../src/storage/sampleLibraryStore.ts';
import type { NoteAttempt, Piece } from '../src/types/music.ts';

class MockStorage implements Storage {
  private store = new Map<string, string>();
  failOnKey: string | null = null;
  get length(): number {
    return this.store.size;
  }
  clear(): void {
    this.store.clear();
  }
  getItem(key: string): string | null {
    return this.store.has(key) ? (this.store.get(key) ?? null) : null;
  }
  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  setItem(key: string, value: string): void {
    if (this.failOnKey && key === this.failOnKey) {
      const err = new Error('Simulated QuotaExceededError');
      err.name = 'QuotaExceededError';
      throw err;
    }
    this.store.set(key, String(value));
  }
}

function makeCustomPiece(id: string): Piece {
  return {
    id,
    title: `Custom ${id}`,
    composer: 'Test Composer',
    category: 'custom',
    difficulty: 'Foundational',
    keySignature: 'C Major',
    sharpsOrFlats: 0,
    timeSignature: [4, 4],
    defaultTempo: 80,
    totalBeats: 4,
    notes: [
      { id: `${id}-n1`, midi: 60, startBeat: 0, durationBeats: 1, hand: 'right' },
    ],
    description: 'Regression test piece',
  };
}

async function makeSampleRecord(id: string, name: string, bytes: Uint8Array): Promise<SampleAssetRecord> {
  const now = '2026-12-01T00:00:00.000Z';
  return {
    id,
    name,
    fileName: `${name}.wav`,
    extension: 'wav',
    mimeType: 'audio/wav',
    sizeBytes: bytes.byteLength,
    durationSec: 0.15,
    sampleRate: 22050,
    channels: 1,
    detectedRootMidi: 60,
    category: 'piano',
    tags: ['test'],
    favorite: false,
    license: 'CC0-1.0',
    sourceAttribution: 'Audit Test',
    sha256: await computeSha256Hex(bytes),
    createdAt: now,
    updatedAt: now,
  };
}

let mockStorage: MockStorage;

beforeEach(() => {
  mockStorage = new MockStorage();
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  resetSampleBlobDbForTests();
});

afterEach(() => {
  resetSampleBlobDbForTests();
  delete (globalThis as { localStorage?: Storage }).localStorage;
});

describe('Clave Audit Remediation (CL-001..CL-017)', () => {
  it('CL-001: deleting the active custom piece persists fallback activePieceId in localStorage', () => {
    const custom = makeCustomPiece('custom-active-1');
    saveCustomPiece(custom);
    saveActivePieceId(custom.id);
    assert.equal(loadActivePieceId(), custom.id);

    const res = deleteCustomPieceWithActiveFallback(custom.id, custom.id, BUILTIN_REPERTOIRE[0].id);
    assert.equal(res.nextActivePieceId, BUILTIN_REPERTOIRE[0].id);
    assert.equal(loadCustomPieces().length, 0);
    assert.equal(loadActivePieceId(), BUILTIN_REPERTOIRE[0].id);
  });

  it('CL-002 & CL-003: Replace backup prunes orphaned sample blobs only after commit, preserves them on rollback, and UI discloses JSON metadata-only scope', async () => {
    const emptyLib = createEmptySampleLibraryState();
    const keepRecord = await makeSampleRecord('smp-keep', 'Keep', new Uint8Array([1, 2, 3, 4]));
    const orphanRecord = await makeSampleRecord('smp-orphan', 'Orphan', new Uint8Array([5, 6, 7, 8]));
    const libA = {
      ...emptyLib,
      samples: [keepRecord, orphanRecord],
      instruments: [],
    };
    saveSampleLibraryState(libA);
    const keepOnlyJson = JSON.stringify({
      ...JSON.parse(exportProgressJson()),
      sampleLibrary: {
        ...libA,
        samples: [keepRecord],
      },
    });

    await putSampleBlob('smp-keep', new Uint8Array([1, 2, 3, 4]));
    await putSampleBlob('smp-orphan', new Uint8Array([5, 6, 7, 8]));

    // Rollback case: quota failure during Replace must NOT delete smp-orphan blob
    mockStorage.failOnKey = 'clave_sample_library_v1';
    await assert.rejects(
      () => importProgressBackupAndSyncBlobs(keepOnlyJson, { mode: 'replace' }),
      /quota exceeded/i
    );
    mockStorage.failOnKey = null;
    assert.notEqual(await getSampleBlob('smp-orphan'), null);
    assert.equal(loadSampleLibraryState().samples.length, 2);

    // Commit case: successful Replace keeps smp-keep and deletes smp-orphan
    await importProgressBackupAndSyncBlobs(keepOnlyJson, { mode: 'replace' });
    assert.notEqual(await getSampleBlob('smp-keep'), null);
    assert.equal(await getSampleBlob('smp-orphan'), null);
    assert.deepEqual(await listStoredSampleBlobIds(), ['smp-keep']);

    // UI disclosure check
    const html = renderToStaticMarkup(
      React.createElement(MetricsDashboard, {
        sessions: [],
        onImportBackup: async () => {},
        onClearHistory: () => {},
      })
    );
    assert.match(html, /sample-library metadata \(not binary audio files\)/i);
    assert.match(html, /\.clavepack/i);
  });

  it('CL-004: technical audit doc is archived out of public/', () => {
    assert.equal(
      fs.existsSync(path.resolve('public/assets/aistudio/Clave_Technical_Audit_English_4102a2c4.md')),
      false
    );
    assert.equal(
      fs.existsSync(path.resolve('docs/Clave_Technical_Audit_English_4102a2c4.md')),
      true
    );
  });

  it('CL-005: two-hand evaluator marks unassessed hands as null and incomplete rather than 100%', () => {
    const cfg = createDefaultGeneratorConfig({
      skillId: 'two-hand-melody-accompaniment',
      seed: 105,
      difficulty: 2,
    });
    assert.ok(cfg);
    assert.equal(cfg!.generatorId, TWO_HAND_COORDINATION_GENERATOR_ID);
    const gen = defaultExerciseRegistry.generate(cfg!);
    assert.equal(gen.ok, true);
    if (!gen.ok) return;
    const exercise = gen.exercise;
    const payload = exercise.answerPayload as TwoHandCoordinationAnswerPayload;

    const rightHandOnlyAttempts: NoteAttempt[] = payload.rightHandNotes.map((n, idx) => ({
      noteId: n.id,
      expectedMidi: n.midi,
      playedMidi: n.midi,
      timingOffsetMs: 0,
      judgment: 'perfect',
      timestamp: 1000 + idx * 500,
    }));

    const outcome = evaluateTwoHandPerformance({
      exercise,
      attempts: rightHandOnlyAttempts,
      maxStreak: rightHandOnlyAttempts.length,
      durationSec: 4,
    });

    assert.equal(outcome.rightHandAssessed, true);
    assert.equal(outcome.leftHandAssessed, false);
    assert.equal(outcome.rightHandAccuracy, 1);
    assert.equal(outcome.leftHandAccuracy, null);
    assert.equal(outcome.correct, false);
    assert.match(outcome.feedback, /Left hand was not assessed/i);

    const html = renderToStaticMarkup(
      React.createElement(TwoHandExerciseView, {
        exercise,
        payload,
        sustainActive: false,
        onSustainToggle: () => {},
        onTriggerNoteOn: () => {},
        onTriggerNoteOff: () => {},
        registerPracticeNoteHandler: () => {},
        completedOutcome: outcome,
        onDetailedSequenceComplete: () => {},
        onSessionComplete: () => {},
        onOpenLibrary: () => {},
      })
    );
    assert.match(html, /Right Hand:\s*100%/);
    assert.match(html, /Left Hand:\s*Not assessed/);
  });

  it('CL-007: counterpoint evaluator marks missing independent onsets as Not assessed instead of 100%', () => {
    const cfg = createDefaultGeneratorConfig({
      skillId: 'two-hand-polyphonic-counterpoint',
      seed: 207,
      difficulty: 2,
    });
    assert.ok(cfg);
    assert.equal(cfg!.generatorId, POLYPHONIC_COUNTERPOINT_GENERATOR_ID);
    const gen = defaultExerciseRegistry.generate(cfg!);
    assert.equal(gen.ok, true);
    if (!gen.ok) return;
    const baseExercise = gen.exercise;
    const basePayload = baseExercise.answerPayload as PolyphonicCounterpointAnswerPayload;

    // Synthesize a strictly simultaneous-onset payload (0 independent onsets) to test unassessed independence
    const upperVoice = {
      ...basePayload.voices[0],
      entryBeat: 0,
      notes: basePayload.voices[0].notes.slice(0, 2).map((n, i) => ({
        ...n,
        id: `cp-u-${i}`,
        startBeat: i * 2,
      })),
    };
    const lowerVoice = {
      ...basePayload.voices[1],
      entryBeat: 0,
      notes: basePayload.voices[1].notes.slice(0, 2).map((n, i) => ({
        ...n,
        id: `cp-l-${i}`,
        startBeat: i * 2,
      })),
    };
    const simultaneousPayload: PolyphonicCounterpointAnswerPayload = {
      ...basePayload,
      independentOnsetCount: 0,
      voices: [upperVoice, lowerVoice],
    };
    const exercise: GeneratedExercise = {
      ...baseExercise,
      answerPayload: simultaneousPayload,
    };

    const attempts: NoteAttempt[] = [
      ...upperVoice.notes.map((n, idx) => ({
        noteId: n.id,
        expectedMidi: n.midi,
        playedMidi: n.midi,
        timingOffsetMs: 0,
        judgment: 'perfect' as const,
        timestamp: 1000 + idx * 500,
      })),
      ...lowerVoice.notes.map((n, idx) => ({
        noteId: n.id,
        expectedMidi: n.midi,
        playedMidi: n.midi,
        timingOffsetMs: 0,
        judgment: 'perfect' as const,
        timestamp: 1000 + idx * 500,
      })),
    ];

    const outcome = evaluatePolyphonicCounterpointPerformance({
      exercise,
      attempts,
      maxStreak: 4,
      durationSec: 4,
    });

    assert.equal(outcome.rhythmicIndependenceAssessed, false);
    assert.equal(outcome.rhythmicIndependenceScore, null);

    const html = renderToStaticMarkup(
      React.createElement(PolyphonicCounterpointExerciseView, {
        exercise,
        payload: simultaneousPayload,
        sustainActive: false,
        onSustainToggle: () => {},
        onTriggerNoteOn: () => {},
        onTriggerNoteOff: () => {},
        registerPracticeNoteHandler: () => {},
        completedOutcome: outcome,
        onDetailedSequenceComplete: () => {},
        onSessionComplete: () => {},
        onOpenLibrary: () => {},
      })
    );
    assert.match(html, /Independence:\s*Not assessed/);
  });

  it('CL-009: importClavePack enforces total uncompressed and metadata size caps', async () => {
    const enc = new TextEncoder();
    const oversizedMetadata = new Uint8Array(MAX_CLAVEPACK_METADATA_BYTES + 1024);
    oversizedMetadata.fill(0x20);
    const metaBombZip = zipSync(
      {
        'manifest.json': oversizedMetadata,
        'mapping.json': enc.encode('{}'),
      },
      { level: 9 }
    );
    await assert.rejects(() => importClavePack(metaBombZip), /metadata exceeds/i);

    // Total uncompressed bomb (> 100 MB across compressed 10 MB zero chunks, well under 64 MB archive limit)
    const tenMbChunk = new Uint8Array(10 * 1024 * 1024);
    const entries: Record<string, Uint8Array> = {
      'manifest.json': enc.encode('{"format":"clavepack","version":1,"files":[]}'),
      'mapping.json': enc.encode('{"instrument":{"zones":[]},"samples":[]}'),
    };
    for (let i = 0; i < 11; i++) {
      entries[`samples/chunk_${i}.wav`] = tenMbChunk;
    }
    const zipBomb = zipSync(entries, { level: 9 });
    await assert.rejects(() => importClavePack(zipBomb), /uncompressed payload exceeds/i);
  });

  it('CL-010: safeSampleFileName distinguishes sanitization-colliding sample IDs and archive rejects duplicate manifest paths', async () => {
    const wavA = createMinimalWavBytes({ durationSec: 0.12, sampleRate: 22050, frequencyHz: 261.63 });
    const wavB = createMinimalWavBytes({ durationSec: 0.12, sampleRate: 22050, frequencyHz: 392.0 });
    const smpA = await makeSampleRecord('kick/one', 'Kick Slash', wavA);
    const smpB = await makeSampleRecord('kick_one', 'Kick Underscore', wavB);

    assert.notEqual(safeSampleFileName(smpA), safeSampleFileName(smpB));

    const inst: CustomInstrument = {
      ...createBlankCustomInstrument('Collision Safe Kit'),
      zones: [
        createSampleZoneFromAsset(smpA, { id: 'z-a', lowMidi: 48, highMidi: 59 }),
        createSampleZoneFromAsset(smpB, { id: 'z-b', lowMidi: 60, highMidi: 72 }),
      ],
    };
    const { archiveBytes } = await exportClavePack({
      instrument: inst,
      samples: [smpA, smpB],
      sampleBytesById: new Map([
        [smpA.id, wavA],
        [smpB.id, wavB],
      ]),
    });
    const verified = await importClavePack(archiveBytes);
    assert.deepEqual(verified.sampleBytesById.get('kick/one'), wavA);
    assert.deepEqual(verified.sampleBytesById.get('kick_one'), wavB);

    // Duplicate manifest.files path is rejected
    const pathA = `samples/${safeSampleFileName(smpA)}`;
    const shaA = await computeSha256Hex(wavA);
    const enc = new TextEncoder();
    const dupManifestZip = zipSync({
      'manifest.json': enc.encode(
        JSON.stringify({
          format: 'clavepack',
          version: 1,
          name: 'Dup Manifest',
          author: 'Test',
          license: 'CC0-1.0',
          sourceAttribution: '',
          createdAt: '2026-12-01T00:00:00.000Z',
          files: [
            { path: pathA, sha256: shaA, sizeBytes: wavA.byteLength, mimeType: 'audio/wav' },
            { path: pathA, sha256: shaA, sizeBytes: wavA.byteLength, mimeType: 'audio/wav' },
          ],
        })
      ),
      'mapping.json': enc.encode(JSON.stringify({ instrument: { ...inst, zones: [inst.zones[0]] }, samples: [smpA] })),
      [pathA]: wavA,
    });
    await assert.rejects(() => importClavePack(dupManifestZip), /duplicate file path/i);
  });

  it('CL-011 & CL-012: resolveNonCollidingClavePackImport avoids overwriting existing sample IDs, and importClavePack rejects missing zone sampleId', async () => {
    const wavA = createMinimalWavBytes({ durationSec: 0.12, sampleRate: 22050, frequencyHz: 440 });
    const smpShared = await makeSampleRecord('smp_shared', 'Shared Sample', wavA);
    const inst: CustomInstrument = {
      ...createBlankCustomInstrument('Shared Kit'),
      id: 'inst_shared',
      zones: [createSampleZoneFromAsset(smpShared, { id: 'z_shared', lowMidi: 21, highMidi: 108 })],
    };

    const { archiveBytes } = await exportClavePack({
      instrument: inst,
      samples: [smpShared],
      sampleBytesById: new Map([[smpShared.id, wavA]]),
    });
    const verified = await importClavePack(archiveBytes);

    const remapped = resolveNonCollidingClavePackImport(
      verified,
      new Set(['smp_shared']),
      new Set(['inst_shared'])
    );
    assert.notEqual(remapped.instrument.id, 'inst_shared');
    assert.notEqual(remapped.samples[0].id, 'smp_shared');
    assert.equal(remapped.instrument.zones[0].sampleId, remapped.samples[0].id);
    assert.equal(remapped.sampleBytesById.has('smp_shared'), false);
    assert.deepEqual(remapped.sampleBytesById.get(remapped.samples[0].id), wavA);

    // CL-012: valid sample entry + dangling zone.sampleId must be rejected
    const pathShared = `samples/${safeSampleFileName(smpShared)}`;
    const shaShared = await computeSha256Hex(wavA);
    const enc = new TextEncoder();
    const brokenZoneInst: CustomInstrument = {
      ...inst,
      zones: [createSampleZoneFromAsset({ ...smpShared, id: 'missing-sample-id' }, { id: 'z_broken' })],
    };
    const brokenZoneZip = zipSync({
      'manifest.json': enc.encode(
        JSON.stringify({
          format: 'clavepack',
          version: 1,
          name: 'Broken Zone',
          author: 'Test',
          license: 'CC0-1.0',
          sourceAttribution: '',
          createdAt: '2026-12-01T00:00:00.000Z',
          files: [{ path: pathShared, sha256: shaShared, sizeBytes: wavA.byteLength, mimeType: 'audio/wav' }],
        })
      ),
      'mapping.json': enc.encode(JSON.stringify({ instrument: brokenZoneInst, samples: [smpShared] })),
      [pathShared]: wavA,
    });
    await assert.rejects(() => importClavePack(brokenZoneZip), /references missing sample/i);
  });

  it('CL-013, CL-015, CL-016, CL-017: MIDI channel-scoped CC64 sustain, CC121 Reset Controllers, CC120/123 All Notes Off, and strict channel Note Off matching', () => {
    // Parse CC121
    assert.deepEqual(parseMidiMessage([0xb2, 121, 0]), { type: 'resetcontrollers', channel: 2 });

    const tracker = new MidiInputTracker(64);

    // CL-016 & CL-013: sustain across channels on same device + channel-scoped CC121 reset
    const sCh0On = tracker.handleMessage('kb-1', [0xb0, 64, 127], 'all', 100);
    assert.equal(sCh0On.sustainChange, true);
    assert.equal(tracker.isSustainActive(), true);

    const sCh1On = tracker.handleMessage('kb-1', [0xb1, 64, 127], 'all', 110);
    assert.equal(sCh1On.sustainChange, null);
    assert.equal(tracker.isSustainActive(), true);

    // Releasing channel 0 keeps aggregate sustain true while channel 1 remains active
    const sCh0Off = tracker.handleMessage('kb-1', [0xb0, 64, 0], 'all', 120);
    assert.equal(sCh0Off.sustainChange, null);
    assert.equal(tracker.isSustainActive(), true);

    // CC121 on channel 0 must not clear channel 1 sustain
    const resetCh0 = tracker.handleMessage('kb-1', [0xb0, 121, 0], 'all', 130);
    assert.equal(resetCh0.sustainChange, null);
    assert.equal(tracker.isSustainActive(), true);

    // CC121 on channel 1 clears channel 1 sustain and emits sustainChange=false
    const resetCh1 = tracker.handleMessage('kb-1', [0xb1, 121, 0], 'all', 140);
    assert.equal(resetCh1.sustainChange, false);
    assert.equal(tracker.isSustainActive(), false);

    // CL-017: Note Off on channel 5 must NOT silence Note On held on channel 0
    tracker.handleMessage('kb-1', [0x90, 60, 100], 'all', 200);
    const wrongChannelOff = tracker.handleMessage('kb-1', [0x85, 60, 0], 'all', 210);
    assert.equal(wrongChannelOff.accepted, false);
    assert.deepEqual(wrongChannelOff.noteOffs, []);
    assert.equal(tracker.getHeldNotes().has(60), true);

    // CL-015: CC120 / CC123 All Notes Off only releases notes on that channel
    tracker.handleMessage('kb-1', [0x91, 60, 90], 'all', 220); // C4 also held on channel 1
    tracker.handleMessage('kb-1', [0x91, 64, 90], 'all', 225); // E4 on channel 1
    const allNotesOffCh0 = tracker.handleMessage('kb-1', [0xb0, 123, 0], 'all', 230);
    // C4 is still held on ch 1, so global noteOffs is empty; ch 1 keeps C4 & E4
    assert.deepEqual(allNotesOffCh0.noteOffs, []);
    assert.deepEqual(
      tracker.getActiveNotesDetail().map((d) => `${d.channel}:${d.midi}`),
      ['1:60', '1:64']
    );

    const allNotesOffCh1 = tracker.handleMessage('kb-1', [0xb1, 120, 0], 'all', 240);
    assert.deepEqual(allNotesOffCh1.noteOffs.sort((a, b) => a - b), [60, 64]);
    assert.equal(tracker.getActiveNoteCount(), 0);
  });

  it('CL-014: MultiSourceNoteTracker prevents one input source release from silencing another active source', () => {
    const tracker = new MultiSourceNoteTracker();

    const first = tracker.noteOn(60, 'midi');
    assert.equal(first.becameVisible, true);
    assert.equal(first.sourceCount, 1);

    const second = tracker.noteOn(60, 'qwerty');
    assert.equal(second.becameVisible, false);
    assert.equal(second.sourceCount, 2);

    // Releasing qwerty while MIDI holds C4 keeps both audio and highlight alive
    const releaseQwerty = tracker.noteOff(60, 'qwerty');
    assert.equal(releaseQwerty.becameHidden, false);
    assert.equal(releaseQwerty.shouldStopAudio, false);
    assert.equal(tracker.getSnapshot().has(60), true);

    // Releasing final source (MIDI) stops audio and clears highlight
    const releaseMidi = tracker.noteOff(60, 'midi');
    assert.equal(releaseMidi.becameHidden, true);
    assert.equal(releaseMidi.shouldStopAudio, true);
    assert.equal(tracker.getSnapshot().has(60), false);

    // Source cleanup only releases pitches held exclusively by that source
    tracker.noteOn(64, 'midi');
    tracker.noteOn(64, 'mouse');
    tracker.noteOn(67, 'mouse');
    const releasedOnBlur = tracker.clearSource('mouse');
    assert.deepEqual(releasedOnBlur, [67]);
    assert.equal(tracker.getSnapshot().has(64), true);
    assert.equal(tracker.getSnapshot().has(67), false);
  });
});

