import type { NoteEvent, Piece } from '../../types/music';

function fnv1a32(input: string, seed = 0x811c9dc5): number {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function compareCanonicalNotes(a: NoteEvent, b: NoteEvent): number {
  return (
    a.startBeat - b.startBeat ||
    a.midi - b.midi ||
    (a.hand === b.hand ? 0 : a.hand === 'right' ? -1 : 1) ||
    a.durationBeats - b.durationBeats ||
    (a.finger ?? -1) - (b.finger ?? -1) ||
    (a.velocity ?? -1) - (b.velocity ?? -1) ||
    (a.sourceTrackIndex ?? -1) - (b.sourceTrackIndex ?? -1) ||
    (a.handAssignmentSource ?? '').localeCompare(b.handAssignmentSource ?? '') ||
    (a.handAssignmentConfidence ?? '').localeCompare(b.handAssignmentConfidence ?? '') ||
    a.id.localeCompare(b.id)
  );
}

/**
 * Computes a deterministic content fingerprint for an immutable `Piece` without
 * mutating `piece` or its `notes` array.
 */
export function computePieceContentFingerprint(piece: Piece): string {
  const canonicalNotes = [...piece.notes]
    .sort(compareCanonicalNotes)
    .map((n) => [
      Math.round(n.midi),
      Math.round(n.startBeat * 1000),
      Math.round(n.durationBeats * 1000),
      n.hand === 'right' ? 'R' : 'L',
      n.finger ?? '',
      n.velocity ?? '',
      n.preferFlats ? '1' : '0',
      n.sourceTrackIndex ?? '',
      n.handAssignmentSource ?? '',
      n.handAssignmentConfidence ?? '',
    ]);

  const payload = JSON.stringify({
    title: piece.title,
    composer: piece.composer,
    category: piece.category,
    keySignature: piece.keySignature,
    sharpsOrFlats: piece.sharpsOrFlats,
    timeSignature: piece.timeSignature,
    defaultTempo: piece.defaultTempo,
    defaultHand: piece.defaultHand ?? 'both',
    totalBeats: Math.round(piece.totalBeats * 1000),
    notes: canonicalNotes,
  });

  const h1 = fnv1a32(payload, 0x811c9dc5).toString(16).padStart(8, '0');
  const h2 = fnv1a32(payload, 0x9e3779b9).toString(16).padStart(8, '0');
  return `fp1_${h1}${h2}`;
}
