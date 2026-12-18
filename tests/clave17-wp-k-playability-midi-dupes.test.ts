import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validatePiecePlayability } from '../src/learning/playabilityValidator.ts';
import {
  detectMidiDuplicateNotes,
  parseMidiFile,
  removeDuplicateMidiNotes,
} from '../src/utils/scoreImporters.ts';
import type { NoteEvent, Piece } from '../src/types/music.ts';

function makePiece(notes: NoteEvent[], overrides: Partial<Piece> = {}): Piece {
  return {
    id: 'test-playability-piece',
    title: 'Playability Test Piece',
    composer: 'Test Suite',
    category: 'etude',
    difficulty: 'Intermediate',
    keySignature: 'C Major',
    sharpsOrFlats: 0,
    timeSignature: [4, 4],
    defaultTempo: 84,
    totalBeats: 4,
    notes,
    description: 'Unit test fixture for sequence-level playability validation.',
    ...overrides,
  };
}

function encodeVlq(value: number): number[] {
  const bytes: number[] = [];
  let v = value & 0x7f;
  bytes.unshift(v);
  let rem = value >>> 7;
  while (rem > 0) {
    v = (rem & 0x7f) | 0x80;
    bytes.unshift(v);
    rem >>>= 7;
  }
  return bytes;
}

function asciiBytes(str: string): number[] {
  return Array.from(str, (ch) => ch.charCodeAt(0));
}

function uint32BE(n: number): number[] {
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}

function uint16BE(n: number): number[] {
  return [(n >>> 8) & 0xff, n & 0xff];
}

function buildMidiBuffer(ppqn: number, tracks: number[][]): ArrayBuffer {
  const bytes: number[] = [
    ...asciiBytes('MThd'),
    ...uint32BE(6),
    ...uint16BE(1),
    ...uint16BE(tracks.length),
    ...uint16BE(ppqn),
  ];
  for (const trackBody of tracks) {
    bytes.push(...asciiBytes('MTrk'), ...uint32BE(trackBody.length), ...trackBody);
  }
  return new Uint8Array(bytes).buffer;
}

describe('Clave 17 WP-K: Sequence-level playability validator', () => {
  it('passes a clean two-hand piece with zero errors, zero warnings, and zero mutations', () => {
    const piece = makePiece([
      { id: 'rh-1', midi: 60, startBeat: 0, durationBeats: 1, hand: 'right', finger: 1 },
      { id: 'rh-2', midi: 64, startBeat: 1, durationBeats: 1, hand: 'right', finger: 3 },
      { id: 'rh-3', midi: 67, startBeat: 2, durationBeats: 2, hand: 'right', finger: 5 },
      { id: 'lh-1', midi: 48, startBeat: 0, durationBeats: 2, hand: 'left', finger: 5 },
      { id: 'lh-2', midi: 55, startBeat: 2, durationBeats: 2, hand: 'left', finger: 1 },
    ]);
    const snapshot = JSON.stringify(piece);

    const res = validatePiecePlayability(piece);
    assert.equal(res.playable, true);
    assert.equal(res.needsHumanReview, false);
    assert.equal(res.errors.length, 0);
    assert.equal(res.warnings.length, 0);
    assert.equal(res.issues.length, 0);
    assert.equal(res.handCrossingsCount, 0);
    assert.equal(res.consecutiveLargeLeapsCount, 0);
    assert.equal(JSON.stringify(piece), snapshot);
  });

  it('flags simultaneous hand spans > 12 semitones as unplayable errors', () => {
    const piece = makePiece([
      { id: 'rh-low', midi: 60, startBeat: 0, durationBeats: 2, hand: 'right' },
      { id: 'rh-high', midi: 74, startBeat: 0, durationBeats: 2, hand: 'right' }, // 14 semitones
      { id: 'lh-1', midi: 48, startBeat: 0, durationBeats: 4, hand: 'left' },
    ]);

    const res = validatePiecePlayability(piece);
    assert.equal(res.playable, false);
    assert.equal(res.needsHumanReview, true);
    assert.ok(res.maxRightHandSpan >= 14);
    assert.ok(res.errors.some((e) => e.code === 'exceeds-hand-span' && e.hand === 'right'));
  });

  it('flags consecutive large leaps and extreme leaps without mutating the score', () => {
    const piece = makePiece([
      { id: 'rh-1', midi: 60, startBeat: 0, durationBeats: 1, hand: 'right' },
      { id: 'rh-2', midi: 72, startBeat: 1, durationBeats: 1, hand: 'right' }, // +12 (large)
      { id: 'rh-3', midi: 57, startBeat: 2, durationBeats: 2, hand: 'right' }, // -15 (large + extreme)
    ]);

    const res = validatePiecePlayability(piece);
    assert.equal(res.playable, true);
    assert.equal(res.needsHumanReview, true);
    assert.ok(res.consecutiveLargeLeapsCount >= 1);
    assert.ok(res.warnings.some((w) => w.code === 'consecutive-large-leaps'));
    assert.ok(res.warnings.some((w) => w.code === 'wide-melodic-leap'));
  });

  it('flags hand crossings and honors explicit playableExceptions', () => {
    const piece = makePiece([
      { id: 'rh-1', midi: 60, startBeat: 0, durationBeats: 2, hand: 'right' },
      { id: 'lh-cross', midi: 64, startBeat: 0, durationBeats: 2, hand: 'left' },
      { id: 'rh-2', midi: 62, startBeat: 2, durationBeats: 2, hand: 'right' },
      { id: 'lh-2', midi: 55, startBeat: 2, durationBeats: 2, hand: 'left' },
    ]);

    const flagged = validatePiecePlayability(piece);
    assert.equal(flagged.playable, true);
    assert.equal(flagged.needsHumanReview, true);
    assert.equal(flagged.handCrossingsCount, 1);
    assert.ok(flagged.warnings.some((w) => w.code === 'hand-crossing'));

    const excepted = validatePiecePlayability(piece, {
      playableExceptions: ['hand-crossing'],
    });
    assert.equal(excepted.playable, true);
    assert.equal(excepted.needsHumanReview, false);
    assert.ok(
      excepted.issues.some((i) => i.code === 'hand-crossing' && i.playableException === true)
    );
  });

  it('flags same-hand overlaps, duplicate near-simultaneous onsets, and incomplete measures', () => {
    const piece = makePiece(
      [
        { id: 'rh-a', midi: 64, startBeat: 0, durationBeats: 2, hand: 'right' },
        { id: 'rh-b', midi: 64, startBeat: 1, durationBeats: 1, hand: 'right' }, // overlap
        { id: 'rh-c', midi: 67, startBeat: 2, durationBeats: 1, hand: 'right' },
        { id: 'rh-c-dup', midi: 67, startBeat: 2.04, durationBeats: 0.5, hand: 'right' }, // duplicate onset
      ],
      { totalBeats: 5 }
    );

    const res = validatePiecePlayability(piece);
    assert.ok(res.warnings.some((w) => w.code === 'same-hand-overlap'));
    assert.ok(res.warnings.some((w) => w.code === 'duplicate-onset'));
    assert.ok(res.warnings.some((w) => w.code === 'incomplete-measure'));
  });
});

