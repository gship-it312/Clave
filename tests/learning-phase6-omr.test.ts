import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  OMR_ENGINE_BENCHMARKS,
  addOmrEvent,
  computeContrastScore,
  createSyntheticGrandStaffImage,
  createSyntheticOmrChordImage,
  createSyntheticOmrStaffImage,
  deleteOmrEvent,
  denoiseIsolatedPixels,
  detectOmrSourceFormat,
  inspectOmrInput,
  makeBbox,
  mergeReRecognizedRegion,
  normalizeContrast,
  omrEventsToMusicDocument,
  omrEventsToMusicXml,
  omrEventsToPiece,
  preprocessOmrImage,
  recognizeStaffEvents,
  recomputeOmrEventsForKeySignature,
  runOmrRecognition,
  updateOmrEvent,
} from '../src/omr';
import { validateMusicDocument } from '../src/musicModel';

function makePngHeader(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return bytes;
}

function makeJpegHeader(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(20);
  bytes.set([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08], 0);
  const view = new DataView(bytes.buffer);
  view.setUint16(7, height, false);
  view.setUint16(9, width, false);
  return bytes;
}

function makeTiffHeader(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(40);
  bytes.set([0x49, 0x49, 0x2a, 0x00], 0); // little-endian TIFF
  const view = new DataView(bytes.buffer);
  view.setUint32(4, 8, true); // IFD at offset 8
  view.setUint16(8, 2, true); // 2 entries
  // Tag 256 width
  view.setUint16(10, 256, true);
  view.setUint16(12, 4, true);
  view.setUint32(18, width, true);
  // Tag 257 height
  view.setUint16(22, 257, true);
  view.setUint16(24, 4, true);
  view.setUint32(30, height, true);
  return bytes;
}

