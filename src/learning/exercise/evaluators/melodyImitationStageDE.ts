import { DimensionEvaluationResult, SkillErrorCategory } from '../../skillTypes';
import { MelodyImitationAnswerPayload } from '../exerciseTypes';
import { formatTriadQualityLabel, parseWrittenNoteName } from '../harmonyTheory';
import { normalizeLabel } from './evaluatorMetadata';
import {
  MelodyImitationAnswerInput,
  MelodyImitationBaseContext,
  MelodyImitationEvaluationOutcome,
} from './melodyImitationTypes';

export function evaluateStageDChordQuality(
  payload: MelodyImitationAnswerPayload,
  input: MelodyImitationAnswerInput,
  base: MelodyImitationBaseContext
): MelodyImitationEvaluationOutcome {
  const taskD = payload.stageDTask!;
  const chosenId = input.selectedOptionId ?? input.selectedChoiceId;
  const targetMidis = taskD.chordMidis ?? payload.expectedMidis;
  const targetPcs = new Set(targetMidis.map((m) => ((m % 12) + 12) % 12));
  const targetSorted = [...targetMidis].sort((a, b) => a - b);
  const targetBassPc = targetSorted.length > 0 ? ((targetSorted[0] % 12) + 12) % 12 : 0;

  let chordQualityCorrect: boolean;
  let inversionCorrect: boolean | undefined = taskD.inversionsTested ? false : undefined;

  if (chosenId) {
    const chosenOpt = taskD.options.find((o) => o.id === chosenId);
    chordQualityCorrect =
      chosenId === taskD.expectedOptionId ||
      (chosenOpt?.chordQuality !== undefined && chosenOpt.chordQuality === taskD.chordQuality);
    if (taskD.inversionsTested) {
      inversionCorrect =
        chosenId === taskD.expectedOptionId &&
        (chosenOpt?.inversion === undefined || chosenOpt.inversion === taskD.inversion);
    }
  } else {
    const played = [...(input.playedChordMidis ?? input.playedMidis ?? [])].sort((a, b) => a - b);
    const playedPcs = new Set(played.map((m) => ((m % 12) + 12) % 12));
    chordQualityCorrect =
      playedPcs.size >= targetPcs.size &&
      Array.from(targetPcs).every((pc) => playedPcs.has(pc)) &&
      Array.from(playedPcs).every((pc) => targetPcs.has(pc));
    if (taskD.inversionsTested) {
      const playedBassPc = played.length > 0 ? ((played[0] % 12) + 12) % 12 : -1;
      inversionCorrect = chordQualityCorrect && playedBassPc === targetBassPc;
    }
  }

  const overallCorrect =
    chordQualityCorrect && (!taskD.inversionsTested || Boolean(inversionCorrect));
  const dimensionResults: DimensionEvaluationResult[] = [
    {
      dimension: 'chord-quality',
      label: 'Chord Quality',
      passed: chordQualityCorrect,
      score: chordQualityCorrect ? 1 : 0,
      required: true,
    },
    ...(taskD.inversionsTested
      ? [
          {
            dimension: 'chord-inversion',
            label: 'Chord Inversion',
            passed: Boolean(inversionCorrect),
            score: inversionCorrect ? 1 : 0,
            required: true,
          },
        ]
      : []),
  ];

  return {
    ...base,
    completed: true,
    correct: overallCorrect,
    accuracy:
      dimensionResults.reduce((s, d) => s + (d.score ?? 0), 0) /
      Math.max(1, dimensionResults.length),
    errorCategories: overallCorrect ? [] : ['wrong-pitch'],
    feedback: overallCorrect
      ? `Correct — ${taskD.rootLabel ?? ''} ${taskD.chordQuality} chord${taskD.inversionsTested ? ` (${formatTriadQualityLabel((taskD.chordQuality as 'major' | 'minor' | 'diminished' | 'augmented') ?? 'major')}, inv ${taskD.inversion})` : ''}.`
      : chordQualityCorrect && taskD.inversionsTested && !inversionCorrect
        ? `Chord quality matched (${taskD.chordQuality}), but check the lowest bass tone for the inversion.`
        : `Listen closely to the chord intervals (target quality: ${taskD.chordQuality}).`,
    pitchErrorCount: overallCorrect ? 0 : 1,
    orderErrorCount: 0,
    octaveErrorCount: 0,
    rhythmErrorCount: 0,
    matchedCount: overallCorrect ? targetMidis.length : 0,
    chordQualityCorrect,
    ...(inversionCorrect !== undefined ? { inversionCorrect } : {}),
    dimensionResults,
  };
}

