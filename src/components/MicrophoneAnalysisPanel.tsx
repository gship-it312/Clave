import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Mic, MicOff, Play, RefreshCw, Volume2 } from 'lucide-react';
import {
  DEFAULT_NOISE_CALIBRATION,
  analyzeMonophonicPerformance,
  calibrateNoiseFloor,
  createEarTrainingChallenge,
  estimateMonophonicPitch,
  evaluateEarTrainingAnswer,
  evaluateMicPitchMatch,
  type EarTrainingEvaluation,
  type EarTrainingKind,
  type NoiseCalibrationProfile,
  type PitchEstimate,
} from '../audioAnalysis';
import { pianoSynth } from '../audio/pianoSynth';
import { type ActiveLocaleCode, getCatalog } from '../i18n';
import { midiToNoteName } from '../utils/musicTheory';

interface MicrophoneAnalysisPanelProps {
  locale?: ActiveLocaleCode;
}

export const MicrophoneAnalysisPanel: React.FC<MicrophoneAnalysisPanelProps> = ({
  locale = 'en',
}) => {
  const t = getCatalog(locale).mic;
  const earKinds: ReadonlyArray<{ id: EarTrainingKind; label: string }> = useMemo(
    () => [
      { id: 'interval', label: t.kindInterval },
      { id: 'chord', label: t.kindChord },
      { id: 'mode', label: t.kindMode },
      { id: 'cadence', label: t.kindCadence },
      { id: 'rhythm-dictation', label: t.kindRhythm },
      { id: 'melodic-dictation', label: t.kindMelodic },
    ],
    [t]
  );

  const [micActive, setMicActive] = useState(false);
  const [calibrating, setCalibrating] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [calibration, setCalibration] = useState<NoiseCalibrationProfile>(DEFAULT_NOISE_CALIBRATION);
  const [latestPitch, setLatestPitch] = useState<PitchEstimate | null>(null);
  const [recentFrames, setRecentFrames] = useState<PitchEstimate[]>([]);

  // Ear training lab state
  const [earKind, setEarKind] = useState<EarTrainingKind>('interval');
  const [seed, setSeed] = useState(1);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [evaluation, setEvaluation] = useState<EarTrainingEvaluation | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const calibrationRef = useRef<NoiseCalibrationProfile>(DEFAULT_NOISE_CALIBRATION);
  const calibratingFramesRef = useRef<Float32Array[] | null>(null);
  const timeoutsRef = useRef<number[]>([]);

  useEffect(() => {
    calibrationRef.current = calibration;
  }, [calibration]);

  const stopMic = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    calibratingFramesRef.current = null;
    setMicActive(false);
    setCalibrating(false);
  }, []);

  useEffect(() => {
    return () => {
      stopMic();
      timeoutsRef.current.forEach((id) => window.clearTimeout(id));
      timeoutsRef.current = [];
    };
  }, [stopMic]);

  const startMic = useCallback(async () => {
    setMicError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicError(t.unsupportedError);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtor();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);

      streamRef.current = stream;
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      setMicActive(true);

      const buf = new Float32Array(analyser.fftSize);
      let lastUiUpdate = 0;

      const tick = (now: number) => {
        if (!analyserRef.current || !audioCtxRef.current) return;
        analyserRef.current.getFloatTimeDomainData(buf);

        if (calibratingFramesRef.current) {
          calibratingFramesRef.current.push(new Float32Array(buf));
          if (calibratingFramesRef.current.length >= 24) {
            const profile = calibrateNoiseFloor(
              calibratingFramesRef.current,
              audioCtxRef.current.sampleRate
            );
            setCalibration(profile);
            calibratingFramesRef.current = null;
            setCalibrating(false);
          }
        }

        if (now - lastUiUpdate >= 90) {
          lastUiUpdate = now;
          const est = estimateMonophonicPitch(buf, audioCtxRef.current.sampleRate, {
            calibration: calibrationRef.current,
          });
          setLatestPitch(est);
          setRecentFrames((prev) => [...prev.slice(-29), est]);
        }

        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      stopMic();
      setMicError(err instanceof Error ? err.message : t.permissionError);
    }
  }, [stopMic, t.permissionError, t.unsupportedError]);

  const handleCalibrate = () => {
    if (!micActive) return;
    calibratingFramesRef.current = [];
    setCalibrating(true);
  };

  const perfSummary = useMemo(
    () =>
      analyzeMonophonicPerformance(recentFrames, {
        onsetTimesMs: [],
        interOnsetIntervalsMs: [],
        estimatedBpm: null,
        pulseStability: 0,
        confidence: 0,
        unreliableRegions: [],
      }),
    [recentFrames]
  );

  const challenge = useMemo(() => createEarTrainingChallenge(earKind, seed, 60), [earKind, seed]);

  const playChallenge = () => {
    timeoutsRef.current.forEach((id) => window.clearTimeout(id));
    timeoutsRef.current = [];
    pianoSynth.unlock();
    challenge.notesMidi.forEach((midi, idx) => {
      const onset = challenge.onsetsMs[idx] ?? idx * 420;
      const startId = window.setTimeout(() => {
        pianoSynth.noteOn(midi, 88);
        const stopId = window.setTimeout(() => {
          pianoSynth.noteOff(midi);
        }, 360);
        timeoutsRef.current.push(stopId);
      }, onset);
      timeoutsRef.current.push(startId);
    });
  };

  const handleCheckAnswer = (optionId: string) => {
    setSelectedAnswer(optionId);
    setEvaluation(evaluateEarTrainingAnswer(challenge, optionId));
  };

  const handleCheckMicRoot = () => {
    if (!latestPitch) {
      setEvaluation({
        correct: false,
        confidence: 0,
        feedback: t.enableMicHint,
      });
      return;
    }
    setEvaluation(evaluateMicPitchMatch(challenge.rootMidi, latestPitch.frequencyHz));
  };

  const handleNextChallenge = () => {
    setSeed((s) => s + 1);
    setSelectedAnswer(null);
    setEvaluation(null);
  };

  const qualityLabel = latestPitch
    ? latestPitch.quality === 'good'
      ? t.qualityReliable
      : latestPitch.quality === 'polyphonic-suspect'
        ? t.qualityPolyphonic
        : latestPitch.quality === 'noisy'
          ? t.qualityNoisy
          : latestPitch.quality === 'weak'
            ? t.qualityWeak
            : t.qualitySilence
    : t.qualityIdle;

  return (
    <section
      aria-labelledby="mic-analysis-heading"
      className="bg-white dark:bg-[#131822] rounded-xl border border-[#E4E7EC] dark:border-[#222938] overflow-hidden"
    >
      <div className="px-5 py-4 border-b border-[#E4E7EC] dark:border-[#222938] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 id="mic-analysis-heading" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t.heading}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {t.subtitle}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={!micActive || calibrating}
            onClick={handleCalibrate}
            className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none min-h-[36px]"
          >
            {calibrating ? t.calibrating : t.calibrate}
          </button>
          <button
            type="button"
            onClick={() => (micActive ? stopMic() : void startMic())}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium min-h-[36px] ${
              micActive
                ? 'bg-rose-600 text-white hover:bg-rose-700'
                : 'bg-blue-600 text-white hover:bg-blue-700'
            }`}
          >
            {micActive ? <MicOff className="w-3.5 h-3.5" aria-hidden="true" /> : <Mic className="w-3.5 h-3.5" aria-hidden="true" />}
            {micActive ? t.stopMic : t.enableMic}
          </button>
        </div>
      </div>

      <div className="p-5 space-y-5">
        {micError && (
          <p role="alert" className="text-xs text-rose-700 dark:text-rose-300">
            {micError}
          </p>
        )}

        {/* Tuner & Signal Quality */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] p-3.5 bg-slate-50/60 dark:bg-[#0D111A]/60">
            <div className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400 font-medium">
              {t.pitchCardTitle}
            </div>
            <div className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {latestPitch?.reliable && latestPitch.noteName
                ? `${latestPitch.noteName} (${latestPitch.frequencyHz} Hz)`
                : '—'}
            </div>
            <div className="mt-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              {latestPitch?.reliable && latestPitch.centsDeviation !== null
                ? t.deviationLabel.replace(
                    '{cents}',
                    `${latestPitch.centsDeviation > 0 ? '+' : ''}${latestPitch.centsDeviation}`
                  )
                : latestPitch?.reason ?? t.pitchPlaceholder}
            </div>
          </div>

          <div className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] p-3.5 bg-slate-50/60 dark:bg-[#0D111A]/60">
            <div className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400 font-medium">
              {t.qualityCardTitle}
            </div>
            <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {qualityLabel}
            </div>
            <div className="mt-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              {t.floorLabel}: {calibration.noiseFloorDb} dB · {t.gateLabel}: {calibration.recommendedGateRms.toFixed(3)} RMS
            </div>
            <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              {t.clarityLabel}: {latestPitch ? Math.round(latestPitch.clarity * 100) : 0}% · {t.snrLabel}: {latestPitch ? latestPitch.snrDb : 0} dB
            </div>
          </div>

          <div className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] p-3.5 bg-slate-50/60 dark:bg-[#0D111A]/60">
            <div className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400 font-medium">
              {t.confidenceCardTitle}
            </div>
            <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 text-xs tabular-nums text-slate-700 dark:text-slate-200">
              <span>{t.pitchMetric}: {Math.round(perfSummary.confidence.pitch * 100)}%</span>
              <span>{t.rhythmMetric}: {Math.round(perfSummary.confidence.rhythm * 100)}%</span>
              <span>{t.phrasingMetric}: {Math.round(perfSummary.confidence.phrasing * 100)}%</span>
              <span>{t.stabilityMetric}: {Math.round(perfSummary.confidence.overallStability * 100)}%</span>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              {t.polyphonicNote}
            </p>
          </div>
        </div>

        {/* Ear Training & Dictation Lab */}
        <div className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {t.earLabTitle}
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                skill: {challenge.skillId} · root: {midiToNoteName(challenge.rootMidi)}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {earKinds.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  onClick={() => {
                    setEarKind(k.id);
                    setSelectedAnswer(null);
                    setEvaluation(null);
                  }}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium border min-h-[32px] ${
                    earKind === k.id
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                      : 'border-[#E4E7EC] dark:border-[#222938] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {k.label}
                </button>
              ))}
            </div>
          </div>

          <p className="text-xs text-slate-700 dark:text-slate-200">{challenge.prompt}</p>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={playChallenge}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[36px]"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              {t.playPrompt}
            </button>
            {challenge.isMonophonicMicFriendly && (
              <button
                type="button"
                disabled={!micActive}
                onClick={handleCheckMicRoot}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none min-h-[36px]"
              >
                <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                {t.checkSungRoot}
              </button>
            )}
            <button
              type="button"
              onClick={handleNextChallenge}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[36px]"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              {t.next}
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {challenge.options.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleCheckAnswer(opt.id)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium min-h-[34px] ${
                  selectedAnswer === opt.id
                    ? opt.id === challenge.correctAnswerId
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                      : 'border-rose-500 bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200'
                    : 'border-[#E4E7EC] dark:border-[#222938] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {evaluation && (
            <p
              role="status"
              className={`text-xs font-medium ${
                evaluation.correct
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'text-amber-700 dark:text-amber-300'
              }`}
            >
              {evaluation.feedback}
            </p>
          )}
        </div>
      </div>
    </section>
  );
};
