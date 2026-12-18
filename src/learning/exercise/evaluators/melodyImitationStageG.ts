import { midiToNoteName } from '../../../utils/musicTheory';
import { MelodyImitationAnswerPayload } from '../exerciseTypes';
import {
  MelodyImitationBaseContext,
  MelodyImitationEvaluationOutcome,
} from './melodyImitationTypes';

export function evaluateStageGHarmonizationChoice(
  payload: MelodyImitationAnswerPayload,
  selectedHarmonizationId: string,
  base: MelodyImitationBaseContext
): MelodyImitationEvaluationOutcome {
  const gTask = payload.stageGCreative!;
  const opt = gTask.harmonizationOptions?.find((o) => o.id === selectedHarmonizationId);
  if (!opt) {
    return {
      ...base,
      completed: false,
      correct: false,
      accuracy: 0,
      errorCategories: ['unsupported-input'],
      feedback: 'Select or build a chord progression to harmonize the melody.',
      pitchErrorCount: 0,
      orderErrorCount: 0,
      octaveErrorCount: 0,
      rhythmErrorCount: 0,
      matchedCount: 0,
      invalidationReason: 'Unknown harmonization choice ID.',
    };
  }

  const tonicPc = gTask.tonicPitchClass;
  const endsOnTonicChord =
    opt.chordPitchClassSets[opt.chordPitchClassSets.length - 1]?.includes(tonicPc) ?? false;
  const constraintChecks = [
    {
      id: 'harmonic-melody-fit',
      label: 'Melody downbeat chord-tone alignment',
      required: true,
      passed: opt.isValid,
      detail: opt.rationale,
    },
    {
      id: 'cadence-resolution',
      label: 'Resolves onto tonic chord at final bar',
      required: true,
      passed: endsOnTonicChord,
      detail: endsOnTonicChord ? 'Final bar supports tonic.' : 'Final chord omits the tonic.',
    },
  ];
  const passed = opt.isValid && endsOnTonicChord;

  return {
    ...base,
    completed: true,
    correct: passed,
    accuracy: passed ? 1 : endsOnTonicChord ? 0.5 : 0,
    errorCategories: passed ? [] : ['wrong-pitch'],
    feedback: passed
      ? `Valid harmonization accepted (${opt.label}): ${opt.rationale}`
      : `Harmonization clash (${opt.label}): ${opt.rationale}`,
    pitchErrorCount: passed ? 0 : 1,
    orderErrorCount: 0,
    octaveErrorCount: 0,
    rhythmErrorCount: 0,
    matchedCount: passed ? gTask.backingChords.length : 0,
    creativeResolutionAccepted: passed,
    constraintChecks,
    dimensionResults: constraintChecks.map((c) => ({
      dimension: c.id,
      label: c.label,
      passed: c.passed,
      score: c.passed ? 1 : 0,
      detail: c.detail,
      required: c.required,
    })),
  };
}

export function evaluateStageGHarmonizationKeyboard(
  payload: MelodyImitationAnswerPayload,
  playedBars: ReadonlyArray<{ measureIndex: number; chordPitchClasses: readonly number[] }>,
  base: MelodyImitationBaseContext
): MelodyImitationEvaluationOutcome {
  const gTask = payload.stageGCreative!;
  const barCount = gTask.backingChords.length;

  if (playedBars.length < barCount) {
    return {
      ...base,
      completed: false,
      correct: false,
      accuracy: Math.round((playedBars.length / Math.max(1, barCount)) * 100) / 100,
      errorCategories: ['missed-note'],
      feedback: `Harmonized ${playedBars.length} of ${barCount} bars — complete the cadence.`,
      pitchErrorCount: 0,
      orderErrorCount: 0,
      octaveErrorCount: 0,
      rhythmErrorCount: 0,
      matchedCount: 0,
    };
  }

  const scaleSet = new Set(gTask.allowedScalePitchClasses);
  let barsAligned = 0;
  for (let b = 0; b < barCount; b++) {
    const barCh = playedBars.find((x) => x.measureIndex === b) ?? playedBars[b];
    const pcSet = new Set(barCh.chordPitchClasses.map((pc) => ((pc % 12) + 12) % 12));
    const melodyPc = (((gTask.promptMelodyMidis[b * 2] ?? gTask.promptMelodyMidis[0]) % 12) + 12) % 12;
    const inKey = Array.from(pcSet).every((pc) => scaleSet.has(pc));
    if (pcSet.size >= 2 && inKey && pcSet.has(melodyPc)) {
      barsAligned++;
    }
  }

  const finalChordPcs = new Set(
    (playedBars[barCount - 1]?.chordPitchClasses ?? []).map((pc) => ((pc % 12) + 12) % 12)
  );
  const resolvesToTonic = finalChordPcs.has(gTask.tonicPitchClass);
  const fitScore = Math.round((barsAligned / Math.max(1, barCount)) * 100) / 100;
  const passed = barsAligned === barCount && resolvesToTonic;

  const constraintChecks = [
    {
      id: 'harmonic-fit',
      label: 'Diatonic chords support melody downbeats',
      required: true,
      passed: barsAligned === barCount,
      detail: `${barsAligned}/${barCount} bars aligned with the melody's strong-beat pitch.`,
    },
    {
      id: 'cadence-resolution',
      label: 'Resolves onto tonic triad tone at final bar',
      required: true,
      passed: resolvesToTonic,
      detail: resolvesToTonic ? 'Final chord resolves to tonic.' : 'Final chord must contain the tonic.',
    },
  ];

  return {
    ...base,
    completed: true,
    correct: passed,
    accuracy: Math.round(((fitScore + (resolvesToTonic ? 1 : 0)) / 2) * 100) / 100,
    errorCategories: passed ? [] : ['wrong-pitch'],
    feedback: passed
      ? `Harmonization constraints satisfied across all ${barCount} bars in ${gTask.keyLabel}.`
      : `${barsAligned}/${barCount} bars aligned cleanly${resolvesToTonic ? '' : ' and final cadence needs tonic resolution'}.`,
    pitchErrorCount: barCount - barsAligned,
    orderErrorCount: 0,
    octaveErrorCount: 0,
    rhythmErrorCount: 0,
    matchedCount: barsAligned,
    creativeResolutionAccepted: passed,
    constraintChecks,
    dimensionResults: constraintChecks.map((c) => ({
      dimension: c.id,
      label: c.label,
      passed: c.passed,
      score: c.passed ? 1 : 0,
      detail: c.detail,
      required: c.required,
    })),
  };
}

