import {
  CURRICULUM_LEVELS,
  CurriculumDomainId,
  CurriculumEdge,
  CurriculumEdgeType,
  CurriculumGraphValidationResult,
  CurriculumLevelId,
  CurriculumPathwayDefinition,
  CurriculumPathwayId,
  LessonGraphContext,
  LessonPrerequisiteStatusItem,
} from './curriculumTypes';
import { CURRICULUM_PATHWAYS } from '../data/curriculumManifest';
import type { Lesson } from '../data/lessons';
import { LESSON_METADATA_BY_ID, LessonSummaryMetadata } from '../data/lessonMetadata';
import { BUILTIN_REPERTOIRE } from '../data/repertoire';
import type { Piece } from '../types/music';
import {
  LESSON_SKILL_MAPPINGS,
  SKILL_CATALOG,
  getLessonSkillMapping,
  getSkillDefinition,
} from './skillCatalog';
import type { SkillDefinition, SkillEvidence } from './skillTypes';

export { CURRICULUM_PATHWAYS };

/**
 * Core Phase 11 Curriculum Graph edges connecting lessons, skills, and repertoire
 * with typed prerequisite, co-requisite, supporting, and transfer relationships.
 */
export const CURRICULUM_EDGES: CurriculumEdge[] = [
  // Reading & Keyboard Foundations pathway
  {
    id: 'edge-mc-to-lh',
    from: 'lesson-middle-c',
    fromKind: 'lesson',
    to: 'lesson-lh-bass',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Orienting around Middle C and black-key groups makes locating bass C3 effortless.',
    pathwayId: 'reading',
  },
  {
    id: 'edge-mc-to-unison',
    from: 'lesson-middle-c',
    fromKind: 'lesson',
    to: 'lesson-two-hands-unison',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Comfortable right-hand C4–G4 position is needed before synchronizing both hands together.',
    pathwayId: 'technique',
  },
  {
    id: 'edge-lh-to-unison',
    from: 'lesson-lh-bass',
    fromKind: 'lesson',
    to: 'lesson-two-hands-unison',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Independent left-hand C3–G3 familiarity prepares parallel unison play.',
    pathwayId: 'technique',
  },
  {
    id: 'edge-mc-to-treble',
    from: 'lesson-middle-c',
    fromKind: 'lesson',
    to: 'lesson-treble-clef',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Mapping keyboard keys C4–G4 first gives visual Treble Clef lines immediate physical meaning.',
    pathwayId: 'reading',
  },
  {
    id: 'edge-treble-to-bass',
    from: 'lesson-treble-clef',
    fromKind: 'lesson',
    to: 'lesson-bass-clef',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Middle C landmark and step/skip reading carry directly into Bass Clef.',
    pathwayId: 'reading',
  },
  {
    id: 'edge-bass-coreq-lh',
    from: 'lesson-lh-bass',
    fromKind: 'lesson',
    to: 'lesson-bass-clef',
    toKind: 'lesson',
    type: 'co-requisite',
    reason: 'Pair left-hand C3–G3 key orientation with Bass Clef staff reading.',
    pathwayId: 'reading',
  },
  {
    id: 'edge-treble-to-bridge',
    from: 'lesson-treble-clef',
    fromKind: 'lesson',
    to: 'lesson-repertoire-bridge',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Grand Staff repertoire reading requires fluent Treble Clef orientation.',
    pathwayId: 'reading',
  },
  {
    id: 'edge-bass-to-bridge',
    from: 'lesson-bass-clef',
    fromKind: 'lesson',
    to: 'lesson-repertoire-bridge',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Grand Staff repertoire reading requires simultaneous Bass Clef reading.',
    pathwayId: 'reading',
  },
  // Rhythm & Time parallel thread
  {
    id: 'edge-mc-coreq-pulse',
    from: 'lesson-middle-c',
    fromKind: 'lesson',
    to: 'lesson-rhythm-pulse',
    toKind: 'lesson',
    type: 'co-requisite',
    reason: 'Develop steady quarter/half/whole pulse alongside early keyboard notes.',
    pathwayId: 'rhythm',
  },
  {
    id: 'edge-pulse-to-waltz',
    from: 'lesson-rhythm-pulse',
    fromKind: 'lesson',
    to: 'lesson-waltz-feel',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Steady 4/4 beat subdivision is required before shifting into 3/4 waltz gravity.',
    pathwayId: 'rhythm',
  },
  {
    id: 'edge-waltz-to-syncopation',
    from: 'lesson-simple-meter',
    fromKind: 'lesson',
    to: 'lesson-syncopation',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Consistent simple meter feel prepares off-beat dotted-quarter anticipations.',
    pathwayId: 'rhythm',
  },
  // Scale & Accidentals pathway
  {
    id: 'edge-unison-to-thumb-under',
    from: 'lesson-two-hands-unison',
    fromKind: 'lesson',
    to: 'lesson-thumb-under',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Stable 5-finger control prepares crossing the thumb beneath fingers 2–3.',
    pathwayId: 'technique',
  },
  {
    id: 'edge-treble-to-accidentals',
    from: 'lesson-treble-clef',
    fromKind: 'lesson',
    to: 'lesson-accidentals',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Reading natural notes on lines/spaces prepares reading sharps, flats, and naturals.',
    pathwayId: 'reading',
  },
  {
    id: 'edge-thumb-to-pedaling',
    from: 'lesson-thumb-under',
    fromKind: 'lesson',
    to: 'lesson-pedaling',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Finger legato across scale crossings should precede sustain pedal smoothing.',
    pathwayId: 'technique',
  },
  {
    id: 'edge-accidentals-to-minor',
    from: 'lesson-accidentals',
    fromKind: 'lesson',
    to: 'lesson-harmonic-minor',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Harmonic minor relies on fluent reading and playing of raised #7 leading tones.',
    pathwayId: 'harmony',
  },
  // Harmony & Accompaniment pathway
  {
    id: 'edge-treble-to-triads',
    from: 'lesson-treble-clef',
    fromKind: 'lesson',
    to: 'lesson-triads',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Reading stacked line-line-line triad shapes builds on Treble Clef literacy.',
    pathwayId: 'harmony',
  },
  {
    id: 'edge-triads-to-pop',
    from: 'lesson-triads',
    fromKind: 'lesson',
    to: 'lesson-pop-progression',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Constructing Major and Minor triads is essential before chaining I–V–vi–IV.',
    pathwayId: 'harmony',
  },
  {
    id: 'edge-pop-to-alberti',
    from: 'lesson-pop-progression',
    fromKind: 'lesson',
    to: 'lesson-alberti-bass',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Understanding chord progression motion helps shape Alberti broken-chord accompaniments.',
    pathwayId: 'creativity',
  },
  {
    id: 'edge-triads-to-inversions',
    from: 'lesson-triads',
    fromKind: 'lesson',
    to: 'lesson-inversions',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Root-position triads must be secure before inverting chords for smooth voice leading.',
    pathwayId: 'harmony',
  },
  {
    id: 'edge-triads-to-sevenths',
    from: 'lesson-triads',
    fromKind: 'lesson',
    to: 'lesson-seventh-chords',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Adding the 7th builds directly upon root-position major and minor triads.',
    pathwayId: 'harmony',
  },
  {
    id: 'edge-accidentals-to-blues',
    from: 'lesson-accidentals',
    fromKind: 'lesson',
    to: 'lesson-blues-swing',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Fluency with Eb, F#, and Bb accidentals powers the C Blues scale.',
    pathwayId: 'creativity',
  },
  {
    id: 'edge-syncopation-to-blues',
    from: 'lesson-syncopation',
    fromKind: 'lesson',
    to: 'lesson-blues-swing',
    toKind: 'lesson',
    type: 'supports',
    reason: 'Subdividing eighth notes helps anchor swing feel against steady accompaniment.',
    pathwayId: 'rhythm',
  },
  {
    id: 'edge-bridge-to-counterpoint',
    from: 'lesson-repertoire-bridge',
    fromKind: 'lesson',
    to: 'lesson-counterpoint',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Comfortable Grand Staff independence supports two-part contrapuntal reading.',
    pathwayId: 'technique',
  },
  {
    id: 'edge-minor-to-counterpoint',
    from: 'lesson-harmonic-minor',
    fromKind: 'lesson',
    to: 'lesson-counterpoint',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Baroque minor phrasing and leading-tone voice motion enrich polyphonic study.',
    pathwayId: 'harmony',
  },
  // Cross-domain supporting links to skills without direct standalone lessons yet
  {
    id: 'edge-triads-supports-intervals',
    from: 'lesson-triads',
    fromKind: 'lesson',
    to: 'intervals-basic-recognition',
    toKind: 'skill',
    type: 'supports',
    reason: 'Triads stack major and minor thirds, reinforcing interval recognition.',
    pathwayId: 'harmony',
  },
  {
    id: 'edge-bridge-supports-sightreading',
    from: 'lesson-repertoire-bridge',
    fromKind: 'lesson',
    to: 'sight-reading-elementary',
    toKind: 'skill',
    type: 'supports',
    reason: 'Grand Staff scanning feeds directly into elementary sight-reading fluency.',
    pathwayId: 'reading',
  },
  // Repertoire application-transfer edges
  {
    id: 'edge-mc-transfer-cmaj1',
    from: 'lesson-middle-c',
    fromKind: 'lesson',
    to: 'scale-c-major-1',
    toKind: 'repertoire',
    type: 'application-transfer',
    reason: 'Apply C4 keyboard orientation to the 1-octave C Major scale.',
  },
  {
    id: 'edge-thumb-transfer-cmaj2',
    from: 'lesson-thumb-under',
    fromKind: 'lesson',
    to: 'scale-c-major-2',
    toKind: 'repertoire',
    type: 'application-transfer',
    reason: 'Extend 1-octave crossover control across two octaves.',
  },
  {
    id: 'edge-acc-transfer-gmaj',
    from: 'lesson-accidentals',
    fromKind: 'lesson',
    to: 'scale-g-major',
    toKind: 'repertoire',
    type: 'application-transfer',
    reason: 'Transfer F# awareness into the G Major key signature.',
  },
  {
    id: 'edge-bridge-transfer-bach',
    from: 'lesson-repertoire-bridge',
    fromKind: 'lesson',
    to: 'bach-prelude-c',
    toKind: 'repertoire',
    type: 'application-transfer',
    reason: 'Apply two-hand broken-chord reading directly to Bach Prelude in C Major.',
  },
  {
    id: 'edge-alberti-transfer-mozart',
    from: 'lesson-alberti-bass',
    fromKind: 'lesson',
    to: 'mozart-k545',
    toKind: 'repertoire',
    type: 'application-transfer',
    reason: 'Perform Classical Alberti accompaniment in Mozart K. 545.',
  },
  {
    id: 'edge-waltz-transfer-satie',
    from: 'lesson-waltz-feel',
    fromKind: 'lesson',
    to: 'satie-gymnopedie-1',
    toKind: 'repertoire',
    type: 'application-transfer',
    reason: 'Carry 3/4 bass-chord phrasing into Gymnopédie No. 1.',
  },
  {
    id: 'edge-pedal-transfer-fmaj',
    from: 'lesson-pedaling',
    fromKind: 'lesson',
    to: 'scale-f-major',
    toKind: 'repertoire',
    type: 'application-transfer',
    reason: 'Practice smooth legato control in F Major.',
  },
  {
    id: 'edge-minor-transfer-amin',
    from: 'lesson-harmonic-minor',
    fromKind: 'lesson',
    to: 'scale-a-harmonic-minor',
    toKind: 'repertoire',
    type: 'application-transfer',
    reason: 'Perform the full A Harmonic Minor scale with G# leading tone.',
  },
  {
    id: 'edge-counterpoint-transfer-elise',
    from: 'lesson-counterpoint',
    fromKind: 'lesson',
    to: 'beethoven-fur-elise',
    toKind: 'repertoire',
    type: 'application-transfer',
    reason: 'Apply balanced two-hand independence in Für Elise.',
  },
  // Phase 11 Curriculum Expansion Graph Edges
  {
    id: 'edge-mc-to-octaves',
    from: 'lesson-middle-c',
    fromKind: 'lesson',
    to: 'lesson-keyboard-octaves',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'After finding Middle C4, expand two- and three-black-key landmarks across octaves 3–5.',
    pathwayId: 'reading',
  },
  {
    id: 'edge-octaves-to-lh',
    from: 'lesson-keyboard-octaves',
    fromKind: 'lesson',
    to: 'lesson-lh-bass',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Locating C3 and F3 cleanly prepares left-hand five-finger anchor play.',
    pathwayId: 'reading',
  },
  {
    id: 'edge-pulse-to-subdivisions',
    from: 'lesson-rhythm-pulse',
    fromKind: 'lesson',
    to: 'lesson-rhythm-subdivisions-rests',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Steadiness on quarters, halves, and wholes precedes resting and subdividing eighths.',
    pathwayId: 'rhythm',
  },
  {
    id: 'edge-subdivisions-to-syncopation',
    from: 'lesson-rhythm-subdivisions-rests',
    fromKind: 'lesson',
    to: 'lesson-syncopation',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Eighth-note subdivision unlocks dotted-quarter off-beat placement.',
    pathwayId: 'rhythm',
  },
  {
    id: 'edge-treble-to-intervals',
    from: 'lesson-treble-clef',
    fromKind: 'lesson',
    to: 'lesson-intervals-foundations',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Staff line/space orientation makes line-to-line 3rds and 5ths immediately legible.',
    pathwayId: 'harmony',
  },
  {
    id: 'edge-intervals-to-triads',
    from: 'lesson-intervals-foundations',
    fromKind: 'lesson',
    to: 'lesson-triads',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Major and Minor 3rds stack directly to form root-position triads.',
    pathwayId: 'harmony',
  },
  {
    id: 'edge-intervals-to-sightreading',
    from: 'lesson-intervals-foundations',
    fromKind: 'lesson',
    to: 'lesson-sight-reading-fluency',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Reading intervals and shapes visually replaces letter-by-letter decoding.',
    pathwayId: 'reading',
  },
  {
    id: 'edge-thumb-to-circle',
    from: 'lesson-major-key-signatures',
    fromKind: 'lesson',
    to: 'lesson-thumb-under',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Key signatures in C, G, F, D, and Bb prepare multi-key scale crossover mechanics.',
    pathwayId: 'technique',
  },
  {
    id: 'edge-accidentals-to-circle',
    from: 'lesson-accidentals',
    fromKind: 'lesson',
    to: 'lesson-major-keys-circle-of-fifths',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'F# and Bb reading powers key signatures around the Circle of Fifths.',
    pathwayId: 'harmony',
  },
  {
    id: 'edge-circle-to-modes',
    from: 'lesson-major-keys-circle-of-fifths',
    fromKind: 'lesson',
    to: 'lesson-minor-pentatonic-modes',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Major key and relative minor relationships unlock natural/melodic minor, Dorian, and Pentatonic scales.',
    pathwayId: 'harmony',
  },
  {
    id: 'edge-modes-to-improvisation',
    from: 'lesson-minor-pentatonic-modes',
    fromKind: 'lesson',
    to: 'lesson-improvisation-motifs',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Pentatonic fluency gives an immediate melodic vocabulary for motif improvisation.',
    pathwayId: 'creativity',
  },
  {
    id: 'edge-triads-to-functions',
    from: 'lesson-triads',
    fromKind: 'lesson',
    to: 'lesson-harmonic-functions-cadences',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Knowing major and minor triads prepares Tonic, Subdominant, and Dominant roles.',
    pathwayId: 'harmony',
  },
  {
    id: 'edge-functions-to-pop',
    from: 'lesson-harmonic-functions-cadences',
    fromKind: 'lesson',
    to: 'lesson-pop-progression',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Understanding I, IV, and V functions explains why I–V–vi–IV progresses smoothly.',
    pathwayId: 'harmony',
  },
  {
    id: 'edge-thumb-to-independence',
    from: 'lesson-thumb-under',
    fromKind: 'lesson',
    to: 'lesson-finger-independence-articulation',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Thumb-under control precedes arpeggio extensions, Hanon balance, and legato/staccato control.',
    pathwayId: 'technique',
  },
  {
    id: 'edge-bridge-to-sightreading',
    from: 'lesson-key-aware-sight-reading',
    fromKind: 'lesson',
    to: 'lesson-sight-reading-fluency',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Key-aware sight-reading habits support full pre-read scanning and pattern fluency.',
    pathwayId: 'reading',
  },
  {
    id: 'edge-intervals-to-audiation',
    from: 'lesson-intervals-foundations',
    fromKind: 'lesson',
    to: 'lesson-ear-training-audiation',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Hearing 3rds, 4ths, and 5ths powers audiation and phrase recall.',
    pathwayId: 'aural',
  },
  {
    id: 'edge-audiation-coreq-sightreading',
    from: 'lesson-sight-reading-fluency',
    fromKind: 'lesson',
    to: 'lesson-ear-training-audiation',
    toKind: 'lesson',
    type: 'co-requisite',
    reason: 'Develop continuous pattern sight-reading alongside inner hearing.',
    pathwayId: 'aural',
  },
  {
    id: 'edge-functions-to-arranging',
    from: 'lesson-harmonic-functions-cadences',
    fromKind: 'lesson',
    to: 'lesson-accompaniment-arranging',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Harmonizing a melody requires picking I, IV, V, and vi chords cleanly.',
    pathwayId: 'creativity',
  },
  {
    id: 'edge-waltz-to-arranging',
    from: 'lesson-waltz-feel',
    fromKind: 'lesson',
    to: 'lesson-accompaniment-arranging',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Waltz bass-chord patterns transfer straight into left-hand arranging.',
    pathwayId: 'creativity',
  },
  {
    id: 'edge-arranging-to-improvisation',
    from: 'lesson-style-aware-accompaniment',
    fromKind: 'lesson',
    to: 'lesson-improvisation-motifs',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Stylistic harmonic control anchors improvised right-hand motif development.',
    pathwayId: 'creativity',
  },
  {
    id: 'edge-improvisation-to-aba',
    from: 'lesson-improvisation-motifs',
    fromKind: 'lesson',
    to: 'lesson-composition-aba-form',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Question–answer phrasing and sequences expand directly into A–B–A ternary form.',
    pathwayId: 'creativity',
  },
  {
    id: 'edge-aba-to-analysis',
    from: 'lesson-composition-aba-form',
    fromKind: 'lesson',
    to: 'lesson-musical-analysis-independence',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Composing ternary form deepens analytical insight into published repertoire.',
    pathwayId: 'creativity',
  },
  {
    id: 'edge-counterpoint-coreq-analysis',
    from: 'lesson-musical-analysis-independence',
    fromKind: 'lesson',
    to: 'lesson-counterpoint',
    toKind: 'lesson',
    type: 'co-requisite',
    reason: 'Combine analytical rehearsal planning with polyphonic reading independence.',
    pathwayId: 'technique',
  },
  // Additional Repertoire Application-Transfer Edges (completing 100% repertoire integration)
  {
    id: 'edge-independence-transfer-hanon',
    from: 'lesson-finger-independence-articulation',
    fromKind: 'lesson',
    to: 'hanon-no-1',
    toKind: 'repertoire',
    type: 'application-transfer',
    reason: 'Practice balanced finger evenness and relaxed release in Hanon No. 1.',
  },
  {
    id: 'edge-independence-transfer-arpeggio',
    from: 'lesson-finger-independence-articulation',
    fromKind: 'lesson',
    to: 'arpeggio-c-major',
    toKind: 'repertoire',
    type: 'application-transfer',
    reason: 'Apply smooth thumb-under extension across the two-octave C Major Arpeggio.',
  },
  {
    id: 'edge-modes-transfer-pentatonic',
    from: 'lesson-minor-pentatonic-modes',
    fromKind: 'lesson',
    to: 'scale-c-pentatonic',
    toKind: 'repertoire',
    type: 'application-transfer',
    reason: 'Build fluency across the open two-octave C Major Pentatonic shape.',
  },
  {
    id: 'edge-modes-transfer-dorian',
    from: 'lesson-minor-pentatonic-modes',
    fromKind: 'lesson',
    to: 'scale-d-dorian',
    toKind: 'repertoire',
    type: 'application-transfer',
    reason: 'Hear the bright raised 6th coloration in the D Dorian modal scale.',
  },
  {
    id: 'edge-analysis-transfer-chopin',
    from: 'lesson-musical-analysis-independence',
    fromKind: 'lesson',
    to: 'chopin-op28-4',
    toKind: 'repertoire',
    type: 'application-transfer',
    reason: 'Apply cantabile voicing and harmonic analysis to Chopin Prelude Op. 28 No. 4.',
  },
  // Comprehensive Redesign 61-Lesson Graph Edges
  {
    id: 'edge-mc-to-rh5',
    from: 'lesson-middle-c',
    fromKind: 'lesson',
    to: 'lesson-rh-five-finger',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Locating Middle C via two-black-key landmarks sets up the C4–G4 five-finger hand shape.',
    pathwayId: 'technique',
  },
  {
    id: 'edge-rh5-to-unison',
    from: 'lesson-rh-five-finger',
    fromKind: 'lesson',
    to: 'lesson-two-hands-unison',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Fluent right-hand five-finger positioning supports parallel and contrary two-hand motion.',
    pathwayId: 'technique',
  },
  {
    id: 'edge-mc-to-ple',
    from: 'lesson-middle-c',
    fromKind: 'lesson',
    to: 'lesson-pulse-listening-echo',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Familiarity with C4–G4 keys supports clapping pulse and echoing short melodic contours.',
    pathwayId: 'aural',
  },
  {
    id: 'edge-ple-to-pulse',
    from: 'lesson-pulse-listening-echo',
    fromKind: 'lesson',
    to: 'lesson-rhythm-pulse',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Steady felt beat precedes reading whole, half, and quarter note values.',
    pathwayId: 'rhythm',
  },
  {
    id: 'edge-treble-to-gsb',
    from: 'lesson-treble-clef',
    fromKind: 'lesson',
    to: 'lesson-grand-staff-bridge',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Treble staff landmarks join with bass staff around Middle C on the Grand Staff.',
    pathwayId: 'reading',
  },
  {
    id: 'edge-bass-to-gsb',
    from: 'lesson-bass-clef',
    fromKind: 'lesson',
    to: 'lesson-grand-staff-bridge',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Bass staff orientation completes the lower half of the Grand Staff bridge.',
    pathwayId: 'reading',
  },
  {
    id: 'edge-treble-to-fnm',
    from: 'lesson-treble-clef',
    fromKind: 'lesson',
    to: 'lesson-first-notated-melodies',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Treble line/space landmarks unlock reading short stepwise melodies from notation.',
    pathwayId: 'reading',
  },
  {
    id: 'edge-pulse-to-fnm',
    from: 'lesson-rhythm-pulse',
    fromKind: 'lesson',
    to: 'lesson-first-notated-melodies',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Quarter and half note reading supports steady first notated melodies.',
    pathwayId: 'reading',
  },
  {
    id: 'edge-gsb-to-gsr',
    from: 'lesson-grand-staff-bridge',
    fromKind: 'lesson',
    to: 'lesson-grand-staff-registers',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Middle C bridge reading expands outward across higher treble and lower bass registers.',
    pathwayId: 'reading',
  },
  {
    id: 'edge-pulse-to-meter',
    from: 'lesson-rhythm-pulse',
    fromKind: 'lesson',
    to: 'lesson-simple-meter',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Steady beat values organize cleanly into 2/4, 3/4, and 4/4 measures.',
    pathwayId: 'rhythm',
  },
  {
    id: 'edge-meter-to-waltz',
    from: 'lesson-simple-meter',
    fromKind: 'lesson',
    to: 'lesson-waltz-feel',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Feeling 3/4 downbeats directly prepares left-hand waltz bass-chord patterns.',
    pathwayId: 'rhythm',
  },
  {
    id: 'edge-gsr-to-sthr',
    from: 'lesson-grand-staff-registers',
    fromKind: 'lesson',
    to: 'lesson-short-two-hand-reading',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Two-staff register reading prepares coordinating melody over bass anchors.',
    pathwayId: 'reading',
  },
  {
    id: 'edge-unison-to-sthr',
    from: 'lesson-two-hands-unison',
    fromKind: 'lesson',
    to: 'lesson-short-two-hand-reading',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Simultaneous two-hand release prepares reading bass anchors under simple melodies.',
    pathwayId: 'technique',
  },
  {
    id: 'edge-intervals-to-ibe',
    from: 'lesson-intervals-foundations',
    fromKind: 'lesson',
    to: 'lesson-intervals-by-ear',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Keyboard interval distances connect directly to melodic and harmonic ear recognition.',
    pathwayId: 'aural',
  },
  {
    id: 'edge-ibe-to-audiation',
    from: 'lesson-intervals-by-ear',
    fromKind: 'lesson',
    to: 'lesson-ear-training-audiation',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Recognizing intervals by ear builds inner-hearing retention for longer phrases.',
    pathwayId: 'aural',
  },
  {
    id: 'edge-intervals-to-mss',
    from: 'lesson-intervals-foundations',
    fromKind: 'lesson',
    to: 'lesson-motifs-steps-skips',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Distinguishing steps and skips supplies building blocks for early motif invention.',
    pathwayId: 'creativity',
  },
  {
    id: 'edge-intervals-to-isr',
    from: 'lesson-intervals-foundations',
    fromKind: 'lesson',
    to: 'lesson-interval-sight-reading',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Line-to-line and space-to-space interval sight enables contour reading without letter naming.',
    pathwayId: 'reading',
  },
  {
    id: 'edge-fnm-to-isr',
    from: 'lesson-first-notated-melodies',
    fromKind: 'lesson',
    to: 'lesson-interval-sight-reading',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Stepwise melody reading generalizes directly to reading skips and contour leaps.',
    pathwayId: 'reading',
  },
  {
    id: 'edge-intervals-to-msf',
    from: 'lesson-intervals-foundations',
    fromKind: 'lesson',
    to: 'lesson-major-scale-formula',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Whole steps and half steps define the W–W–H–W–W–W–H major scale formula.',
    pathwayId: 'harmony',
  },
  {
    id: 'edge-msf-to-mks',
    from: 'lesson-major-scale-formula',
    fromKind: 'lesson',
    to: 'lesson-major-key-signatures',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Scale whole/half-step construction explains why G, F, D, and Bb Major carry sharps or flats.',
    pathwayId: 'harmony',
  },
  {
    id: 'edge-accidentals-to-mks',
    from: 'lesson-accidentals',
    fromKind: 'lesson',
    to: 'lesson-major-key-signatures',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Sharp and flat fluency transfers into persistent key signature reading.',
    pathwayId: 'reading',
  },
  {
    id: 'edge-mks-to-circle',
    from: 'lesson-major-key-signatures',
    fromKind: 'lesson',
    to: 'lesson-major-keys-circle-of-fifths',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Familiar key signatures organize logically around the Circle of Fifths.',
    pathwayId: 'harmony',
  },
  {
    id: 'edge-mks-to-kasr',
    from: 'lesson-major-key-signatures',
    fromKind: 'lesson',
    to: 'lesson-key-aware-sight-reading',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Key-signature memory governs automatic sharps and flats while sight-reading.',
    pathwayId: 'reading',
  },
  {
    id: 'edge-isr-to-kasr',
    from: 'lesson-interval-sight-reading',
    fromKind: 'lesson',
    to: 'lesson-key-aware-sight-reading',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Contour interval reading pairs with key awareness for fluent sight-reading.',
    pathwayId: 'reading',
  },
  {
    id: 'edge-triads-to-dat',
    from: 'lesson-triads',
    fromKind: 'lesson',
    to: 'lesson-diminished-augmented-triads',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Comparing major and minor third stacks leads naturally into diminished and augmented triads.',
    pathwayId: 'harmony',
  },
  {
    id: 'edge-functions-to-civ',
    from: 'lesson-harmonic-functions-cadences',
    fromKind: 'lesson',
    to: 'lesson-cadences-i-iv-v-i',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Tonic, subdominant, and dominant theory directly guides authentic and plagal cadence performance.',
    pathwayId: 'harmony',
  },
  {
    id: 'edge-waltz-to-atc',
    from: 'lesson-waltz-feel',
    fromKind: 'lesson',
    to: 'lesson-accompaniment-texture-choice',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Contrasting 3/4 waltz pulse against block and Alberti accompaniment shapes musical texture choices.',
    pathwayId: 'technique',
  },
  {
    id: 'edge-alberti-to-atc',
    from: 'lesson-alberti-bass',
    fromKind: 'lesson',
    to: 'lesson-accompaniment-texture-choice',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Broken-chord command informs choosing an idiomatic left-hand texture.',
    pathwayId: 'technique',
  },
  {
    id: 'edge-minor-to-mkrm',
    from: 'lesson-harmonic-minor',
    fromKind: 'lesson',
    to: 'lesson-minor-keys-relative-major',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Comparing minor scale color reinforces identifying relative minor key signatures.',
    pathwayId: 'harmony',
  },
  {
    id: 'edge-circle-to-mkrm',
    from: 'lesson-major-keys-circle-of-fifths',
    fromKind: 'lesson',
    to: 'lesson-minor-keys-relative-major',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Major key signatures link directly to relative minors three semitones below.',
    pathwayId: 'harmony',
  },
  {
    id: 'edge-fia-to-pdv',
    from: 'lesson-finger-independence-articulation',
    fromKind: 'lesson',
    to: 'lesson-phrasing-dynamics-voicing',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Finger control and relaxed key release make cantabile melody-over-accompaniment voicing possible.',
    pathwayId: 'technique',
  },
  {
    id: 'edge-srf-to-src',
    from: 'lesson-sight-reading-fluency',
    fromKind: 'lesson',
    to: 'lesson-sight-reading-continuity',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Pre-read scanning sets up uninterrupted forward eye motion and pulse recovery.',
    pathwayId: 'reading',
  },
  {
    id: 'edge-kasr-to-src',
    from: 'lesson-key-aware-sight-reading',
    fromKind: 'lesson',
    to: 'lesson-sight-reading-continuity',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Key-signature habit keeps sight-reading smooth across accidentals and key changes.',
    pathwayId: 'reading',
  },
  {
    id: 'edge-src-to-bridge',
    from: 'lesson-sight-reading-continuity',
    fromKind: 'lesson',
    to: 'lesson-repertoire-bridge',
    toKind: 'lesson',
    type: 'supports',
    reason: 'Steady forward pulse carries pattern scanning cleanly into broken-chord repertoire.',
    pathwayId: 'reading',
  },
  {
    id: 'edge-functions-to-ccl',
    from: 'lesson-harmonic-functions-cadences',
    fromKind: 'lesson',
    to: 'lesson-chord-cadence-listening',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Knowing Tonic, Subdominant, and Dominant roles trains hearing authentic vs. plagal cadences.',
    pathwayId: 'aural',
  },
  {
    id: 'edge-ibe-to-ccl',
    from: 'lesson-intervals-by-ear',
    fromKind: 'lesson',
    to: 'lesson-chord-cadence-listening',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Hearing major vs. minor 3rds supports distinguishing triad qualities and harmonic resolution.',
    pathwayId: 'aural',
  },
  {
    id: 'edge-sevenths-to-iiv',
    from: 'lesson-seventh-chords',
    fromKind: 'lesson',
    to: 'lesson-ii-v-i-guide-tones',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Constructing Dm7, G7, and Cmaj7 prepares smooth 3rd–7th guide-tone voice leading.',
    pathwayId: 'harmony',
  },
  {
    id: 'edge-blues-to-ssv',
    from: 'lesson-blues-swing',
    fromKind: 'lesson',
    to: 'lesson-shuffle-shell-voicings',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Understanding 12-bar blues harmony pairs with swung left-hand shell voicings.',
    pathwayId: 'rhythm',
  },
  {
    id: 'edge-atc-to-saa',
    from: 'lesson-accompaniment-texture-choice',
    fromKind: 'lesson',
    to: 'lesson-style-aware-accompaniment',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Basic texture selection expands into matching Classical, Waltz, Pop, and Blues idioms.',
    pathwayId: 'creativity',
  },
  {
    id: 'edge-blues-to-saa',
    from: 'lesson-blues-swing',
    fromKind: 'lesson',
    to: 'lesson-style-aware-accompaniment',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Blues rhythmic shells round out comparative accompaniment idioms.',
    pathwayId: 'creativity',
  },
  {
    id: 'edge-improv-to-mv',
    from: 'lesson-improvisation-motifs',
    fromKind: 'lesson',
    to: 'lesson-motif-variation',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Question-and-answer phrase creation prepares melodic sequence, transposition, and variation.',
    pathwayId: 'creativity',
  },
  {
    id: 'edge-mss-to-mv',
    from: 'lesson-motifs-steps-skips',
    fromKind: 'lesson',
    to: 'lesson-motif-variation',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Early step/skip motif sensitivity enriches intentional contour and rhythmic variations.',
    pathwayId: 'creativity',
  },
  {
    id: 'edge-improv-to-ioh',
    from: 'lesson-improvisation-motifs',
    fromKind: 'lesson',
    to: 'lesson-improvising-over-harmony',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Melodic phrase instincts connect to targeting chord tones across changing I–IV–V–I harmonies.',
    pathwayId: 'creativity',
  },
  {
    id: 'edge-civ-to-ioh',
    from: 'lesson-cadences-i-iv-v-i',
    fromKind: 'lesson',
    to: 'lesson-improvising-over-harmony',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'I–IV–V–I chord awareness anchors harmonic landing notes during improvisation.',
    pathwayId: 'harmony',
  },
  {
    id: 'edge-mai-to-irp',
    from: 'lesson-musical-analysis-independence',
    fromKind: 'lesson',
    to: 'lesson-independent-repertoire-project',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Score analysis skills guide building an independent practice plan for a full repertoire piece.',
    pathwayId: 'reading',
  },
  {
    id: 'edge-bridge-to-irp',
    from: 'lesson-repertoire-bridge',
    fromKind: 'lesson',
    to: 'lesson-independent-repertoire-project',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Pattern transfer habits carry into self-directed repertoire preparation.',
    pathwayId: 'reading',
  },
  {
    id: 'edge-aba-to-ocp',
    from: 'lesson-composition-aba-form',
    fromKind: 'lesson',
    to: 'lesson-original-composition-portfolio',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'A–B–A ternary composition directly launches revising and polishing an original portfolio piece.',
    pathwayId: 'creativity',
  },
  {
    id: 'edge-mv-to-ocp',
    from: 'lesson-motif-variation',
    fromKind: 'lesson',
    to: 'lesson-original-composition-portfolio',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Motif development techniques unify longer original works.',
    pathwayId: 'creativity',
  },
  {
    id: 'edge-irp-to-fmc',
    from: 'lesson-independent-repertoire-project',
    fromKind: 'lesson',
    to: 'lesson-final-musicianship-capstone',
    toKind: 'lesson',
    type: 'required-prerequisite',
    reason: 'Independent repertoire planning leads directly into the integrated Final Musicianship Capstone.',
    pathwayId: 'creativity',
  },
  {
    id: 'edge-ocp-to-fmc',
    from: 'lesson-original-composition-portfolio',
    fromKind: 'lesson',
    to: 'lesson-final-musicianship-capstone',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Original portfolio revision strengthens integrated performance, improvisation, and analysis.',
    pathwayId: 'creativity',
  },
  {
    id: 'edge-counterpoint-to-fmc',
    from: 'lesson-counterpoint',
    fromKind: 'lesson',
    to: 'lesson-final-musicianship-capstone',
    toKind: 'lesson',
    type: 'recommended-prerequisite',
    reason: 'Two-part polyphonic control supports balanced capstone execution.',
    pathwayId: 'technique',
  },
  // Level 1–3 Study Etude Application-Transfer Edges (linking all 17 BUILTIN_REPERTOIRE pieces)
  {
    id: 'edge-rh5-transfer-etude-l1',
    from: 'lesson-rh-five-finger',
    fromKind: 'lesson',
    to: 'etude-l1-landmarks-pulse',
    toKind: 'repertoire',
    type: 'application-transfer',
    reason: 'Apply relaxed C4–G4 hand balance inside the Level 1 Landmarks & Pulse Etude.',
  },
  {
    id: 'edge-ple-transfer-etude-l1',
    from: 'lesson-pulse-listening-echo',
    fromKind: 'lesson',
    to: 'etude-l1-landmarks-pulse',
    toKind: 'repertoire',
    type: 'application-transfer',
    reason: 'Maintain steady beat and contour clarity in the Level 1 Landmarks & Pulse Etude.',
  },
  {
    id: 'edge-fnm-transfer-etude-l2',
    from: 'lesson-first-notated-melodies',
    fromKind: 'lesson',
    to: 'etude-l2-first-melodies',
    toKind: 'repertoire',
    type: 'application-transfer',
    reason: 'Read stepwise treble and bass melodies cleanly in the Level 2 First Melodies Etude.',
  },
  {
    id: 'edge-sthr-transfer-etude-l3',
    from: 'lesson-short-two-hand-reading',
    fromKind: 'lesson',
    to: 'etude-l3-two-hand-study',
    toKind: 'repertoire',
    type: 'application-transfer',
    reason: 'Coordinate right-hand melody with steady bass anchors in the Level 3 Two-Hand Study.',
  },
];

