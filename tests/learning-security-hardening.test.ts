import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { zipSync } from 'fflate';
import { exportClavePack, importClavePack, isSafeClavePackPath } from '../src/audio/clavePack';
import type { CustomInstrument, SampleAssetRecord } from '../src/audio/sampleInstrumentTypes';
import { parseMusicXml, parseXmlRoot } from '../src/utils/importers/musicXmlImporter';
import { extractMusicXmlFromMxl } from '../src/utils/mxlReader';
import { isSafeArchiveEntryPath, readZipEntriesWithLimits } from '../src/utils/zipSafety';

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function buildTinyWavBytes(sampleRate = 22050, frameCount = 220): Uint8Array {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = frameCount * blockAlign;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);
  for (let i = 0; i < frameCount; i++) {
    const sample = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 8000);
    view.setInt16(44 + i * 2, sample, true);
  }
  return new Uint8Array(buf);
}

/**
 * Builds a minimal uncompressed (stored) ZIP archive allowing duplicate entry names
 * so duplicate-entry rejection in readZipEntriesWithLimits is tested against real ZIP bytes.
 */
function buildStoredZipWithEntries(entries: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const cdParts: Uint8Array[] = [];
  let localOffset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const localHeader = new Uint8Array(30 + nameBytes.byteLength);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true);
    lv.setUint32(18, entry.data.byteLength, true); // compressed size
    lv.setUint32(22, entry.data.byteLength, true); // uncompressed size
    lv.setUint16(26, nameBytes.byteLength, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, entry.data);

    const cdHeader = new Uint8Array(46 + nameBytes.byteLength);
    const cv = new DataView(cdHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central directory signature
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint32(20, entry.data.byteLength, true);
    cv.setUint32(24, entry.data.byteLength, true);
    cv.setUint16(28, nameBytes.byteLength, true);
    cv.setUint32(42, localOffset, true);
    cdHeader.set(nameBytes, 46);
    cdParts.push(cdHeader);

    localOffset += localHeader.byteLength + entry.data.byteLength;
  }

  const cdSize = cdParts.reduce((acc, p) => acc + p.byteLength, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, localOffset, true);

  const all = [...localParts, ...cdParts, eocd];
  const totalLen = all.reduce((acc, p) => acc + p.byteLength, 0);
  const out = new Uint8Array(totalLen);
  let cursor = 0;
  for (const part of all) {
    out.set(part, cursor);
    cursor += part.byteLength;
  }
  return out;
}

/**
 * Spoofs the local & central-directory uncompressed size fields down to `fakeSize`
 * on a real deflated single-entry ZIP to verify limits are enforced on actual streamed bytes.
 */
function spoofZipDeclaredOriginalSize(zipBytes: Uint8Array, fakeSize: number): Uint8Array {
  const copy = zipBytes.slice();
  const view = new DataView(copy.buffer, copy.byteOffset, copy.byteLength);
  for (let i = 0; i + 4 <= copy.byteLength; i++) {
    const sig = view.getUint32(i, true);
    if (sig === 0x04034b50 && i + 30 <= copy.byteLength) {
      view.setUint32(i + 22, fakeSize, true);
    } else if (sig === 0x02014b50 && i + 46 <= copy.byteLength) {
      view.setUint32(i + 24, fakeSize, true);
    }
  }
  return copy;
}

