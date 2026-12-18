import {
  CreativeConstraintSpec,
  CreativeEvaluationResult,
  TimedCreativeConstraintSpec,
  TimedCreativeNoteEvent,
} from './curriculumTypes';
import { midiToNoteName } from '../utils/musicTheory';

const PITCH_CLASS_LABELS = ['C', 'C#/Db', 'D', 'D#/Eb', 'E', 'F', 'F#/Gb', 'G', 'G#/Ab', 'A', 'A#/Bb', 'B'];

export function formatPitchClassList(pitchClasses: readonly number[]): string {
  return pitchClasses.map((pc) => PITCH_CLASS_LABELS[((pc % 12) + 12) % 12]).join(', ');
}

/**
 * Deterministic multi-solution evaluator for creative improvisation and composition prompts.
 * Validates explicit musical constraints (scale membership, phrase length, anchors, range)
 * rather than exact-matching a single reference melody.
 */
export function evaluateCreativeAttempt(
  playedMidis: readonly number[],
  spec: CreativeConstraintSpec
): CreativeEvaluationResult {
  const validMidis = playedMidis.filter((m) => Number.isInteger(m) && m >= 21 && m <= 108);
  const satisfiedConstraints: string[] = [];
  const unmetConstraints: string[] = [];

  if (validMidis.length < spec.minNotes) {
    unmetConstraints.push(
      `Play at least ${spec.minNotes} notes (currently ${validMidis.length}).`
    );
  } else if (validMidis.length > spec.maxNotes) {
    unmetConstraints.push(
      `Keep the phrase within ${spec.maxNotes} notes (currently ${validMidis.length}).`
    );
  } else {
    satisfiedConstraints.push(`Phrase length (${validMidis.length} notes) fits ${spec.minNotes}–${spec.maxNotes} notes.`);
  }

  const allowedSet = new Set(spec.allowedPitchClasses.map((pc) => ((pc % 12) + 12) % 12));
  const outOfScaleNotes = validMidis.filter((m) => !allowedSet.has(m % 12));
  if (validMidis.length > 0 && outOfScaleNotes.length === 0) {
    satisfiedConstraints.push(`All notes stay inside ${spec.scaleLabel}.`);
  } else if (outOfScaleNotes.length > 0) {
    const sample = Array.from(new Set(outOfScaleNotes.map((m) => midiToNoteName(m)))).slice(0, 3);
    unmetConstraints.push(
      `Stay within ${spec.scaleLabel}; outside note(s): ${sample.join(', ')}.`
    );
  }

  if (spec.minMidi !== undefined || spec.maxMidi !== undefined) {
    const outOfRange = validMidis.filter(
      (m) =>
        (spec.minMidi !== undefined && m < spec.minMidi) ||
        (spec.maxMidi !== undefined && m > spec.maxMidi)
    );
    if (validMidis.length > 0 && outOfRange.length === 0) {
      satisfiedConstraints.push('Notes stay comfortably within the target keyboard range.');
    } else if (outOfRange.length > 0) {
      const lowLabel = spec.minMidi !== undefined ? midiToNoteName(spec.minMidi) : 'A0';
      const highLabel = spec.maxMidi !== undefined ? midiToNoteName(spec.maxMidi) : 'C8';
      unmetConstraints.push(`Keep notes between ${lowLabel} and ${highLabel}.`);
    }
  }

  const playedPitchClasses = new Set(validMidis.map((m) => m % 12));
  const distinctPitchClasses = playedPitchClasses.size;

  if (spec.minDistinctPitchClasses !== undefined && validMidis.length > 0) {
    if (distinctPitchClasses >= spec.minDistinctPitchClasses) {
      satisfiedConstraints.push(`Uses ${distinctPitchClasses} distinct pitches for melodic contour.`);
    } else {
      unmetConstraints.push(
        `Use at least ${spec.minDistinctPitchClasses} different pitches (currently ${distinctPitchClasses}).`
      );
    }
  }

  if (spec.mustIncludePitchClasses && spec.mustIncludePitchClasses.length > 0 && validMidis.length > 0) {
    const missing = spec.mustIncludePitchClasses.filter((pc) => !playedPitchClasses.has(((pc % 12) + 12) % 12));
    if (missing.length === 0) {
      satisfiedConstraints.push('Includes the required harmonic/tonal anchor tone(s).');
    } else {
      unmetConstraints.push(
        `Include tonal anchor note(s): ${formatPitchClassList(missing)}.`
      );
    }
  }

  if (
    spec.suggestedEndingPitchClasses &&
    spec.suggestedEndingPitchClasses.length > 0 &&
    validMidis.length > 0
  ) {
    const lastPc = validMidis[validMidis.length - 1] % 12;
    const endingSet = new Set(spec.suggestedEndingPitchClasses.map((pc) => ((pc % 12) + 12) % 12));
    if (endingSet.has(lastPc)) {
      satisfiedConstraints.push('Phrase lands on a stable target resolution tone.');
    } else {
      unmetConstraints.push(
        `End your phrase on one of: ${formatPitchClassList(spec.suggestedEndingPitchClasses)}.`
      );
    }
  }

  const passed = validMidis.length >= spec.minNotes && unmetConstraints.length === 0;
  const feedback = passed
    ? 'Musical phrase accepted! Notice that many different melodies satisfy these musical constraints.'
    : unmetConstraints[0] ?? 'Play a short phrase matching the musical prompt.';

  return {
    passed,
    feedback,
    satisfiedConstraints,
    unmetConstraints,
    distinctPitchClasses,
  };
}

