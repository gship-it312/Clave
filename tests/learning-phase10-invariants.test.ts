import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { LESSONS_CURRICULUM } from '../src/data/lessons.ts';
import { getBeatsPerMeasure } from '../src/utils/musicTheory.ts';
import {
  ExerciseGeneratorRegistry,
  defaultExerciseRegistry,
} from '../src/learning/exercise/exerciseRegistry.ts';
import { ExerciseGeneratorConfig } from '../src/learning/exercise/exerciseTypes.ts';
import { validateGeneratedExercise } from '../src/learning/exercise/exerciseValidator.ts';
import {
  CHORD_EXERCISE_GENERATOR_ID,
  GRAND_STAFF_GENERATOR_ID,
  INTERVAL_EXERCISE_GENERATOR_ID,
  MELODY_IMITATION_GENERATOR_ID,
  RHYTHM_GENERATOR_ID,
  SCALE_EXERCISE_GENERATOR_ID,
  SIGHT_READING_GENERATOR_ID,
  TWO_HAND_COORDINATION_GENERATOR_ID,
  createDefaultGeneratorConfig,
} from '../src/learning/exercise/generators/index.ts';
import {
  SCALE_PATTERN_DEFINITIONS,
  VERIFIED_SCALE_FINGERING_REFERENCES,
} from '../src/learning/exercise/scaleDefinitions.ts';
import { buildAdaptivePracticePlan } from '../src/learning/learningRecommendations.ts';
import {
  SKILL_CAPABILITY_MATRIX,
  getEnabledExerciseTypesForSkill,
  getEnabledSkills,
  validateSkillCapabilityMatrix,
} from '../src/learning/skillCapabilityMatrix.ts';
import { SKILL_CATALOG } from '../src/learning/skillCatalog.ts';
import { createEmptyLearningState, syncLessonIntroductions } from '../src/learning/skillTracker.ts';

const LETTER_BASE_PC: Readonly<Record<string, number>> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

const DIATONIC_ORDER = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;

function accidentalOffset(acc: string): number {
  if (acc === '#') return 1;
  if (acc === 'b') return -1;
  if (acc === '##') return 2;
  if (acc === 'bb') return -2;
  return 0;
}

function assertNoteSpellingMatchesMidi(note: {
  midi: number;
  letter: string;
  accidental: string;
  octave: number;
  noteName: string;
}): void {
  const expectedName = `${note.letter}${note.accidental}${note.octave}`;
  assert.equal(note.noteName, expectedName, `Formatted noteName mismatch: ${note.noteName} vs ${expectedName}`);
  const expectedMidi =
    (note.octave + 1) * 12 + LETTER_BASE_PC[note.letter] + accidentalOffset(note.accidental);
  assert.equal(note.midi, expectedMidi, `Spelled ${expectedName} resolves to MIDI ${expectedMidi}, got ${note.midi}`);
}

