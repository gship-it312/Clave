import { midiToFrequency } from '../utils/musicTheory';
import { recordLocalDiagnostic } from '../utils/localDiagnostics';
import type { CustomInstrument } from './sampleInstrumentTypes';
import { clampAdsr, dbToLinearGain, matchZonesForNote } from './sampleValidator';

export const MAX_POLYPHONY = 24;

export interface SampleKeyEntry {
  midi: number;
  file: string;
}

// 30-sample Salamander Grand Piano (Yamaha C5) minor-third keymap covering A0 (21) to C8 (108)
// Max pitch-shift from any 88-key note is <= 2 semitones for natural acoustic timbre.
export const PIANO_SAMPLE_MAP: ReadonlyArray<SampleKeyEntry> = [
  { midi: 21, file: 'A0.mp3' },
  { midi: 24, file: 'C1.mp3' },
  { midi: 27, file: 'Ds1.mp3' },
  { midi: 30, file: 'Fs1.mp3' },
  { midi: 33, file: 'A1.mp3' },
  { midi: 36, file: 'C2.mp3' },
  { midi: 39, file: 'Ds2.mp3' },
  { midi: 42, file: 'Fs2.mp3' },
  { midi: 45, file: 'A2.mp3' },
  { midi: 48, file: 'C3.mp3' },
  { midi: 51, file: 'Ds3.mp3' },
  { midi: 54, file: 'Fs3.mp3' },
  { midi: 57, file: 'A3.mp3' },
  { midi: 60, file: 'C4.mp3' },
  { midi: 63, file: 'Ds4.mp3' },
  { midi: 66, file: 'Fs4.mp3' },
  { midi: 69, file: 'A4.mp3' },
  { midi: 72, file: 'C5.mp3' },
  { midi: 75, file: 'Ds5.mp3' },
  { midi: 78, file: 'Fs5.mp3' },
  { midi: 81, file: 'A5.mp3' },
  { midi: 84, file: 'C6.mp3' },
  { midi: 87, file: 'Ds6.mp3' },
  { midi: 90, file: 'Fs6.mp3' },
  { midi: 93, file: 'A6.mp3' },
  { midi: 96, file: 'C7.mp3' },
  { midi: 99, file: 'Ds7.mp3' },
  { midi: 102, file: 'Fs7.mp3' },
  { midi: 105, file: 'A7.mp3' },
  { midi: 108, file: 'C8.mp3' },
];

export interface SampleMatch {
  sampleMidi: number;
  file: string;
  playbackRate: number;
}

export function findNearestSample(targetMidi: number): SampleMatch {
  const clamped = Math.max(0, Math.min(127, Math.round(targetMidi)));
  let best = PIANO_SAMPLE_MAP[0];
  let bestDist = Math.abs(clamped - best.midi);

  for (let i = 1; i < PIANO_SAMPLE_MAP.length; i++) {
    const entry = PIANO_SAMPLE_MAP[i];
    const dist = Math.abs(clamped - entry.midi);
    if (dist < bestDist) {
      bestDist = dist;
      best = entry;
    }
  }

  return {
    sampleMidi: best.midi,
    file: best.file,
    playbackRate: Math.pow(2, (clamped - best.midi) / 12),
  };
}

export function detectLeadingSilenceOffset(buffer: AudioBuffer, threshold = 0.0035): number {
  if (!buffer || buffer.length === 0 || buffer.sampleRate <= 0) return 0;
  try {
    const data = buffer.getChannelData(0);
    // Cap scan to first 80 ms so we never skip soft intended transients
    const maxScan = Math.min(data.length, Math.round(buffer.sampleRate * 0.08));
    for (let i = 0; i < maxScan; i++) {
      if (Math.abs(data[i]) >= threshold) {
        const backOffSamples = Math.max(0, i - 16);
        return backOffSamples / buffer.sampleRate;
      }
    }
  } catch {
    return 0;
  }
  return 0;
}

export interface DecodedSampleEntry {
  buffer: AudioBuffer;
  startOffsetSec: number;
}

export interface VoiceEnvelopeParams {
  midi: number;
  velocity: number;
  velNorm: number;
  pitchNorm: number;
  decayTimeSec: number;
  maxHoldSec: number;
  peakGain: number;
}

