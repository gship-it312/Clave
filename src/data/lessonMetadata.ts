import type { CurriculumDomainId, CurriculumLevelId } from '../learning/curriculumTypes';

export interface LessonSummaryMetadata {
  id: string;
  order: number;
  title: string;
  primaryDomain: CurriculumDomainId;
  domains: readonly CurriculumDomainId[];
  levelId: CurriculumLevelId;
}

export const LESSON_CURRICULUM_METADATA: ReadonlyArray<LessonSummaryMetadata> = [
  // Level 1: Keyboard & Sound Foundations
  { id: 'lesson-middle-c', order: 1, title: 'Finding Middle C & Black-Key Landmarks', primaryDomain: 'A', domains: ['A', 'B', 'D'], levelId: 1 },
  { id: 'lesson-keyboard-octaves', order: 2, title: 'Note Names Across Octaves & Pitch Register', primaryDomain: 'A', domains: ['A', 'D'], levelId: 1 },
  { id: 'lesson-rh-five-finger', order: 3, title: 'Right-Hand Five-Finger Position (C4–G4)', primaryDomain: 'B', domains: ['B'], levelId: 1 },
  { id: 'lesson-lh-bass', order: 4, title: 'Left-Hand Five-Finger Position (C3–G3)', primaryDomain: 'B', domains: ['B'], levelId: 1 },
  { id: 'lesson-pulse-listening-echo', order: 5, title: 'Pulse, Listening & Melodic Echo', primaryDomain: 'D', domains: ['B', 'D'], levelId: 1 },
  // Level 2: First Notation & Rhythm
  { id: 'lesson-treble-clef', order: 6, title: 'Treble Clef Landmarks: Lines & Spaces', primaryDomain: 'A', domains: ['A'], levelId: 2 },
  { id: 'lesson-bass-clef', order: 7, title: 'Bass Clef Landmarks & Lower Register', primaryDomain: 'A', domains: ['A'], levelId: 2 },
  { id: 'lesson-grand-staff-bridge', order: 8, title: 'Middle C & the Grand-Staff Bridge', primaryDomain: 'A', domains: ['A', 'B'], levelId: 2 },
  { id: 'lesson-rhythm-pulse', order: 9, title: 'Basic Note Values & Rests: Whole, Half & Quarter', primaryDomain: 'A', domains: ['A', 'B'], levelId: 2 },
  { id: 'lesson-first-notated-melodies', order: 10, title: 'First Notated Melodies in Stepwise Motion', primaryDomain: 'A', domains: ['A', 'B', 'D'], levelId: 2 },
  // Level 3: Grand Staff & Two-Hand Foundations
  { id: 'lesson-grand-staff-registers', order: 11, title: 'Grand-Staff Reading Across Registers', primaryDomain: 'A', domains: ['A'], levelId: 3 },
  { id: 'lesson-rhythm-subdivisions-rests', order: 12, title: 'Eighth Notes, Ties & Rests', primaryDomain: 'A', domains: ['A', 'B'], levelId: 3 },
  { id: 'lesson-two-hands-unison', order: 13, title: 'Two Hands in Parallel & Contrary Motion', primaryDomain: 'B', domains: ['B'], levelId: 3 },
  { id: 'lesson-simple-meter', order: 14, title: 'Simple Meter: 2/4, 3/4 & 4/4', primaryDomain: 'A', domains: ['A', 'B', 'D'], levelId: 3 },
  { id: 'lesson-short-two-hand-reading', order: 15, title: 'Short Two-Hand Reading with Bass Anchors', primaryDomain: 'A', domains: ['A', 'B'], levelId: 3 },
  // Level 4: Intervals, Accidentals & Tonal Patterns
  { id: 'lesson-intervals-foundations', order: 16, title: 'Steps, Skips & Interval Size (Unison–Octave)', primaryDomain: 'C', domains: ['A', 'C', 'D'], levelId: 4 },
  { id: 'lesson-intervals-by-ear', order: 17, title: 'Melodic & Harmonic Intervals by Ear', primaryDomain: 'D', domains: ['C', 'D'], levelId: 4 },
  { id: 'lesson-accidentals', order: 18, title: 'Sharps (♯), Flats (♭) & Naturals (♮)', primaryDomain: 'A', domains: ['A', 'C'], levelId: 4 },
  { id: 'lesson-motifs-steps-skips', order: 19, title: 'Creating Motifs from Steps & Skips', primaryDomain: 'E', domains: ['C', 'D', 'E'], levelId: 4 },
  { id: 'lesson-interval-sight-reading', order: 20, title: 'Interval-Based Sight-Reading & Contour', primaryDomain: 'A', domains: ['A', 'D'], levelId: 4 },
  // Level 5: Major Scales, Keys & Reading Fluency
  { id: 'lesson-major-scale-formula', order: 21, title: 'Major Scale Formula & Scale Degrees', primaryDomain: 'C', domains: ['B', 'C'], levelId: 5 },
  { id: 'lesson-major-key-signatures', order: 22, title: 'Key Signatures: C, G, F, D & Bb Major', primaryDomain: 'A', domains: ['A', 'B', 'C'], levelId: 5 },
  { id: 'lesson-major-keys-circle-of-fifths', order: 23, title: 'Circle of Fifths & Related Keys', primaryDomain: 'C', domains: ['C'], levelId: 5 },
  { id: 'lesson-thumb-under', order: 24, title: 'Scale Fingering & Thumb-Under Crossovers', primaryDomain: 'B', domains: ['B'], levelId: 5 },
  { id: 'lesson-key-aware-sight-reading', order: 25, title: 'Key-Aware Sight-Reading Fluency', primaryDomain: 'A', domains: ['A', 'B'], levelId: 5 },
  // Level 6: Triads, Inversions & Basic Harmony
  { id: 'lesson-triads', order: 26, title: 'Major & Minor Triads in Root Position', primaryDomain: 'C', domains: ['C', 'D'], levelId: 6 },
  { id: 'lesson-diminished-augmented-triads', order: 27, title: 'Diminished & Augmented Triads', primaryDomain: 'C', domains: ['C', 'D'], levelId: 6 },
  { id: 'lesson-inversions', order: 28, title: 'Triad Inversions & Smooth Voice Leading', primaryDomain: 'C', domains: ['B', 'C'], levelId: 6 },
  { id: 'lesson-harmonic-functions-cadences', order: 29, title: 'Harmonic Functions: Tonic, Subdominant & Dominant', primaryDomain: 'C', domains: ['C', 'D'], levelId: 6 },
  { id: 'lesson-cadences-i-iv-v-i', order: 30, title: 'Cadences & the I–IV–V–I Progression', primaryDomain: 'C', domains: ['B', 'C', 'D'], levelId: 6 },
  // Level 7: Rhythm, Coordination & Accompaniment
  { id: 'lesson-syncopation', order: 31, title: 'Dotted Rhythms & Off-Beat Syncopation', primaryDomain: 'A', domains: ['A', 'B', 'D'], levelId: 7 },
  { id: 'lesson-waltz-feel', order: 32, title: '3/4 Waltz Bass & Chord Response', primaryDomain: 'B', domains: ['B'], levelId: 7 },
  { id: 'lesson-pop-progression', order: 33, title: 'Block-Chord Accompaniment & I–V–vi–IV', primaryDomain: 'C', domains: ['B', 'C', 'E'], levelId: 7 },
  { id: 'lesson-alberti-bass', order: 34, title: 'Broken Chords & Alberti Bass Patterns', primaryDomain: 'B', domains: ['B', 'E'], levelId: 7 },
  { id: 'lesson-accompaniment-texture-choice', order: 35, title: 'Choosing Accompaniment Textures', primaryDomain: 'E', domains: ['B', 'C', 'E'], levelId: 7 },
  // Level 8: Minor Tonality & Expressive Technique
  { id: 'lesson-harmonic-minor', order: 36, title: 'Natural, Harmonic & Melodic Minor', primaryDomain: 'C', domains: ['B', 'C'], levelId: 8 },
  { id: 'lesson-minor-keys-relative-major', order: 37, title: 'Minor Keys & Relative Major Relationships', primaryDomain: 'C', domains: ['A', 'C'], levelId: 8 },
  { id: 'lesson-minor-pentatonic-modes', order: 38, title: 'Pentatonic Scales & D Dorian Colour', primaryDomain: 'C', domains: ['C', 'D', 'E'], levelId: 8 },
  { id: 'lesson-finger-independence-articulation', order: 39, title: 'Finger Independence, Articulation & Arpeggios', primaryDomain: 'B', domains: ['B'], levelId: 8 },
  { id: 'lesson-phrasing-dynamics-voicing', order: 40, title: 'Phrasing, Dynamics & Melody Voicing', primaryDomain: 'B', domains: ['B', 'D', 'E'], levelId: 8 },
  // Level 9: Sight-Reading, Ear & Repertoire Transfer
  { id: 'lesson-sight-reading-fluency', order: 41, title: 'Pre-Read Scan & Pattern Recognition', primaryDomain: 'A', domains: ['A', 'B'], levelId: 9 },
  { id: 'lesson-sight-reading-continuity', order: 42, title: 'Sight-Reading Continuity & Pulse Recovery', primaryDomain: 'A', domains: ['A', 'B'], levelId: 9 },
  { id: 'lesson-ear-training-audiation', order: 43, title: 'Audiation, Internal Hearing & Melodic Memory', primaryDomain: 'D', domains: ['D'], levelId: 9 },
  { id: 'lesson-chord-cadence-listening', order: 44, title: 'Chord Quality & Cadence Listening', primaryDomain: 'D', domains: ['C', 'D'], levelId: 9 },
  { id: 'lesson-repertoire-bridge', order: 45, title: 'Repertoire Prep: Broken-Chord Voicing & Score Transfer', primaryDomain: 'A', domains: ['A', 'B', 'C', 'E'], levelId: 9 },
  // Level 10: Extended Harmony & Styles (+ Pedaling)
  { id: 'lesson-seventh-chords', order: 46, title: 'Seventh-Chord Construction: Dm7, G7 & Cmaj7', primaryDomain: 'C', domains: ['C', 'D'], levelId: 10 },
  { id: 'lesson-ii-v-i-guide-tones', order: 47, title: 'ii–V–I Progressions & Guide-Tone Motion', primaryDomain: 'C', domains: ['B', 'C', 'D'], levelId: 10 },
  { id: 'lesson-blues-swing', order: 48, title: 'Blues Scale & Twelve-Bar Blues Form', primaryDomain: 'E', domains: ['C', 'D', 'E'], levelId: 10 },
  { id: 'lesson-shuffle-shell-voicings', order: 49, title: 'Shuffle Groove & Left-Hand Shell Voicings', primaryDomain: 'B', domains: ['B', 'E'], levelId: 10 },
  { id: 'lesson-style-aware-accompaniment', order: 50, title: 'Style-Aware Accompaniment: Classical, Waltz, Pop & Blues', primaryDomain: 'E', domains: ['B', 'C', 'E'], levelId: 10 },
  { id: 'lesson-pedaling', order: 51, title: 'Damper Pedaling & Connected Legato Phrasing', primaryDomain: 'B', domains: ['B', 'D'], levelId: 10 },
  // Level 11: Improvisation, Arranging & Composition
  { id: 'lesson-improvisation-motifs', order: 52, title: 'Question-and-Answer Improvisation', primaryDomain: 'E', domains: ['D', 'E'], levelId: 11 },
  { id: 'lesson-motif-variation', order: 53, title: 'Motif Repetition, Sequence & Variation', primaryDomain: 'E', domains: ['C', 'D', 'E'], levelId: 11 },
  { id: 'lesson-improvising-over-harmony', order: 54, title: 'Improvising with Chord Tones over I–IV–V–I', primaryDomain: 'E', domains: ['B', 'C', 'D', 'E'], levelId: 11 },
  { id: 'lesson-accompaniment-arranging', order: 55, title: 'Arranging a Melody for Two Hands', primaryDomain: 'E', domains: ['B', 'C', 'E'], levelId: 11 },
  { id: 'lesson-composition-aba-form', order: 56, title: 'Composing an A–B–A Ternary Miniature', primaryDomain: 'E', domains: ['C', 'D', 'E'], levelId: 11 },
  // Level 12: Independent Musicianship & Capstone
  { id: 'lesson-musical-analysis-independence', order: 57, title: 'Score Analysis & Independent Learning Strategy', primaryDomain: 'E', domains: ['A', 'B', 'C', 'E'], levelId: 12 },
  { id: 'lesson-counterpoint', order: 58, title: 'Two-Part Independence & Baroque Counterpoint', primaryDomain: 'E', domains: ['A', 'B', 'C', 'D', 'E'], levelId: 12 },
  { id: 'lesson-independent-repertoire-project', order: 59, title: 'Independent Repertoire Project & Practice Plan', primaryDomain: 'E', domains: ['A', 'B', 'E'], levelId: 12 },
  { id: 'lesson-original-composition-portfolio', order: 60, title: 'Original Composition Portfolio & Revision', primaryDomain: 'E', domains: ['B', 'C', 'D', 'E'], levelId: 12 },
  { id: 'lesson-final-musicianship-capstone', order: 61, title: 'Final Musicianship Capstone: Perform, Read, Improvise & Reflect', primaryDomain: 'E', domains: ['A', 'B', 'C', 'D', 'E'], levelId: 12 },
];

export const LESSON_METADATA_BY_ID: ReadonlyMap<string, LessonSummaryMetadata> = new Map(
  LESSON_CURRICULUM_METADATA.map((item) => [item.id, item])
);
