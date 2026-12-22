import { createTimeline, getBeatAt } from '../../../engine/timingEngine';
import type { SustainChangeEvent } from '../../../midi/midiEventNormalizer';
import { assessMusicalPerformance } from '../../performanceAssessment';
import { SkillErrorCategory } from '../../skillTypes';
import { GeneratedExercise, PedalingAnswerPayload } from '../exerciseTypes';
import { ExerciseEvaluationOutcome, attachOutcomeMetadata } from './evaluatorMetadata';

export interface PedalingTransitionResult {
  measureIndex: number;
  chordSymbol: string;
  status: 'clean' | 'blur' | 'dry-gap' | 'missed';
  releaseBeat: number | null;
  catchBeat: number | null;
}

export interface PedalingEvaluationOutcome extends ExerciseEvaluationOutcome {
  cleanTransitionCount: number;
  blurCount: number;
  dryGapCount: number;
  missedChangeCount: number;
  stuckPedalDetected: boolean;
  disconnectedMidExercise: boolean;
  transitions: PedalingTransitionResult[];
  cc64HardwareTested: true;
  measuresHalfPedalAndFootTechnique: false;
  measurementNote: string;
}

function normalizePedalingEvents(
  sustainEvents: readonly SustainChangeEvent[],
  timelineStartMs: number,
  countInBeats: number,
  tempoBpm: number
) {
  const timeline = createTimeline(-countInBeats, tempoBpm, true, timelineStartMs);
  const rawMapped = sustainEvents
    .map((ev, index) => ({
      ...ev,
      beat: getBeatAt(timeline, ev.timestampMs),
      seq: ev.eventSeq ?? index,
    }))
    .sort((a, b) => a.beat - b.beat || a.seq - b.seq);

  // Deduplicate consecutive repeated identical state messages (Spec 3.3) while always retaining disconnect events
  const mappedEvents: typeof rawMapped = [];
  let lastNonDisconnectActive: boolean | null = null;
  for (const ev of rawMapped) {
    if (ev.source === 'system-disconnect') {
      mappedEvents.push(ev);
      continue;
    }
    if (lastNonDisconnectActive === ev.active) continue;
    lastNonDisconnectActive = ev.active;
    mappedEvents.push(ev);
  }
  return mappedEvents;
}