export interface ActiveVoice {
  midi: number;
  source: AudioBufferSourceNode | OscillatorNode;
  gain: GainNode;
  extraSources?: Array<AudioBufferSourceNode | OscillatorNode>;
  extraNodes?: AudioNode[];
  releaseSecOverride?: number;
  sustained: boolean;
  released: boolean;
  stopped: boolean;
  cleanedUp: boolean;
  createdSeq: number;
  autoExpireTimerId: ReturnType<typeof setTimeout> | null;
  cleanupTimerId: ReturnType<typeof setTimeout> | null;
}

export function computeVoiceEnvelope(
  midi: number,
  velocity: number,
  activeVoicesCount: number
): VoiceEnvelopeParams {
  const clampedMidi = Math.max(0, Math.min(127, Math.round(midi)));
  const clampedVel = Math.max(1, Math.min(127, Math.round(velocity)));
  const velNorm = Math.max(0.12, Math.min(1, clampedVel / 127));
  const pitchNorm = Math.max(0, Math.min(1, (clampedMidi - 21) / 87));

  const decayTimeSec = 5.4 - pitchNorm * 3.4;
  const maxHoldSec = decayTimeSec + 0.5;

  // Polyphony scaling keeps dense chords clean without compressor lookahead latency
  const polyScale = 1 / Math.sqrt(Math.max(0, activeVoicesCount) * 0.18 + 1);
  const peakGain = 0.92 * Math.pow(velNorm, 1.3) * polyScale;

  return {
    midi: clampedMidi,
    velocity: clampedVel,
    velNorm,
    pitchNorm,
    decayTimeSec,
    maxHoldSec,
    peakGain,
  };
}

export function selectVoiceToSteal(
  voices: Iterable<[number, Pick<ActiveVoice, 'released' | 'sustained' | 'createdSeq'>]>
): number | null {
  let oldestReleasedMidi: number | null = null;
  let oldestReleasedSeq = Infinity;

  let oldestSustainedMidi: number | null = null;
  let oldestSustainedSeq = Infinity;

  let oldestAnyMidi: number | null = null;
  let oldestAnySeq = Infinity;

  for (const [midi, v] of voices) {
    if (v.released && v.createdSeq < oldestReleasedSeq) {
      oldestReleasedSeq = v.createdSeq;
      oldestReleasedMidi = midi;
    }
    if (v.sustained && v.createdSeq < oldestSustainedSeq) {
      oldestSustainedSeq = v.createdSeq;
      oldestSustainedMidi = midi;
    }
    if (v.createdSeq < oldestAnySeq) {
      oldestAnySeq = v.createdSeq;
      oldestAnyMidi = midi;
    }
  }

  return oldestReleasedMidi ?? oldestSustainedMidi ?? oldestAnyMidi;
}

function createSoftClipCurve(): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const buffer = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buffer);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * 1.1) / Math.tanh(1.1);
  }
  return curve;
}

export type SampleFetcher = (url: string) => Promise<ArrayBuffer>;

export class PianoSynthEngine {
  private ctx: AudioContext | null = null;
  private busInput: GainNode | null = null;
  private softClipper: WaveShaperNode | null = null;
  private masterGain: GainNode | null = null;
  private voices = new Map<number, ActiveVoice>();
  private decodedSamples = new Map<number, DecodedSampleEntry>();
  private rawBytes = new Map<number, ArrayBuffer>();
  private inFlightFetches = new Map<number, Promise<ArrayBuffer | null>>();
  private inFlightDecodes = new Map<number, Promise<DecodedSampleEntry | null>>();
  private preloadStartedForCtx: AudioContext | null = null;
  private sustainActive = false;
  private volume = 0.85;
  private muted = false;
  private voiceSeq = 0;
  private contextFactory?: () => AudioContext | null;
  private sampleFetcher?: SampleFetcher;
  private baseSamplePath: string;
  private failedSampleDiagnostics = new Set<number>();
  private activeCustomInstrument: CustomInstrument | null = null;
  private customSampleLoader: ((sampleId: string) => Promise<ArrayBuffer | null>) | null = null;
  private decodedCustomSamples = new Map<string, DecodedSampleEntry>();
  private inFlightCustomDecodes = new Map<string, Promise<DecodedSampleEntry | null>>();

  constructor(options?: {
    contextFactory?: () => AudioContext | null;
    sampleFetcher?: SampleFetcher;
    baseSamplePath?: string;
  }) {
    this.contextFactory = options?.contextFactory;
    this.sampleFetcher = options?.sampleFetcher;
    this.baseSamplePath = options?.baseSamplePath ?? '/samples/piano';
  }