export function evaluateStageGImprovisation(
  payload: MelodyImitationAnswerPayload,
  played: readonly number[],
  base: MelodyImitationBaseContext
): MelodyImitationEvaluationOutcome {
  const gTask = payload.stageGCreative!;
  const rubric = gTask.improvisationConstraints!;

  if (played.length < rubric.minNotes) {
    return {
      ...base,
      completed: false,
      correct: false,
      accuracy: Math.round((played.length / rubric.minNotes) * 100) / 100,
      errorCategories: ['missed-note'],
      feedback: `Improvised ${played.length} of ${rubric.minNotes} minimum notes in ${gTask.keyLabel}.`,
      pitchErrorCount: 0,
      orderErrorCount: 0,
      octaveErrorCount: 0,
      rhythmErrorCount: 0,
      matchedCount: 0,
    };
  }

  const scaleSet = new Set(gTask.allowedScalePitchClasses);
  const backingChordPcs = new Set(gTask.backingChords.flatMap((b) => b.chordPitchClasses));
  const scaleHits = played.filter((m) => scaleSet.has(((m % 12) + 12) % 12)).length;
  const chordToneHits = played.filter((m) => backingChordPcs.has(((m % 12) + 12) % 12)).length;
  const distinctPcs = new Set(played.map((m) => ((m % 12) + 12) % 12)).size;
  const scaleRatio = scaleHits / played.length;
  const chordToneRatio = chordToneHits / played.length;
  const lastPc = ((played[played.length - 1] % 12) + 12) % 12;
  const endsOnTarget = rubric.requiredEndPitchClasses.includes(lastPc);
  const smoothLeading = played.every(
    (m, idx) => idx === 0 || Math.abs(m - played[idx - 1]) <= rubric.maxConsecutiveLeapSemitones
  );

  const constraintChecks = [
    {
      id: 'scale-membership',
      label: `${gTask.keyLabel} scale membership (>= ${Math.round(rubric.minScaleMembershipRatio * 100)}%)`,
      required: true,
      passed: scaleRatio >= rubric.minScaleMembershipRatio,
      detail: `${scaleHits}/${played.length} notes belong to ${gTask.keyLabel}.`,
    },
    {
      id: 'chord-tone-landing',
      label: `Backing chord-tone alignment (>= ${Math.round(rubric.minChordToneRatio * 100)}%)`,
      required: true,
      passed: chordToneRatio >= rubric.minChordToneRatio,
      detail: `${chordToneHits}/${played.length} notes align with backing chord tones.`,
    },
    {
      id: 'pitch-variety',
      label: `Melodic variety (>= ${rubric.minDistinctPitchClasses} distinct pitches)`,
      required: true,
      passed: distinctPcs >= rubric.minDistinctPitchClasses,
      detail: `Used ${distinctPcs} distinct pitch classes.`,
    },
    {
      id: 'voice-leading',
      label: `Controlled melodic leaps (<= ${rubric.maxConsecutiveLeapSemitones} semitones)`,
      required: true,
      passed: smoothLeading,
      detail: smoothLeading ? 'All intervals stay within an octave.' : 'Contains a leap wider than an octave.',
    },
    {
      id: 'tonal-resolution',
      label: 'Resolves phrase onto tonic or dominant',
      required: true,
      passed: endsOnTarget,
      detail: endsOnTarget ? 'Ended on a valid tonal resolution pitch.' : 'Final note leaves the phrase unresolved.',
    },
  ];

  const passedCount = constraintChecks.filter((c) => c.passed).length;
  const allPassed = passedCount === constraintChecks.length;
  const accuracy = Math.round((passedCount / constraintChecks.length) * 100) / 100;

  return {
    ...base,
    completed: true,
    correct: allPassed,
    accuracy,
    errorCategories: allPassed ? [] : ['wrong-pitch'],
    feedback: allPassed
      ? `Improvisation satisfied all ${constraintChecks.length} musical constraints in ${gTask.keyLabel} (${played.map((m) => midiToNoteName(m, payload.preferFlats)).join(' – ')}).`
      : `Improvisation met ${passedCount}/${constraintChecks.length} constraints: ${constraintChecks.filter((c) => !c.passed).map((c) => c.label).join('; ')}.`,
    pitchErrorCount: allPassed ? 0 : constraintChecks.length - passedCount,
    orderErrorCount: 0,
    octaveErrorCount: 0,
    rhythmErrorCount: 0,
    matchedCount: scaleHits,
    creativeResolutionAccepted: allPassed,
    constraintChecks,
    dimensionResults: constraintChecks.map((c) => ({
      dimension: c.id,
      label: c.label,
      passed: c.passed,
      score: c.passed ? 1 : 0,
      detail: c.detail,
      required: c.required,
    })),
  };
}
