import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Lock, RotateCcw, Sparkles, Volume2 } from 'lucide-react';
import {
  ActiveNoteInputHandler,
  NoteInputSource,
  applyLessonActivityNoteInput,
} from '../../learning/activeNoteInput';
import type {
  LessonInteractiveActivity,
  TimedCreativeConstraintSpec,
  TimedCreativeNoteEvent,
} from '../../learning/curriculumTypes';
import {
  evaluateCreativeAttempt,
  evaluateTimedCreativeAttempt,
} from '../../learning/creativeEvaluator';
import { getActiveNotesSnapshot, subscribeActiveNotes } from '../../midi/activeNotesStore';
import type {
  CreativePortfolioArtifact,
  CreativePortfolioSelfRating,
  CreativeSelfRatingScore,
} from '../../storage/progressStore';
import { midiToNoteName } from '../../utils/musicTheory';
import { PianoKeyboard } from '../PianoKeyboard';
import {
  ACTIVITY_LABELS,
  DEFAULT_SELF_RATINGS,
  EMPTY_SET,
  SELF_RATING_DIMENSIONS,
} from './lessonSectionConstants';

export interface InteractiveActivityCardProps {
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
  onTriggerNoteOff: (midi: number, source?: NoteInputSource) => void;
  onSelectAsInputTarget?: () => void;
  onRegisterInputHandler?: (handler: ActiveNoteInputHandler) => () => void;
  onCardKeyboardNoteOn?: (midi: number, velocity?: number, source?: NoteInputSource) => void;
  onCompleted: (isCreative?: boolean) => void;
  onSaveCreativeArtifact?: (
    artifact: Omit<CreativePortfolioArtifact, 'createdAt' | 'updatedAt'>
  ) => void;
  showInstructionalKeyHighlights?: boolean;
}

export const InteractiveActivityCard: React.FC<InteractiveActivityCardProps> = ({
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

  const handleVirtualNoteOff = (midi: number, source?: NoteInputSource) => {
    const held = activeHeldOnsetsRef.current.get(midi);
    if (held && timedEventsRef.current[held.idx]) {
      const heldDuration = Math.max(60, Date.now() - held.onsetMs);
      timedEventsRef.current[held.idx] = {
        ...timedEventsRef.current[held.idx],
        durationMs: heldDuration,
      };
      activeHeldOnsetsRef.current.delete(midi);
    }
    onTriggerNoteOff(midi, source);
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