export function evaluateStageDBassMotion(
  payload: MelodyImitationAnswerPayload,
  input: MelodyImitationAnswerInput,
  base: MelodyImitationBaseContext
): MelodyImitationEvaluationOutcome {
  const taskD = payload.stageDTask!;
  const chosenId = input.selectedOptionId ?? input.selectedChoiceId;
  const seq = taskD.bassSequenceMidis ?? payload.expectedMidis;

  let bassMovementCorrect: boolean;
  if (chosenId) {
    const chosenOpt = taskD.options.find((o) => o.id === chosenId);
    bassMovementCorrect =
      chosenId === taskD.expectedOptionId ||
      (chosenOpt?.bassMotionKind !== undefined && chosenOpt.bassMotionKind === taskD.bassMotionKind);
  } else {
    const played = input.playedMidis ?? [];
    bassMovementCorrect =
      played.length >= seq.length &&
      seq.every((m, idx) => ((played[idx] % 12) + 12) % 12 === ((m % 12) + 12) % 12) &&
      (seq.length < 2 ||
        Math.sign(played[played.length - 1] - played[0]) ===
          Math.sign(seq[seq.length - 1] - seq[0]));
  }

  const dimensionResults: DimensionEvaluationResult[] = [
    {
      dimension: 'bass-movement',
      label: 'Bass Motion & Direction',
      passed: bassMovementCorrect,
      score: bassMovementCorrect ? 1 : 0,
      required: true,
    },
  ];

  return {
    ...base,
    completed: true,
    correct: bassMovementCorrect,
    accuracy: bassMovementCorrect ? 1 : 0,
    errorCategories: bassMovementCorrect ? [] : ['wrong-pitch'],
    feedback: bassMovementCorrect
      ? `Accurate bass movement recognition (${taskD.progressionRelationLabel ?? taskD.bassMotionKind}).`
      : `Listen to the bass contour again (${taskD.progressionRelationLabel ?? taskD.bassMotionKind}).`,
    pitchErrorCount: bassMovementCorrect ? 0 : 1,
    orderErrorCount: 0,
    octaveErrorCount: 0,
    rhythmErrorCount: 0,
    matchedCount: bassMovementCorrect ? seq.length : 0,
    bassMovementCorrect,
    dimensionResults,
  };
}

