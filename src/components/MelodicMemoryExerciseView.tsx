import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Ear, Music2, RotateCcw, Volume2 } from 'lucide-react';
import { pianoSynth } from '../audio/pianoSynth';
import {
  ExerciseEvaluationOutcome,
  MelodyImitationAnswerInput,
} from '../learning/exercise/exerciseEvaluator';
import {
  GeneratedExercise,
  MelodyImitationAnswerPayload,
} from '../learning/exercise/exerciseTypes';
import { midiToNoteName } from '../utils/musicTheory';
import { GrandStaffView } from './GrandStaffView';
import { PianoKeyboard } from './PianoKeyboard';

interface MelodicMemoryExerciseViewProps {
  exercise: GeneratedExercise;
  payload: MelodyImitationAnswerPayload;
  showKeyHighlights?: boolean;
  activeMidiNotes?: Set<number>;
  playedMidis: number[];
  wrongMidis: Set<number>;
  completedOutcome: ExerciseEvaluationOutcome | null;
  onTriggerNoteOn: (midi: number, velocity?: number, source?: 'mouse' | 'touch' | 'midi' | 'qwerty') => void;
  onTriggerNoteOff: (midi: number) => void;
  onSelectChoice: (choiceId: string) => void;
  onClearPlayed: () => void;
  onSubmitPlayed: () => void;
  onSubmitStructuredAnswer?: (input: Omit<MelodyImitationAnswerInput, 'responseMs' | 'usedHint'>) => void;
}

const DEFAULT_NOTE_NAMES = ['C', 'D', 'E', 'F', 'G', 'A', 'B', 'Bb', 'F#'];

