import { LESSON_CURRICULUM_METADATA, LessonSummaryMetadata } from '../data/lessonMetadata';
import {
  EvidenceCategory,
  LessonSkillMapping,
  SkillCatalogValidationResult,
  SkillConfidence,
  SkillDefinition,
  SkillDomain,
  SkillErrorCategory,
  SkillEvidence,
  SkillStatus,
} from './skillTypes';

export const SKILL_CATALOG_VERSION = 1;

export const SKILL_STATUS_LABELS: Readonly<Record<SkillStatus, string>> = {
  'not-introduced': 'Not introduced',
  introduced: 'Introduced',
  learning: 'Learning',
  'needs-review': 'Needs review',
  developing: 'Developing',
  consistent: 'Consistent',
  fluent: 'Fluent',
};

export const SKILL_DOMAIN_LABELS: Readonly<Record<SkillDomain, string>> = {
  'keyboard-geography': 'Keyboard Geography',
  'note-names-octaves': 'Note Names & Octaves',
  'finger-numbers-posture': 'Finger Numbers & Hand Position',
  'treble-reading': 'Treble-Clef Reading',
  'bass-reading': 'Bass-Clef Reading',
  'grand-staff-reading': 'Grand-Staff Reading',
  'rhythm-pulse': 'Rhythm & Pulse',
  'note-durations-rests': 'Note Durations & Rests',
  'time-signatures-measures': 'Time Signatures & Measures',
  'two-hand-coordination': 'Two-Hand Coordination',
  accidentals: 'Accidentals',
  'major-minor-scales': 'Major & Minor Scales',
  'triads-inversions': 'Triads & Inversions',
  'chord-progressions': 'Chord Progressions',
  'arpeggios-accompaniment': 'Arpeggios & Accompaniment',
  pedaling: 'Pedaling & Legato',
  'sight-reading': 'Sight-Reading',
  'musical-memory': 'Musical Memory',
};

