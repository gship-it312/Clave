import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire';
import {
  INSTRUMENT_PROFILES,
  addScoreComment,
  addScoreMarker,
  computeMusicDocumentFingerprint,
  copySelectedEvents,
  createScoreEditorState,
  deleteSelectedEvents,
  formatMidiForConvention,
  formatPitchForConvention,
  getInstrumentProfile,
  getPlayableTabPositions,
  isMidiInInstrumentRange,
  parseKeyTonic,
  pasteEventsAtBeat,
  pieceToMusicDocument,
  redoScoreEdit,
  removeScoreComment,
  removeScoreMarker,
  selectScoreEvents,
  setEditorLoopRange,
  setEditorReadOnly,
  soundingToWrittenMidi,
  transposeSelectedEvents,
  undoScoreEdit,
  writtenToSoundingMidi,
} from '../src/musicModel';

describe('Phase 4: Notation Conventions, Instrument Profiles & Read-Only-First Score Editor', () => {
  it('formats English, localized, German B/H, fixed Do, movable Do, degree, Nashville, and Roman labels without altering MIDI', () => {
    // German B (Bb) vs H (B natural)
    assert.equal(formatPitchForConvention({ step: 'B', alter: 0, octave: 4 }, 'german'), 'H4');
    assert.equal(formatPitchForConvention({ step: 'B', alter: -1, octave: 4 }, 'german'), 'B4');
    assert.equal(formatPitchForConvention({ step: 'C', alter: 1, octave: 4 }, 'german'), 'Cis4');
    assert.equal(formatPitchForConvention({ step: 'E', alter: -1, octave: 4 }, 'german'), 'Es4');
    assert.equal(formatPitchForConvention({ step: 'A', alter: -1, octave: 4 }, 'german'), 'As4');

    // Localized letter mode
    assert.equal(formatPitchForConvention({ step: 'B', alter: 0, octave: 4 }, 'letter', { locale: 'de' }), 'H4');
    assert.equal(formatPitchForConvention({ step: 'C', alter: 1, octave: 4 }, 'letter', { locale: 'fr' }), 'Do#4');
    assert.equal(formatPitchForConvention({ step: 'G', alter: 0, octave: 4 }, 'letter', { locale: 'es' }), 'Sol4');

    // Fixed Do vs Movable Do in G Major (tonic = 7)
    const gKey = parseKeyTonic('G Major');
    assert.equal(gKey.pitchClass, 7);
    assert.equal(gKey.mode, 'major');
    assert.equal(formatMidiForConvention(67, 'solfege-fixed'), 'Sol4');
    assert.equal(formatMidiForConvention(67, 'solfege-movable', { keyTonicPitchClass: gKey.pitchClass }), 'Do');
    assert.equal(formatMidiForConvention(71, 'solfege-movable', { keyTonicPitchClass: gKey.pitchClass }), 'Mi');
    assert.equal(formatMidiForConvention(74, 'nashville', { keyTonicPitchClass: gKey.pitchClass }), '5');
    assert.equal(formatMidiForConvention(69, 'roman', { keyTonicPitchClass: gKey.pitchClass, keyMode: 'major' }), 'ii');

    // Minor Roman numerals
    const aMin = parseKeyTonic('A Minor');
    assert.equal(aMin.pitchClass, 9);
    assert.equal(aMin.mode, 'minor');
    assert.equal(formatMidiForConvention(69, 'roman', { keyTonicPitchClass: aMin.pitchClass, keyMode: 'minor' }), 'i');
    assert.equal(formatMidiForConvention(72, 'roman', { keyTonicPitchClass: aMin.pitchClass, keyMode: 'minor' }), 'III');

    // Changing notation hints never changes semantic fingerprint
    const baseDoc = pieceToMusicDocument(BUILTIN_REPERTOIRE[0]);
    const fpBefore = computeMusicDocumentFingerprint(baseDoc);
    const relabeled = {
      ...baseDoc,
      notationHints: { noteLabelConvention: 'german' as const, locale: 'de' },
    };
    assert.equal(computeMusicDocumentFingerprint(relabeled), fpBefore);
  });

  it('models instrument profiles with range, transposition, and fretted tablature only where supported', () => {
    assert.ok(INSTRUMENT_PROFILES.length >= 10);

    const piano = getInstrumentProfile('piano-grand-88');
    assert.equal(piano.transpositionSemitones, 0);
    assert.equal(piano.supportsTab, false);
    assert.deepEqual(getPlayableTabPositions(60, piano), []);

    const clarinet = getInstrumentProfile('clarinet-bb');
    assert.equal(clarinet.transpositionSemitones, -2);
    assert.equal(writtenToSoundingMidi(62, clarinet), 60); // written D4 sounds C4
    assert.equal(soundingToWrittenMidi(60, clarinet), 62); // sounding C4 written D4
    assert.equal(isMidiInInstrumentRange(60, clarinet), true);
    assert.equal(isMidiInInstrumentRange(30, clarinet), false);

    const guitar = getInstrumentProfile('guitar-standard-6');
    assert.equal(guitar.supportsTab, true);
    const e2Positions = getPlayableTabPositions(40, guitar); // open low E string (string 6 fret 0)
    assert.equal(e2Positions.length, 1);
    assert.deepEqual(e2Positions[0], { stringNumber: 6, fret: 0, openMidi: 40 });

    const e4Positions = getPlayableTabPositions(64, guitar);
    assert.ok(e4Positions.some((p) => p.stringNumber === 1 && p.fret === 0));
  });

  it('defaults score editor to read-only and supports select, copy/paste, delete, transpose, undo/redo, loop, comments, and markers', () => {
    const doc = pieceToMusicDocument(BUILTIN_REPERTOIRE[0]);
    const origCount = doc.movements[0].events.length;
    const firstId = doc.movements[0].events[0].id;
    const firstMidi = doc.movements[0].events[0].kind === 'note' ? doc.movements[0].events[0].soundingMidi : 0;

    let state = createScoreEditorState(doc);
    assert.equal(state.readOnly, true);

    // Selection works in read-only mode
    state = selectScoreEvents(state, [firstId]);
    assert.deepEqual(state.selectedEventIds, [firstId]);

    // Mutations are strictly blocked while read-only
    assert.equal(deleteSelectedEvents(state).document.movements[0].events.length, origCount);
    const blockedTranspose = transposeSelectedEvents(state, 2).document.movements[0].events[0];
    assert.equal(blockedTranspose.kind === 'note' ? blockedTranspose.soundingMidi : -1, firstMidi);

    // Unlock to edit
    state = setEditorReadOnly(state, false);
    state = transposeSelectedEvents(state, 2);
    const transposedNote = state.document.movements[0].events[0];
    assert.equal(transposedNote.kind, 'note');
    if (transposedNote.kind === 'note') {
      assert.equal(transposedNote.soundingMidi, firstMidi + 2);
    }

    // Undo / redo
    state = undoScoreEdit(state);
    const undoneNote = state.document.movements[0].events[0];
    assert.equal(undoneNote.kind === 'note' ? undoneNote.soundingMidi : -1, firstMidi);
    state = redoScoreEdit(state);
    const redoneNote = state.document.movements[0].events[0];
    assert.equal(redoneNote.kind === 'note' ? redoneNote.soundingMidi : -1, firstMidi + 2);

    // Copy & paste at end
    state = copySelectedEvents(state);
    state = pasteEventsAtBeat(state, doc.movements[0].timeline.totalBeats);
    assert.equal(state.document.movements[0].events.length, origCount + 1);

    // Delete pasted event
    state = deleteSelectedEvents(state);
    assert.equal(state.document.movements[0].events.length, origCount);

    // Loop, comments, markers
    state = setEditorLoopRange(state, { startBeat: 0, endBeat: 4 });
    assert.deepEqual(state.loopRange, { startBeat: 0, endBeat: 4 });
    assert.deepEqual(setEditorLoopRange(state, { startBeat: 4, endBeat: 2 }).loopRange, { startBeat: 0, endBeat: 4 });

    state = addScoreComment(state, 2, 'Watch thumb-under here');
    assert.equal(state.comments.length, 1);
    state = removeScoreComment(state, state.comments[0].id);
    assert.equal(state.comments.length, 0);

    state = addScoreMarker(state, 4, 'Scale Descent');
    assert.equal(state.markers.length, 1);
    state = removeScoreMarker(state, state.markers[0].id);
    assert.equal(state.markers.length, 0);
  });
});
