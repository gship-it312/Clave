import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';
import { evaluateWaitStepInput } from '../src/engine/practiceEngine.ts';
import {
  evaluateKeyboardFindingInput,
  evaluateNoteRecognitionAnswer,
  summarizeSequencePerformanceExercise,
} from '../src/learning/exercise/exerciseEvaluator.ts';
import {
  defaultExerciseRegistry,
  exerciseToPracticeInput,
  recordRecentFingerprint,
} from '../src/learning/exercise/exerciseRegistry.ts';
import { ExerciseGeneratorConfig } from '../src/learning/exercise/exerciseTypes.ts';
import { validateGeneratedExercise } from '../src/learning/exercise/exerciseValidator.ts';
import {
  KEYBOARD_FINDING_GENERATOR_ID,
  NOTE_RECOGNITION_GENERATOR_ID,
  NOTE_SEQUENCE_GENERATOR_ID,
  createDefaultGeneratorConfig,
} from '../src/learning/exercise/generators/index.ts';
import { MidiInputTracker } from '../src/midi/midiEventNormalizer.ts';
import { getStaffDiatonicInfo, isBlackKey, midiToNoteName } from '../src/utils/musicTheory.ts';

function collectLearningFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...collectLearningFiles(full));
    else if (/\.(ts|tsx)$/.test(entry.name)) results.push(full);
  }
  return results;
}