export const SKILL_CATALOG: ReadonlyArray<SkillDefinition> = [
  {
    id: 'keyboard-black-key-groups',
    title: 'Keyboard Landmarks & Middle C',
    domain: 'keyboard-geography',
    description: 'Find C, D, E, F, G, A, and B using the groups of two and three black keys.',
    prerequisites: [],
    supportedExerciseTypes: ['keyboard-note-finding', 'sound-to-note'],
    difficultyRange: [1, 3],
    availableAtLaunch: true,
  },
  {
    id: 'keyboard-octave-navigation',
    title: 'Note Names Across Octaves',
    domain: 'note-names-octaves',
    description: 'Locate the same note letter in higher and lower octaves across the keyboard.',
    prerequisites: ['keyboard-black-key-groups'],
    supportedExerciseTypes: ['keyboard-note-finding', 'note-to-sound'],
    difficultyRange: [1, 4],
    availableAtLaunch: true,
  },
  {
    id: 'rh-five-finger-c4',
    title: 'Right-Hand Five-Finger Position',
    domain: 'finger-numbers-posture',
    description: 'Play simple right-hand patterns on C4–G4 using finger numbers 1 through 5.',
    prerequisites: ['keyboard-black-key-groups'],
    supportedExerciseTypes: ['note-sequence-performance'],
    difficultyRange: [1, 3],
    availableAtLaunch: true,
  },
  {
    id: 'lh-five-finger-c3',
    title: 'Left-Hand Five-Finger Anchor',
    domain: 'finger-numbers-posture',
    description: 'Play mirrored left-hand patterns on C3–G3 using finger numbers 5 through 1.',
    prerequisites: ['keyboard-octave-navigation'],
    supportedExerciseTypes: ['note-sequence-performance'],
    difficultyRange: [1, 3],
    availableAtLaunch: true,
  },
  {
    id: 'treble-clef-lines-spaces',
    title: 'Treble-Clef Lines & Spaces',
    domain: 'treble-reading',
    description: 'Recognize written notes on the treble staff (E4–F5) and match them to keys.',
    prerequisites: ['keyboard-black-key-groups'],
    supportedExerciseTypes: ['staff-note-identification', 'simple-sight-reading'],
    difficultyRange: [1, 5],
    availableAtLaunch: true,
  },
  {
    id: 'bass-clef-lines-spaces',
    title: 'Bass-Clef Lines & Spaces',
    domain: 'bass-reading',
    description: 'Recognize written notes on the bass staff (G2–A3) and match them to lower keys.',
    prerequisites: ['keyboard-octave-navigation', 'treble-clef-lines-spaces'],
    supportedExerciseTypes: ['staff-note-identification', 'simple-sight-reading'],
    difficultyRange: [1, 5],
    availableAtLaunch: true,
  },
  {
    id: 'grand-staff-middle-c-bridge',
    title: 'Grand Staff & Middle C Bridge',
    domain: 'grand-staff-reading',
    description: 'Follow melodies smoothly across Middle C between the bass and treble staves.',
    prerequisites: ['treble-clef-lines-spaces', 'bass-clef-lines-spaces'],
    supportedExerciseTypes: ['staff-note-identification', 'hand-coordination', 'simple-sight-reading'],
    difficultyRange: [2, 5],
    availableAtLaunch: true,
  },
  {
    id: 'rhythm-basic-durations',
    title: 'Quarter, Half & Whole-Note Pulse',
    domain: 'note-durations-rests',
    description: 'Count beats steadily in 4/4 time and perform quarter, half, and whole durations.',
    prerequisites: ['rh-five-finger-c4'],
    supportedExerciseTypes: ['rhythm-clap-or-tap', 'rhythm-performance'],
    difficultyRange: [1, 4],
    availableAtLaunch: true,
  },
  {
    id: 'two-hand-parallel-unison',
    title: 'Two Hands in Parallel Unison',
    domain: 'two-hand-coordination',
    description: 'Strike octave note pairs together cleanly with both hands.',
    prerequisites: ['rh-five-finger-c4', 'lh-five-finger-c3'],
    supportedExerciseTypes: ['hand-coordination', 'note-sequence-performance'],
    difficultyRange: [2, 4],
    availableAtLaunch: true,
  },
  {
    id: 'accidentals-sharps-flats',
    title: 'Accidentals: Sharps & Flats',
    domain: 'accidentals',
    description: 'Read and play sharps (♯), flats (♭), and black-key scale tones comfortably.',
    prerequisites: ['keyboard-black-key-groups', 'treble-clef-lines-spaces'],
    supportedExerciseTypes: ['staff-note-identification', 'keyboard-note-finding', 'note-sequence-performance'],
    difficultyRange: [2, 6],
    availableAtLaunch: true,
  },
  {
    id: 'intervals-basic-recognition',
    title: 'Intervals: Steps, Skips & Harmony',
    domain: 'note-names-octaves',
    description: 'Recognize and build melodic and harmonic intervals from unisons and octaves through 7ths and compound intervals.',
    prerequisites: ['treble-clef-lines-spaces', 'rh-five-finger-c4'],
    supportedExerciseTypes: ['interval-identification'],
    difficultyRange: [1, 5],
    availableAtLaunch: true,
  },
  {
    id: 'triads-major-minor-root',
    title: 'Root-Position Major & Minor Triads',
    domain: 'triads-inversions',
    description: 'Build and play three-note major and minor triads using fingers 1, 3, and 5.',
    prerequisites: ['treble-clef-lines-spaces', 'rh-five-finger-c4'],
    supportedExerciseTypes: ['chord-identification', 'note-sequence-performance'],
    difficultyRange: [2, 5],
    availableAtLaunch: false,
  },
  {
    id: 'triad-inversions-voice-leading',
    title: 'Chord Inversions & Voice Leading',
    domain: 'triads-inversions',
    description: 'Move smoothly between root, 1st, and 2nd triad inversions with minimal hand leaps.',
    prerequisites: ['triads-major-minor-root'],
    supportedExerciseTypes: ['chord-identification', 'note-sequence-performance'],
    difficultyRange: [3, 6],
    availableAtLaunch: false,
  },
  {
    id: 'chord-progressions-diatonic',
    title: 'Diatonic Chord Progressions',
    domain: 'chord-progressions',
    description: 'Combine left-hand bass roots with smooth right-hand I–V–vi–IV chord changes.',
    prerequisites: ['triads-major-minor-root', 'lh-five-finger-c3'],
    supportedExerciseTypes: ['hand-coordination', 'chord-identification'],
    difficultyRange: [3, 6],
    availableAtLaunch: false,
  },
  {
    id: 'arpeggio-alberti-patterns',
    title: 'Broken Chords & Alberti Bass',
    domain: 'arpeggios-accompaniment',
    description: 'Play steady broken-chord accompaniment patterns beneath a sustained melody.',
    prerequisites: ['triads-major-minor-root', 'rhythm-basic-durations', 'lh-five-finger-c3'],
    supportedExerciseTypes: ['hand-coordination', 'note-sequence-performance'],
    difficultyRange: [3, 7],
    availableAtLaunch: false,
  },
  {
    id: 'scale-major-crossover',
    title: 'Major Scale Thumb-Under Crossovers',
    domain: 'major-minor-scales',
    description: 'Connect a full octave scale smoothly using thumb-under and finger-3 crossovers.',
    prerequisites: ['rh-five-finger-c4', 'treble-clef-lines-spaces'],
    supportedExerciseTypes: ['scale-practice', 'note-sequence-performance'],
    difficultyRange: [2, 6],
    availableAtLaunch: false,
  },
  {
    id: 'two-hand-melody-accompaniment',
    title: 'Two-Hand Melody & Accompaniment',
    domain: 'two-hand-coordination',
    description: 'Coordinate independent right-hand melodies with left-hand chords or bass motion.',
    prerequisites: ['two-hand-parallel-unison', 'grand-staff-middle-c-bridge', 'rhythm-basic-durations'],
    supportedExerciseTypes: ['hand-coordination', 'simple-sight-reading'],
    difficultyRange: [3, 7],
    availableAtLaunch: true,
  },
  {
    id: 'rhythm-triple-meter-3-4',
    title: '3/4 Waltz Meter & Pulse',
    domain: 'time-signatures-measures',
    description: 'Maintain a three-beat measure pulse with a strong downbeat and light beats 2 and 3.',
    prerequisites: ['rhythm-basic-durations', 'two-hand-melody-accompaniment'],
    supportedExerciseTypes: ['rhythm-performance', 'hand-coordination'],
    difficultyRange: [3, 6],
    availableAtLaunch: false,
  },
  {
    id: 'rhythm-syncopation-dotted',
    title: 'Dotted Rhythms & Off-Beat Syncopation',
    domain: 'rhythm-pulse',
    description: 'Place dotted-quarter and eighth-note off-beats cleanly against a steady pulse.',
    prerequisites: ['rhythm-basic-durations', 'two-hand-melody-accompaniment'],
    supportedExerciseTypes: ['rhythm-clap-or-tap', 'rhythm-performance'],
    difficultyRange: [4, 7],
    availableAtLaunch: false,
  },
  {
    id: 'pedaling-syncopated-legato',
    title: 'Damper Pedaling & Legato Phrasing',
    domain: 'pedaling',
    description: 'Change the sustain pedal cleanly at chord boundaries for connected legato phrases.',
    prerequisites: ['two-hand-melody-accompaniment', 'accidentals-sharps-flats'],
    supportedExerciseTypes: ['hand-coordination'],
    difficultyRange: [4, 7],
    availableAtLaunch: false,
  },
  {
    id: 'scale-harmonic-minor',
    title: 'Harmonic Minor & Leading Tones',
    domain: 'major-minor-scales',
    description: 'Play harmonic minor raised-7th tones and dominant-to-tonic minor cadences.',
    prerequisites: ['scale-major-crossover', 'accidentals-sharps-flats'],
    supportedExerciseTypes: ['scale-practice', 'note-sequence-performance'],
    difficultyRange: [4, 8],
    availableAtLaunch: false,
  },
  {
    id: 'harmony-seventh-chords-jazz',
    title: 'Seventh Chords & ii–V–I Voice Leading',
    domain: 'chord-progressions',
    description: 'Voice four-note seventh chords and guide-tone ii–V–I progressions.',
    prerequisites: ['triad-inversions-voice-leading', 'chord-progressions-diatonic'],
    supportedExerciseTypes: ['chord-identification', 'hand-coordination'],
    difficultyRange: [5, 8],
    availableAtLaunch: false,
  },
  {
    id: 'harmony-blues-scale-groove',
    title: 'Blues Scale & Shuffle Shells',
    domain: 'major-minor-scales',
    description: 'Play blues scale melodies over alternating left-hand fifth/sixth shuffle shells.',
    prerequisites: ['accidentals-sharps-flats', 'rhythm-syncopation-dotted', 'two-hand-melody-accompaniment'],
    supportedExerciseTypes: ['scale-practice', 'hand-coordination'],
    difficultyRange: [5, 8],
    availableAtLaunch: false,
  },
  {
    id: 'two-hand-polyphonic-counterpoint',
    title: 'Two-Part Independent Counterpoint',
    domain: 'two-hand-coordination',
    description: 'Balance two independent melodic lines moving in imitative and contrary motion.',
    prerequisites: ['two-hand-melody-accompaniment', 'grand-staff-middle-c-bridge'],
    supportedExerciseTypes: ['hand-coordination'],
    difficultyRange: [6, 9],
    availableAtLaunch: false,
  },
  {
    id: 'sight-reading-elementary',
    title: 'Elementary Sight-Reading',
    domain: 'sight-reading',
    description: 'Read and perform short previously unseen passages within familiar note and rhythm sets.',
    prerequisites: ['treble-clef-lines-spaces', 'rhythm-basic-durations'],
    supportedExerciseTypes: ['simple-sight-reading'],
    difficultyRange: [2, 6],
    availableAtLaunch: true,
  },
  {
    id: 'melody-imitation-memory',
    title: 'Auditory Melody Imitation',
    domain: 'musical-memory',
    description: 'Listen to a short musical phrase and reproduce its pitches and rhythm from memory.',
    prerequisites: ['keyboard-black-key-groups', 'rh-five-finger-c4'],
    supportedExerciseTypes: ['melody-imitation', 'sound-to-note'],
    difficultyRange: [1, 5],
    availableAtLaunch: true,
  },
];

