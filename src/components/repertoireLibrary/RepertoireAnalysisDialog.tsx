import React from 'react';
import type {
  CompositionAnalysis,
  LearnerReadinessReport,
} from '../../compositionIntelligence/types';
import type { PersistedLearningState } from '../../learning/skillTracker';
import type { Piece } from '../../types/music';
import { CompositionAnalysisPanel } from '../CompositionAnalysisPanel';

export interface RepertoireAnalysisDialogProps {
  piece: Piece;
  analysis: CompositionAnalysis;
  fromCache: boolean;
  learnerReadiness: LearnerReadinessReport | null;
  learningState?: PersistedLearningState;
  onClose: () => void;
  onPlayNow: (piece: Piece) => void;
  onPracticePassage?: (piece: Piece, startMeasure: number, endMeasure: number) => void;
  onPracticeSkill?: (skillId: string) => void;
  onOpenLesson?: (lessonId: string) => void;
  onOpenReview?: () => void;
}

export const RepertoireAnalysisDialog: React.FC<RepertoireAnalysisDialogProps> = ({
  piece,
  analysis,
  fromCache,
  learnerReadiness,
  learningState,
  onClose,
  onPlayNow,
  onPracticePassage,
  onPracticeSkill,
  onOpenLesson,
  onOpenReview,
}) => {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Difficulty and skill analysis for ${piece.title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
    >
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto">
        <CompositionAnalysisPanel
          piece={piece}
          analysis={analysis}
          learnerReadiness={learnerReadiness}
          learningState={learningState}
          fromCache={fromCache}
          showPlayNow={true}
          onClose={onClose}
          onPlayNow={onPlayNow}
          onPracticePassage={onPracticePassage}
          onPracticeSkill={onPracticeSkill}
          onOpenLesson={onOpenLesson}
          onOpenReview={onOpenReview}
        />
      </div>
    </div>
  );
};
