import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  classifyMidiTrackHandLabel,
  confirmProvisionalHandAssignments,
  parseMidiFile,
  reassignNoteHand,
  reassignTrackHand,
  summarizeHandAssignment,
} from '../src/utils/scoreImporters.ts';
import { validatePiecePlayability } from '../src/learning/playabilityValidator.ts';
import {
  exportProgressJson,
  importProgressJson,
  loadCustomPieces,
  saveCustomPiece,
} from '../src/storage/progressStore.ts';
import { RepertoireLibrary } from '../src/components/RepertoireLibrary.tsx';
import type { Piece } from '../src/types/music.ts';

class MockStorage implements Storage {
  private store = new Map<string, string>();
  get length(): number {
    return this.store.size;
  }
  clear(): void {
    this.store.clear();
  }
  getItem(key: string): string | null {
    return this.store.has(key) ? (this.store.get(key) ?? null) : null;
  }
  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  setItem(key: string, value: string): void {
    this.store.set(key, String(value));
  }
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

function makeTrack(
  name: string,
  events: Array<{ delta: number; midi: number; duration: number; velocity?: number }>
): number[] {
  const body: number[] = [];
  if (name) {
    const nameBytes = asciiBytes(name);
    body.push(...encodeVlq(0), 0xff, 0x03, ...encodeVlq(nameBytes.length), ...nameBytes);
  }
  for (const ev of events) {
    body.push(
      ...encodeVlq(ev.delta),
      0x90,
      ev.midi,
      ev.velocity ?? 90,
      ...encodeVlq(ev.duration),
      0x80,
      ev.midi,
      0
    );
  }
  body.push(...encodeVlq(0), 0xff, 0x2f, 0x00);
  return body;
}

describe('WP 21.4: MIDI hand-assignment transparency & non-destructive user control', () => {
  const originalLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;

  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: new MockStorage(),
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    if (originalLocalStorage !== undefined) {
      Object.defineProperty(globalThis, 'localStorage', {
        value: originalLocalStorage,
        configurable: true,
        writable: true,
      });
    } else {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  });

  it('tags explicit LH/RH track labels with track-label/high confidence and preserves hand crossings', () => {
    const ppqn = 480;
    const buf = buildMidiBuffer(ppqn, [
      // Right hand dips down to F3 (53); Left hand crosses up to E4 (64)
      makeTrack('Piano Right Hand', [
        { delta: 0, midi: 67, duration: 480, velocity: 96 },
        { delta: 0, midi: 53, duration: 480, velocity: 84 },
      ]),
      makeTrack('Piano Left Hand', [
        { delta: 0, midi: 48, duration: 480, velocity: 78 },
        { delta: 0, midi: 64, duration: 480, velocity: 82 },
      ]),
    ]);

    const piece = parseMidiFile(buf);
    assert.equal(piece.notes.length, 4);
    for (const note of piece.notes) {
      assert.equal(note.handAssignmentSource, 'track-label');
      assert.equal(note.handAssignmentConfidence, 'high');
    }

    const rhDip = piece.notes.find((n) => n.midi === 53);
    const lhCross = piece.notes.find((n) => n.midi === 64);
    assert.equal(rhDip?.hand, 'right');
    assert.equal(lhCross?.hand, 'left');

    const summary = summarizeHandAssignment(piece);
    assert.equal(summary.hasProvisionalAssignments, false);
    assert.equal(summary.trackLabelCount, 4);

    // Crossings are flagged as reviewable warning, NOT deleted or rejected as invalid
    const playability = validatePiecePlayability(piece);
    assert.equal(playability.playable, true);
    assert.ok(playability.handCrossingsCount >= 1);
  });

  it('distinguishes deterministic track-average inference from explicit track labels', () => {
    const ppqn = 480;
    const buf = buildMidiBuffer(ppqn, [
      makeTrack('Track A', [
        { delta: 0, midi: 72, duration: 480 },
        { delta: 0, midi: 58, duration: 480 }, // below 60, stays RH by track-average
      ]),
      makeTrack('Track B', [
        { delta: 0, midi: 43, duration: 480 },
        { delta: 0, midi: 50, duration: 480 },
      ]),
    ]);

    const firstImport = parseMidiFile(buf);
    const secondImport = parseMidiFile(buf);
    assert.deepEqual(
      firstImport.notes.map((n) => ({ midi: n.midi, hand: n.hand, src: n.handAssignmentSource })),
      secondImport.notes.map((n) => ({ midi: n.midi, hand: n.hand, src: n.handAssignmentSource }))
    );

    const summary = summarizeHandAssignment(firstImport);
    assert.equal(summary.trackAverageCount, 4);
    assert.equal(summary.trackLabelCount, 0);
    assert.equal(summary.hasProvisionalAssignments, false);
    assert.equal(firstImport.notes.find((n) => n.midi === 58)?.hand, 'right');
    assert.equal(firstImport.notes.find((n) => n.midi === 58)?.handAssignmentConfidence, 'medium');
  });

  it('marks single-track MIDI-60 fallback notes as provisional/low confidence and supports non-destructive overrides + round-trip', () => {
    const ppqn = 480;
    const buf = buildMidiBuffer(ppqn, [
      makeTrack('Piano Combined', [
        { delta: 0, midi: 55, duration: 480, velocity: 72 },
        { delta: 0, midi: 60, duration: 480, velocity: 85 },
        { delta: 0, midi: 67, duration: 480, velocity: 99 },
      ]),
    ]);

    const imported = parseMidiFile(buf);
    const summary = summarizeHandAssignment(imported);
    assert.equal(summary.pitchFallbackCount, 3);
    assert.equal(summary.hasProvisionalAssignments, true);
    assert.equal(summary.needsReview, true);

    // Snapshot immutable MIDI fields before overriding note hand
    const originalImmutable = imported.notes.map((n) => ({
      id: n.id,
      midi: n.midi,
      startBeat: n.startBeat,
      durationBeats: n.durationBeats,
      velocity: n.velocity,
      sourceTrackIndex: n.sourceTrackIndex,
      sourceTrackName: n.sourceTrackName,
    }));

    // Override MIDI 55 (below 60) to right hand -> changes ONLY hand assignment metadata
    const note55 = imported.notes.find((n) => n.midi === 55)!;
    const reassigned = reassignNoteHand(imported.notes, note55.id, 'right');
    const updated55 = reassigned.find((n) => n.id === note55.id)!;
    assert.equal(updated55.hand, 'right');
    assert.equal(updated55.handAssignmentSource, 'user-override');
    assert.equal(updated55.handAssignmentConfidence, 'user');
    assert.deepEqual(
      reassigned.map((n) => ({
        id: n.id,
        midi: n.midi,
        startBeat: n.startBeat,
        durationBeats: n.durationBeats,
        velocity: n.velocity,
        sourceTrackIndex: n.sourceTrackIndex,
        sourceTrackName: n.sourceTrackName,
      })),
      originalImmutable
    );

    // Reassign whole track then confirm any remaining provisional notes
    const allLeft = reassignTrackHand(reassigned, note55.sourceTrackIndex, 'left');
    assert.equal(allLeft.every((n) => n.hand === 'left' && n.handAssignmentSource === 'user-override'), true);

    const confirmedSuggestions = confirmProvisionalHandAssignments(imported.notes);
    assert.deepEqual(
      confirmedSuggestions.map((n) => n.hand),
      imported.notes.map((n) => n.hand)
    );
    assert.equal(summarizeHandAssignment(confirmedSuggestions).hasProvisionalAssignments, false);

    // Persist through saveCustomPiece + export/import JSON cleanly
    const customPiece: Piece = {
      ...imported,
      id: 'custom-midi-hand-review-1',
      category: 'custom',
      notes: reassigned,
    };
    saveCustomPiece(customPiece);
    const reloaded = loadCustomPieces().find((p) => p.id === customPiece.id)!;
    assert.equal(reloaded.notes.find((n) => n.id === note55.id)?.hand, 'right');
    assert.equal(reloaded.notes.find((n) => n.id === note55.id)?.handAssignmentSource, 'user-override');
    assert.equal(reloaded.notes.find((n) => n.id === note55.id)?.sourceTrackName, 'Piano Combined');

    const backup = exportProgressJson();
    localStorage.clear();
    const restored = importProgressJson(backup);
    const restoredPiece = restored.customPieces.find((p) => p.id === customPiece.id)!;
    assert.equal(restoredPiece.notes.find((n) => n.id === note55.id)?.handAssignmentSource, 'user-override');
  });

  it('surfaces provisional hand-split review controls cleanly in RepertoireLibrary for custom MIDI pieces', () => {
    const ppqn = 480;
    const buf = buildMidiBuffer(ppqn, [
      makeTrack('Single Track', [
        { delta: 0, midi: 57, duration: 480 },
        { delta: 0, midi: 64, duration: 480 },
      ]),
    ]);
    const piece: Piece = {
      ...parseMidiFile(buf),
      id: 'custom-provisional-ui-test',
      category: 'custom',
    };

    const html = renderToStaticMarkup(
      React.createElement(RepertoireLibrary, {
        pieces: [piece],
        activePieceId: piece.id,
        sessions: [],
        onSelectPiece: () => {},
        onAddCustomPiece: () => {},
        onDeleteCustomPiece: () => {},
      })
    );
    assert.match(html, /Review Hands/);
  });
});

