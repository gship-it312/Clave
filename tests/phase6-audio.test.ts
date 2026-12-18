import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_POLYPHONY,
  PIANO_SAMPLE_MAP,
  PianoSynthEngine,
  computeVoiceEnvelope,
  detectLeadingSilenceOffset,
  findNearestSample,
  selectVoiceToSteal,
} from '../src/audio/pianoSynth.ts';

function createMockAudioContext() {
  const createdNodes: Array<{
    kind: string;
    disconnected: boolean;
    stoppedCount: number;
    onended: (() => void) | null;
    startArgs?: unknown[];
    playbackRate?: { value: number };
  }> = [];

  const makeParam = (initial = 0) => {
    const param = {
      value: initial,
      setValueAtTime: (v: number) => {
        param.value = v;
      },
      linearRampToValueAtTime: () => {},
      exponentialRampToValueAtTime: () => {},
      setTargetAtTime: () => {},
      cancelScheduledValues: () => {},
    };
    return param;
  };

  let state: 'suspended' | 'running' | 'closed' = 'suspended';
  let resumeCalls = 0;
  let closeCalls = 0;
  let decodedCount = 0;

  const mockBuffer = (sampleRate = 44100, silentSamples = 882) => {
    const arr = new Float32Array(silentSamples + 100);
    arr[silentSamples] = 0.25;
    return {
      sampleRate,
      length: arr.length,
      getChannelData: () => arr,
    } as unknown as AudioBuffer;
  };

  const mockCtx = {
    get state() {
      return state;
    },
    setState(next: 'suspended' | 'running' | 'closed') {
      state = next;
    },
    sampleRate: 44100,
    currentTime: 1.0,
    destination: {},
    resume() {
      resumeCalls += 1;
      state = 'running';
      return Promise.resolve();
    },
    close() {
      closeCalls += 1;
      state = 'closed';
      return Promise.resolve();
    },
    decodeAudioData(_ab: ArrayBuffer) {
      decodedCount += 1;
      return Promise.resolve(mockBuffer(44100, 882));
    },
    createDynamicsCompressor() {
      throw new Error('DynamicsCompressorNode adds lookahead latency and should not be used');
    },
    createWaveShaper() {
      const node = {
        kind: 'waveShaper',
        disconnected: false,
        stoppedCount: 0,
        onended: null,
        curve: null,
        oversample: 'none',
        connect: () => {},
        disconnect: () => {
          node.disconnected = true;
        },
      };
      createdNodes.push(node);
      return node;
    },
    createGain() {
      const node = {
        kind: 'gain',
        disconnected: false,
        stoppedCount: 0,
        onended: null,
        gain: makeParam(1),
        connect: () => {},
        disconnect: () => {
          node.disconnected = true;
        },
      };
      createdNodes.push(node);
      return node;
    },
    createBufferSource() {
      const rateParam = makeParam(1);
      const node = {
        kind: 'bufferSource',
        disconnected: false,
        stoppedCount: 0,
        onended: null as (() => void) | null,
        buffer: null as AudioBuffer | null,
        playbackRate: rateParam,
        startArgs: [] as unknown[],
        connect: () => {},
        start: (...args: unknown[]) => {
          node.startArgs = args;
        },
        stop: () => {
          node.stoppedCount += 1;
        },
        disconnect: () => {
          node.disconnected = true;
        },
      };
      createdNodes.push(node);
      return node;
    },
    createOscillator() {
      const node = {
        kind: 'oscillator',
        disconnected: false,
        stoppedCount: 0,
        onended: null as (() => void) | null,
        type: 'sine',
        frequency: makeParam(440),
        connect: () => {},
        start: () => {},
        stop: () => {
          node.stoppedCount += 1;
        },
        disconnect: () => {
          node.disconnected = true;
        },
      };
      createdNodes.push(node);
      return node;
    },
  };

  return {
    ctx: mockCtx as unknown as AudioContext,
    setState: (s: 'suspended' | 'running' | 'closed') => mockCtx.setState(s),
    getStats: () => ({
      resumeCalls,
      closeCalls,
      decodedCount,
      createdNodes,
      bufferSources: createdNodes.filter((n) => n.kind === 'bufferSource'),
      oscillators: createdNodes.filter((n) => n.kind === 'oscillator'),
    }),
  };
}

