import type { NoteEvent, Piece } from '../../types/music';
import { getBeatsPerMeasure, isBlackKey } from '../../utils/musicTheory';
import {
  detectMidiDuplicateNotes,
  summarizeHandAssignment,
} from '../../utils/scoreImporters';
import type {
  AnalysisOptions,
  AnalysisSourceMetadata,
  DuplicateProvenanceSummary,
  EvidenceConfidence,
  EvidenceSource,
  HandProvenanceSummary,
  MeasureSlice,
  NormalizedNote,
  NormalizedPieceContext,
  OnsetCluster,
  PieceSourceKind,
} from '../types';
import { computePieceContentFingerprint } from './pieceFingerprint';

const ONSET_CLUSTER_TOLERANCE_BEATS = 0.05;

function inferSourceKind(piece: Piece, explicit?: PieceSourceKind): PieceSourceKind {
  if (explicit && explicit !== 'unknown') {
    return explicit;
  }

  const desc = piece.description.toLowerCase();
  const id = piece.id.toLowerCase();
  const composer = piece.composer.toLowerCase();

  if (
    id.startsWith('midi-') ||
    desc.includes('standard midi') ||
    composer.includes('midi import') ||
    piece.notes.some(
      (n) =>
        n.sourceTrackIndex !== undefined ||
        n.handAssignmentSource === 'track-label' ||
        n.handAssignmentSource === 'track-average' ||
        n.handAssignmentSource === 'pitch-fallback'
    )
  ) {
    return 'midi';
  }
  if (
    id.startsWith('musicxml-') ||
    desc.includes('musicxml') ||
    composer.includes('musicxml') ||
    piece.notes.some((n) => n.handAssignmentSource === 'clef-voice')
  ) {
    return 'musicxml';
  }
  if (id.startsWith('abc-') || desc.includes('abc notation') || composer.includes('abc')) {
    return 'abc';
  }
  if (id.startsWith('csv-') || desc.includes('csv')) {
    return 'csv';
  }
  if (id.startsWith('json-') || desc.includes('json')) {
    return 'json';
  }
  if (id.startsWith('sequence-') || id.startsWith('custom-') || piece.category === 'custom') {
    return 'sequence';
  }
  if (
    piece.category === 'scale' ||
    piece.category === 'etude' ||
    piece.category === 'composition'
  ) {
    return 'clave-score';
  }
  return 'unknown';
}

function sourceKindToEvidenceSource(kind: PieceSourceKind): EvidenceSource {
  switch (kind) {
    case 'midi':
      return 'midi';
    case 'musicxml':
      return 'musicxml';
    case 'abc':
      return 'abc';
    case 'clave-score':
      return 'clave-score';
    case 'csv':
    case 'json':
    case 'sequence':
      return 'inferred';
    default:
      return 'unknown';
  }
}

function buildHandProvenanceSummary(
  piece: Piece,
  sourceKind: PieceSourceKind
): HandProvenanceSummary {
  const summary = summarizeHandAssignment(piece);
  const provisionalNoteCount = piece.notes.filter(
    (n) => n.handAssignmentSource === 'pitch-fallback' || n.handAssignmentConfidence === 'low'
  ).length;
  const totalNotes = summary.totalNotes;
  const provisionalRatio = totalNotes > 0 ? provisionalNoteCount / totalNotes : 0;

  let effectiveConfidence: EvidenceConfidence;
  if (totalNotes === 0) {
    effectiveConfidence = 'low';
  } else if (summary.hasProvisionalAssignments) {
    const definitiveCount =
      summary.trackLabelCount +
      summary.clefVoiceCount +
      summary.explicitCount +
      summary.userOverrideCount;
    if (definitiveCount === 0 || provisionalRatio >= 0.4) {
      effectiveConfidence = 'low';
    } else {
      effectiveConfidence = 'medium';
    }
  } else if (
    summary.trackLabelCount +
      summary.clefVoiceCount +
      summary.explicitCount +
      summary.userOverrideCount ===
      totalNotes ||
    (sourceKind === 'clave-score' && summary.legacyUnspecifiedCount === totalNotes)
  ) {
    effectiveConfidence = 'high';
  } else if (summary.trackAverageCount > 0) {
    effectiveConfidence = 'medium';
  } else {
    effectiveConfidence = 'medium';
  }

  return {
    totalNotes,
    rightHandNotes: piece.notes.filter((n) => n.hand === 'right').length,
    leftHandNotes: piece.notes.filter((n) => n.hand === 'left').length,
    trackLabelCount: summary.trackLabelCount,
    trackAverageCount: summary.trackAverageCount,
    clefVoiceCount: summary.clefVoiceCount,
    explicitCount: summary.explicitCount,
    pitchFallbackCount: summary.pitchFallbackCount,
    userOverrideCount: summary.userOverrideCount,
    legacyUnspecifiedCount: summary.legacyUnspecifiedCount,
    hasProvisionalAssignments: summary.hasProvisionalAssignments,
    provisionalNoteCount,
    provisionalRatio,
    needsReview: summary.needsReview,
    effectiveConfidence,
  };
}