export const MelodicMemoryExerciseView: React.FC<MelodicMemoryExerciseViewProps> = ({
  exercise,
  payload,
  showKeyHighlights = true,
  activeMidiNotes,
  playedMidis,
  wrongMidis,
  completedOutcome,
  onTriggerNoteOn,
  onTriggerNoteOff,
  onSelectChoice,
  onClearPlayed,
  onSubmitPlayed,
  onSubmitStructuredAnswer,
}) => {
  const [kbStartOctave, setKbStartOctave] = useState<number>(() => {
    const minPitch = Math.min(...payload.expectedMidis);
    return Math.max(2, Math.min(4, Math.floor(minPitch / 12) - 1));
  });
  const [playbackPhase, setPlaybackPhase] = useState<'idle' | 'playing' | 'memory-hold' | 'ready'>(
    'idle'
  );
  const [playingNoteIdx, setPlayingNoteIdx] = useState<number | null>(null);
  const timersRef = useRef<number[]>([]);

  // Stage E Melodic Dictation rhythm durations synced with playedMidis
  const [activeBeatDuration, setActiveBeatDuration] = useState<number>(1);
  const [dictationDurations, setDictationDurations] = useState<number[]>([]);

  // Stage E Harmonic Dictation local answers
  const [harmonicAnswers, setHarmonicAnswers] = useState<
    Array<{ bassNoteName?: string; rootLabel?: string; quality?: string; romanNumeral?: string }>
  >([]);

  // Stage D toggle between MC and keyboard construct when available
  const [stageDUseKeyboard, setStageDUseKeyboard] = useState<boolean>(
    payload.stageDTask?.responseFormat === 'keyboard-construct'
  );

  // Stage G Harmonization mode: progression selection vs keyboard chords
  const [stageGUseKeyboardChords, setStageGUseKeyboardChords] = useState<boolean>(false);

  const stopAudio = useCallback(() => {
    if (timersRef.current.length > 0) {
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
      pianoSynth.stopAll();
    }
    setPlayingNoteIdx(null);
    setPlaybackPhase('idle');
  }, []);

  useEffect(() => {
    const minPitch = Math.min(...payload.expectedMidis);
    setKbStartOctave(Math.max(2, Math.min(4, Math.floor(minPitch / 12) - 1)));
    setDictationDurations([]);
    setActiveBeatDuration(1);
    setStageDUseKeyboard(payload.stageDTask?.responseFormat === 'keyboard-construct');
    setStageGUseKeyboardChords(false);
    if (payload.stageEDictation?.harmonicEvents) {
      setHarmonicAnswers(payload.stageEDictation.harmonicEvents.map(() => ({})));
    } else {
      setHarmonicAnswers([]);
    }
    stopAudio();
    return () => stopAudio();
  }, [exercise.id, payload.expectedMidis, payload.stageDTask?.responseFormat, payload.stageEDictation?.harmonicEvents, stopAudio]);

  // Keep dictation durations aligned with captured MIDI notes
  useEffect(() => {
    if (payload.taskMode !== 'melodic-dictation') return;
    setDictationDurations((prev) => {
      if (playedMidis.length === prev.length) return prev;
      if (playedMidis.length === 0) return [];
      if (playedMidis.length > prev.length) {
        const additions = Array.from(
          { length: playedMidis.length - prev.length },
          () => activeBeatDuration
        );
        return [...prev, ...additions];
      }
      return prev.slice(0, playedMidis.length);
    });
  }, [playedMidis.length, payload.taskMode, activeBeatDuration]);

  const scheduleTone = (midi: number, onsetMs: number, durationMs: number, velocity = 84) => {
    const s = window.setTimeout(() => pianoSynth.noteOn(midi, velocity), onsetMs);
    const e = window.setTimeout(() => pianoSynth.noteOff(midi), onsetMs + durationMs);
    timersRef.current.push(s, e);
  };

  const playPhrase = () => {
    if (playbackPhase === 'playing' || playbackPhase === 'memory-hold') {
      stopAudio();
      return;
    }
    stopAudio();
    pianoSynth.unlock();
    setPlaybackPhase('playing');

    // Stage D Chord Quality: play chord block
    if (payload.stageDTask?.subFamily === 'chord-quality' && payload.stageDTask.chordMidis) {
      payload.stageDTask.chordMidis.forEach((m) => scheduleTone(m, 0, 1100, 82));
      const doneId = window.setTimeout(() => setPlaybackPhase('ready'), 1180);
      timersRef.current.push(doneId);
      return;
    }

    // Stage D Bass Motion: play 2-note bass sequence
    if (payload.stageDTask?.subFamily === 'bass-motion' && payload.stageDTask.bassSequenceMidis) {
      const seq = payload.stageDTask.bassSequenceMidis;
      seq.forEach((m, idx) => {
        const s = window.setTimeout(() => {
          setPlayingNoteIdx(idx);
          pianoSynth.noteOn(m, 84);
        }, idx * 650);
        const e = window.setTimeout(() => pianoSynth.noteOff(m), idx * 650 + 520);
        timersRef.current.push(s, e);
      });
      const doneId = window.setTimeout(() => {
        setPlayingNoteIdx(null);
        setPlaybackPhase('ready');
      }, seq.length * 650 + 100);
      timersRef.current.push(doneId);
      return;
    }

    // Stage E Harmonic Dictation: play chord progression block by block
    if (payload.stageEDictation?.subFamily === 'harmonic-dictation' && payload.stageEDictation.harmonicEvents) {
      const evs = payload.stageEDictation.harmonicEvents;
      evs.forEach((ev, idx) => {
        const startMs = idx * 1050;
        const idxTimer = window.setTimeout(() => setPlayingNoteIdx(idx), startMs);
        timersRef.current.push(idxTimer);
        scheduleTone(ev.bassMidi, startMs, 880, 82);
        ev.chordMidis.forEach((cm) => scheduleTone(cm, startMs, 860, 74));
      });
      const doneId = window.setTimeout(() => {
        setPlayingNoteIdx(null);
        setPlaybackPhase('ready');
      }, evs.length * 1050 + 100);
      timersRef.current.push(doneId);
      return;
    }

    // Stage G Improvisation: play backing chord loop
    if (payload.stageGCreative?.subFamily === 'improvise-by-ear') {
      const msPerBeat = Math.round(60000 / Math.max(52, payload.tempoBpm));
      let endMs = 0;
      payload.stageGCreative.backingChords.forEach((bc, idx) => {
        const startMs = Math.round(bc.startBeat * msPerBeat);
        const durMs = Math.max(400, Math.round(bc.durationBeats * msPerBeat * 0.88));
        const idxTimer = window.setTimeout(() => setPlayingNoteIdx(idx), startMs);
        timersRef.current.push(idxTimer);
        scheduleTone(bc.bassMidi, startMs, durMs, 80);
        bc.chordMidis.forEach((cm) => scheduleTone(cm, startMs, durMs, 70));
        endMs = Math.max(endMs, startMs + durMs);
      });
      const doneId = window.setTimeout(() => {
        setPlayingNoteIdx(null);
        setPlaybackPhase('ready');
      }, endMs + 100);
      timersRef.current.push(doneId);
      return;
    }

    // Standard / Melodic Dictation / Harmonize Prompt Melody
    let phraseEndMs = 0;
    payload.notes.forEach((item, idx) => {
      const startId = window.setTimeout(() => {
        setPlayingNoteIdx(idx);
        pianoSynth.noteOn(item.midi, 84);
      }, item.onsetMs);

      const stopDelay = Math.max(120, Math.round(item.durationMs * 0.85));
      const stopId = window.setTimeout(() => {
        pianoSynth.noteOff(item.midi);
      }, item.onsetMs + stopDelay);

      timersRef.current.push(startId, stopId);
      phraseEndMs = Math.max(phraseEndMs, item.onsetMs + item.durationMs);
    });

    if (payload.memoryDelayMs > 0) {
      const holdId = window.setTimeout(() => {
        setPlayingNoteIdx(null);
        setPlaybackPhase('memory-hold');
      }, phraseEndMs);
      const readyId = window.setTimeout(() => {
        setPlaybackPhase('ready');
      }, phraseEndMs + payload.memoryDelayMs);
      timersRef.current.push(holdId, readyId);
    } else {
      const doneId = window.setTimeout(() => {
        setPlayingNoteIdx(null);
        setPlaybackPhase('ready');
      }, phraseEndMs + 80);
      timersRef.current.push(doneId);
    }
  };

  const playArpeggiatedChord = () => {
    if (!payload.stageDTask?.chordMidis) return;
    stopAudio();
    pianoSynth.unlock();
    payload.stageDTask.chordMidis.forEach((m, idx) => scheduleTone(m, idx * 220, 650, 82));
  };

  const replayLearnerPlayedMidis = () => {
    if (playedMidis.length === 0) return;
    stopAudio();
    pianoSynth.unlock();
    playedMidis.forEach((m, idx) => scheduleTone(m, idx * 360, 300, 84));
  };

  const playAnchorOnly = () => {
    stopAudio();
    pianoSynth.unlock();
    pianoSynth.noteOn(payload.anchorMidi, 82);
    const offId = window.setTimeout(() => {
      pianoSynth.noteOff(payload.anchorMidi);
    }, 520);
    timersRef.current.push(offId);
  };

  const isSolved = Boolean(completedOutcome?.completed);
  const kbStartMidi = kbStartOctave * 12 + 12;
  const kbEndMidi = Math.min(96, kbStartMidi + 24);
  const revealBeforeSubmit = payload.revealBeforeSubmit !== false;

  const isStageD = Boolean(payload.stageDTask);
  const isStageEMelodic = payload.stageEDictation?.subFamily === 'melodic-dictation';
  const isStageEHarmonic = payload.stageEDictation?.subFamily === 'harmonic-dictation';
  const isStageGHarmonize = payload.stageGCreative?.subFamily === 'harmonize-by-ear';
  const isStageGImprovise = payload.stageGCreative?.subFamily === 'improvise-by-ear';

  const highlightedKeys = new Set<number>(
    isSolved && revealBeforeSubmit !== false
      ? payload.expectedMidis
      : isSolved
        ? payload.expectedMidis
        : isStageEMelodic || isStageEHarmonic
          ? []
          : [payload.anchorMidi]
  );

  const showKeyboardSection =
    (isStageD && stageDUseKeyboard) ||
    isStageEMelodic ||
    (isStageGHarmonize && stageGUseKeyboardChords) ||
    isStageGImprovise ||
    (!isStageD && !isStageEHarmonic && !isStageGHarmonize && payload.mode === 'reproduce');

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-4">
        {/* Audio & Stage Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 dark:text-slate-300 min-w-0 flex-1">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
              <Ear className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
              {payload.auralStageLabel ?? payload.stageLabel}
            </span>
            {payload.taskMode && (
              <>
                <span aria-hidden="true">·</span>
                <span className="capitalize font-medium text-slate-700 dark:text-slate-200">
                  {payload.taskMode.replace(/-/g, ' ')}
                </span>
              </>
            )}
            {payload.evidenceChannel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="capitalize text-slate-500 dark:text-slate-400">
                  Channel: {payload.evidenceChannel}
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>{payload.keyLabel}</span>
            {!isStageD && !isStageEHarmonic && !isStageGImprovise && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{payload.notes.length} notes</span>
              </>
            )}
            {revealBeforeSubmit && !isStageEMelodic && !isStageEHarmonic && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">Start: {payload.anchorNoteName}</span>
              </>
            )}
            {payload.memoryDelayMs > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums text-slate-500 dark:text-slate-400">
                  Memory pause: {(payload.memoryDelayMs / 1000).toFixed(1)}s
                </span>
              </>
            )}
            {payload.isTransferTask && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-blue-700 dark:text-blue-300 font-medium">
                  Unfamiliar Transfer
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {!isStageD && !isStageEMelodic && !isStageEHarmonic && (
              <button
                type="button"
                onClick={playAnchorOnly}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors min-h-[40px]"
              >
                Hear Tonic ({payload.anchorNoteName})
              </button>
            )}

            {isStageD && payload.stageDTask?.subFamily === 'chord-quality' && (
              <button
                type="button"
                onClick={playArpeggiatedChord}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors min-h-[40px]"
              >
                Hear Broken Chord
              </button>
            )}

            <button
              type="button"
              onClick={playPhrase}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 transition-colors min-h-[40px]"
            >
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              {playbackPhase === 'playing' || playbackPhase === 'memory-hold'
                ? 'Stop Audio'
                : isStageD
                  ? payload.stageDTask?.subFamily === 'chord-quality'
                    ? 'Hear Chord'
                    : 'Hear Bass Motion'
                  : isStageEHarmonic
                    ? 'Hear Progression'
                    : isStageGImprovise
                      ? 'Hear Backing Loop'
                      : 'Hear Phrase'}
            </button>
          </div>
        </div>

        {/* STAGE D: Chord Quality & Bass Movement */}
        {isStageD && payload.stageDTask && (
          <div className="space-y-3 pt-2 border-t border-[#E4E7EC] dark:border-[#222938]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span>
                {payload.stageDTask.subFamily === 'chord-quality'
                  ? `Listen to the sonority${payload.stageDTask.inversionsTested ? ' and inversion' : ''}, then identify or build the chord.`
                  : 'Listen to the two bass tones and identify the bass interval & motion direction.'}
              </span>
              <button
                type="button"
                disabled={isSolved}
                onClick={() => {
                  onClearPlayed();
                  setStageDUseKeyboard((v) => !v);
                }}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50"
              >
                {stageDUseKeyboard ? 'Use Multiple Choice' : 'Construct on Keyboard'}
              </button>
            </div>

            {!stageDUseKeyboard ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {payload.stageDTask.options.map((opt) => {
                  const isExpected = isSolved && opt.id === payload.stageDTask!.expectedOptionId;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isSolved}
                      onClick={() => onSubmitStructuredAnswer?.({ selectedOptionId: opt.id })}
                      className={`rounded-xl border px-4 py-3 text-left transition-colors min-h-[52px] ${
                        isExpected
                          ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                          : 'border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] text-slate-900 dark:text-slate-100 hover:border-blue-600 disabled:opacity-65'
                      }`}
                    >
                      <div className="text-sm font-display font-semibold">{opt.label}</div>
                      {opt.detail && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{opt.detail}</div>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] p-3.5 text-xs space-y-2">
                <div className="font-medium text-slate-700 dark:text-slate-200">
                  Play {payload.stageDTask.subFamily === 'chord-quality' ? `${payload.stageDTask.chordMidis?.length ?? 3} chord tones` : 'both bass notes'} on your keyboard:
                </div>
                <div className="font-mono text-sm text-slate-900 dark:text-slate-100">
                  Entered: {playedMidis.length > 0 ? playedMidis.map((m) => midiToNoteName(m, payload.preferFlats)).join(' · ') : 'None yet'}
                </div>
              </div>
            )}
          </div>
        )}

        {/* STAGE E: Constructed Melodic Dictation (Strict Hidden Answer Before Submit) */}
        {isStageEMelodic && payload.stageEDictation && (
          <div className="space-y-3 pt-2 border-t border-[#E4E7EC] dark:border-[#222938]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span>
                Constructed Melodic Dictation ({payload.stageEDictation.remediationFocus.replace('-', ' ')}): choose beat duration, then enter each heard note in order. Target notation stays hidden until submitted.
              </span>
              <span className="font-mono tabular-nums text-slate-500">
                {playedMidis.length} / {payload.notes.length} notes entered
              </span>
            </div>

            {payload.stageEDictation.remediationFocus !== 'pitch-only' && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-500 dark:text-slate-400">Next note beat duration:</span>
                {payload.stageEDictation.allowedDurationsBeats.map((dur) => (
                  <button
                    key={dur}
                    type="button"
                    disabled={isSolved}
                    onClick={() => setActiveBeatDuration(dur)}
                    className={`rounded-lg border px-2.5 py-1 font-mono tabular-nums transition-colors ${
                      activeBeatDuration === dur
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-200'
                        : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#0B0E14] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {dur} {dur === 1 ? 'beat' : 'beats'}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
              {payload.notes.map((item, idx) => {
                const enteredMidi = playedMidis[idx];
                const enteredDur = dictationDurations[idx] ?? item.durationBeats;
                return (
                  <div
                    key={item.index}
                    className={`rounded-lg border px-2.5 py-2 text-center font-mono tabular-nums ${
                      isSolved
                        ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                        : 'border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <div className="text-[10px] text-slate-400">Event #{idx + 1}</div>
                    <div className="text-sm font-semibold">
                      {isSolved
                        ? item.noteName
                        : enteredMidi !== undefined
                          ? midiToNoteName(enteredMidi, payload.preferFlats)
                          : '?'}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {isSolved
                        ? `${item.durationBeats}b`
                        : enteredMidi !== undefined
                          ? `${enteredDur}b`
                          : '—'}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* STAGE E: Constructed Harmonic Dictation */}
        {isStageEHarmonic && payload.stageEDictation?.harmonicEvents && (
          <div className="space-y-3 pt-2 border-t border-[#E4E7EC] dark:border-[#222938]">
            <div className="text-xs text-slate-600 dark:text-slate-300">
              Harmonic Dictation: press Hear Progression, then fill in the bass note, chord root, quality, and Roman numeral for each chord event.
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {payload.stageEDictation.harmonicEvents.map((ev, idx) => {
                const ans = harmonicAnswers[idx] ?? {};
                const roots = payload.stageEDictation?.candidateRoots ?? ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
                const qualities = payload.stageEDictation?.candidateQualities ?? ['major', 'minor', 'diminished'];
                const romans = payload.stageEDictation?.candidateRomanNumerals ?? ['I', 'ii', 'iii', 'IV', 'V', 'vi'];
                return (
                  <div
                    key={ev.eventIndex}
                    className={`rounded-xl border p-3.5 space-y-2.5 text-xs ${
                      playbackPhase === 'playing' && playingNoteIdx === idx
                        ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                        : 'border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14]'
                    }`}
                  >
                    <div className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                      Chord #{idx + 1} (Beat {ev.startBeat + 1})
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-500">Bass Pitch</span>
                        <select
                          disabled={isSolved}
                          value={ans.bassNoteName ?? ''}
                          onChange={(e) => {
                            const next = [...harmonicAnswers];
                            next[idx] = { ...ans, bassNoteName: e.target.value };
                            setHarmonicAnswers(next);
                          }}
                          className="w-full rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-2 py-1.5 text-xs"
                        >
                          <option value="">Select bass…</option>
                          {Array.from(new Set([...roots, ...DEFAULT_NOTE_NAMES])).map((n) => (
                            <option key={n} value={`${n}3`}>{n}</option>
                          ))}
                        </select>
                      </label>

                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-500">Chord Root</span>
                        <select
                          disabled={isSolved}
                          value={ans.rootLabel ?? ''}
                          onChange={(e) => {
                            const next = [...harmonicAnswers];
                            next[idx] = { ...ans, rootLabel: e.target.value };
                            setHarmonicAnswers(next);
                          }}
                          className="w-full rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-2 py-1.5 text-xs"
                        >
                          <option value="">Select root…</option>
                          {roots.map((r) => (
                            <option key={r} value={r}>{r}</option>
                          ))}
                        </select>
                      </label>

                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-500">Quality</span>
                        <select
                          disabled={isSolved}
                          value={ans.quality ?? ''}
                          onChange={(e) => {
                            const next = [...harmonicAnswers];
                            next[idx] = { ...ans, quality: e.target.value };
                            setHarmonicAnswers(next);
                          }}
                          className="w-full rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-2 py-1.5 text-xs"
                        >
                          <option value="">Select quality…</option>
                          {qualities.map((q) => (
                            <option key={q} value={q}>{q}</option>
                          ))}
                        </select>
                      </label>

                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-500">Roman Numeral</span>
                        <select
                          disabled={isSolved}
                          value={ans.romanNumeral ?? ''}
                          onChange={(e) => {
                            const next = [...harmonicAnswers];
                            next[idx] = { ...ans, romanNumeral: e.target.value };
                            setHarmonicAnswers(next);
                          }}
                          className="w-full rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-2 py-1.5 text-xs"
                        >
                          <option value="">Select numeral…</option>
                          {romans.map((rn) => (
                            <option key={rn} value={rn}>{rn}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={isSolved || harmonicAnswers.length === 0}
                onClick={() =>
                  onSubmitStructuredAnswer?.({
                    harmonicAnswers: payload.stageEDictation!.harmonicEvents!.map((ev, idx) => ({
                      eventIndex: ev.eventIndex,
                      ...harmonicAnswers[idx],
                    })),
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 min-h-[40px]"
              >
                Submit Harmonic Dictation
              </button>
            </div>
          </div>
        )}

        {/* STAGE G: Harmonize by Ear */}
        {isStageGHarmonize && payload.stageGCreative && (
          <div className="space-y-3 pt-2 border-t border-[#E4E7EC] dark:border-[#222938]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span>
                Multiple harmonizations fit this melody without clashing — select a valid progression or play 2 triads (6 notes total) on the keyboard.
              </span>
              <button
                type="button"
                disabled={isSolved}
                onClick={() => {
                  onClearPlayed();
                  setStageGUseKeyboardChords((v) => !v);
                }}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50"
              >
                {stageGUseKeyboardChords ? 'Choose Progression Option' : 'Play Chords on Keyboard'}
              </button>
            </div>

            {!stageGUseKeyboardChords && payload.stageGCreative.harmonizationOptions ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {payload.stageGCreative.harmonizationOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isSolved}
                    onClick={() => onSubmitStructuredAnswer?.({ selectedHarmonizationId: opt.id })}
                    className={`rounded-xl border px-4 py-3 text-left transition-colors min-h-[60px] ${
                      isSolved && opt.isValid
                        ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                        : 'border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] text-slate-900 dark:text-slate-100 hover:border-blue-600 disabled:opacity-65'
                    }`}
                  >
                    <div className="text-sm font-display font-semibold">{opt.label}</div>
                    {isSolved && (
                      <div className="mt-0.5 text-[11px] opacity-85">{opt.rationale}</div>
                    )}
                  </button>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] p-3.5 text-xs space-y-1.5">
                <div className="font-medium text-slate-700 dark:text-slate-200">
                  Play Chord 1 (3 notes) then Chord 2 (3 notes) on the keyboard:
                </div>
                <div className="font-mono text-slate-800 dark:text-slate-100">
                  Chord 1: {playedMidis.slice(0, 3).map((m) => midiToNoteName(m, payload.preferFlats)).join(' ') || '—'} · Chord 2: {playedMidis.slice(3, 6).map((m) => midiToNoteName(m, payload.preferFlats)).join(' ') || '—'}
                </div>
              </div>
            )}
          </div>
        )}

        {/* STAGE G: Improvise by Ear (Constrained Objective Rubric, Zero Artistic Scoring) */}
        {isStageGImprovise && payload.stageGCreative && (
          <div className="space-y-3 pt-2 border-t border-[#E4E7EC] dark:border-[#222938]">
            <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] p-3.5 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                  <Music2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  Backing Harmony: {payload.stageGCreative.backingChords.map((c) => `${c.romanNumeral} (${c.chordSymbol})`).join(' → ')}
                </span>
                <div className="flex items-center gap-2">
                  {playedMidis.length > 0 && (
                    <button
                      type="button"
                      onClick={replayLearnerPlayedMidis}
                      className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                    >
                      Hear My Take
                    </button>
                  )}
                  <span className="font-mono tabular-nums text-slate-500">
                    {playedMidis.length} notes played
                  </span>
                </div>
              </div>

              {payload.stageGCreative.improvisationConstraints && (
                <div className="text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5">
                  <div>
                    <strong>Required constraints:</strong> {payload.stageGCreative.improvisationConstraints.minNotes}–{payload.stageGCreative.improvisationConstraints.maxNotes} notes · at least {payload.stageGCreative.improvisationConstraints.minDistinctPitchClasses} distinct pitches · resolve ending note on {payload.keyLabel.split(' ')[0]} chord tone.
                  </div>
                  {payload.stageGCreative.improvisationConstraints.optionalStylisticSuggestions.length > 0 && (
                    <div className="text-slate-500 dark:text-slate-400">
                      Optional stylistic idea: {payload.stageGCreative.improvisationConstraints.optionalStylisticSuggestions[0]}
                    </div>
                  )}
                </div>
              )}

              <div className="font-mono text-sm text-slate-900 dark:text-slate-100 min-h-[22px]">
                {playedMidis.length > 0
                  ? playedMidis.map((m) => midiToNoteName(m, payload.preferFlats)).join(' · ')
                  : 'Play an original melodic phrase on the keyboard below…'}
              </div>
            </div>
          </div>
        )}

        {/* Standard Stages A/B/C/F Playback & Recall Strip */}
        {!isStageD && !isStageEMelodic && !isStageEHarmonic && !isStageGHarmonize && !isStageGImprovise && (
          <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
              <span className="font-medium">
                {playbackPhase === 'playing' && playingNoteIdx !== null
                  ? `Listening: note ${playingNoteIdx + 1} of ${payload.notes.length}`
                  : playbackPhase === 'memory-hold'
                    ? `Hold the melody in memory (${(payload.memoryDelayMs / 1000).toFixed(1)}s)…`
                    : isSolved
                      ? 'Phrase revealed on the staff below'
                      : payload.mode === 'identify-notation'
                        ? 'Press "Hear Phrase", then choose the matching response'
                        : 'Press "Hear Phrase", then play back the notes in order'}
              </span>

              {payload.mode === 'reproduce' && (
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {playedMidis.length} / {payload.notes.length} entered
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {payload.notes.map((item, idx) => {
                const isListeningNow = playbackPhase === 'playing' && playingNoteIdx === idx;
                const enteredMidi = playedMidis[idx];
                const displayLabel = isSolved
                  ? item.noteName
                  : payload.mode === 'reproduce' && enteredMidi !== undefined
                    ? midiToNoteName(enteredMidi, payload.preferFlats)
                    : idx === 0 && revealBeforeSubmit
                      ? item.noteName
                      : '?';

                return (
                  <div
                    key={item.index}
                    className={`rounded-lg border px-2.5 py-2 text-center font-mono tabular-nums transition-colors ${
                      isListeningNow
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200'
                        : isSolved
                          ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                          : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <div className="text-[10px] text-slate-400 dark:text-slate-500">#{idx + 1}</div>
                    <div className="text-sm font-semibold">{displayLabel}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Multiple-choice ear-to-notation mode (Stages A/C/etc.) */}
        {!isStageD && !isStageEHarmonic && !isStageGHarmonize && payload.mode === 'identify-notation' && payload.choices && (
          <div className="space-y-2.5 pt-2 border-t border-[#E4E7EC] dark:border-[#222938]">
            <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
              {payload.stageATask || payload.stageCTask
                ? 'Select the answer that matches what you heard:'
                : 'Select the note sequence that matches what you heard:'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {payload.choices.map((choice) => {
                const isExpected = isSolved && choice.id === payload.expectedChoiceId;
                return (
                  <button
                    key={choice.id}
                    type="button"
                    disabled={isSolved}
                    onClick={() => onSelectChoice(choice.id)}
                    className={`rounded-xl border px-4 py-3 text-left transition-colors min-h-[56px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                      isExpected
                        ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                        : 'border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] text-slate-900 dark:text-slate-100 hover:border-blue-600 disabled:opacity-65'
                    }`}
                  >
                    <div className="text-sm font-display font-semibold tracking-tight">
                      {choice.label}
                    </div>
                    {isSolved && (
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {choice.contourSummary}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Dimension Breakdown After Evaluation */}
        {completedOutcome?.dimensionResults && completedOutcome.dimensionResults.length > 0 && (
          <div className="pt-2 border-t border-[#E4E7EC] dark:border-[#222938] flex flex-wrap gap-2">
            {completedOutcome.dimensionResults.map((dim) => (
              <span
                key={dim.dimension}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-mono ${
                  dim.passed
                    ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                    : 'border-amber-300 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200'
                }`}
              >
                {dim.label ?? dim.dimension}: {dim.passed ? 'Pass' : 'Needs Work'}
                {dim.score !== undefined ? ` (${Math.round(dim.score * 100)}%)` : ''}
              </span>
            ))}
          </div>
        )}

        {/* Reveal canonical notation cleanly ONLY AFTER solved */}
        {isSolved && exercise.piece && (
          <div className="pt-2 border-t border-[#E4E7EC] dark:border-[#222938]">
            <GrandStaffView
              piece={exercise.piece}
              currentBeat={0}
              handFilter={payload.hand}
              judgments={{}}
              activeMidiNotes={activeMidiNotes}
              showNoteNames
              showFingerings
              loopRange={null}
            />
          </div>
        )}
      </div>

      {/* Keyboard input section */}
      {showKeyboardSection && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isSolved || playedMidis.length === 0}
                onClick={onClearPlayed}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 min-h-[40px]"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Clear Notes
              </button>

              {isStageD && stageDUseKeyboard && (
                <button
                  type="button"
                  disabled={isSolved || playedMidis.length === 0}
                  onClick={() => onSubmitStructuredAnswer?.({ playedChordMidis: playedMidis })}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 min-h-[40px]"
                >
                  Check Keyboard Answer
                </button>
              )}

              {isStageEMelodic && (
                <button
                  type="button"
                  disabled={isSolved || playedMidis.length === 0}
                  onClick={() =>
                    onSubmitStructuredAnswer?.({
                      transcribedEvents: playedMidis.map((midi, i) => ({
                        pitchName: midiToNoteName(midi, payload.preferFlats),
                        durationBeats: dictationDurations[i] ?? 1,
                      })),
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 min-h-[40px]"
                >
                  Submit Dictation
                </button>
              )}

              {isStageGHarmonize && stageGUseKeyboardChords && (
                <button
                  type="button"
                  disabled={isSolved || playedMidis.length < 6}
                  onClick={() =>
                    onSubmitStructuredAnswer?.({
                      harmonizationChordsPlayed: [0, 1].map((measureIndex) => ({
                        measureIndex,
                        chordPitchClasses: playedMidis
                          .slice(measureIndex * 3, measureIndex * 3 + 3)
                          .map((m) => ((m % 12) + 12) % 12),
                      })),
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 min-h-[40px]"
                >
                  Submit Harmonization Chords
                </button>
              )}

              {isStageGImprovise && (
                <button
                  type="button"
                  disabled={isSolved || playedMidis.length === 0}
                  onClick={() => onSubmitStructuredAnswer?.({ playedMidis })}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 min-h-[40px]"
                >
                  Check Improvisation
                </button>
              )}

              {!isStageD && !isStageEMelodic && !isStageGHarmonize && !isStageGImprovise && (
                <button
                  type="button"
                  disabled={isSolved || playedMidis.length < payload.notes.length}
                  onClick={onSubmitPlayed}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 min-h-[40px]"
                >
                  Check Phrase
                </button>
              )}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setKbStartOctave((o) => Math.max(1, o - 1))}
                aria-label="Shift keyboard down"
                className="p-1.5 rounded-md border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] min-h-[40px] min-w-[40px] flex items-center justify-center"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 font-mono tabular-nums">
                {midiToNoteName(kbStartMidi)}–{midiToNoteName(kbEndMidi)}
              </span>
              <button
                type="button"
                onClick={() => setKbStartOctave((o) => Math.min(5, o + 1))}
                aria-label="Shift keyboard up"
                className="p-1.5 rounded-md border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] min-h-[40px] min-w-[40px] flex items-center justify-center"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <PianoKeyboard
            startMidi={kbStartMidi}
            endMidi={kbEndMidi}
            targetMidiNotes={highlightedKeys}
            showTargetHighlights={isSolved || showKeyHighlights}
            activeMidiNotes={activeMidiNotes}
            wrongMidiNotes={wrongMidis}
            showKeyLabels={isSolved}
            showQwertyHints={false}
            onNoteOn={onTriggerNoteOn}
            onNoteOff={onTriggerNoteOff}
          />
        </div>
      )}
    </div>
  );
};
