import assert from 'node:assert/strict';
import test from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { extractMusicXmlFromMxl } from '../src/utils/mxlReader';
import { importScoreFromFile, MAX_IMPORT_FILE_BYTES, parseMusicXml } from '../src/utils/scoreImporters';

const TWO_NOTE_SCORE = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <work><work-title>Two Note MXL</work-title></work>
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type></note>
      <note><pitch><step>E</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type></note>
    </measure>
  </part>
</score-partwise>`;

function toArrayBuffer(u8: Uint8Array): ArrayBuffer {
  const buf = new ArrayBuffer(u8.byteLength);
  new Uint8Array(buf).set(u8);
  return buf;
}

test('WP 12.12: imports valid .mxl via container.xml rootfile', async () => {
  const containerXml = `<?xml version="1.0" encoding="UTF-8"?>
<container>
  <rootfiles>
    <rootfile full-path="scores/duet.musicxml" media-type="application/vnd.recordare.musicxml+xml"/>
  </rootfiles>
</container>`;
  const zipped = zipSync({
    'META-INF/container.xml': strToU8(containerXml),
    'scores/duet.musicxml': strToU8(TWO_NOTE_SCORE),
  });

  const extracted = extractMusicXmlFromMxl(toArrayBuffer(zipped));
  const piece = parseMusicXml(extracted);
  assert.equal(piece.title, 'Two Note MXL');
  assert.deepEqual(
    piece.notes.map((n) => n.midi),
    [60, 64]
  );

  const file = new File([toArrayBuffer(zipped)], 'duet.mxl', {
    type: 'application/vnd.recordare.musicxml',
  });
  const imported = await importScoreFromFile(file);
  assert.deepEqual(
    imported.notes.map((n) => n.midi),
    [60, 64]
  );
});

test('WP 12.12: falls back to first .xml/.musicxml outside META-INF when container.xml is absent', () => {
  const zipped = zipSync({
    'META-INF/manifest.xml': strToU8('<manifest/>'),
    'piece.musicxml': strToU8(TWO_NOTE_SCORE),
  });
  const piece = parseMusicXml(extractMusicXmlFromMxl(toArrayBuffer(zipped)));
  assert.deepEqual(
    piece.notes.map((n) => n.midi),
    [60, 64]
  );
});

test('WP 12.12: throws clear error for archives without a MusicXML score', () => {
  const zipped = zipSync({
    'META-INF/container.xml': strToU8('<container><rootfiles/></container>'),
    'notes.txt': strToU8('not musicxml'),
  });
  assert.throws(
    () => extractMusicXmlFromMxl(toArrayBuffer(zipped)),
    /This \.mxl archive does not contain a MusicXML score\./
  );
});

test('WP 12.12: rejects oversized uncompressed entries (> 20 MB) and oversized archives (> 5 MB)', () => {
  const oversizedEntry = new Uint8Array(20 * 1024 * 1024 + 64);
  const zippedOversized = zipSync({
    'META-INF/container.xml': strToU8('<container><rootfiles><rootfile full-path="huge.musicxml"/></rootfiles></container>'),
    'huge.musicxml': oversizedEntry,
  });
  assert.ok(zippedOversized.byteLength < MAX_IMPORT_FILE_BYTES);
  assert.throws(
    () => extractMusicXmlFromMxl(toArrayBuffer(zippedOversized)),
    /This \.mxl archive does not contain a MusicXML score\./
  );

  const oversizedBuffer = new ArrayBuffer(MAX_IMPORT_FILE_BYTES + 1);
  assert.throws(
    () => extractMusicXmlFromMxl(oversizedBuffer),
    /This \.mxl archive does not contain a MusicXML score\./
  );
});

test('WP 12.12: rejects path-traversal entries in container.xml and fallback paths', () => {
  const parentTraversal = zipSync({
    'META-INF/container.xml': strToU8('<container><rootfiles><rootfile full-path="../evil.musicxml"/></rootfiles></container>'),
    '../evil.musicxml': strToU8(TWO_NOTE_SCORE),
  });
  assert.throws(
    () => extractMusicXmlFromMxl(toArrayBuffer(parentTraversal)),
    /This \.mxl archive does not contain a MusicXML score\./
  );

  const absolutePath = zipSync({
    'META-INF/container.xml': strToU8('<container><rootfiles><rootfile full-path="/etc/passwd.xml"/></rootfiles></container>'),
    '/etc/passwd.xml': strToU8(TWO_NOTE_SCORE),
  });
  assert.throws(
    () => extractMusicXmlFromMxl(toArrayBuffer(absolutePath)),
    /This \.mxl archive does not contain a MusicXML score\./
  );

  const fallbackTraversal = zipSync({
    '../escape.xml': strToU8(TWO_NOTE_SCORE),
  });
  assert.throws(
    () => extractMusicXmlFromMxl(toArrayBuffer(fallbackTraversal)),
    /This \.mxl archive does not contain a MusicXML score\./
  );
});