function buildDuplicateProvenanceSummary(
  notes: readonly NoteEvent[],
  options?: AnalysisOptions
): DuplicateProvenanceSummary {
  const clusters = detectMidiDuplicateNotes(notes);
  const involvedIds = new Set<string>();
  for (const cluster of clusters) {
    for (const id of cluster.noteIds) {
      involvedIds.add(id);
    }
  }
  return {
    duplicateClusterCount: clusters.length,
    duplicateInvolvedNoteCount: involvedIds.size,
    reviewChoice: options?.duplicateReviewChoice ?? 'unreviewed',
    preservesAllOriginalNotes: true,
  };
}

function inferTempoChangesCountFromDescription(piece: Piece): number | undefined {
  const match = /(\d+)\s+tempo\s+events?/i.exec(piece.description);
  if (!match) return undefined;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function normalizeNotes(
  rawNotes: readonly NoteEvent[],
  beatsPerMeasure: number
): NormalizedNote[] {
  const indexed = rawNotes.map((note, originalIndex) => ({ note, originalIndex }));
  indexed.sort(
    (a, b) =>
      a.note.startBeat - b.note.startBeat ||
      a.note.midi - b.note.midi ||
      (a.note.hand === b.note.hand ? 0 : a.note.hand === 'right' ? -1 : 1) ||
      a.originalIndex - b.originalIndex
  );

  return indexed.map(({ note, originalIndex }) => {
    const startBeat = Math.max(0, Number.isFinite(note.startBeat) ? note.startBeat : 0);
    const durationBeats =
      Number.isFinite(note.durationBeats) && note.durationBeats > 0 ? note.durationBeats : 0.25;
    const midi = Math.max(0, Math.min(127, Math.round(note.midi)));
    const measureIndex = Math.max(0, Math.floor(startBeat / beatsPerMeasure));
    const beatInMeasure = Math.max(0, startBeat - measureIndex * beatsPerMeasure);

    return {
      id: note.id,
      originalIndex,
      midi,
      pitchClass: ((midi % 12) + 12) % 12,
      octave: Math.floor(midi / 12) - 1,
      isBlackKey: isBlackKey(midi),
      startBeat,
      endBeat: startBeat + durationBeats,
      durationBeats,
      hand: note.hand,
      measureIndex,
      measureNumber: measureIndex + 1,
      beatInMeasure,
      finger: note.finger,
      velocity: note.velocity,
      preferFlats: note.preferFlats,
      sourceTrackIndex: note.sourceTrackIndex,
      sourceTrackName: note.sourceTrackName,
      handAssignmentSource: note.handAssignmentSource,
      handAssignmentConfidence: note.handAssignmentConfidence,
    };
  });
}

function buildOnsetClusters(notes: readonly NormalizedNote[]): OnsetCluster[] {
  if (notes.length === 0) return [];
  const rawClusters: Array<{ startBeat: number; notes: NormalizedNote[] }> = [];

  for (const note of notes) {
    const last = rawClusters[rawClusters.length - 1];
    if (last && Math.abs(note.startBeat - last.startBeat) <= ONSET_CLUSTER_TOLERANCE_BEATS) {
      last.notes.push(note);
    } else {
      rawClusters.push({ startBeat: note.startBeat, notes: [note] });
    }
  }

  return rawClusters.map((cluster, index) => {
    const first = cluster.notes[0];
    return {
      index,
      startBeat: cluster.startBeat,
      measureNumber: first.measureNumber,
      notes: cluster.notes,
      rightNotes: cluster.notes.filter((n) => n.hand === 'right'),
      leftNotes: cluster.notes.filter((n) => n.hand === 'left'),
    };
  });
}

function buildMeasures(
  notes: readonly NormalizedNote[],
  clusters: readonly OnsetCluster[],
  totalBeats: number,
  beatsPerMeasure: number
): MeasureSlice[] {
  const maxNoteBeat = notes.reduce((acc, n) => Math.max(acc, n.endBeat), 0);
  const effectiveBeats = Math.max(totalBeats, maxNoteBeat, beatsPerMeasure);
  const totalMeasures = Math.max(1, Math.ceil(effectiveBeats / beatsPerMeasure));

  const notesByMeasure = new Map<number, NormalizedNote[]>();
  const clustersByMeasure = new Map<number, OnsetCluster[]>();

  for (const note of notes) {
    const bucket = notesByMeasure.get(note.measureIndex) ?? [];
    bucket.push(note);
    notesByMeasure.set(note.measureIndex, bucket);
  }

  for (const cluster of clusters) {
    const mIdx = cluster.measureNumber - 1;
    const bucket = clustersByMeasure.get(mIdx) ?? [];
    bucket.push(cluster);
    clustersByMeasure.set(mIdx, bucket);
  }

  const slices: MeasureSlice[] = [];
  for (let m = 0; m < totalMeasures; m++) {
    const startBeat = m * beatsPerMeasure;
    const endBeat = (m + 1) * beatsPerMeasure;
    slices.push({
      measureIndex: m,
      measureNumber: m + 1,
      startBeat,
      endBeat,
      durationBeats: beatsPerMeasure,
      notes: notesByMeasure.get(m) ?? [],
      clusters: clustersByMeasure.get(m) ?? [],
    });
  }
  return slices;
}

/**
 * Normalizes an immutable `Piece` into a read-only analysis context without
 * altering `piece` or any of its `NoteEvent` objects.
 */
export function normalizePieceContext(
  piece: Piece,
  options: AnalysisOptions = {}
): NormalizedPieceContext {
  const rawBpm = getBeatsPerMeasure(piece.timeSignature);
  const beatsPerMeasure = Number.isFinite(rawBpm) && rawBpm > 0 ? rawBpm : 4;
  const sourceKind = inferSourceKind(piece, options.sourceKind);
  const evidenceSource = sourceKindToEvidenceSource(sourceKind);
  const pieceFingerprint = computePieceContentFingerprint(piece);
  const notes = normalizeNotes(piece.notes, beatsPerMeasure);
  const onsetClusters = buildOnsetClusters(notes);
  const measures = buildMeasures(notes, onsetClusters, piece.totalBeats, beatsPerMeasure);
  const handProvenance = buildHandProvenanceSummary(piece, sourceKind);
  const duplicateProvenance = buildDuplicateProvenanceSummary(piece.notes, options);

  const inferredTempoEvents = inferTempoChangesCountFromDescription(piece);
  const sourceMetadata: AnalysisSourceMetadata = {
    explicitMeasureBoundaries: options.sourceMetadata?.explicitMeasureBoundaries ?? false,
    hasClefLayout:
      options.sourceMetadata?.hasClefLayout ??
      (sourceKind === 'musicxml' || sourceKind === 'clave-score'),
    hasExplicitPedalData: options.sourceMetadata?.hasExplicitPedalData ?? false,
    pedalEventCount: options.sourceMetadata?.pedalEventCount ?? 0,
    hasExplicitArticulationData: options.sourceMetadata?.hasExplicitArticulationData ?? false,
    hasExplicitDynamicsData: options.sourceMetadata?.hasExplicitDynamicsData ?? false,
    hasExplicitTupletData: options.sourceMetadata?.hasExplicitTupletData ?? false,
    tempoChangeCount: options.sourceMetadata?.tempoChangeCount ?? inferredTempoEvents,
    tempoSource:
      options.sourceMetadata?.tempoSource ??
      piece.tempoSource ??
      (inferredTempoEvents !== undefined ? 'event' : undefined),
  };

  return {
    pieceId: piece.id,
    pieceTitle: piece.title,
    composer: piece.composer,
    category: piece.category,
    declaredDifficulty: piece.difficulty,
    keySignature: piece.keySignature,
    sharpsOrFlats: piece.sharpsOrFlats,
    timeSignature: piece.timeSignature,
    beatsPerMeasure,
    defaultTempo: piece.defaultTempo,
    defaultHand: piece.defaultHand,
    totalBeats: piece.totalBeats,
    totalMeasures: measures.length,
    measureBoundariesEstimated: !sourceMetadata.explicitMeasureBoundaries,
    sourceKind,
    evidenceSource,
    pieceFingerprint,
    notes,
    rightNotes: notes.filter((n) => n.hand === 'right'),
    leftNotes: notes.filter((n) => n.hand === 'left'),
    onsetClusters,
    measures,
    handProvenance,
    duplicateProvenance,
    sourceMetadata,
  };
}