describe('Phase 10 WP 10.9.4: Bounded Generator-Wide Domain Invariant & Seed Audit', () => {
  test('intervalExerciseGenerator preserves independent semitone distance, generic diatonic step size, written spelling, and accidental gates', () => {
    for (const clef of ['treble', 'bass'] as const) {
      const hand = clef === 'bass' ? 'left' : 'right';
      const minMidi = clef === 'bass' ? 43 : 60;
      const maxMidi = clef === 'bass' ? 60 : 79;

      for (const allowAccidentals of [false, true]) {
        for (let difficulty = 1; difficulty <= 5; difficulty++) {
          for (let seed = 1; seed <= 6; seed++) {
            const base = createDefaultGeneratorConfig({
              skillId: 'intervals-basic-recognition',
              exerciseType: 'interval-identification',
              seed: seed * 13 + difficulty,
              difficulty,
            })!;
            const res = defaultExerciseRegistry.generate({
              ...base,
              difficulty,
              constraints: {
                ...base.constraints,
                clef,
                hand,
                minMidi,
                maxMidi,
                allowAccidentals,
              },
            });
            assert.equal(res.ok, true, `Interval fail ${clef} acc=${allowAccidentals} d=${difficulty} s=${seed}`);
            if (!res.ok || res.exercise.answerPayload.kind !== 'interval') continue;
            assert.equal(res.exercise.generatorId, INTERVAL_EXERCISE_GENERATOR_ID);
            assert.equal(validateGeneratedExercise(res.exercise).valid, true);

            const p = res.exercise.answerPayload;
            assertNoteSpellingMatchesMidi(p.anchorNote);
            assertNoteSpellingMatchesMidi(p.targetNote);

            const signedSemitones = p.targetNote.midi - p.anchorNote.midi;
            assert.equal(Math.abs(signedSemitones), p.semitones);
            if (p.direction === 'ascending') assert.ok(signedSemitones > 0);
            else if (p.direction === 'descending') assert.ok(signedSemitones < 0);
            else assert.equal(signedSemitones, 0);

            const diatonicDelta = p.targetNote.diatonicFromC4 - p.anchorNote.diatonicFromC4;
            assert.equal(Math.abs(diatonicDelta) + 1, p.genericSize);

            if (!allowAccidentals) {
              assert.equal(p.anchorNote.accidental, '');
              assert.equal(p.targetNote.accidental, '');
            }
            assert.equal(p.expectedMidi, p.targetNote.midi);
            if (p.mode !== 'build-on-keyboard') {
              assert.ok(p.choices?.some((c) => c.id === p.expectedChoiceId));
            }
          }
        }
      }
    }
  });

  test('chordExerciseGenerator preserves independent triad pitch classes, inversion spacing, written letter thirds, bass identity, and fingering', () => {
    const EXPECTED_SPACING: Readonly<
      Record<'major' | 'minor' | 'diminished' | 'augmented', Readonly<Record<0 | 1 | 2, [number, number]>>>
    > = {
      major: { 0: [4, 3], 1: [3, 5], 2: [5, 4] },
      minor: { 0: [3, 4], 1: [4, 5], 2: [5, 3] },
      diminished: { 0: [3, 3], 1: [3, 6], 2: [6, 3] },
      augmented: { 0: [4, 4], 1: [4, 4], 2: [4, 4] },
    };

    for (const clef of ['treble', 'bass'] as const) {
      const hand = clef === 'bass' ? 'left' : 'right';
      const minMidi = clef === 'bass' ? 40 : 55;
      const maxMidi = clef === 'bass' ? 62 : 79;

      for (const allowInversions of [false, true]) {
        for (let difficulty = 1; difficulty <= 4; difficulty++) {
          for (let seed = 1; seed <= 6; seed++) {
            const base = createDefaultGeneratorConfig({
              skillId: allowInversions ? 'triad-inversions-voice-leading' : 'triads-major-minor-root',
              exerciseType: 'chord-identification',
              seed: seed * 17 + difficulty,
              difficulty,
            })!;
            const res = defaultExerciseRegistry.generate({
              ...base,
              difficulty,
              constraints: {
                ...base.constraints,
                clef,
                hand,
                minMidi,
                maxMidi,
                allowInversions,
                allowAccidentals: difficulty >= 3,
              },
            });
            assert.equal(res.ok, true, `Chord fail ${clef} inv=${allowInversions} d=${difficulty} s=${seed}`);
            if (!res.ok || res.exercise.answerPayload.kind !== 'chord') continue;
            assert.equal(res.exercise.generatorId, CHORD_EXERCISE_GENERATOR_ID);
            assert.equal(validateGeneratedExercise(res.exercise).valid, true);

            const p = res.exercise.answerPayload;
            assert.equal(p.notes.length, 3);
            p.notes.forEach(assertNoteSpellingMatchesMidi);

            // Strictly ascending close-position triad notes
            assert.ok(p.notes[0].midi < p.notes[1].midi && p.notes[1].midi < p.notes[2].midi);
            assert.deepEqual(
              [p.notes[1].midi - p.notes[0].midi, p.notes[2].midi - p.notes[1].midi],
              EXPECTED_SPACING[p.quality][p.inversion]
            );

            // Expected bass role for inversion
            const expectedBassRole = p.inversion === 0 ? 'root' : p.inversion === 1 ? 'third' : 'fifth';
            assert.equal(p.notes[0].chordToneRole, expectedBassRole);

            // Root/third/fifth letters form stacked thirds regardless of inversion
            const rootNote = p.notes.find((n) => n.chordToneRole === 'root')!;
            const thirdNote = p.notes.find((n) => n.chordToneRole === 'third')!;
            const fifthNote = p.notes.find((n) => n.chordToneRole === 'fifth')!;
            const rIdx = DIATONIC_ORDER.indexOf(rootNote.letter as (typeof DIATONIC_ORDER)[number]);
            assert.equal(thirdNote.letter, DIATONIC_ORDER[(rIdx + 2) % 7]);
            assert.equal(fifthNote.letter, DIATONIC_ORDER[(rIdx + 4) % 7]);

            // Slash symbol reflects bass note when inverted
            if (p.inversion > 0) {
              const bassLabel = `${p.notes[0].letter}${p.notes[0].accidental}`;
              assert.ok(p.chordSymbol.endsWith(`/${bassLabel}`), `${p.chordSymbol} missing /${bassLabel}`);
            }

            // Fingering matches ascending/descending hand orientation
            const fingers = p.notes.map((n) => n.finger);
            if (p.hand === 'right') {
              assert.ok(fingers[0] < fingers[1] && fingers[1] < fingers[2]);
            } else {
              assert.ok(fingers[0] > fingers[1] && fingers[1] > fingers[2]);
            }
          }
        }
      }
    }
  });

  test('grandStaffReadingGenerator maintains exact clef, staff-step geometry, ledger lines, hand separation, and crossing counts', () => {
    const configs: Array<{ difficulty: number; constraints?: Partial<ExerciseGeneratorConfig['constraints']> }> = [
      { difficulty: 1 },
      { difficulty: 2 },
      { difficulty: 3 },
      { difficulty: 4 },
      { difficulty: 5 },
      { difficulty: 6 },
      {
        difficulty: 2,
        constraints: {
          grandStaffMode: 'preparatory-single-staff',
          requireBothStaves: false,
          preparatoryClef: 'bass',
          clef: 'bass',
          hand: 'left',
          minMidi: 43,
          maxMidi: 57,
        },
      },
    ];

    for (const cfgSpec of configs) {
      for (let seed = 1; seed <= 5; seed++) {
        const base = createDefaultGeneratorConfig({
          skillId: 'grand-staff-middle-c-bridge',
          exerciseType: 'staff-note-identification',
          seed: seed * 19 + cfgSpec.difficulty,
          difficulty: cfgSpec.difficulty,
        })!;
        const res = defaultExerciseRegistry.generate({
          ...base,
          difficulty: cfgSpec.difficulty,
          constraints: { ...base.constraints, ...(cfgSpec.constraints ?? {}) },
        });
        assert.equal(res.ok, true);
        if (!res.ok || res.exercise.answerPayload.kind !== 'grand-staff') continue;
        assert.equal(res.exercise.generatorId, GRAND_STAFF_GENERATOR_ID);
        assert.equal(validateGeneratedExercise(res.exercise).valid, true);

        const p = res.exercise.answerPayload;
        for (let i = 0; i < p.notes.length; i++) {
          const item = p.notes[i];
          assertNoteSpellingMatchesMidi(item);
          assert.equal(item.hand, item.clef === 'treble' ? 'right' : 'left');
          assert.equal(item.isMiddleC, item.midi === 60);

          const bottomLineOffset = item.clef === 'treble' ? 2 : -10;
          const expectedStep = item.diatonicFromC4 - bottomLineOffset;
          const expectedLedger =
            expectedStep < 0
              ? Math.floor(Math.abs(expectedStep) / 2)
              : expectedStep > 8
                ? Math.floor((expectedStep - 8) / 2)
                : 0;
          assert.equal(item.staffStepFromBottomLine, expectedStep);
          assert.equal(item.ledgerLines, expectedLedger);
          assert.equal(item.isLedgerLineNote, expectedLedger > 0);

          // Piece NoteEvent agrees 1:1
          assert.equal(res.exercise.piece!.notes[i].midi, item.midi);
          assert.equal(res.exercise.piece!.notes[i].hand, item.hand);
          assert.equal(res.exercise.piece!.notes[i].startBeat, item.startBeat);
        }

        if (!p.isPreparatorySingleStaff) {
          assert.deepEqual([...p.stavesIncluded].sort(), ['bass', 'treble']);
          for (const item of p.notes) {
            if (item.clef === 'bass') assert.ok(item.midi <= 60);
            if (item.clef === 'treble') assert.ok(item.midi >= 60);
          }
        }

        // Independent crossing count check
        const sorted = [...p.notes].sort((a, b) =>
          Math.abs(a.startBeat - b.startBeat) > 0.001 ? a.startBeat - b.startBeat : a.midi - b.midi
        );
        let expectedCrossings = 0;
        for (let i = 1; i < sorted.length; i++) {
          if (sorted[i].clef !== sorted[i - 1].clef) expectedCrossings++;
        }
        assert.equal(p.crossingsCount, expectedCrossings);
      }
    }
  });

  test('sightReadingExerciseGenerator obeys key signatures, spelling, leap limits, position-shift gating, and rhythm alignment across 2/4, 3/4, and 4/4', () => {
    const KEY_CLASSES: Readonly<Record<string, ReadonlySet<string>>> = {
      'c-major': new Set(['C', 'D', 'E', 'F', 'G', 'A', 'B']),
      'g-major': new Set(['G', 'A', 'B', 'C', 'D', 'E', 'F#']),
      'f-major': new Set(['F', 'G', 'A', 'Bb', 'C', 'D', 'E']),
    };

    for (const timeSignature of [[4, 4], [3, 4], [2, 4]] as const) {
      for (let difficulty = 1; difficulty <= 6; difficulty++) {
        for (let seed = 1; seed <= 5; seed++) {
          const base = createDefaultGeneratorConfig({
            skillId: 'sight-reading-elementary',
            exerciseType: 'simple-sight-reading',
            seed: seed * 29 + difficulty,
            difficulty,
          })!;
          const res = defaultExerciseRegistry.generate({
            ...base,
            difficulty,
            constraints: {
              ...base.constraints,
              timeSignature: [...timeSignature] as [number, number],
            },
          });
          assert.equal(res.ok, true);
          if (!res.ok || res.exercise.answerPayload.kind !== 'sight-reading') continue;
          assert.equal(res.exercise.generatorId, SIGHT_READING_GENERATOR_ID);
          assert.equal(validateGeneratedExercise(res.exercise).valid, true);

          const p = res.exercise.answerPayload;
          const allowedClasses = KEY_CLASSES[p.keyId];
          assert.ok(allowedClasses);

          for (let i = 0; i < p.notes.length; i++) {
            const n = p.notes[i];
            assertNoteSpellingMatchesMidi(n);
            assert.ok(allowedClasses.has(`${n.letter}${n.accidental}`));
            if (!p.allowAccidentals) {
              assert.equal(n.accidental, '');
            }
            if (!p.allowEighths) {
              assert.ok(n.durationBeats >= 1);
            }
            if (i > 0) {
              assert.ok(
                Math.abs(n.midi - p.notes[i - 1].midi) <= p.maxIntervalSemitones,
                `SR leap exceeded max ${p.maxIntervalSemitones}`
              );
            }
            assert.equal(p.expectedNotes[i].midi, n.midi);
            assert.equal(p.rhythmEvents[i].onsetBeat, n.startBeat);
            assert.equal(p.rhythmEvents[i].durationBeats, n.durationBeats);
          }

          if (p.dimensionFocus !== 'position-shift') {
            assert.equal(p.positionShiftCount, 0);
            const diatonics = p.notes.map((n) => n.diatonicFromC4);
            assert.ok(Math.max(...diatonics) - Math.min(...diatonics) <= 4);
          }
        }
      }
    }
  });

  test('rhythmGenerator satisfies measure duration sums, non-overlapping onsets, tie pairing, and meter-valid beam groups across 4/4, 3/4, 2/4, 6/8, and 3/8', () => {
    const METERS: readonly [number, number][] = [
      [4, 4],
      [3, 4],
      [2, 4],
      [6, 8],
      [3, 8],
    ];

    for (const ts of METERS) {
      const bpm = getBeatsPerMeasure(ts);
      const beamSize = ts[1] === 8 && ts[0] % 3 === 0 ? 1.5 : 1.0;

      for (let difficulty = 1; difficulty <= 6; difficulty++) {
        for (let seed = 1; seed <= 5; seed++) {
          const base = createDefaultGeneratorConfig({
            skillId: 'rhythm-syncopation-dotted',
            exerciseType: seed % 2 === 0 ? 'rhythm-performance' : 'rhythm-clap-or-tap',
            seed: seed * 37 + difficulty,
            difficulty,
          })!;
          const res = defaultExerciseRegistry.generate({
            ...base,
            difficulty,
            constraints: {
              ...base.constraints,
              timeSignature: [...ts] as [number, number],
              bars: 2,
              allowSixteenths: difficulty >= 6,
            },
          });
          assert.equal(res.ok, true);
          if (!res.ok || res.exercise.answerPayload.kind !== 'rhythm') continue;
          assert.equal(res.exercise.generatorId, RHYTHM_GENERATOR_ID);
          assert.equal(validateGeneratedExercise(res.exercise).valid, true);

          const p = res.exercise.answerPayload;
          const events = p.events ?? [];
          assert.ok(events.length > 0);

          // Contiguous non-overlapping onsets summing to bars * beatsPerMeasure
          let cursor = 0;
          const barSums = new Map<number, number>();
          const beamGroups = new Map<string, typeof events>();
          for (let i = 0; i < events.length; i++) {
            const ev = events[i];
            assert.ok(Math.abs(ev.onsetBeat - cursor) < 0.001);
            const endBar = Math.floor((ev.onsetBeat + ev.durationBeats - 1e-6) / bpm);
            assert.equal(ev.measureIndex, endBar, 'Rhythm event crossed barline');
            cursor = Math.round((cursor + ev.durationBeats) * 1000) / 1000;
            barSums.set(ev.measureIndex, Math.round(((barSums.get(ev.measureIndex) ?? 0) + ev.durationBeats) * 1000) / 1000);

            if (ev.tiedFromPrevious) {
              assert.equal(ev.isRest, false);
              assert.ok(i > 0 && !events[i - 1].isRest && events[i - 1].tiedToNext);
            }
            if (ev.beamGroupId) {
              assert.equal(ev.isRest, false);
              const list = beamGroups.get(ev.beamGroupId) ?? [];
              list.push(ev);
              beamGroups.set(ev.beamGroupId, list);
            }
          }
          assert.ok(Math.abs(cursor - p.totalBeats) < 0.001);
          for (const [, sum] of barSums) {
            assert.ok(Math.abs(sum - bpm) < 0.001);
          }
          for (const [, members] of beamGroups) {
            assert.ok(members.length >= 2);
            const slot0 = Math.floor((members[0].beatInMeasure + 1e-6) / beamSize);
            for (const m of members) {
              assert.equal(m.measureIndex, members[0].measureIndex);
              assert.equal(Math.floor((m.beatInMeasure + 1e-6) / beamSize), slot0);
            }
          }
        }
      }
    }
  });

  test('melodyImitationGenerator aligns playback piece, structured notes, durations, choice answers, and meter barlines', () => {
    for (const exerciseType of ['melody-imitation', 'sound-to-note'] as const) {
      for (const ts of [[4, 4], [3, 4]] as const) {
        for (let difficulty = 1; difficulty <= 5; difficulty++) {
          for (let seed = 1; seed <= 5; seed++) {
            const base = createDefaultGeneratorConfig({
              skillId: 'melody-imitation-memory',
              exerciseType,
              seed: seed * 41 + difficulty,
              difficulty,
            })!;
            const res = defaultExerciseRegistry.generate({
              ...base,
              difficulty,
              constraints: {
                ...base.constraints,
                timeSignature: [...ts] as [number, number],
                allowAccidentals: difficulty >= 5,
              },
            });
            assert.equal(res.ok, true);
            if (!res.ok || res.exercise.answerPayload.kind !== 'melody-imitation') continue;
            assert.equal(res.exercise.generatorId, MELODY_IMITATION_GENERATOR_ID);
            assert.equal(validateGeneratedExercise(res.exercise).valid, true);

            const p = res.exercise.answerPayload;
            assert.ok(new Set(p.expectedMidis).size >= 2);
            const bpm = ts[0];
            for (let i = 0; i < p.notes.length; i++) {
              const item = p.notes[i];
              assertNoteSpellingMatchesMidi(item);
              assert.equal(item.midi, p.expectedMidis[i]);
              assert.equal(item.durationBeats, p.expectedDurationsBeats[i]);
              assert.equal(res.exercise.piece!.notes[i].midi, item.midi);
              assert.equal(res.exercise.piece!.notes[i].startBeat, item.startBeat);
              assert.equal(res.exercise.piece!.notes[i].durationBeats, item.durationBeats);
              const startBar = Math.floor((item.startBeat + 1e-6) / bpm);
              const endBar = Math.floor((item.startBeat + item.durationBeats - 1e-6) / bpm);
              assert.equal(startBar, endBar, 'Melody phrase note crossed barline');
            }
            if (p.mode === 'identify-notation') {
              assert.equal(p.choices?.length, 4);
              const chosen = p.choices!.find((c) => c.id === p.expectedChoiceId);
              assert.ok(chosen);
              assert.deepEqual(chosen!.midis, p.expectedMidis);
            }
          }
        }
      }
    }
  });

  test('scaleExerciseGenerator and twoHandCoordinationGenerator preserve independent domain invariants across seeds', () => {
    // 1. Scale generator invariants across major & harmonic-minor
    for (const skillId of ['scale-major-crossover', 'scale-harmonic-minor'] as const) {
      for (const hand of ['right', 'left'] as const) {
        const minDiff = skillId === 'scale-harmonic-minor' && hand === 'left' ? 5 : 3;
        for (let difficulty = minDiff; difficulty <= 6; difficulty++) {
          for (let seed = 1; seed <= 6; seed++) {
            const base = createDefaultGeneratorConfig({
              skillId,
              exerciseType: 'scale-practice',
              seed: seed * 43 + difficulty,
              difficulty,
            })!;
            const res = defaultExerciseRegistry.generate({
              ...base,
              difficulty,
              constraints: {
                ...base.constraints,
                hand,
                clef: hand === 'left' ? 'bass' : 'treble',
              },
            });
            assert.equal(res.ok, true);
            if (!res.ok || res.exercise.answerPayload.kind !== 'scale') continue;
            assert.equal(res.exercise.generatorId, SCALE_EXERCISE_GENERATOR_ID);
            assert.equal(validateGeneratedExercise(res.exercise).valid, true);

            const p = res.exercise.answerPayload;
            const refId = `${p.keyId}:${p.scaleMode}:${p.hand}:${p.direction}:oct${p.octaves}`;
            const ref = VERIFIED_SCALE_FINGERING_REFERENCES[refId];
            assert.ok(ref, `Generated unreferenced scale ${refId}`);
            assert.deepEqual(
              p.notes.map((n) => n.finger),
              [...ref.fingers]
            );
            assert.deepEqual(p.crossingIndices, [...ref.crossingIndices]);
            p.notes.forEach(assertNoteSpellingMatchesMidi);

            if (p.mode === 'next-note') {
              assert.equal(res.exercise.piece!.notes.length, p.targetNoteIndex!);
              assert.equal(p.expectedMidi, p.notes[p.targetNoteIndex!].midi);
              assert.equal(p.expectedChoiceId, `note-${p.notes[p.targetNoteIndex!].noteName}`);
            }
          }
        }
      }
    }

    // 2. Two-hand coordination invariants across all 6 stages and both meters
    for (let difficulty = 1; difficulty <= 7; difficulty++) {
      for (const ts of [[4, 4], [3, 4]] as const) {
        const base = createDefaultGeneratorConfig({
          skillId: 'two-hand-melody-accompaniment',
          exerciseType: 'hand-coordination',
          seed: difficulty * 53 + ts[0],
          difficulty,
        })!;
        const res = defaultExerciseRegistry.generate({
          ...base,
          difficulty,
          constraints: {
            ...base.constraints,
            allowAccidentals: difficulty >= 6,
            minMidi: difficulty >= 6 ? 41 : 48,
            maxMidi: difficulty >= 6 ? 74 : 72,
            timeSignature: [...ts] as [number, number],
          },
        });
        assert.equal(res.ok, true);
        if (!res.ok || res.exercise.answerPayload.kind !== 'two-hand') continue;
        assert.equal(res.exercise.generatorId, TWO_HAND_COORDINATION_GENERATOR_ID);
        assert.equal(validateGeneratedExercise(res.exercise).valid, true);

        const p = res.exercise.answerPayload;
        p.notes.forEach(assertNoteSpellingMatchesMidi);
        assert.equal(res.exercise.piece!.notes.length, p.notes.length);
        const rhOnsets = new Set(p.rightHandNotes.map((n) => n.startBeat));
        const lhOnsets = new Set(p.leftHandNotes.map((n) => n.startBeat));
        const expectedSimultaneous = [...rhOnsets]
          .filter((b) => lhOnsets.has(b))
          .sort((a, b) => a - b);
        assert.deepEqual(p.simultaneousBeats, expectedSimultaneous);
      }
    }
  });

  test('WP 10.9.10B: all 28 VERIFIED_SCALE_FINGERING_REFERENCES match generated scale exercises end-to-end', () => {
    const refKeys = Object.keys(VERIFIED_SCALE_FINGERING_REFERENCES);
    assert.equal(refKeys.length, 28);
    assert.equal(SCALE_PATTERN_DEFINITIONS.length, 28);

    for (const def of SCALE_PATTERN_DEFINITIONS) {
      const ref = VERIFIED_SCALE_FINGERING_REFERENCES[def.id];
      assert.ok(ref, `Missing VERIFIED_SCALE_FINGERING_REFERENCES entry for ${def.id}`);
      const skillId = def.mode === 'harmonic-minor' ? 'scale-harmonic-minor' : 'scale-major-crossover';
      const base = createDefaultGeneratorConfig({
        skillId,
        exerciseType: 'scale-practice',
        seed: 77,
        difficulty: 6,
      })!;
      const res = defaultExerciseRegistry.generate({
        ...base,
        difficulty: 6,
        constraints: {
          ...base.constraints,
          hand: def.hand,
          clef: def.clef,
          minMidi: 36,
          maxMidi: 84,
          scaleKeyId: def.keyId,
          scaleDirection: def.direction,
          scaleOctaves: def.octaves,
          scaleExerciseMode: 'play-scale',
        },
      });
      assert.equal(res.ok, true, `Failed generating scale ${def.id}`);
      if (!res.ok || res.exercise.answerPayload.kind !== 'scale') continue;
      assert.equal(validateGeneratedExercise(res.exercise).valid, true);

      const p = res.exercise.answerPayload;
      assert.equal(p.keyId, def.keyId);
      assert.equal(p.scaleMode, def.mode);
      assert.equal(p.hand, def.hand);
      assert.equal(p.direction, def.direction);
      assert.equal(p.octaves, def.octaves);
      assert.equal(p.clef, def.clef);
      assert.equal(p.sharpsOrFlats, def.sharpsOrFlats);
      assert.equal(p.preferFlats, def.preferFlats);
      assert.deepEqual(p.notes.map((n) => n.midi), [...def.pitches]);
      assert.deepEqual(p.notes.map((n) => n.noteName), [...def.spellings]);
      assert.deepEqual(p.notes.map((n) => n.finger), [...ref.fingers]);
      assert.deepEqual(p.crossingIndices, [...ref.crossingIndices]);
      assert.deepEqual(
        ref.crossingIndices.map((idx) => p.notes[idx].fingerTransition),
        [...ref.crossingTransitions]
      );
      p.notes.forEach(assertNoteSpellingMatchesMidi);
    }
  });

  test('WP 10.9.13.1: bidirectional capability matrix, registry parity, adaptive planner alignment, and mutation rejection', () => {
    // 1. Exact bidirectional verification against live catalog + defaultExerciseRegistry
    const fullCheck = validateSkillCapabilityMatrix(SKILL_CATALOG, {
      registry: defaultExerciseRegistry,
    });
    assert.deepEqual(fullCheck, { valid: true, errors: [] });

    const registeredGenerators = defaultExerciseRegistry.listGenerators();
    assert.equal(registeredGenerators.length, 17);

    const enabledSkills = getEnabledSkills(SKILL_CATALOG, defaultExerciseRegistry);
    assert.equal(enabledSkills.length, 25);
    const unsupportedSkills = SKILL_CATALOG.filter(
      (s) => SKILL_CAPABILITY_MATRIX[s.id]?.capabilityState !== 'enabled'
    );
    assert.equal(unsupportedSkills.length, 1);
    assert.equal(unsupportedSkills[0].id, 'pedaling-syncopated-legato');

    // Every registered generator & its supportedTypes are represented in the matrix,
    // and every enabled skill/type produces valid config + generated + validated exercise
    const mappedGeneratorIds = new Set<string>();
    for (const skill of enabledSkills) {
      const cap = SKILL_CAPABILITY_MATRIX[skill.id];
      assert.ok(cap && cap.capabilityState === 'enabled' && cap.evaluatorSupported);
      const enabledTypes = getEnabledExerciseTypesForSkill(skill.id, defaultExerciseRegistry);
      assert.deepEqual(enabledTypes, [...cap.enabledExerciseTypes]);

      for (const gid of cap.generatorIds) {
        assert.ok(defaultExerciseRegistry.getById(gid), `Missing generator ${gid}`);
        mappedGeneratorIds.add(gid);
      }

      for (const exType of enabledTypes) {
        const cfg = createDefaultGeneratorConfig({
          skillId: skill.id,
          exerciseType: exType,
          seed: 313,
          difficulty: skill.difficultyRange[0],
        });
        assert.ok(cfg, `Expected config for ${skill.id} (${exType})`);
        const genDef = defaultExerciseRegistry.getById(cfg!.generatorId);
        assert.ok(genDef);
        assert.ok(genDef!.supportedTypes.includes(exType));
        assert.equal(genDef!.validateConfig(cfg!).valid, true);
        const generated = defaultExerciseRegistry.generate(cfg!, 1_700_000_000_000);
        assert.equal(generated.ok, true);
        if (generated.ok) {
          assert.equal(validateGeneratedExercise(generated.exercise).valid, true);
        }
      }
    }
    assert.equal(mappedGeneratorIds.size, registeredGenerators.length);

    // 2. Mutation tests: deliberate inconsistencies must be detected
    // Mutation A: matrix references an unregistered generator ID
    const mutatedMissingGen = {
      ...SKILL_CAPABILITY_MATRIX,
      'treble-clef-lines-spaces': {
        ...SKILL_CAPABILITY_MATRIX['treble-clef-lines-spaces'],
        generatorIds: ['missing-generator-v99'],
      },
    };
    assert.equal(
      validateSkillCapabilityMatrix(SKILL_CATALOG, {
        registry: defaultExerciseRegistry,
        matrix: mutatedMissingGen,
      }).valid,
      false
    );

    // Mutation B: registry contains an orphan generator not represented in matrix
    const registryWithOrphan = new ExerciseGeneratorRegistry();
    for (const g of registeredGenerators) registryWithOrphan.register(g);
    registryWithOrphan.register({
      ...registeredGenerators[0],
      generatorId: 'orphan-unmapped-v1',
    });
    assert.equal(
      validateSkillCapabilityMatrix(SKILL_CATALOG, {
        registry: registryWithOrphan,
      }).valid,
      false
    );

    // Mutation C: matrix enabled skill claims an exerciseType unsupported by its declared generator
    const mutatedTypeMismatch = {
      ...SKILL_CAPABILITY_MATRIX,
      'intervals-basic-recognition': {
        ...SKILL_CAPABILITY_MATRIX['intervals-basic-recognition'],
        generatorIds: ['note-recognition-v1'], // does not support interval-identification
      },
    };
    assert.equal(
      validateSkillCapabilityMatrix(SKILL_CATALOG, {
        registry: defaultExerciseRegistry,
        matrix: mutatedTypeMismatch,
      }).valid,
      false
    );

    // Mutation D: planned/unsupported skill falsely advertises enabledExerciseTypes or evaluatorSupported
    const mutatedPlannedLeak = {
      ...SKILL_CAPABILITY_MATRIX,
      'pedaling-syncopated-legato': {
        ...SKILL_CAPABILITY_MATRIX['pedaling-syncopated-legato'],
        enabledExerciseTypes: ['hand-coordination'] as const,
        evaluatorSupported: true,
      },
    };
    assert.equal(
      validateSkillCapabilityMatrix(SKILL_CATALOG, {
        registry: defaultExerciseRegistry,
        matrix: mutatedPlannedLeak,
      }).valid,
      false
    );

    // Mutation E: skill omits one of its SkillDefinition.supportedExerciseTypes from both enabled & planned
    const mutatedUncoveredType = {
      ...SKILL_CAPABILITY_MATRIX,
      'treble-clef-lines-spaces': {
        ...SKILL_CAPABILITY_MATRIX['treble-clef-lines-spaces'],
        plannedExerciseTypes: [],
      },
    };
    assert.equal(
      validateSkillCapabilityMatrix(SKILL_CATALOG, {
        registry: defaultExerciseRegistry,
        matrix: mutatedUncoveredType,
      }).valid,
      false
    );

    // Mutation F: generator claims a supportedType that no enabled skill in the matrix maps
    const registryWithExtraSupportedType = new ExerciseGeneratorRegistry();
    for (const g of registeredGenerators) {
      if (g.generatorId === 'interval-exercise-v1') {
        registryWithExtraSupportedType.register({
          ...g,
          supportedTypes: [...g.supportedTypes, 'hand-coordination'],
        });
      } else {
        registryWithExtraSupportedType.register(g);
      }
    }
    assert.equal(
      validateSkillCapabilityMatrix(SKILL_CATALOG, {
        registry: registryWithExtraSupportedType,
      }).valid,
      false
    );

    // 3. Adaptive recommendations respect capability matrix + restricted registry (never pick unavailable types)
    const t0 = 1_700_000_000_000;
    const emptyState = createEmptyLearningState();
    const allLessonIds = LESSONS_CURRICULUM.map((l) => l.id);
    const fullState = syncLessonIntroductions(emptyState, allLessonIds, t0);

    const restrictedRegistry = new ExerciseGeneratorRegistry();
    for (const g of registeredGenerators) {
      if (g.generatorId !== 'scale-exercise-v1') {
        restrictedRegistry.register(g);
      }
    }
    assert.equal(
      validateSkillCapabilityMatrix(SKILL_CATALOG, { registry: restrictedRegistry }).valid,
      false
    );
    const restrictedOverride = buildAdaptivePracticePlan(fullState, {
      nowMs: t0,
      sessionMinutes: 10,
      completedLessonIds: allLessonIds,
      preferredSkillId: 'scale-major-crossover',
      registry: restrictedRegistry,
      seed: 11,
    });
    assert.ok(restrictedOverride.unavailableOverrideReason);
    assert.equal(
      restrictedOverride.items.some((i) => i.exerciseType === 'scale-practice'),
      false
    );

    const fullPlan = buildAdaptivePracticePlan(fullState, {
      nowMs: t0,
      sessionMinutes: 30,
      completedLessonIds: allLessonIds,
      seed: 2,
    });
    assert.ok(fullPlan.items.length >= 1);
    for (const item of fullPlan.items) {
      if (!item.skillId || !item.exerciseType || !item.generatorConfig) continue;
      const enabledTypes = getEnabledExerciseTypesForSkill(item.skillId, defaultExerciseRegistry);
      assert.ok(enabledTypes.includes(item.exerciseType));
      const gen = defaultExerciseRegistry.generate(item.generatorConfig, t0);
      assert.equal(gen.ok, true);
      if (gen.ok) assert.equal(validateGeneratedExercise(gen.exercise).valid, true);
    }

    for (const skill of enabledSkills) {
      const overridePlan = buildAdaptivePracticePlan(fullState, {
        nowMs: t0,
        sessionMinutes: 10,
        completedLessonIds: allLessonIds,
        preferredSkillId: skill.id,
        seed: 5,
      });
      assert.equal(overridePlan.unavailableOverrideReason, undefined);
      assert.equal(overridePlan.items[0].skillId, skill.id);
    }
  });
});