export function validateCurriculumGraph(
  lessons: readonly Lesson[],
  skills: readonly SkillDefinition[] = SKILL_CATALOG,
  repertoire: readonly Piece[] = BUILTIN_REPERTOIRE,
  edges: readonly CurriculumEdge[] = CURRICULUM_EDGES
): CurriculumGraphValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const lessonIds = new Set<string>();
  for (const lesson of lessons) {
    if (lessonIds.has(lesson.id)) {
      errors.push(`Duplicate lesson node ID "${lesson.id}".`);
    }
    lessonIds.add(lesson.id);
  }

  const skillIds = new Set(skills.map((s) => s.id));
  const pieceIds = new Set(repertoire.map((p) => p.id));

  const nodeExists = (id: string, kind: CurriculumEdge['fromKind']): boolean => {
    if (kind === 'lesson') return lessonIds.has(id);
    if (kind === 'skill') return skillIds.has(id);
    return pieceIds.has(id);
  };

  const edgeIds = new Set<string>();
  const prereqAdj = new Map<string, string[]>(); // lesson -> lessons it unlocks
  const allLessonAdj = new Map<string, string[]>(); // undirected/forward reachability across lesson edges

  for (const edge of edges) {
    if (edgeIds.has(edge.id)) {
      errors.push(`Duplicate curriculum edge ID "${edge.id}".`);
    }
    edgeIds.add(edge.id);

    if (!nodeExists(edge.from, edge.fromKind)) {
      errors.push(`Edge "${edge.id}" references missing source ${edge.fromKind} node "${edge.from}".`);
    }
    if (!nodeExists(edge.to, edge.toKind)) {
      errors.push(`Edge "${edge.id}" references missing target ${edge.toKind} node "${edge.to}".`);
    }
    if (edge.from === edge.to && edge.fromKind === edge.toKind) {
      errors.push(`Edge "${edge.id}" cannot form a self-loop on "${edge.from}".`);
    }

    if (edge.fromKind === 'lesson' && edge.toKind === 'lesson') {
      if (
        edge.type === 'required-prerequisite' ||
        edge.type === 'recommended-prerequisite'
      ) {
        const list = prereqAdj.get(edge.from) ?? [];
        list.push(edge.to);
        prereqAdj.set(edge.from, list);
      }
      const fwd = allLessonAdj.get(edge.from) ?? [];
      fwd.push(edge.to);
      allLessonAdj.set(edge.from, fwd);
    }
  }

  // Cycle detection on prerequisite DAG (required + recommended edges)
  const visitState = new Map<string, 'visiting' | 'visited'>();
  const hasPrereqCycle = (id: string): boolean => {
    const st = visitState.get(id);
    if (st === 'visiting') return true;
    if (st === 'visited') return false;
    visitState.set(id, 'visiting');
    for (const nextId of prereqAdj.get(id) ?? []) {
      if (hasPrereqCycle(nextId)) return true;
    }
    visitState.set(id, 'visited');
    return false;
  };

  for (const lid of lessonIds) {
    if (hasPrereqCycle(lid)) {
      errors.push(`Cycle detected in prerequisite graph involving lesson "${lid}".`);
      break;
    }
  }

  const resolveMeta = (lesson: Lesson | LessonSummaryMetadata) => {
    const meta = LESSON_METADATA_BY_ID.get(lesson.id);
    const levelId = lesson.levelId ?? meta?.levelId ?? 1;
    const primaryDomain = lesson.primaryDomain ?? meta?.primaryDomain ?? 'A';
    const domains = lesson.domains ?? meta?.domains ?? [primaryDomain];
    return {
      ...lesson,
      levelId,
      primaryDomain,
      domains,
      repertoireLinks: 'repertoireLinks' in lesson && lesson.repertoireLinks ? lesson.repertoireLinks : [],
      followUpSkillId: 'followUpSkillId' in lesson ? lesson.followUpSkillId : undefined,
      followUpPieceId: 'followUpPieceId' in lesson ? lesson.followUpPieceId : undefined,
    };
  };

  // Reachability from Level 1 roots (or first lesson fallback)
  const normalizedLessons = lessons.map(resolveMeta);
  const rootIds = normalizedLessons
    .filter((l) => l.levelId === 1 || l.id === 'lesson-middle-c')
    .map((l) => l.id);
  const reachable = new Set<string>(rootIds);
  const queue = [...rootIds];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const nextId of allLessonAdj.get(curr) ?? []) {
      if (!reachable.has(nextId)) {
        reachable.add(nextId);
        queue.push(nextId);
      }
    }
  }

  for (const lid of lessonIds) {
    if (!reachable.has(lid)) {
      errors.push(`Lesson node "${lid}" is unreachable from Level 1 curriculum roots.`);
    }
  }

  // Verify lesson -> skill & repertoire references
  for (const lesson of normalizedLessons) {
    const mapping = getLessonSkillMapping(lesson.id);
    if (!mapping) {
      errors.push(`Lesson "${lesson.id}" is missing from LESSON_SKILL_MAPPINGS.`);
    } else {
      for (const sid of [...mapping.primarySkillIds, ...mapping.supportingSkillIds]) {
        if (!skillIds.has(sid)) {
          errors.push(`Lesson "${lesson.id}" skill mapping references unknown skill "${sid}".`);
        }
      }
    }
    if (lesson.followUpSkillId && !skillIds.has(lesson.followUpSkillId)) {
      errors.push(`Lesson "${lesson.id}" references unknown followUpSkillId "${lesson.followUpSkillId}".`);
    }
    if (lesson.followUpPieceId && !pieceIds.has(lesson.followUpPieceId)) {
      errors.push(`Lesson "${lesson.id}" references unknown followUpPieceId "${lesson.followUpPieceId}".`);
    }
    for (const link of lesson.repertoireLinks) {
      if (!pieceIds.has(link.pieceId)) {
        errors.push(`Lesson "${lesson.id}" repertoire link references unknown piece "${link.pieceId}".`);
      }
    }
  }

  // Warn about unmapped active skills (non-fatal informational warning for curriculum authoring)
  const mappedSkills = new Set<string>();
  for (const m of LESSON_SKILL_MAPPINGS) {
    for (const sid of [...m.primarySkillIds, ...m.supportingSkillIds]) mappedSkills.add(sid);
  }
  for (const skill of skills) {
    if (skill.availableAtLaunch && !mappedSkills.has(skill.id)) {
      warnings.push(`Enabled skill "${skill.id}" is not yet directly mapped in LESSON_SKILL_MAPPINGS.`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export function getLessonGraphContext(params: {
  lessonId: string;
  lessons: ReadonlyArray<Lesson | LessonSummaryMetadata>;
  completedLessonIds: readonly string[];
  evidenceMap?: Readonly<Record<string, SkillEvidence>>;
  repertoire?: readonly Piece[];
  edges?: readonly CurriculumEdge[];
}): LessonGraphContext {
  const {
    lessonId,
    lessons,
    completedLessonIds,
    evidenceMap = {},
    repertoire = BUILTIN_REPERTOIRE,
    edges = CURRICULUM_EDGES,
  } = params;

  const completedSet = new Set(completedLessonIds);
  const lessonById = new Map(lessons.map((l) => [l.id, l]));
  const pieceById = new Map(repertoire.map((p) => [p.id, p]));

  const resolveTitle = (id: string, kind: CurriculumEdge['fromKind']): string => {
    if (kind === 'lesson') return lessonById.get(id)?.title ?? id;
    if (kind === 'skill') return getSkillDefinition(id)?.title ?? id;
    return pieceById.get(id)?.title ?? id;
  };

  const isSatisfied = (id: string, kind: CurriculumEdge['fromKind']): boolean => {
    if (kind === 'lesson') return completedSet.has(id);
    if (kind === 'skill') {
      const st = evidenceMap[id]?.estimatedStatus;
      return st === 'developing' || st === 'consistent' || st === 'fluent' || (evidenceMap[id]?.attempts ?? 0) >= 2;
    }
    return false;
  };

  const toItem = (
    edge: CurriculumEdge,
    nodeId: string,
    nodeKind: CurriculumEdge['fromKind'],
    edgeType: CurriculumEdgeType
  ): LessonPrerequisiteStatusItem => ({
    nodeId,
    nodeKind,
    title: resolveTitle(nodeId, nodeKind),
    edgeType,
    reason: edge.reason,
    satisfied: isSatisfied(nodeId, nodeKind),
    skillStatus: nodeKind === 'skill' ? evidenceMap[nodeId]?.estimatedStatus : undefined,
  });

  const requiredPrerequisites: LessonPrerequisiteStatusItem[] = [];
  const recommendedPrerequisites: LessonPrerequisiteStatusItem[] = [];
  const coRequisites: LessonPrerequisiteStatusItem[] = [];
  const supports: LessonPrerequisiteStatusItem[] = [];
  const applications: LessonPrerequisiteStatusItem[] = [];
  const suggestedNextLessonIds: string[] = [];

  for (const edge of edges) {
    if (edge.to === lessonId && edge.toKind === 'lesson') {
      if (edge.type === 'required-prerequisite') {
        requiredPrerequisites.push(toItem(edge, edge.from, edge.fromKind, edge.type));
      } else if (edge.type === 'recommended-prerequisite') {
        recommendedPrerequisites.push(toItem(edge, edge.from, edge.fromKind, edge.type));
      } else if (edge.type === 'co-requisite') {
        coRequisites.push(toItem(edge, edge.from, edge.fromKind, edge.type));
      } else if (edge.type === 'supports') {
        supports.push(toItem(edge, edge.from, edge.fromKind, edge.type));
      }
    } else if (edge.from === lessonId && edge.fromKind === 'lesson') {
      if (edge.type === 'co-requisite') {
        coRequisites.push(toItem(edge, edge.to, edge.toKind, edge.type));
      } else if (edge.type === 'supports') {
        supports.push(toItem(edge, edge.to, edge.toKind, edge.type));
      } else if (edge.type === 'application-transfer') {
        applications.push(toItem(edge, edge.to, edge.toKind, edge.type));
      } else if (
        edge.toKind === 'lesson' &&
        (edge.type === 'required-prerequisite' || edge.type === 'recommended-prerequisite')
      ) {
        if (!suggestedNextLessonIds.includes(edge.to)) {
          suggestedNextLessonIds.push(edge.to);
        }
      }
    }
  }

  const missingRequired = requiredPrerequisites.some((p) => !p.satisfied);
  const missingRecommended = recommendedPrerequisites.some((p) => !p.satisfied);

  const readiness: LessonGraphContext['readiness'] = missingRequired
    ? 'prerequisites-missing'
    : missingRecommended
      ? 'recommended-review'
      : 'ready';

  return {
    lessonId,
    readiness,
    requiredPrerequisites,
    recommendedPrerequisites,
    coRequisites,
    supports,
    applications,
    suggestedNextLessonIds,
  };
}

function resolveLessonDomainsAndLevel(lesson: Lesson | LessonSummaryMetadata): {
  primaryDomain: CurriculumDomainId;
  domains: readonly CurriculumDomainId[];
  levelId: CurriculumLevelId;
} {
  const meta = LESSON_METADATA_BY_ID.get(lesson.id);
  const primaryDomain = lesson.primaryDomain ?? meta?.primaryDomain ?? 'A';
  const domains = lesson.domains ?? meta?.domains ?? [primaryDomain];
  const levelId = lesson.levelId ?? meta?.levelId ?? 1;
  return { primaryDomain, domains, levelId };
}

export function filterLessonsByDomain(
  lessons: readonly Lesson[],
  domainId: CurriculumDomainId
): Lesson[] {
  return lessons.filter((l) => resolveLessonDomainsAndLevel(l).domains.includes(domainId));
}

export function filterLessonsByLevel(
  lessons: readonly Lesson[],
  levelId: CurriculumLevelId
): Lesson[] {
  return lessons.filter((l) => resolveLessonDomainsAndLevel(l).levelId === levelId);
}

export interface CurriculumDomainOverview {
  domainId: CurriculumDomainId;
  code: string;
  title: string;
  totalLessons: number;
  completedLessons: number;
}

export interface CurriculumLevelOverview {
  levelId: CurriculumLevelId;
  title: string;
  outcome: string;
  totalLessons: number;
  completedLessons: number;
  readyLessons: number;
}

export interface CurriculumOverviewStats {
  totalLessons: number;
  completedLessons: number;
  completionPct: number;
  currentLevelId: CurriculumLevelId;
  domains: CurriculumDomainOverview[];
  levels: CurriculumLevelOverview[];
  skillsMasteredCount: number;
  skillsPracticedCount: number;
}

export interface CurriculumLessonRecommendation {
  lessonId: string;
  order: number;
  title: string;
  levelId: CurriculumLevelId;
  primaryDomain: CurriculumDomainId;
  readiness: LessonGraphContext['readiness'];
  reason: string;
  matchedSkillIds: string[];
  priorityScore: number;
}

const DOMAIN_IDS: readonly CurriculumDomainId[] = ['A', 'B', 'C', 'D', 'E'];

const DOMAIN_META: Readonly<Record<CurriculumDomainId, { code: string; title: string }>> = {
  A: { code: 'Domain A', title: 'Music Literacy' },
  B: { code: 'Domain B', title: 'Piano Technique & Motor Development' },
  C: { code: 'Domain C', title: 'Music Theory' },
  D: { code: 'Domain D', title: 'Aural Skills & Musicianship' },
  E: { code: 'Domain E', title: 'Creativity & Musical Independence' },
};

export function getPathwaysForLesson(lessonId: string): CurriculumPathwayDefinition[] {
  return CURRICULUM_PATHWAYS.filter((pathway) => pathway.lessonIds.includes(lessonId));
}

export function filterLessonsByPathway(
  lessons: readonly Lesson[],
  pathwayId: CurriculumPathwayId
): Lesson[] {
  const pathway = CURRICULUM_PATHWAYS.find((p) => p.id === pathwayId);
  if (!pathway) return [];
  const orderIndex = new Map(pathway.lessonIds.map((id, idx) => [id, idx]));
  return lessons
    .filter((l) => orderIndex.has(l.id))
    .sort((a, b) => (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0));
}

const LEVEL_META: ReadonlyArray<{ id: CurriculumLevelId; title: string; outcome: string }> =
  CURRICULUM_LEVELS;

export function getCurriculumOverviewStats(params: {
  lessons: ReadonlyArray<Lesson | LessonSummaryMetadata>;
  completedLessonIds: readonly string[];
  evidenceMap?: Readonly<Record<string, SkillEvidence>>;
  edges?: readonly CurriculumEdge[];
}): CurriculumOverviewStats {
  const { lessons, completedLessonIds, evidenceMap = {}, edges = CURRICULUM_EDGES } = params;
  const completedSet = new Set(completedLessonIds);
  const normalizedList = lessons.map((lesson) => ({
    lesson,
    normalized: resolveLessonDomainsAndLevel(lesson),
  }));

  const domains: CurriculumDomainOverview[] = DOMAIN_IDS.map((domainId) => {
    const matching = normalizedList.filter(
      ({ normalized }) =>
        normalized.primaryDomain === domainId || normalized.domains.includes(domainId)
    );
    const completed = matching.filter(({ lesson }) => completedSet.has(lesson.id)).length;
    return {
      domainId,
      code: DOMAIN_META[domainId].code,
      title: DOMAIN_META[domainId].title,
      totalLessons: matching.length,
      completedLessons: completed,
    };
  });

  const levels: CurriculumLevelOverview[] = LEVEL_META.map((lvl) => {
    const matching = normalizedList.filter(({ normalized }) => normalized.levelId === lvl.id);
    const completed = matching.filter(({ lesson }) => completedSet.has(lesson.id)).length;
    const readyLessons = matching.filter(({ lesson }) => {
      if (completedSet.has(lesson.id)) return false;
      const ctx = getLessonGraphContext({
        lessonId: lesson.id,
        lessons,
        completedLessonIds,
        evidenceMap,
        edges,
      });
      return ctx.readiness !== 'prerequisites-missing';
    }).length;
    return {
      levelId: lvl.id,
      title: lvl.title,
      outcome: lvl.outcome,
      totalLessons: matching.length,
      completedLessons: completed,
      readyLessons,
    };
  });

  const currentLevelEntry = levels.find((l) => l.totalLessons > 0 && l.completedLessons < l.totalLessons);
  const currentLevelId: CurriculumLevelId = currentLevelEntry ? currentLevelEntry.levelId : 12;

  let skillsMasteredCount = 0;
  let skillsPracticedCount = 0;
  for (const skill of SKILL_CATALOG) {
    const ev = evidenceMap[skill.id];
    if (!ev) continue;
    if (ev.attempts > 0) skillsPracticedCount += 1;
    if (ev.estimatedStatus === 'consistent' || ev.estimatedStatus === 'fluent') {
      skillsMasteredCount += 1;
    }
  }

  const completedCount = lessons.filter((l) => completedSet.has(l.id)).length;
  const totalLessons = lessons.length;

  return {
    totalLessons,
    completedLessons: completedCount,
    completionPct: totalLessons > 0 ? Math.round((completedCount / totalLessons) * 100) : 0,
    currentLevelId,
    domains,
    levels,
    skillsMasteredCount,
    skillsPracticedCount,
  };
}

export function getRecommendedNextLessons(params: {
  lessons: ReadonlyArray<Lesson | LessonSummaryMetadata>;
  completedLessonIds: readonly string[];
  evidenceMap?: Readonly<Record<string, SkillEvidence>>;
  focusSkillId?: string;
  limit?: number;
  edges?: readonly CurriculumEdge[];
}): CurriculumLessonRecommendation[] {
  const {
    lessons,
    completedLessonIds,
    evidenceMap = {},
    focusSkillId,
    limit = 3,
    edges = CURRICULUM_EDGES,
  } = params;

  const completedSet = new Set(completedLessonIds);
  const uncompleted = lessons.filter((l) => !completedSet.has(l.id));
  if (uncompleted.length === 0) return [];

  const scored: CurriculumLessonRecommendation[] = uncompleted.map((lesson) => {
    const normalized = resolveLessonDomainsAndLevel(lesson);
    const ctx = getLessonGraphContext({
      lessonId: lesson.id,
      lessons,
      completedLessonIds,
      evidenceMap,
      edges,
    });
    const mapping = getLessonSkillMapping(lesson.id);
    const matchedSkillIds = mapping
      ? [...mapping.primarySkillIds, ...mapping.supportingSkillIds]
      : [];

    let score = 0;
    if (ctx.readiness === 'ready') score += 60;
    else if (ctx.readiness === 'recommended-review') score += 38;
    else score += 5;

    const satisfiedReq = ctx.requiredPrerequisites.find((p) => p.satisfied);
    const satisfiedRec = ctx.recommendedPrerequisites.find((p) => p.satisfied);
    const satisfiedCoReq = ctx.coRequisites.find((c) => c.satisfied);

    if (satisfiedCoReq) score += 14;
    if (satisfiedReq) score += 10;

    if (focusSkillId && matchedSkillIds.includes(focusSkillId)) {
      score += mapping?.primarySkillIds.includes(focusSkillId) ? 45 : 32;
    }

    const hasWeakLinkedSkill = (mapping?.primarySkillIds ?? []).some((sid) => {
      const ev = evidenceMap[sid];
      return (
        ev &&
        ev.attempts > 0 &&
        (ev.estimatedStatus === 'needs-review' ||
          (ev.recentAccuracy !== null && ev.recentAccuracy < 0.78))
      );
    });
    if (hasWeakLinkedSkill) score += 12;

    // Gentle progression preference for earlier levels and curriculum order
    score -= normalized.levelId * 2.5 + lesson.order * 0.15;

    const domainMeta = DOMAIN_META[normalized.primaryDomain];
    let reason: string;
    if (focusSkillId && matchedSkillIds.includes(focusSkillId)) {
      const skillTitle = getSkillDefinition(focusSkillId)?.title ?? focusSkillId;
      reason = `Explains core concepts behind ${skillTitle} in Level ${normalized.levelId} (${domainMeta.code}).`;
    } else if (hasWeakLinkedSkill) {
      reason = `Reviews conceptual foundations for skills currently needing reinforcement in ${domainMeta.code}.`;
    } else if (satisfiedCoReq) {
      reason = `Pairs directly alongside "${satisfiedCoReq.title}" in Level ${normalized.levelId}.`;
    } else if (satisfiedReq) {
      reason = `Unlocked after "${satisfiedReq.title}" — natural next step in ${domainMeta.title}.`;
    } else if (satisfiedRec) {
      reason = `Builds naturally on "${satisfiedRec.title}" in Level ${normalized.levelId}.`;
    } else if (normalized.levelId === 1) {
      reason = `Foundational Level 1 entry point in ${domainMeta.title}.`;
    } else {
      reason = `Ready next lesson in Level ${normalized.levelId} (${domainMeta.title}).`;
    }

    return {
      lessonId: lesson.id,
      order: lesson.order,
      title: lesson.title,
      levelId: normalized.levelId,
      primaryDomain: normalized.primaryDomain,
      readiness: ctx.readiness,
      reason,
      matchedSkillIds,
      priorityScore: Math.round(score * 100) / 100,
    };
  });

  const readyFirst = scored.filter((item) => item.readiness !== 'prerequisites-missing');
  const pool = readyFirst.length > 0 ? readyFirst : scored;

  pool.sort((a, b) => {
    if (Math.abs(b.priorityScore - a.priorityScore) > 1e-6) {
      return b.priorityScore - a.priorityScore;
    }
    return a.order - b.order;
  });

  return pool.slice(0, Math.max(1, limit));
}

