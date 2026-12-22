import type {
  CurriculumLessonSlot,
  CurriculumPathwayDefinition,
} from '../learning/curriculumTypes';
import { CURRICULUM_MANIFEST_LEVELS_1_TO_6 } from './curriculumManifestLevels1To6';
import { CURRICULUM_MANIFEST_LEVELS_7_TO_12 } from './curriculumManifestLevels7To12';

export const CURRICULUM_PATHWAYS: ReadonlyArray<CurriculumPathwayDefinition> = [
  {
    id: 'reading',
    title: 'Reading & Music Literacy',
    progressionSummary:
      'Keyboard landmarks -> treble/bass -> grand staff -> accidentals/key signatures -> sight-reading fluency -> score analysis.',
    lessonIds: [
      'lesson-middle-c',
      'lesson-keyboard-octaves',
      'lesson-treble-clef',
      'lesson-bass-clef',
      'lesson-grand-staff-bridge',
      'lesson-first-notated-melodies',
      'lesson-grand-staff-registers',
      'lesson-short-two-hand-reading',
      'lesson-accidentals',
      'lesson-interval-sight-reading',
      'lesson-major-key-signatures',
      'lesson-key-aware-sight-reading',
      'lesson-minor-keys-relative-major',
      'lesson-sight-reading-fluency',
      'lesson-sight-reading-continuity',
      'lesson-repertoire-bridge',
      'lesson-musical-analysis-independence',
      'lesson-independent-repertoire-project',
    ],
  },
  {
    id: 'rhythm',
    title: 'Rhythm & Meter',
    progressionSummary:
      'Pulse/durations -> rests/subdivision/ties -> meter -> dotted/syncopated rhythm -> stylistic groove -> independent rhythmic shaping.',
    lessonIds: [
      'lesson-pulse-listening-echo',
      'lesson-rhythm-pulse',
      'lesson-rhythm-subdivisions-rests',
      'lesson-simple-meter',
      'lesson-syncopation',
      'lesson-waltz-feel',
      'lesson-sight-reading-continuity',
      'lesson-shuffle-shell-voicings',
    ],
  },
  {
    id: 'technique',
    title: 'Piano Technique & Motor Control',
    progressionSummary:
      'Five-finger positions -> hand coordination -> scales/crossovers -> chord shapes/arpeggios -> accompaniment/voicing -> polyphonic independence.',
    lessonIds: [
      'lesson-rh-five-finger',
      'lesson-lh-bass',
      'lesson-two-hands-unison',
      'lesson-short-two-hand-reading',
      'lesson-thumb-under',
      'lesson-inversions',
      'lesson-waltz-feel',
      'lesson-alberti-bass',
      'lesson-accompaniment-texture-choice',
      'lesson-finger-independence-articulation',
      'lesson-phrasing-dynamics-voicing',
      'lesson-shuffle-shell-voicings',
      'lesson-pedaling',
      'lesson-counterpoint',
      'lesson-final-musicianship-capstone',
    ],
  },
  {
    id: 'harmony',
    title: 'Theory & Harmony',
    progressionSummary:
      'Intervals -> major scales/keys -> triads -> inversions -> functions/cadences -> minor harmony -> seventh chords/ii-V-I -> harmonization.',
    lessonIds: [
      'lesson-intervals-foundations',
      'lesson-major-scale-formula',
      'lesson-major-key-signatures',
      'lesson-major-keys-circle-of-fifths',
      'lesson-triads',
      'lesson-diminished-augmented-triads',
      'lesson-inversions',
      'lesson-harmonic-functions-cadences',
      'lesson-cadences-i-iv-v-i',
      'lesson-pop-progression',
      'lesson-harmonic-minor',
      'lesson-minor-keys-relative-major',
      'lesson-minor-pentatonic-modes',
      'lesson-seventh-chords',
      'lesson-ii-v-i-guide-tones',
      'lesson-improvising-over-harmony',
      'lesson-musical-analysis-independence',
    ],
  },
  {
    id: 'aural',
    title: 'Aural Skills & Listening',
    progressionSummary:
      'Pitch/register -> melodic echo -> interval hearing -> chord quality/cadences -> audiation/memory -> listening-led improvisation.',
    lessonIds: [
      'lesson-keyboard-octaves',
      'lesson-pulse-listening-echo',
      'lesson-intervals-by-ear',
      'lesson-minor-pentatonic-modes',
      'lesson-ear-training-audiation',
      'lesson-chord-cadence-listening',
      'lesson-blues-swing',
      'lesson-improvisation-motifs',
      'lesson-motif-variation',
      'lesson-final-musicianship-capstone',
    ],
  },
  {
    id: 'creativity',
    title: 'Creativity & Musical Independence',
    progressionSummary:
      'Motif play -> constrained phrase creation -> accompaniment choice -> question-answer improvisation -> arranging -> A-B-A composition -> capstone.',
    lessonIds: [
      'lesson-motifs-steps-skips',
      'lesson-accompaniment-texture-choice',
      'lesson-phrasing-dynamics-voicing',
      'lesson-blues-swing',
      'lesson-style-aware-accompaniment',
      'lesson-improvisation-motifs',
      'lesson-motif-variation',
      'lesson-improvising-over-harmony',
      'lesson-accompaniment-arranging',
      'lesson-composition-aba-form',
      'lesson-independent-repertoire-project',
      'lesson-original-composition-portfolio',
      'lesson-final-musicianship-capstone',
    ],
  },
];

export const CURRICULUM_MANIFEST: ReadonlyArray<CurriculumLessonSlot> = [
  ...CURRICULUM_MANIFEST_LEVELS_1_TO_6,
  ...CURRICULUM_MANIFEST_LEVELS_7_TO_12,
];

export const MANIFEST_BY_LESSON_ID: ReadonlyMap<string, CurriculumLessonSlot> = new Map(
  CURRICULUM_MANIFEST.map((slot) => [slot.lessonId, slot])
);

export const MANIFEST_BY_SLOT_CODE: ReadonlyMap<string, CurriculumLessonSlot> = new Map(
  CURRICULUM_MANIFEST.map((slot) => [slot.slotCode, slot])
);