describe('Security hardening: streaming ZIP limits, path validation & XML guards', () => {
  it('isSafeArchiveEntryPath rejects unsafe paths and accepts valid archive paths', () => {
    const valid = [
      'META-INF/container.xml',
      'score.musicxml',
      'scores/prelude-1.xml',
      'samples/smp_a4_1234abcd.wav',
    ];
    for (const p of valid) {
      assert.equal(isSafeArchiveEntryPath(p), true, `expected valid path: ${p}`);
      assert.equal(isSafeClavePackPath(p), true, `expected valid clavepack path: ${p}`);
    }

    const invalid = [
      '',
      '   ',
      'samples/bad\u0000name.wav',
      'samples/bad\nname.wav',
      'samples/bad\x7fname.wav',
      '/etc/passwd',
      'samples\\evil.wav',
      '../evil.musicxml',
      'scores/../../secret.xml',
      'C:/Windows/System32/cmd.exe',
      'foo:bar.xml',
      './score.xml',
      'scores/./a.xml',
      'scores//a.xml',
      'scores/',
    ];
    for (const p of invalid) {
      assert.equal(isSafeArchiveEntryPath(p), false, `expected rejected path: ${JSON.stringify(p)}`);
      assert.equal(isSafeClavePackPath(p), false, `expected rejected clavepack path: ${JSON.stringify(p)}`);
    }
  });

  it('readZipEntriesWithLimits enforces streamed byte caps, total caps, file count, and rejects duplicates & empty archives', () => {
    assert.throws(() => readZipEntriesWithLimits(new Uint8Array(0), { maxFileCount: 10, maxTotalBytes: 100 }), /empty/i);
    assert.throws(
      () => readZipEntriesWithLimits(new Uint8Array([1, 2, 3, 4]), { maxFileCount: 10, maxTotalBytes: 100 }),
      /invalid|corrupt|no readable entries|zip/i
    );

    const payload = new Uint8Array(4096);
    payload.fill(65);
    const deflated = zipSync({ 'big.txt': payload }, { level: 9 });
    const spoofed = spoofZipDeclaredOriginalSize(deflated, 8);

    // Must fail even though declared originalSize is spoofed to 8 bytes.
    assert.throws(
      () =>
        readZipEntriesWithLimits(spoofed, {
          maxFileCount: 4,
          maxTotalBytes: 10_000,
          getEntryLimit: () => 1024,
        }),
      /exceeds 1024 byte limit/i
    );

    // Total cumulative byte cap across multiple entries.
    const multi = zipSync(
      {
        'a.txt': new Uint8Array(600),
        'b.txt': new Uint8Array(600),
      },
      { level: 6 }
    );
    assert.throws(
      () =>
        readZipEntriesWithLimits(multi, {
          maxFileCount: 4,
          maxTotalBytes: 1000,
        }),
      /uncompressed payload exceeds 1000 byte limit/i
    );

    // File count limit.
    assert.throws(
      () =>
        readZipEntriesWithLimits(multi, {
          maxFileCount: 1,
          maxTotalBytes: 10_000,
        }),
      /more than 1 files/i
    );

    // Duplicate entry names inside a real ZIP binary.
    const dupZip = buildStoredZipWithEntries([
      { name: 'dup.txt', data: new TextEncoder().encode('first') },
      { name: 'dup.txt', data: new TextEncoder().encode('second') },
    ]);
    assert.throws(
      () =>
        readZipEntriesWithLimits(dupZip, {
          maxFileCount: 10,
          maxTotalBytes: 10_000,
        }),
      /duplicate entry/i
    );

    // Valid skip via getEntryLimit returning null.
    const skipped = readZipEntriesWithLimits(multi, {
      maxFileCount: 4,
      maxTotalBytes: 1000,
      getEntryLimit: (name) => (name === 'a.txt' ? 1000 : null),
    });
    assert.equal(skipped['a.txt']?.byteLength, 600);
    assert.equal(skipped['b.txt'], undefined);
  });

  it('extractMusicXmlFromMxl rejects spoofed-size bomb and unsafe paths while accepting valid MXL', () => {
    const encoder = new TextEncoder();
    const scoreXml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes><note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note></measure></part>
</score-partwise>`;

    const validMxl = zipSync({
      'META-INF/container.xml': encoder.encode(
        '<container><rootfiles><rootfile full-path="score.musicxml"/></rootfiles></container>'
      ),
      'score.musicxml': encoder.encode(scoreXml),
    });
    const extracted = extractMusicXmlFromMxl(toArrayBuffer(validMxl));
    assert.ok(extracted.includes('<score-partwise'));
    assert.equal(parseMusicXml(extracted).notes.length, 1);

    // Spoofed uncompressed header size concealing >20 MB payload.
    const huge = new Uint8Array(21 * 1024 * 1024);
    huge.fill(32);
    const bomb = spoofZipDeclaredOriginalSize(zipSync({ 'score.xml': huge }, { level: 9 }), 12);
    assert.throws(
      () => extractMusicXmlFromMxl(toArrayBuffer(bomb)),
      /does not contain a MusicXML score/i
    );

    // Control-char / colon path traversal rejected in container.xml.
    const badPathMxl = zipSync({
      'META-INF/container.xml': encoder.encode(
        '<container><rootfiles><rootfile full-path="C:/secret.xml"/></rootfiles></container>'
      ),
      'C:/secret.xml': encoder.encode(scoreXml),
    });
    assert.throws(
      () => extractMusicXmlFromMxl(toArrayBuffer(badPathMxl)),
      /does not contain a MusicXML score/i
    );
  });

  it('importClavePack rejects spoofed-size metadata bomb while round-tripping valid archives', async () => {
    const wav = buildTinyWavBytes();
    const sample: SampleAssetRecord = {
      id: 'smp_sec_1',
      name: 'Sec A4',
      fileName: 'a4.wav',
      extension: 'wav',
      mimeType: 'audio/wav',
      sizeBytes: wav.byteLength,
      durationSec: 0.01,
      sampleRate: 44100,
      channels: 1,
      detectedRootMidi: 69,
      category: 'piano',
      tags: ['test'],
      favorite: false,
      license: 'CC0-1.0',
      sourceAttribution: 'Test',
      sha256: '',
      createdAt: '2026-12-22T00:00:00.000Z',
      updatedAt: '2026-12-22T00:00:00.000Z',
    };
    const instrument: CustomInstrument = {
      id: 'inst_sec_1',
      name: 'Sec Inst',
      description: 'Test',
      category: 'piano',
      tags: ['test'],
      favorite: false,
      version: 1,
      license: 'CC0-1.0',
      author: 'Test',
      masterGainDb: 0,
      createdAt: '2026-12-22T00:00:00.000Z',
      updatedAt: '2026-12-22T00:00:00.000Z',
      zones: [
        {
          id: 'z1',
          sampleId: sample.id,
          rootMidi: 69,
          lowMidi: 60,
          highMidi: 72,
          lowVelocity: 1,
          highVelocity: 127,
          velocityCrossfade: 0,
          gainDb: 0,
          pan: 0,
          transposeSemitones: 0,
          fineTuneCents: 0,
          loopEnabled: false,
          loopStartSec: 0,
          loopEndSec: 0,
          adsr: { attackSec: 0.01, decaySec: 0.1, sustainLevel: 0.8, releaseSec: 0.1 },
        },
      ],
    };

    const { archiveBytes } = await exportClavePack({
      instrument,
      samples: [sample],
      sampleBytesById: new Map([[sample.id, wav]]),
    });
    const verified = await importClavePack(archiveBytes);
    assert.equal(verified.samples.length, 1);

    // Spoofed header claiming manifest.json is 20 bytes when deflated content exceeds 2 MB metadata cap.
    const bigMeta = new Uint8Array(2 * 1024 * 1024 + 512);
    bigMeta.fill(32);
    const metaBomb = spoofZipDeclaredOriginalSize(zipSync({ 'manifest.json': bigMeta }, { level: 9 }), 20);
    await assert.rejects(() => importClavePack(metaBomb), /metadata exceeds/i);
  });

  it('parseXmlRoot rejects entities, internal DTD subsets, and excessive nesting while accepting standard MusicXML DOCTYPE', () => {
    const entityXml = `<?xml version="1.0"?><!DOCTYPE score-partwise [<!ENTITY xxe "boom">]><score-partwise>&xxe;</score-partwise>`;
    assert.throws(() => parseXmlRoot(entityXml), /entity declarations/i);

    const bareEntityXml = `<?xml version="1.0"?><!ENTITY x "y"><score-partwise/>`;
    assert.throws(() => parseXmlRoot(bareEntityXml), /entity declarations/i);

    const internalDtdXml = `<?xml version="1.0"?><!DOCTYPE score-partwise [ <!ELEMENT score-partwise ANY> ]><score-partwise/>`;
    assert.throws(() => parseXmlRoot(internalDtdXml), /internal DTD subsets/i);

    // Deeper than MAX_XML_DEPTH (64).
    const depth = 70;
    const nestedXml = `${'<a>'.repeat(depth)}x${'</a>'.repeat(depth)}`;
    assert.throws(() => parseXmlRoot(nestedXml), /maximum allowed depth/i);

    // Standard MusicXML public DOCTYPE with no internal subset must still parse cleanly.
    const standardMusicXml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes><note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note></measure></part>
</score-partwise>`;
    const root = parseXmlRoot(standardMusicXml);
    assert.equal(root.tagName, 'score-partwise');
    assert.equal(parseMusicXml(standardMusicXml).notes[0]?.midi, 60);
  });
});