describe('FIX 21.2: Conflicting MIDI track label resolution & accuracy', () => {
  it('preserves both explicit hands when both tracks are labelled left-hand or both are labelled right-hand', () => {
    const ppqn = 480;

    // Two left-hand tracks (even if pitch registers differ sharply)
    const twoLeftBuf = buildMidiBuffer(ppqn, [
      makeTrack('Piano Left Hand', [
        { delta: 0, midi: 48, duration: 480, velocity: 80 },
        { delta: 480, midi: 55, duration: 480, velocity: 82 },
      ]),
      makeTrack('Bass LH Doubling', [
        { delta: 0, midi: 64, duration: 480, velocity: 78 },
        { delta: 480, midi: 67, duration: 480, velocity: 81 },
      ]),
    ]);
    const twoLeft = parseMidiFile(twoLeftBuf);
    assert.equal(twoLeft.notes.length, 4);
    assert.equal(
      twoLeft.notes.every(
        (n) =>
          n.hand === 'left' &&
          n.handAssignmentSource === 'track-label' &&
          n.handAssignmentConfidence === 'high'
      ),
      true
    );

    // Two right-hand tracks
    const twoRightBuf = buildMidiBuffer(ppqn, [
      makeTrack('Right Hand', [
        { delta: 0, midi: 72, duration: 480, velocity: 90 },
      ]),
      makeTrack('Melody RH', [
        { delta: 0, midi: 52, duration: 480, velocity: 88 },
      ]),
    ]);
    const twoRight = parseMidiFile(twoRightBuf);
    assert.equal(twoRight.notes.length, 2);
    assert.equal(
      twoRight.notes.every(
        (n) =>
          n.hand === 'right' &&
          n.handAssignmentSource === 'track-label' &&
          n.handAssignmentConfidence === 'high'
      ),
      true
    );
  });

  it('marks contradictory track labels as ambiguous/provisional rather than silently resolving them', () => {
    assert.equal(classifyMidiTrackHandLabel('Left / Right Hand'), 'ambiguous');
    assert.equal(classifyMidiTrackHandLabel('Bass Melody'), 'ambiguous');
    assert.equal(classifyMidiTrackHandLabel('Left Hand'), 'left');
    assert.equal(classifyMidiTrackHandLabel('Treble Track'), 'right');
    assert.equal(classifyMidiTrackHandLabel('Piano Track 1'), 'none');

    const ppqn = 480;
    const buf = buildMidiBuffer(ppqn, [
      makeTrack('Left / Right Hand', [
        { delta: 0, midi: 57, duration: 480, velocity: 85 },
        { delta: 480, midi: 64, duration: 480, velocity: 90 },
      ]),
      makeTrack('Right Hand', [
        { delta: 0, midi: 72, duration: 480, velocity: 95 },
      ]),
    ]);

    const first = parseMidiFile(buf);
    const second = parseMidiFile(buf);
    assert.deepEqual(
      first.notes.map((n) => ({
        midi: n.midi,
        hand: n.hand,
        src: n.handAssignmentSource,
        conf: n.handAssignmentConfidence,
      })),
      second.notes.map((n) => ({
        midi: n.midi,
        hand: n.hand,
        src: n.handAssignmentSource,
        conf: n.handAssignmentConfidence,
      }))
    );

    const ambiguousNotes = first.notes.filter((n) => n.sourceTrackName === 'Left / Right Hand');
    assert.equal(ambiguousNotes.length, 2);
    assert.equal(
      ambiguousNotes.every(
        (n) => n.handAssignmentSource === 'pitch-fallback' && n.handAssignmentConfidence === 'low'
      ),
      true
    );

    const rhNote = first.notes.find((n) => n.sourceTrackName === 'Right Hand')!;
    assert.equal(rhNote.hand, 'right');
    assert.equal(rhNote.handAssignmentSource, 'track-label');
    assert.equal(rhNote.handAssignmentConfidence, 'high');

    const summary = summarizeHandAssignment(first);
    assert.equal(summary.hasProvisionalAssignments, true);
    assert.equal(summary.needsReview, true);
  });

  it('never overrides a single explicit label with track-average inference and only infers an unlabelled track when unambiguous', () => {
    const ppqn = 480;

    // Track 0 explicitly Left Hand with HIGH pitches (avg 72); Track 1 unlabelled with LOW pitches (avg 48).
    // Explicit Left Hand MUST stay left; unlabelled Track 1 is contradictory with LH being higher, so stays provisional!
    const invertedRegisterBuf = buildMidiBuffer(ppqn, [
      makeTrack('Left Hand', [
        { delta: 0, midi: 70, duration: 480, velocity: 80 },
        { delta: 480, midi: 74, duration: 480, velocity: 82 },
      ]),
      makeTrack('Track 2', [
        { delta: 0, midi: 46, duration: 480, velocity: 78 },
        { delta: 480, midi: 50, duration: 480, velocity: 79 },
      ]),
    ]);
    const inverted = parseMidiFile(invertedRegisterBuf);
    const lhExplicitNotes = inverted.notes.filter((n) => n.sourceTrackName === 'Left Hand');
    const track2Notes = inverted.notes.filter((n) => n.sourceTrackName === 'Track 2');
    assert.equal(
      lhExplicitNotes.every(
        (n) =>
          n.hand === 'left' &&
          n.handAssignmentSource === 'track-label' &&
          n.handAssignmentConfidence === 'high'
      ),
      true
    );
    assert.equal(
      track2Notes.every(
        (n) => n.handAssignmentSource === 'pitch-fallback' && n.handAssignmentConfidence === 'low'
      ),
      true
    );

    // Unambiguous complementary register: Track 0 Left Hand (avg 48), Track 1 unlabelled (avg 70)
    const unambiguousBuf = buildMidiBuffer(ppqn, [
      makeTrack('Left Hand', [
        { delta: 0, midi: 46, duration: 480, velocity: 80 },
        { delta: 480, midi: 50, duration: 480, velocity: 82 },
      ]),
      makeTrack('Upper Voice', [
        { delta: 0, midi: 68, duration: 480, velocity: 88 },
        { delta: 480, midi: 72, duration: 480, velocity: 90 },
      ]),
    ]);
    const unambiguous = parseMidiFile(unambiguousBuf);
    const upperNotes = unambiguous.notes.filter((n) => n.sourceTrackName === 'Upper Voice');
    assert.equal(
      upperNotes.every(
        (n) =>
          n.hand === 'right' &&
          n.handAssignmentSource === 'track-average' &&
          n.handAssignmentConfidence === 'medium'
      ),
      true
    );
    // Verify original note data preserved
    assert.deepEqual(
      unambiguous.notes.map((n) => ({
        midi: n.midi,
        startBeat: n.startBeat,
        durationBeats: n.durationBeats,
        velocity: n.velocity,
        sourceTrackIndex: n.sourceTrackIndex,
      })),
      [
        { midi: 46, startBeat: 0, durationBeats: 1, velocity: 80, sourceTrackIndex: 0 },
        { midi: 68, startBeat: 0, durationBeats: 1, velocity: 88, sourceTrackIndex: 1 },
        { midi: 50, startBeat: 2, durationBeats: 1, velocity: 82, sourceTrackIndex: 0 },
        { midi: 72, startBeat: 2, durationBeats: 1, velocity: 90, sourceTrackIndex: 1 },
      ]
    );
  });
});

