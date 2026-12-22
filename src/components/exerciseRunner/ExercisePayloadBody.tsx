import React from 'react';
import {
  ExerciseEvaluationOutcome,
  MelodyImitationAnswerInput,
  PedalingEvaluationOutcome,
  RhythmEvaluationOutcome,
} from '../../learning/exercise/exerciseEvaluator';
import { CreativeStageNoteEvent } from '../../learning/creativeEvaluator';
import { GeneratedExercise } from '../../learning/exercise/exerciseTypes';
import { StructuredRhythmEvent } from '../../learning/exercise/musicalContracts';
import type { PracticeTransportState } from '../../learning/practiceNavigation';
import { SustainChangeEvent } from '../../midi/midiEventNormalizer';
import { CreativePortfolioArtifact } from '../../storage/progressStore';
import { NoteAttempt, Piece, PracticeSessionRecord } from '../../types/music';
import { ArpeggioPatternExerciseView } from '../ArpeggioPatternExerciseView';
import { BluesGrooveExerciseView } from '../BluesGrooveExerciseView';
import { ChordExerciseView } from '../ChordExerciseView';
import { ChordProgressionExerciseView } from '../ChordProgressionExerciseView';
import { CreativeTaskExerciseView } from '../CreativeTaskExerciseView';
import { GrandStaffExerciseView } from '../GrandStaffExerciseView';
import { IntervalExerciseView } from '../IntervalExerciseView';
import { MelodicMemoryExerciseView } from '../MelodicMemoryExerciseView';
import { PedalingExerciseView, PedalingRunPhase } from '../PedalingExerciseView';
import { PolyphonicCounterpointExerciseView } from '../PolyphonicCounterpointExerciseView';
import { PracticeWorkspace } from '../PracticeWorkspace';
import { ScaleExerciseView } from '../ScaleExerciseView';
import { SeventhChordExerciseView } from '../SeventhChordExerciseView';
import { SightReadingExerciseView } from '../SightReadingExerciseView';
import { TwoHandExerciseView } from '../TwoHandExerciseView';
import { RecognitionAndKeyboardExerciseView } from './RecognitionAndKeyboardExerciseView';
import { RhythmExerciseView } from './RhythmExerciseView';

