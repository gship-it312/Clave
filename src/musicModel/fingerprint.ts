import type { MusicNoteEvent, UniversalMusicDocument } from './types';

function fnv1a32(input: string, seed = 0x811c9dc5): number {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function compareSemanticNotes(a: MusicNoteEvent, b: MusicNoteEvent): number {
  return (
    a.onsetBeat - b.onsetBeat ||
    a.soundingMidi - b.soundingMidi ||
    a.durationBeats - b.durationBeats ||
    a.partId.localeCompare(b.partId) ||
    a.voiceId.localeCompare(b.voiceId) ||
    (a.hand ?? '').localeCompare(b.hand ?? '') ||
    (a.finger ?? -1) - (b.finger ?? -1) ||
    (a.velocity ?? -1) - (b.velocity ?? -1) ||
    a.id.localeCompare(b.id)
  );
}

/**
 * Computes a deterministic semantic content fingerprint for a `UniversalMusicDocument`.
 * Intentionally excludes display-only `notationHints` and enharmonic label preferences
 * so changing notation conventions never changes the semantic identity of a piece.
 */
export function computeMusicDocumentFingerprint(doc: UniversalMusicDocument): string {
  const movements = doc.movements.map((mov) => {
    const semanticNotes = mov.events
      .filter((e): e is MusicNoteEvent => e.kind === 'note')
      .sort(compareSemanticNotes)
      .map((n) => [
        n.partId,
        n.voiceId,
        Math.round(n.soundingMidi),
        Math.round(n.onsetBeat * 1000),
        Math.round(n.durationBeats * 1000),
        n.hand ?? '',
        n.finger ?? '',
        n.velocity ?? '',
        n.tie?.start ? 'TS' : '',
        n.tie?.stop ? 'TE' : '',
      ]);

    return {
      index: mov.index,
      totalBeats: Math.round(mov.timeline.totalBeats * 1000),
      tempos: mov.timeline.tempoEvents.map((t) => [Math.round(t.atBeat * 1000), Math.round(t.bpm * 100)]),
      timeSigs: mov.timeline.timeSignatureEvents.map((t) => [
        Math.round(t.atBeat * 1000),
        t.numerator,
        t.denominator,
      ]),
      keys: mov.timeline.keySignatureEvents.map((k) => [
        Math.round(k.atBeat * 1000),
        k.fifths,
        k.mode,
      ]),
      repeats: mov.timeline.repeatMarkers.map((r) => [
        Math.round(r.atBeat * 1000),
        r.type,
        r.voltaNumbers ?? [],
      ]),
      parts: mov.parts.map((p) => [p.id, p.instrument.transpositionSemitones]),
      notes: semanticNotes,
    };
  });

  const payload = JSON.stringify({
    v: doc.schemaVersion,
    title: doc.metadata.title,
    composer: doc.metadata.composer,
    category: doc.metadata.category,
    movements,
  });

  const h1 = fnv1a32(payload, 0x811c9dc5).toString(16).padStart(8, '0');
  const h2 = fnv1a32(payload, 0x9e3779b9).toString(16).padStart(8, '0');
  return `umd1_${h1}${h2}`;
}