describe('FIX 21.3: Complete individual hand overrides beyond 30 notes', () => {
  it('renders individual override controls for notes past index 29 including the final note and preserves short/empty pieces', () => {
    const ppqn = 480;
    const events = Array.from({ length: 45 }, (_, idx) => ({
      delta: idx === 0 ? 0 : 120,
      midi: 55 + (idx % 12),
      duration: 240,
      velocity: 84,
    }));
    const buf = buildMidiBuffer(ppqn, [makeTrack('Single Track Study', events)]);
    const longPiece: Piece = {
      ...parseMidiFile(buf, 'Long MIDI'),
      id: 'custom-long-45',
      category: 'custom',
    };
    assert.equal(longPiece.notes.length, 45);

    const html = renderToStaticMarkup(
      React.createElement(RepertoireLibrary, {
        pieces: [longPiece],
        activePieceId: longPiece.id,
        sessions: [],
        onSelectPiece: () => {},
        onAddCustomPiece: () => {},
        onDeleteCustomPiece: () => {},
        initialReviewPiece: longPiece,
      })
    );

    assert.match(html, /Individual note overrides \(45 notes\):/);
    assert.match(html, /#31 ·/);
    assert.match(html, /#45 ·/);
    assert.match(html, /Assign note 31 .* to left hand/);
    assert.match(html, /Assign note 45 .* to right hand/);

    // Reassigning note #31 and final note #45 preserves all underlying MIDI fields
    const note31 = longPiece.notes[30];
    const finalNote = longPiece.notes[44];
    const step1 = reassignNoteHand(longPiece.notes, note31.id, 'right');
    const step2 = reassignNoteHand(step1, finalNote.id, 'left');
    assert.equal(step2[30].hand, 'right');
    assert.equal(step2[30].handAssignmentSource, 'user-override');
    assert.equal(step2[44].hand, 'left');
    assert.equal(step2[44].handAssignmentSource, 'user-override');
    assert.equal(step2[44].midi, finalNote.midi);
    assert.equal(step2[44].startBeat, finalNote.startBeat);
    assert.equal(step2[44].durationBeats, finalNote.durationBeats);
    assert.equal(step2[44].velocity, finalNote.velocity);

    // Track-level reassignment still updates all notes cleanly
    const allTrackLeft = reassignTrackHand(step2, 0, 'left');
    assert.equal(allTrackLeft.every((n) => n.hand === 'left'), true);

    // Empty and short pieces render cleanly without errors
    const emptyPiece: Piece = { ...longPiece, id: 'custom-empty', notes: [] };
    const shortPiece: Piece = { ...longPiece, id: 'custom-short', notes: longPiece.notes.slice(0, 2) };
    const emptyHtml = renderToStaticMarkup(
      React.createElement(RepertoireLibrary, {
        pieces: [emptyPiece],
        activePieceId: emptyPiece.id,
        sessions: [],
        onSelectPiece: () => {},
        onAddCustomPiece: () => {},
        onDeleteCustomPiece: () => {},
        initialReviewPiece: emptyPiece,
      })
    );
    assert.match(emptyHtml, /MIDI Hand-Assignment Provenance/);

    const shortHtml = renderToStaticMarkup(
      React.createElement(RepertoireLibrary, {
        pieces: [shortPiece],
        activePieceId: shortPiece.id,
        sessions: [],
        onSelectPiece: () => {},
        onAddCustomPiece: () => {},
        onDeleteCustomPiece: () => {},
        initialReviewPiece: shortPiece,
      })
    );
    assert.match(shortHtml, /Individual note overrides \(2 notes\):/);
    assert.match(shortHtml, /#2 ·/);
  });
});