function scorePedalingWindows(
  payload: PedalingAnswerPayload,
  mappedEvents: ReturnType<typeof normalizePedalingEvents>
) {
  const transitions: PedalingTransitionResult[] = [];
  let cleanTransitionCount = 0;
  let blurCount = 0;
  let dryGapCount = 0;
  let missedChangeCount = 0;

  for (let i = 0; i < payload.sustainWindows.length; i++) {
    const win = payload.sustainWindows[i];
    if (i === 0) {
      const openingCatch = mappedEvents.find(
        (ev) =>
          ev.active &&
          ev.beat >= win.catchWindowStartBeat - 0.5 &&
          ev.beat <= win.catchWindowEndBeat + 0.5
      );
      const status = openingCatch ? 'clean' : 'missed';
      if (status === 'clean') cleanTransitionCount++;
      else missedChangeCount++;
      transitions.push({
        measureIndex: win.measureIndex,
        chordSymbol: win.chordSymbol,
        status,
        releaseBeat: null,
        catchBeat: openingCatch ? Math.round(openingCatch.beat * 100) / 100 : null,
      });
      continue;
    }

    const releaseToleranceEarly = 0.45;
    const releaseToleranceLate = 0.35;
    const releaseEventsNearBar = mappedEvents.filter(
      (ev) =>
        !ev.active &&
        ev.source !== 'system-disconnect' &&
        ev.beat >= win.attackBeat - 1.5 &&
        ev.beat <= win.attackBeat + 1.25
    );
    const releaseEv = releaseEventsNearBar[0] ?? null;
    const catchEv = mappedEvents.find(
      (ev) =>
        ev.active &&
        ev.beat >= (releaseEv ? releaseEv.beat : win.catchWindowStartBeat - 0.25) &&
        ev.beat <= win.catchWindowEndBeat + 0.4
    );

    if (!releaseEv || !catchEv) {
      missedChangeCount++;
      transitions.push({
        measureIndex: win.measureIndex,
        chordSymbol: win.chordSymbol,
        status: 'missed',
        releaseBeat: releaseEv ? Math.round(releaseEv.beat * 100) / 100 : null,
        catchBeat: catchEv ? Math.round(catchEv.beat * 100) / 100 : null,
      });
      continue;
    }

    if (releaseEv.beat > win.releaseWindowEndBeat + releaseToleranceLate) {
      blurCount++;
      transitions.push({
        measureIndex: win.measureIndex,
        chordSymbol: win.chordSymbol,
        status: 'blur',
        releaseBeat: Math.round(releaseEv.beat * 100) / 100,
        catchBeat: Math.round(catchEv.beat * 100) / 100,
      });
    } else if (
      releaseEv.beat < win.releaseWindowStartBeat - releaseToleranceEarly ||
      catchEv.beat - releaseEv.beat > 1.2
    ) {
      dryGapCount++;
      transitions.push({
        measureIndex: win.measureIndex,
        chordSymbol: win.chordSymbol,
        status: 'dry-gap',
        releaseBeat: Math.round(releaseEv.beat * 100) / 100,
        catchBeat: Math.round(catchEv.beat * 100) / 100,
      });
    } else {
      cleanTransitionCount++;
      transitions.push({
        measureIndex: win.measureIndex,
        chordSymbol: win.chordSymbol,
        status: 'clean',
        releaseBeat: Math.round(releaseEv.beat * 100) / 100,
        catchBeat: Math.round(catchEv.beat * 100) / 100,
      });
    }
  }

  return { transitions, cleanTransitionCount, blurCount, dryGapCount, missedChangeCount };
}

