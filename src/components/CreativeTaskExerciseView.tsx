import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FolderPlus,
  Play,
  RotateCcw,
  Undo2,
  Volume2,
  XCircle,
} from 'lucide-react';
import { pianoSynth } from '../audio/pianoSynth';
import {
  CreativeStageNoteEvent,
  CreativeTaskEvaluationReport,
  evaluateCreativeTaskStage,
} from '../learning/creativeEvaluator';
import { ExerciseEvaluationOutcome } from '../learning/exercise/exerciseEvaluator';
import { CreativeTaskAnswerPayload, GeneratedExercise } from '../learning/exercise/exerciseTypes';
import {
  CreativePortfolioArtifact,
  CreativePortfolioSelfRating,
  CreativeSelfRatingScore,
} from '../storage/progressStore';
import { midiToNoteName } from '../utils/musicTheory';
import { PianoKeyboard } from './PianoKeyboard';

interface CreativeTaskExerciseViewProps {
  exercise: GeneratedExercise;
  payload: CreativeTaskAnswerPayload;
  showKeyHighlights?: boolean;
  activeMidiNotes?: Set<number>;
  capturedEvents: CreativeStageNoteEvent[];
  activeSection: 'A' | 'B';
  onChangeActiveSection: (section: 'A' | 'B') => void;
  onUndoLastNote: () => void;
  onClearDraft: () => void;
  onSubmitDraft: (reflectionNotes: string) => void;
  completedOutcome: ExerciseEvaluationOutcome | null;
  onTriggerNoteOn: (midi: number, velocity?: number, source?: 'mouse' | 'touch' | 'midi' | 'qwerty') => void;
  onTriggerNoteOff: (midi: number) => void;
  onSaveCreativeArtifact?: (
    artifact: Omit<CreativePortfolioArtifact, 'createdAt' | 'updatedAt'>
  ) => void;
}

const DEFAULT_SELF_RATINGS: CreativePortfolioSelfRating = {
  coherence: 3,
  motifUse: 3,
  contrast: 3,
  phraseShape: 3,
  harmonicFit: 3,
  revisionEffort: 3,
};

