import { NoteEvent, Piece, PracticeHandFilter, PracticeMode } from '../types/music';
import type { ExerciseType } from '../learning/skillTypes';
import type {
  CurriculumDomainId,
  CurriculumLevelId,
  LessonAssessmentPolicy,
  LessonDisciplineStyle,
  LessonPedagogicalMetadata,
  LessonRepertoireLink,
  LessonSection,
} from '../learning/curriculumTypes';
import { CURRICULUM_MANIFEST } from './curriculumManifest';
import { LESSON_PEDAGOGICAL_EXTENSIONS } from './lessonExtensions';
import { PHASE11_NEW_LESSONS } from './phase11NewLessons';
import { REDESIGN_NEW_LESSONS } from './redesignNewLessons';

export type LessonTrackId =
  | 'foundations'
  | 'reading'
  | 'harmony'
  | 'technique'
  | 'expression'
  | 'fluency';

export interface LessonConceptCard {
  heading: string;
  body: string;
  cue: string;
  demoNotes?: number[]; // MIDI notes played sequentially or as chord when user clicks "Hear Example"
  demoAsChord?: boolean;
  demoPreferFlats?: boolean;
  demoNoteNames?: string[];
}

export interface Lesson {
  id: string;
  trackId: LessonTrackId;
  trackLabel: string;
  order: number;
  title: string;
  subtitle: string;
  durationMin: number;
  recommendedMode: PracticeMode;
  recommendedHand: PracticeHandFilter;
  concepts: LessonConceptCard[];
  drillGoal: string;
  drillPiece: Piece;
  followUpPieceId?: string;
  followUpSkillId?: string;
  followUpExerciseType?: ExerciseType;
  // Optional Phase 11 pedagogical metadata (backfilled by getNormalizedLesson adapter)
  primaryDomain?: CurriculumDomainId;
  domains?: CurriculumDomainId[];
  levelId?: CurriculumLevelId;
  difficultyBand?: [number, number];
  disciplineStyle?: LessonDisciplineStyle;
  learningObjectives?: string[];
  pedagogicalRationale?: string;
  sections?: LessonSection[];
  assessmentPolicy?: LessonAssessmentPolicy;
  repertoireLinks?: LessonRepertoireLink[];
  outcomeTags?: string[];
  independentTransferNote?: string;
}

export type NormalizedLesson = Lesson & LessonPedagogicalMetadata;

export const LESSON_TRACKS: Array<{
  id: LessonTrackId;
  number: string;
  title: string;
  summary: string;
}> = [
  {
    id: 'foundations',
    number: '01',
    title: 'Keyboard Orientation & First Notes',
    summary: 'Locate Middle C, align finger numbers 1–5, and coordinate both hands comfortably.',
  },
  {
    id: 'reading',
    number: '02',
    title: 'Reading the Grand Staff & Rhythm',
    summary: 'Recognize Treble and Bass clef landmarks on sight and lock in quarter, half, and whole-note pulse.',
  },
  {
    id: 'harmony',
    number: '03',
    title: 'Chords, Progressions & Accompaniment',
    summary: 'Construct major and minor triads, voice the I–V–vi–IV progression, and play flowing Alberti bass.',
  },
  {
    id: 'technique',
    number: '04',
    title: 'Scale Technique & Repertoire Prep',
    summary: 'Master thumb-under crossovers, black-key accidentals, and expressive melody-over-chords balance.',
  },
  {
    id: 'expression',
    number: '05',
    title: 'Inversions, Rhythm & Expression',
    summary: 'Smooth chord inversions, 3/4 waltz pulse, syncopated phrasing, and clean damper pedaling.',
  },
  {
    id: 'fluency',
    number: '06',
    title: 'Minor Modes, Jazz & Counterpoint',
    summary: 'Explore harmonic minor leading tones, 7th-chord shell voicings, blues comping, and Baroque two-part voices.',
  },
];

type TupleNote = [number, number, number, 'right' | 'left', number?, boolean?];

function makeNotes(prefix: string, tuples: TupleNote[]): NoteEvent[] {
  return tuples.map(([midi, startBeat, durationBeats, hand, finger, preferFlats], idx) => ({
    id: `${prefix}-${idx}`,
    midi,
    startBeat,
    durationBeats,
    hand,
    finger,
    velocity: hand === 'right' ? 88 : 78,
    ...(preferFlats !== undefined ? { preferFlats } : {}),
  }));
}