export function evaluatePedalingPerformance(
  exercise: GeneratedExercise,
  input: {
    sustainEvents: readonly SustainChangeEvent[];
    timelineStartMs: number;
    countInBeats?: number;
    tempoBpm?: number;
    noteAccuracy?: number;
    usedHint?: boolean;
  }
): PedalingEvaluationOutcome {
  if (exercise.answerPayload.kind !== 'pedaling') {
    throw new Error(`Expected pedaling payload, received ${exercise.answerPayload.kind}.`);
  }

  const payload: PedalingAnswerPayload = exercise.answerPayload;
  const tempoBpm = input.tempoBpm ?? payload.tempoBpm;
  const countInBeats = input.countInBeats ?? 0;
  const usedHint = Boolean(input.usedHint);

  const mappedEvents = normalizePedalingEvents(
    input.sustainEvents,
    input.timelineStartMs,
    countInBeats,
    tempoBpm
  );
  const disconnectedMidExercise = mappedEvents.some((ev) => ev.source === 'system-disconnect');
  const nonDisconnectEvents = mappedEvents.filter((ev) => ev.source !== 'system-disconnect');
  const missingInput = nonDisconnectEvents.length === 0 && !disconnectedMidExercise;
  const lastEvent = mappedEvents[mappedEvents.length - 1];
  const stuckPedalDetected = Boolean(lastEvent && lastEvent.active && !disconnectedMidExercise);

  const { transitions, cleanTransitionCount, blurCount, dryGapCount, missedChangeCount } =
    missingInput
      ? {
          transitions: [] as PedalingTransitionResult[],
          cleanTransitionCount: 0,
          blurCount: 0,
          dryGapCount: 0,
          missedChangeCount: 0,
        }
      : scorePedalingWindows(payload, mappedEvents);

  const totalTransitions = Math.max(1, payload.sustainWindows.length);
  const pedalRatio = missingInput
    ? 0
    : (cleanTransitionCount + dryGapCount * 0.5 + blurCount * 0.4) / totalTransitions;
  const blendedAccuracy = missingInput
    ? 0
    : input.noteAccuracy !== undefined
      ? pedalRatio * 0.7 + Math.max(0, Math.min(1, input.noteAccuracy)) * 0.3
      : pedalRatio;
  const accuracy = Math.max(0, Math.min(1, Math.round(blendedAccuracy * 100) / 100));

  const errorSet = new Set<SkillErrorCategory>();
  if (blurCount > 0) errorSet.add('long-duration');
  if (dryGapCount > 0) errorSet.add('short-duration');
  if (missedChangeCount > 0) errorSet.add('missed-note');
  if (blurCount > 0 || dryGapCount > 0) errorSet.add('rhythm-mismatch');
  if (disconnectedMidExercise || missingInput) errorSet.add('unsupported-input');

  const correct =
    !disconnectedMidExercise &&
    !missingInput &&
    missedChangeCount === 0 &&
    blurCount === 0 &&
    accuracy >= 0.8;

  let feedback: string;
  if (disconnectedMidExercise) {
    feedback =
      'MIDI pedal connection dropped mid-exercise. Reconnect your USB MIDI controller and release any held sustain before trying again.';
  } else if (missingInput) {
    feedback =
      'No damper-pedal input was observed. Connect a MIDI sustain pedal or use Spacebar/the pedal control while running the exercise — unobserved actions are not graded as failures.';
  } else if (correct) {
    feedback = `Clean syncopated legato pedal transitions across all ${payload.bars} bars (${cleanTransitionCount}/${totalTransitions} clean). Evaluates binary CC64 transitions; half-pedal depth and pedal technique are not measured.`;
  } else if (blurCount > 0) {
    feedback = `Harmonic blur detected on ${blurCount} chord ${blurCount === 1 ? 'change' : 'changes'} — release the damper slightly earlier on the new chord attack before catching again.`;
  } else if (dryGapCount > 0) {
    feedback = `Early release left a dry gap on ${dryGapCount} ${dryGapCount === 1 ? 'change' : 'changes'} — hold the pedal until the exact moment your fingers strike the next chord.`;
  } else {
    feedback = `Recorded ${cleanTransitionCount} of ${totalTransitions} clean sustain transitions. Lift on the chord change and re-depress right after striking the keys.`;
  }

  const performanceReport = assessMusicalPerformance({
    expectedNotes: exercise.expectedNotes ?? payload.expectedNotes ?? [],
    attempts: [],
    tempoBpm,
    timeSignature: payload.timeSignature,
    practiceMode: 'flow',
    piece: exercise.piece,
    sustainWindows: payload.sustainWindows,
    sustainEvents: nonDisconnectEvents,
    pedalingSummary: {
      cleanTransitionCount,
      blurCount,
      dryGapCount,
      missedChangeCount,
      disconnectedMidExercise,
      missingInput,
    },
    progressionLevel: 'P4',
  });

  const pedalDimension = performanceReport.dimensions.find((d) => d.dimension === 'pedal-behavior');

  return attachOutcomeMetadata(exercise, {
    exerciseId: exercise.id,
    targetSkillIds: exercise.targetSkillIds,
    supportingSkillIds: exercise.supportingSkillIds,
    completed: !disconnectedMidExercise && nonDisconnectEvents.length > 0,
    correct,
    accuracy,
    usedHint,
    responseMs: null,
    errorCategories: Array.from(errorSet),
    feedback,
    ...(pedalDimension ? { dimensionResults: [pedalDimension] } : {}),
    performanceReport,
    cleanTransitionCount,
    blurCount,
    dryGapCount,
    missedChangeCount,
    stuckPedalDetected,
    disconnectedMidExercise,
    transitions,
    cc64HardwareTested: true,
    measuresHalfPedalAndFootTechnique: false,
    measurementNote: payload.hardwareBoundaryNote,
  });
}