export const CreativeTaskExerciseView: React.FC<CreativeTaskExerciseViewProps> = ({
  exercise,
  payload,
  showKeyHighlights = true,
  activeMidiNotes,
  capturedEvents,
  activeSection,
  onChangeActiveSection,
  onUndoLastNote,
  onClearDraft,
  onSubmitDraft,
  completedOutcome,
  onTriggerNoteOn,
  onTriggerNoteOff,
  onSaveCreativeArtifact,
}) => {
  const [reflectionNotes, setReflectionNotes] = useState<string>('');
  const [pieceTitle, setPieceTitle] = useState<string>(
    `${payload.creativeStage} Study in ${payload.tonalContext.keyLabel}`
  );
  const [selfRatings, setSelfRatings] = useState<CreativePortfolioSelfRating>(DEFAULT_SELF_RATINGS);
  const [portfolioSavedCount, setPortfolioSavedCount] = useState<number>(0);
  const [kbStartOctave, setKbStartOctave] = useState<number>(
    payload.creativeStage === 'C3' || payload.creativeStage === 'C7' ? 2 : 3
  );
  const playbackTimersRef = useRef<number[]>([]);

  const portfolioArtifactId = useMemo(
    () => `creative-${exercise.fingerprint || exercise.id}`,
    [exercise.fingerprint, exercise.id]
  );

  useEffect(() => {
    setReflectionNotes('');
    setPieceTitle(`${payload.creativeStage} Study in ${payload.tonalContext.keyLabel}`);
    setSelfRatings(DEFAULT_SELF_RATINGS);
    setPortfolioSavedCount(0);
    setKbStartOctave(payload.creativeStage === 'C3' || payload.creativeStage === 'C7' ? 2 : 3);
  }, [exercise.id, payload.creativeStage, payload.tonalContext.keyLabel]);

  const stopPlayback = useCallback(() => {
    if (playbackTimersRef.current.length > 0) {
      playbackTimersRef.current.forEach((id) => window.clearTimeout(id));
      playbackTimersRef.current = [];
    }
    pianoSynth.stopAll();
  }, []);

  useEffect(() => () => stopPlayback(), [stopPlayback]);

  const liveReport: CreativeTaskEvaluationReport = useMemo(
    () =>
      evaluateCreativeTaskStage(
        {
          events: capturedEvents,
          reflectionNotes,
        },
        payload
      ),
    [capturedEvents, reflectionNotes, payload]
  );

  const allowedSet = useMemo(
    () => new Set(payload.allowedPitchClasses.map((pc) => ((pc % 12) + 12) % 12)),
    [payload.allowedPitchClasses]
  );

  const kbStartMidi = kbStartOctave * 12 + 12;
  const kbEndMidi = Math.min(96, kbStartMidi + 24);

  const targetKeyboardHints = useMemo(() => {
    if (payload.creativeStage === 'C7') return new Set<number>();
    const hints = new Set<number>();
    for (let m = kbStartMidi; m <= kbEndMidi; m++) {
      if (allowedSet.has(((m % 12) + 12) % 12)) {
        hints.add(m);
      }
    }
    return hints;
  }, [payload.creativeStage, kbStartMidi, kbEndMidi, allowedSet]);

  const handleHearPromptOrHarmony = useCallback(() => {
    stopPlayback();
    pianoSynth.unlock();
    const stepMs = Math.round((60 / Math.max(48, payload.defaultTempoBpm)) * 1000);
    const seedMidis = payload.motifSeedMidis ?? payload.seedPromptMidis;
    if (seedMidis && seedMidis.length > 0) {
      seedMidis.forEach((midi, idx) => {
        const onId = window.setTimeout(() => {
          pianoSynth.noteOn(midi, 86);
        }, idx * stepMs);
        const offId = window.setTimeout(() => {
          pianoSynth.noteOff(midi);
        }, idx * stepMs + Math.round(stepMs * 0.85));
        playbackTimersRef.current.push(onId, offId);
      });
      return;
    }

    if (payload.harmonicContext.length > 0) {
      payload.harmonicContext.forEach((bar, idx) => {
        const atMs = idx * stepMs * 2;
        const onId = window.setTimeout(() => {
          bar.chordMidis.forEach((m) => pianoSynth.noteOn(m, 76));
        }, atMs);
        const offId = window.setTimeout(() => {
          bar.chordMidis.forEach((m) => pianoSynth.noteOff(m));
        }, atMs + Math.round(stepMs * 1.75));
        playbackTimersRef.current.push(onId, offId);
      });
    }
  }, [payload, stopPlayback]);

  const handleHearDraft = useCallback(() => {
    if (capturedEvents.length === 0) return;
    stopPlayback();
    pianoSynth.unlock();
    const baseOnset = capturedEvents[0].onsetMs;
    for (const ev of capturedEvents) {
      const delayMs = Math.max(0, Math.min(20000, ev.onsetMs - baseOnset));
      const holdMs = Math.max(180, Math.min(2400, ev.durationMs));
      const onId = window.setTimeout(() => pianoSynth.noteOn(ev.midi, 88), delayMs);
      const offId = window.setTimeout(() => pianoSynth.noteOff(ev.midi), delayMs + holdMs);
      playbackTimersRef.current.push(onId, offId);
    }
  }, [capturedEvents, stopPlayback]);

  const handleSaveToPortfolio = () => {
    if (!onSaveCreativeArtifact || capturedEvents.length === 0) return;
    const notesPayload = capturedEvents.map((ev) => ({
      midi: ev.midi,
      onsetMs: Math.round(ev.onsetMs),
      durationMs: Math.round(ev.durationMs),
      ...(ev.section ? { section: ev.section } : {}),
    }));

    onSaveCreativeArtifact({
      id: portfolioArtifactId,
      lessonId: exercise.targetSkillIds[0] ?? 'creative-practice',
      activityId: `stage-${payload.creativeStage.toLowerCase()}`,
      title: pieceTitle.trim() || `${payload.creativeStage} Study in ${payload.tonalContext.keyLabel}`,
      prompt: payload.briefSummary,
      constraintsSummary: [
        ...liveReport.satisfiedConstraints.slice(0, 3),
        ...(liveReport.unmetConstraints.length > 0
          ? [`Pending: ${liveReport.unmetConstraints[0]}`]
          : []),
      ],
      notes: notesPayload,
      midiSequence: notesPayload,
      reflection: reflectionNotes.trim(),
      selfRatings,
      creativeStage: payload.creativeStage,
      taskBrief: payload.briefSummary,
      constraintResults: liveReport.dimensionResults.map((d) => ({
        dimension: d.dimension,
        label: d.label,
        passed: d.passed,
        detail: d.detail,
      })),
    });
    setPortfolioSavedCount((c) => c + 1);
  };

  return (
    <div className="space-y-4">
      {/* Stage Brief & Explicit Musical Constraints */}
      <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {payload.creativeStageLabel} · {payload.tonalContext.keyLabel} ·{' '}
              {payload.meter.timeSignature.join('/')} · {payload.tempoRangeBpm[0]}–
              {payload.tempoRangeBpm[1]} BPM
            </div>
            <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
              {payload.briefSummary}
            </p>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Palette: <span className="font-medium text-slate-700 dark:text-slate-300">{payload.scaleLabel}</span>
              {payload.allowNonDiatonic && ' · Chromatic/non-diatonic choices permitted'}
              {!payload.requireExactVoicing && payload.creativeStage === 'C3' && ' · Any valid inversion/voicing accepted'}
            </div>
          </div>

          {(payload.motifSeedMidis || payload.seedPromptMidis || payload.harmonicContext.length > 0) && (
            <button
              type="button"
              onClick={handleHearPromptOrHarmony}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              {payload.motifSeedMidis || payload.seedPromptMidis ? 'Hear Prompt Motif' : 'Hear Backing Chords'}
            </button>
          )}
        </div>

        {/* Harmonic Context Strip */}
        {payload.harmonicContext.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2 pt-2 border-t border-[#E4E7EC] dark:border-[#222938]">
            {payload.harmonicContext.map((bar) => (
              <div
                key={`${bar.measureIndex}-${bar.chordSymbol}`}
                className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs"
              >
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>Bar {bar.measureIndex + 1}</span>
                  {bar.section && <span>Sec {bar.section}</span>}
                </div>
                <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                  {bar.chordSymbol}{' '}
                  <span className="font-mono font-normal text-slate-500 dark:text-slate-400">
                    ({bar.romanNumeral})
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Section A / B Toggle for C6 Ternary Composition */}
        {payload.creativeStage === 'C6' && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E4E7EC] dark:border-[#222938] text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Active Form Section (tag notes while playing A → B → A):
            </span>
            <div className="inline-flex rounded-lg border border-[#E4E7EC] dark:border-[#222938] p-0.5 bg-slate-50 dark:bg-[#0B0E14]">
              {(['A', 'B'] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  aria-pressed={activeSection === sec}
                  onClick={() => onChangeActiveSection(sec)}
                  className={`px-3.5 py-1.5 rounded-md font-medium min-h-[36px] ${
                    activeSection === sec
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Section {sec} {sec === 'A' ? '(Home / Return)' : '(Contrast)'}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Captured Draft Timeline & Playback Controls */}
      <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
              Your Recorded Musical Draft
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {capturedEvents.length} note{capturedEvents.length === 1 ? '' : 's'} captured via MIDI, QWERTY, or on-screen keys · goal {payload.constraints.minNotes}–{payload.constraints.maxNotes}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={capturedEvents.length === 0}
              onClick={handleHearDraft}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45 min-h-[40px]"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              Hear Draft
            </button>
            <button
              type="button"
              disabled={capturedEvents.length === 0}
              onClick={onUndoLastNote}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45 min-h-[40px]"
            >
              <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
              Undo Note
            </button>
            <button
              type="button"
              disabled={capturedEvents.length === 0}
              onClick={onClearDraft}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45 min-h-[40px]"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Clear
            </button>
            <button
              type="button"
              disabled={capturedEvents.length === 0}
              onClick={() => onSubmitDraft(reflectionNotes)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-45 whitespace-nowrap min-h-[40px]"
            >
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              {completedOutcome?.completed ? 'Re-Evaluate Draft' : 'Evaluate Brief'}
            </button>
          </div>
        </div>

        {/* Entered Notes Ribbon */}
        <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] p-3 min-h-[56px] flex flex-wrap items-center gap-2 text-xs font-mono">
          {capturedEvents.length === 0 ? (
            <span className="font-sans text-slate-500 dark:text-slate-400">
              Play your USB-MIDI controller, QWERTY keys, or the keyboard below to start composing.
            </span>
          ) : (
            capturedEvents.map((ev, idx) => (
              <span
                key={`${ev.onsetMs}-${ev.midi}-${idx}`}
                className="inline-flex items-center gap-1 rounded-md border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-2 py-1 text-slate-800 dark:text-slate-200 tabular-nums"
              >
                <span>{midiToNoteName(ev.midi)}</span>
                {ev.section && (
                  <span className="text-[10px] text-blue-600 dark:text-blue-400">[{ev.section}]</span>
                )}
              </span>
            ))
          )}
        </div>

        {/* Keyboard Controls & Playable Surface */}
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>
            Keyboard range: {midiToNoteName(kbStartMidi)}–{midiToNoteName(kbEndMidi)}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Shift keyboard down an octave"
              disabled={kbStartOctave <= 2}
              onClick={() => setKbStartOctave((o) => Math.max(2, o - 1))}
              className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] p-2 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 min-h-[36px] min-w-[36px] flex items-center justify-center"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Shift keyboard up an octave"
              disabled={kbStartOctave >= 5}
              onClick={() => setKbStartOctave((o) => Math.min(5, o + 1))}
              className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] p-2 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 min-h-[36px] min-w-[36px] flex items-center justify-center"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <PianoKeyboard
          startMidi={kbStartMidi}
          endMidi={kbEndMidi}
          targetMidiNotes={targetKeyboardHints}
          showTargetHighlights={showKeyHighlights}
          activeMidiNotes={activeMidiNotes}
          wrongMidiNotes={new Set()}
          showKeyLabels
          showQwertyHints
          onNoteOn={onTriggerNoteOn}
          onNoteOff={onTriggerNoteOff}
        />
      </div>

      {/* Deterministic Constraint Inspection & Learner Reflection / Portfolio */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-3">
          <div>
            <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
              Declared Constraint Check
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Deterministic verification of explicit musical requirements only — no artistic quality judgment.
            </p>
          </div>

          <ul className="space-y-2 text-xs">
            {liveReport.dimensionResults.map((dim) => (
              <li
                key={dim.dimension}
                className="flex items-start gap-2.5 rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3 py-2.5"
              >
                {dim.passed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <XCircle className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {dim.label}
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 mt-0.5">{dim.detail}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-3">
          <div>
            <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
              Artistic Reflection &amp; Portfolio Versions
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Use reflection to evaluate expressive choices. Saving again preserves every prior revision.
            </p>
          </div>

          <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
            {payload.reflectionPrompts.map((prompt) => (
              <li key={prompt}>{prompt}</li>
            ))}
          </ul>

          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Study Title</span>
            <input
              type="text"
              value={pieceTitle}
              onChange={(e) => setPieceTitle(e.target.value)}
              maxLength={120}
              className="w-full rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
            />
          </label>

          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Self-Reflection Notes
            </span>
            <textarea
              rows={2}
              value={reflectionNotes}
              onChange={(e) => setReflectionNotes(e.target.value)}
              placeholder="Reflect on contour, harmonic color, phrasing, or what you might revise next..."
              maxLength={1000}
              className="w-full rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
          </label>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
            {(
              [
                ['coherence', 'Coherence'],
                ['contrast', 'Contrast'],
                ['harmonicFit', 'Harmony Fit'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="block space-y-1">
                <span className="text-[11px] text-slate-600 dark:text-slate-400">{label}</span>
                <select
                  value={selfRatings[key]}
                  onChange={(e) =>
                    setSelfRatings((prev) => ({
                      ...prev,
                      [key]: Number(e.target.value) as CreativeSelfRatingScore,
                    }))
                  }
                  className="w-full rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-2 py-1.5 font-mono text-xs text-slate-900 dark:text-slate-100 min-h-[36px]"
                >
                  {[1, 2, 3, 4].map((v) => (
                    <option key={v} value={v}>
                      {v} / 4
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>

          {onSaveCreativeArtifact && (
            <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={capturedEvents.length === 0}
                onClick={handleSaveToPortfolio}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-medium text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-45 min-h-[40px]"
              >
                <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
                {portfolioSavedCount === 0
                  ? 'Save to Creative Portfolio'
                  : `Save New Revision (v${portfolioSavedCount + 1})`}
              </button>
              {portfolioSavedCount > 0 && (
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300 tabular-nums">
                  Saved {portfolioSavedCount} revision{portfolioSavedCount === 1 ? '' : 's'} to Portfolio
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