describe('Learning Phase 3: Note Recognition, Keyboard Finding & Note Sequence Generators', () => {
  test('all Phase 3 modules stay free of React imports and unseeded Math.random calls', () => {
    const files = collectLearningFiles(path.resolve(process.cwd(), 'src/learning'));
    assert.ok(files.length >= 10);
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      assert.equal(/Math\.random\s*\(/.test(content), false, `Found Math.random in ${file}`);
      assert.equal(/from\s+['"]react['"]/.test(content), false, `Found React import in ${file}`);
    }
  });

  test('Note Recognition generator invariants across clefs, ledger lines, accidentals, and seeds', () => {
    const configs: ExerciseGeneratorConfig[] = [
      {
        generatorId: NOTE_RECOGNITION_GENERATOR_ID,
        exerciseType: 'staff-note-identification',
        targetSkillIds: ['treble-clef-lines-spaces'],
        difficulty: 1,
        seed: 1,
        constraints: {
          clef: 'treble',
          minMidi: 60,
          maxMidi: 79,
          allowAccidentals: false,
          allowLedgerLines: false,
          tempoBpm: 72,
          timeSignature: [4, 4],
          bars: 1,
          hand: 'right',
          hintAvailable: true,
          choiceCount: 4,
        },
      },
      {
        generatorId: NOTE_RECOGNITION_GENERATOR_ID,
        exerciseType: 'staff-note-identification',
        targetSkillIds: ['bass-clef-lines-spaces'],
        difficulty: 2,
        seed: 1,
        constraints: {
          clef: 'bass',
          minMidi: 40,
          maxMidi: 60,
          allowAccidentals: false,
          allowLedgerLines: true,
          tempoBpm: 72,
          timeSignature: [4, 4],
          bars: 1,
          hand: 'left',
          hintAvailable: true,
          choiceCount: 4,
        },
      },
      {
        generatorId: NOTE_RECOGNITION_GENERATOR_ID,
        exerciseType: 'staff-note-identification',
        targetSkillIds: ['accidentals-sharps-flats'],
        difficulty: 3,
        seed: 1,
        constraints: {
          clef: 'treble',
          minMidi: 60,
          maxMidi: 76,
          allowAccidentals: true,
          allowLedgerLines: true,
          tempoBpm: 72,
          timeSignature: [4, 4],
          bars: 1,
          hand: 'right',
          hintAvailable: true,
          choiceCount: 5,
        },
      },
    ];

    const distinctPrompts = new Set<number>();
    const seenVariants = new Set<string>();

    for (const cfg of configs) {
      for (let seed = 1; seed <= 30; seed++) {
        const res = defaultExerciseRegistry.generate({ ...cfg, seed }, 1700000000000);
        assert.equal(res.ok, true, `Seed ${seed} failed: ${!res.ok ? res.errors.join('; ') : ''}`);
        if (!res.ok) continue;

        const ex = res.exercise;
        assert.equal(validateGeneratedExercise(ex).valid, true);
        assert.equal(ex.answerPayload.kind, 'note-recognition');
        if (ex.answerPayload.kind !== 'note-recognition') continue;

        const { promptMidi, clef, expectedNoteName, expectedLetter, acceptAnyOctave, preferFlats, choices, variant } =
          ex.answerPayload;
        distinctPrompts.add(promptMidi);
        if (variant) seenVariants.add(variant);

        // Range & ledger-line invariant
        assert.ok(promptMidi >= cfg.constraints.minMidi && promptMidi <= cfg.constraints.maxMidi);
        if (!cfg.constraints.allowLedgerLines && clef === 'treble') {
          assert.ok(promptMidi >= 64 && promptMidi <= 77);
        }
        if (!cfg.constraints.allowAccidentals) {
          assert.equal(isBlackKey(promptMidi), false);
        }

        // Notation accidental agreement with Piece.sharpsOrFlats
        assert.ok(ex.piece);
        const staffInfo = getStaffDiatonicInfo(promptMidi, ex.piece.sharpsOrFlats < 0);
        assert.equal(midiToNoteName(promptMidi, Boolean(preferFlats)), expectedNoteName);
        if (staffInfo.accidental === 'b') assert.ok(expectedNoteName.includes('b'));
        if (staffInfo.accidental === '#') assert.ok(expectedNoteName.includes('#'));

        // Choices contract
        assert.equal(choices.length, cfg.constraints.choiceCount);
        assert.ok(choices.includes(acceptAnyOctave ? expectedLetter : expectedNoteName));
      }
    }

    assert.ok(distinctPrompts.size >= 8);
    assert.ok(seenVariants.has('staff-to-name'));
    assert.ok(seenVariants.has('staff-to-key'));

    // Duplicate avoidance via recentFingerprints
    const first = defaultExerciseRegistry.generate(configs[0], 1700000000000);
    assert.equal(first.ok, true);
    if (first.ok) {
      const recent = recordRecentFingerprint([], first.exercise.fingerprint);
      const second = defaultExerciseRegistry.generate(
        {
          ...configs[0],
          constraints: { ...configs[0].constraints, recentFingerprints: recent },
        },
        1700000000000
      );
      assert.equal(second.ok, true);
      if (second.ok) {
        assert.notEqual(second.exercise.fingerprint, first.exercise.fingerprint);
      }
    }

    // Reject impossible range without ledger lines
    const impossible = defaultExerciseRegistry.generate({
      ...configs[0],
      constraints: {
        ...configs[0].constraints,
        clef: 'treble',
        minMidi: 60,
        maxMidi: 62,
        allowLedgerLines: false,
      },
    });
    assert.equal(impossible.ok, false);
  });

  test('Keyboard Finding generator invariants and landmark group classification', () => {
    const landmarkCfg = createDefaultGeneratorConfig({
      skillId: 'keyboard-black-key-groups',
      exerciseType: 'keyboard-note-finding',
      seed: 1,
      difficulty: 1,
    });
    const octaveCfg = createDefaultGeneratorConfig({
      skillId: 'keyboard-octave-navigation',
      exerciseType: 'keyboard-note-finding',
      seed: 1,
      difficulty: 2,
    });
    assert.ok(landmarkCfg && octaveCfg);

    const seenVariants = new Set<string>();
    for (let seed = 1; seed <= 35; seed++) {
      for (const base of [landmarkCfg, octaveCfg]) {
        const res = defaultExerciseRegistry.generate({ ...base, seed }, 1700000000000);
        assert.equal(res.ok, true);
        if (!res.ok) continue;
        const payload = res.exercise.answerPayload;
        assert.equal(payload.kind, 'keyboard-finding');
        if (payload.kind !== 'keyboard-finding') continue;

        if (payload.variant) seenVariants.add(payload.variant);
        assert.ok(payload.expectedMidis.length >= 1);
        for (const m of payload.expectedMidis) {
          assert.ok(m >= base.constraints.minMidi && m <= base.constraints.maxMidi);
          if (!base.constraints.allowAccidentals) {
            assert.equal(isBlackKey(m), false);
          }
          const pc = m % 12;
          const expectedGroup = pc <= 4 ? 'two' : 'three';
          assert.equal(payload.hintBlackKeyGroup, expectedGroup);
        }
      }
    }

    assert.ok(seenVariants.has('find-octave-note'));
    assert.ok(seenVariants.has('find-all-occurrences'));
  });

  test('Note Sequence generator builds valid RH, LH, two-hand & scale pieces compatible with Practice Engine', () => {
    const skills: Array<{
      skillId: string;
      difficulty: number;
      timeSignature?: [number, number];
      bars?: number;
      maxIntervalSemitones?: number;
    }> = [
      { skillId: 'rh-five-finger-c4', difficulty: 1, maxIntervalSemitones: 4 },
      { skillId: 'lh-five-finger-c3', difficulty: 2, maxIntervalSemitones: 5 },
      { skillId: 'two-hand-parallel-unison', difficulty: 3, maxIntervalSemitones: 5 },
      { skillId: 'lh-five-finger-c3', difficulty: 3, timeSignature: [3, 4], bars: 2 },
      { skillId: 'rh-five-finger-c4', difficulty: 2, timeSignature: [3, 8], bars: 2 },
    ];

    for (const spec of skills) {
      const base = createDefaultGeneratorConfig({
        skillId: spec.skillId,
        exerciseType: 'note-sequence-performance',
        seed: 1,
        difficulty: spec.difficulty,
      });
      assert.ok(base, `Missing default config for ${spec.skillId}`);

      for (let seed = 1; seed <= 20; seed++) {
        const cfg: ExerciseGeneratorConfig = {
          ...base,
          seed,
          constraints: {
            ...base.constraints,
            ...(spec.timeSignature ? { timeSignature: spec.timeSignature } : {}),
            ...(spec.bars ? { bars: spec.bars } : {}),
            ...(spec.maxIntervalSemitones !== undefined
              ? { maxIntervalSemitones: spec.maxIntervalSemitones }
              : {}),
          },
        };
        const res = defaultExerciseRegistry.generate(cfg, 1700000000000);
        assert.equal(res.ok, true, `${spec.skillId} seed=${seed} failed`);
        if (!res.ok) continue;

        const ex = res.exercise;
        assert.ok(ex.piece);
        assert.equal(ex.generatorId, NOTE_SEQUENCE_GENERATOR_ID);

        // Verify note invariants and interval bounds per hand
        const maxAllowed = cfg.constraints.maxIntervalSemitones ?? 12;
        const byHand = new Map<string, number[]>();
        for (const n of ex.piece.notes) {
          assert.ok(n.midi >= cfg.constraints.minMidi && n.midi <= cfg.constraints.maxMidi);
          assert.ok(n.startBeat + n.durationBeats <= ex.piece.totalBeats + 0.001);
          if (n.finger !== undefined) {
            assert.ok(n.finger >= 1 && n.finger <= 5);
          }
          const list = byHand.get(n.hand) ?? [];
          list.push(n.midi);
          byHand.set(n.hand, list);
        }
        for (const midis of byHand.values()) {
          for (let i = 1; i < midis.length; i++) {
            assert.ok(
              Math.abs(midis[i] - midis[i - 1]) <= maxAllowed,
              `Interval ${Math.abs(midis[i] - midis[i - 1])} exceeds maxAllowed=${maxAllowed}`
            );
          }
        }

        // Verify direct compatibility with buildPracticeSteps & Wait Mode evaluation
        const practiceInput = exerciseToPracticeInput(ex);
        assert.ok(practiceInput && practiceInput.steps.length >= 2);
      }
    }

    // End-to-end Wait Mode run through Practice Engine -> Sequence Performance Summary
    const rhCfg = createDefaultGeneratorConfig({
      skillId: 'rh-five-finger-c4',
      exerciseType: 'note-sequence-performance',
      seed: 12,
      difficulty: 1,
    })!;
    const gen = defaultExerciseRegistry.generate(rhCfg, 1700000000000);
    assert.equal(gen.ok, true);
    if (gen.ok) {
      const input = exerciseToPracticeInput(gen.exercise)!;
      const attempts = [];
      let seq = 1;
      for (const step of input.steps) {
        const res = evaluateWaitStepInput({
          step,
          playedMidi: step.notes[0].midi,
          activeHeldMidis: new Set([step.notes[0].midi]),
          satisfiedNoteIds: new Set(),
          recordedNoteIds: new Set(),
          timestampMs: 1000 + seq * 500,
          attemptSeq: seq++,
        });
        assert.equal(res.outcome, 'matched');
        attempts.push(...res.newAttempts);
      }
      const summary = summarizeSequencePerformanceExercise({
        exercise: gen.exercise,
        attempts,
        maxStreak: attempts.length,
        durationSec: 8,
        usedHint: true,
      });
      assert.equal(summary.correct, true);
      assert.equal(summary.accuracy, 1);
      assert.equal(summary.usedHint, true);
      assert.ok(summary.sessionRecord && summary.sessionRecord.accuracyPct === 100);
    }
  });

  test('Evaluators handle MIDI & virtual keyboard consistently, respect hints, and classify octave errors', () => {
    // 1. Note Recognition: hints do not invalidate correct answers, MIDI == virtual keyboard
    const nrRes = defaultExerciseRegistry.generate(
      {
        generatorId: NOTE_RECOGNITION_GENERATOR_ID,
        exerciseType: 'staff-note-identification',
        targetSkillIds: ['treble-clef-lines-spaces'],
        difficulty: 2,
        seed: 9,
        constraints: {
          clef: 'treble',
          minMidi: 60,
          maxMidi: 77,
          allowAccidentals: false,
          allowLedgerLines: true,
          tempoBpm: 72,
          timeSignature: [4, 4],
          bars: 1,
          hand: 'right',
          hintAvailable: true,
          choiceCount: 4,
        },
      },
      1700000000000
    );
    assert.equal(nrRes.ok, true);
    if (nrRes.ok && nrRes.exercise.answerPayload.kind === 'note-recognition') {
      const targetMidi = nrRes.exercise.answerPayload.promptMidi;

      // Simulate physical MIDI Note-On via MidiInputTracker
      const tracker = new MidiInputTracker();
      const dispatched = tracker.handleMessage('usb-piano', [0x90, targetMidi, 90], 'usb-piano', 1000);
      assert.equal(dispatched.accepted, true);
      assert.ok(dispatched.noteOn);

      const midiEval = evaluateNoteRecognitionAnswer(nrRes.exercise, {
        playedMidi: dispatched.noteOn.midi,
        usedHint: true,
        responseMs: 1400,
      });
      const virtualEval = evaluateNoteRecognitionAnswer(nrRes.exercise, {
        playedMidi: targetMidi,
        usedHint: true,
        responseMs: 1400,
      });
      assert.deepEqual(midiEval, virtualEval);
      assert.equal(midiEval.correct, true);
      assert.equal(midiEval.usedHint, true);

      // Wrong octave check when acceptAnyOctave === false
      if (!nrRes.exercise.answerPayload.acceptAnyOctave) {
        const wrongOctave = evaluateNoteRecognitionAnswer(nrRes.exercise, {
          playedMidi: targetMidi - 12,
        });
        assert.equal(wrongOctave.correct, false);
        assert.deepEqual(wrongOctave.errorCategories, ['wrong-octave']);
      }
    }

    // 2. Keyboard Finding: multi-occurrence and octave-specific feedback
    const kfBase = createDefaultGeneratorConfig({
      skillId: 'keyboard-octave-navigation',
      exerciseType: 'keyboard-note-finding',
      seed: 1,
      difficulty: 2,
    })!;

    let foundOctaveEx = null;
    let foundAllEx = null;
    for (let s = 1; s <= 40; s++) {
      const candidate = defaultExerciseRegistry.generate({ ...kfBase, seed: s });
      if (candidate.ok && candidate.exercise.answerPayload.kind === 'keyboard-finding') {
        if (candidate.exercise.answerPayload.variant === 'find-octave-note' && !foundOctaveEx) {
          foundOctaveEx = candidate.exercise;
        }
        if (candidate.exercise.answerPayload.variant === 'find-all-occurrences' && !foundAllEx) {
          foundAllEx = candidate.exercise;
        }
      }
      if (foundOctaveEx && foundAllEx) break;
    }

    assert.ok(foundOctaveEx && foundOctaveEx.answerPayload.kind === 'keyboard-finding');
    const expectedOctaveMidi = foundOctaveEx.answerPayload.expectedMidis[0];
    const altOctaveMidi = expectedOctaveMidi >= 60 ? expectedOctaveMidi - 12 : expectedOctaveMidi + 12;
    const octaveWrong = evaluateKeyboardFindingInput(foundOctaveEx, { playedMidi: altOctaveMidi });
    assert.equal(octaveWrong.correct, false);
    assert.deepEqual(octaveWrong.errorCategories, ['wrong-octave']);

    const octaveRight = evaluateKeyboardFindingInput(foundOctaveEx, {
      playedMidi: expectedOctaveMidi,
      usedHint: true,
    });
    assert.equal(octaveRight.correct, true);
    assert.equal(octaveRight.completed, true);

    assert.ok(foundAllEx && foundAllEx.answerPayload.kind === 'keyboard-finding');
    const allMidis = foundAllEx.answerPayload.expectedMidis;
    assert.ok(allMidis.length >= 2);
    const partial = evaluateKeyboardFindingInput(foundAllEx, {
      playedMidi: allMidis[0],
      alreadyFoundMidis: new Set(),
    });
    assert.equal(partial.correct, true);
    assert.equal(partial.completed, false);
    assert.equal(partial.remainingMidis?.length, allMidis.length - 1);

    const foundSet = new Set(allMidis.slice(0, -1));
    const finalHit = evaluateKeyboardFindingInput(foundAllEx, {
      playedMidi: allMidis[allMidis.length - 1],
      alreadyFoundMidis: foundSet,
    });
    assert.equal(finalHit.correct, true);
    assert.equal(finalHit.completed, true);
  });

  test('Default registry registers all three core generators', () => {
    assert.ok(defaultExerciseRegistry.getById(NOTE_RECOGNITION_GENERATOR_ID));
    assert.ok(defaultExerciseRegistry.getById(KEYBOARD_FINDING_GENERATOR_ID));
    assert.ok(defaultExerciseRegistry.getById(NOTE_SEQUENCE_GENERATOR_ID));
  });
});
