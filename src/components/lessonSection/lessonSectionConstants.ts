import type { LessonActivityType } from '../../learning/curriculumTypes';
import type { CreativePortfolioSelfRating } from '../../storage/progressStore';

export const SELF_RATING_DIMENSIONS: ReadonlyArray<{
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

export const DEFAULT_SELF_RATINGS: CreativePortfolioSelfRating = {
  coherence: 3,
  motifUse: 3,
  contrast: 3,
  phraseShape: 3,
  harmonicFit: 3,
  revisionEffort: 3,
};

export const ACTIVITY_LABELS: Readonly<Record<LessonActivityType, string>> = {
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

export const EMPTY_SET = new Set<number>();