export function evaluateStageEMelodicDictation(
  payload: MelodyImitationAnswerPayload,
  input: MelodyImitationAnswerInput,
  base: MelodyImitationBaseContext
): MelodyImitationEvaluationOutcome {
  const focus = payload.stageEDictation!.remediationFocus ?? 'full';
  const expectedEvents =
    payload.stageEDictation!.melodicEvents ??
    payload.notes.map((n, idx) => ({
      index: idx,
      midi: n.midi,
      noteName: n.noteName,
      durationBeats: n.durationBeats,
    }));
  const submitted = input.transcribedEvents!;

  if (submitted.length < expectedEvents.length) {
    return {
      ...base,
      completed: false,
      correct: false,
      accuracy: Math.round((submitted.length / Math.max(1, expectedEvents.length)) * 100) / 100,
      errorCategories: ['missed-note'],
      feedback: `Entered ${submitted.length} of ${expectedEvents.length} dictation events — finish constructing the full phrase.`,
      pitchErrorCount: 0,
      orderErrorCount: 0,
      octaveErrorCount: 0,
      rhythmErrorCount: 0,
      matchedCount: 0,
    };
  }

  const allowEnharmonic = payload.acceptEnharmonicPitchClass !== false;
  let pitchMatched = 0;
  let rhythmMatched = 0;
  let spellingMismatch = false;

  for (let i = 0; i < expectedEvents.length; i++) {
    const exp = expectedEvents[i];
    const sub = submitted[i];
    const parsed = parseWrittenNoteName(sub.pitchName, payload.clef);
    if (parsed && parsed.midi === exp.midi) {
      const expSpell = payload.notes[i];
      if (
        allowEnharmonic ||
        !expSpell ||
        (parsed.letter === expSpell.letter && parsed.accidental === expSpell.accidental)
      ) {
        pitchMatched++;
      } else {
        spellingMismatch = true;
      }
    }
    if (Math.abs(sub.durationBeats - exp.durationBeats) <= 0.125) {
      rhythmMatched++;
    }
  }

  const pitchScore = Math.round((pitchMatched / expectedEvents.length) * 100) / 100;
  const rhythmScore = Math.round((rhythmMatched / expectedEvents.length) * 100) / 100;
  const pitchPassed = pitchMatched === expectedEvents.length;
  const rhythmPassed = rhythmMatched === expectedEvents.length;

  const correct =
    focus === 'pitch-only'
      ? pitchPassed
      : focus === 'rhythm-only'
        ? rhythmPassed
        : pitchPassed && rhythmPassed;
  const accuracy =
    focus === 'pitch-only'
      ? pitchScore
      : focus === 'rhythm-only'
        ? rhythmScore
        : Math.round(((pitchScore + rhythmScore) / 2) * 100) / 100;

  const dimensionResults: DimensionEvaluationResult[] = [
    {
      dimension: 'dictation-pitch',
      label: 'Melodic Pitch Transcription',
      passed: pitchPassed,
      score: pitchScore,
      required: focus !== 'rhythm-only',
    },
    {
      dimension: 'dictation-rhythm',
      label: 'Melodic Rhythm Transcription',
      passed: rhythmPassed,
      score: rhythmScore,
      required: focus !== 'pitch-only',
    },
  ];
  const errorCategories: SkillErrorCategory[] = [];
  if (focus !== 'rhythm-only' && !pitchPassed) errorCategories.push('wrong-pitch');
  if (focus !== 'pitch-only' && !rhythmPassed) errorCategories.push('rhythm-mismatch');

  return {
    ...base,
    completed: true,
    correct,
    accuracy,
    errorCategories,
    feedback: correct
      ? `Accurate melodic dictation (pitch ${Math.round(pitchScore * 100)}%, rhythm ${Math.round(rhythmScore * 100)}%).`
      : spellingMismatch
        ? `Pitch sound matched, but check ${payload.keyLabel} enharmonic spelling.`
        : !pitchPassed && !rhythmPassed
          ? `Pitch (${pitchMatched}/${expectedEvents.length}) and rhythm (${rhythmMatched}/${expectedEvents.length}) both need another listen.`
          : !pitchPassed
            ? `Rhythm matched (${rhythmMatched}/${expectedEvents.length}), while ${expectedEvents.length - pitchMatched} pitch(es) missed.`
            : `All pitches matched! Check note durations (${expectedEvents.map((e) => e.durationBeats).join(' – ')} beats).`,
    pitchErrorCount: expectedEvents.length - pitchMatched,
    orderErrorCount: 0,
    octaveErrorCount: 0,
    rhythmErrorCount: expectedEvents.length - rhythmMatched,
    matchedCount: pitchMatched,
    pitchScore,
    rhythmScore,
    dimensionResults,
  };
}