export interface ExercisePayloadBodyProps {
  exercise: GeneratedExercise;
  singleNotePiece: Piece | null;
  showKeyHighlights?: boolean;
  onToggleKeyHighlights?: (next: boolean) => void;
  activeMidiNotes?: Set<number>;
  sustainActive: boolean;
  onSustainToggle: (next: boolean) => void;
  onTriggerNoteOn: (midi: number, velocity?: number, source?: 'mouse' | 'touch' | 'midi' | 'qwerty') => void;
  onTriggerNoteOff: (midi: number) => void;
  registerPracticeNoteHandler: (
    fn: (
      midi: number,
      velocity: number,
      source: 'mouse' | 'touch' | 'midi' | 'qwerty',
      eventTimeMs?: number
    ) => void
  ) => void;
  onSessionComplete: (record: PracticeSessionRecord) => void;
  onOpenLibrary: () => void;
  onNextExercise?: () => void;
  onTransportStateChange?: (state: PracticeTransportState | null) => void;
  onExcerptExposed?: (exercise: GeneratedExercise) => void;
  onSaveCreativeArtifact?: (
    artifact: Omit<CreativePortfolioArtifact, 'createdAt' | 'updatedAt'>
  ) => void;
  midiDeviceConnected: boolean;
  hasRegisterSustainConsumer: boolean;
  completedOutcome: ExerciseEvaluationOutcome | null;
  foundMidis: Set<number>;
  wrongMidis: Set<number>;
  selectedBuildMidis: number[];
  playedMelodyMidis: number[];
  kbStartMidi: number;
  kbEndMidi: number;
  onShiftOctaveDown: () => void;
  onShiftOctaveUp: () => void;
  attemptIteration: number;
  rhythmEvents: StructuredRhythmEvent[];
  showRhythmLabels: boolean;
  onToggleRhythmLabels: () => void;
  showRhythmBeats: boolean;
  onToggleRhythmBeats: () => void;
  rhythmPhase: 'ready' | 'count-in' | 'tapping' | 'paused' | 'done';
  countInRemaining: number;
  activeBeatDisplay: number;
  tapTimestamps: number[];
  rhythmTempo: number;
  onChangeRhythmTempo: (bpm: number) => void;
  metronomeOn: boolean;
  onToggleMetronome: () => void;
  rhythmResult: RhythmEvaluationOutcome | null;
  onPlayRhythmPreview: () => void;
  onPauseRhythmTap: () => void;
  onStartRhythmTap: () => void;
  onFinishRhythmTap: () => void;
  onRecordTap: () => void;
  pedalingPhase: PedalingRunPhase;
  pedalingBeat: number;
  pedalingOutcome: PedalingEvaluationOutcome | null;
  capturedPedalEvents: SustainChangeEvent[];
  onStartPedaling: () => void;
  onFinishPedaling: () => void;
  onRestartPedaling: () => void;
  creativeDraftEvents: CreativeStageNoteEvent[];
  creativeActiveSection: 'A' | 'B';
  onChangeCreativeActiveSection: (section: 'A' | 'B') => void;
  onUndoCreativeNote: () => void;
  onClearCreativeDraft: () => void;
  onSubmitCreativeDraft: (reflectionNotes: string) => void;
  onDetailedSequenceComplete: (record: PracticeSessionRecord, attempts: NoteAttempt[]) => void;
  onRecognitionChoice: (choiceId: string) => void;
  onRhythmChoice: (choiceId: string) => void;
  onScaleChoice: (choiceId: string) => void;
  onIntervalChoice: (choiceId: string) => void;
  onChordChoice: (choiceId: string) => void;
  onSubmitChordBuild: () => void;
  onClearBuildMidis: () => void;
  onChordProgressionChoice: (choiceId: string) => void;
  onSeventhChordChoice: (choiceId: string) => void;
  onSubmitSeventhBuild: () => void;
  onGrandStaffChoice: (choiceId: string) => void;
  onMelodyChoice: (choiceId: string) => void;
  onClearPlayedMelody: () => void;
  onSubmitMelodyImitation: () => void;
  onMelodyAnswerSubmit: (answer: MelodyImitationAnswerInput) => void;
}

