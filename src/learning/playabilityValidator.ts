import { HandPart, NoteEvent, Piece } from '../types/music';
import { getBeatsPerMeasure, midiToNoteName } from '../utils/musicTheory';

export type PlayabilityIssueCode =
  | 'exceeds-hand-span'
  | 'wide-melodic-leap'
  | 'consecutive-large-leaps'
  | 'hand-crossing'
  | 'same-hand-overlap'
  | 'duplicate-onset'
  | 'incomplete-measure';

export type PlayabilitySeverity = 'error' | 'warning';

export interface PlayabilityIssue {
  code: PlayabilityIssueCode;
  severity: PlayabilitySeverity;
  hand?: HandPart | 'both';
  measureIndex: number;
  startBeat: number;
  message: string;
  noteIds: string[];
  playableException?: boolean;
}

export interface PlayabilityValidationOptions {
  maxHandSpanSemitones?: number;
  largeLeapSemitones?: number;
  extremeLeapSemitones?: number;
  duplicateBeatThreshold?: number;
  /** Optional explicit playable exception rule codes allowed without failing validation */
  playableExceptions?: readonly PlayabilityIssueCode[];
}

export interface PlayabilityValidationResult {
  playable: boolean;
  needsHumanReview: boolean;
  errors: PlayabilityIssue[];
  warnings: PlayabilityIssue[];
  issues: PlayabilityIssue[];
  maxLeftHandSpan: number;
  maxRightHandSpan: number;
  handCrossingsCount: number;
  consecutiveLargeLeapsCount: number;
}

function groupSimultaneousByHand(
  notes: readonly NoteEvent[],
  hand: HandPart,
  threshold = 0.05
): Array<{ startBeat: number; notes: NoteEvent[] }> {
  const handNotes = notes
    .filter((n) => n.hand === hand)
    .sort((a, b) => a.startBeat - b.startBeat || a.midi - b.midi);
  const groups: Array<{ startBeat: number; notes: NoteEvent[] }> = [];
  for (const n of handNotes) {
    const last = groups[groups.length - 1];
    if (last && Math.abs(n.startBeat - last.startBeat) <= threshold) {
      last.notes.push(n);
    } else {
      groups.push({ startBeat: n.startBeat, notes: [n] });
    }
  }
  return groups;
}

/**
 * Validates sequence-level piano playability without mutating the score.
 * This is a deterministic diagnostic heuristic over MIDI note geometry (spans, leaps,
 * hand crossings, overlaps, duplicate onsets, and measure completeness) — not absolute proof
 * that a passage is physically playable, and it makes no claims about posture, hand tension,
 * finger independence, hand size, or ergonomic comfort.
 */