function scoreHarmonicEvents(
  events: NonNullable<NonNullable<MelodyImitationAnswerPayload['stageEDictation']>['harmonicEvents']>,
  answers: NonNullable<MelodyImitationAnswerInput['harmonicAnswers']>
) {
  let bassTested = 0;
  let bassRight = 0;
  let rootTested = 0;
  let rootRight = 0;
  let qualityTested = 0;
  let qualityRight = 0;
  let romanTested = 0;
  let romanRight = 0;
  const harmonicEventResults: NonNullable<MelodyImitationEvaluationOutcome['harmonicEventResults']> =
    [];

  for (let i = 0; i < events.length; i++) {
    const exp = events[i];
    const ans = answers.find((a) => a.eventIndex === exp.eventIndex) ?? answers[i];
    const row: NonNullable<MelodyImitationEvaluationOutcome['harmonicEventResults']>[number] = {
      eventIndex: exp.eventIndex,
    };
    if (ans.bassNoteName && ans.bassNoteName.trim()) {
      bassTested++;
      const parsed = parseWrittenNoteName(ans.bassNoteName.trim(), 'bass');
      const ok = Boolean(
        parsed && ((parsed.midi % 12) + 12) % 12 === ((exp.bassMidi % 12) + 12) % 12
      );
      row.bassCorrect = ok;
      if (ok) bassRight++;
    }
    if (ans.rootLabel && ans.rootLabel.trim()) {
      rootTested++;
      const ok = normalizeLabel(ans.rootLabel) === normalizeLabel(exp.rootLabel);
      row.rootCorrect = ok;
      if (ok) rootRight++;
    }
    if (ans.quality && ans.quality.trim()) {
      qualityTested++;
      const ok = ans.quality.trim().toLowerCase() === exp.quality.toLowerCase();
      row.qualityCorrect = ok;
      if (ok) qualityRight++;
    }
    if (ans.romanNumeral && ans.romanNumeral.trim()) {
      romanTested++;
      const ok = ans.romanNumeral.trim().toLowerCase() === exp.romanNumeral.trim().toLowerCase();
      row.romanCorrect = ok;
      if (ok) romanRight++;
    }
    harmonicEventResults.push(row);
  }

  const dimensionResults: DimensionEvaluationResult[] = [];
  if (bassTested > 0) {
    dimensionResults.push({
      dimension: 'harmonic-bass',
      label: 'Bass Line Pitch',
      passed: bassRight === events.length,
      score: Math.round((bassRight / events.length) * 100) / 100,
      required: true,
    });
  }
  if (rootTested > 0) {
    dimensionResults.push({
      dimension: 'harmonic-root',
      label: 'Chord Roots',
      passed: rootRight === events.length,
      score: Math.round((rootRight / events.length) * 100) / 100,
      required: true,
    });
  }
  if (qualityTested > 0) {
    dimensionResults.push({
      dimension: 'harmonic-quality',
      label: 'Chord Qualities',
      passed: qualityRight === events.length,
      score: Math.round((qualityRight / events.length) * 100) / 100,
      required: true,
    });
  }
  if (romanTested > 0) {
    dimensionResults.push({
      dimension: 'harmonic-roman',
      label: 'Roman Function',
      passed: romanRight === events.length,
      score: Math.round((romanRight / events.length) * 100) / 100,
      required: true,
    });
  }

  return { harmonicEventResults, dimensionResults };
}

export function evaluateStageEHarmonicDictation(
  payload: MelodyImitationAnswerPayload,
  input: MelodyImitationAnswerInput,
  base: MelodyImitationBaseContext
): MelodyImitationEvaluationOutcome {
  const events = payload.stageEDictation!.harmonicEvents ?? [];
  const answers = input.harmonicAnswers!;

  if (answers.length < events.length) {
    return {
      ...base,
      completed: false,
      correct: false,
      accuracy: Math.round((answers.length / Math.max(1, events.length)) * 100) / 100,
      errorCategories: ['missed-note'],
      feedback: `Entered ${answers.length} of ${events.length} chords — complete the harmonic progression.`,
      pitchErrorCount: 0,
      orderErrorCount: 0,
      octaveErrorCount: 0,
      rhythmErrorCount: 0,
      matchedCount: 0,
    };
  }

  const { harmonicEventResults, dimensionResults } = scoreHarmonicEvents(events, answers);

  if (dimensionResults.length === 0) {
    return {
      ...base,
      completed: false,
      correct: false,
      accuracy: 0,
      errorCategories: ['unsupported-input'],
      feedback: 'Enter bass notes, chord roots, qualities, or Roman numerals for each chord event.',
      pitchErrorCount: 0,
      orderErrorCount: 0,
      octaveErrorCount: 0,
      rhythmErrorCount: 0,
      matchedCount: 0,
      invalidationReason: 'No harmonic dictation dimensions were supplied.',
    };
  }

  const avgScore =
    Math.round(
      (dimensionResults.reduce((s, d) => s + (d.score ?? 0), 0) / dimensionResults.length) * 100
    ) / 100;
  const allPassed = dimensionResults.every((d) => d.passed);

  return {
    ...base,
    completed: true,
    correct: allPassed,
    accuracy: avgScore,
    errorCategories: allPassed ? [] : ['wrong-pitch'],
    feedback: allPassed
      ? `Harmonic dictation verified (${events.map((e) => e.romanNumeral).join(' – ')} in ${payload.keyLabel}).`
      : `Partial harmonic credit (${Math.round(avgScore * 100)}%): ${dimensionResults.map((d) => `${d.label}: ${Math.round((d.score ?? 0) * 100)}%`).join(' · ')}.`,
    pitchErrorCount: allPassed ? 0 : 1,
    orderErrorCount: 0,
    octaveErrorCount: 0,
    rhythmErrorCount: 0,
    matchedCount: Math.round(avgScore * events.length),
    harmonicEventResults,
    dimensionResults,
  };
}