export const ExercisePayloadBody: React.FC<ExercisePayloadBodyProps> = ({
  exercise,
  singleNotePiece,
  showKeyHighlights = true,
  onToggleKeyHighlights,
  activeMidiNotes,
  sustainActive,
  onSustainToggle,
  onTriggerNoteOn,
  onTriggerNoteOff,
  registerPracticeNoteHandler,
  onSessionComplete,
  onOpenLibrary,
  onNextExercise,
  onTransportStateChange,
  onExcerptExposed,
  onSaveCreativeArtifact,
  midiDeviceConnected,
  hasRegisterSustainConsumer,
  completedOutcome,
  foundMidis,
  wrongMidis,
  selectedBuildMidis,
  playedMelodyMidis,
  kbStartMidi,
  kbEndMidi,
  onShiftOctaveDown,
  onShiftOctaveUp,
  attemptIteration,
  rhythmEvents,
  showRhythmLabels,
  onToggleRhythmLabels,
  showRhythmBeats,
  onToggleRhythmBeats,
  rhythmPhase,
  countInRemaining,
  activeBeatDisplay,
  tapTimestamps,
  rhythmTempo,
  onChangeRhythmTempo,
  metronomeOn,
  onToggleMetronome,
  rhythmResult,
  onPlayRhythmPreview,
  onPauseRhythmTap,
  onStartRhythmTap,
  onFinishRhythmTap,
  onRecordTap,
  pedalingPhase,
  pedalingBeat,
  pedalingOutcome,
  capturedPedalEvents,
  onStartPedaling,
  onFinishPedaling,
  onRestartPedaling,
  creativeDraftEvents,
  creativeActiveSection,
  onChangeCreativeActiveSection,
  onUndoCreativeNote,
  onClearCreativeDraft,
  onSubmitCreativeDraft,
  onDetailedSequenceComplete,
  onRecognitionChoice,
  onRhythmChoice,
  onScaleChoice,
  onIntervalChoice,
  onChordChoice,
  onSubmitChordBuild,
  onClearBuildMidis,
  onChordProgressionChoice,
  onSeventhChordChoice,
  onSubmitSeventhBuild,
  onGrandStaffChoice,
  onMelodyChoice,
  onClearPlayedMelody,
  onSubmitMelodyImitation,
  onMelodyAnswerSubmit,
}) => {
  if (
    exercise.answerPayload.kind === 'note-recognition' ||
    exercise.answerPayload.kind === 'keyboard-finding'
  ) {
    return (
      <RecognitionAndKeyboardExerciseView
        exercise={exercise}
        singleNotePiece={singleNotePiece}
        showKeyHighlights={showKeyHighlights}
        activeMidiNotes={activeMidiNotes}
        foundMidis={foundMidis}
        wrongMidis={wrongMidis}
        completedOutcome={completedOutcome}
        kbStartMidi={kbStartMidi}
        kbEndMidi={kbEndMidi}
        onShiftOctaveDown={onShiftOctaveDown}
        onShiftOctaveUp={onShiftOctaveUp}
        onTriggerNoteOn={onTriggerNoteOn}
        onTriggerNoteOff={onTriggerNoteOff}
        onSelectRecognitionChoice={onRecognitionChoice}
      />
    );
  }

  if (exercise.answerPayload.kind === 'sequence-performance' && exercise.piece) {
    return (
      <div className="space-y-4">
        {completedOutcome?.completed && onNextExercise && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onNextExercise}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap min-h-[44px]"
            >
              Continue to Next Exercise
            </button>
          </div>
        )}

        <PracticeWorkspace
          key={exercise.id}
          piece={exercise.piece}
          initialMode={exercise.practiceMode}
          initialHandFilter={exercise.constraints.hand}
          initialVisualMode="staff"
          hideLibraryLink
          activeMidiNotes={activeMidiNotes}
          sustainActive={sustainActive}
          onSustainToggle={onSustainToggle}
          onTriggerNoteOn={onTriggerNoteOn}
          onTriggerNoteOff={onTriggerNoteOff}
          registerPracticeNoteHandler={registerPracticeNoteHandler}
          onSessionComplete={() => {}}
          onDetailedSessionComplete={onDetailedSequenceComplete}
          onOpenLibrary={onOpenLibrary}
          showInstructionalKeyHighlights={showKeyHighlights}
          onToggleInstructionalKeyHighlights={onToggleKeyHighlights}
          onTransportStateChange={onTransportStateChange}
        />
      </div>
    );
  }

  if (exercise.answerPayload.kind === 'rhythm') {
    return (
      <RhythmExerciseView
        payload={exercise.answerPayload}
        rhythmEvents={rhythmEvents}
        completedOutcome={completedOutcome}
        showRhythmLabels={showRhythmLabels}
        onToggleRhythmLabels={onToggleRhythmLabels}
        showRhythmBeats={showRhythmBeats}
        onToggleRhythmBeats={onToggleRhythmBeats}
        rhythmPhase={rhythmPhase}
        countInRemaining={countInRemaining}
        activeBeatDisplay={activeBeatDisplay}
        tapTimestamps={tapTimestamps}
        rhythmTempo={rhythmTempo}
        onChangeRhythmTempo={onChangeRhythmTempo}
        metronomeOn={metronomeOn}
        onToggleMetronome={onToggleMetronome}
        rhythmResult={rhythmResult}
        onSelectChoice={onRhythmChoice}
        onPlayPreview={onPlayRhythmPreview}
        onPauseTap={onPauseRhythmTap}
        onStartTap={onStartRhythmTap}
        onFinishTap={onFinishRhythmTap}
        onRecordTap={onRecordTap}
      />
    );
  }

  if (exercise.answerPayload.kind === 'scale') {
    return (
      <ScaleExerciseView
        exercise={exercise}
        payload={exercise.answerPayload}
        showKeyHighlights={showKeyHighlights}
        onToggleKeyHighlights={onToggleKeyHighlights}
        activeMidiNotes={activeMidiNotes}
        sustainActive={sustainActive}
        onSustainToggle={onSustainToggle}
        onTriggerNoteOn={onTriggerNoteOn}
        onTriggerNoteOff={onTriggerNoteOff}
        registerPracticeNoteHandler={registerPracticeNoteHandler}
        completedOutcome={completedOutcome}
        wrongMidis={wrongMidis}
        onSelectChoice={onScaleChoice}
        onDetailedSequenceComplete={onDetailedSequenceComplete}
        onSessionComplete={onSessionComplete}
        onOpenLibrary={onOpenLibrary}
        onNextExercise={onNextExercise}
        onTransportStateChange={onTransportStateChange}
      />
    );
  }

  if (exercise.answerPayload.kind === 'interval') {
    return (
      <IntervalExerciseView
        exercise={exercise}
        payload={exercise.answerPayload}
        showKeyHighlights={showKeyHighlights}
        activeMidiNotes={activeMidiNotes}
        wrongMidis={wrongMidis}
        completedOutcome={completedOutcome}
        onTriggerNoteOn={onTriggerNoteOn}
        onTriggerNoteOff={onTriggerNoteOff}
        onSelectChoice={onIntervalChoice}
      />
    );
  }

  if (exercise.answerPayload.kind === 'chord') {
    return (
      <ChordExerciseView
        exercise={exercise}
        payload={exercise.answerPayload}
        showKeyHighlights={showKeyHighlights}
        activeMidiNotes={activeMidiNotes}
        selectedBuildMidis={selectedBuildMidis}
        wrongMidis={wrongMidis}
        completedOutcome={completedOutcome}
        onTriggerNoteOn={onTriggerNoteOn}
        onTriggerNoteOff={onTriggerNoteOff}
        onSelectChoice={onChordChoice}
        onClearBuildMidis={onClearBuildMidis}
        onSubmitBuildMidis={onSubmitChordBuild}
      />
    );
  }

  if (exercise.answerPayload.kind === 'grand-staff') {
    return (
      <GrandStaffExerciseView
        exercise={exercise}
        payload={exercise.answerPayload}
        showKeyHighlights={showKeyHighlights}
        onToggleKeyHighlights={onToggleKeyHighlights}
        activeMidiNotes={activeMidiNotes}
        sustainActive={sustainActive}
        onSustainToggle={onSustainToggle}
        onTriggerNoteOn={onTriggerNoteOn}
        onTriggerNoteOff={onTriggerNoteOff}
        registerPracticeNoteHandler={registerPracticeNoteHandler}
        completedOutcome={completedOutcome}
        wrongMidis={wrongMidis}
        onSelectChoice={onGrandStaffChoice}
        onDetailedSequenceComplete={onDetailedSequenceComplete}
        onSessionComplete={onSessionComplete}
        onOpenLibrary={onOpenLibrary}
        onNextExercise={onNextExercise}
        onTransportStateChange={onTransportStateChange}
      />
    );
  }

  if (exercise.answerPayload.kind === 'sight-reading') {
    return (
      <SightReadingExerciseView
        exercise={exercise}
        payload={exercise.answerPayload}
        showKeyHighlights={showKeyHighlights}
        onToggleKeyHighlights={onToggleKeyHighlights}
        activeMidiNotes={activeMidiNotes}
        sustainActive={sustainActive}
        onSustainToggle={onSustainToggle}
        onTriggerNoteOn={onTriggerNoteOn}
        onTriggerNoteOff={onTriggerNoteOff}
        registerPracticeNoteHandler={registerPracticeNoteHandler}
        completedOutcome={completedOutcome}
        onDetailedSequenceComplete={onDetailedSequenceComplete}
        onSessionComplete={onSessionComplete}
        onOpenLibrary={onOpenLibrary}
        onNextExercise={onNextExercise}
        onTransportStateChange={onTransportStateChange}
        onExcerptExposed={onExcerptExposed}
        isFirstAttempt={attemptIteration === 0 && (exercise.answerPayload.isFirstAttempt ?? true)}
      />
    );
  }

  if (exercise.answerPayload.kind === 'two-hand') {
    return (
      <TwoHandExerciseView
        exercise={exercise}
        payload={exercise.answerPayload}
        showKeyHighlights={showKeyHighlights}
        onToggleKeyHighlights={onToggleKeyHighlights}
        activeMidiNotes={activeMidiNotes}
        sustainActive={sustainActive}
        onSustainToggle={onSustainToggle}
        onTriggerNoteOn={onTriggerNoteOn}
        onTriggerNoteOff={onTriggerNoteOff}
        registerPracticeNoteHandler={registerPracticeNoteHandler}
        completedOutcome={completedOutcome}
        onDetailedSequenceComplete={onDetailedSequenceComplete}
        onSessionComplete={onSessionComplete}
        onOpenLibrary={onOpenLibrary}
        onNextExercise={onNextExercise}
        onTransportStateChange={onTransportStateChange}
      />
    );
  }

  if (exercise.answerPayload.kind === 'melody-imitation') {
    return (
      <MelodicMemoryExerciseView
        exercise={exercise}
        payload={exercise.answerPayload}
        showKeyHighlights={showKeyHighlights}
        activeMidiNotes={activeMidiNotes}
        playedMidis={playedMelodyMidis}
        wrongMidis={wrongMidis}
        completedOutcome={completedOutcome}
        onTriggerNoteOn={onTriggerNoteOn}
        onTriggerNoteOff={onTriggerNoteOff}
        onSelectChoice={onMelodyChoice}
        onClearPlayed={onClearPlayedMelody}
        onSubmitPlayed={onSubmitMelodyImitation}
        onSubmitStructuredAnswer={onMelodyAnswerSubmit}
      />
    );
  }

  if (exercise.answerPayload.kind === 'pedaling') {
    return (
      <PedalingExerciseView
        exercise={exercise}
        payload={exercise.answerPayload}
        sustainActive={sustainActive}
        onSustainToggle={onSustainToggle}
        activeMidiNotes={activeMidiNotes}
        completedOutcome={pedalingOutcome}
        pedalingPhase={pedalingPhase}
        currentBeat={pedalingBeat}
        sustainConsumerActive={pedalingPhase === 'active' && hasRegisterSustainConsumer}
        midiDeviceConnected={midiDeviceConnected}
        capturedEvents={capturedPedalEvents}
        onStartPedaling={onStartPedaling}
        onFinishPedaling={onFinishPedaling}
        onRestartPedaling={onRestartPedaling}
      />
    );
  }

  if (exercise.answerPayload.kind === 'chord-progression') {
    return (
      <ChordProgressionExerciseView
        exercise={exercise}
        payload={exercise.answerPayload}
        showKeyHighlights={showKeyHighlights}
        onToggleKeyHighlights={onToggleKeyHighlights}
        activeMidiNotes={activeMidiNotes}
        sustainActive={sustainActive}
        onSustainToggle={onSustainToggle}
        onTriggerNoteOn={onTriggerNoteOn}
        onTriggerNoteOff={onTriggerNoteOff}
        registerPracticeNoteHandler={registerPracticeNoteHandler}
        completedOutcome={completedOutcome}
        onSelectChoice={onChordProgressionChoice}
        onDetailedSequenceComplete={onDetailedSequenceComplete}
        onSessionComplete={onSessionComplete}
        onOpenLibrary={onOpenLibrary}
        onNextExercise={onNextExercise}
        onTransportStateChange={onTransportStateChange}
      />
    );
  }

  if (exercise.answerPayload.kind === 'arpeggio-pattern') {
    return (
      <ArpeggioPatternExerciseView
        exercise={exercise}
        payload={exercise.answerPayload}
        showKeyHighlights={showKeyHighlights}
        onToggleKeyHighlights={onToggleKeyHighlights}
        activeMidiNotes={activeMidiNotes}
        sustainActive={sustainActive}
        onSustainToggle={onSustainToggle}
        onTriggerNoteOn={onTriggerNoteOn}
        onTriggerNoteOff={onTriggerNoteOff}
        registerPracticeNoteHandler={registerPracticeNoteHandler}
        completedOutcome={completedOutcome}
        onDetailedSequenceComplete={onDetailedSequenceComplete}
        onSessionComplete={onSessionComplete}
        onOpenLibrary={onOpenLibrary}
        onNextExercise={onNextExercise}
        onTransportStateChange={onTransportStateChange}
      />
    );
  }

  if (exercise.answerPayload.kind === 'seventh-chord-harmony') {
    return (
      <SeventhChordExerciseView
        exercise={exercise}
        payload={exercise.answerPayload}
        showKeyHighlights={showKeyHighlights}
        onToggleKeyHighlights={onToggleKeyHighlights}
        activeMidiNotes={activeMidiNotes}
        sustainActive={sustainActive}
        onSustainToggle={onSustainToggle}
        selectedBuildMidis={selectedBuildMidis}
        wrongMidis={wrongMidis}
        completedOutcome={completedOutcome}
        onTriggerNoteOn={onTriggerNoteOn}
        onTriggerNoteOff={onTriggerNoteOff}
        registerPracticeNoteHandler={registerPracticeNoteHandler}
        onSelectChoice={onSeventhChordChoice}
        onClearBuildMidis={onClearBuildMidis}
        onSubmitBuildMidis={onSubmitSeventhBuild}
        onDetailedSequenceComplete={onDetailedSequenceComplete}
        onSessionComplete={onSessionComplete}
        onOpenLibrary={onOpenLibrary}
        onNextExercise={onNextExercise}
        onTransportStateChange={onTransportStateChange}
      />
    );
  }

  if (exercise.answerPayload.kind === 'blues-groove') {
    return (
      <BluesGrooveExerciseView
        exercise={exercise}
        payload={exercise.answerPayload}
        showKeyHighlights={showKeyHighlights}
        onToggleKeyHighlights={onToggleKeyHighlights}
        activeMidiNotes={activeMidiNotes}
        sustainActive={sustainActive}
        onSustainToggle={onSustainToggle}
        onTriggerNoteOn={onTriggerNoteOn}
        onTriggerNoteOff={onTriggerNoteOff}
        registerPracticeNoteHandler={registerPracticeNoteHandler}
        completedOutcome={completedOutcome}
        onDetailedSequenceComplete={onDetailedSequenceComplete}
        onSessionComplete={onSessionComplete}
        onOpenLibrary={onOpenLibrary}
        onNextExercise={onNextExercise}
        onTransportStateChange={onTransportStateChange}
      />
    );
  }

  if (exercise.answerPayload.kind === 'polyphonic-counterpoint') {
    return (
      <PolyphonicCounterpointExerciseView
        exercise={exercise}
        payload={exercise.answerPayload}
        showKeyHighlights={showKeyHighlights}
        onToggleKeyHighlights={onToggleKeyHighlights}
        activeMidiNotes={activeMidiNotes}
        sustainActive={sustainActive}
        onSustainToggle={onSustainToggle}
        onTriggerNoteOn={onTriggerNoteOn}
        onTriggerNoteOff={onTriggerNoteOff}
        registerPracticeNoteHandler={registerPracticeNoteHandler}
        completedOutcome={completedOutcome}
        onDetailedSequenceComplete={onDetailedSequenceComplete}
        onSessionComplete={onSessionComplete}
        onOpenLibrary={onOpenLibrary}
        onNextExercise={onNextExercise}
        onTransportStateChange={onTransportStateChange}
      />
    );
  }

  if (exercise.answerPayload.kind === 'creative-task') {
    return (
      <CreativeTaskExerciseView
        exercise={exercise}
        payload={exercise.answerPayload}
        showKeyHighlights={showKeyHighlights}
        activeMidiNotes={activeMidiNotes}
        capturedEvents={creativeDraftEvents}
        activeSection={creativeActiveSection}
        onChangeActiveSection={onChangeCreativeActiveSection}
        onUndoLastNote={onUndoCreativeNote}
        onClearDraft={onClearCreativeDraft}
        onSubmitDraft={onSubmitCreativeDraft}
        completedOutcome={completedOutcome}
        onTriggerNoteOn={onTriggerNoteOn}
        onTriggerNoteOff={onTriggerNoteOff}
        onSaveCreativeArtifact={onSaveCreativeArtifact}
      />
    );
  }

  return null;
};