const LEGACY_LESSONS_CURRICULUM: Lesson[] = [
  // TRACK 1: FOUNDATIONS
  {
    id: 'lesson-middle-c',
    trackId: 'foundations',
    trackLabel: '01. Foundations',
    order: 1,
    title: 'Finding Middle C & Five-Finger Position',
    subtitle: 'Anchor your right hand thumb on C4 and build natural curved finger posture.',
    durationMin: 3,
    recommendedMode: 'wait',
    recommendedHand: 'right',
    concepts: [
      {
        heading: 'Spot the Two Black Keys',
        body: 'Piano black keys alternate in groups of two and three. Middle C (C4) sits immediately to the left of the central two-black-key pair.',
        cue: 'C4 is highlighted in blue on the keyboard below.',
        demoNotes: [60],
      },
      {
        heading: 'Finger Numbers 1 through 5',
        body: 'In piano notation, 1 is your thumb and 5 is your pinky. Rest fingers 1–5 gently on C4, D4, E4, F4, and G4 with relaxed wrists.',
        cue: 'Keep knuckles rounded as if holding a small ball.',
        demoNotes: [60, 62, 64, 65, 67],
      },
    ],
    drillGoal: 'Play ascending and descending across C4–G4 using Wait Mode.',
    drillPiece: {
      id: 'drill-middle-c',
      title: 'Lesson 1 Drill: C Position Warm-Up',
      composer: 'Clave Curriculum',
      category: 'etude',
      difficulty: 'Foundational',
      keySignature: 'C Major',
      sharpsOrFlats: 0,
      timeSignature: [4, 4],
      defaultTempo: 72,
      totalBeats: 12,
      description: 'Right-hand five-finger orientation on Middle C.',
      notes: makeNotes('l1', [
        [60, 0, 1, 'right', 1],
        [62, 1, 1, 'right', 2],
        [64, 2, 1, 'right', 3],
        [65, 3, 1, 'right', 4],
        [67, 4, 2, 'right', 5],
        [65, 6, 1, 'right', 4],
        [64, 7, 1, 'right', 3],
        [62, 8, 1, 'right', 2],
        [60, 9, 3, 'right', 1],
      ]),
    },
    followUpPieceId: 'scale-c-major-1',
    followUpSkillId: 'keyboard-black-key-groups',
    followUpExerciseType: 'keyboard-note-finding',
  },
  {
    id: 'lesson-lh-bass',
    trackId: 'foundations',
    trackLabel: '01. Foundations',
    order: 2,
    title: 'Left Hand Bass Anchor (C3–G3)',
    subtitle: 'Mirror your right-hand position one octave lower for left-hand bass notes.',
    durationMin: 3,
    recommendedMode: 'wait',
    recommendedHand: 'left',
    concepts: [
      {
        heading: 'Mirrored Fingering',
        body: 'Your left hand mirrors your right: finger 5 (pinky) rests on C3 while finger 1 (thumb) lands on G3. Follow the falling bars and note labels first—the Bass Clef lesson teaches you how to read this lower staff by sight.',
        cue: 'C3 is one octave left of Middle C.',
        demoNotes: [48, 50, 52, 53, 55],
      },
      {
        heading: 'Balanced Touch Weight',
        body: 'The fourth and fifth fingers are naturally lighter than the thumb. Drop gently from the arm rather than stiffening the wrist.',
        cue: 'Notes below Middle C appear on the lower five-line staff (the Bass Staff).',
        demoNotes: [48, 52, 55, 52, 48],
      },
    ],
    drillGoal: 'Play the left-hand C3–G3 stepping and skipping pattern.',
    drillPiece: {
      id: 'drill-lh-bass',
      title: 'Lesson 2 Drill: Left Hand Anchor',
      composer: 'Clave Curriculum',
      category: 'etude',
      difficulty: 'Foundational',
      keySignature: 'C Major',
      sharpsOrFlats: 0,
      timeSignature: [4, 4],
      defaultTempo: 72,
      totalBeats: 12,
      description: 'Left-hand five-finger stability study on C3–G3.',
      notes: makeNotes('l2', [
        [48, 0, 1, 'left', 5],
        [50, 1, 1, 'left', 4],
        [52, 2, 1, 'left', 3],
        [53, 3, 1, 'left', 2],
        [55, 4, 2, 'left', 1],
        [52, 6, 1, 'left', 3],
        [55, 7, 1, 'left', 1],
        [50, 8, 1, 'left', 4],
        [48, 9, 3, 'left', 5],
      ]),
    },
    followUpSkillId: 'lh-five-finger-c3',
    followUpExerciseType: 'note-sequence-performance',
  },
  {
    id: 'lesson-two-hands-unison',
    trackId: 'foundations',
    trackLabel: '01. Foundations',
    order: 3,
    title: 'Two Hands Together in Parallel Unison',
    subtitle: 'Synchronize left and right hand key strikes simultaneously.',
    durationMin: 4,
    recommendedMode: 'wait',
    recommendedHand: 'both',
    concepts: [
      {
        heading: 'Opposite Fingers, Same Note Names',
        body: 'When playing C in both hands simultaneously, your left pinky (5) and right thumb (1) strike together. Listening for one clean attack trains rhythmic unison.',
        cue: 'Strike both keys at the exact same instant so neither hand lands early.',
        demoNotes: [48, 60],
        demoAsChord: true,
      },
      {
        heading: 'Contrary vs. Parallel Direction',
        body: 'In parallel motion, both hands ascend together. Your right hand shifts from thumb toward pinky while your left hand shifts from pinky toward thumb.',
        cue: 'Pause briefly before each step if needed in Wait Mode.',
        demoNotes: [52, 64],
        demoAsChord: true,
      },
    ],
    drillGoal: 'Strike each octave pair cleanly together from C to G and back.',
    drillPiece: {
      id: 'drill-two-hands',
      title: 'Lesson 3 Drill: Parallel Octaves',
      composer: 'Clave Curriculum',
      category: 'etude',
      difficulty: 'Foundational',
      keySignature: 'C Major',
      sharpsOrFlats: 0,
      timeSignature: [4, 4],
      defaultTempo: 68,
      totalBeats: 12,
      description: 'Simultaneous two-hand coordination drill.',
      notes: makeNotes('l3', [
        [48, 0, 1, 'left', 5], [60, 0, 1, 'right', 1],
        [50, 1, 1, 'left', 4], [62, 1, 1, 'right', 2],
        [52, 2, 1, 'left', 3], [64, 2, 1, 'right', 3],
        [53, 3, 1, 'left', 2], [65, 3, 1, 'right', 4],
        [55, 4, 2, 'left', 1], [67, 4, 2, 'right', 5],
        [53, 6, 1, 'left', 2], [65, 6, 1, 'right', 4],
        [52, 7, 1, 'left', 3], [64, 7, 1, 'right', 3],
        [48, 8, 4, 'left', 5], [60, 8, 4, 'right', 1],
      ]),
    },
    followUpSkillId: 'two-hand-parallel-unison',
    followUpExerciseType: 'note-sequence-performance',
  },

  // TRACK 2: READING & RHYTHM
  {
    id: 'lesson-treble-clef',
    trackId: 'reading',
    trackLabel: '02. Reading & Rhythm',
    order: 4,
    title: 'Treble Clef Lines & Spaces',
    subtitle: 'Read Treble staff intervals directly without guessing note names.',
    durationMin: 4,
    recommendedMode: 'wait',
    recommendedHand: 'right',
    concepts: [
      {
        heading: 'The G-Clef Landmark',
        body: 'The Treble Clef curls around the second line from the bottom—marking G4. From bottom to top, the five lines spell E4 – G4 – B4 – D5 – F5.',
        cue: 'Line-to-line jumps always skip one white key (a musical 3rd).',
        demoNotes: [64, 67, 71, 74, 77],
      },
      {
        heading: 'The Four Spaces (F–A–C–E)',
        body: 'Between the lines sit four spaces: F4, A4, C5, and E5. Because these climb an octave above Middle C, let your hand shift lightly upward instead of stretching stiffly.',
        cue: 'Toggle Labels off anytime in the keyboard bar to challenge yourself.',
        demoNotes: [65, 69, 72, 76],
      },
    ],
    drillGoal: 'Sight-read the ascending Treble lines and spaces.',
    drillPiece: {
      id: 'drill-treble-clef',
      title: 'Lesson 4 Drill: Treble Landmark Sight-Reading',
      composer: 'Clave Curriculum',
      category: 'etude',
      difficulty: 'Foundational',
      keySignature: 'C Major',
      sharpsOrFlats: 0,
      timeSignature: [4, 4],
      defaultTempo: 70,
      totalBeats: 12,
      description: 'Treble clef line-and-space landmark drill.',
      notes: makeNotes('l4', [
        [64, 0, 1, 'right', 1], // E4
        [67, 1, 1, 'right', 2], // G4
        [71, 2, 1, 'right', 4], // B4
        [74, 3, 1, 'right', 5], // D5
        [65, 4, 1, 'right', 1], // F4
        [69, 5, 1, 'right', 2], // A4
        [72, 6, 1, 'right', 4], // C5
        [76, 7, 1, 'right', 5], // E5
        [72, 8, 4, 'right', 3], // C5
      ]),
    },
    followUpSkillId: 'treble-clef-lines-spaces',
    followUpExerciseType: 'staff-note-identification',
  },
  {
    id: 'lesson-bass-clef',
    trackId: 'reading',
    trackLabel: '02. Reading & Rhythm',
    order: 5,
    title: 'Bass Clef & The Grand Staff Bridge',
    subtitle: 'Anchor F3 on the Bass staff and cross Middle C between hands.',
    durationMin: 4,
    recommendedMode: 'wait',
    recommendedHand: 'both',
    concepts: [
      {
        heading: 'The F-Clef Landmark',
        body: 'The two dots of the Bass Clef surround the fourth line from the bottom—F3. The five lines from bottom to top are G2 – B2 – D3 – F3 – A3.',
        cue: 'Space notes from bottom to top spell A2 – C3 – E3 – G3.',
        demoNotes: [43, 47, 50, 53, 57],
      },
      {
        heading: 'Middle C Connects Both Staves',
        body: 'Middle C (C4) sits on a short ledger line right between the Bass and Treble staves, handing melodies seamlessly from left hand to right.',
        cue: 'Follow the hand transition cleanly at bar 2.',
        demoNotes: [48, 52, 55, 60, 64, 67],
      },
    ],
    drillGoal: 'Play the bass triad into the right-hand treble arpeggio across Middle C.',
    drillPiece: {
      id: 'drill-bass-bridge',
      title: 'Lesson 5 Drill: Grand Staff Hand-Off',
      composer: 'Clave Curriculum',
      category: 'etude',
      difficulty: 'Foundational',
      keySignature: 'C Major',
      sharpsOrFlats: 0,
      timeSignature: [4, 4],
      defaultTempo: 72,
      totalBeats: 8,
      description: 'Reading bass-to-treble melodic hand-offs across Middle C.',
      notes: makeNotes('l5', [
        [48, 0, 1, 'left', 5],
        [52, 1, 1, 'left', 3],
        [55, 2, 1, 'left', 2],
        [57, 3, 1, 'left', 1],
        [60, 4, 1, 'right', 1],
        [64, 5, 1, 'right', 2],
        [67, 6, 1, 'right', 3],
        [72, 7, 1, 'right', 5],
      ]),
    },
    followUpSkillId: 'bass-clef-lines-spaces',
    followUpExerciseType: 'staff-note-identification',
  },
  {
    id: 'lesson-rhythm-pulse',
    trackId: 'reading',
    trackLabel: '02. Reading & Rhythm',
    order: 6,
    title: 'Quarter, Half & Whole Note Rhythm',
    subtitle: 'Lock your timing within ±65ms using Tempo Flow mode and the metronome.',
    durationMin: 4,
    recommendedMode: 'flow',
    recommendedHand: 'right',
    concepts: [
      {
        heading: 'Subdividing 4/4 Time',
        body: 'In 4/4 time, every measure holds four quarter-note beats. Filled noteheads last 1 beat, hollow stemmed half notes last 2 beats, and open whole notes ring for 4.',
        cue: 'Listen to the accented downbeat click on Beat 1 of each bar.',
        demoNotes: [60, 62, 64, 65, 67],
      },
      {
        heading: 'Anticipate, Don’t Chase',
        body: 'In Tempo Flow mode, watch the incoming note approach the playhead rather than reacting after it passes. Aim for under ±50 ms timing offset.',
        cue: 'Click "Start Flow" below to practice with live millisecond feedback.',
        demoNotes: [67, 64, 60],
      },
    ],
    drillGoal: 'Complete the 4-measure rhythm study in Tempo Flow mode at 72 BPM.',
    drillPiece: {
      id: 'drill-rhythm-pulse',
      title: 'Lesson 6 Drill: Rhythm & Duration Flow',
      composer: 'Clave Curriculum',
      category: 'etude',
      difficulty: 'Foundational',
      keySignature: 'C Major',
      sharpsOrFlats: 0,
      timeSignature: [4, 4],
      defaultTempo: 72,
      totalBeats: 16,
      description: 'Quarter, half, and whole-note timing precision study.',
      notes: makeNotes('l6', [
        // M1: 4 quarters
        [60, 0, 1, 'right', 1],
        [62, 1, 1, 'right', 2],
        [64, 2, 1, 'right', 3],
        [65, 3, 1, 'right', 4],
        // M2: 2 halves
        [67, 4, 2, 'right', 5],
        [64, 6, 2, 'right', 3],
        // M3: 2 quarters + 1 half
        [65, 8, 1, 'right', 4],
        [62, 9, 1, 'right', 2],
        [64, 10, 2, 'right', 3],
        // M4: 1 whole
        [60, 12, 4, 'right', 1],
      ]),
    },
    followUpSkillId: 'rhythm-basic-durations',
    followUpExerciseType: 'rhythm-clap-or-tap',
  },

  // TRACK 3: CHORDS & HARMONY
  {
    id: 'lesson-triads',
    trackId: 'harmony',
    trackLabel: '03. Chords & Harmony',
    order: 7,
    title: 'Building Major & Minor Triads',
    subtitle: 'Play three-note chords simultaneously using fingers 1, 3, and 5.',
    durationMin: 4,
    recommendedMode: 'wait',
    recommendedHand: 'right',
    concepts: [
      {
        heading: 'Major Triad Shape (4 + 3 Semitones)',
        body: 'A Major triad stacks a Root, a Major 3rd (+4 semitones), and a Perfect 5th (+7 semitones). C Major is C4–E4–G4 using fingers 1–3–5.',
        cue: 'Skip every other white key in C Major: C, (D), E, (F), G.',
        demoNotes: [60, 64, 67],
        demoAsChord: true,
      },
      {
        heading: 'Minor Triad Mood (3 + 4 Semitones)',
        body: 'Lowering the middle note by one semitone creates a Minor triad. A Minor (A4–C5–E5) and D Minor (D4–F4–A4) use the exact same 1–3–5 hand shape.',
        cue: 'Press all three keys cleanly together so Wait Mode advances.',
        demoNotes: [69, 72, 76],
        demoAsChord: true,
      },
    ],
    drillGoal: 'Play C Major, F Major, G Major, and A Minor block triads.',
    drillPiece: {
      id: 'drill-triads',
      title: 'Lesson 7 Drill: Diatonic Block Triads',
      composer: 'Clave Curriculum',
      category: 'etude',
      difficulty: 'Foundational',
      keySignature: 'C Major',
      sharpsOrFlats: 0,
      timeSignature: [4, 4],
      defaultTempo: 70,
      totalBeats: 12,
      description: 'Root-position triad chord shape drill.',
      notes: makeNotes('l7', [
        // C major
        [60, 0, 2, 'right', 1], [64, 0, 2, 'right', 3], [67, 0, 2, 'right', 5],
        // F major
        [65, 2, 2, 'right', 1], [69, 2, 2, 'right', 3], [72, 2, 2, 'right', 5],
        // G major
        [67, 4, 2, 'right', 1], [71, 4, 2, 'right', 3], [74, 4, 2, 'right', 5],
        // Am
        [69, 6, 2, 'right', 1], [72, 6, 2, 'right', 3], [76, 6, 2, 'right', 5],
        // Return C major
        [60, 8, 4, 'right', 1], [64, 8, 4, 'right', 3], [67, 8, 4, 'right', 5],
      ]),
    },
    followUpSkillId: 'triads-major-minor-root',
    followUpExerciseType: 'chord-identification',
  },
  {
    id: 'lesson-pop-progression',
    trackId: 'harmony',
    trackLabel: '03. Chords & Harmony',
    order: 8,
    title: 'The Classic I–V–vi–IV Progression',
    subtitle: 'Pair left-hand bass roots with smooth right-hand chord voicings.',
    durationMin: 5,
    recommendedMode: 'wait',
    recommendedHand: 'both',
    concepts: [
      {
        heading: 'Harmonic Anchor in the Bass',
        body: 'Roman numerals label chords by scale step: in C Major, I = C Major, V = G Major, vi = A Minor (lowercase means minor), and IV = F Major. Your left hand plays the deep single bass root while your right hand supplies warm harmony.',
        cue: 'Keep your left hand relaxed as it steps from C3 down to G2.',
        demoNotes: [48, 60, 64, 67],
        demoAsChord: true,
      },
      {
        heading: 'Voice Leading Efficiency',
        body: 'Notice how C Major (C–E–G) shares E and G with A Minor (C–E–A) and C with F Major (C–F–A). Minimal finger movement makes transitions effortless.',
        cue: 'Practice slowly in Wait Mode, then switch to Tempo Flow at 76 BPM.',
        demoNotes: [45, 60, 64, 69],
        demoAsChord: true,
      },
    ],
    drillGoal: 'Play the four-bar I–V–vi–IV chord progression with both hands.',
    drillPiece: {
      id: 'drill-pop-prog',
      title: 'Lesson 8 Drill: I–V–vi–IV Accompaniment',
      composer: 'Clave Curriculum',
      category: 'etude',
      difficulty: 'Intermediate',
      keySignature: 'C Major',
      sharpsOrFlats: 0,
      timeSignature: [4, 4],
      defaultTempo: 76,
      totalBeats: 16,
      description: 'Two-hand chord accompaniment with smooth inversions.',
      notes: makeNotes('l8', [
        // Bar 1: C / C-E-G
        [48, 0, 4, 'left', 1],
        [60, 0, 2, 'right', 1], [64, 0, 2, 'right', 3], [67, 0, 2, 'right', 5],
        [60, 2, 2, 'right', 1], [64, 2, 2, 'right', 3], [67, 2, 2, 'right', 5],
        // Bar 2: G / B-D-G
        [43, 4, 4, 'left', 5],
        [59, 4, 2, 'right', 1], [62, 4, 2, 'right', 2], [67, 4, 2, 'right', 5],
        [59, 6, 2, 'right', 1], [62, 6, 2, 'right', 2], [67, 6, 2, 'right', 5],
        // Bar 3: Am / C-E-A
        [45, 8, 4, 'left', 4],
        [60, 8, 2, 'right', 1], [64, 8, 2, 'right', 3], [69, 8, 2, 'right', 5],
        [60, 10, 2, 'right', 1], [64, 10, 2, 'right', 3], [69, 10, 2, 'right', 5],
        // Bar 4: F / C-F-A
        [41, 12, 4, 'left', 5],
        [60, 12, 2, 'right', 1], [65, 12, 2, 'right', 3], [69, 12, 2, 'right', 5],
        [60, 14, 2, 'right', 1], [65, 14, 2, 'right', 3], [69, 14, 2, 'right', 5],
      ]),
    },
    followUpPieceId: 'satie-gymnopedie-1',
  },
  {
    id: 'lesson-alberti-bass',
    trackId: 'harmony',
    trackLabel: '03. Chords & Harmony',
    order: 9,
    title: 'Alberti Bass & Broken Chords',
    subtitle: 'Turn static left-hand chords into flowing Classical accompaniment.',
    durationMin: 5,
    recommendedMode: 'wait',
    recommendedHand: 'both',
    concepts: [
      {
        heading: 'Low – High – Middle – High',
        body: 'Mozart and Beethoven popularized breaking a C-E-G triad into steady eighth notes: C – G – E – G (fingers 5 – 1 – 3 – 1).',
        cue: 'Roll gently with a slight wrist rotation rather than poking stiff fingers.',
        demoNotes: [48, 55, 52, 55, 48, 55, 52, 55],
      },
      {
        heading: 'Keeping the Melody Singing',
        body: 'Play the left-hand Alberti pattern lightly while letting the right-hand half notes ring clearly above it.',
        cue: 'Try practicing Left Hand alone first with the LH toggle.',
        demoNotes: [48, 72],
        demoAsChord: true,
      },
    ],
    drillGoal: 'Coordinate steady Alberti eighth notes against a sustained melody.',
    drillPiece: {
      id: 'drill-alberti',
      title: 'Lesson 9 Drill: Classical Alberti Pattern',
      composer: 'Clave Curriculum',
      category: 'etude',
      difficulty: 'Intermediate',
      keySignature: 'C Major',
      sharpsOrFlats: 0,
      timeSignature: [4, 4],
      defaultTempo: 76,
      totalBeats: 8,
      description: 'Preparation for Mozart Sonata K. 545.',
      notes: makeNotes('l9', [
        // Bar 1: C major Alberti + E4 / G4 melody
        [48, 0, 0.5, 'left', 5], [55, 0.5, 0.5, 'left', 1], [52, 1, 0.5, 'left', 3], [55, 1.5, 0.5, 'left', 1],
        [48, 2, 0.5, 'left', 5], [55, 2.5, 0.5, 'left', 1], [52, 3, 0.5, 'left', 3], [55, 3.5, 0.5, 'left', 1],
        [64, 0, 2, 'right', 1], [67, 2, 2, 'right', 3],
        // Bar 2: G7/B broken accompaniment (B2-G3-D3-G3) + F4 / D4 -> E4
        [47, 4, 0.5, 'left', 5], [55, 4.5, 0.5, 'left', 1], [50, 5, 0.5, 'left', 3], [55, 5.5, 0.5, 'left', 1],
        [48, 6, 2, 'left', 5],
        [65, 4, 1, 'right', 2], [62, 5, 1, 'right', 1], [64, 6, 2, 'right', 2],
      ]),
    },
    followUpPieceId: 'mozart-k545',
  },

  // TRACK 4: SCALE TECHNIQUE & REPERTOIRE PREP
  {
    id: 'lesson-thumb-under',
    trackId: 'technique',
    trackLabel: '04. Technique & Repertoire',
    order: 10,
    title: 'The Thumb-Under Scale Crossover',
    subtitle: 'Connect a full octave smoothly by tucking finger 1 under finger 3.',
    durationMin: 5,
    recommendedMode: 'wait',
    recommendedHand: 'right',
    concepts: [
      {
        heading: 'The 1–2–3 | 1–2–3–4–5 Grouping',
        body: 'To play all eight notes of C Major with only five fingers, play C–D–E with 1–2–3, then smoothly pass your thumb (1) underneath to F4.',
        cue: 'Begin moving your thumb toward F4 as soon as finger 2 plays D4.',
        demoNotes: [60, 62, 64, 65, 67, 69, 71, 72],
      },
      {
        heading: 'Descending Finger 3 Crossover',
        body: 'Coming back down from C5, play 5–4–3–2–1 down to F4, then cross finger 3 smoothly over the thumb onto E4.',
        cue: 'Watch the finger numbers directly beneath the Treble notes.',
        demoNotes: [72, 71, 69, 67, 65, 64, 62, 60],
      },
    ],
    drillGoal: 'Execute the full ascending and descending C Major octave scale.',
    drillPiece: {
      id: 'drill-thumb-under',
      title: 'Lesson 10 Drill: C Major Crossover Scale',
      composer: 'Clave Curriculum',
      category: 'scale',
      difficulty: 'Intermediate',
      keySignature: 'C Major',
      sharpsOrFlats: 0,
      timeSignature: [4, 4],
      defaultTempo: 76,
      totalBeats: 8,
      description: 'Smooth thumb-under and finger-3 crossover mechanics.',
      notes: makeNotes('l10', [
        [60, 0, 0.5, 'right', 1], [62, 0.5, 0.5, 'right', 2], [64, 1, 0.5, 'right', 3],
        [65, 1.5, 0.5, 'right', 1], [67, 2, 0.5, 'right', 2], [69, 2.5, 0.5, 'right', 3],
        [71, 3, 0.5, 'right', 4], [72, 3.5, 0.5, 'right', 5],
        [71, 4, 0.5, 'right', 4], [69, 4.5, 0.5, 'right', 3], [67, 5, 0.5, 'right', 2],
        [65, 5.5, 0.5, 'right', 1], [64, 6, 0.5, 'right', 3], [62, 6.5, 0.5, 'right', 2],
        [60, 7, 1, 'right', 1],
      ]),
    },
    followUpPieceId: 'scale-c-major-2',
    followUpSkillId: 'scale-major-crossover',
    followUpExerciseType: 'scale-practice',
  },
  {
    id: 'lesson-accidentals',
    trackId: 'technique',
    trackLabel: '04. Technique & Repertoire',
    order: 11,
    title: 'Accidentals: Sharps (♯) & Flats (♭)',
    subtitle: 'Move into black-key territory cleanly without twisting your wrist.',
    durationMin: 4,
    recommendedMode: 'wait',
    recommendedHand: 'right',
    concepts: [
      {
        heading: 'Sharps Raise, Flats Lower',
        body: 'A sharp (♯) raises a pitch by one semitone to the right (such as F♯4 in G Major). A flat (♭) lowers a pitch by one semitone to the left (B♭4 in F Major).',
        cue: 'Shift your whole hand slightly deeper into the keys when black keys appear.',
        demoNotes: [67, 66, 67, 71, 74],
      },
      {
        heading: 'Avoid Twisting on F♯ and B♭',
        body: 'Because black keys sit further back, sliding your entire hand forward keeps fingers 3 and 4 relaxed instead of straining sideways.',
        cue: 'Look ahead for ♯ and ♭ symbols before each note.',
        demoNotes: [65, 67, 69, 70, 72],
        demoPreferFlats: true,
      },
    ],
    drillGoal: 'Play the G Major sharp (F♯4) and F Major flat (B♭4) accidental patterns.',
    drillPiece: {
      id: 'drill-accidentals',
      title: 'Lesson 11 Drill: Sharp & Flat Navigation',
      composer: 'Clave Curriculum',
      category: 'etude',
      difficulty: 'Intermediate',
      keySignature: 'G / F Major',
      sharpsOrFlats: 0,
      timeSignature: [4, 4],
      defaultTempo: 74,
      totalBeats: 12,
      description: 'Navigating F♯4 and B♭4 seamlessly.',
      notes: makeNotes('l11', [
        // G major phrase with F#4 leading tone
        [67, 0, 1, 'right', 2],
        [66, 1, 1, 'right', 1, false], // F#4
        [67, 2, 1, 'right', 2],
        [71, 3, 1, 'right', 4],
        [74, 4, 1, 'right', 5],
        // F major pentachord with Bb4 resolving to F4
        [65, 5, 1, 'right', 1],
        [67, 6, 1, 'right', 2],
        [69, 7, 1, 'right', 3],
        [70, 8, 1, 'right', 4, true], // Bb4
        [69, 9, 1, 'right', 3],
        [65, 10, 2, 'right', 1],
      ]),
    },
    followUpPieceId: 'scale-g-major',
    followUpSkillId: 'accidentals-sharps-flats',
    followUpExerciseType: 'staff-note-identification',
  },
  {
    id: 'lesson-repertoire-bridge',
    trackId: 'technique',
    trackLabel: '04. Technique & Repertoire',
    order: 12,
    title: 'Repertoire Prep: Broken-Chord Voicing',
    subtitle: 'Bring together left-hand anchor bass and right-hand arpeggios for Bach & Beethoven.',
    durationMin: 5,
    recommendedMode: 'flow',
    recommendedHand: 'both',
    concepts: [
      {
        heading: 'Shape the Top Note',
        body: 'In arpeggiated repertoire like Bach’s Prelude in C Major, hold the left-hand bass gently while letting the upper right-hand melody notes speak cleanly.',
        cue: 'Hold the Sustain pedal (or Spacebar) smoothly across each harmony.',
        demoNotes: [48, 52, 55, 60, 64, 55, 60, 64],
      },
      {
        heading: 'Ready for Full Pieces',
        body: 'Once you finish this cadence cleanly, head straight into Bach’s BWV 846, Beethoven’s Für Elise, or Chopin’s Op. 28 No. 4 in the Repertoire Library.',
        cue: 'Try Wait Mode first, then test yourself in Tempo Flow at 72 BPM.',
        demoNotes: [47, 50, 55, 59, 65],
      },
    ],
    drillGoal: 'Play the two-bar Bach-style broken-chord cadence cleanly.',
    drillPiece: {
      id: 'drill-rep-bridge',
      title: 'Lesson 12 Drill: Broken-Chord Voicing Prep',
      composer: 'Clave Curriculum',
      category: 'composition',
      difficulty: 'Intermediate',
      keySignature: 'C Major',
      sharpsOrFlats: 0,
      timeSignature: [4, 4],
      defaultTempo: 72,
      totalBeats: 8,
      description: 'Direct preparation for Bach Prelude BWV 846.',
      notes: makeNotes('l12', [
        // Measure 1: C major broken chord
        [48, 0, 2, 'left', 5], [52, 0.25, 1.75, 'left', 2],
        [55, 0.5, 0.25, 'right', 1], [60, 0.75, 0.25, 'right', 3], [64, 1, 0.25, 'right', 5],
        [55, 1.25, 0.25, 'right', 1], [60, 1.5, 0.25, 'right', 3], [64, 1.75, 0.25, 'right', 5],
        [48, 2, 2, 'left', 5], [52, 2.25, 1.75, 'left', 2],
        [55, 2.5, 0.25, 'right', 1], [60, 2.75, 0.25, 'right', 3], [64, 3, 0.25, 'right', 5],
        [55, 3.25, 0.25, 'right', 1], [60, 3.5, 0.25, 'right', 3], [64, 3.75, 0.25, 'right', 5],
        // Measure 2: G7/B resolving to C
        [47, 4, 2, 'left', 5], [50, 4.25, 1.75, 'left', 3],
        [55, 4.5, 0.25, 'right', 1], [59, 4.75, 0.25, 'right', 2], [65, 5, 0.25, 'right', 5],
        [55, 5.25, 0.25, 'right', 1], [59, 5.5, 0.25, 'right', 2], [65, 5.75, 0.25, 'right', 5],
        [48, 6, 2, 'left', 5], [60, 6, 2, 'right', 1], [64, 6, 2, 'right', 3], [67, 6, 2, 'right', 5],
      ]),
    },
    followUpPieceId: 'bach-prelude-c',
    followUpSkillId: 'grand-staff-middle-c-bridge',
    followUpExerciseType: 'staff-note-identification',
  },

  // TRACK 5: INVERSIONS, RHYTHM & EXPRESSION
  {
    id: 'lesson-inversions',
    trackId: 'expression',
    trackLabel: '05. Inversions & Expression',
    order: 13,
    title: 'Chord Inversions: Root, 1st & 2nd Position',
    subtitle: 'Re-order chord tones so your hand glides smoothly without wide leaps.',
    durationMin: 4,
    recommendedMode: 'wait',
    recommendedHand: 'right',
    concepts: [
      {
        heading: 'Three Shapes for One Triad',
        body: 'C Major (C–E–G) remains C Major when flipped into 1st Inversion (E–G–C, fingers 1–2–5) or 2nd Inversion (G–C–E, fingers 1–3–5). Notice which interval spans a 4th.',
        cue: 'Listen to the top melody note climb from G4 → C5 → E5.',
        demoNotes: [60, 64, 67, 64, 67, 72, 67, 72, 76],
      },
      {
        heading: 'Nearest-Finger Voice Leading',
        body: 'Instead of jumping from C4–E4–G4 up to F4–A4–C5, keep C4 on your thumb and shift only fingers 3 and 5 up one key to F4–A4 (2nd inversion F/C), then step down to a 3-note G7/B (B3–F4–G4, omitting the 5th D).',
        cue: 'Anchor your thumb on C4 while fingers 3 and 5 pivot smoothly.',
        demoNotes: [60, 65, 69],
        demoAsChord: true,
      },
    ],
    drillGoal: 'Cycle through C root, 1st/2nd inversions, and the anchored C–F/C–G7/B cadence.',
    drillPiece: {
      id: 'drill-inversions',
      title: 'Lesson 13 Drill: C Major Inversions & Cadence',
      composer: 'Clave Curriculum',
      category: 'etude',
      difficulty: 'Intermediate',
      keySignature: 'C Major',
      sharpsOrFlats: 0,
      timeSignature: [4, 4],
      defaultTempo: 68,
      totalBeats: 16,
      description: 'Right-hand triad inversions and minimal-motion voice leading.',
      notes: makeNotes('l13', [
        // C root
        [60, 0, 2, 'right', 1], [64, 0, 2, 'right', 3], [67, 0, 2, 'right', 5],
        // C 1st inv (E-G-C)
        [64, 2, 2, 'right', 1], [67, 2, 2, 'right', 2], [72, 2, 2, 'right', 5],
        // C 2nd inv (G-C-E)
        [67, 4, 2, 'right', 1], [72, 4, 2, 'right', 3], [76, 4, 2, 'right', 5],
        // Return C 1st inv
        [64, 6, 2, 'right', 1], [67, 6, 2, 'right', 2], [72, 6, 2, 'right', 5],
        // Voice-leading cadence: C -> F/C -> G7/B (3-note shell: B-F-G) -> C
        [60, 8, 2, 'right', 1], [64, 8, 2, 'right', 3], [67, 8, 2, 'right', 5],
        [60, 10, 2, 'right', 1], [65, 10, 2, 'right', 3], [69, 10, 2, 'right', 5],
        [59, 12, 2, 'right', 1], [65, 12, 2, 'right', 4], [67, 12, 2, 'right', 5],
        [60, 14, 2, 'right', 1], [64, 14, 2, 'right', 3], [67, 14, 2, 'right', 5],
      ]),
    },
    followUpSkillId: 'triad-inversions-voice-leading',
    followUpExerciseType: 'chord-identification',
  },
  {
    id: 'lesson-waltz-feel',
    trackId: 'expression',
    trackLabel: '05. Inversions & Expression',
    order: 14,
    title: '3/4 Waltz Pulse & Bass-Chord Jumps',
    subtitle: 'Master the classic low-bass, mid-chord waltz sway in 3/4 time.',
    durationMin: 5,
    recommendedMode: 'wait',
    recommendedHand: 'both',
    concepts: [
      {
        heading: 'One Strong Downbeat, Two Light Echoes',
        body: 'In 3/4 waltz meter, count ONE–two–three. Beat 1 lands on a deep left-hand root while beats 2 and 3 answer lightly with a two-note chord higher up.',
        cue: 'Keep beats 2 and 3 crisp and delicate so the dance feels buoyant.',
        demoNotes: [48, 60, 64, 60, 64],
      },
      {
        heading: 'Preparing the Left-Hand Leap',
        body: 'As soon as your left hand strikes Beat 1, shift your wrist smoothly toward the chord position instead of waiting until Beat 2 arrives.',
        cue: 'Look at the Beat Sheet tab if you want to inspect the bar-by-bar bass/chord split.',
        demoNotes: [43, 59, 62, 59, 62],
      },
    ],
    drillGoal: 'Play the 4-measure 3/4 waltz study coordinating LH bass-chords with RH melody.',
    drillPiece: {
      id: 'drill-waltz',
      title: 'Lesson 14 Drill: Graceful 3/4 Waltz',
      composer: 'Clave Curriculum',
      category: 'etude',
      difficulty: 'Intermediate',
      keySignature: 'C Major',
      sharpsOrFlats: 0,
      timeSignature: [3, 4],
      defaultTempo: 88,
      totalBeats: 12,
      description: 'Three-quarter time waltz bass leaps paired with singing RH thirds.',
      notes: makeNotes('l14', [
        // Bar 1: C
        [48, 0, 1, 'left', 5],
        [52, 1, 0.8, 'left', 3], [55, 1, 0.8, 'left', 1],
        [52, 2, 0.8, 'left', 3], [55, 2, 0.8, 'left', 1],
        [64, 0, 2, 'right', 1], [67, 2, 1, 'right', 3],
        // Bar 2: F
        [41, 3, 1, 'left', 5],
        [53, 4, 0.8, 'left', 2], [57, 4, 0.8, 'left', 1],
        [53, 5, 0.8, 'left', 2], [57, 5, 0.8, 'left', 1],
        [69, 3, 2, 'right', 4], [65, 5, 1, 'right', 2],
        // Bar 3: G7
        [43, 6, 1, 'left', 5],
        [53, 7, 0.8, 'left', 3], [55, 7, 0.8, 'left', 1],
        [53, 8, 0.8, 'left', 3], [55, 8, 0.8, 'left', 1],
        [67, 6, 1, 'right', 3], [65, 7, 1, 'right', 2], [62, 8, 1, 'right', 1],
        // Bar 4: C resolution
        [48, 9, 3, 'left', 5],
        [64, 9, 3, 'right', 2], [60, 9, 3, 'right', 1],
      ]),
    },
    followUpPieceId: 'satie-gymnopedie-1',
    followUpSkillId: 'rhythm-triple-meter-3-4',
    followUpExerciseType: 'rhythm-performance',
  },
  {
    id: 'lesson-syncopation',
    trackId: 'expression',
    trackLabel: '05. Inversions & Expression',
    order: 15,
    title: 'Eighth-Note Syncopation & Dotted Feel',
    subtitle: 'Place melodic accents between steady quarter-note beats.',
    durationMin: 4,
    recommendedMode: 'flow',
    recommendedHand: 'both',
    concepts: [
      {
        heading: 'The Dotted-Quarter Syncopation',
        body: 'A dotted quarter note holds for 1.5 beats, pushing the next melody note onto the off-beat ("and" of Beat 2). Subdivide silently: "1-and-2-AND-3-and-4".',
        cue: 'Let your left hand act like a metronome on Beats 1, 2, 3, and 4.',
        demoNotes: [60, 64, 67, 65, 64],
      },
      {
        heading: 'Hand Independence Against Steady Pulse',
        body: 'When one hand plays off-beats while the other plays downbeats, keep your shoulders loose and tap the steady quarter-note pulse mentally.',
        cue: 'Try RH alone once, then add the steady LH roots.',
        demoNotes: [48, 64, 67, 69],
      },
    ],
    drillGoal: 'Lock in dotted-quarter syncopations over a steady walking bass in Tempo Flow.',
    drillPiece: {
      id: 'drill-syncopation',
      title: 'Lesson 15 Drill: Syncopated Groove',
      composer: 'Clave Curriculum',
      category: 'etude',
      difficulty: 'Intermediate',
      keySignature: 'C Major',
      sharpsOrFlats: 0,
      timeSignature: [4, 4],
      defaultTempo: 78,
      totalBeats: 16,
      description: 'Dotted-quarter and off-beat eighth syncopation over steady quarter bass.',
      notes: makeNotes('l15', [
        // M1
        [48, 0, 1, 'left', 5], [52, 1, 1, 'left', 3], [55, 2, 1, 'left', 1], [52, 3, 1, 'left', 3],
        [64, 0, 1.5, 'right', 1], [67, 1.5, 1, 'right', 3], [69, 2.5, 1.5, 'right', 4],
        // M2
        [45, 4, 1, 'left', 5], [48, 5, 1, 'left', 3], [52, 6, 1, 'left', 1], [48, 7, 1, 'left', 3],
        [67, 4, 1.5, 'right', 3], [64, 5.5, 1, 'right', 1], [67, 6.5, 1.5, 'right', 3],
        // M3
        [41, 8, 1, 'left', 5], [45, 9, 1, 'left', 3], [48, 10, 1, 'left', 1], [43, 11, 1, 'left', 4],
        [69, 8, 1.5, 'right', 4], [72, 9.5, 1, 'right', 5], [71, 10.5, 1.5, 'right', 4],
        // M4
        [48, 12, 4, 'left', 5],
        [72, 12, 4, 'right', 5],
      ]),
    },
    followUpSkillId: 'rhythm-syncopation-dotted',
    followUpExerciseType: 'rhythm-clap-or-tap',
  },
  {
    id: 'lesson-pedaling',
    trackId: 'expression',
    trackLabel: '05. Inversions & Expression',
    order: 16,
    title: 'Pedaling & Connected Legato Phrasing',
    subtitle: 'Blend warm harmonies in F Major using clean damper-pedal changes.',
    durationMin: 4,
    recommendedMode: 'wait',
    recommendedHand: 'both',
    concepts: [
      {
        heading: 'Syncopated Pedal Technique',
        body: 'Engage sustain slightly after playing a new harmony, then clear and re-engage right as the next chord strikes so sounds never blur together.',
        cue: 'On computer keyboard, press Spacebar to toggle Sustain at each barline (or use MIDI pedal CC64).',
        demoNotes: [41, 48, 53, 69, 72],
      },
      {
        heading: 'F Major Key Signature (One Flat: B♭)',
        body: 'In F Major, every B automatically becomes B♭. Watch the single flat symbol on the staff rail beside the clefs.',
        cue: 'Spot the B♭ on Beat 3 of Bar 2.',
        demoNotes: [65, 67, 69, 70, 72],
      },
    ],
    drillGoal: 'Play the lyrical F Major broken-bass phrase with smooth legato connection.',
    drillPiece: {
      id: 'drill-legato-f',
      title: 'Lesson 16 Drill: F Major Cantabile',
      composer: 'Clave Curriculum',
      category: 'composition',
      difficulty: 'Intermediate',
      keySignature: 'F Major',
      sharpsOrFlats: -1,
      timeSignature: [4, 4],
      defaultTempo: 68,
      totalBeats: 16,
      description: 'Expressive F Major legato melody over sustained fifths.',
      notes: makeNotes('l16', [
        // Bar 1: F major
        [41, 0, 2, 'left', 5], [48, 0.5, 1.5, 'left', 2], [53, 1, 3, 'left', 1],
        [69, 0, 1.5, 'right', 3], [70, 1.5, 0.5, 'right', 4], [72, 2, 2, 'right', 5],
        // Bar 2: Bb/F -> F
        [46, 4, 2, 'left', 4], [53, 4.5, 3.5, 'left', 1],
        [70, 4, 1, 'right', 4], [69, 5, 1, 'right', 3], [67, 6, 2, 'right', 2],
        // Bar 3: C7
        [48, 8, 2, 'left', 5], [52, 8.5, 1.5, 'left', 3], [58, 9, 3, 'left', 1],
        [67, 8, 1, 'right', 2], [70, 9, 1, 'right', 4], [69, 10, 1, 'right', 3], [67, 11, 1, 'right', 2],
        // Bar 4: F resolution
        [41, 12, 4, 'left', 5], [53, 12, 4, 'left', 1],
        [65, 12, 4, 'right', 1], [69, 12, 4, 'right', 3],
      ]),
    },
    followUpPieceId: 'scale-f-major',
  },

  // TRACK 6: MINOR MODES, JAZZ & COUNTERPOINT
  {
    id: 'lesson-harmonic-minor',
    trackId: 'fluency',
    trackLabel: '06. Modes, Jazz & Counterpoint',
    order: 17,
    title: 'Harmonic Minor & Leading-Tone Pull',
    subtitle: 'Raise the 7th degree (G♯) to unlock Classical minor drama.',
    durationMin: 4,
    recommendedMode: 'wait',
    recommendedHand: 'both',
    concepts: [
      {
        heading: 'The Raised 7th Degree (G♯)',
        body: 'Natural A Minor uses all white keys, but raising G to G♯ creates an intense half-step pull back to A—essential in Bach, Mozart, and Beethoven.',
        cue: 'Notice the wider 3-semitone step between F and G♯.',
        demoNotes: [69, 71, 72, 74, 76, 77, 80, 81],
      },
      {
        heading: 'The Minor Cadence: Am → E7 → Am',
        body: 'An E7 dominant chord uses G♯ as its 3rd, pulling strongly back to A Minor. Listen for that tension-and-release resolution.',
        cue: 'Keep finger 4 ready on G♯4 in the right hand.',
        demoNotes: [52, 64, 68, 71, 74],
        demoAsChord: true,
      },
    ],
    drillGoal: 'Play the A Harmonic Minor ascent and resolve the E7 → Am cadence.',
    drillPiece: {
      id: 'drill-harmonic-minor',
      title: 'Lesson 17 Drill: A Harmonic Minor & E7 Cadence',
      composer: 'Clave Curriculum',
      category: 'etude',
      difficulty: 'Intermediate',
      keySignature: 'A Minor',
      sharpsOrFlats: 0,
      timeSignature: [4, 4],
      defaultTempo: 74,
      totalBeats: 12,
      description: 'Harmonic minor scalar run leading into E7 -> Am cadence.',
      notes: makeNotes('l17', [
        // Bar 1: Ascent
        [57, 0, 4, 'left', 1],
        [69, 0, 0.5, 'right', 1], [71, 0.5, 0.5, 'right', 2], [72, 1, 0.5, 'right', 3], [74, 1.5, 0.5, 'right', 1],
        [76, 2, 0.5, 'right', 2], [77, 2.5, 0.5, 'right', 3], [80, 3, 0.5, 'right', 4], [81, 3.5, 0.5, 'right', 5],
        // Bar 2: Dm -> E7
        [50, 4, 2, 'left', 4],
        [77, 4, 1, 'right', 4], [74, 5, 1, 'right', 2],
        [40, 6, 2, 'left', 5], [52, 6, 2, 'left', 1],
        [76, 6, 0.5, 'right', 4], [74, 6.5, 0.5, 'right', 3], [68, 7, 1, 'right', 2],
        // Bar 3: Am resolution
        [45, 8, 4, 'left', 5], [57, 8, 4, 'left', 1],
        [69, 8, 4, 'right', 1], [72, 8, 4, 'right', 3], [76, 8, 4, 'right', 5],
      ]),
    },
    followUpPieceId: 'scale-a-harmonic-minor',
    followUpSkillId: 'scale-harmonic-minor',
    followUpExerciseType: 'scale-practice',
  },
  {
    id: 'lesson-seventh-chords',
    trackId: 'fluency',
    trackLabel: '06. Modes, Jazz & Counterpoint',
    order: 18,
    title: 'Seventh Chords: Dm7, G7 & Cmaj7',
    subtitle: 'Add rich four-note color to your ii–V–I jazz turnaround.',
    durationMin: 5,
    recommendedMode: 'wait',
    recommendedHand: 'both',
    concepts: [
      {
        heading: 'From Triads to Sevenths',
        body: 'Adding the 7th above a triad transforms simple chords into lush harmonies: Dm7 (D–F–A–C), G7 (G–B–D–F), and Cmaj7 (C–E–G–B).',
        cue: 'Listen to how Cmaj7 sounds dreamy compared to a standard C triad.',
        demoNotes: [60, 64, 67, 71],
        demoAsChord: true,
      },
      {
        heading: 'Guide-Tone Smoothness (3rd & 7th)',
        body: 'In Dm7 → G7 → Cmaj7, the left hand anchors the bass root while the right hand plays clean 3-note voicings: C in Dm7 steps down a half-step to B in G7, while F resolves to E in Cmaj7 (ending with a warm Cmaj9 color chord).',
        cue: 'Watch only one or two fingers move between chords.',
        demoNotes: [50, 65, 69, 72],
        demoAsChord: true,
      },
    ],
    drillGoal: 'Play the classic ii–V–I jazz progression in C Major.',
    drillPiece: {
      id: 'drill-ii-v-i',
      title: 'Lesson 18 Drill: Jazz ii–V–I Turnaround',
      composer: 'Clave Curriculum',
      category: 'etude',
      difficulty: 'Intermediate',
      keySignature: 'C Major',
      sharpsOrFlats: 0,
      timeSignature: [4, 4],
      defaultTempo: 72,
      totalBeats: 16,
      description: 'Dm7 -> G7 -> Cmaj7 -> Cmaj9 guide-tone voice leading.',
      notes: makeNotes('l18', [
        // Bar 1: Dm7 (D3 bass + F4-A4-C5 RH)
        [50, 0, 4, 'left', 3],
        [65, 0, 4, 'right', 1], [69, 0, 4, 'right', 3], [72, 0, 4, 'right', 5],
        // Bar 2: G7 (G2 bass + F4-G4-B4 RH)
        [43, 4, 4, 'left', 5],
        [65, 4, 4, 'right', 1], [67, 4, 4, 'right', 2], [71, 4, 4, 'right', 4],
        // Bar 3: Cmaj7 (C3 bass + E4-G4-B4 RH)
        [48, 8, 4, 'left', 2],
        [64, 8, 4, 'right', 1], [67, 8, 4, 'right', 3], [71, 8, 4, 'right', 5],
        // Bar 4: Cmaj9 resolution (C3+G3 bass + E4-B4-D5 RH)
        [48, 12, 4, 'left', 2], [55, 12, 4, 'left', 1],
        [64, 12, 4, 'right', 1], [71, 12, 4, 'right', 3], [74, 12, 4, 'right', 5],
      ]),
    },
  },
  {
    id: 'lesson-blues-swing',
    trackId: 'fluency',
    trackLabel: '06. Modes, Jazz & Counterpoint',
    order: 19,
    title: 'The C Blues Scale & Boogie Shells',
    subtitle: 'Improvise over a walking fifth-sixth bass groove using the 6-note blues scale.',
    durationMin: 4,
    recommendedMode: 'flow',
    recommendedHand: 'both',
    concepts: [
      {
        heading: 'The 6-Note C Blues Scale',
        body: 'Combine C–E♭–F–F♯–G–B♭–C. The chromatic F–F♯–G cluster is the expressive "blue note" heart of blues and jazz piano.',
        cue: 'Use fingers 1–2–3–4–1–3–5 or slide smoothly off F♯ onto G.',
        demoNotes: [60, 63, 65, 66, 67, 70, 72],
        demoNoteNames: ['C4', 'Eb4', 'F4', 'F#4', 'G4', 'Bb4', 'C5'],
      },
      {
        heading: 'Left-Hand Shuffle Fifths',
        body: 'Alternate C3+G3 and C3+A3 in steady rhythm to create an authentic piano blues foundation beneath short right-hand riffs.',
        cue: 'Keep the left hand light and bouncy.',
        demoNotes: [48, 55, 48, 57],
      },
    ],
    drillGoal: 'Play the C Blues riff against alternating left-hand C fifth (C3+G3) and sixth (C3+A3) shells.',
    drillPiece: {
      id: 'drill-blues',
      title: 'Lesson 19 Drill: C Blues Scale & Groove',
      composer: 'Clave Curriculum',
      category: 'etude',
      difficulty: 'Advanced',
      keySignature: 'C Blues',
      sharpsOrFlats: -2,
      timeSignature: [4, 4],
      defaultTempo: 86,
      totalBeats: 16,
      description: 'C Blues scale phrasing over rock-solid LH 5th/6th bass groove.',
      notes: makeNotes('l19', [
        // Bar 1: C groove
        [48, 0, 1, 'left', 5], [55, 0, 1, 'left', 1],
        [48, 1, 1, 'left', 5], [57, 1, 1, 'left', 1],
        [48, 2, 1, 'left', 5], [55, 2, 1, 'left', 1],
        [48, 3, 1, 'left', 5], [57, 3, 1, 'left', 1],
        [60, 0, 0.5, 'right', 1], [63, 0.5, 0.5, 'right', 2], [65, 1, 0.5, 'right', 3], [66, 1.5, 0.5, 'right', 4, false],
        [67, 2, 1, 'right', 1], [70, 3, 1, 'right', 3],
        // Bar 2: Descending blues lick
        [48, 4, 1, 'left', 5], [55, 4, 1, 'left', 1],
        [48, 5, 1, 'left', 5], [57, 5, 1, 'left', 1],
        [48, 6, 1, 'left', 5], [55, 6, 1, 'left', 1],
        [48, 7, 1, 'left', 5], [55, 7, 1, 'left', 1],
        [72, 4, 1, 'right', 5], [70, 5, 0.5, 'right', 3], [67, 5.5, 0.5, 'right', 2],
        [66, 6, 0.5, 'right', 4, false], [65, 6.5, 0.5, 'right', 3], [63, 7, 0.5, 'right', 2], [60, 7.5, 0.5, 'right', 1],
        // Bar 3: F groove
        [41, 8, 1, 'left', 5], [48, 8, 1, 'left', 1],
        [41, 9, 1, 'left', 5], [50, 9, 1, 'left', 1],
        [41, 10, 1, 'left', 5], [48, 10, 1, 'left', 1],
        [41, 11, 1, 'left', 5], [50, 11, 1, 'left', 1],
        [65, 8, 1.5, 'right', 3], [63, 9.5, 0.5, 'right', 2], [60, 10, 2, 'right', 1],
        // Bar 4: Turnaround G -> C
        [43, 12, 2, 'left', 5], [50, 12, 2, 'left', 1],
        [48, 14, 2, 'left', 5], [55, 14, 2, 'left', 1],
        [67, 12, 1, 'right', 4], [65, 13, 1, 'right', 3], [60, 14, 2, 'right', 1],
      ]),
    },
  },
  {
    id: 'lesson-counterpoint',
    trackId: 'fluency',
    trackLabel: '06. Modes, Jazz & Counterpoint',
    order: 20,
    title: 'Two-Part Baroque Counterpoint',
    subtitle: 'Balance two independent melodies moving in contrary and imitative motion.',
    durationMin: 6,
    recommendedMode: 'wait',
    recommendedHand: 'both',
    concepts: [
      {
        heading: 'Imitative Dialogue Between Hands',
        body: 'In a Bach Two-Part Invention, the right hand states a short motif while the left hand answers with the exact same shape one bar later.',
        cue: 'Give both lines equal clarity—neither hand is merely background.',
        demoNotes: [60, 62, 64, 65, 62, 64, 60],
      },
      {
        heading: 'Contrary Motion Stability',
        body: 'When the right hand climbs upward while the left hand steps downward in thirds or sixths, both voices stay distinct and resonant.',
        cue: 'Practice slowly in Wait Mode, listening to both melodies weave together.',
        demoNotes: [48, 64],
        demoAsChord: true,
      },
    ],
    drillGoal: 'Complete the 4-bar Baroque two-part counterpoint etude with balanced hands.',
    drillPiece: {
      id: 'drill-counterpoint',
      title: 'Lesson 20 Drill: Two-Part Invention Study',
      composer: 'Clave Curriculum',
      category: 'composition',
      difficulty: 'Advanced',
      keySignature: 'C Major',
      sharpsOrFlats: 0,
      timeSignature: [4, 4],
      defaultTempo: 76,
      totalBeats: 16,
      description: 'Imitative two-voice Baroque counterpoint for full independence.',
      notes: makeNotes('l20', [
        // Bar 1: RH introduces motif, LH holds bass anchor then answers
        [60, 0, 0.5, 'right', 1], [62, 0.5, 0.5, 'right', 2], [64, 1, 0.5, 'right', 3], [65, 1.5, 0.5, 'right', 4],
        [62, 2, 0.5, 'right', 2], [64, 2.5, 0.5, 'right', 3], [60, 3, 1, 'right', 1],
        [48, 0, 2, 'left', 5], [55, 2, 2, 'left', 1],
        // Bar 2: LH imitates motif an octave lower while RH counters in thirds/sixths
        [48, 4, 0.5, 'left', 5], [50, 4.5, 0.5, 'left', 4], [52, 5, 0.5, 'left', 3], [53, 5.5, 0.5, 'left', 2],
        [50, 6, 0.5, 'left', 4], [52, 6.5, 0.5, 'left', 3], [48, 7, 1, 'left', 5],
        [67, 4, 1, 'right', 5], [64, 5, 1, 'right', 3], [65, 6, 1, 'right', 4], [64, 7, 1, 'right', 3],
        // Bar 3: Contrary motion sequence
        [57, 8, 1, 'left', 1], [55, 9, 1, 'left', 2], [53, 10, 1, 'left', 3], [55, 11, 1, 'left', 2],
        [69, 8, 1, 'right', 2], [71, 9, 1, 'right', 3], [72, 10, 1, 'right', 4], [74, 11, 1, 'right', 5],
        // Bar 4: Cadence
        [48, 12, 1, 'left', 5], [52, 13, 1, 'left', 3], [43, 14, 1, 'left', 5], [48, 15, 1, 'left', 5],
        [76, 12, 1, 'right', 5], [72, 13, 1, 'right', 3], [71, 14, 1, 'right', 2], [72, 15, 1, 'right', 3],
      ]),
    },
    followUpPieceId: 'beethoven-fur-elise',
  },
];