/**
 * Additive, deterministic evaluator for creative prompts that explicitly request
 * rhythmic duration, rest/gap, phrase span, contour, or motif constraints.
 * Only evaluates timing/contour criteria explicitly specified in `spec.timingConstraints`.
 */
export function evaluateTimedCreativeAttempt(
  events: readonly TimedCreativeNoteEvent[],
  spec: TimedCreativeConstraintSpec
): CreativeEvaluationResult {
  const validEvents = events
    .filter(
      (ev) =>
        Number.isInteger(ev.midi) &&
        ev.midi >= 21 &&
        ev.midi <= 108 &&
        Number.isFinite(ev.onsetMs) &&
        ev.onsetMs >= 0 &&
        Number.isFinite(ev.durationMs) &&
        ev.durationMs > 0
    )
    .slice()
    .sort((a, b) => a.onsetMs - b.onsetMs);

  const pitchResult = evaluateCreativeAttempt(
    validEvents.map((ev) => ev.midi),
    spec
  );

  const timing = spec.timingConstraints;
  if (!timing) {
    return pitchResult;
  }

  const satisfiedConstraints = [...pitchResult.satisfiedConstraints];
  const unmetConstraints = [...pitchResult.unmetConstraints];

  if (events.length > validEvents.length) {
    const ignoredCount = events.length - validEvents.length;
    unmetConstraints.push(
      `${ignoredCount} note event(s) had invalid MIDI pitch or non-positive timing/duration.`
    );
  }

  if (validEvents.length > 0) {
    const firstOnset = validEvents[0].onsetMs;
    const lastRelease = validEvents.reduce(
      (maxEnd, ev) => Math.max(maxEnd, ev.onsetMs + ev.durationMs),
      firstOnset
    );
    const phraseDurationMs = lastRelease - firstOnset;

    if (
      timing.minPhraseDurationMs !== undefined ||
      timing.maxPhraseDurationMs !== undefined
    ) {
      const tooShort =
        timing.minPhraseDurationMs !== undefined &&
        phraseDurationMs < timing.minPhraseDurationMs;
      const tooLong =
        timing.maxPhraseDurationMs !== undefined &&
        phraseDurationMs > timing.maxPhraseDurationMs;
      if (!tooShort && !tooLong) {
        satisfiedConstraints.push(
          `Phrase duration (${Math.round(phraseDurationMs)} ms) stays within the target time window.`
        );
      } else if (tooShort) {
        unmetConstraints.push(
          `Extend the phrase to at least ${timing.minPhraseDurationMs} ms (currently ${Math.round(phraseDurationMs)} ms).`
        );
      } else {
        unmetConstraints.push(
          `Keep the phrase within ${timing.maxPhraseDurationMs} ms (currently ${Math.round(phraseDurationMs)} ms).`
        );
      }
    }

    if (timing.minNoteDurationMs !== undefined || timing.maxNoteDurationMs !== undefined) {
      const outOfBounds = validEvents.filter(
        (ev) =>
          (timing.minNoteDurationMs !== undefined && ev.durationMs < timing.minNoteDurationMs) ||
          (timing.maxNoteDurationMs !== undefined && ev.durationMs > timing.maxNoteDurationMs)
      );
      if (outOfBounds.length === 0) {
        satisfiedConstraints.push('Note durations fall within the requested sustain range.');
      } else {
        const minLabel = timing.minNoteDurationMs ?? 1;
        const maxLabel = timing.maxNoteDurationMs !== undefined ? `${timing.maxNoteDurationMs} ms` : 'target limit';
        unmetConstraints.push(
          `Hold each note between ${minLabel} ms and ${maxLabel} (${outOfBounds.length} note(s) outside range).`
        );
      }
    }

    if (timing.minDurationContrastRatio !== undefined && validEvents.length >= 2) {
      const durations = validEvents.map((ev) => ev.durationMs);
      const minDur = Math.min(...durations);
      const maxDur = Math.max(...durations);
      const ratio = minDur > 0 ? maxDur / minDur : 0;
      if (ratio >= timing.minDurationContrastRatio) {
        satisfiedConstraints.push('Phrase includes clear rhythmic duration contrast.');
      } else {
        unmetConstraints.push(
          `Mix shorter and longer note durations (duration contrast ratio ${ratio.toFixed(1)}x; need at least ${timing.minDurationContrastRatio.toFixed(1)}x).`
        );
      }
    }

    if (timing.minRestCount !== undefined) {
      const gapThreshold = timing.minRestGapMs ?? 120;
      let restCount = 0;
      for (let i = 1; i < validEvents.length; i++) {
        const prevEnd = validEvents[i - 1].onsetMs + validEvents[i - 1].durationMs;
        const gap = validEvents[i].onsetMs - prevEnd;
        if (gap >= gapThreshold) {
          restCount += 1;
        }
      }
      if (restCount >= timing.minRestCount) {
        satisfiedConstraints.push(
          `Includes ${restCount} intentional breath/rest gap(s) of at least ${gapThreshold} ms.`
        );
      } else {
        unmetConstraints.push(
          `Leave at least ${timing.minRestCount} rest gap(s) of ${gapThreshold} ms or longer between notes (currently ${restCount}).`
        );
      }
    }

    if (timing.maxStepOrLeapSemitones !== undefined && validEvents.length >= 2) {
      let maxLeap = 0;
      for (let i = 1; i < validEvents.length; i++) {
        maxLeap = Math.max(maxLeap, Math.abs(validEvents[i].midi - validEvents[i - 1].midi));
      }
      if (maxLeap <= timing.maxStepOrLeapSemitones) {
        satisfiedConstraints.push(
          `Melodic intervals stay within ${timing.maxStepOrLeapSemitones} semitones.`
        );
      } else {
        unmetConstraints.push(
          `Keep intervals between consecutive notes within ${timing.maxStepOrLeapSemitones} semitones (largest leap was ${maxLeap}).`
        );
      }
    }

    if (timing.contourDirection && validEvents.length >= 2) {
      let upSteps = 0;
      let downSteps = 0;
      for (let i = 1; i < validEvents.length; i++) {
        const diff = validEvents[i].midi - validEvents[i - 1].midi;
        if (diff > 0) upSteps += 1;
        else if (diff < 0) downSteps += 1;
      }
      const netMotion = validEvents[validEvents.length - 1].midi - validEvents[0].midi;
      let contourOk: boolean;
      if (timing.contourDirection === 'ascending') {
        contourOk = upSteps > 0 && downSteps === 0 && netMotion > 0;
      } else if (timing.contourDirection === 'descending') {
        contourOk = downSteps > 0 && upSteps === 0 && netMotion < 0;
      } else if (timing.contourDirection === 'arch') {
        contourOk = upSteps > 0 && downSteps > 0;
      } else {
        contourOk = upSteps > 0 || downSteps > 0;
      }

      if (contourOk) {
        satisfiedConstraints.push(`Melodic contour matches requested "${timing.contourDirection}" shape.`);
      } else {
        unmetConstraints.push(
          `Shape the melody with a clearer "${timing.contourDirection}" contour.`
        );
      }
    }

    if (timing.requireMotifRepetition) {
      let motifRepeated = false;
      if (validEvents.length >= 4) {
        const seenBigrams = new Set<string>();
        const intervalBigrams: string[] = [];
        for (let i = 1; i < validEvents.length; i++) {
          const step = validEvents[i].midi - validEvents[i - 1].midi;
          intervalBigrams.push(String(step));
        }
        // Check non-overlapping 2-interval motif pattern (3 notes)
        for (let i = 0; i <= intervalBigrams.length - 2; i++) {
          const sig = `${intervalBigrams[i]}:${intervalBigrams[i + 1]}`;
          if (i >= 2) {
            const earlierSig = `${intervalBigrams[i - 2]}:${intervalBigrams[i - 1]}`;
            seenBigrams.add(earlierSig);
          }
          if (seenBigrams.has(sig)) {
            motifRepeated = true;
            break;
          }
        }
      }
      if (motifRepeated) {
        satisfiedConstraints.push('Develops a repeated 3-note melodic motif pattern.');
      } else {
        unmetConstraints.push(
          'Repeat or transpose a short 3-note melodic interval motif at least twice.'
        );
      }
    }
  }

  const passed =
    validEvents.length >= spec.minNotes &&
    unmetConstraints.length === 0;
  const feedback = passed
    ? 'Musical phrase accepted! Timing and pitch constraints are all satisfied.'
    : unmetConstraints[0] ?? 'Play a timed phrase matching the requested pitch and rhythm constraints.';

  return {
    passed,
    feedback,
    satisfiedConstraints,
    unmetConstraints,
    distinctPitchClasses: pitchResult.distinctPitchClasses,
  };
}