  private createAudioContext(): AudioContext | null {
    if (this.contextFactory) {
      return this.contextFactory();
    }
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    return new AudioCtx();
  }

  private async fetchSampleBytes(sampleMidi: number, file: string): Promise<ArrayBuffer | null> {
    const cached = this.rawBytes.get(sampleMidi);
    if (cached) return cached;

    const existing = this.inFlightFetches.get(sampleMidi);
    if (existing) return existing;

    const fetcher =
      this.sampleFetcher ||
      (typeof fetch === 'function'
        ? async (url: string) => {
            const res = await fetch(url);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.arrayBuffer();
          }
        : null);

    if (!fetcher) return null;

    const promise = fetcher(`${this.baseSamplePath}/${file}`)
      .then((buf) => {
        this.rawBytes.set(sampleMidi, buf);
        this.inFlightFetches.delete(sampleMidi);
        return buf;
      })
      .catch((err) => {
        this.inFlightFetches.delete(sampleMidi);
        if (!this.failedSampleDiagnostics.has(sampleMidi)) {
          this.failedSampleDiagnostics.add(sampleMidi);
          recordLocalDiagnostic({
            kind: 'audio',
            location: 'pianoSynth.fetchSampleBytes',
            message: `Failed to fetch piano sample ${file}`,
            error: err,
          });
        }
        return null;
      });

    this.inFlightFetches.set(sampleMidi, promise);
    return promise;
  }

  private async ensureSampleDecoded(
    ctx: AudioContext,
    sampleMidi: number,
    file: string
  ): Promise<DecodedSampleEntry | null> {
    const cached = this.decodedSamples.get(sampleMidi);
    if (cached) return cached;

    const existing = this.inFlightDecodes.get(sampleMidi);
    if (existing) return existing;

    if (typeof ctx.decodeAudioData !== 'function') return null;

    const promise = (async () => {
      try {
        const raw = await this.fetchSampleBytes(sampleMidi, file);
        if (!raw || this.ctx !== ctx || ctx.state === 'closed') return null;
        // Clone ArrayBuffer because decodeAudioData detaches its input buffer in browsers
        const bufferCopy = raw.slice(0);
        const decoded = await ctx.decodeAudioData(bufferCopy);
        if (this.ctx !== ctx || (ctx.state as string) === 'closed') return null;
        const entry: DecodedSampleEntry = {
          buffer: decoded,
          startOffsetSec: detectLeadingSilenceOffset(decoded),
        };
        this.decodedSamples.set(sampleMidi, entry);
        return entry;
      } catch (err) {
        if (!this.failedSampleDiagnostics.has(sampleMidi)) {
          this.failedSampleDiagnostics.add(sampleMidi);
          recordLocalDiagnostic({
            kind: 'audio',
            location: 'pianoSynth.ensureSampleDecoded',
            message: `Failed to decode piano sample ${file}`,
            error: err,
          });
        }
        return null;
      } finally {
        this.inFlightDecodes.delete(sampleMidi);
      }
    })();

    this.inFlightDecodes.set(sampleMidi, promise);
    return promise;
  }

  private startSamplePreload(ctx: AudioContext) {
    if (this.preloadStartedForCtx === ctx) return;
    if (!this.sampleFetcher && typeof fetch !== 'function') return;
    this.preloadStartedForCtx = ctx;

    // Decode middle-octave samples first so practice pieces are ready almost immediately
    const prioritized = [...PIANO_SAMPLE_MAP].sort(
      (a, b) => Math.abs(a.midi - 60) - Math.abs(b.midi - 60)
    );

    void (async () => {
      const BATCH_SIZE = 4;
      for (let i = 0; i < prioritized.length; i += BATCH_SIZE) {
        if (this.ctx !== ctx || ctx.state === 'closed') return;
        const batch = prioritized.slice(i, i + BATCH_SIZE);
        await Promise.all(batch.map((entry) => this.ensureSampleDecoded(ctx, entry.midi, entry.file)));
      }
    })();
  }