const PEDAGOGICAL_LESSON_ORDER: readonly string[] = CURRICULUM_MANIFEST.map(
  (slot) => slot.lessonId
);

const ALL_LESSONS_BY_ID = new Map<string, Lesson>(
  [...LEGACY_LESSONS_CURRICULUM, ...PHASE11_NEW_LESSONS, ...REDESIGN_NEW_LESSONS].map(
    (lesson) => [lesson.id, lesson]
  )
);

export const LESSONS_CURRICULUM: Lesson[] = PEDAGOGICAL_LESSON_ORDER.map((id, idx) => {
  const found = ALL_LESSONS_BY_ID.get(id);
  if (!found) {
    throw new Error(`Missing curriculum lesson definition for "${id}"`);
  }
  const ext = LESSON_PEDAGOGICAL_EXTENSIONS[found.id];
  return {
    ...found,
    order: idx + 1,
    title: ext?.overrideTitle ?? found.title,
    subtitle: ext?.overrideSubtitle ?? found.subtitle,
    trackId: ext?.overrideTrackId ?? found.trackId,
    trackLabel: ext?.overrideTrackLabel ?? found.trackLabel,
  };
});

const TRACK_DEFAULT_DOMAIN: Readonly<Record<LessonTrackId, CurriculumDomainId>> = {
  foundations: 'A',
  reading: 'A',
  harmony: 'C',
  technique: 'B',
  expression: 'B',
  fluency: 'E',
};