describe('Clave 17 WP-K: Non-destructive MIDI duplicate detection and opt-in removal', () => {
  it('keeps all parsed MIDI notes by default, detects duplicate clusters, and removes duplicates only on explicit request', () => {
    const ppqn = 480;
    const metaTrack: number[] = [
      ...encodeVlq(0), 0xff, 0x03, 14, ...asciiBytes('Duplicate Test'),
      ...encodeVlq(0), 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20,
      ...encodeVlq(0), 0xff, 0x58, 0x04, 4, 2, 24, 8,
      ...encodeVlq(0), 0xff, 0x2f, 0x00,
    ];
    // Track 1 has a quarter C4 on ch 0 AND an overlapping eighth C4 on ch 1 at tick 0
    const rhTrack: number[] = [
      ...encodeVlq(0), 0xff, 0x03, 10, ...asciiBytes('Right Hand'),
      ...encodeVlq(0), 0x90, 60, 96, // C4 ch0 On at beat 0
      ...encodeVlq(0), 0x91, 60, 72, // duplicate C4 ch1 On at beat 0
      ...encodeVlq(240), 0x81, 60, 0, // ch1 Off after 0.5 beats
      ...encodeVlq(240), 0x80, 60, 0, // ch0 Off after 1.0 beat
      ...encodeVlq(0), 0x90, 64, 90, // E4 at beat 1
      ...encodeVlq(480), 0x80, 64, 0,
      ...encodeVlq(0), 0xff, 0x2f, 0x00,
    ];

    const buf = buildMidiBuffer(ppqn, [metaTrack, rhTrack]);
    const piece = parseMidiFile(buf);

    // Default parse NEVER silently deletes notes
    assert.equal(piece.notes.length, 3);
    const c4Notes = piece.notes.filter((n) => n.midi === 60);
    assert.equal(c4Notes.length, 2);

    // Non-destructive inspection identifies the C4 duplicate cluster
    const clusters = detectMidiDuplicateNotes(piece.notes);
    assert.equal(clusters.length, 1);
    assert.equal(clusters[0].midi, 60);
    assert.equal(clusters[0].noteIds.length, 2);

    // Explicit opt-in removal keeps the longest C4 (1 beat) and preserves E4
    const cleaned = removeDuplicateMidiNotes(piece.notes);
    assert.equal(cleaned.length, 2);
    const remainingC4 = cleaned.find((n) => n.midi === 60);
    assert.ok(remainingC4);
    assert.equal(remainingC4.durationBeats, 1);
    assert.ok(cleaned.some((n) => n.midi === 64));
  });
});