export interface CreativeStageNoteEvent {
  midi: number;
  onsetMs: number;
  durationMs: number;
  section?: 'A' | 'B';
}

export interface CreativeTaskEvaluationReport {
  passed: boolean;
  constraintRatio: number;
  feedback: string;
  evaluatorVersion: string;
  dimensionResults: Array<{
    dimension: string;
    label: string;
    passed: boolean;
    score: number;
    detail: string;
    availability: 'directly-measurable' | 'estimated';
    required: boolean;
  }>;
  satisfiedConstraints: string[];
  unmetConstraints: string[];
  creativeDecisions: {
    noteCount: number;
    distinctPitchClasses: number;
    pitchClassesUsed: number[];
    chordToneRatio: number | null;
    nonDiatonicCount: number;
    durationContrastRatio: number | null;
    sectionsPresent: Array<'A' | 'B'>;
    reflectionProvided: boolean;
  };
  reflectionNotes?: string;
}

function getMotifIntervalSignature(midis: readonly number[]): number[] {
  const sig: number[] = [];
  for (let i = 1; i < midis.length; i++) {
    sig.push(midis[i] - midis[i - 1]);
  }
  return sig;
}

function containsMotifSignature(
  candidateMidis: readonly number[],
  motifMidis: readonly number[]
): { preserved: boolean; transposed: boolean } {
  if (candidateMidis.length < motifMidis.length || motifMidis.length < 2) {
    return { preserved: false, transposed: false };
  }
  const targetSig = getMotifIntervalSignature(motifMidis);
  for (let start = 0; start <= candidateMidis.length - motifMidis.length; start++) {
    const slice = candidateMidis.slice(start, start + motifMidis.length);
    const sliceSig = getMotifIntervalSignature(slice);
    if (sliceSig.every((interval, idx) => interval === targetSig[idx])) {
      return {
        preserved: true,
        transposed: slice[0] !== motifMidis[0],
      };
    }
  }
  // Also accept inversion/diatonic contour match (all same direction signs)
  const targetDirs = targetSig.map((d) => Math.sign(d));
  for (let start = 0; start <= candidateMidis.length - motifMidis.length; start++) {
    const slice = candidateMidis.slice(start, start + motifMidis.length);
    const sliceDirs = getMotifIntervalSignature(slice).map((d) => Math.sign(d));
    if (sliceDirs.every((dir, idx) => dir === targetDirs[idx])) {
      return {
        preserved: true,
        transposed: slice[0] !== motifMidis[0],
      };
    }
  }
  return { preserved: false, transposed: false };
}

