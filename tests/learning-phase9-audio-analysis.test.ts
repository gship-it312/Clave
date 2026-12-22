import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  alignScoreDtw,
  analyzeMonophonicPerformance,
  calibrateNoiseFloor,
  computeRms,
  createEarTrainingChallenge,
  detectOnsetsAndTempo,
  estimateMonophonicPitch,
  evaluateEarTrainingAnswer,
  evaluateMicPitchMatch,
  type EarTrainingKind,
} from '../src/audioAnalysis';

function makeSineWave(freqHz: number, sampleRate: number, length: number, amplitude = 0.4): Float32Array {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    out[i] = amplitude * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
  }
  return out;
}

function makeNoise(length: number, amplitude: number): Float32Array {
  const out = new Float32Array(length);
  let state = 1234567;
  for (let i = 0; i < length; i++) {
    state = (state * 1664525 + 1013904223) >>> 0;
    const u = state / 0xffffffff;
    out[i] = (u * 2 - 1) * amplitude;
  }
  return out;
}

describe('Phase 9: Audio analysis (DSP) & ear training', () => {
  const sampleRate = 44100;

  it('calibrates noise floor and rejects silence, weak input, and noisy signals honestly', () => {
    const quietFrames = [makeNoise(1024, 0.004), makeNoise(1024, 0.005)];
    const cal = calibrateNoiseFloor(quietFrames, sampleRate);
    assert.ok(cal.noiseFloorRms > 0);
    assert.ok(cal.recommendedGateRms > cal.noiseFloorRms);
    assert.ok(cal.noiseFloorDb < -30);

    const silenceEst = estimateMonophonicPitch(new Float32Array(2048), sampleRate, { calibration: cal });
    assert.equal(silenceEst.quality, 'silence');
    assert.equal(silenceEst.reliable, false);
    assert.equal(silenceEst.centsDeviation, null);

    const weakEst = estimateMonophonicPitch(makeSineWave(440, sampleRate, 2048, 0.005), sampleRate, {
      calibration: cal,
    });
    assert.equal(weakEst.quality, 'weak');
    assert.equal(weakEst.reliable, false);
    assert.equal(weakEst.midiNote, null);

    const noiseEst = estimateMonophonicPitch(makeNoise(2048, 0.2), sampleRate, { calibration: cal });
    assert.equal(noiseEst.reliable, false);
    assert.equal(noiseEst.frequencyHz, null);
    assert.ok(noiseEst.quality === 'noisy' || noiseEst.quality === 'polyphonic-suspect');
  });

  it('estimates clean monophonic pitch (Hz, MIDI, note, cents) accurately using YIN', () => {
    const cal = calibrateNoiseFloor([makeNoise(1024, 0.002)], sampleRate);
    const a4 = makeSineWave(440, sampleRate, 2048, 0.45);
    const estA4 = estimateMonophonicPitch(a4, sampleRate, { calibration: cal });
    assert.equal(estA4.reliable, true);
    assert.equal(estA4.quality, 'good');
    assert.equal(estA4.midiNote, 69);
    assert.ok(estA4.frequencyHz !== null && Math.abs(estA4.frequencyHz - 440) < 2);
    assert.ok(estA4.centsDeviation !== null && Math.abs(estA4.centsDeviation) < 8);
    assert.ok(estA4.clarity > 0.9);

    const c4Sharp = makeSineWave(261.63 * Math.pow(2, 20 / 1200), sampleRate, 2048, 0.45);
    const estC4 = estimateMonophonicPitch(c4Sharp, sampleRate, { calibration: cal });
    assert.equal(estC4.reliable, true);
    assert.equal(estC4.midiNote, 60);
    assert.ok(estC4.centsDeviation !== null && Math.abs(estC4.centsDeviation - 20) < 10);
  });

  it('detects note onsets and estimates tempo/pulse stability for simple percussive pulses', () => {
    const durationSec = 2.6;
    const totalSamples = Math.floor(sampleRate * durationSec);
    const signal = new Float32Array(totalSamples);
    const hitTimesSec = [0.1, 0.6, 1.1, 1.6, 2.1]; // 120 BPM (500ms IOI)

    for (const t of hitTimesSec) {
      const start = Math.floor(t * sampleRate);
      for (let i = 0; i < 4000 && start + i < totalSamples; i++) {
        const env = Math.exp(-i / 700);
        signal[start + i] = env * 0.6 * Math.sin((2 * Math.PI * 330 * i) / sampleRate);
      }
    }

    const res = detectOnsetsAndTempo(signal, sampleRate);
    assert.ok(res.onsetTimesMs.length >= 4);
    assert.ok(res.estimatedBpm !== null && Math.abs(res.estimatedBpm - 120) < 8);
    assert.ok(res.pulseStability > 0.8);
    assert.ok(res.confidence > 0.4);
  });

  it('aligns expected and actual onsets using DTW and summarizes separate confidence dimensions', () => {
    const dtw = alignScoreDtw([0, 500, 1000, 1500], [15, 510, 1020, 1495]);
    assert.equal(dtw.path.length, 4);
    assert.ok(dtw.normalizedDistanceMs < 25);
    assert.ok(dtw.confidence > 0.9);
    assert.equal(dtw.alignedFraction, 1);

    const cal = calibrateNoiseFloor([makeNoise(1024, 0.002)], sampleRate);
    const frames = [0.15, 0.25, 0.35, 0.5].map((amp) =>
      estimateMonophonicPitch(makeSineWave(329.63, sampleRate, 2048, amp), sampleRate, {
        calibration: cal,
      })
    );
    const summary = analyzeMonophonicPerformance(frames, {
      onsetTimesMs: [100, 600, 1100, 1600],
      interOnsetIntervalsMs: [500, 500, 500],
      estimatedBpm: 120,
      pulseStability: 0.95,
      confidence: 0.72,
      unreliableRegions: [],
    });
    assert.equal(summary.reliablePitchRatio, 1);
    assert.ok(summary.dynamicsRangeDb > 6);
    assert.ok(summary.confidence.pitch > 0.8);
    assert.ok(summary.confidence.rhythm > 0.6);
    assert.ok(summary.confidence.phrasing > 0.5);
    assert.ok(summary.limitationsNote.toLowerCase().includes('polyphonic'));
    assert.ok(computeRms(makeSineWave(440, sampleRate, 1024, 0.5)) > 0.3);
  });

  it('generates and evaluates deterministic ear-training challenges and mic pitch matches', () => {
    const kinds: EarTrainingKind[] = [
      'interval',
      'chord',
      'mode',
      'cadence',
      'rhythm-dictation',
      'melodic-dictation',
    ];
    for (const kind of kinds) {
      const ch = createEarTrainingChallenge(kind, 7, 60);
      assert.ok(ch.skillId.length > 0);
      assert.ok(ch.options.length >= 4);
      assert.equal(evaluateEarTrainingAnswer(ch, ch.correctAnswerId).correct, true);
      assert.equal(evaluateEarTrainingAnswer(ch, 'definitely-wrong').correct, false);
    }

    assert.equal(evaluateMicPitchMatch(69, 441).correct, true);
    assert.equal(evaluateMicPitchMatch(69, 466.16).correct, false);
    assert.equal(evaluateMicPitchMatch(69, null).correct, false);
  });
});