describe('Phase 6: Sample keymap matching, MP3 silence trimming & voice stealing', () => {
  it('maps any MIDI note to the nearest root sample within <= 2 semitones for 88-key range', () => {
    const exact = findNearestSample(60);
    assert.equal(exact.sampleMidi, 60);
    assert.equal(exact.file, 'C4.mp3');
    assert.equal(exact.playbackRate, 1);

    const sharp = findNearestSample(61);
    assert.equal(sharp.sampleMidi, 60);
    assert.ok(Math.abs(sharp.playbackRate - Math.pow(2, 1 / 12)) < 1e-6);

    for (let m = 21; m <= 108; m++) {
      const match = findNearestSample(m);
      assert.ok(Math.abs(m - match.sampleMidi) <= 2);
    }
  });

  it('trims leading MP3 encoder silence while backing off slightly before transient', () => {
    const silent = new Float32Array(2000);
    silent[900] = 0.2;
    const offset = detectLeadingSilenceOffset({
      sampleRate: 44100,
      length: silent.length,
      getChannelData: () => silent,
    } as unknown as AudioBuffer);
    assert.ok(Math.abs(offset - (900 - 16) / 44100) < 1e-6);
  });

  it('scales envelope by pitch/polyphony and steals released -> sustained -> oldest voices', () => {
    const bassEnv = computeVoiceEnvelope(36, 100, 0);
    const trebleEnv = computeVoiceEnvelope(96, 100, 0);
    assert.ok(bassEnv.decayTimeSec > trebleEnv.decayTimeSec);

    const soloEnv = computeVoiceEnvelope(60, 120, 0);
    const chordEnv = computeVoiceEnvelope(60, 120, 12);
    assert.ok(chordEnv.peakGain < soloEnv.peakGain);

    assert.equal(
      selectVoiceToSteal([
        [60, { released: false, sustained: true, createdSeq: 1 }],
        [64, { released: true, sustained: false, createdSeq: 5 }],
        [67, { released: false, sustained: false, createdSeq: 2 }],
      ]),
      64
    );
  });
});

describe('Phase 6: Sample-based PianoSynthEngine lifecycle, sustain, polyphony & cleanup', () => {
  it('preloads & decodes all 30 samples, plays pitch-shifted AudioBufferSourceNode with offset, and disconnects on release', async () => {
    let contextBuilds = 0;
    let latestHarness = createMockAudioContext();

    const synth = new PianoSynthEngine({
      contextFactory: () => {
        contextBuilds += 1;
        latestHarness = createMockAudioContext();
        return latestHarness.ctx;
      },
      sampleFetcher: async () => new ArrayBuffer(64),
    });

    synth.unlock();
    assert.equal(contextBuilds, 1);
    assert.equal(latestHarness.getStats().resumeCalls, 1);

    // Wait for async sample decoding batches to complete
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(synth.getDecodedSampleCount(), PIANO_SAMPLE_MAP.length);
    assert.equal(latestHarness.getStats().decodedCount, PIANO_SAMPLE_MAP.length);

    const busNodeCount = latestHarness.getStats().createdNodes.length; // busInput, masterGain, softClipper
    assert.equal(busNodeCount, 3);

    // Play C#4 (61 -> uses C4 sample with +1 semitone playbackRate and trimmed silence offset)
    synth.setSustain(true);
    synth.noteOn(61, 96);
    assert.equal(synth.getActiveVoiceCount(), 1);
    synth.noteOff(61);
    assert.equal(synth.getActiveVoiceCount(), 1); // sustained

    const sources = latestHarness.getStats().bufferSources;
    assert.equal(sources.length, 1);
    assert.ok(Math.abs(sources[0].playbackRate!.value - Math.pow(2, 1 / 12)) < 1e-6);
    assert.ok(Number(sources[0].startArgs?.[1]) > 0.015);

    // Release sustain -> stops buffer source once and disconnects on onended
    synth.setSustain(false);
    assert.equal(sources[0].stoppedCount, 1);
    sources[0].onended?.();
    assert.equal(synth.getActiveVoiceCount(), 0);
    const voiceNodes = latestHarness.getStats().createdNodes.slice(busNodeCount);
    assert.equal(voiceNodes.length, 2); // bufferSource + gain
    assert.equal(voiceNodes.every((n) => n.disconnected), true);

    // Context closed externally -> recreates context on next noteOn
    latestHarness.setState('closed');
    synth.noteOn(64, 90);
    assert.equal(contextBuilds, 2);
    synth.dispose();
  });

  it('provides zero-silence fallback before samples decode, caps polyphony, and cleans up metronome & dispose', () => {
    const harness = createMockAudioContext();
    const synth = new PianoSynthEngine({
      contextFactory: () => harness.ctx,
      sampleFetcher: () => new Promise(() => {}), // keep decode pending to verify instant fallback
    });

    synth.setSustain(true);
    for (let m = 48; m < 48 + MAX_POLYPHONY + 5; m++) {
      synth.noteOn(m, 85);
    }
    assert.equal(synth.getActiveVoiceCount(), MAX_POLYPHONY);
    assert.equal(harness.getStats().oscillators.length, MAX_POLYPHONY + 5);

    synth.stopAll(false);
    assert.equal(synth.getActiveVoiceCount(), 0);
    assert.equal(synth.isSustainActive(), true);

    const beforeCount = harness.getStats().createdNodes.length;
    synth.playMetronomeClick(true);
    const metroNodes = harness.getStats().createdNodes.slice(beforeCount);
    assert.equal(metroNodes.length, 2);
    const metroOsc = metroNodes.find((n) => n.kind === 'oscillator')!;
    metroOsc.onended?.();
    assert.equal(metroNodes.every((n) => n.disconnected), true);

    synth.dispose();
    assert.equal(synth.isSustainActive(), false);
    assert.equal(harness.getStats().closeCalls, 1);
  });
});
