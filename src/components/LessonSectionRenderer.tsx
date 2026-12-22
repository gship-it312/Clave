import React from 'react';
import { AlertTriangle, Compass, Volume2 } from 'lucide-react';
import type { ActiveNoteInputHandler, NoteInputSource } from '../learning/activeNoteInput';
import type { LessonProgressEntry, LessonSection } from '../learning/curriculumTypes';
import type { CreativePortfolioArtifact } from '../storage/progressStore';
import { InteractiveActivityCard } from './lessonSection/InteractiveActivityCard';
import { KnowledgeCheckCard } from './lessonSection/KnowledgeCheckCard';
import { SummaryReflectionCard } from './lessonSection/SummaryReflectionCard';
import { VisualAudioDemoSection } from './lessonSection/VisualAudioDemoSection';

interface LessonSectionRendererProps {
  lessonId: string;
  section: LessonSection;
  progressEntry?: LessonProgressEntry;
  activeMidiNotes?: Set<number>;
  playingAudioId: string | null;
  onPlayAudio: (audioId: string, notes: number[], asChord?: boolean) => void;
  onTriggerNoteOn: (midi: number, velocity?: number, source?: NoteInputSource) => void;
  onTriggerPreviewNoteOn?: (midi: number, velocity?: number, source?: NoteInputSource) => void;
  onTriggerNoteOff: (midi: number, source?: NoteInputSource) => void;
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