export function validatePiecePlayability(
  piece: Piece,
  options: PlayabilityValidationOptions = {}
): PlayabilityValidationResult {
  const maxHandSpan = options.maxHandSpanSemitones ?? 12;
  const largeLeap = options.largeLeapSemitones ?? 10;
  const extremeLeap = options.extremeLeapSemitones ?? 15;
  const dupThreshold = options.duplicateBeatThreshold ?? 0.08;
  const allowedExceptions = new Set<PlayabilityIssueCode>(options.playableExceptions ?? []);

  const beatsPerMeasure = getBeatsPerMeasure(piece.timeSignature);
  const preferFlats = piece.sharpsOrFlats < 0;
  const issues: PlayabilityIssue[] = [];

  const pushIssue = (issue: PlayabilityIssue) => {
    const isException = allowedExceptions.has(issue.code);
    issues.push({
      ...issue,
      playableException: isException || issue.playableException,
    });
  };

  const toMeasure = (beat: number) => Math.max(0, Math.floor(Math.max(0, beat) / beatsPerMeasure));

  let maxRightHandSpan = 0;
  let maxLeftHandSpan = 0;
  let consecutiveLargeLeapsCount = 0;
  let handCrossingsCount = 0;

  for (const hand of ['right', 'left'] as const) {
    const groups = groupSimultaneousByHand(piece.notes, hand);
    let prevAnchorMidi: number | null = null;
    let prevWasLargeLeap = false;
    let prevMaxEndBeat = -Infinity;
    const activeByMidi = new Map<number, { endBeat: number; id: string }>();

    for (const grp of groups) {
      const midis = grp.notes.map((n) => n.midi);
      const span = midis.length > 1 ? Math.max(...midis) - Math.min(...midis) : 0;
      if (hand === 'right') maxRightHandSpan = Math.max(maxRightHandSpan, span);
      else maxLeftHandSpan = Math.max(maxLeftHandSpan, span);

      if (span > maxHandSpan) {
        pushIssue({
          code: 'exceeds-hand-span',
          severity: 'error',
          hand,
          measureIndex: toMeasure(grp.startBeat),
          startBeat: grp.startBeat,
          message: `Bar ${toMeasure(grp.startBeat) + 1} (${hand} hand): simultaneous span of ${span} semitones exceeds the ${maxHandSpan}-semitone hand limit.`,
          noteIds: grp.notes.map((n) => n.id),
        });
      }

      // Duplicate onsets or overlapping same MIDI in same hand
      for (let i = 0; i < grp.notes.length; i++) {
        const n = grp.notes[i];
        const prevSame = activeByMidi.get(n.midi);
        if (prevSame && n.startBeat < prevSame.endBeat - 0.04) {
          const isDup =
            Math.abs(n.startBeat - (groups.find((g) => g.notes.some((x) => x.id === prevSame.id))?.startBeat ?? -99)) <=
            dupThreshold;
          pushIssue({
            code: isDup ? 'duplicate-onset' : 'same-hand-overlap',
            severity: 'warning',
            hand,
            measureIndex: toMeasure(n.startBeat),
            startBeat: n.startBeat,
            message: isDup
              ? `Bar ${toMeasure(n.startBeat) + 1}: duplicate near-simultaneous ${midiToNoteName(n.midi, preferFlats)} onset in ${hand} hand.`
              : `Bar ${toMeasure(n.startBeat) + 1}: ${midiToNoteName(n.midi, preferFlats)} re-struck in ${hand} hand before the previous note ended.`,
            noteIds: [prevSame.id, n.id],
          });
        }
        activeByMidi.set(n.midi, {
          endBeat: n.startBeat + n.durationBeats,
          id: n.id,
        });
      }

      // Check simultaneous duplicate MIDI within the same group
      for (let i = 1; i < grp.notes.length; i++) {
        if (grp.notes[i].midi === grp.notes[i - 1].midi) {
          pushIssue({
            code: 'duplicate-onset',
            severity: 'warning',
            hand,
            measureIndex: toMeasure(grp.startBeat),
            startBeat: grp.startBeat,
            message: `Bar ${toMeasure(grp.startBeat) + 1}: duplicate simultaneous ${midiToNoteName(grp.notes[i].midi, preferFlats)} in ${hand} hand.`,
            noteIds: [grp.notes[i - 1].id, grp.notes[i].id],
          });
        }
      }

      // Consecutive / wide melodic leaps across sequential anchors
      const anchorMidi =
        hand === 'right' ? Math.max(...midis) : Math.min(...midis);
      if (prevAnchorMidi !== null && grp.startBeat >= prevMaxEndBeat - 0.1) {
        const leap = Math.abs(anchorMidi - prevAnchorMidi);
        const isLarge = leap >= largeLeap;
        if (leap >= extremeLeap) {
          pushIssue({
            code: 'wide-melodic-leap',
            severity: 'warning',
            hand,
            measureIndex: toMeasure(grp.startBeat),
            startBeat: grp.startBeat,
            message: `Bar ${toMeasure(grp.startBeat) + 1} (${hand} hand): extreme ${leap}-semitone leap (${midiToNoteName(prevAnchorMidi, preferFlats)} → ${midiToNoteName(anchorMidi, preferFlats)}).`,
            noteIds: grp.notes.map((n) => n.id),
          });
        }
        if (isLarge && prevWasLargeLeap) {
          consecutiveLargeLeapsCount++;
          pushIssue({
            code: 'consecutive-large-leaps',
            severity: 'warning',
            hand,
            measureIndex: toMeasure(grp.startBeat),
            startBeat: grp.startBeat,
            message: `Bar ${toMeasure(grp.startBeat) + 1} (${hand} hand): consecutive large leaps (${leap} semitones); confirm fingering or hand shift.`,
            noteIds: grp.notes.map((n) => n.id),
          });
        }
        prevWasLargeLeap = isLarge;
      } else {
        prevWasLargeLeap = false;
      }
      prevAnchorMidi = anchorMidi;
      prevMaxEndBeat = Math.max(
        prevMaxEndBeat,
        ...grp.notes.map((n) => n.startBeat + n.durationBeats)
      );
    }
  }

  // Hand-crossing check across simultaneous / overlapping beats
  const rhNotes = piece.notes.filter((n) => n.hand === 'right');
  const lhNotes = piece.notes.filter((n) => n.hand === 'left');
  for (const lh of lhNotes) {
    const lhEnd = lh.startBeat + lh.durationBeats;
    for (const rh of rhNotes) {
      const rhEnd = rh.startBeat + rh.durationBeats;
      const overlaps =
        Math.min(lhEnd, rhEnd) - Math.max(lh.startBeat, rh.startBeat) > 0.05 ||
        Math.abs(lh.startBeat - rh.startBeat) <= 0.05;
      if (overlaps && lh.midi > rh.midi) {
        handCrossingsCount++;
        pushIssue({
          code: 'hand-crossing',
          severity: 'warning',
          hand: 'both',
          measureIndex: toMeasure(Math.max(lh.startBeat, rh.startBeat)),
          startBeat: Math.max(lh.startBeat, rh.startBeat),
          message: `Bar ${toMeasure(lh.startBeat) + 1}: hand crossing detected (LH ${midiToNoteName(lh.midi, preferFlats)} above RH ${midiToNoteName(rh.midi, preferFlats)}).`,
          noteIds: [lh.id, rh.id],
        });
        break;
      }
    }
  }

  // Complete measure check against piece.totalBeats
  if (piece.totalBeats % beatsPerMeasure !== 0) {
    pushIssue({
      code: 'incomplete-measure',
      severity: 'warning',
      hand: 'both',
      measureIndex: toMeasure(piece.totalBeats),
      startBeat: piece.totalBeats,
      message: `Piece totalBeats (${piece.totalBeats}) is not an integer multiple of ${beatsPerMeasure} beats per measure.`,
      noteIds: [],
    });
  }

  const effectiveErrors = issues.filter((i) => i.severity === 'error' && !i.playableException);
  const warnings = issues.filter((i) => i.severity === 'warning' || i.playableException);
  const needsHumanReview = warnings.some((w) => !w.playableException) || effectiveErrors.length > 0;

  return {
    playable: effectiveErrors.length === 0,
    needsHumanReview,
    errors: effectiveErrors,
    warnings,
    issues,
    maxLeftHandSpan,
    maxRightHandSpan,
    handCrossingsCount,
    consecutiveLargeLeapsCount,
  };
}