const SKILL_BY_ID: ReadonlyMap<string, SkillDefinition> = new Map(
  SKILL_CATALOG.map((skill) => [skill.id, skill])
);

export const LESSON_SKILL_MAPPINGS: ReadonlyArray<LessonSkillMapping> = [
  // Level 1
  {
    lessonId: 'lesson-middle-c',
    primarySkillIds: ['keyboard-black-key-groups'],
    supportingSkillIds: ['keyboard-octave-navigation'],
  },
  {
    lessonId: 'lesson-keyboard-octaves',
    primarySkillIds: ['keyboard-octave-navigation'],
    supportingSkillIds: ['keyboard-black-key-groups'],
  },
  {
    lessonId: 'lesson-rh-five-finger',
    primarySkillIds: ['rh-five-finger-c4'],
    supportingSkillIds: ['keyboard-black-key-groups'],
  },
  {
    lessonId: 'lesson-lh-bass',
    primarySkillIds: ['lh-five-finger-c3'],
    supportingSkillIds: ['keyboard-octave-navigation'],
  },
  {
    lessonId: 'lesson-pulse-listening-echo',
    primarySkillIds: ['rhythm-basic-durations'],
    supportingSkillIds: ['melody-imitation-memory'],
  },
  // Level 2
  {
    lessonId: 'lesson-treble-clef',
    primarySkillIds: ['treble-clef-lines-spaces'],
    supportingSkillIds: ['rh-five-finger-c4'],
  },
  {
    lessonId: 'lesson-bass-clef',
    primarySkillIds: ['bass-clef-lines-spaces'],
    supportingSkillIds: ['lh-five-finger-c3'],
  },
  {
    lessonId: 'lesson-grand-staff-bridge',
    primarySkillIds: ['grand-staff-middle-c-bridge'],
    supportingSkillIds: ['treble-clef-lines-spaces', 'bass-clef-lines-spaces'],
  },
  {
    lessonId: 'lesson-rhythm-pulse',
    primarySkillIds: ['rhythm-basic-durations'],
    supportingSkillIds: ['rh-five-finger-c4'],
  },
  {
    lessonId: 'lesson-first-notated-melodies',
    primarySkillIds: ['treble-clef-lines-spaces'],
    supportingSkillIds: ['rhythm-basic-durations', 'rh-five-finger-c4'],
  },
  // Level 3
  {
    lessonId: 'lesson-grand-staff-registers',
    primarySkillIds: ['grand-staff-middle-c-bridge'],
    supportingSkillIds: ['keyboard-octave-navigation'],
  },
  {
    lessonId: 'lesson-rhythm-subdivisions-rests',
    primarySkillIds: ['rhythm-basic-durations'],
    supportingSkillIds: ['rhythm-syncopation-dotted', 'treble-clef-lines-spaces'],
  },
  {
    lessonId: 'lesson-two-hands-unison',
    primarySkillIds: ['two-hand-parallel-unison'],
    supportingSkillIds: ['rh-five-finger-c4', 'lh-five-finger-c3'],
  },
  {
    lessonId: 'lesson-simple-meter',
    primarySkillIds: ['rhythm-basic-durations'],
    supportingSkillIds: ['rhythm-triple-meter-3-4'],
  },
  {
    lessonId: 'lesson-short-two-hand-reading',
    primarySkillIds: ['two-hand-melody-accompaniment'],
    supportingSkillIds: ['sight-reading-elementary', 'grand-staff-middle-c-bridge'],
  },
  // Level 4
  {
    lessonId: 'lesson-intervals-foundations',
    primarySkillIds: ['intervals-basic-recognition'],
    supportingSkillIds: ['treble-clef-lines-spaces', 'keyboard-black-key-groups'],
  },
  {
    lessonId: 'lesson-intervals-by-ear',
    primarySkillIds: ['intervals-basic-recognition'],
    supportingSkillIds: ['melody-imitation-memory'],
  },
  {
    lessonId: 'lesson-accidentals',
    primarySkillIds: ['accidentals-sharps-flats'],
    supportingSkillIds: ['keyboard-black-key-groups', 'treble-clef-lines-spaces'],
  },
  {
    lessonId: 'lesson-motifs-steps-skips',
    primarySkillIds: ['intervals-basic-recognition'],
    supportingSkillIds: ['melody-imitation-memory', 'rh-five-finger-c4'],
  },
  {
    lessonId: 'lesson-interval-sight-reading',
    primarySkillIds: ['sight-reading-elementary'],
    supportingSkillIds: ['intervals-basic-recognition', 'grand-staff-middle-c-bridge'],
  },
  // Level 5
  {
    lessonId: 'lesson-major-scale-formula',
    primarySkillIds: ['scale-major-crossover'],
    supportingSkillIds: ['intervals-basic-recognition'],
  },
  {
    lessonId: 'lesson-major-key-signatures',
    primarySkillIds: ['scale-major-crossover'],
    supportingSkillIds: ['accidentals-sharps-flats', 'treble-clef-lines-spaces'],
  },
  {
    lessonId: 'lesson-major-keys-circle-of-fifths',
    primarySkillIds: ['scale-major-crossover', 'accidentals-sharps-flats'],
    supportingSkillIds: ['intervals-basic-recognition'],
  },
  {
    lessonId: 'lesson-thumb-under',
    primarySkillIds: ['scale-major-crossover'],
    supportingSkillIds: ['rh-five-finger-c4', 'lh-five-finger-c3'],
  },
  {
    lessonId: 'lesson-key-aware-sight-reading',
    primarySkillIds: ['sight-reading-elementary'],
    supportingSkillIds: ['accidentals-sharps-flats', 'scale-major-crossover'],
  },
  // Level 6
  {
    lessonId: 'lesson-triads',
    primarySkillIds: ['triads-major-minor-root'],
    supportingSkillIds: ['intervals-basic-recognition', 'rh-five-finger-c4'],
  },
  {
    lessonId: 'lesson-diminished-augmented-triads',
    primarySkillIds: ['triads-major-minor-root'],
    supportingSkillIds: ['intervals-basic-recognition'],
  },
  {
    lessonId: 'lesson-inversions',
    primarySkillIds: ['triad-inversions-voice-leading'],
    supportingSkillIds: ['triads-major-minor-root'],
  },
  {
    lessonId: 'lesson-harmonic-functions-cadences',
    primarySkillIds: ['chord-progressions-diatonic'],
    supportingSkillIds: ['triads-major-minor-root'],
  },
  {
    lessonId: 'lesson-cadences-i-iv-v-i',
    primarySkillIds: ['chord-progressions-diatonic'],
    supportingSkillIds: ['triad-inversions-voice-leading'],
  },
  // Level 7
  {
    lessonId: 'lesson-syncopation',
    primarySkillIds: ['rhythm-syncopation-dotted'],
    supportingSkillIds: ['rhythm-basic-durations', 'two-hand-melody-accompaniment'],
  },
  {
    lessonId: 'lesson-waltz-feel',
    primarySkillIds: ['rhythm-triple-meter-3-4', 'two-hand-melody-accompaniment'],
    supportingSkillIds: ['triads-major-minor-root'],
  },
  {
    lessonId: 'lesson-pop-progression',
    primarySkillIds: ['chord-progressions-diatonic'],
    supportingSkillIds: ['two-hand-melody-accompaniment'],
  },
  {
    lessonId: 'lesson-alberti-bass',
    primarySkillIds: ['arpeggio-alberti-patterns'],
    supportingSkillIds: ['triads-major-minor-root', 'two-hand-melody-accompaniment'],
  },
  {
    lessonId: 'lesson-accompaniment-texture-choice',
    primarySkillIds: ['two-hand-melody-accompaniment'],
    supportingSkillIds: ['arpeggio-alberti-patterns', 'rhythm-triple-meter-3-4'],
  },
  // Level 8
  {
    lessonId: 'lesson-harmonic-minor',
    primarySkillIds: ['scale-harmonic-minor'],
    supportingSkillIds: ['scale-major-crossover', 'accidentals-sharps-flats'],
  },
  {
    lessonId: 'lesson-minor-keys-relative-major',
    primarySkillIds: ['scale-harmonic-minor'],
    supportingSkillIds: ['accidentals-sharps-flats'],
  },
  {
    lessonId: 'lesson-minor-pentatonic-modes',
    primarySkillIds: ['melody-imitation-memory'],
    supportingSkillIds: ['harmony-blues-scale-groove', 'scale-major-crossover'],
  },
  {
    lessonId: 'lesson-finger-independence-articulation',
    primarySkillIds: ['two-hand-melody-accompaniment'],
    supportingSkillIds: ['arpeggio-alberti-patterns', 'rh-five-finger-c4', 'lh-five-finger-c3'],
  },
  {
    lessonId: 'lesson-phrasing-dynamics-voicing',
    primarySkillIds: ['two-hand-melody-accompaniment'],
    supportingSkillIds: ['triad-inversions-voice-leading'],
  },
  // Level 9
  {
    lessonId: 'lesson-sight-reading-fluency',
    primarySkillIds: ['sight-reading-elementary'],
    supportingSkillIds: ['grand-staff-middle-c-bridge', 'intervals-basic-recognition'],
  },
  {
    lessonId: 'lesson-sight-reading-continuity',
    primarySkillIds: ['sight-reading-elementary'],
    supportingSkillIds: ['rhythm-basic-durations'],
  },
  {
    lessonId: 'lesson-ear-training-audiation',
    primarySkillIds: ['melody-imitation-memory'],
    supportingSkillIds: ['intervals-basic-recognition', 'triads-major-minor-root'],
  },
  {
    lessonId: 'lesson-chord-cadence-listening',
    primarySkillIds: ['triads-major-minor-root'],
    supportingSkillIds: ['chord-progressions-diatonic', 'melody-imitation-memory', 'intervals-basic-recognition'],
  },
  {
    lessonId: 'lesson-repertoire-bridge',
    primarySkillIds: ['sight-reading-elementary'],
    supportingSkillIds: ['two-hand-melody-accompaniment', 'grand-staff-middle-c-bridge'],
  },
  // Level 10
  {
    lessonId: 'lesson-seventh-chords',
    primarySkillIds: ['harmony-seventh-chords-jazz'],
    supportingSkillIds: ['triad-inversions-voice-leading', 'chord-progressions-diatonic'],
  },
  {
    lessonId: 'lesson-ii-v-i-guide-tones',
    primarySkillIds: ['harmony-seventh-chords-jazz'],
    supportingSkillIds: ['chord-progressions-diatonic'],
  },
  {
    lessonId: 'lesson-blues-swing',
    primarySkillIds: ['harmony-blues-scale-groove'],
    supportingSkillIds: ['accidentals-sharps-flats', 'rhythm-syncopation-dotted'],
  },
  {
    lessonId: 'lesson-shuffle-shell-voicings',
    primarySkillIds: ['harmony-blues-scale-groove'],
    supportingSkillIds: ['rhythm-syncopation-dotted'],
  },
  {
    lessonId: 'lesson-style-aware-accompaniment',
    primarySkillIds: ['two-hand-melody-accompaniment'],
    supportingSkillIds: [
      'arpeggio-alberti-patterns',
      'chord-progressions-diatonic',
      'harmony-blues-scale-groove',
    ],
  },
  {
    lessonId: 'lesson-pedaling',
    primarySkillIds: ['pedaling-syncopated-legato'],
    supportingSkillIds: ['accidentals-sharps-flats', 'two-hand-melody-accompaniment'],
  },
  // Level 11
  {
    lessonId: 'lesson-improvisation-motifs',
    primarySkillIds: ['melody-imitation-memory'],
    supportingSkillIds: ['harmony-blues-scale-groove', 'scale-major-crossover'],
  },
  {
    lessonId: 'lesson-motif-variation',
    primarySkillIds: ['melody-imitation-memory'],
    supportingSkillIds: ['intervals-basic-recognition'],
  },
  {
    lessonId: 'lesson-improvising-over-harmony',
    primarySkillIds: ['scale-major-crossover'],
    supportingSkillIds: ['chord-progressions-diatonic', 'melody-imitation-memory'],
  },
  {
    lessonId: 'lesson-accompaniment-arranging',
    primarySkillIds: ['two-hand-melody-accompaniment'],
    supportingSkillIds: ['arpeggio-alberti-patterns', 'chord-progressions-diatonic'],
  },
  {
    lessonId: 'lesson-composition-aba-form',
    primarySkillIds: ['scale-harmonic-minor'],
    supportingSkillIds: ['chord-progressions-diatonic', 'rhythm-basic-durations'],
  },
  // Level 12
  {
    lessonId: 'lesson-musical-analysis-independence',
    primarySkillIds: ['sight-reading-elementary'],
    supportingSkillIds: ['triad-inversions-voice-leading', 'two-hand-melody-accompaniment'],
  },
  {
    lessonId: 'lesson-counterpoint',
    primarySkillIds: ['two-hand-polyphonic-counterpoint'],
    supportingSkillIds: ['two-hand-melody-accompaniment', 'grand-staff-middle-c-bridge'],
  },
  {
    lessonId: 'lesson-independent-repertoire-project',
    primarySkillIds: ['sight-reading-elementary'],
    supportingSkillIds: ['two-hand-melody-accompaniment', 'pedaling-syncopated-legato'],
  },
  {
    lessonId: 'lesson-original-composition-portfolio',
    primarySkillIds: ['melody-imitation-memory'],
    supportingSkillIds: ['chord-progressions-diatonic', 'scale-harmonic-minor'],
  },
  {
    lessonId: 'lesson-final-musicianship-capstone',
    primarySkillIds: ['two-hand-melody-accompaniment'],
    supportingSkillIds: [
      'sight-reading-elementary',
      'two-hand-polyphonic-counterpoint',
      'melody-imitation-memory',
      'chord-progressions-diatonic',
    ],
  },
];