const TRACK_DEFAULT_LEVEL: Readonly<Record<LessonTrackId, CurriculumLevelId>> = {
  foundations: 1,
  reading: 2,
  harmony: 6,
  technique: 5,
  expression: 7,
  fluency: 11,
};

/**
 * Backward-compatible adapter upgrading any legacy Lesson record into a complete
 * NormalizedLesson with Phase 11 domains, levels, objectives, sections, and assessment policy.
 */
export function getNormalizedLesson(lesson: Lesson): NormalizedLesson {
  const ext = LESSON_PEDAGOGICAL_EXTENSIONS[lesson.id];
  const fallbackDomain = TRACK_DEFAULT_DOMAIN[lesson.trackId] ?? 'A';
  const fallbackLevel = TRACK_DEFAULT_LEVEL[lesson.trackId] ?? 1;

  const primaryDomain = lesson.primaryDomain ?? ext?.primaryDomain ?? fallbackDomain;
  const domains = lesson.domains ?? ext?.domains ?? [primaryDomain];
  const levelId = lesson.levelId ?? ext?.levelId ?? fallbackLevel;
  const difficultyBand = lesson.difficultyBand ?? ext?.difficultyBand ?? [1, 3];
  const disciplineStyle = lesson.disciplineStyle ?? ext?.disciplineStyle ?? 'literacy';

  const learningObjectives = lesson.learningObjectives ??
    ext?.learningObjectives ?? [lesson.subtitle, lesson.drillGoal];
  const pedagogicalRationale =
    lesson.pedagogicalRationale ??
    ext?.pedagogicalRationale ??
    lesson.concepts.map((c) => c.body).join(' ');

  const sections: LessonSection[] =
    lesson.sections ??
    ext?.sections ?? [
      {
        id: `${lesson.id}-explanation`,
        kind: 'explanation',
        title: 'Core Concept',
        body: lesson.concepts.map((c) => `${c.heading}: ${c.body}`),
      },
      {
        id: `${lesson.id}-summary`,
        kind: 'summary-reflection',
        title: 'Summary',
        takeaways: lesson.concepts.map((c) => c.cue),
        reflectionQuestion: 'Practice slowly and notice where your hands and ear feel confident.',
      },
    ];

  const repertoireLinks =
    lesson.repertoireLinks ??
    ext?.repertoireLinks ??
    (lesson.followUpPieceId
      ? [
          {
            pieceId: lesson.followUpPieceId,
            role: 'apply',
            title: lesson.followUpPieceId,
            studyPrompt: `Apply ${lesson.title} inside this repertoire piece.`,
          },
        ]
      : []);

  const assessmentPolicy: LessonAssessmentPolicy = lesson.assessmentPolicy ??
    ext?.assessmentPolicy ?? {
      completionRule: 'Complete the guided drill to introduce this lesson topic.',
      minimumDrillAccuracyPct: 70,
      separatesCompletionFromMastery: true,
      measurableViaMidi: true,
      measurementNote: 'Lesson completion introduces the topic; independent mastery requires varied practice.',
    };

  return {
    ...lesson,
    title: ext?.overrideTitle ?? lesson.title,
    primaryDomain,
    domains,
    levelId,
    difficultyBand,
    disciplineStyle,
    learningObjectives,
    pedagogicalRationale,
    sections,
    repertoireLinks,
    assessmentPolicy,
    outcomeTags: lesson.outcomeTags ?? ext?.outcomeTags ?? [],
    independentTransferNote: lesson.independentTransferNote ?? ext?.independentTransferNote,
    followUpSkillId: lesson.followUpSkillId ?? ext?.preferredFollowUpSkillId,
    followUpExerciseType: lesson.followUpExerciseType ?? ext?.preferredFollowUpExerciseType,
  };
}

