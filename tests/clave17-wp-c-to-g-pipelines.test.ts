import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { defaultExerciseRegistry } from '../src/learning/exercise/exerciseRegistry.ts';
import { validateGeneratedExercise } from '../src/learning/exercise/exerciseValidator.ts';
import {
  evaluateArpeggioPatternPerformance,
  evaluateBluesGroovePerformance,
  evaluateChordProgressionAnswer,
  evaluatePolyphonicCounterpointPerformance,
  evaluateSeventhChordAnswer,
} from '../src/learning/exercise/exerciseEvaluator.ts';
import { createDefaultGeneratorConfig } from '../src/learning/exercise/generators/index.ts';
import type { NoteAttempt } from '../src/types/music.ts';

describe('Clave 17 WP-C..G: Dedicated Harmony, Arpeggio, Jazz, Blues & Counterpoint Pipelines', () => {
  it('WP-C: chord-progression-v1 supports identification + voice-led performance + alternative valid voicings', () => {
    // Find an identify-progression seed and a perform-progression seed
    let identifyEx = null;
    let performEx = null;
    for (let seed = 1; seed <= 40; seed++) {
      const cfgId = createDefaultGeneratorConfig({
        skillId: 'chord-progressions-diatonic',
        exerciseType: 'chord-identification',
        seed,
        difficulty: 4,
      });
      if (cfgId) {
        const res = defaultExerciseRegistry.generate(cfgId, 1_700_000_000_000);
        if (res.ok && res.exercise.answerPayload.kind === 'chord-progression') {
          if (res.exercise.answerPayload.mode === 'identify-progression' && !identifyEx) {
            identifyEx = res.exercise;
          }
        }
      }
      const cfgPerf = createDefaultGeneratorConfig({
        skillId: 'chord-progressions-diatonic',
        exerciseType: 'hand-coordination',
        seed,
        difficulty: 5,
      });
      if (cfgPerf) {
        const res = defaultExerciseRegistry.generate(cfgPerf, 1_700_000_000_000);
        if (
          res.ok &&
          res.exercise.answerPayload.kind === 'chord-progression' &&
          res.exercise.answerPayload.mode === 'perform-progression' &&
          !performEx
        ) {
          performEx = res.exercise;
        }
      }
      if (identifyEx && performEx) break;
    }

    assert.ok(identifyEx);
    assert.ok(performEx);
    assert.equal(validateGeneratedExercise(identifyEx).valid, true);
    assert.equal(validateGeneratedExercise(performEx).valid, true);

    const idPayload = identifyEx.answerPayload;
    assert.equal(idPayload.kind, 'chord-progression');
    if (idPayload.kind === 'chord-progression') {
      const idOk = evaluateChordProgressionAnswer(identifyEx, {
        selectedChoiceId: idPayload.expectedChoiceId,
      });
      assert.equal(idOk.correct, true);
      assert.equal(idOk.channel, 'identification');
    }

    const perfPayload = performEx.answerPayload;
    assert.equal(perfPayload.kind, 'chord-progression');
    if (perfPayload.kind === 'chord-progression') {
      // Exact voicings pass
      const exactBars = perfPayload.steps.map((s) => [s.bassMidi, ...s.rhMidis]);
      const exactRes = evaluateChordProgressionAnswer(performEx, { playedBarsMidis: exactBars });
      assert.equal(exactRes.correct, true);
      assert.equal(exactRes.channel, 'performance');
      assert.equal(exactRes.alternativeVoicingAccepted, false);

      // Alternative valid RH voicing (reordering pitch classes in higher octave) passes when requireExactVoicing is false
      const altBars = perfPayload.steps.map((s) => [
        s.bassMidi,
        s.rhMidis[0] + 12,
        s.rhMidis[1],
        s.rhMidis[2],
      ]);
      const altRes = evaluateChordProgressionAnswer(performEx, { playedBarsMidis: altBars });
      assert.equal(altRes.correct, true);
      assert.equal(altRes.alternativeVoicingAccepted, true);
    }
  });

  it('WP-D: arpeggio-pattern-v1 evaluates pattern order, chord-tone membership, evenness & discloses ergonomic boundary', () => {
    const cfg = createDefaultGeneratorConfig({
      skillId: 'arpeggio-alberti-patterns',
      exerciseType: 'note-sequence-performance',
      seed: 12,
      difficulty: 5,
    });
    assert.ok(cfg);
    const res = defaultExerciseRegistry.generate(cfg!, 1_700_000_000_000);
    assert.equal(res.ok, true);
    if (!res.ok) return;

    assert.equal(validateGeneratedExercise(res.exercise).valid, true);
    assert.equal(res.exercise.answerPayload.kind, 'arpeggio-pattern');
    if (res.exercise.answerPayload.kind !== 'arpeggio-pattern') return;

    const expectedNotes = res.exercise.expectedNotes ?? [];
    assert.ok(expectedNotes.length >= 4);

    const cleanAttempts: NoteAttempt[] = expectedNotes.map((n, i) => ({
      noteId: n.id,
      expectedMidi: n.midi,
      playedMidi: n.midi,
      judgment: 'perfect',
      timingOffsetMs: 0,
      timestamp: i * 250,
    }));

    const cleanEval = evaluateArpeggioPatternPerformance({
      exercise: res.exercise,
      attempts: cleanAttempts,
      interOnsetMs: [250, 250, 250, 250],
    });
    assert.equal(cleanEval.correct, true);
    assert.equal(cleanEval.patternOrderAccuracy, 1);
    assert.equal(cleanEval.chordToneMembershipAccuracy, 1);
    assert.equal(cleanEval.evennessScore, 1);
    assert.ok(cleanEval.ergonomicDisclosure.toLowerCase().includes('wrist'));

    // Reordered chord tones fail patternOrderAccuracy while preserving chordToneMembershipAccuracy
    const swappedAttempts: NoteAttempt[] = expectedNotes.map((n, i, arr) => ({
      noteId: n.id,
      expectedMidi: n.midi,
      playedMidi: i === 1 && arr.length > 2 ? arr[2].midi : n.midi,
      judgment: i === 1 ? 'miss' : 'perfect',
      timingOffsetMs: 0,
      timestamp: i * 250,
    }));
    const swappedEval = evaluateArpeggioPatternPerformance({
      exercise: res.exercise,
      attempts: swappedAttempts,
      interOnsetMs: [250, 120, 420, 250],
    });
    assert.equal(swappedEval.correct, false);
    assert.ok(swappedEval.errorCategories.includes('wrong-order'));
    assert.ok(swappedEval.chordToneMembershipAccuracy > swappedEval.patternOrderAccuracy);
  });

  it('WP-E: seventh-chord-harmony-v1 separates recognition, shell analysis, construction & ii-V-I performance', () => {
    const seenModes = new Set<string>();
    for (let seed = 1; seed <= 50; seed++) {
      for (const exType of ['chord-identification', 'hand-coordination'] as const) {
        const cfg = createDefaultGeneratorConfig({
          skillId: 'harmony-seventh-chords-jazz',
          exerciseType: exType,
          seed,
          difficulty: exType === 'hand-coordination' ? 9 : 7,
        });
        if (!cfg) continue;
        const res = defaultExerciseRegistry.generate(cfg, 1_700_000_000_000);
        assert.equal(res.ok, true);
        if (!res.ok) continue;
        assert.equal(validateGeneratedExercise(res.exercise).valid, true);
        const p = res.exercise.answerPayload;
        if (p.kind !== 'seventh-chord-harmony') continue;
        seenModes.add(p.mode);

        if (p.mode === 'identify-seventh') {
          const ev = evaluateSeventhChordAnswer(res.exercise, {
            selectedChoiceId: p.expectedChoiceId,
          });
          assert.equal(ev.correct, true);
          assert.equal(ev.taskFocus, 'recognition');
        } else if (p.mode === 'build-shell') {
          const step = p.chords[0];
          const rootLow = 48 + step.rootPc;
          const thirdAbove = 60 + ((step.rootPc + (step.quality === 'maj7' || step.quality === 'dom7' ? 4 : 3)) % 12);
          const seventhAbove =
            60 + ((step.rootPc + (step.quality === 'maj7' ? 11 : 10)) % 12);
          const ev = evaluateSeventhChordAnswer(res.exercise, {
            playedMidis: [rootLow, thirdAbove, seventhAbove],
          });
          assert.equal(ev.correct, true);
          assert.equal(ev.taskFocus, 'analysis');
          assert.equal(ev.shellVoicingValid, true);
        } else if (p.mode === 'build-seventh') {
          const ev = evaluateSeventhChordAnswer(res.exercise, {
            playedMidis: p.expectedMidis,
          });
          assert.equal(ev.correct, true);
          assert.equal(ev.taskFocus, 'construction');
        } else if (p.mode === 'perform-ii-v-i') {
          const barsMidis = p.chords.map((c) => {
            const rootLow = 48 + c.rootPc;
            const guides = c.allMidis.slice(1).filter((m: number) => m >= 55);
            return [rootLow, ...guides];
          });
          const ev = evaluateSeventhChordAnswer(res.exercise, {
            playedBarsMidis: barsMidis,
          });
          assert.equal(ev.taskFocus, 'performance');
          assert.equal(ev.shellVoicingValid, true);
        }
      }
    }

    assert.ok(seenModes.has('identify-seventh'));
    assert.ok(seenModes.has('build-shell'));
    assert.ok(seenModes.has('build-seventh'));
    assert.ok(seenModes.has('perform-ii-v-i'));
  });

  it('WP-F: blues-groove-v1 evaluates blue note, target resolution, swing ratio window & creative phrasing', () => {
    const cfg = createDefaultGeneratorConfig({
      skillId: 'harmony-blues-scale-groove',
      exerciseType: 'hand-coordination',
      seed: 17,
      difficulty: 8,
    });
    assert.ok(cfg);
    const res = defaultExerciseRegistry.generate(cfg!, 1_700_000_000_000);
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(validateGeneratedExercise(res.exercise).valid, true);
    assert.equal(res.exercise.answerPayload.kind, 'blues-groove');
    if (res.exercise.answerPayload.kind !== 'blues-groove') return;

    const p = res.exercise.answerPayload;
    const expectedNotes = res.exercise.expectedNotes ?? [];
    const goodAttempts: NoteAttempt[] = expectedNotes.map((n, i) => ({
      noteId: n.id,
      expectedMidi: n.midi,
      playedMidi: n.midi,
      judgment: 'perfect',
      timingOffsetMs: 0,
      timestamp: i * 250,
    }));

    const goodEval = evaluateBluesGroovePerformance({
      exercise: res.exercise,
      attempts: goodAttempts,
      swingPairRatios: [1.85, 1.95, 1.75],
    });
    assert.equal(goodEval.correct, true);
    assert.equal(goodEval.blueNoteUsed, true);
    assert.equal(goodEval.targetToneResolved, true);
    assert.equal(goodEval.shuffleSubdivisionScore, 1);
    assert.equal(goodEval.lhOstinatoSteadiness, 1);

    // Straight 1.0:1 ratios violate swingRatioWindow [1.45, 2.35]
    const straightEval = evaluateBluesGroovePerformance({
      exercise: res.exercise,
      attempts: goodAttempts,
      swingPairRatios: [1.0, 1.05, 1.02],
    });
    assert.equal(straightEval.correct, false);
    assert.equal(straightEval.shuffleSubdivisionScore, 0);
    assert.ok(straightEval.errorCategories.includes('rhythm-mismatch'));

    // Multi-solution creative phrase using blues scale + blue note + target resolution
    const tonicMidi = 60 + p.scalePitchClasses[0];
    const blueMidi = 60 + p.blueNotePitchClass;
    const fourthMidi = 60 + p.scalePitchClasses[2];
    const creativeEval = evaluateBluesGroovePerformance({
      exercise: res.exercise,
      attempts: goodAttempts.filter((a) => p.leftHandNotes.some((ln) => ln.id === a.noteId)),
      playedRhMidis: [tonicMidi, fourthMidi, blueMidi, tonicMidi],
      swingPairRatios: [1.9, 1.8],
    });
    assert.equal(creativeEval.creativePhraseAccepted, true);
    assert.equal(creativeEval.correct, true);
  });

  it('WP-G: polyphonic-counterpoint-v1 tracks independent streams, staggered entrances & voice crossings', () => {
    const cfg = createDefaultGeneratorConfig({
      skillId: 'two-hand-polyphonic-counterpoint',
      exerciseType: 'hand-coordination',
      seed: 1,
      difficulty: 6,
    });
    assert.ok(cfg);
    const res = defaultExerciseRegistry.generate(cfg!, 1_700_000_000_000);
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(validateGeneratedExercise(res.exercise).valid, true);
    assert.equal(res.exercise.answerPayload.kind, 'polyphonic-counterpoint');
    if (res.exercise.answerPayload.kind !== 'polyphonic-counterpoint') return;

    const expectedNotes = res.exercise.expectedNotes ?? [];
    const cleanAttempts: NoteAttempt[] = expectedNotes.map((n, i) => ({
      noteId: n.id,
      expectedMidi: n.midi,
      playedMidi: n.midi,
      judgment: 'perfect',
      timingOffsetMs: 0,
      timestamp: i * 300,
    }));

    const cleanEval = evaluatePolyphonicCounterpointPerformance({
      exercise: res.exercise,
      attempts: cleanAttempts,
    });
    assert.equal(cleanEval.correct, true);
    assert.equal(cleanEval.upperVoiceAccuracy, 1);
    assert.equal(cleanEval.lowerVoiceAccuracy, 1);
    assert.equal(cleanEval.entranceTimingAccuracy, 1);
    assert.equal(cleanEval.voiceOverlapOrCrossingCount, 0);

    // Trigger a hand/voice register crossing on lower voice entering upper register
    const lowerNote = res.exercise.answerPayload.voices[1].notes[0];
    const crossedAttempts: NoteAttempt[] = cleanAttempts.map((a) =>
      a.noteId === lowerNote.id
        ? { ...a, playedMidi: 72, judgment: 'miss' as const }
        : a
    );
    const crossedEval = evaluatePolyphonicCounterpointPerformance({
      exercise: res.exercise,
      attempts: crossedAttempts,
    });
    assert.equal(crossedEval.correct, false);
    assert.ok(crossedEval.voiceOverlapOrCrossingCount >= 1);
    assert.ok(crossedEval.errorCategories.includes('wrong-hand'));
  });
});