const LESSON_MAPPING_BY_ID: ReadonlyMap<string, LessonSkillMapping> = new Map(
  LESSON_SKILL_MAPPINGS.map((m) => [m.lessonId, m])
);

export function getSkillDefinition(skillId: string): SkillDefinition | undefined {
  return SKILL_BY_ID.get(skillId);
}

export function isKnownSkillId(skillId: string): boolean {
  return SKILL_BY_ID.has(skillId);
}

export function getSkillsByDomain(domain: SkillDomain): SkillDefinition[] {
  return SKILL_CATALOG.filter((s) => s.domain === domain);
}

export function getLessonSkillMapping(lessonId: string): LessonSkillMapping | undefined {
  return LESSON_MAPPING_BY_ID.get(lessonId);
}

export function getLessonsForSkill(
  skillId: string,
  lessons: ReadonlyArray<LessonSummaryMetadata> = LESSON_CURRICULUM_METADATA
): LessonSummaryMetadata[] {
  const matchedIds = new Set(
    LESSON_SKILL_MAPPINGS.filter(
      (m) => m.primarySkillIds.includes(skillId) || m.supportingSkillIds.includes(skillId)
    ).map((m) => m.lessonId)
  );
  return lessons.filter((l) => matchedIds.has(l.id));
}

export function getSkillPrerequisites(skillId: string): SkillDefinition[] {
  const skill = SKILL_BY_ID.get(skillId);
  if (!skill) return [];
  return skill.prerequisites
    .map((pid) => SKILL_BY_ID.get(pid))
    .filter((s): s is SkillDefinition => Boolean(s));
}