export function evaluateWrittenTranscriptionChannel(
  payload: MelodyImitationAnswerPayload,
  names: readonly string[],
  base: MelodyImitationBaseContext
): MelodyImitationEvaluationOutcome {
  if (names.length < payload.expectedMidis.length) {
    return {
      ...base,
      completed: false,
      correct: false,
      accuracy: Math.round((names.length / Math.max(1, payload.expectedMidis.length)) * 100) / 100,
      errorCategories: ['missed-note'],
      feedback: `Transcribed ${names.length} of ${payload.expectedMidis.length} notes — complete the phrase.`,
      pitchErrorCount: 0,
      orderErrorCount: 0,
      octaveErrorCount: 0,
      rhythmErrorCount: 0,
      matchedCount: 0,
    };
  }

  const trimmedNames = names.slice(0, payload.expectedMidis.length);
  const parsedList = trimmedNames.map((n) => parseWrittenNoteName(n, payload.clef));
  if (parsedList.some((p) => p === null)) {
    return {
      ...base,
      completed: false,
      correct: false,
      accuracy: 0,
      errorCategories: ['wrong-pitch'],
      feedback: 'Use standard note names with octave (such as F#4 or Bb4) for transcription.',
      pitchErrorCount: 1,
      orderErrorCount: 0,
      octaveErrorCount: 0,
      rhythmErrorCount: 0,
      matchedCount: 0,
    };
  }

  const allowEnharmonic = payload.acceptEnharmonicPitchClass !== false;
  let enharmonicUsed = false;
  let matchedMidiCount = 0;
  let firstSpellingMismatch: string | null = null;
  let firstPitchMismatch: string | null = null;

  for (let i = 0; i < payload.notes.length; i++) {
    const exp = payload.notes[i];
    const parsed = parsedList[i]!;
    if (parsed.midi === exp.midi) {
      matchedMidiCount++;
      const sameSpelling = parsed.letter === exp.letter && parsed.accidental === exp.accidental;
      if (!sameSpelling) {
        enharmonicUsed = true;
        if (!allowEnharmonic && !firstSpellingMismatch) {
          firstSpellingMismatch = `Note ${i + 1}: ${parsed.noteName} sounds the same pitch as ${exp.noteName}, but ${payload.keyLabel} notation spells it ${exp.noteName}.`;
        }
      }
    } else if (!firstPitchMismatch) {
      firstPitchMismatch = `Note ${i + 1}: transcribed ${parsed.noteName} instead of ${exp.noteName}.`;
    }
  }

  if (matchedMidiCount === payload.notes.length && (allowEnharmonic || !firstSpellingMismatch)) {
    const phraseNames = payload.notes.map((n) => n.noteName).join(' – ');
    return {
      ...base,
      completed: true,
      correct: true,
      accuracy: 1,
      errorCategories: [],
      feedback: enharmonicUsed
        ? `Accurate pitch transcription (${trimmedNames.join(' – ')}, enharmonically equivalent to ${phraseNames}).`
        : `Exact dictation — ${phraseNames} matches both pitch and ${payload.keyLabel} spelling.`,
      pitchErrorCount: 0,
      orderErrorCount: 0,
      octaveErrorCount: 0,
      rhythmErrorCount: 0,
      matchedCount: matchedMidiCount,
      enharmonicAccepted: enharmonicUsed,
    };
  }

  if (firstSpellingMismatch && !firstPitchMismatch) {
    return {
      ...base,
      completed: false,
      correct: false,
      accuracy: Math.round(((payload.notes.length - 1) / payload.notes.length) * 100) / 100,
      errorCategories: ['wrong-pitch'],
      feedback: firstSpellingMismatch,
      pitchErrorCount: 1,
      orderErrorCount: 0,
      octaveErrorCount: 0,
      rhythmErrorCount: 0,
      matchedCount: matchedMidiCount,
      enharmonicAccepted: false,
    };
  }

  return {
    ...base,
    completed: false,
    correct: false,
    accuracy: Math.round((matchedMidiCount / payload.notes.length) * 100) / 100,
    errorCategories: ['wrong-pitch'],
    feedback: firstPitchMismatch ?? 'Check the transcribed pitches against the phrase contour.',
    pitchErrorCount: payload.notes.length - matchedMidiCount,
    orderErrorCount: 0,
    octaveErrorCount: 0,
    rhythmErrorCount: 0,
    matchedCount: matchedMidiCount,
    enharmonicAccepted: false,
  };
}
