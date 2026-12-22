import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { zipSync } from 'fflate';
import { exportClavePack, importClavePack, isSafeClavePackPath } from '../src/audio/clavePack';
import { PianoSynthEngine } from '../src/audio/pianoSynth';
import {
  clearAllSampleBlobs,
  deleteSampleBlob,
  getSampleBlob,
  listStoredSampleBlobIds,
  putSampleBlob,
} from '../src/audio/sampleBlobStore';
import {
  DEFAULT_ADSR,
  type CustomInstrument,
  type SampleAssetRecord,
} from '../src/audio/sampleInstrumentTypes';
import {
  computeSha256Hex,
  computeZonePlaybackRate,
  createMinimalWavBytes,
  inferRootMidiFromFileName,
  matchZonesForNote,
  validateSampleBinary,
} from '../src/audio/sampleValidator';
import { exportProgressJson, importProgressJson } from '../src/storage/backup';
import {
  createBlankCustomInstrument,
  createSampleZoneFromAsset,
  loadSampleLibraryState,
  mergeSampleLibraryStates,
  normalizeSampleLibraryState,
  saveSampleLibraryState,
} from '../src/storage/sampleLibraryStore';

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  return store;
}

describe('Phase 5: Local Sample Manager, Instrument Creator & Safe .clavepack Archives', () => {
  it('validates audio samples, detects root notes from filenames, and rejects invalid media', async () => {
    const wavBytes = createMinimalWavBytes({ durationSec: 0.2, sampleRate: 22050, frequencyHz: 261.63 });
    const valid = validateSampleBinary({
      fileName: 'felt_piano_C4.wav',
      mimeType: 'audio/wav',
      bytes: wavBytes,
      durationSec: 0.2,
    });
    assert.equal(valid.ok, true);
    assert.equal(valid.extension, 'wav');

    // Rejects script disguised as audio
    const fakeScript = new TextEncoder().encode('console.log("pwned")');
    const badHeader = validateSampleBinary({
      fileName: 'bad.wav',
      mimeType: 'audio/wav',
      bytes: fakeScript,
    });
    assert.equal(badHeader.ok, false);

    // Rejects unsupported extension
    const badExt = validateSampleBinary({
      fileName: 'payload.js',
      mimeType: 'text/javascript',
      bytes: wavBytes,
    });
    assert.equal(badExt.ok, false);

    // Rejects over-duration sample
    const tooLong = validateSampleBinary({
      fileName: 'loop.wav',
      mimeType: 'audio/wav',
      bytes: wavBytes,
      durationSec: 45,
    });
    assert.equal(tooLong.ok, false);

    // Filename root MIDI detection
    assert.equal(inferRootMidiFromFileName('felt_piano_C4.wav'), 60);
    assert.equal(inferRootMidiFromFileName('cello-Fs3.ogg'), 54);
    assert.equal(inferRootMidiFromFileName('synth_Bb2.flac'), 46);
    assert.equal(inferRootMidiFromFileName('unlabeled.wav', 64), 64);

    // SHA-256 checksum determinism
    const hash1 = await computeSha256Hex(wavBytes);
    const hash2 = await computeSha256Hex(wavBytes);
    assert.equal(hash1.length, 64);
    assert.equal(hash1, hash2);
  });

  it('matches key ranges, velocity layers, crossfade gains, and pitch-shift playback rates', () => {
    const sampleA: SampleAssetRecord = {
      id: 'smp_soft',
      name: 'Soft C4',
      fileName: 'soft_C4.wav',
      extension: 'wav',
      mimeType: 'audio/wav',
      sizeBytes: 1000,
      durationSec: 1.0,
      sampleRate: 44100,
      channels: 1,
      detectedRootMidi: 60,
      category: 'piano',
      tags: ['soft'],
      favorite: false,
      license: 'CC0-1.0',
      sourceAttribution: 'Test',
      sha256: 'abc',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const softZone = createSampleZoneFromAsset(sampleA, {
      id: 'z_soft',
      lowMidi: 48,
      highMidi: 72,
      lowVelocity: 1,
      highVelocity: 80,
      velocityCrossfade: 20,
      transposeSemitones: 0,
      fineTuneCents: 0,
    });
    const loudZone = createSampleZoneFromAsset(
      { ...sampleA, id: 'smp_loud' },
      {
        id: 'z_loud',
        lowMidi: 48,
        highMidi: 72,
        lowVelocity: 60,
        highVelocity: 127,
        velocityCrossfade: 20,
        transposeSemitones: 12,
      }
    );

    // Soft only at vel 40
    const softMatches = matchZonesForNote([softZone, loudZone], 60, 40);
    assert.equal(softMatches.length, 1);
    assert.equal(softMatches[0].zone.id, 'z_soft');
    assert.equal(softMatches[0].crossfadeGain, 1);

    // Both layers crossfade at vel 70
    const overlapMatches = matchZonesForNote([softZone, loudZone], 60, 70);
    assert.equal(overlapMatches.length, 2);
    assert.ok(overlapMatches[0].crossfadeGain < 1 && overlapMatches[0].crossfadeGain > 0);
    assert.ok(overlapMatches[1].crossfadeGain < 1 && overlapMatches[1].crossfadeGain > 0);

    // Out of key range returns no match
    assert.equal(matchZonesForNote([softZone, loudZone], 30, 80).length, 0);

    // Playback rate honors root + octave transpose
    assert.ok(Math.abs(computeZonePlaybackRate(72, softZone) - 2) < 1e-6);
    assert.ok(Math.abs(computeZonePlaybackRate(60, loudZone) - 2) < 1e-6);
  });

  it('round-trips valid .clavepack archives and strictly rejects unsafe paths, scripts, extra files, and bad checksums', async () => {
    const wavBytes = createMinimalWavBytes({ durationSec: 0.15, sampleRate: 22050, frequencyHz: 440 });
    const sample: SampleAssetRecord = {
      id: 'smp_a4',
      name: 'Test A4',
      fileName: 'test_A4.wav',
      extension: 'wav',
      mimeType: 'audio/wav',
      sizeBytes: wavBytes.byteLength,
      durationSec: 0.15,
      sampleRate: 22050,
      channels: 1,
      detectedRootMidi: 69,
      category: 'synth',
      tags: ['demo'],
      favorite: true,
      license: 'CC-BY-4.0',
      sourceAttribution: 'Local Test',
      sha256: await computeSha256Hex(wavBytes),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const inst: CustomInstrument = {
      ...createBlankCustomInstrument('Warm Test Synth'),
      license: 'CC-BY-4.0',
      zones: [createSampleZoneFromAsset(sample, { id: 'z1', lowMidi: 21, highMidi: 108, loopEnabled: true })],
    };

    const { archiveBytes } = await exportClavePack({
      instrument: inst,
      samples: [sample],
      sampleBytesById: new Map([[sample.id, wavBytes]]),
      license: 'CC-BY-4.0',
      sourceAttribution: 'Local Test',
    });

    const verified = await importClavePack(archiveBytes);
    assert.equal(verified.instrument.name, 'Warm Test Synth');
    assert.equal(verified.manifest.license, 'CC-BY-4.0');
    assert.equal(verified.samples.length, 1);
    assert.equal(verified.sampleBytesById.get(sample.id)?.byteLength, wavBytes.byteLength);
    assert.equal(verified.warnings.length, 0);

    // Path safety helper
    assert.equal(isSafeClavePackPath('samples/smp_a4.wav'), true);
    assert.equal(isSafeClavePackPath('../evil.wav'), false);
    assert.equal(isSafeClavePackPath('/etc/passwd'), false);
    assert.equal(isSafeClavePackPath('samples\\evil.wav'), false);

    // Reject path traversal inside archive
    const enc = new TextEncoder();
    const traversalZip = zipSync({
      'manifest.json': enc.encode(JSON.stringify({ format: 'clavepack', version: 1, files: [] })),
      'mapping.json': enc.encode(JSON.stringify({ instrument: inst, samples: [] })),
      '../escape.wav': wavBytes,
    });
    await assert.rejects(() => importClavePack(traversalZip), /Unsafe file path/);

    // Reject executable/script inside archive
    const scriptZip = zipSync({
      'manifest.json': enc.encode(JSON.stringify({ format: 'clavepack', version: 1, files: [] })),
      'mapping.json': enc.encode(JSON.stringify({ instrument: inst, samples: [] })),
      'samples/exploit.js': enc.encode('alert(1)'),
    });
    await assert.rejects(() => importClavePack(scriptZip), /script|Executable/i);

    // Reject checksum mismatch inside archive
    const badHashZip = zipSync({
      'manifest.json': enc.encode(
        JSON.stringify({
          format: 'clavepack',
          version: 1,
          name: 'Tampered',
          author: 'X',
          license: 'CC0',
          sourceAttribution: '',
          createdAt: new Date().toISOString(),
          files: [
            {
              path: 'samples/smp_a4.wav',
              sha256: '0'.repeat(64),
              sizeBytes: wavBytes.byteLength,
              mimeType: 'audio/wav',
            },
          ],
        })
      ),
      'mapping.json': enc.encode(JSON.stringify({ instrument: inst, samples: [sample] })),
      'samples/smp_a4.wav': wavBytes,
    });
    await assert.rejects(() => importClavePack(badHashZip), /Checksum verification failed/);
  });

  it('persists sample blobs, metadata, and integrates sampleLibrary cleanly with v3 Clave backups', async () => {
    installMemoryLocalStorage();
    await clearAllSampleBlobs();

    const wavBytes = createMinimalWavBytes({ durationSec: 0.1 });
    await putSampleBlob('s_test_1', wavBytes);
    const loadedBlob = await getSampleBlob('s_test_1');
    assert.ok(loadedBlob);
    assert.equal(loadedBlob.byteLength, wavBytes.byteLength);
    assert.deepEqual(await listStoredSampleBlobIds(), ['s_test_1']);
    await deleteSampleBlob('s_test_1');
    assert.equal(await getSampleBlob('s_test_1'), null);

    const sample: SampleAssetRecord = {
      id: 's_meta_1',
      name: 'Rhodes C4',
      fileName: 'rhodes_C4.wav',
      extension: 'wav',
      mimeType: 'audio/wav',
      sizeBytes: wavBytes.byteLength,
      durationSec: 0.8,
      sampleRate: 44100,
      channels: 2,
      detectedRootMidi: 60,
      category: 'keys',
      tags: ['electric'],
      favorite: true,
      license: 'Personal',
      sourceAttribution: 'Self',
      sha256: await computeSha256Hex(wavBytes),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const inst = {
      ...createBlankCustomInstrument('My Rhodes'),
      zones: [createSampleZoneFromAsset(sample)],
    };
    saveSampleLibraryState({
      schemaVersion: 1,
      samples: [sample],
      instruments: [inst],
      activeInstrumentId: inst.id,
    });

    const loaded = loadSampleLibraryState();
    assert.equal(loaded.samples.length, 1);
    assert.equal(loaded.instruments.length, 1);
    assert.equal(loaded.activeInstrumentId, inst.id);

    // Backup export + wipe + restore round-trip
    const backupJson = exportProgressJson();
    const parsedBackup = JSON.parse(backupJson) as { version: number; schemaVersion: number; sampleLibrary?: unknown };
    assert.equal(parsedBackup.version, 3);
    assert.equal(parsedBackup.schemaVersion, 3);
    assert.ok(parsedBackup.sampleLibrary);

    localStorage.clear();
    importProgressJson(backupJson, { mode: 'replace' });
    const restored = loadSampleLibraryState();
    assert.equal(restored.samples.length, 1);
    assert.equal(restored.instruments[0].name, 'My Rhodes');
    assert.equal(restored.activeInstrumentId, inst.id);

    // Merge helper preserves existing & adds incoming without duplicates
    const merged = mergeSampleLibraryStates(
      restored,
      normalizeSampleLibraryState({
        schemaVersion: 1,
        samples: [sample, { ...sample, id: 's_meta_2', name: 'Pad C4' }],
        instruments: [],
        activeInstrumentId: null,
      })
    );
    assert.equal(merged.samples.length, 2);
  });

  it('plays custom sample-mapped instruments with velocity crossfade, pan, loop, ADSR, and sustain in PianoSynthEngine', async () => {
    const startedSources: Array<{
      loop: boolean;
      playbackRate: number;
      pan?: number;
      stoppedAt?: number;
    }> = [];

    const makeAudioParam = (initial = 0) => {
      let current = initial;
      return {
        get value() {
          return current;
        },
        setValueAtTime(v: number) {
          current = v;
        },
        linearRampToValueAtTime(v: number) {
          current = v;
        },
        exponentialRampToValueAtTime(v: number) {
          current = v;
        },
        setTargetAtTime(v: number) {
          current = v;
        },
        cancelScheduledValues() {},
      };
    };

    const mockCtx = {
      state: 'running',
      currentTime: 0,
      destination: {},
      resume: async () => {},
      close: async () => {},
      createGain: () => ({ gain: makeAudioParam(1), connect() {}, disconnect() {} }),
      createWaveShaper: () => ({ curve: null, oversample: 'none', connect() {}, disconnect() {} }),
      createStereoPanner: () => {
        const node = { pan: makeAudioParam(0), connect() {}, disconnect() {} };
        return node;
      },
      createBufferSource: () => {
        const rec = { loop: false, playbackRate: 1, stoppedAt: undefined as number | undefined };
        startedSources.push(rec);
        return {
          buffer: null,
          loop: false,
          loopStart: 0,
          loopEnd: 0,
          playbackRate: {
            setValueAtTime(v: number) {
              rec.playbackRate = v;
            },
          },
          onended: null as null | (() => void),
          connect() {},
          disconnect() {},
          start() {
            rec.loop = this.loop;
          },
          stop(t?: number) {
            rec.stoppedAt = t;
          },
        };
      },
      createOscillator: () => ({
        type: 'triangle',
        frequency: makeAudioParam(440),
        onended: null,
        connect() {},
        disconnect() {},
        start() {},
        stop() {},
      }),
      decodeAudioData: async () => ({
        duration: 1.5,
        length: 44100,
        sampleRate: 44100,
        getChannelData: () => new Float32Array(128).fill(0.2),
      }),
    } as unknown as AudioContext;

    const engine = new PianoSynthEngine({
      contextFactory: () => mockCtx,
      sampleFetcher: async () => new ArrayBuffer(16),
    });

    const customInst: CustomInstrument = {
      ...createBlankCustomInstrument('Layered Keys'),
      zones: [
        {
          id: 'z_low',
          sampleId: 'smp_1',
          rootMidi: 60,
          lowMidi: 48,
          highMidi: 72,
          lowVelocity: 1,
          highVelocity: 100,
          velocityCrossfade: 20,
          gainDb: 0,
          pan: -0.5,
          transposeSemitones: 0,
          fineTuneCents: 0,
          loopEnabled: true,
          loopStartSec: 0.1,
          loopEndSec: 1.2,
          adsr: { ...DEFAULT_ADSR, releaseSec: 0.4 },
        },
        {
          id: 'z_high',
          sampleId: 'smp_1',
          rootMidi: 60,
          lowMidi: 48,
          highMidi: 72,
          lowVelocity: 60,
          highVelocity: 127,
          velocityCrossfade: 20,
          gainDb: -3,
          pan: 0.5,
          transposeSemitones: 12,
          fineTuneCents: 0,
          loopEnabled: false,
          loopStartSec: 0,
          loopEndSec: 0,
          adsr: { ...DEFAULT_ADSR, releaseSec: 0.3 },
        },
      ],
    };

    const dummyWav = createMinimalWavBytes({ durationSec: 0.1 });
    engine.unlock();
    engine.setCustomInstrument(customInst, async () => dummyWav.buffer.slice(0) as ArrayBuffer);
    assert.equal(engine.getActiveCustomInstrumentId(), customInst.id);

    // Wait briefly for async custom sample decode
    await new Promise((r) => setTimeout(r, 20));

    // Trigger note in velocity overlap zone -> 2 layered sources started
    engine.setSustain(true);
    engine.noteOn(60, 80);
    assert.equal(startedSources.length, 2);
    assert.equal(startedSources[0].loop, true);
    assert.ok(Math.abs(startedSources[1].playbackRate - 2) < 1e-6);

    // Note-off while sustain is down keeps voice active
    engine.noteOff(60);
    assert.equal(engine.getActiveVoiceCount(), 1);
    assert.equal(startedSources[0].stoppedAt, undefined);

    // Releasing sustain stops both layers
    engine.setSustain(false);
    assert.ok(startedSources[0].stoppedAt !== undefined);
    assert.ok(startedSources[1].stoppedAt !== undefined);

    engine.dispose();
  });
});