  public preloadSampleBytes() {
    if (!this.sampleFetcher && typeof fetch !== 'function') return;
    const prioritized = [...PIANO_SAMPLE_MAP].sort(
      (a, b) => Math.abs(a.midi - 60) - Math.abs(b.midi - 60)
    );
    for (const entry of prioritized) {
      void this.fetchSampleBytes(entry.midi, entry.file);
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx && this.ctx.state === 'closed') {
      this.resetContextRefs();
    }

    if (!this.ctx) {
      const created = this.createAudioContext();
      if (!created) return null;
      this.ctx = created;

      // Zero-lookahead master bus: busInput -> softClipper -> masterGain -> destination
      this.busInput = this.ctx.createGain();
      this.busInput.gain.setValueAtTime(1, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime);

      if (typeof this.ctx.createWaveShaper === 'function') {
        this.softClipper = this.ctx.createWaveShaper();
        this.softClipper.curve = createSoftClipCurve();
        this.softClipper.oversample = 'none';
        this.busInput.connect(this.softClipper);
        this.softClipper.connect(this.masterGain);
      } else {
        this.busInput.connect(this.masterGain);
      }

      this.masterGain.connect(this.ctx.destination);
      this.startSamplePreload(this.ctx);
    }

    if (this.ctx.state === 'suspended') {
      void Promise.resolve(this.ctx.resume()).catch(() => {
        // Ignore browser autoplay rejection before first user gesture
      });
    }
    return this.ctx;
  }

  private resetContextRefs() {
    this.ctx = null;
    this.busInput = null;
    this.softClipper = null;
    this.masterGain = null;
    this.preloadStartedForCtx = null;
    this.decodedSamples.clear();
    this.inFlightDecodes.clear();
    this.decodedCustomSamples.clear();
    this.inFlightCustomDecodes.clear();
  }

  public getActiveCustomInstrumentId(): string | null {
    return this.activeCustomInstrument?.id ?? null;
  }

  public setCustomInstrument(
    instrument: CustomInstrument | null,
    loadSampleBytes?: (sampleId: string) => Promise<ArrayBuffer | null>
  ) {
    this.stopAll(false);
    this.activeCustomInstrument = instrument;
    this.customSampleLoader = loadSampleBytes ?? null;
    this.decodedCustomSamples.clear();
    this.inFlightCustomDecodes.clear();

    if (instrument && loadSampleBytes && this.ctx && this.ctx.state !== 'closed') {
      const sampleIds = Array.from(new Set(instrument.zones.map((z) => z.sampleId)));
      for (const sampleId of sampleIds) {
        void this.ensureCustomSampleDecoded(this.ctx, sampleId);
      }
    }
  }

  public invalidateCustomSampleCache(sampleId?: string) {
    if (sampleId) {
      this.decodedCustomSamples.delete(sampleId);
      this.inFlightCustomDecodes.delete(sampleId);
    } else {
      this.decodedCustomSamples.clear();
      this.inFlightCustomDecodes.clear();
    }
  }

  private async ensureCustomSampleDecoded(
    ctx: AudioContext,
    sampleId: string
  ): Promise<DecodedSampleEntry | null> {
    const cached = this.decodedCustomSamples.get(sampleId);
    if (cached) return cached;
    const inflight = this.inFlightCustomDecodes.get(sampleId);
    if (inflight) return inflight;
    if (!this.customSampleLoader || typeof ctx.decodeAudioData !== 'function') return null;

    const loader = this.customSampleLoader;
    const promise = (async () => {
      try {
        const raw = await loader(sampleId);
        if (!raw || this.ctx !== ctx || ctx.state === 'closed') return null;
        const decoded = await ctx.decodeAudioData(raw.slice(0));
        if (this.ctx !== ctx || (ctx.state as string) === 'closed') return null;
        const entry: DecodedSampleEntry = {
          buffer: decoded,
          startOffsetSec: detectLeadingSilenceOffset(decoded),
        };
        this.decodedCustomSamples.set(sampleId, entry);
        return entry;
      } catch (err) {
        recordLocalDiagnostic({
          kind: 'audio',
          location: 'pianoSynth.ensureCustomSampleDecoded',
          message: `Failed to decode custom sample ${sampleId}`,
          error: err,
        });
        return null;
      } finally {
        this.inFlightCustomDecodes.delete(sampleId);
      }
    })();

    this.inFlightCustomDecodes.set(sampleId, promise);
    return promise;
  }