describe('Phase 6: Local OMR Subsystem (Inspection, Preprocessing, Recognition, Correction & Export)', () => {
  it('inspects PNG, JPEG, TIFF, and distinguishes vector/text PDFs from scanned-image PDFs', () => {
    const png = inspectOmrInput('page1.png', makePngHeader(1200, 1600));
    assert.equal(png.format, 'png');
    assert.equal(png.widthPx, 1200);
    assert.equal(png.heightPx, 1600);
    assert.equal(png.orientation, 'portrait');
    assert.equal(png.canDecodeInBrowser, true);

    const jpg = inspectOmrInput('scan.jpg', makeJpegHeader(1600, 1000));
    assert.equal(jpg.format, 'jpeg');
    assert.equal(jpg.widthPx, 1600);
    assert.equal(jpg.heightPx, 1000);
    assert.equal(jpg.orientation, 'landscape');
    assert.equal(jpg.canDecodeInBrowser, true);

    const tiff = inspectOmrInput('archive.tif', makeTiffHeader(2400, 3200));
    assert.equal(tiff.format, 'tiff');
    assert.equal(tiff.widthPx, 2400);
    assert.equal(tiff.heightPx, 3200);
    assert.equal(tiff.canDecodeInBrowser, false);

    const enc = new TextEncoder();
    const vectorPdf = enc.encode('%PDF-1.7\n1 0 obj << /Type /Page >> endobj\n2 0 obj << /Type /Font >> endobj');
    const vecInsp = inspectOmrInput('score.pdf', vectorPdf);
    assert.equal(vecInsp.format, 'pdf');
    assert.equal(vecInsp.pdfKind, 'vector-text');
    assert.equal(vecInsp.pageCount, 1);

    const scannedPdf = enc.encode(
      '%PDF-1.7\n1 0 obj << /Type /Page >> endobj\n2 0 obj << /Type /Page >> endobj\n3 0 obj << /Subtype /Image >> endobj'
    );
    const scanInsp = inspectOmrInput('scanned.pdf', scannedPdf);
    assert.equal(scanInsp.pdfKind, 'scanned-image');
    assert.equal(scanInsp.pageCount, 2);

    assert.equal(detectOmrSourceFormat('unknown.bin', new Uint8Array([1, 2, 3, 4])), 'unknown');
    assert.ok(OMR_ENGINE_BENCHMARKS.some((b) => b.status === 'active-local'));
  });

  it('normalizes low-contrast images, denoises isolated speckles, and computes preprocessing reports', () => {
    const data = new Uint8ClampedArray(60 * 40).fill(200);
    // Low-contrast dark bar
    for (let x = 10; x < 50; x++) {
      data[20 * 60 + x] = 100;
      data[21 * 60 + x] = 100;
    }
    // Single isolated noise speckle
    data[5 * 60 + 5] = 100;

    const raw = { width: 60, height: 40, data };
    assert.ok(computeContrastScore(raw) < 0.5);

    const stretched = normalizeContrast(raw);
    assert.equal(stretched.stretched, true);
    assert.ok(computeContrastScore(stretched.image) > 0.9);

    const denoised = denoiseIsolatedPixels(stretched.image, 128);
    assert.equal(denoised.removed, 1);

    const prep = preprocessOmrImage(raw);
    assert.equal(prep.report.contrastStretchApplied, true);
    assert.ok(prep.report.pageBounds.width > 0);
  });

  it('recognizes clean monophonic staff notes and barlines on treble & bass clefs with exact bbox links', () => {
    const trebleMidis = [64, 65, 67, 69, 71, 72]; // E4 F4 G4 A4 B4 C5
    const trebleImg = createSyntheticOmrStaffImage({
      midis: trebleMidis,
      barlineAfterIndices: [2],
      clef: 'treble',
    });
    const insp = inspectOmrInput('treble.png', makePngHeader(trebleImg.width, trebleImg.height));
    const rec = runOmrRecognition(trebleImg, insp, { clefOverride: 'treble' });

    assert.equal(rec.staves.length, 1);
    assert.equal(rec.staves[0].barlineXs.length, 1);
    assert.equal(rec.events.length, trebleMidis.length);
    assert.deepEqual(
      rec.events.map((e) => e.midi),
      trebleMidis
    );
    // Barline splits measure 1 (first 3 notes) from measure 2 (last 3 notes)
    assert.equal(rec.events[0].measure, 1);
    assert.equal(rec.events[3].measure, 2);
    assert.ok(rec.overallConfidence > 0.7);
    assert.ok(rec.events.every((e) => e.bbox.normX >= 0 && e.bbox.normX <= 1));

    // Region re-recognition replaces only the selected half
    const rightHalf = makeBbox(
      Math.round(trebleImg.width / 2),
      0,
      Math.round(trebleImg.width / 2),
      trebleImg.height,
      trebleImg.width,
      trebleImg.height
    );
    const regionEvents = recognizeStaffEvents({
      image: trebleImg,
      threshold: rec.preprocessing.binaryThreshold,
      staves: rec.staves,
      clefOverride: 'treble',
      region: rightHalf,
    });
    const merged = mergeReRecognizedRegion(rec.events, regionEvents, rightHalf);
    assert.equal(merged.length, trebleMidis.length);

    // Bass clef recognition
    const bassMidis = [43, 45, 47, 48]; // G2 A2 B2 C3
    const bassImg = createSyntheticOmrStaffImage({ midis: bassMidis, clef: 'bass' });
    const bassRec = runOmrRecognition(bassImg, insp, { clefOverride: 'bass' });
    assert.deepEqual(
      bassRec.events.map((e) => e.midi),
      bassMidis
    );
  });

  it('groups vertical dyads and triads onto the same startBeat and measure with distinct bboxes', () => {
    // Beat 0: C4-E4-G4 triad (touching stacked thirds), Beat 1: D4-A4 dyad (measure 2)
    const img = createSyntheticOmrChordImage({
      chords: [
        [60, 64, 67],
        [62, 69],
      ],
      barlineAfterIndices: [0],
      clef: 'treble',
    });
    const insp = inspectOmrInput('chords.png', makePngHeader(img.width, img.height));
    const rec = runOmrRecognition(img, insp, { layoutMode: 'single-treble' });

    const beat0 = rec.events.filter((e) => e.startBeat === 0);
    const beat1 = rec.events.filter((e) => e.startBeat === 1);
    assert.equal(beat0.length, 3, `Expected triad (3 notes) at beat 0, got ${beat0.length}`);
    assert.equal(beat1.length, 2, `Expected dyad (2 notes) at beat 1, got ${beat1.length}`);
    assert.ok(beat0.every((e) => e.measure === 1));
    assert.ok(beat1.every((e) => e.measure === 2));
    assert.deepEqual(
      beat0.map((e) => e.midi).sort((a, b) => (a ?? 0) - (b ?? 0)),
      [60, 64, 67]
    );
    assert.deepEqual(
      beat1.map((e) => e.midi).sort((a, b) => (a ?? 0) - (b ?? 0)),
      [62, 69]
    );
    assert.ok(rec.events.every((e) => e.bbox.width > 0 && e.bbox.height > 0 && e.pitchSpelling !== null));
  });

  it('pairs Grand Staff staves in auto and explicit grand-staff modes and preserves hands in UMD + MusicXML', () => {
    const img = createSyntheticGrandStaffImage({
      trebleColumns: [[64, 67], [77]], // E4+G4 dyad, F5
      bassColumns: [[48], [43]], // C3, G2
      barlineAfterIndices: [0],
    });
    const insp = inspectOmrInput('grand.png', makePngHeader(img.width, img.height));
    const autoRec = runOmrRecognition(img, insp, { layoutMode: 'auto', keySignatureFifths: 1 });

    assert.equal(autoRec.staves.length, 2);
    assert.equal(autoRec.staves[0].systemIndex, 0);
    assert.equal(autoRec.staves[1].systemIndex, 0);
    assert.equal(autoRec.staves[0].clef, 'treble');
    assert.equal(autoRec.staves[1].clef, 'bass');

    const trebleNotes = autoRec.events.filter((e) => e.clef === 'treble');
    const bassNotes = autoRec.events.filter((e) => e.clef === 'bass');
    assert.equal(trebleNotes.length, 3);
    assert.equal(bassNotes.length, 2);
    // Both treble & bass share systemIndex 0 and align on beats 0 and 1
    assert.ok(autoRec.events.every((e) => e.systemIndex === 0));
    assert.equal(bassNotes[0].startBeat, 0);
    assert.equal(bassNotes[1].startBeat, 1);
    // Under G major (+1 fifth), F5 on treble line 5 becomes F#5 (MIDI 78)
    assert.ok(trebleNotes.some((e) => e.midi === 78 && e.pitchSpelling?.step === 'F' && e.pitchSpelling?.alter === 1));

    // Phase 2 closure round-trip: Omr events -> Piece -> UniversalMusicDocument v1 -> MusicXML
    const piece = omrEventsToPiece(autoRec.events, {
      title: 'Grand Staff G Major Study',
      keySignatureFifths: 1,
    });
    assert.equal(piece.sharpsOrFlats, 1);
    assert.equal(piece.keySignature, 'G Major');
    assert.ok(piece.notes.some((n) => n.hand === 'right' && n.startBeat === 0));
    assert.ok(piece.notes.some((n) => n.hand === 'left' && n.startBeat === 0));

    const doc = omrEventsToMusicDocument(autoRec.events, {
      title: 'Grand Staff G Major Study',
      keySignatureFifths: 1,
    });
    assert.equal(validateMusicDocument(doc).valid, true);
    assert.equal(doc.movements[0].timeline.keySignatureEvents[0].fifths, 1);
    assert.ok(doc.movements[0].events.some((e) => e.kind === 'note' && e.hand === 'left'));
    assert.ok(doc.movements[0].events.some((e) => e.kind === 'note' && e.hand === 'right' && e.onsetBeat === 0));

    const xml = omrEventsToMusicXml(autoRec.events, {
      title: 'Grand Staff G Major Study',
      keySignatureFifths: 1,
    });
    assert.ok(xml.includes('<fifths>1</fifths>'));
    assert.ok(xml.includes('<staves>2</staves>'));
    assert.ok(xml.includes('<chord/>'));
    assert.ok(xml.includes('<step>F</step>\n          <alter>1</alter>\n          <octave>5</octave>'));
  });

  it('applies key signature accidentals automatically and preserves manual edits when key changes', () => {
    // Treble line 5 (F5 = 77) and line 3 (B4 = 71)
    const img = createSyntheticOmrStaffImage({ midis: [77, 71], clef: 'treble' });
    const insp = inspectOmrInput('key-sig.png', makePngHeader(img.width, img.height));

    // G major (+1 fifth): F5 -> F#5 (78), B4 stays B4 (71)
    const gMajor = runOmrRecognition(img, insp, { keySignatureFifths: 1 });
    assert.equal(gMajor.events[0].midi, 78);
    assert.equal(gMajor.events[0].pitchSpelling?.step, 'F');
    assert.equal(gMajor.events[0].pitchSpelling?.alter, 1);
    assert.equal(gMajor.events[0].accidental, 'sharp');
    assert.equal(gMajor.events[1].midi, 71);

    // F major (-1 fifth): F5 -> F5 (77), B4 -> Bb4 (70)
    const fMajor = runOmrRecognition(img, insp, { keySignatureFifths: -1 });
    assert.equal(fMajor.events[0].midi, 77);
    assert.equal(fMajor.events[1].midi, 70);
    assert.equal(fMajor.events[1].pitchSpelling?.step, 'B');
    assert.equal(fMajor.events[1].pitchSpelling?.alter, -1);
    assert.equal(fMajor.events[1].accidental, 'flat');

    // Manually override event[0] to natural F5 (77) while in G major, then switch to F major -> manual edit survives
    const withManual = updateOmrEvent(gMajor.events, gMajor.events[0].id, { accidental: 'natural' }, 1);
    assert.equal(withManual[0].source, 'manual');
    assert.equal(withManual[0].midi, 77);

    const switchedToFMajor = recomputeOmrEventsForKeySignature(withManual, -1);
    assert.equal(switchedToFMajor[0].source, 'manual');
    assert.equal(switchedToFMajor[0].midi, 77);
    assert.equal(switchedToFMajor[0].accidental, 'natural');
    assert.equal(switchedToFMajor[1].source, 'recognized');
    assert.equal(switchedToFMajor[1].midi, 70);
  });

  it('supports manual corrections, converts to canonical UniversalMusicDocument v1 with recognized provenance, and exports MusicXML', () => {
    const img = createSyntheticOmrStaffImage({ midis: [64, 67, 72], clef: 'treble' });
    const insp = inspectOmrInput('melody.png', makePngHeader(img.width, img.height));
    const rec = runOmrRecognition(img, insp);

    // Manual edit marks source='manual' and confidence=1
    let events = updateOmrEvent(rec.events, rec.events[1].id, {
      midi: 68,
      durationBeats: 2,
      accidental: 'sharp',
      voice: 2,
      measure: 2,
    });
    assert.equal(events[1].midi, 68);
    assert.equal(events[1].source, 'manual');
    assert.equal(events[1].confidence, 1);

    events = addOmrEvent(events, { midi: 74, durationBeats: 1 });
    assert.equal(events.length, 4);
    events = deleteOmrEvent(events, events[3].id);
    assert.equal(events.length, 3);

    const piece = omrEventsToPiece(events, { title: 'Test Scan' });
    assert.equal(piece.notes.length, 3);

    const doc = omrEventsToMusicDocument(events, { title: 'Test Scan' });
    const validation = validateMusicDocument(doc);
    assert.equal(validation.valid, true);
    assert.equal(doc.movements[0].events[0].provenance?.origin, 'recognized');
    assert.equal(doc.movements[0].events[0].provenance?.sourceFormat, 'omr');
    assert.equal(doc.movements[0].events[1].provenance?.origin, 'manual');

    const xml = omrEventsToMusicXml(events, { title: 'Test Scan' });
    assert.ok(xml.includes('<score-partwise'));
    assert.ok(xml.includes('<work-title>Test Scan</work-title>'));
  });
});
