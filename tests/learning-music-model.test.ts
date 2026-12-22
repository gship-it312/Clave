import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire';
import { LESSONS_CURRICULUM } from '../src/data/lessons';
import type { Piece } from '../src/types/music';
import {
  MUSIC_DOCUMENT_SCHEMA_VERSION,
  areEnharmonicallyEquivalent,
  computeMusicDocumentFingerprint,
  ensureMusicDocument,
  formatPitchSpelling,
  isUniversalMusicDocument,
  midiToPitchSpelling,
  migrateMusicDocument,
  musicDocumentToPiece,
  pieceToMusicDocument,
  pitchSpellingToMidi,
  validateMusicDocument,
  type UniversalMusicDocument,
} from '../src/musicModel';

describe('Phase 2: Canonical Music Data Model (Universal Music Document v1)', () => {
  it('round-trips every built-in repertoire piece losslessly without mutating inputs', () => {
    for (const piece of BUILTIN_REPERTOIRE) {
      const before = JSON.stringify(piece);
      const doc = pieceToMusicDocument(piece);
      assert.equal(doc.schemaVersion, MUSIC_DOCUMENT_SCHEMA_VERSION);
      assert.equal(isUniversalMusicDocument(doc), true);

      const validation = validateMusicDocument(doc);
      assert.equal(
        validation.valid,
        true,
        `Repertoire piece "${piece.id}" failed UMD validation: ${JSON.stringify(validation.issues)}`
      );

      const roundTripped = musicDocumentToPiece(doc);
      assert.deepEqual(
        JSON.parse(JSON.stringify(roundTripped)),
        JSON.parse(JSON.stringify(piece)),
        `Lossless round-trip mismatch for "${piece.id}"`
      );
      assert.equal(JSON.stringify(piece), before, `Input piece "${piece.id}" was mutated`);
    }
  });

  it('round-trips every curriculum lesson drill piece losslessly', () => {
    for (const lesson of LESSONS_CURRICULUM) {
      const piece = lesson.drillPiece;
      const doc = pieceToMusicDocument(piece, {
        origin: 'generated',
        sourceFormat: 'piece-v0',
        sourceRef: lesson.id,
      });
      const validation = validateMusicDocument(doc);
      assert.equal(
        validation.valid,
        true,
        `Lesson drill "${lesson.id}" failed UMD validation: ${JSON.stringify(validation.issues)}`
      );
      assert.deepEqual(musicDocumentToPiece(doc), piece, `Drill mismatch for "${lesson.id}"`);
    }
  });

  it('preserves optional hand assignment and track provenance metadata across round-trips', () => {
    const piece: Piece = {
      id: 'prov-test',
      title: 'Provenance Study',
      composer: 'Test',
      category: 'custom',
      difficulty: 'Intermediate',
      keySignature: 'Bb Major',
      sharpsOrFlats: -2,
      timeSignature: [3, 4],
      defaultTempo: 96,
      tempoSource: 'event',
      defaultHand: 'both',
      totalBeats: 6,
      description: 'Tests note-level metadata retention.',
      notes: [
        {
          id: 'n1',
          midi: 61,
          startBeat: 0,
          durationBeats: 1,
          hand: 'right',
          finger: 2,
          velocity: 88,
          preferFlats: true,
          sourceTrackIndex: 0,
          sourceTrackName: 'Piano RH',
          handAssignmentSource: 'track-label',
          handAssignmentConfidence: 'high',
        },
        {
          id: 'n2',
          midi: 58,
          startBeat: 1,
          durationBeats: 2,
          hand: 'left',
          sourceTrackIndex: 1,
          sourceTrackName: 'Piano LH',
          handAssignmentSource: 'clef-voice',
          handAssignmentConfidence: 'medium',
        },
      ],
    };

    const doc = pieceToMusicDocument(piece, { origin: 'imported', sourceFormat: 'musicxml' });
    const projected = musicDocumentToPiece(doc);
    assert.deepEqual(projected, piece);

    const firstNote = doc.movements[0].events[0];
    assert.equal(firstNote.kind, 'note');
    if (firstNote.kind === 'note') {
      assert.equal(formatPitchSpelling(firstNote.spelling), 'Db4');
      assert.equal(firstNote.provenance?.origin, 'imported');
      assert.equal(firstNote.provenance?.sourceFormat, 'musicxml');
      assert.equal(firstNote.provenance?.confidenceLevel, 'high');
    }
  });

  it('separates enharmonic pitch spelling and display notation hints from sounding pitch and semantic fingerprint', () => {
    const cSharp = midiToPitchSpelling(61, { preferFlats: false });
    const dFlat = midiToPitchSpelling(61, { preferFlats: true });

    assert.equal(formatPitchSpelling(cSharp), 'C#4');
    assert.equal(formatPitchSpelling(dFlat), 'Db4');
    assert.equal(pitchSpellingToMidi(cSharp), 61);
    assert.equal(pitchSpellingToMidi(dFlat), 61);
    assert.equal(areEnharmonicallyEquivalent(cSharp, dFlat), true);

    const basePiece = BUILTIN_REPERTOIRE[0];
    const baseDoc = pieceToMusicDocument(basePiece);
    const baseFp = computeMusicDocumentFingerprint(baseDoc);

    const styledDoc: UniversalMusicDocument = {
      ...baseDoc,
      notationHints: {
        noteLabelConvention: 'solfege-fixed',
        locale: 'fr',
        showFingerings: true,
        showLyrics: false,
      },
      movements: baseDoc.movements.map((mov) => ({
        ...mov,
        events: mov.events.map((ev) =>
          ev.kind === 'note' && ev.soundingMidi % 12 === 1
            ? { ...ev, spelling: midiToPitchSpelling(ev.soundingMidi, { preferFlats: true }) }
            : ev
        ),
      })),
    };

    assert.equal(computeMusicDocumentFingerprint(styledDoc), baseFp);
    assert.deepEqual(
      musicDocumentToPiece(styledDoc).notes.map((n) => n.midi),
      basePiece.notes.map((n) => n.midi)
    );
  });

  it('supports movements, sections, repeats, mid-piece changes, expressions, and transposing instruments', () => {
    const doc: UniversalMusicDocument = {
      schemaVersion: 1,
      id: 'rich-chamber-duo',
      metadata: {
        title: 'Duo in G',
        composer: 'Anon',
        category: 'composition',
        difficulty: 'Intermediate',
        description: 'Multi-movement test with transposing clarinet and expressions.',
      },
      provenance: { origin: 'imported', sourceFormat: 'musicxml', confidenceScore: 0.96, confidenceLevel: 'high' },
      movements: [
        {
          id: 'mov-1',
          index: 0,
          title: 'Allegro',
          timeline: {
            totalBeats: 16,
            tempoEvents: [
              { id: 't1', atBeat: 0, bpm: 108, source: 'event', label: 'Allegro' },
              { id: 't2', atBeat: 8, bpm: 92, source: 'event', label: 'Rit.' },
            ],
            timeSignatureEvents: [
              { id: 'ts1', atBeat: 0, numerator: 4, denominator: 4 },
              { id: 'ts2', atBeat: 8, numerator: 3, denominator: 4 },
            ],
            keySignatureEvents: [
              { id: 'k1', atBeat: 0, fifths: 1, mode: 'major', label: 'G Major' },
              { id: 'k2', atBeat: 8, fifths: 0, mode: 'minor', label: 'A Minor' },
            ],
            repeatMarkers: [
              { id: 'r1', type: 'start-repeat', atBeat: 0, measureIndex: 0 },
              { id: 'r2', type: 'end-repeat', atBeat: 8, measureIndex: 1, repeatCount: 2 },
              { id: 'r3', type: 'volta', atBeat: 4, measureIndex: 1, voltaNumbers: [1] },
            ],
          },
          sections: [
            { id: 's1', name: 'A', startBeat: 0, endBeat: 8, startMeasureIndex: 0, endMeasureIndex: 1 },
            { id: 's2', name: 'B', startBeat: 8, endBeat: 16, startMeasureIndex: 2, endMeasureIndex: 3 },
          ],
          measures: [
            { id: 'm1', index: 0, number: 1, startBeat: 0, durationBeats: 4, timeSignature: [4, 4] },
            { id: 'm2', index: 1, number: 2, startBeat: 4, durationBeats: 4, timeSignature: [4, 4] },
          ],
          parts: [
            {
              id: 'part-piano',
              name: 'Piano',
              instrument: {
                profileId: 'piano-grand-88',
                name: 'Grand Piano',
                family: 'keyboard',
                transpositionSemitones: 0,
                midiRange: [21, 108],
                defaultClefs: ['treble', 'bass'],
              },
              voices: [{ id: 'v-rh', partId: 'part-piano', number: 1, hand: 'right' }],
            },
            {
              id: 'part-clarinet',
              name: 'Bb Clarinet',
              instrument: {
                profileId: 'clarinet-bb',
                name: 'Clarinet in Bb',
                family: 'woodwind',
                transpositionSemitones: -2,
                midiRange: [50, 94],
                defaultClefs: ['treble'],
              },
              voices: [{ id: 'v-cl', partId: 'part-clarinet', number: 1 }],
            },
          ],
          events: [
            {
              id: 'e-pno-1',
              kind: 'note',
              partId: 'part-piano',
              voiceId: 'v-rh',
              measureIndex: 0,
              onsetBeat: 0,
              durationBeats: 2,
              soundingMidi: 67,
              spelling: { step: 'G', alter: 0, octave: 4 },
              hand: 'right',
              articulations: ['tenuto'],
              tie: { start: true },
              slurIds: ['slur-1'],
              lyric: { text: 'La', syllabic: 'single', verse: 1 },
            },
            {
              id: 'e-cl-1',
              kind: 'note',
              partId: 'part-clarinet',
              voiceId: 'v-cl',
              measureIndex: 0,
              onsetBeat: 0,
              durationBeats: 2,
              writtenMidi: 62, // written D4 sounds concert C4 (MIDI 60)
              soundingMidi: 60,
              spelling: { step: 'D', alter: 0, octave: 4 },
              provenance: { origin: 'recognized', sourceFormat: 'omr', confidenceScore: 0.81, confidenceLevel: 'medium' },
            },
          ],
          directions: [
            { id: 'd1', kind: 'dynamic', atBeat: 0, partId: 'part-piano', mark: 'mp' },
            { id: 'd2', kind: 'hairpin', startBeat: 0, endBeat: 4, partId: 'part-piano', type: 'crescendo' },
            { id: 'd3', kind: 'text', atBeat: 0, text: 'dolce', placement: 'below', role: 'expression' },
          ],
          slurs: [{ id: 'slur-1', partId: 'part-piano', startNoteId: 'e-pno-1', endNoteId: 'e-pno-1' }],
        },
        {
          id: 'mov-2',
          index: 1,
          title: 'Andante',
          timeline: {
            totalBeats: 8,
            tempoEvents: [{ id: 't3', atBeat: 0, bpm: 72, source: 'event' }],
            timeSignatureEvents: [{ id: 'ts3', atBeat: 0, numerator: 3, denominator: 4 }],
            keySignatureEvents: [{ id: 'k3', atBeat: 0, fifths: 1, mode: 'major', label: 'G Major' }],
            repeatMarkers: [],
          },
          sections: [],
          measures: [{ id: 'm2-1', index: 0, number: 1, startBeat: 0, durationBeats: 3, timeSignature: [3, 4] }],
          parts: [
            {
              id: 'part-piano-2',
              name: 'Piano',
              instrument: {
                profileId: 'piano-grand-88',
                name: 'Grand Piano',
                family: 'keyboard',
                transpositionSemitones: 0,
                midiRange: [21, 108],
                defaultClefs: ['treble', 'bass'],
              },
              voices: [{ id: 'v-rh-2', partId: 'part-piano-2', number: 1, hand: 'right' }],
            },
          ],
          events: [
            {
              id: 'e-rest-1',
              kind: 'rest',
              partId: 'part-piano-2',
              voiceId: 'v-rh-2',
              measureIndex: 0,
              onsetBeat: 0,
              durationBeats: 3,
            },
          ],
          directions: [],
          slurs: [],
        },
      ],
    };

    const validation = validateMusicDocument(doc);
    assert.equal(validation.valid, true, JSON.stringify(validation.issues));

    // Project clarinet part only -> sounds concert C4 (MIDI 60)
    const clarinetPiece = musicDocumentToPiece(doc, { movementId: 'mov-1', partId: 'part-clarinet' });
    assert.equal(clarinetPiece.notes.length, 1);
    assert.equal(clarinetPiece.notes[0].midi, 60);
  });

  it('opens legacy Piece and valid v1 documents safely and preserves snapshot on failed migration', () => {
    const legacy = BUILTIN_REPERTOIRE[0];
    const fromLegacy = migrateMusicDocument(legacy);
    assert.equal(fromLegacy.ok, true);
    assert.equal(fromLegacy.migratedFrom, 'piece-v0');
    assert.ok(fromLegacy.document);

    const fromV1 = migrateMusicDocument(fromLegacy.document);
    assert.equal(fromV1.ok, true);
    assert.equal(fromV1.migratedFrom, 'umd-v1');
    assert.equal(ensureMusicDocument(fromLegacy.document), fromLegacy.document);

    const futurePayload = { schemaVersion: 99, id: 'future', movements: [] };
    const failedFuture = migrateMusicDocument(futurePayload);
    assert.equal(failedFuture.ok, false);
    assert.equal(failedFuture.originalSnapshot, futurePayload);
    assert.match(failedFuture.error ?? '', /schemaVersion/i);

    const brokenPayload = { notAPiece: true };
    const failedBroken = migrateMusicDocument(brokenPayload);
    assert.equal(failedBroken.ok, false);
    assert.equal(failedBroken.originalSnapshot, brokenPayload);
  });
});