export function validateSkillCatalog(
  lessons: ReadonlyArray<{ id: string }> = LESSON_CURRICULUM_METADATA
): SkillCatalogValidationResult {
  const errors: string[] = [];
  const seenSkillIds = new Set<string>();

  for (const skill of SKILL_CATALOG) {
    if (!skill.id.trim()) {
      errors.push('Skill with empty id found.');
      continue;
    }
    if (seenSkillIds.has(skill.id)) {
      errors.push(`Duplicate skill id: "${skill.id}".`);
    }
    seenSkillIds.add(skill.id);

    if (
      !Array.isArray(skill.difficultyRange) ||
      skill.difficultyRange.length !== 2 ||
      skill.difficultyRange[0] < 1 ||
      skill.difficultyRange[0] > skill.difficultyRange[1]
    ) {
      errors.push(`Invalid difficultyRange on skill "${skill.id}".`);
    }

    if (skill.supportedExerciseTypes.length === 0) {
      errors.push(`Skill "${skill.id}" has no supportedExerciseTypes.`);
    }
  }

  for (const skill of SKILL_CATALOG) {
    for (const prereq of skill.prerequisites) {
      if (prereq === skill.id) {
        errors.push(`Skill "${skill.id}" cannot depend on itself.`);
      } else if (!SKILL_BY_ID.has(prereq)) {
        errors.push(`Skill "${skill.id}" references unknown prerequisite "${prereq}".`);
      }
    }
  }

  // DFS cycle check across prerequisite DAG
  const visitState = new Map<string, 'visiting' | 'visited'>();
  const hasCycle = (id: string): boolean => {
    const state = visitState.get(id);
    if (state === 'visiting') return true;
    if (state === 'visited') return false;
    visitState.set(id, 'visiting');
    const skill = SKILL_BY_ID.get(id);
    if (skill) {
      for (const prereq of skill.prerequisites) {
        if (hasCycle(prereq)) return true;
      }
    }
    visitState.set(id, 'visited');
    return false;
  };

  for (const skill of SKILL_CATALOG) {
    if (hasCycle(skill.id)) {
      errors.push(`Circular prerequisite chain detected involving "${skill.id}".`);
      break;
    }
  }

  // Verify every lesson maps to valid skills
  const lessonIds = new Set(lessons.map((l) => l.id));
  for (const lesson of lessons) {
    const mapping = LESSON_MAPPING_BY_ID.get(lesson.id);
    if (!mapping) {
      errors.push(`Lesson "${lesson.id}" is missing from LESSON_SKILL_MAPPINGS.`);
      continue;
    }
    if (mapping.primarySkillIds.length === 0) {
      errors.push(`Lesson "${lesson.id}" must map to at least one primary skill.`);
    }
    for (const sid of [...mapping.primarySkillIds, ...mapping.supportingSkillIds]) {
      if (!SKILL_BY_ID.has(sid)) {
        errors.push(`Lesson "${lesson.id}" references unknown skill "${sid}".`);
      }
    }
  }

  for (const mapping of LESSON_SKILL_MAPPINGS) {
    if (!lessonIds.has(mapping.lessonId)) {
      errors.push(`Mapping references unknown lessonId "${mapping.lessonId}".`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

const VALID_SKILL_STATUSES: ReadonlySet<SkillStatus> = new Set([
  'not-introduced',
  'introduced',
  'learning',
  'needs-review',
  'developing',
  'consistent',
  'fluent',
]);

const VALID_CONFIDENCES: ReadonlySet<SkillConfidence> = new Set(['low', 'medium', 'high']);

const VALID_ERROR_CATEGORIES: ReadonlySet<SkillErrorCategory> = new Set([
  'wrong-pitch',
  'wrong-octave',
  'missed-note',
  'extra-note',
  'wrong-order',
  'early-onset',
  'late-onset',
  'short-duration',
  'long-duration',
  'incomplete-chord',
  'wrong-hand',
  'rhythm-mismatch',
  'timeout',
  'unsupported-input',
]);

export function createEmptySkillEvidence(skillId: string): SkillEvidence {
  return {
    skillId,
    attempts: 0,
    correctAttempts: 0,
    recentAccuracy: null,
    timingStability: null,
    medianResponseMs: null,
    hintRate: null,
    lastPracticedAt: null,
    lastSuccessfulDelayedReviewAt: null,
    exerciseVarietyCount: 0,
    errorCounts: {},
    estimatedStatus: 'not-introduced',
    confidence: 'low',
  };
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function optionalBoundedNumber(val: unknown, min: number, max: number): number | null {
  if (val === null || val === undefined) return null;
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  return Math.max(min, Math.min(max, n));
}

function optionalPositiveTimestamp(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n);
}

/**
 * Safely normalizes stored SkillEvidence, returning null when the skillId is
 * unknown/retired or the record shape is invalid so retired IDs never corrupt state.
 */
export function normalizeSkillEvidence(raw: unknown): SkillEvidence | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.skillId !== 'string') return null;
  const skillId = raw.skillId.trim();
  if (!skillId || !SKILL_BY_ID.has(skillId)) return null;

  const rawAttempts = Number(raw.attempts ?? 0);
  const rawCorrect = Number(raw.correctAttempts ?? 0);
  if (!Number.isFinite(rawAttempts) || !Number.isFinite(rawCorrect)) return null;

  const attempts = Math.max(0, Math.round(rawAttempts));
  const correctAttempts = Math.max(0, Math.min(attempts, Math.round(rawCorrect)));

  const errorCounts: Partial<Record<SkillErrorCategory, number>> = {};
  if (isPlainObject(raw.errorCounts)) {
    for (const [key, countVal] of Object.entries(raw.errorCounts)) {
      if (!VALID_ERROR_CATEGORIES.has(key as SkillErrorCategory)) continue;
      const count = Number(countVal);
      if (Number.isFinite(count) && count > 0) {
        errorCounts[key as SkillErrorCategory] = Math.round(count);
      }
    }
  }

  const estimatedStatus = VALID_SKILL_STATUSES.has(raw.estimatedStatus as SkillStatus)
    ? (raw.estimatedStatus as SkillStatus)
    : attempts > 0
      ? 'learning'
      : 'not-introduced';

  const confidence = VALID_CONFIDENCES.has(raw.confidence as SkillConfidence)
    ? (raw.confidence as SkillConfidence)
    : 'low';

  const rawVariety = Number(raw.exerciseVarietyCount ?? 0);

  let evidenceDimensions = undefined;
  if (isPlainObject(raw.evidenceDimensions)) {
    const acc = optionalBoundedNumber(raw.evidenceDimensions.accuracy, 0, 1);
    const tim = optionalBoundedNumber(raw.evidenceDimensions.timing, 0, 1);
    const div = optionalBoundedNumber(raw.evidenceDimensions.diversity, 0, 1);
    const ses = optionalBoundedNumber(raw.evidenceDimensions.sessionIndependence, 0, 1);
    const ret = optionalBoundedNumber(raw.evidenceDimensions.delayedRetention, 0, 1);
    const trn = optionalBoundedNumber(raw.evidenceDimensions.transfer, 0, 1);
    const conf = optionalBoundedNumber(raw.evidenceDimensions.evidenceConfidence, 0, 1);
    if (
      acc !== null &&
      div !== null &&
      ses !== null &&
      ret !== null &&
      trn !== null &&
      conf !== null
    ) {
      evidenceDimensions = {
        accuracy: acc,
        timing: tim,
        diversity: div,
        sessionIndependence: ses,
        delayedRetention: ret,
        transfer: trn,
        evidenceConfidence: conf,
      };
    }
  }

  const transferCount = optionalBoundedNumber(raw.transferCount, 0, 10000);
  const unfamiliarContextCount = optionalBoundedNumber(raw.unfamiliarContextCount, 0, 10000);
  const legacyInferredTransferCount = optionalBoundedNumber(
    raw.legacyInferredTransferCount,
    0,
    10000
  );
  const transferSchemaVersion = optionalBoundedNumber(raw.transferSchemaVersion, 1, 100);
  const quarantinedEvidenceCount = optionalBoundedNumber(raw.quarantinedEvidenceCount, 0, 10000);
  const quarantineReasons = Array.isArray(raw.quarantineReasons)
    ? raw.quarantineReasons
        .filter((r): r is string => typeof r === 'string' && Boolean(r.trim()))
        .slice(0, 12)
    : undefined;

  const completedTaskModes = Array.isArray(raw.completedTaskModes)
    ? Array.from(
        new Set(
          raw.completedTaskModes
            .filter((m): m is string => typeof m === 'string' && Boolean(m.trim()))
            .map((m) => m.trim().slice(0, 64))
        )
      )
    : undefined;

  let dimensionAccuracy: SkillEvidence['dimensionAccuracy'];
  if (isPlainObject(raw.dimensionAccuracy)) {
    const parsedDims: NonNullable<SkillEvidence['dimensionAccuracy']> = {};
    for (const [dimKey, dimVal] of Object.entries(raw.dimensionAccuracy)) {
      if (!dimKey.trim() || !isPlainObject(dimVal)) continue;
      const dAttempts = optionalBoundedNumber(dimVal.attempts, 0, 100000);
      const dPassed = optionalBoundedNumber(dimVal.passed, 0, 100000);
      const dAvg = optionalBoundedNumber(dimVal.averageScore, 0, 1);
      if (dAttempts !== null && dPassed !== null && dAvg !== null) {
        parsedDims[dimKey.trim().slice(0, 64)] = {
          attempts: Math.round(dAttempts),
          passed: Math.min(Math.round(dAttempts), Math.round(dPassed)),
          averageScore: Math.round(dAvg * 1000) / 1000,
        };
      }
    }
    if (Object.keys(parsedDims).length > 0) {
      dimensionAccuracy = parsedDims;
    }
  }

  const VALID_EVIDENCE_CATEGORIES: ReadonlySet<EvidenceCategory> = new Set([
    'acquisition',
    'retention',
    'transfer',
    'independence',
  ]);
  let evidenceCategoryCounts: SkillEvidence['evidenceCategoryCounts'];
  if (isPlainObject(raw.evidenceCategoryCounts)) {
    const parsedCats: Partial<Record<EvidenceCategory, number>> = {};
    for (const [catKey, catVal] of Object.entries(raw.evidenceCategoryCounts)) {
      if (!VALID_EVIDENCE_CATEGORIES.has(catKey as EvidenceCategory)) continue;
      const cnt = optionalBoundedNumber(catVal, 0, 100000);
      if (cnt !== null && cnt > 0) {
        parsedCats[catKey as EvidenceCategory] = Math.round(cnt);
      }
    }
    if (Object.keys(parsedCats).length > 0) {
      evidenceCategoryCounts = parsedCats;
    }
  }
  const independentCorrectCount = optionalBoundedNumber(raw.independentCorrectCount, 0, 100000);
  const assistedAttemptCount = optionalBoundedNumber(raw.assistedAttemptCount, 0, 100000);
  const distinctItemCount = optionalBoundedNumber(raw.distinctItemCount, 0, 100000);

  return {
    skillId,
    attempts,
    correctAttempts,
    recentAccuracy: optionalBoundedNumber(raw.recentAccuracy, 0, 1),
    timingStability: optionalBoundedNumber(raw.timingStability, 0, 1),
    medianResponseMs: optionalBoundedNumber(raw.medianResponseMs, 0, 60000),
    hintRate: optionalBoundedNumber(raw.hintRate, 0, 1),
    lastPracticedAt: optionalPositiveTimestamp(raw.lastPracticedAt),
    lastSuccessfulDelayedReviewAt: optionalPositiveTimestamp(raw.lastSuccessfulDelayedReviewAt),
    exerciseVarietyCount: Number.isFinite(rawVariety) ? Math.max(0, Math.round(rawVariety)) : 0,
    errorCounts,
    estimatedStatus,
    confidence,
    ...(evidenceDimensions ? { evidenceDimensions } : {}),
    ...(transferCount !== null ? { transferCount: Math.round(transferCount) } : {}),
    ...(unfamiliarContextCount !== null
      ? { unfamiliarContextCount: Math.round(unfamiliarContextCount) }
      : {}),
    ...(legacyInferredTransferCount !== null
      ? { legacyInferredTransferCount: Math.round(legacyInferredTransferCount) }
      : {}),
    ...(transferSchemaVersion !== null
      ? { transferSchemaVersion: Math.round(transferSchemaVersion) }
      : {}),
    ...(quarantinedEvidenceCount !== null
      ? { quarantinedEvidenceCount: Math.round(quarantinedEvidenceCount) }
      : {}),
    ...(quarantineReasons && quarantineReasons.length > 0 ? { quarantineReasons } : {}),
    ...(completedTaskModes && completedTaskModes.length > 0 ? { completedTaskModes } : {}),
    ...(dimensionAccuracy ? { dimensionAccuracy } : {}),
    ...(evidenceCategoryCounts ? { evidenceCategoryCounts } : {}),
    ...(independentCorrectCount !== null
      ? { independentCorrectCount: Math.round(independentCorrectCount) }
      : {}),
    ...(assistedAttemptCount !== null
      ? { assistedAttemptCount: Math.round(assistedAttemptCount) }
      : {}),
    ...(distinctItemCount !== null ? { distinctItemCount: Math.round(distinctItemCount) } : {}),
  };
}

/**
 * Filters and normalizes a map or array of stored SkillEvidence items,
 * gracefully dropping unknown/retired skill IDs while preserving valid progress.
 */
export function sanitizeSkillEvidenceMap(raw: unknown): Record<string, SkillEvidence> {
  const result: Record<string, SkillEvidence> = {};
  const entries = Array.isArray(raw) ? raw : isPlainObject(raw) ? Object.values(raw) : [];

  for (const entry of entries) {
    const normalized = normalizeSkillEvidence(entry);
    if (normalized) {
      result[normalized.skillId] = normalized;
    }
  }
  return result;
}