function groupChordClusters(events: readonly CreativeStageNoteEvent[], clusterWindowMs = 180): CreativeStageNoteEvent[][] {
  if (events.length === 0) return [];
  const clusters: CreativeStageNoteEvent[][] = [];
  let current: CreativeStageNoteEvent[] = [events[0]];
  for (let i = 1; i < events.length; i++) {
    if (events[i].onsetMs - current[0].onsetMs <= clusterWindowMs) {
      current.push(events[i]);
    } else {
      clusters.push(current);
      current = [events[i]];
    }
  }
  if (current.length > 0) clusters.push(current);
  return clusters;
}

/**
 * Deterministic evaluator for Phase 20 Creative Independence tasks (C1-C7).
 * Evaluates ONLY explicit musical constraints declared in the brief, accepts multiple valid solutions,
 * permits non-diatonic/dissonant choices when allowed, accepts alternative chord voicings unless exact
 * voicing is required, and never claims to score artistic beauty or originality.
 */
export function evaluateCreativeTaskStage(
  input: {
    events: readonly CreativeStageNoteEvent[];
    reflectionNotes?: string;
  },
  payload: import('./exercise/exerciseTypes').CreativeTaskAnswerPayload
): CreativeTaskEvaluationReport {
  const validEvents = input.events
    .filter(
      (ev) =>
        Number.isInteger(ev.midi) &&
        ev.midi >= 21 &&
        ev.midi <= 108 &&
        Number.isFinite(ev.onsetMs) &&
        ev.onsetMs >= 0 &&
        Number.isFinite(ev.durationMs) &&
        ev.durationMs > 0
    )
    .slice()
    .sort((a, b) => a.onsetMs - b.onsetMs || a.midi - b.midi);

  const rules = payload.constraints;
  const dimensionResults: CreativeTaskEvaluationReport['dimensionResults'] = [];
  const satisfiedConstraints: string[] = [];
  const unmetConstraints: string[] = [];

  const addResult = (
    dimension: string,
    label: string,
    passed: boolean,
    score: number,
    detail: string,
    required = true
  ) => {
    dimensionResults.push({
      dimension,
      label,
      passed,
      score: Math.max(0, Math.min(1, Math.round(score * 1000) / 1000)),
      detail,
      availability: 'directly-measurable',
      required,
    });
    if (passed) {
      satisfiedConstraints.push(detail);
    } else {
      unmetConstraints.push(detail);
    }
  };

  // 1. Phrase length & range
  const count = validEvents.length;
  const outOfRangeCount = validEvents.filter(
    (ev) => ev.midi < rules.minMidi || ev.midi > rules.maxMidi
  ).length;
  const lengthOk = count >= rules.minNotes && count <= rules.maxNotes && outOfRangeCount === 0;
  addResult(
    'phrase-length',
    'Phrase Length & Range',
    lengthOk,
    count < rules.minNotes ? Math.min(0.8, count / Math.max(1, rules.minNotes)) : lengthOk ? 1 : 0.7,
    lengthOk
      ? `Entered ${count} notes within ${midiToNoteName(rules.minMidi)}–${midiToNoteName(rules.maxMidi)} (goal: ${rules.minNotes}–${rules.maxNotes}).`
      : outOfRangeCount > 0
        ? `${outOfRangeCount} note(s) fell outside ${midiToNoteName(rules.minMidi)}–${midiToNoteName(rules.maxMidi)}.`
        : count < rules.minNotes
          ? `Play at least ${rules.minNotes} notes to complete this stage (currently ${count}).`
          : `Keep total notes within ${rules.maxNotes} (currently ${count}).`
  );

  // 2. Pitch collection & non-diatonic / dissonance tolerance
  const pitchClasses = validEvents.map((ev) => ((ev.midi % 12) + 12) % 12);
  const distinctPcs = Array.from(new Set(pitchClasses));
  const allowedSet = new Set(payload.allowedPitchClasses.map((pc) => ((pc % 12) + 12) % 12));
  const outsideScale = validEvents.filter((ev) => !allowedSet.has(((ev.midi % 12) + 12) % 12));
  const nonDiatonicRatio = count > 0 ? outsideScale.length / count : 0;

  if (payload.allowNonDiatonic) {
    const withinBudget =
      rules.maxNonDiatonicRatio === undefined || nonDiatonicRatio <= rules.maxNonDiatonicRatio;
    const varietyOk = distinctPcs.length >= rules.minDistinctPitchClasses;
    const ok = count > 0 && withinBudget && varietyOk;
    addResult(
      'pitch-palette',
      'Pitch Palette & Chromatic Permission',
      ok,
      ok ? 1 : varietyOk ? 0.7 : 0.4,
      ok
        ? `Used ${distinctPcs.length} distinct pitch classes${outsideScale.length > 0 ? ` including ${outsideScale.length} permitted chromatic/dissonant tone(s)` : ''}.`
        : !varietyOk
          ? `Explore at least ${rules.minDistinctPitchClasses} distinct pitch classes (currently ${distinctPcs.length}).`
          : `Keep non-chord/chromatic tones balanced below ${Math.round((rules.maxNonDiatonicRatio ?? 0.45) * 100)}% (currently ${Math.round(nonDiatonicRatio * 100)}%).`
    );
  } else {
    const scaleOk = count > 0 && outsideScale.length === 0 && distinctPcs.length >= rules.minDistinctPitchClasses;
    addResult(
      'pitch-vocabulary',
      'Pitch Vocabulary & Variety',
      scaleOk,
      count === 0 ? 0 : (count - outsideScale.length) / count,
      scaleOk
        ? `All notes fit ${payload.scaleLabel} across ${distinctPcs.length} distinct pitches.`
        : outsideScale.length > 0
          ? `Outside ${payload.scaleLabel}: ${Array.from(new Set(outsideScale.map((n) => midiToNoteName(n.midi)))).slice(0, 3).join(', ')}.`
          : `Use at least ${rules.minDistinctPitchClasses} distinct pitches (currently ${distinctPcs.length}).`
    );
  }

  // 3. Chord-tone membership across harmonicContext (if specified)
  let chordToneRatio: number | null = null;
  if (payload.harmonicContext.length > 0 && count > 0) {
    const harmonicPcUnion = new Set<number>();
    for (const bar of payload.harmonicContext) {
      for (const pc of bar.chordPitchClasses) harmonicPcUnion.add(((pc % 12) + 12) % 12);
    }
    const chordToneHits = validEvents.filter((ev) =>
      harmonicPcUnion.has(((ev.midi % 12) + 12) % 12)
    ).length;
    chordToneRatio = chordToneHits / count;
    if (rules.minChordToneRatio !== undefined) {
      const ok = chordToneRatio >= rules.minChordToneRatio;
      addResult(
        'chord-tone-grounding',
        'Harmonic Chord-Tone Anchors',
        ok,
        Math.min(1, chordToneRatio / Math.max(0.01, rules.minChordToneRatio)),
        ok
          ? `${Math.round(chordToneRatio * 100)}% of notes aligned with harmonic chord tones (minimum ${Math.round(rules.minChordToneRatio * 100)}%).`
          : `Anchor at least ${Math.round(rules.minChordToneRatio * 100)}% of notes on chord tones (currently ${Math.round(chordToneRatio * 100)}%).`
      );
    }
  }

  // 4. Required included pitch classes (C1, etc.)
  if (rules.mustIncludePitchClasses && rules.mustIncludePitchClasses.length > 0 && count > 0) {
    const missing = rules.mustIncludePitchClasses.filter(
      (pc) => !distinctPcs.includes(((pc % 12) + 12) % 12)
    );
    addResult(
      'tonal-anchors',
      'Tonal Center Anchors',
      missing.length === 0,
      1 - missing.length / rules.mustIncludePitchClasses.length,
      missing.length === 0
        ? 'Includes the required tonal anchor pitches.'
        : `Include tonal anchor pitch(es): ${formatPitchClassList(missing)}.`
    );
  }

  // 5. Required ending / resolution tone
  if (rules.requiredEndingPitchClasses && rules.requiredEndingPitchClasses.length > 0 && count > 0) {
    const lastPc = ((validEvents[validEvents.length - 1].midi % 12) + 12) % 12;
    const endSet = new Set(rules.requiredEndingPitchClasses.map((pc) => ((pc % 12) + 12) % 12));
    const endOk = endSet.has(lastPc);
    addResult(
      'tonal-resolution',
      'Phrase Resolution',
      endOk,
      endOk ? 1 : 0,
      endOk
        ? `Phrase resolved cleanly onto ${midiToNoteName(validEvents[validEvents.length - 1].midi)}.`
        : `End on one of the target resolution pitches: ${formatPitchClassList(rules.requiredEndingPitchClasses)}.`
    );
  }

  // 6. C2: Motif preservation & variation transform
  if (rules.requireMotifPreservation && rules.motifSourceMidis && count > 0) {
    const candidateMidis = validEvents.map((ev) => ev.midi);
    const motifCheck = containsMotifSignature(candidateMidis, rules.motifSourceMidis);
    const durations = validEvents.map((ev) => ev.durationMs);
    const durRatio =
      durations.length >= 2 ? Math.max(...durations) / Math.max(1, Math.min(...durations)) : 1;
    const exactSameSequence =
      candidateMidis.length === rules.motifSourceMidis.length &&
      candidateMidis.every((m, idx) => m === rules.motifSourceMidis![idx]);
    const hasVariation =
      !exactSameSequence || motifCheck.transposed || durRatio >= 1.35 || candidateMidis.length > rules.motifSourceMidis.length;

    addResult(
      'motif-preservation',
      'Motif Preservation',
      motifCheck.preserved,
      motifCheck.preserved ? 1 : 0.25,
      motifCheck.preserved
        ? motifCheck.transposed
          ? 'Preserved the motif contour in a transposed register.'
          : 'Preserved the core motif contour inside your phrase.'
        : `Keep the core interval contour of ${rules.motifSourceMidis.map((m) => midiToNoteName(m)).join('–')} inside your variation.`
    );

    if (rules.requireVariationTransform) {
      addResult(
        'variation-transform',
        'Rhythmic / Contour Variation',
        hasVariation,
        hasVariation ? 1 : 0,
        hasVariation
          ? 'Introduced genuine variation via transposition, rhythm contrast, or phrase extension.'
          : 'Vary the motif beyond an exact literal copy (change note durations, transpose, or extend the ending).'
      );
    }
  }

  // 7. C3: Harmonic continuation & alternative chord voicing acceptance
  if (rules.chordClustersExpected && count > 0) {
    const clusters = groupChordClusters(validEvents);
    const multiToneClusters = clusters.filter((c) => new Set(c.map((n) => n.midi % 12)).size >= 2);
    const minChords = rules.minProgressionChords ?? 2;
    const enoughChords = multiToneClusters.length >= minChords;
    addResult(
      'harmonic-continuation',
      'Harmonic Continuation Chords',
      enoughChords,
      Math.min(1, multiToneClusters.length / minChords),
      enoughChords
        ? `Formed ${multiToneClusters.length} distinct harmony voicings (root position or inversions accepted).`
        : `Play at least ${minChords} harmonic chord voicings (2+ simultaneous tones per chord; detected ${multiToneClusters.length}).`
    );

    if (rules.requiredCadenceChordPcs && rules.requiredCadenceChordPcs.length > 0 && multiToneClusters.length > 0) {
      const lastCluster = multiToneClusters[multiToneClusters.length - 1];
      const lastClusterPcs = new Set(lastCluster.map((n) => ((n.midi % 12) + 12) % 12));
      const requiredPcs = rules.requiredCadenceChordPcs.map((pc) => ((pc % 12) + 12) % 12);
      const matchedTones = requiredPcs.filter((pc) => lastClusterPcs.has(pc)).length;
      const cadenceOk = matchedTones >= Math.min(2, requiredPcs.length);
      addResult(
        'cadence-resolution',
        'Cadence Resolution (Any Valid Voicing)',
        cadenceOk,
        matchedTones / Math.max(1, requiredPcs.length),
        cadenceOk
          ? `Final chord resolves onto ${payload.tonalContext.keyLabel} tonic harmony (alternative voicings/inversions accepted).`
          : `Resolve the final chord onto tonic harmony pitches (${formatPitchClassList(requiredPcs)}).`
      );
    }
  }

  // 8. Rhythmic variety / duration contrast
  let durationContrastRatio: number | null = null;
  if (count >= 2) {
    const durations = validEvents.map((ev) => ev.durationMs);
    durationContrastRatio = Math.max(...durations) / Math.max(1, Math.min(...durations));
  }
  if (rules.minRhythmicContrastRatio !== undefined && count >= 2) {
    const ratio = durationContrastRatio ?? 1;
    const contrastOk = ratio >= rules.minRhythmicContrastRatio;
    addResult(
      'rhythmic-contrast',
      'Rhythmic Variety',
      contrastOk,
      Math.min(1, ratio / rules.minRhythmicContrastRatio),
      contrastOk
        ? `Mixed shorter and longer note values (${ratio.toFixed(1)}x duration contrast).`
        : `Vary note lengths (mix shorter and longer durations; currently ${ratio.toFixed(1)}x vs ${rules.minRhythmicContrastRatio.toFixed(1)}x target).`
    );
  }

  // 9. C6: A-B-A Form structure and section contrast
  const sectionsPresent = Array.from(
    new Set(validEvents.map((ev) => ev.section).filter((s): s is 'A' | 'B' => s === 'A' || s === 'B'))
  );
  if (rules.requiredFormSections && rules.requiredFormSections.length > 0 && count > 0) {
    let aEvents = validEvents.filter((ev) => ev.section === 'A');
    let bEvents = validEvents.filter((ev) => ev.section === 'B');
    // Fallback automatic 3-phrase segmentation if learner entered continuous live notes without toggling buttons
    if (sectionsPresent.length < 2 && validEvents.length >= 6) {
      const third = Math.floor(validEvents.length / 3);
      aEvents = [...validEvents.slice(0, third), ...validEvents.slice(third * 2)];
      bEvents = validEvents.slice(third, third * 2);
    }
    const formOk = aEvents.length >= 2 && bEvents.length >= 2;
    addResult(
      'form-structure',
      'A–B–A Form Sections',
      formOk,
      formOk ? 1 : 0.4,
      formOk
        ? `Structured A (${aEvents.length} notes) and contrasting B (${bEvents.length} notes) sections.`
        : 'Include material for both Section A and Section B (use the Section A / B / A’ selector or play 6+ phrase notes).'
    );

    if (rules.requireSectionContrast && formOk) {
      const avgA = aEvents.reduce((s, e) => s + e.midi, 0) / aEvents.length;
      const avgB = bEvents.reduce((s, e) => s + e.midi, 0) / bEvents.length;
      const aSet = new Set(aEvents.map((e) => e.midi % 12));
      const bSet = new Set(bEvents.map((e) => e.midi % 12));
      const newPcsInB = Array.from(bSet).filter((pc) => !aSet.has(pc)).length;
      const contrastOk = Math.abs(avgB - avgA) >= 2 || newPcsInB >= 1;
      addResult(
        'section-contrast',
        'Section B Contrast',
        contrastOk,
        contrastOk ? 1 : 0.3,
        contrastOk
          ? `Section B contrasts Section A (${Math.abs(avgB - avgA).toFixed(1)} semitone register shift, ${newPcsInB} distinct pitch classes).`
          : 'Give Section B clearer musical contrast from Section A (shift register or emphasize different harmonic pitches).'
      );
    }
  }

  const passedCount = dimensionResults.filter((d) => d.passed).length;
  const constraintRatio =
    dimensionResults.length > 0 ? Math.round((passedCount / dimensionResults.length) * 1000) / 1000 : 0;
  const passed = count >= rules.minNotes && unmetConstraints.length === 0;
  const feedback = passed
    ? `All ${dimensionResults.length} explicit brief constraints met. Many distinct musical solutions satisfy this prompt; review your decisions or record a reflection.`
    : unmetConstraints[0] ?? 'Complete the brief requirements on the keyboard or MIDI controller.';

  return {
    passed,
    constraintRatio,
    feedback,
    evaluatorVersion: payload.evaluatorVersion,
    dimensionResults,
    satisfiedConstraints,
    unmetConstraints,
    creativeDecisions: {
      noteCount: count,
      distinctPitchClasses: distinctPcs.length,
      pitchClassesUsed: distinctPcs,
      chordToneRatio: chordToneRatio !== null ? Math.round(chordToneRatio * 1000) / 1000 : null,
      nonDiatonicCount: outsideScale.length,
      durationContrastRatio:
        durationContrastRatio !== null ? Math.round(durationContrastRatio * 100) / 100 : null,
      sectionsPresent:
        sectionsPresent.length > 0 ? sectionsPresent : validEvents.length >= 6 ? ['A', 'B'] : [],
      reflectionProvided: Boolean(input.reflectionNotes && input.reflectionNotes.trim().length > 0),
    },
    ...(input.reflectionNotes?.trim() ? { reflectionNotes: input.reflectionNotes.trim() } : {}),
  };
}

