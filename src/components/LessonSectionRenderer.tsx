import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  HelpCircle,
  Lock,
  Music2,
  RotateCcw,
  Sparkles,
  Volume2,
} from 'lucide-react';
import {
  ActiveNoteInputHandler,
  NoteInputSource,
  applyLessonActivityNoteInput,
  evaluateLessonKeyboardPick,
} from '../learning/activeNoteInput';
import type {
  LessonActivityType,
  LessonInteractiveActivity,
  LessonKnowledgeCheck,
  LessonProgressEntry,
  LessonSection,
  TimedCreativeConstraintSpec,
  TimedCreativeNoteEvent,
} from '../learning/curriculumTypes';
import {
  evaluateCreativeAttempt,
  evaluateTimedCreativeAttempt,
} from '../learning/creativeEvaluator';
import { getActiveNotesSnapshot, subscribeActiveNotes } from '../midi/activeNotesStore';
import type {
  CreativePortfolioArtifact,
  CreativePortfolioSelfRating,
  CreativeSelfRatingScore,
} from '../storage/progressStore';
import type { Piece } from '../types/music';
import { getBeatsPerMeasure, midiToNoteName } from '../utils/musicTheory';
import { GrandStaffView } from './GrandStaffView';
import { PianoKeyboard } from './PianoKeyboard';
import { RhythmNotationView } from './RhythmNotationView';

const SELF_RATING_DIMENSIONS: ReadonlyArray<{
  key: keyof CreativePortfolioSelfRating;
  label: string;
}> = [
  { key: 'coherence', label: 'Coherence' },
  { key: 'motifUse', label: 'Motif Use' },
  { key: 'contrast', label: 'Contrast' },
  { key: 'phraseShape', label: 'Phrase Shape' },
  { key: 'harmonicFit', label: 'Harmonic Fit' },
  { key: 'revisionEffort', label: 'Revision Effort' },
];

const DEFAULT_SELF_RATINGS: CreativePortfolioSelfRating = {
  coherence: 3,
  motifUse: 3,
  contrast: 3,
  phraseShape: 3,
  harmonicFit: 3,
  revisionEffort: 3,
};

const ACTIVITY_LABELS: Readonly<Record<LessonActivityType, string>> = {
  'read-and-understand': 'Read & Understand',
  'listen-and-compare': 'Listen & Compare',
  identify: 'Identify on Staff / Keys',
  construct: 'Construct Pattern',
  play: 'Play & Control',
  imitate: 'Listen & Imitate',
  transcribe: 'Ear-to-Notation',
  analyze: 'Musical Analysis',
  create: 'Creative Improvisation / Composition',
  reflect: 'Self-Reflection',
};

interface LessonSectionRendererProps {
  lessonId: string;
  section: LessonSection;
  progressEntry?: LessonProgressEntry;
  activeMidiNotes?: Set<number>;
  playingAudioId: string | null;
  onPlayAudio: (audioId: string, notes: number[], asChord?: boolean) => void;
  onTriggerNoteOn: (midi: number, velocity?: number, source?: NoteInputSource) => void;
  onTriggerPreviewNoteOn?: (midi: number, velocity?: number, source?: NoteInputSource) => void;
  onTriggerNoteOff: (midi: number) => void;
  onKnowledgeCheckPassed: (checkId: string) => void;
  onActivityCompleted: (activityId: string, isCreative?: boolean) => void;
  onSaveReflection: (sectionId: string, text: string) => void;
  isPrerequisiteBlocked?: boolean;
  isRequiredForCompletion?: boolean;
  isInputListening?: boolean;
  onSelectAsInputTarget?: (sectionId: string) => void;
  onRegisterSectionInputHandler?: (
    sectionId: string,
    handler: ActiveNoteInputHandler
  ) => () => void;
  onCardKeyboardNoteOn?: (
    sectionId: string,
    midi: number,
    velocity?: number,
    source?: NoteInputSource
  ) => void;
  onSaveCreativeArtifact?: (
    artifact: Omit<CreativePortfolioArtifact, 'createdAt' | 'updatedAt'>
  ) => void;
  showInstructionalKeyHighlights?: boolean;
}

const EMPTY_SET = new Set<number>();