  public async previewSampleBytes(
    bytes: ArrayBuffer | Uint8Array,
    options?: { rootMidi?: number; targetMidi?: number; gainDb?: number }
  ): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx || !this.busInput || typeof ctx.decodeAudioData !== 'function') return false;
    try {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
      const decoded = await ctx.decodeAudioData(copy.buffer);
      if (this.ctx !== ctx || (ctx.state as string) === 'closed' || !this.busInput) return false;
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      const rootMidi = options?.rootMidi ?? 60;
      const targetMidi = options?.targetMidi ?? rootMidi;
      src.buffer = decoded;
      src.playbackRate.setValueAtTime(Math.pow(2, (targetMidi - rootMidi) / 12), ctx.currentTime);
      gain.gain.setValueAtTime(Math.min(1, dbToLinearGain(options?.gainDb ?? 0) * 0.85), ctx.currentTime);
      src.connect(gain);
      gain.connect(this.busInput);
      src.onended = () => {
        try {
          src.disconnect();
        } catch {
          // Ignore
        }
        try {
          gain.disconnect();
        } catch {
          // Ignore
        }
      };
      src.start(ctx.currentTime, detectLeadingSilenceOffset(decoded));
      return true;
    } catch {
      return false;
    }
  }

  public unlock() {
    this.ensureContext();
  }

  public getDecodedSampleCount(): number {
    return this.decodedSamples.size;
  }

  public getActiveVoiceCount(): number {
    return this.voices.size;
  }

  public isSustainActive(): boolean {
    return this.sustainActive;
  }

  public isAudioReady(): boolean {
    return !this.muted && this.ctx !== null && this.ctx.state === 'running';
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx && this.ctx.state !== 'closed') {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.015);
    }
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.masterGain && this.ctx && this.ctx.state !== 'closed') {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.015);
    }
  }

  public noteOn(midi: number, velocity = 92) {
    if (!Number.isFinite(midi) || midi < 0 || midi > 127) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.busInput) return;

    const clampedMidi = Math.round(midi);

    if (this.voices.has(clampedMidi)) {
      this.forceStopVoice(clampedMidi);
    }

    while (this.voices.size >= MAX_POLYPHONY) {
      const victimMidi = selectVoiceToSteal(this.voices.entries());
      if (victimMidi === null) break;
      this.forceStopVoice(victimMidi);
    }

    const env = computeVoiceEnvelope(clampedMidi, velocity, this.voices.size);
    const now = ctx.currentTime;

    // Route through active custom sample-mapped instrument when configured
    if (this.activeCustomInstrument && typeof ctx.createBufferSource === 'function') {
      const matches = matchZonesForNote(this.activeCustomInstrument.zones, env.midi, env.velocity);
      if (matches.length > 0) {
        const masterCustomGain = dbToLinearGain(this.activeCustomInstrument.masterGainDb);
        const masterVoiceGain = ctx.createGain();
        masterVoiceGain.gain.setValueAtTime(1, now);
        masterVoiceGain.connect(this.busInput);

        const activeSources: AudioBufferSourceNode[] = [];
        const extraNodes: AudioNode[] = [];
        let maxReleaseSec = 0.18;

        for (const matchItem of matches) {
          const sampleEntry = this.decodedCustomSamples.get(matchItem.zone.sampleId);
          if (!sampleEntry) {
            void this.ensureCustomSampleDecoded(ctx, matchItem.zone.sampleId);
            continue;
          }
          const adsr = clampAdsr(matchItem.zone.adsr);
          maxReleaseSec = Math.max(maxReleaseSec, adsr.releaseSec);

          const layerSrc = ctx.createBufferSource();
          layerSrc.buffer = sampleEntry.buffer;
          layerSrc.playbackRate.setValueAtTime(matchItem.playbackRate, now);

          if (matchItem.zone.loopEnabled && matchItem.zone.loopEndSec > matchItem.zone.loopStartSec) {
            layerSrc.loop = true;
            layerSrc.loopStart = Math.max(0, Math.min(sampleEntry.buffer.duration, matchItem.zone.loopStartSec));
            layerSrc.loopEnd = Math.max(
              layerSrc.loopStart + 0.01,
              Math.min(sampleEntry.buffer.duration, matchItem.zone.loopEndSec)
            );
          }

          const layerGain = ctx.createGain();
          const targetPeak = Math.min(
            1.4,
            env.peakGain * masterCustomGain * dbToLinearGain(matchItem.zone.gainDb) * matchItem.crossfadeGain
          );
          const sustainGain = Math.max(0.0001, targetPeak * adsr.sustainLevel);
          layerGain.gain.setValueAtTime(0.0001, now);
          layerGain.gain.linearRampToValueAtTime(Math.max(0.0001, targetPeak), now + adsr.attackSec);
          layerGain.gain.exponentialRampToValueAtTime(sustainGain, now + adsr.attackSec + adsr.decaySec);

          const panVal = Math.max(-1, Math.min(1, matchItem.zone.pan));
          if (Math.abs(panVal) > 0.01 && typeof ctx.createStereoPanner === 'function') {
            const panner = ctx.createStereoPanner();
            panner.pan.setValueAtTime(panVal, now);
            layerSrc.connect(layerGain);
            layerGain.connect(panner);
            panner.connect(masterVoiceGain);
            extraNodes.push(layerGain, panner);
          } else {
            layerSrc.connect(layerGain);
            layerGain.connect(masterVoiceGain);
            extraNodes.push(layerGain);
          }

          layerSrc.start(now, sampleEntry.startOffsetSec);
          activeSources.push(layerSrc);
        }

        if (activeSources.length > 0) {
          const primary = activeSources[0];
          const extraSources = activeSources.slice(1);
          const voice: ActiveVoice = {
            midi: env.midi,
            source: primary,
            gain: masterVoiceGain,
            extraSources,
            extraNodes,
            releaseSecOverride: maxReleaseSec,
            sustained: false,
            released: false,
            stopped: false,
            cleanedUp: false,
            createdSeq: ++this.voiceSeq,
            autoExpireTimerId: null,
            cleanupTimerId: null,
          };
          primary.onended = () => {
            this.cleanupVoice(env.midi, voice);
          };
          voice.autoExpireTimerId = setTimeout(() => {
            if (this.voices.get(env.midi) === voice && !voice.released) {
              this.releaseVoice(env.midi, voice, maxReleaseSec);
            }
          }, Math.round((env.maxHoldSec + 2) * 1000));
          this.voices.set(env.midi, voice);
          return;
        }
        try {
          masterVoiceGain.disconnect();
        } catch {
          // Ignore
        }
      }
    }

    const match = findNearestSample(env.midi);
    const sample = this.decodedSamples.get(match.sampleMidi);

    const gain = ctx.createGain();
    let source: AudioBufferSourceNode | OscillatorNode;

    if (sample && typeof ctx.createBufferSource === 'function') {
      const bufSource = ctx.createBufferSource();
      bufSource.buffer = sample.buffer;
      bufSource.playbackRate.setValueAtTime(match.playbackRate, now);

      gain.gain.setValueAtTime(env.peakGain, now);
      bufSource.connect(gain);
      gain.connect(this.busInput);
      bufSource.start(now, sample.startOffsetSec);
      source = bufSource;
    } else {
      // Ensure immediate response if pressed before the sample finished decoding; trigger decode immediately
      void this.ensureSampleDecoded(ctx, match.sampleMidi, match.file);

      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(midiToFrequency(env.midi), now);

      const fallbackGain = Math.min(0.24, env.peakGain * 0.3);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(fallbackGain, now + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0004, now + Math.min(2.2, env.decayTimeSec));

      osc.connect(gain);
      gain.connect(this.busInput);
      osc.start(now);
      source = osc;
    }

    const voice: ActiveVoice = {
      midi: env.midi,
      source,
      gain,
      sustained: false,
      released: false,
      stopped: false,
      cleanedUp: false,
      createdSeq: ++this.voiceSeq,
      autoExpireTimerId: null,
      cleanupTimerId: null,
    };

    source.onended = () => {
      this.cleanupVoice(env.midi, voice);
    };

    voice.autoExpireTimerId = setTimeout(() => {
      if (this.voices.get(env.midi) === voice && !voice.released) {
        this.releaseVoice(env.midi, voice, 0.12);
      }
    }, Math.round(env.maxHoldSec * 1000));

    this.voices.set(env.midi, voice);
  }

  public noteOff(midi: number) {
    if (!Number.isFinite(midi)) return;
    const clampedMidi = Math.round(midi);
    const voice = this.voices.get(clampedMidi);
    if (!voice || !this.ctx || voice.released) return;
    if (this.sustainActive) {
      voice.sustained = true;
      return;
    }
    this.releaseVoice(clampedMidi, voice, voice.releaseSecOverride ?? 0.18);
  }

  public setSustain(active: boolean) {
    this.sustainActive = active;
    if (!active) {
      for (const [midi, voice] of this.voices.entries()) {
        if (voice.sustained && !voice.released) {
          this.releaseVoice(midi, voice, 0.22);
        }
      }
    }
  }

  public stopAll(resetSustain = false) {
    if (resetSustain) {
      this.sustainActive = false;
    }
    for (const midi of Array.from(this.voices.keys())) {
      this.forceStopVoice(midi);
    }
  }

  public dispose() {
    this.stopAll(true);
    const busNodes: Array<{ disconnect: () => void } | null> = [
      this.busInput,
      this.softClipper,
      this.masterGain,
    ];
    for (const node of busNodes) {
      if (!node) continue;
      try {
        node.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    }
    if (this.ctx && this.ctx.state !== 'closed') {
      void Promise.resolve(this.ctx.close()).catch(() => {});
    }
    this.resetContextRefs();
  }

  public playMetronomeClick(accent: boolean) {
    const ctx = this.ensureContext();
    if (!ctx || !this.busInput) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(accent ? 1040 : 740, now);
    osc.frequency.exponentialRampToValueAtTime(accent ? 520 : 380, now + 0.03);
    g.gain.setValueAtTime(accent ? 0.22 : 0.13, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
    osc.connect(g);
    g.connect(this.busInput);
    osc.onended = () => {
      try {
        osc.disconnect();
      } catch {
        // Ignore
      }
      try {
        g.disconnect();
      } catch {
        // Ignore
      }
    };
    osc.start(now);
    osc.stop(now + 0.042);
  }

  private releaseVoice(midi: number, voice: ActiveVoice, releaseSec: number) {
    if (!this.ctx || voice.released) return;
    voice.released = true;

    if (voice.autoExpireTimerId !== null) {
      clearTimeout(voice.autoExpireTimerId);
      voice.autoExpireTimerId = null;
    }

    const now = this.ctx.currentTime;
    const gainParam = voice.gain.gain;
    const tau = Math.max(0.008, releaseSec / 4);
    gainParam.cancelScheduledValues(now);
    gainParam.setTargetAtTime(0.0001, now, tau);

    if (!voice.stopped) {
      voice.stopped = true;
      const stopAt = now + releaseSec + 0.04;
      try {
        voice.source.stop(stopAt);
      } catch {
        // Source already stopped
      }
      if (voice.extraSources) {
        for (const extra of voice.extraSources) {
          try {
            extra.stop(stopAt);
          } catch {
            // Source already stopped
          }
        }
      }
    }

    voice.cleanupTimerId = setTimeout(() => {
      this.cleanupVoice(midi, voice);
    }, Math.round((releaseSec + 0.08) * 1000));
  }

  private forceStopVoice(midi: number) {
    const voice = this.voices.get(midi);
    if (!voice) return;
    if (this.ctx && !voice.released) {
      this.releaseVoice(midi, voice, 0.025);
    } else {
      this.cleanupVoice(midi, voice);
    }
    if (this.voices.get(midi) === voice) {
      this.voices.delete(midi);
    }
  }

  private cleanupVoice(midi: number, voice: ActiveVoice) {
    if (this.voices.get(midi) === voice) {
      this.voices.delete(midi);
    }
    if (voice.autoExpireTimerId !== null) {
      clearTimeout(voice.autoExpireTimerId);
      voice.autoExpireTimerId = null;
    }
    if (voice.cleanupTimerId !== null) {
      clearTimeout(voice.cleanupTimerId);
      voice.cleanupTimerId = null;
    }
    if (voice.cleanedUp) return;
    voice.cleanedUp = true;

    try {
      voice.source.disconnect();
    } catch {
      // Ignore already-disconnected nodes
    }
    if (voice.extraSources) {
      for (const extra of voice.extraSources) {
        try {
          extra.disconnect();
        } catch {
          // Ignore already-disconnected nodes
        }
      }
    }
    if (voice.extraNodes) {
      for (const node of voice.extraNodes) {
        try {
          node.disconnect();
        } catch {
          // Ignore already-disconnected nodes
        }
      }
    }
    try {
      voice.gain.disconnect();
    } catch {
      // Ignore already-disconnected nodes
    }
  }
}

export const pianoSynth = new PianoSynthEngine();