export const LessonSectionRenderer: React.FC<LessonSectionRendererProps> = ({
  lessonId,
  section,
  progressEntry,
  activeMidiNotes,
  playingAudioId,
  onPlayAudio,
  onTriggerNoteOn,
  onTriggerPreviewNoteOn,
  onTriggerNoteOff,
  onKnowledgeCheckPassed,
  onActivityCompleted,
  onSaveReflection,
  isPrerequisiteBlocked = false,
  isRequiredForCompletion,
  isInputListening = false,
  onSelectAsInputTarget,
  onRegisterSectionInputHandler,
  onCardKeyboardNoteOn,
  onSaveCreativeArtifact,
  showInstructionalKeyHighlights = true,
}) => {
  if (section.kind === 'explanation') {
    return (
      <section className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-3">
        <div className="flex items-center gap-2 text-xs font-mono text-slate-400 dark:text-slate-500">
          <Compass className="w-3.5 h-3.5" aria-hidden="true" />
          EXPLANATION
        </div>
        <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
          {section.title}
        </h2>
        <div className="space-y-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          {section.body.map((paragraph, idx) => (
            <p key={idx}>{paragraph}</p>
          ))}
        </div>
        {section.keyTerms && section.keyTerms.length > 0 && (
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#E4E7EC] dark:border-[#222938]">
            {section.keyTerms.map((item) => (
              <div key={item.term} className="rounded-xl bg-slate-50 dark:bg-[#0B0E14] p-3">
                <dt className="text-xs font-semibold text-slate-900 dark:text-slate-100">{item.term}</dt>
                <dd className="mt-1 text-xs text-slate-600 dark:text-slate-400">{item.definition}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>
    );
  }

  if (section.kind === 'visual-audio-demo') {
    return (
      <VisualAudioDemoSection
        lessonId={lessonId}
        section={section}
        activeMidiNotes={activeMidiNotes}
        playingAudioId={playingAudioId}
        onPlayAudio={onPlayAudio}
        onTriggerNoteOn={onTriggerPreviewNoteOn ?? onTriggerNoteOn}
        onTriggerNoteOff={onTriggerNoteOff}
        showInstructionalKeyHighlights={showInstructionalKeyHighlights}
      />
    );
  }

  if (section.kind === 'guided-example') {
    return (
      <section className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-4">
        <div className="text-xs font-mono text-slate-400 dark:text-slate-500">
          WORKED EXAMPLE
        </div>
        <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
          {section.title}
        </h2>
        <ol className="space-y-3">
          {section.steps.map((step, idx) => (
            <li
              key={step.label}
              className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50/70 dark:bg-[#0B0E14] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {step.label}
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {step.detail}
                </p>
              </div>
              {step.demoNotes && step.demoNotes.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onPlayAudio(`${section.id}-step-${idx}`, step.demoNotes!, step.demoAsChord)
                  }
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium shrink-0 min-h-[38px] transition-colors ${
                    playingAudioId === `${section.id}-step-${idx}`
                      ? 'bg-blue-600 text-white'
                      : 'border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Hear Step
                </button>
              )}
            </li>
          ))}
        </ol>
      </section>
    );
  }

  if (section.kind === 'knowledge-check') {
    const requiredCheck =
      isRequiredForCompletion ??
      (section.check.requiredForCompletion !== false && section.check.isOptional !== true);
    return (
      <KnowledgeCheckCard
        sectionId={section.id}
        title={section.title}
        check={section.check}
        isRequired={requiredCheck}
        alreadyPassed={
          progressEntry?.completedKnowledgeCheckIds.includes(section.check.id) ?? false
        }
        disabled={isPrerequisiteBlocked}
        isInputListening={isInputListening && !isPrerequisiteBlocked}
        activeMidiNotes={activeMidiNotes}
        playingAudioId={playingAudioId}
        onPlayAudio={onPlayAudio}
        onTriggerNoteOn={onTriggerNoteOn}
        onTriggerNoteOff={onTriggerNoteOff}
        onSelectAsInputTarget={
          onSelectAsInputTarget ? () => onSelectAsInputTarget(section.id) : undefined
        }
        onRegisterInputHandler={
          onRegisterSectionInputHandler
            ? (handler) => onRegisterSectionInputHandler(section.id, handler)
            : undefined
        }
        onCardKeyboardNoteOn={
          onCardKeyboardNoteOn
            ? (midi, velocity, source) => onCardKeyboardNoteOn(section.id, midi, velocity, source)
            : undefined
        }
        onPassed={() => {
          if (!isPrerequisiteBlocked) {
            onKnowledgeCheckPassed(section.check.id);
          }
        }}
        showInstructionalKeyHighlights={showInstructionalKeyHighlights}
      />
    );
  }

  if (section.kind === 'activity') {
    const requiredActivity =
      isRequiredForCompletion ??
      (section.activity.requiredForCompletion !== false && section.activity.isOptional !== true);
    return (
      <InteractiveActivityCard
        lessonId={lessonId}
        sectionId={section.id}
        activity={section.activity}
        isRequired={requiredActivity}
        alreadyCompleted={
          progressEntry?.completedActivityIds.includes(section.activity.id) ?? false
        }
        disabled={isPrerequisiteBlocked}
        isInputListening={isInputListening && !isPrerequisiteBlocked}
        activeMidiNotes={activeMidiNotes}
        playingAudioId={playingAudioId}
        onPlayAudio={onPlayAudio}
        onTriggerNoteOn={onTriggerNoteOn}
        onTriggerNoteOff={onTriggerNoteOff}
        onSelectAsInputTarget={
          onSelectAsInputTarget ? () => onSelectAsInputTarget(section.id) : undefined
        }
        onRegisterInputHandler={
          onRegisterSectionInputHandler
            ? (handler) => onRegisterSectionInputHandler(section.id, handler)
            : undefined
        }
        onCardKeyboardNoteOn={
          onCardKeyboardNoteOn
            ? (midi, velocity, source) => onCardKeyboardNoteOn(section.id, midi, velocity, source)
            : undefined
        }
        onCompleted={(isCreative) => {
          if (!isPrerequisiteBlocked) {
            onActivityCompleted(section.activity.id, isCreative);
          }
        }}
        onSaveCreativeArtifact={onSaveCreativeArtifact}
        showInstructionalKeyHighlights={showInstructionalKeyHighlights}
      />
    );
  }

  if (section.kind === 'common-mistakes') {
    return (
      <section className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-4">
        <div className="flex items-center gap-2 text-xs font-mono text-amber-600 dark:text-amber-400">
          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
          COMMON MISTAKES &amp; GUIDANCE
        </div>
        <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
          {section.title}
        </h2>
        <div className="space-y-2.5">
          {section.items.map((item, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50/70 dark:bg-[#0B0E14] p-3.5 space-y-1 text-xs"
            >
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Watch out: {item.mistake}
              </div>
              <div className="text-slate-600 dark:text-slate-300">
                Try instead: {item.correction}
              </div>
            </div>
          ))}
        </div>
        {section.motorSafetyNote && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/20 p-3.5 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
            <strong>Motor-Learning &amp; Measurement Note:</strong> {section.motorSafetyNote}
          </div>
        )}
      </section>
    );
  }

  // summary-reflection
  const savedReflection = progressEntry?.reflections[section.id] ?? '';
  return (
    <SummaryReflectionCard
      sectionId={section.id}
      title={section.title}
      takeaways={section.takeaways}
      reflectionQuestion={section.reflectionQuestion}
      savedReflection={savedReflection}
      disabled={isPrerequisiteBlocked}
      onSaveReflection={(txt) => {
        if (!isPrerequisiteBlocked) {
          onSaveReflection(section.id, txt);
        }
      }}
    />
  );
};

interface KnowledgeCheckCardProps {
  sectionId: string;
  title: string;
  check: LessonKnowledgeCheck;
  isRequired: boolean;
  alreadyPassed: boolean;
  disabled: boolean;
  isInputListening: boolean;
  activeMidiNotes?: Set<number>;
  playingAudioId: string | null;
  onPlayAudio: (audioId: string, notes: number[], asChord?: boolean) => void;
  onTriggerNoteOn: (midi: number, velocity?: number, source?: NoteInputSource) => void;
  onTriggerNoteOff: (midi: number) => void;
  onSelectAsInputTarget?: () => void;
  onRegisterInputHandler?: (handler: ActiveNoteInputHandler) => () => void;
  onCardKeyboardNoteOn?: (midi: number, velocity?: number, source?: NoteInputSource) => void;
  onPassed: () => void;
  showInstructionalKeyHighlights?: boolean;
}

const KnowledgeCheckCard: React.FC<KnowledgeCheckCardProps> = ({
  sectionId,
  title,
  check,
  isRequired,
  alreadyPassed,
  disabled,
  isInputListening,
  activeMidiNotes,
  playingAudioId,
  onPlayAudio,
  onTriggerNoteOn,
  onTriggerNoteOff,
  onSelectAsInputTarget,
  onRegisterInputHandler,
  onCardKeyboardNoteOn,
  onPassed,
  showInstructionalKeyHighlights = true,
}) => {
  const [selectedOption, setSelectedOption] = useState<string | null>(
    alreadyPassed ? (check.correctOptionId ?? null) : null
  );
  const [pickedMidi, setPickedMidi] = useState<number | null>(
    alreadyPassed ? (check.targetMidi ?? null) : null
  );
  const [status, setStatus] = useState<'idle' | 'correct' | 'incorrect'>(
    alreadyPassed ? 'correct' : 'idle'
  );

  const handleOptionSelect = (optionId: string) => {
    if (disabled) return;
    setSelectedOption(optionId);
    if (optionId === check.correctOptionId) {
      setStatus('correct');
      onPassed();
    } else {
      setStatus('incorrect');
    }
  };

  const processKeyboardPickRef = useRef<(midi: number) => void>(() => {});
  processKeyboardPickRef.current = (midi: number) => {
    if (disabled) return;
    setPickedMidi(midi);
    const outcome = evaluateLessonKeyboardPick({
      midi,
      targetMidi: check.targetMidi,
      acceptAnyOctave: check.acceptAnyOctave,
    });
    if (!outcome.hasTarget) return;
    if (outcome.isMatch) {
      setStatus('correct');
      onPassed();
    } else {
      setStatus('incorrect');
    }
  };

  // Register unified MIDI / QWERTY / virtual-key handler ONLY when accepting keyboard input
  useEffect(() => {
    if (disabled || check.kind !== 'keyboard-pick' || !onRegisterInputHandler) {
      return;
    }
    return onRegisterInputHandler((midi) => {
      processKeyboardPickRef.current(midi);
    });
  }, [disabled, check.kind, onRegisterInputHandler]);

  const handleVirtualKeyboardPick = (
    midi: number,
    velocity?: number,
    source?: NoteInputSource
  ) => {
    if (disabled) return;
    if (onCardKeyboardNoteOn) {
      // Routes through App.dispatchNoteOn -> registered handler -> processKeyboardPickRef ONCE
      onCardKeyboardNoteOn(midi, velocity, source);
      return;
    }
    // Standalone fallback (without LessonsView active-input coordinator)
    onTriggerNoteOn(midi, velocity, source);
    processKeyboardPickRef.current(midi);
  };

  return (
    <section
      className={`rounded-2xl border p-5 space-y-4 ${
        disabled
          ? 'border-[#E4E7EC] dark:border-[#222938] bg-slate-50/60 dark:bg-[#131822]/70 opacity-90'
          : isInputListening && check.kind === 'keyboard-pick'
            ? 'border-blue-500/80 dark:border-blue-500/70 bg-white dark:bg-[#131822]'
            : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-blue-600 dark:text-blue-400">
          <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
          <span>FORMATIVE KNOWLEDGE CHECK (NOT MASTERY)</span>
          <span className="text-slate-400 dark:text-slate-500">·</span>
          <span className={isRequired ? 'text-slate-700 dark:text-slate-300' : 'text-slate-500 dark:text-slate-400'}>
            {isRequired ? 'Required' : 'Optional extension'}
          </span>
        </div>
        {disabled ? (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-300">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            Locked until prerequisites completed
          </span>
        ) : status === 'correct' ? (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            Checked
          </span>
        ) : null}
      </div>

      <div>
        <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
          {title}
        </h2>
        <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-200">{check.prompt}</p>
      </div>

      {disabled && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 p-3 text-xs text-amber-900 dark:text-amber-200">
          Preview mode: complete the required prerequisite lesson(s) above to unlock this assessed knowledge check.
        </div>
      )}

      {check.audioNotes && check.audioNotes.length > 0 && (
        <button
          type="button"
          onClick={() => onPlayAudio(`${sectionId}-kc-audio`, check.audioNotes!, check.audioAsChord)}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium min-h-[40px] ${
            playingAudioId === `${sectionId}-kc-audio`
              ? 'bg-blue-600 text-white'
              : 'border border-[#E4E7EC] dark:border-[#222938] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
          Listen to Question Prompt
        </button>
      )}

      {check.kind !== 'keyboard-pick' && check.options && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {check.options.map((opt) => {
            const isPicked = selectedOption === opt.id;
            const isRight = opt.id === check.correctOptionId;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={disabled}
                onClick={() => handleOptionSelect(opt.id)}
                className={`text-left rounded-xl border px-4 py-3 text-xs font-medium transition-colors min-h-[44px] disabled:opacity-55 disabled:cursor-not-allowed ${
                  isPicked && isRight
                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                    : isPicked && !isRight
                      ? 'border-rose-400 bg-rose-50 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200'
                      : 'border-[#E4E7EC] dark:border-[#222938] bg-slate-50/70 dark:bg-[#0B0E14] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}

      {check.kind === 'keyboard-pick' && !disabled && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              {isInputListening
                ? 'Active MIDI, QWERTY, and on-screen keyboard target'
                : 'Tap a key below or route MIDI input here'}
            </span>
            {!isInputListening && onSelectAsInputTarget && (
              <button
                type="button"
                onClick={onSelectAsInputTarget}
                className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-2.5 py-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50/50 dark:hover:bg-blue-950/30"
              >
                Use MIDI Here
              </button>
            )}
          </div>
          <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50/70 dark:bg-[#0B0E14] p-3 overflow-x-auto">
            <PianoKeyboard
              startMidi={check.startMidi ?? 48}
              endMidi={check.endMidi ?? 72}
              targetMidiNotes={
                status === 'correct' && check.targetMidi !== undefined
                  ? new Set([check.targetMidi])
                  : EMPTY_SET
              }
              showTargetHighlights={status === 'correct' || showInstructionalKeyHighlights}
              activeMidiNotes={activeMidiNotes}
              wrongMidiNotes={
                status === 'incorrect' && pickedMidi !== null ? new Set([pickedMidi]) : EMPTY_SET
              }
              showKeyLabels={false}
              showQwertyHints={false}
              onNoteOn={handleVirtualKeyboardPick}
              onNoteOff={onTriggerNoteOff}
            />
            {pickedMidi !== null && (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                You played: <span className="font-mono font-semibold">{midiToNoteName(pickedMidi)}</span>
              </p>
            )}
          </div>
        </div>
      )}

      {!disabled && status === 'correct' && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20 p-3 text-xs text-emerald-900 dark:text-emerald-200">
          {check.explanation}
        </div>
      )}
      {!disabled && status === 'incorrect' && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/20 p-3 text-xs text-amber-900 dark:text-amber-200">
          Not quite — try another answer and look closely at the key/staff cue above.
        </div>
      )}
    </section>
  );
};

interface InteractiveActivityCardProps {
  lessonId: string;
  sectionId: string;
  activity: LessonInteractiveActivity;
  isRequired: boolean;
  alreadyCompleted: boolean;
  disabled: boolean;
  isInputListening: boolean;
  activeMidiNotes?: Set<number>;
  playingAudioId: string | null;
  onPlayAudio: (audioId: string, notes: number[], asChord?: boolean) => void;
  onTriggerNoteOn: (midi: number, velocity?: number, source?: NoteInputSource) => void;
  onTriggerNoteOff: (midi: number) => void;
  onSelectAsInputTarget?: () => void;
  onRegisterInputHandler?: (handler: ActiveNoteInputHandler) => () => void;
  onCardKeyboardNoteOn?: (midi: number, velocity?: number, source?: NoteInputSource) => void;
  onCompleted: (isCreative?: boolean) => void;
  onSaveCreativeArtifact?: (
    artifact: Omit<CreativePortfolioArtifact, 'createdAt' | 'updatedAt'>
  ) => void;
  showInstructionalKeyHighlights?: boolean;
}

const InteractiveActivityCard: React.FC<InteractiveActivityCardProps> = ({
  lessonId,
  sectionId,
  activity,
  isRequired,
  alreadyCompleted,
  disabled,
  isInputListening,
  activeMidiNotes,
  playingAudioId,
  onPlayAudio,
  onTriggerNoteOn,
  onTriggerNoteOff,
  onSelectAsInputTarget,
  onRegisterInputHandler,
  onCardKeyboardNoteOn,
  onCompleted,
  onSaveCreativeArtifact,
  showInstructionalKeyHighlights = true,
}) => {
  const [selectedChoice, setSelectedChoice] = useState<string | null>(
    alreadyCompleted ? (activity.correctChoiceId ?? null) : null
  );
  const [selectedMidis, setSelectedMidis] = useState<number[]>([]);
  const [creativeResult, setCreativeResult] = useState<ReturnType<typeof evaluateCreativeAttempt> | null>(
    null
  );
  const [completed, setCompleted] = useState<boolean>(alreadyCompleted);
  const [feedback, setFeedback] = useState<string | null>(
    alreadyCompleted ? activity.feedbackOnSuccess : null
  );
  const [portfolioTitle, setPortfolioTitle] = useState('');
  const [portfolioReflection, setPortfolioReflection] = useState('');
  const [selfRatings, setSelfRatings] = useState<CreativePortfolioSelfRating>(DEFAULT_SELF_RATINGS);
  const [portfolioSavedNotice, setPortfolioSavedNotice] = useState(false);

  // Additive timed note capture only when creativeConstraints defines timingConstraints
  const timedEventsRef = useRef<TimedCreativeNoteEvent[]>([]);
  const activeHeldOnsetsRef = useRef<
    Map<number, { idx: number; onsetMs: number; seenActive: boolean }>
  >(new Map());
  const timedOriginMsRef = useRef<number | null>(null);

  const hasKeyboardInput =
    activity.type === 'identify' || activity.type === 'construct' || activity.type === 'create';

  const handleChoice = (id: string) => {
    if (disabled) return;
    setSelectedChoice(id);
    if (id === activity.correctChoiceId) {
      setCompleted(true);
      setFeedback(activity.feedbackOnSuccess);
      onCompleted(false);
    } else {
      setFeedback('Listen or analyze once more and try again.');
    }
  };

  const processActivityNoteRef = useRef<(midi: number, source: NoteInputSource) => void>(() => {});
  processActivityNoteRef.current = (midi: number, source: NoteInputSource) => {
    if (disabled) return;

    if (activity.type === 'create' && activity.creativeConstraints) {
      const nowMs = Date.now();
      if (timedOriginMsRef.current === null) {
        timedOriginMsRef.current = nowMs;
      }
      const relOnset = Math.max(0, nowMs - timedOriginMsRef.current);
      const maxBuf = activity.creativeConstraints.maxNotes + 2;
      const prevLen = timedEventsRef.current.length;
      const nextEvents = [
        ...timedEventsRef.current,
        { midi, onsetMs: relOnset, durationMs: 250, source },
      ].slice(-maxBuf);
      if (prevLen >= maxBuf) {
        activeHeldOnsetsRef.current.clear();
      }
      timedEventsRef.current = nextEvents;
      activeHeldOnsetsRef.current.set(midi, {
        idx: nextEvents.length - 1,
        onsetMs: nowMs,
        seenActive: false,
      });

      setSelectedMidis((prev) =>
        applyLessonActivityNoteInput({
          mode: 'create',
          currentMidis: prev,
          playedMidi: midi,
          maxCreateNotes: activity.creativeConstraints!.maxNotes,
        }).nextMidis
      );
      setCreativeResult(null);
      return;
    }

    if ((activity.type === 'identify' || activity.type === 'construct') && activity.targetMidis) {
      setSelectedMidis((prev) => {
        const res = applyLessonActivityNoteInput({
          mode: activity.type === 'construct' ? 'construct' : 'identify',
          currentMidis: prev,
          playedMidi: midi,
          targetMidis: activity.targetMidis,
          requireExactOctave: activity.requireExactOctave,
        });
        if (res.matchedTargets) {
          setCompleted(true);
          setFeedback(activity.feedbackOnSuccess);
          onCompleted(false);
        } else {
          setFeedback(null);
        }
        return res.nextMidis;
      });
    }
  };

  // Register unified MIDI / QWERTY / virtual-key handler ONLY when mounted, enabled, and keyboard-accepting
  useEffect(() => {
    if (disabled || !hasKeyboardInput || !onRegisterInputHandler) {
      return;
    }
    return onRegisterInputHandler((midi, _velocity, source) => {
      processActivityNoteRef.current(midi, source);
    });
  }, [disabled, hasKeyboardInput, onRegisterInputHandler]);

  // Synchronize physical MIDI & QWERTY note-off releases into timed creative duration tracking
  useEffect(() => {
    if (disabled || activity.type !== 'create') {
      return;
    }
    const syncHeldNotes = (heldNotes: Set<number>) => {
      if (activeHeldOnsetsRef.current.size === 0) return;
      const nowMs = Date.now();
      for (const [midi, held] of activeHeldOnsetsRef.current.entries()) {
        if (heldNotes.has(midi)) {
          held.seenActive = true;
        } else if (held.seenActive) {
          if (timedEventsRef.current[held.idx]) {
            timedEventsRef.current[held.idx] = {
              ...timedEventsRef.current[held.idx],
              durationMs: Math.max(60, nowMs - held.onsetMs),
            };
          }
          activeHeldOnsetsRef.current.delete(midi);
        }
      }
    };
    if (activeMidiNotes !== undefined) {
      syncHeldNotes(activeMidiNotes);
      return;
    }
    syncHeldNotes(getActiveNotesSnapshot());
    return subscribeActiveNotes(() => {
      syncHeldNotes(getActiveNotesSnapshot());
    });
  }, [activeMidiNotes, disabled, activity.type]);

  const handleVirtualNoteOn = (
    midi: number,
    velocity?: number,
    source?: NoteInputSource
  ) => {
    if (disabled) return;
    if (onCardKeyboardNoteOn) {
      // Single unified dispatch via App -> LessonsView active section -> processActivityNoteRef ONCE
      onCardKeyboardNoteOn(midi, velocity, source);
      return;
    }
    onTriggerNoteOn(midi, velocity, source);
    processActivityNoteRef.current(midi, source ?? 'mouse');
  };

  const handleVirtualNoteOff = (midi: number) => {
    const held = activeHeldOnsetsRef.current.get(midi);
    if (held && timedEventsRef.current[held.idx]) {
      const heldDuration = Math.max(60, Date.now() - held.onsetMs);
      timedEventsRef.current[held.idx] = {
        ...timedEventsRef.current[held.idx],
        durationMs: heldDuration,
      };
      activeHeldOnsetsRef.current.delete(midi);
    }
    onTriggerNoteOff(midi);
  };

  const evaluateCreation = () => {
    if (disabled || !activity.creativeConstraints) return;
    const spec = activity.creativeConstraints as TimedCreativeConstraintSpec;
    const res = spec.timingConstraints
      ? evaluateTimedCreativeAttempt(timedEventsRef.current, spec)
      : evaluateCreativeAttempt(selectedMidis, spec);
    setCreativeResult(res);
    if (res.passed) {
      setCompleted(true);
      setFeedback(activity.feedbackOnSuccess);
      onCompleted(true);
    }
  };

  return (
    <section
      className={`rounded-2xl border p-5 space-y-4 ${
        disabled
          ? 'border-[#E4E7EC] dark:border-[#222938] bg-slate-50/60 dark:bg-[#131822]/70 opacity-90'
          : isInputListening && hasKeyboardInput
            ? 'border-blue-500/80 dark:border-blue-500/70 bg-white dark:bg-[#131822]'
            : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-indigo-600 dark:text-indigo-400">
          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
          <span>ACTIVITY · {ACTIVITY_LABELS[activity.type].toUpperCase()}</span>
          <span className="text-slate-400 dark:text-slate-500">·</span>
          <span className={isRequired ? 'text-slate-700 dark:text-slate-300' : 'text-slate-500 dark:text-slate-400'}>
            {isRequired ? 'Required' : 'Optional extension'}
          </span>
        </div>
        {disabled ? (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-300">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            Locked until prerequisites completed
          </span>
        ) : completed ? (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            Completed
          </span>
        ) : null}
      </div>

      <div>
        <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
          {activity.title}
        </h2>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          {activity.instructions}
        </p>
      </div>

      {disabled && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 p-3 text-xs text-amber-900 dark:text-amber-200">
          Preview mode: complete the required foundation lesson(s) above before attempting this assessed activity.
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {activity.audioPromptNotes && activity.audioPromptNotes.length > 0 && (
          <button
            type="button"
            onClick={() =>
              onPlayAudio(
                `${sectionId}-act-prompt`,
                activity.audioPromptNotes!,
                activity.audioPromptAsChord
              )
            }
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium min-h-[40px] ${
              playingAudioId === `${sectionId}-act-prompt`
                ? 'bg-blue-600 text-white'
                : 'border border-[#E4E7EC] dark:border-[#222938] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            Hear Prompt
          </button>
        )}

        {activity.audioComparison && (
          <>
            <button
              type="button"
              onClick={() =>
                onPlayAudio(
                  `${sectionId}-act-cmpA`,
                  activity.audioComparison!.notesA,
                  activity.audioComparison!.asChordA
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
            >
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              {activity.audioComparison.labelA}
            </button>
            <button
              type="button"
              onClick={() =>
                onPlayAudio(
                  `${sectionId}-act-cmpB`,
                  activity.audioComparison!.notesB,
                  activity.audioComparison!.asChordB
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
            >
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              {activity.audioComparison.labelB}
            </button>
          </>
        )}
      </div>

      {activity.choices && activity.choices.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {activity.choices.map((ch) => {
            const isPicked = selectedChoice === ch.id;
            const isRight = ch.id === activity.correctChoiceId;
            return (
              <button
                key={ch.id}
                type="button"
                disabled={disabled}
                onClick={() => handleChoice(ch.id)}
                className={`text-left rounded-xl border px-4 py-3 text-xs font-medium min-h-[44px] transition-colors disabled:opacity-55 disabled:cursor-not-allowed ${
                  isPicked && isRight
                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                    : isPicked && !isRight
                      ? 'border-rose-400 bg-rose-50 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200'
                      : 'border-[#E4E7EC] dark:border-[#222938] bg-slate-50/70 dark:bg-[#0B0E14] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                {ch.label}
              </button>
            );
          })}
        </div>
      )}

      {hasKeyboardInput && !disabled && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              {isInputListening
                ? 'Active MIDI, QWERTY, and on-screen keyboard target'
                : 'Tap keys below or click to route MIDI input here'}
            </span>
            {!isInputListening && onSelectAsInputTarget && (
              <button
                type="button"
                onClick={onSelectAsInputTarget}
                className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-2.5 py-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50/50 dark:hover:bg-blue-950/30"
              >
                Use MIDI Here
              </button>
            )}
          </div>

          <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50/70 dark:bg-[#0B0E14] p-3 overflow-x-auto">
            <PianoKeyboard
              startMidi={activity.minMidi ?? 48}
              endMidi={activity.maxMidi ?? 72}
              targetMidiNotes={
                completed && activity.targetMidis ? new Set(activity.targetMidis) : EMPTY_SET
              }
              showTargetHighlights={completed || showInstructionalKeyHighlights}
              activeMidiNotes={
                selectedMidis.length > 0
                  ? new Set([...(activeMidiNotes ?? []), ...selectedMidis])
                  : activeMidiNotes
              }
              wrongMidiNotes={EMPTY_SET}
              showKeyLabels={activity.type !== 'identify'}
              showQwertyHints={false}
              onNoteOn={handleVirtualNoteOn}
              onNoteOff={handleVirtualNoteOff}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="font-mono text-slate-600 dark:text-slate-300">
              {selectedMidis.length === 0
                ? 'Play or tap keys above to enter notes.'
                : `Notes: ${selectedMidis.map((m) => midiToNoteName(m)).join(' · ')}`}
            </div>
            <div className="flex items-center gap-2">
              {selectedMidis.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMidis([]);
                    timedEventsRef.current = [];
                    activeHeldOnsetsRef.current.clear();
                    timedOriginMsRef.current = null;
                    setCreativeResult(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[36px]"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  Clear
                </button>
              )}
              {activity.type === 'create' && activity.creativeConstraints && (
                <>
                  {selectedMidis.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onPlayAudio(`${sectionId}-replay`, selectedMidis, false)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[36px]"
                    >
                      <Volume2 className="w-3 h-3" aria-hidden="true" />
                      Replay Mine
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={evaluateCreation}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 min-h-[36px]"
                  >
                    Check Musical Constraints
                  </button>
                </>
              )}
            </div>
          </div>

          {creativeResult && (
            <div
              className={`rounded-xl border p-3.5 text-xs space-y-1.5 ${
                creativeResult.passed
                  ? 'border-emerald-300 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/25 text-emerald-900 dark:text-emerald-200'
                  : 'border-amber-300 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/25 text-amber-900 dark:text-amber-200'
              }`}
            >
              <div className="font-semibold">{creativeResult.feedback}</div>
              {creativeResult.satisfiedConstraints.map((line) => (
                <div key={line}>✓ {line}</div>
              ))}
              {creativeResult.unmetConstraints.map((line) => (
                <div key={line}>• {line}</div>
              ))}
            </div>
          )}

          {activity.type === 'create' && selectedMidis.length > 0 && onSaveCreativeArtifact && (
            <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50/70 dark:bg-[#0B0E14] p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  Creative Portfolio Reflection &amp; Self-Check
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Self-rating rubric (no automated artistic scoring)
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={portfolioTitle}
                  onChange={(e) => {
                    setPortfolioTitle(e.target.value);
                    setPortfolioSavedNotice(false);
                  }}
                  placeholder={`Title (default: ${activity.title})`}
                  className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <input
                  type="text"
                  value={portfolioReflection}
                  onChange={(e) => {
                    setPortfolioReflection(e.target.value);
                    setPortfolioSavedNotice(false);
                  }}
                  placeholder="Reflection: what worked musically or would you revise?"
                  className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {SELF_RATING_DIMENSIONS.map(({ key, label }) => (
                  <div
                    key={key}
                    className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-2.5 py-2 flex items-center justify-between gap-2"
                  >
                    <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                      {label}
                    </span>
                    <div className="flex items-center gap-1" role="group" aria-label={label}>
                      {([1, 2, 3, 4] as CreativeSelfRatingScore[]).map((score) => (
                        <button
                          key={score}
                          type="button"
                          onClick={() => {
                            setSelfRatings((prev) => ({ ...prev, [key]: score }));
                            setPortfolioSavedNotice(false);
                          }}
                          className={`w-6 h-6 rounded text-[11px] font-mono font-semibold transition-colors ${
                            selfRatings[key] === score
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {score}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Stores your notes, constraint checklist, reflection, and self-ratings locally.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const timedNotes =
                      timedEventsRef.current.length > 0
                        ? timedEventsRef.current.slice(-selectedMidis.length).map((ev) => ({
                            midi: ev.midi,
                            onsetMs: Math.round(ev.onsetMs),
                            durationMs: Math.round(ev.durationMs),
                          }))
                        : selectedMidis.map((midi) => ({ midi }));
                    const summaryLines =
                      creativeResult && creativeResult.satisfiedConstraints.length > 0
                        ? creativeResult.satisfiedConstraints
                        : [activity.creativeConstraints?.prompt ?? activity.instructions];
                    onSaveCreativeArtifact({
                      id: `portfolio-${lessonId}-${activity.id}`,
                      lessonId,
                      activityId: activity.id,
                      title: portfolioTitle.trim() || activity.title,
                      prompt: activity.creativeConstraints?.prompt ?? activity.instructions,
                      constraintsSummary: summaryLines,
                      notes: timedNotes,
                      reflection: portfolioReflection.trim(),
                      selfRatings,
                    });
                    setPortfolioSavedNotice(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-600 dark:border-blue-500 bg-blue-600 dark:bg-blue-500 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 min-h-[36px]"
                >
                  {portfolioSavedNotice ? 'Saved to Creative Portfolio' : 'Save to Creative Portfolio'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {!disabled && feedback && (!creativeResult || completed) && (
        <div
          className={`rounded-xl border p-3 text-xs ${
            completed
              ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20 text-emerald-900 dark:text-emerald-200'
              : 'border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200'
          }`}
        >
          {feedback}
        </div>
      )}
    </section>
  );
};

const SummaryReflectionCard: React.FC<{
  sectionId: string;
  title: string;
  takeaways: string[];
  reflectionQuestion: string;
  savedReflection: string;
  disabled?: boolean;
  onSaveReflection: (text: string) => void;
}> = ({ title, takeaways, reflectionQuestion, savedReflection, disabled = false, onSaveReflection }) => {
  const [draft, setDraft] = useState(savedReflection);
  const [savedNotice, setSavedNotice] = useState(false);

  return (
    <section className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-4">
      <div className="text-xs font-mono text-slate-400 dark:text-slate-500">
        SUMMARY &amp; REFLECTION
      </div>
      <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
        {title}
      </h2>
      <ul className="space-y-1.5 text-sm text-slate-600 dark:text-slate-300 list-disc pl-5">
        {takeaways.map((t, idx) => (
          <li key={idx}>{t}</li>
        ))}
      </ul>
      <div className="pt-3 border-t border-[#E4E7EC] dark:border-[#222938] space-y-2">
        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
          Self-check: {reflectionQuestion}
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={draft}
            disabled={disabled}
            onChange={(e) => {
              setDraft(e.target.value);
              setSavedNotice(false);
            }}
            placeholder={
              disabled
                ? 'Reflection saves once required foundations are completed...'
                : 'Optional personal practice note (stored locally)...'
            }
            className="flex-1 rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[40px] disabled:opacity-55"
          />
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              onSaveReflection(draft);
              setSavedNotice(true);
            }}
            className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap min-h-[40px] disabled:opacity-55"
          >
            {savedNotice ? 'Note Saved' : 'Save Note'}
          </button>
        </div>
      </div>
    </section>
  );
};

type VisualAudioSectionType = Extract<LessonSection, { kind: 'visual-audio-demo' }>;

const VisualAudioDemoSection: React.FC<{
  lessonId: string;
  section: VisualAudioSectionType;
  activeMidiNotes?: Set<number>;
  playingAudioId: string | null;
  onPlayAudio: (audioId: string, notes: number[], asChord?: boolean) => void;
  onTriggerNoteOn: (midi: number, velocity?: number, source?: NoteInputSource) => void;
  onTriggerNoteOff: (midi: number) => void;
  showInstructionalKeyHighlights?: boolean;
}> = ({
  lessonId,
  section,
  activeMidiNotes,
  playingAudioId,
  onPlayAudio,
  onTriggerNoteOn,
  onTriggerNoteOff,
  showInstructionalKeyHighlights = true,
}) => {
  const visual = section.visual;
  const [localVisualHighlightOverride, setLocalVisualHighlightOverride] = useState<boolean | null>(
    null
  );
  useEffect(() => {
    setLocalVisualHighlightOverride(null);
  }, [section.id, showInstructionalKeyHighlights]);
  const defaultVisualHighlights =
    visual?.highlightMode === 'challenge-suppressed' ? false : showInstructionalKeyHighlights;
  const effectiveVisualHighlights = localVisualHighlightOverride ?? defaultVisualHighlights;
  const staffPiece: Piece | null = useMemo(() => {
    if (!visual || (visual.kind !== 'staff' && visual.kind !== 'staff-and-keyboard')) return null;
    const notes = visual.notes ?? [];
    const maxEnd = notes.reduce((max, n) => Math.max(max, n.startBeat + n.durationBeats), 4);
    const ts: [number, number] = visual.timeSignature ?? [4, 4];
    const beatsPerBar = getBeatsPerMeasure(ts);
    const totalBeats = Math.max(beatsPerBar, Math.ceil(maxEnd / beatsPerBar) * beatsPerBar);
    return {
      id: `${lessonId}-${section.id}-preview`,
      title: section.title,
      composer: 'Clave Demo',
      category: 'etude',
      difficulty: 'Foundational',
      keySignature: 'C Major',
      sharpsOrFlats: visual.sharpsOrFlats ?? 0,
      timeSignature: ts,
      defaultTempo: 72,
      totalBeats,
      notes,
      description: section.description,
    };
  }, [lessonId, section.id, section.title, section.description, visual]);

  const highlightSet = useMemo(
    () => new Set(visual?.highlightMidis ?? []),
    [visual?.highlightMidis]
  );

  return (
    <section className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-slate-400 dark:text-slate-500">
            <Music2 className="w-3.5 h-3.5" aria-hidden="true" />
            VISUAL &amp; AUDIO DEMONSTRATION
          </div>
          <h2 className="mt-1 text-base font-display font-semibold text-slate-900 dark:text-slate-100">
            {section.title}
          </h2>
        </div>
        {section.audioNotes && section.audioNotes.length > 0 && (
          <button
            type="button"
            onClick={() =>
              onPlayAudio(`${section.id}-main`, section.audioNotes!, section.audioAsChord)
            }
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
              playingAudioId === `${section.id}-main`
                ? 'bg-blue-600 text-white'
                : 'border border-[#E4E7EC] dark:border-[#222938] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            {playingAudioId === `${section.id}-main`
              ? 'Playing...'
              : section.audioLabel ?? 'Hear Demonstration'}
          </button>
        )}
      </div>

      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
        {section.description}
      </p>

      {staffPiece && (
        <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50/70 dark:bg-[#0B0E14] p-3 overflow-x-auto">
          <GrandStaffView
            piece={staffPiece}
            currentBeat={0}
            handFilter={
              visual?.clef === 'treble' ? 'right' : visual?.clef === 'bass' ? 'left' : 'both'
            }
            judgments={{}}
            activeMidiNotes={activeMidiNotes}
            showNoteNames
            showFingerings
            loopRange={null}
          />
        </div>
      )}

      {visual?.kind === 'rhythm' && visual.rhythmEvents && visual.timeSignature && (
        <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50/70 dark:bg-[#0B0E14] p-3 overflow-x-auto">
          <RhythmNotationView
            timeSignature={visual.timeSignature}
            beatsPerMeasure={getBeatsPerMeasure(visual.timeSignature)}
            events={visual.rhythmEvents}
            showLabels
            showBeatCounts
            compact
          />
        </div>
      )}

      {(visual?.kind === 'keyboard' || visual?.kind === 'staff-and-keyboard') && (
        <div className="space-y-2">
          {highlightSet.size > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                aria-pressed={effectiveVisualHighlights}
                onClick={() => setLocalVisualHighlightOverride(!effectiveVisualHighlights)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                  effectiveVisualHighlights
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                    : 'border-[#E4E7EC] dark:border-[#222938] text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                Key Hints {effectiveVisualHighlights ? 'On' : 'Off'}
              </button>
            </div>
          )}
          <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50/70 dark:bg-[#0B0E14] p-3 overflow-x-auto">
            <PianoKeyboard
              startMidi={visual.startMidi ?? 48}
              endMidi={visual.endMidi ?? 72}
              targetMidiNotes={highlightSet}
              showTargetHighlights={effectiveVisualHighlights}
              activeMidiNotes={activeMidiNotes}
              wrongMidiNotes={EMPTY_SET}
              showKeyLabels
              showQwertyHints={false}
              onNoteOn={onTriggerNoteOn}
              onNoteOff={onTriggerNoteOff}
            />
          </div>
        </div>
      )}

      {visual?.caption && (
        <p className="text-xs text-slate-500 dark:text-slate-400">{visual.caption}</p>
      )}

      {section.comparison && (
        <div className="pt-3 border-t border-[#E4E7EC] dark:border-[#222938] space-y-2.5">
          {section.comparison.prompt && (
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              A / B Ear Comparison: {section.comparison.prompt}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                onPlayAudio(
                  `${section.id}-cmpA`,
                  section.comparison!.notesA,
                  section.comparison!.asChordA
                )
              }
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium min-h-[40px] transition-colors ${
                playingAudioId === `${section.id}-cmpA`
                  ? 'bg-blue-600 text-white'
                  : 'border border-[#E4E7EC] dark:border-[#222938] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              Play A: {section.comparison.labelA}
            </button>
            <button
              type="button"
              onClick={() =>
                onPlayAudio(
                  `${section.id}-cmpB`,
                  section.comparison!.notesB,
                  section.comparison!.asChordB
                )
              }
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium min-h-[40px] transition-colors ${
                playingAudioId === `${section.id}-cmpB`
                  ? 'bg-blue-600 text-white'
                  : 'border border-[#E4E7EC] dark:border-[#222938] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              Play B: {section.comparison.labelB}
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
