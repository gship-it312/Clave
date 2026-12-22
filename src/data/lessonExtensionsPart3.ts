import type { LessonPedagogicalMetadata } from '../learning/curriculumTypes';
import { demoNotes, rhythmEv } from './lessonExtensionsHelpers';

export const LESSON_EXTENSIONS_PART_3: Readonly<Record<string, LessonPedagogicalMetadata>> = {
  'lesson-waltz-feel': {
    overrideTitle: '3/4 Waltz Bass & Chord Response',
    primaryDomain: 'B',
    domains: ['B'],
    levelId: 7,
    difficultyBand: [5, 6],
    disciplineStyle: 'technique',
    learningObjectives: [
      'Internalize the asymmetric 3/4 waltz pulse: Strong (1) – Light (2) – Light (3).',
      'Coordinate left-hand bass-plus-chord accompaniment ("oom-pah-pah") against a lyrical right hand.',
      'Hold dotted half notes smoothly across full 3-beat measures.',
    ],
    pedagogicalRationale:
      'Triple meter shifts rhythmic gravity away from four-beat symmetry. Feeling the buoyant bounce of beat 1 into light beats 2 and 3 brings elegance to dances and waltzes.',
    outcomeTags: ['triple-meter-3-4', 'oom-pah-pah', 'dotted-half-note'],
    sections: [
      {
        id: 'wz-rhythm',
        kind: 'visual-audio-demo',
        title: '3/4 Meter Architecture: Bass (1) – Chord (2) – Chord (3)',
        description:
          'Each bar contains 3 quarter beats. Give beat 1 gentle weight in the bass and keep beats 2–3 crisp and light.',
        visual: {
          kind: 'rhythm',
          timeSignature: [3, 4],
          rhythmEvents: [
            rhythmEv(0, 'quarter', 1, false, 0, 3),
            rhythmEv(1, 'quarter', 1, false, 0, 3),
            rhythmEv(2, 'quarter', 1, false, 0, 3),
            rhythmEv(0, 'dotted-half', 3, false, 1, 3),
          ],
          caption: 'Bar 1: Three quarter beats (1 – 2 – 3). Bar 2: Dotted half note lasting all 3 beats.',
        },
        audioNotes: [48, 52, 55, 52, 55],
        audioLabel: 'Hear 3/4 Waltz Pulse',
      },
      {
        id: 'wz-check',
        kind: 'knowledge-check',
        title: '3/4 Dotted Half Check',
        check: {
          id: 'wz-kc-dot',
          kind: 'multiple-choice',
          prompt: 'How many beats does a dotted half note receive in 3/4 time?',
          isFormativeOnly: true,
          requiredForCompletion: true,
          options: [
            { id: '2', label: '2 beats' },
            { id: '3', label: '3 beats (entire 3/4 measure)' },
            { id: '4', label: '4 beats' },
          ],
          correctOptionId: '3',
          explanation: 'A dot adds half the note’s value: 2 beats + 1 beat = 3 beats, filling one complete 3/4 bar.',
        },
      },
      {
        id: 'wz-mistakes',
        kind: 'common-mistakes',
        title: 'Common Mistakes & Relaxed Arm Weight',
        items: [
          {
            mistake: 'Stabbing beats 2 and 3 as loudly as beat 1 or tensing the left wrist during bass-to-chord shifts.',
            correction: 'Use gentle arm weight on beat 1 and bounce lightly off the fingertips on beats 2 and 3.',
          },
        ],
        motorSafetyNote:
          'Move your left forearm laterally in one smooth arc between bass root and inner chord rather than stretching fingers rigidly across wide spans.',
      },
      {
        id: 'wz-summary',
        kind: 'summary-reflection',
        title: 'Summary',
        takeaways: [
          '3/4 follows ONE–two–three gravity rather than equal accents.',
          'Lighter off-beat chords on 2 and 3 give the waltz lift.',
        ],
        reflectionQuestion: 'Try swaying gently on beat 1 of each bar as you play the waltz drill.',
      },
    ],
    repertoireLinks: [
      {
        pieceId: 'satie-gymnopedie-1',
        role: 'apply',
        title: 'Gymnopédie No. 1 (3/4 Waltz)',
        studyPrompt: 'Feel how Satie uses the same Bass (1) → Chord (2) → Sustained Decay (3) 3/4 texture.',
      },
    ],
    independentTransferNote: 'Coordinate a quiet bass-chord-chord waltz pattern with eyes glancing mostly at the right-hand melody.',
    assessmentPolicy: {
      completionRule: 'Pass the 3/4 check and play the waltz drill at >= 75% accuracy.',
      minimumDrillAccuracyPct: 75,
      requiredKnowledgeCheckIds: ['wz-kc-dot'],
      separatesCompletionFromMastery: true,
      measurableViaMidi: true,
      assessmentBasis: 'partially-measurable',
      honestMeasurementBounds: 'MIDI tracks chord accuracy and triple-meter timing; left-hand lateral forearm ease and beat-1 weight versus light beats 2–3 are self-monitored.',
      measurementNote: 'Triple meter rhythm drills continue in Practice.',
    },
  },

  'lesson-syncopation': {
    overrideTitle: 'Dotted Rhythms & Off-Beat Syncopation',
    primaryDomain: 'A',
    domains: ['A', 'B', 'D'],
    levelId: 7,
    difficultyBand: [5, 7],
    disciplineStyle: 'aural',
    learningObjectives: [
      'Count eighth-note subdivisions ("1 & 2 & 3 & 4 &") smoothly.',
      'Play dotted-quarter + eighth syncopations accurately against a steady bass pulse.',
      'Hear the lift created when rhythmic emphasis anticipates a downbeat on the "&".',
    ],
    pedagogicalRationale:
      'Syncopation happens when melodic accents fall between main beats while a steady underlying pulse holds steady. Without steady internal "&" subdivisions, dotted-quarter figures collapse into triplets.',
    outcomeTags: ['eighth-subdivision', 'dotted-quarter-eighth', 'syncopation'],
    sections: [
      {
        id: 'syn-rhythm',
        kind: 'visual-audio-demo',
        title: 'Dotted Quarter + Eighth: "1 (& 2) & 3 4"',
        description:
          'Hold the dotted quarter across beats "1 & 2", then strike the anticipated eighth note right on the "&" of 2.',
        visual: {
          kind: 'rhythm',
          timeSignature: [4, 4],
          rhythmEvents: [
            rhythmEv(0, 'dotted-quarter', 1.5, false, 0, 4),
            rhythmEv(1.5, 'eighth', 0.5, false, 0, 4),
            rhythmEv(2, 'quarter', 1, false, 0, 4),
            rhythmEv(3, 'quarter', 1, false, 0, 4),
          ],
          caption: 'The dotted quarter spans 1.5 beats, placing the eighth note cleanly on "2-and".',
        },
        audioNotes: [60, 64, 67, 64],
        audioLabel: 'Hear Anticipation Lift',
      },
      {
        id: 'syn-check',
        kind: 'knowledge-check',
        title: 'Subdivision Check',
        check: {
          id: 'syn-kc-sub',
          kind: 'multiple-choice',
          prompt: 'How many eighth-note pulses equal one dotted quarter note?',
          isFormativeOnly: true,
          requiredForCompletion: true,
          options: [
            { id: '2', label: '2 eighth notes' },
            { id: '3', label: '3 eighth notes (1.5 beats)' },
            { id: '4', label: '4 eighth notes' },
          ],
          correctOptionId: '3',
          explanation: 'A quarter equals 2 eighths; adding the dot (+1 eighth) equals 3 eighth notes.',
        },
      },
      {
        id: 'syn-summary',
        kind: 'summary-reflection',
        title: 'Summary',
        takeaways: [
          'Subdividing "1 & 2 & 3 & 4 &" makes syncopation predictable.',
          'Let your left-hand quarter pulse anchor the off-beat right-hand anticipation.',
        ],
        reflectionQuestion: 'Did anchoring beat 2 with your left hand help place the "2-and" note accurately?',
      },
    ],
    repertoireLinks: [
      {
        pieceId: 'mozart-k545',
        role: 'listen',
        title: 'Sonata in C Major, K. 545',
        studyPrompt: 'Contrast crisp Baroque/Classical subdivisions with lyrical off-beat ties.',
      },
    ],
    independentTransferNote: 'Count "1 & 2 & 3 & 4 &" aloud while tapping a steady quarter pulse with your left hand and off-beat syncopations with your right.',
    assessmentPolicy: {
      completionRule: 'Pass the subdivision check and play the syncopation flow drill at >= 70% timing accuracy.',
      minimumDrillAccuracyPct: 70,
      requiredKnowledgeCheckIds: ['syn-kc-sub'],
      separatesCompletionFromMastery: true,
      measurableViaMidi: true,
      assessmentBasis: 'partially-measurable',
      honestMeasurementBounds: 'MIDI tracks off-beat onset accuracy relative to Tempo Flow; internal subdivision counting and relaxed body pulse are self-practiced.',
      measurementNote: 'Rhythm clapping and performance exercises build lasting syncopation control.',
    },
  },

  'lesson-pedaling': {
    overrideTitle: 'Damper Pedaling & Connected Legato Phrasing',
    primaryDomain: 'B',
    domains: ['B', 'D'],
    levelId: 10,
    difficultyBand: [5, 7],
    disciplineStyle: 'technique',
    learningObjectives: [
      'Understand syncopated (overlap) damper pedaling: up on the new chord, down immediately after.',
      'Hear the difference between muddy un-cleared pedal harmonies and clean harmonic changes.',
      'Apply legato finger substitution cleanly even when no pedal is held.',
    ],
    pedagogicalRationale:
      'Good pedaling is guided by your ear rather than habit. Lifting just as the new harmony speaks prevents colliding chords from blurring together.',
    outcomeTags: ['syncopated-pedal', 'clean-harmonic-change', 'ear-guided-pedal'],
    sections: [
      {
        id: 'ped-guide',
        kind: 'guided-example',
        title: 'Three-Step Syncopated Pedal Timing',
        steps: [
          { label: '1. Strike New Note/Chord', detail: 'Press the new chord cleanly with your fingers.' },
          { label: '2. Quick Up (Clear)', detail: 'Lift your foot (or Spacebar) for an instant to clear the old harmony.' },
          { label: '3. Smooth Down (Catch)', detail: 'Re-depress right away while your fingers are still holding the new chord.' },
        ],
      },
      {
        id: 'ped-check',
        kind: 'knowledge-check',
        title: 'Pedal Timing Check',
        check: {
          id: 'ped-kc-timing',
          kind: 'multiple-choice',
          prompt: 'When does your foot lift to clear the sustain pedal during smooth legato pedaling?',
          isFormativeOnly: true,
          requiredForCompletion: true,
          options: [
            { id: 'before', label: 'Long before playing the next chord, leaving an audible gap' },
            { id: 'right-on', label: 'Right as the new harmony strikes, then back down immediately to catch it' },
            { id: 'never', label: 'Keep it held down continuously across contrasting chords' },
          ],
          correctOptionId: 'right-on',
          explanation: 'Syncopated pedaling lifts just as the fingers play the new note so sound bridges seamlessly without harmonic mud.',
        },
      },
      {
        id: 'ped-mistakes',
        kind: 'common-mistakes',
        title: 'Measurement & Ear-First Reminder',
        items: [
          {
            mistake: 'Relying on the pedal as a crutch for choppy finger legato.',
            correction: 'Practice the drill dry (without pedal) first so your fingers create genuine legato.',
          },
        ],
        motorSafetyNote:
          'Notice: Clave can detect Spacebar or MIDI CC64 sustain state, but cannot verify ankle flexibility, half-pedaling depth, or acoustic room resonance. Keep your heel resting comfortably on the floor during real pedal practice.',
      },
      {
        id: 'ped-summary',
        kind: 'summary-reflection',
        title: 'Summary',
        takeaways: [
          'Finger legato comes first; pedal adds color and continuity.',
          'Listen critically for blur between chords—your ears guide clean clearing.',
        ],
        reflectionQuestion: 'Compare playing F Major legato with and without sustain pedal—can you still hear smooth phrasing without pedal?',
      },
    ],
    repertoireLinks: [
      {
        pieceId: 'satie-gymnopedie-1',
        role: 'apply',
        title: 'Gymnopédie No. 1 (Opening)',
        studyPrompt: 'Practice changing the damper pedal cleanly at the start of every measure without blurring adjacent chords.',
      },
      {
        pieceId: 'chopin-op28-4',
        role: 'transfer',
        title: 'Prelude in E Minor, Op. 28 No. 4',
        studyPrompt: 'Listen closely so subtle harmonic shifts clear cleanly under the sustained melody.',
      },
    ],
    independentTransferNote: 'Play the opening 4 bars of Gymnopédie No. 1 once dry (finger legato only) and once with ear-guided syncopated pedal changes.',
    assessmentPolicy: {
      completionRule: 'Pass the pedal timing check and play the legato F Major drill at >= 75% accuracy.',
      minimumDrillAccuracyPct: 75,
      requiredKnowledgeCheckIds: ['ped-kc-timing'],
      separatesCompletionFromMastery: true,
      measurableViaMidi: false,
      assessmentBasis: 'formative-only',
      honestMeasurementBounds: 'Clave detects binary CC64/Spacebar sustain and note pitches, but cannot verify half-pedaling depth, acoustic blur, or ankle posture.',
      measurementNote: 'Finger pitch/timing is verified; nuanced pedal clearing and ankle mechanics require ear self-review.',
    },
  },

  'lesson-harmonic-minor': {
    overrideTitle: 'Natural, Harmonic & Melodic Minor',
    primaryDomain: 'C',
    domains: ['B', 'C'],
    levelId: 8,
    difficultyBand: [6, 8],
    disciplineStyle: 'theory',
    learningObjectives: [
      'Compare Natural Minor (A–B–C–D–E–F–G–A), Harmonic Minor (raised 7th: G#), and Melodic Minor (raised 6th & 7th ascending).',
      'Hear the expressive augmented-second pull between F and G# resolving to tonic A.',
      'Build both the minor tonic (i) and major dominant (V) chords inside A Harmonic Minor.',
    ],
    pedagogicalRationale:
      'Minor tonality shifts flexibly across three complementary forms: natural for pure modal color, harmonic for strong V→i leading-tone cadences, and melodic for smooth lyrical lines.',
    outcomeTags: ['natural-minor', 'harmonic-minor', 'melodic-minor', 'raised-7th', 'leading-tone'],
    sections: [
      {
        id: 'hm-visual',
        kind: 'visual-audio-demo',
        title: 'Natural vs. Harmonic vs. Melodic Minor (G♮ vs. G# vs. F#–G#)',
        description:
          'Compare A Natural Minor (all white keys) against A Harmonic Minor (raised 7th G# creating a 3-semitone leap F→G#). Ascending Melodic Minor also raises F→F# to smooth that leap!',
        comparison: {
          labelA: 'A Natural Minor (G♮)',
          notesA: [69, 71, 72, 74, 76, 77, 79, 81],
          labelB: 'A Harmonic Minor (G# leading tone)',
          notesB: [69, 71, 72, 74, 76, 77, 80, 81],
          prompt: 'Listen closely to the final two notes (G→A vs G#→A).',
        },
      },
      {
        id: 'hm-check',
        kind: 'knowledge-check',
        title: 'Degree Alteration Check',
        check: {
          id: 'hm-kc-7th',
          kind: 'multiple-choice',
          prompt: 'Which scale degree is raised by one half step to turn Natural Minor into Harmonic Minor?',
          isFormativeOnly: true,
          requiredForCompletion: true,
          options: [
            { id: '3', label: '3rd degree' },
            { id: '6', label: '6th degree' },
            { id: '7', label: '7th degree (creating the leading tone)' },
          ],
          correctOptionId: '7',
          explanation: 'Raising the 7th degree (G → G# in A minor) produces a half-step leading tone to tonic A and makes the V chord (E–G#–B) major.',
        },
      },
      {
        id: 'hm-summary',
        kind: 'summary-reflection',
        title: 'Summary',
        takeaways: [
          'Harmonic minor = natural minor with a raised 7th degree; Melodic minor raises 6 & 7 ascending and reverts descending.',
          'The 3-semitone gap between ♭6 and ♮7 gives harmonic minor its unmistakable color.',
        ],
        reflectionQuestion: 'Notice how E Major (E–G#–B) resolves strongly back to A Minor (A–C–E).',
      },
    ],
    repertoireLinks: [
      {
        pieceId: 'scale-a-harmonic-minor',
        role: 'transfer',
        title: 'A Harmonic Minor Scale',
        studyPrompt: 'Practice the full ascending/descending scale smoothly across F4–G#4–A4.',
      },
      {
        pieceId: 'beethoven-fur-elise',
        role: 'analyze',
        title: 'Für Elise, WoO 59 (Theme)',
        studyPrompt: 'Spot the E7 → Am leading-tone pull (G# resolving up to A) in the opening theme.',
      },
    ],
    independentTransferNote: 'Play A Natural Minor, A Harmonic Minor, and A Melodic Minor ascending slowly and name which degrees changed.',
    assessmentPolicy: {
      completionRule: 'Pass the degree check and play the harmonic minor cadence drill at >= 75% accuracy.',
      minimumDrillAccuracyPct: 75,
      requiredKnowledgeCheckIds: ['hm-kc-7th'],
      separatesCompletionFromMastery: true,
      measurableViaMidi: true,
      assessmentBasis: 'partially-measurable',
      honestMeasurementBounds: 'MIDI verifies pitch alterations across all minor degrees; expressive tone color across ♭6–♯7 intervals is self-heard.',
      measurementNote: 'Further harmonic minor practice continues via Scale Practice.',
    },
  },

  'lesson-seventh-chords': {
    overrideTitle: 'Seventh-Chord Construction: Dm7, G7 & Cmaj7',
    primaryDomain: 'C',
    domains: ['C', 'D'],
    levelId: 10,
    difficultyBand: [7, 9],
    disciplineStyle: 'theory',
    learningObjectives: [
      'Stack 3rds and 7ths to recognize Major 7th (maj7), Dominant 7th (7), and Minor 7th (m7) colors.',
      'Understand shell voicings (3rd + 7th) that define chord quality while keeping hands uncluttered.',
      'Hear and play the foundational ii7 → V7 → Imaj7 turnaround in C Major.',
    ],
    pedagogicalRationale:
      'The 3rd decides Major vs. Minor, and the 7th supplies lush color or harmonic pull. Mastering 3rd+7th shells unlocks jazz standards, neo-soul, and film harmony.',
    outcomeTags: ['seventh-chords', 'shell-voicings', 'ii-V-I', 'guide-tones'],
    sections: [
      {
        id: 'sc-visual',
        kind: 'visual-audio-demo',
        title: 'Core Seventh Chord Qualities (Dm7 – G7 – Cmaj7)',
        description:
          'Compare Minor 7th (b3, b7), Dominant 7th (3, b7 — tritone pull!), and Major 7th (3, maj7 — warm resolution).',
        comparison: {
          labelA: 'G7 Dominant (F–B tritone pull)',
          notesA: [55, 59, 62, 65],
          asChordA: true,
          labelB: 'Cmaj7 Resolution (E–B major 7th)',
          notesB: [60, 64, 67, 71],
          asChordB: true,
          prompt: 'Listen to how the F in G7 resolves cleanly downward by half step to E in Cmaj7.',
        },
      },
      {
        id: 'sc-check',
        kind: 'knowledge-check',
        title: 'Guide-Tone Check',
        check: {
          id: 'sc-kc-shells',
          kind: 'multiple-choice',
          prompt: 'Which two notes inside any seventh chord form its "shell voicing" and define its harmonic quality?',
          isFormativeOnly: true,
          requiredForCompletion: true,
          options: [
            { id: 'r5', label: 'Root and 5th' },
            { id: '37', label: '3rd and 7th (guide tones)' },
            { id: '18', label: 'Root and Octave' },
          ],
          correctOptionId: '37',
          explanation: 'The 5th is colorfully neutral; the 3rd (major/minor) and 7th (major7/dominant/minor7) define the chord.',
        },
      },
      {
        id: 'sc-summary',
        kind: 'summary-reflection',
        title: 'Summary',
        takeaways: [
          'ii7 (Dm7) → V7 (G7) → Imaj7 (Cmaj7) is the cornerstone cadence of jazz and contemporary harmony.',
          'Smooth 7th-to-3rd guide-tone motion lets chords melt cleanly into each other.',
        ],
        reflectionQuestion: 'Watch the right-hand guide tones step down gently (C→B and F→E) across Dm7–G7–Cmaj7.',
      },
    ],
    repertoireLinks: [
      {
        pieceId: 'satie-gymnopedie-1',
        role: 'listen',
        title: 'Gymnopédie No. 1 (Opening)',
        studyPrompt: 'Listen to the opening Gmaj7 and Dmaj7 sonorities floating calmly above bass roots.',
      },
      {
        pieceId: 'bach-prelude-c',
        role: 'analyze',
        title: 'Prelude in C Major, BWV 846',
        studyPrompt: 'Spot the Dm7 and G7 sonorities inside Bach’s harmonic sequence.',
      },
    ],
    independentTransferNote: 'Construct Cmaj7, Dm7, G7, and Fmaj7 from memory by stacking the 3rd and 7th quality above each root.',
    assessmentPolicy: {
      completionRule: 'Pass the guide-tone check and perform the ii–V–I shell drill at >= 75% accuracy.',
      minimumDrillAccuracyPct: 75,
      requiredKnowledgeCheckIds: ['sc-kc-shells'],
      separatesCompletionFromMastery: true,
      measurableViaMidi: true,
      assessmentBasis: 'partially-measurable',
      honestMeasurementBounds: 'MIDI checks exact 4-note chord pitches and turnaround timing; warm color balance across 7th voicings is self-heard.',
      measurementNote: 'Full 7th-chord exercise generation is targeted alongside expanded Level 10 content.',
    },
  },

  'lesson-blues-swing': {
    overrideTitle: 'Blues Scale & Twelve-Bar Blues Form',
    primaryDomain: 'E',
    domains: ['C', 'D', 'E'],
    levelId: 10,
    difficultyBand: [6, 8],
    disciplineStyle: 'creativity',
    learningObjectives: [
      'Use the C Minor Blues Scale (C–Eb–F–F#–G–Bb) with intentional blue-note resolution.',
      'Understand the 12-bar blues harmonic map (I7 – IV7 – V7) beneath simple riffs.',
      'Improvise an authentic 5–8 note blues lick inside the C Blues scale.',
    ],
    pedagogicalRationale:
      'Improvisation does not mean playing random notes—it means combining a rhythmic groove and 12-bar harmonic landmark map with a focused pitch vocabulary.',
    outcomeTags: ['blues-scale', 'twelve-bar-blues', 'swing-feel', 'creative-improvisation'],
    sections: [
      {
        id: 'bl-demo',
        kind: 'visual-audio-demo',
        title: 'The C Blues Scale & #4 Blue Note (F#4)',
        description:
          'Play C4 – Eb4 – F4 – F#4 – G4 – Bb4 – C5. Passing quickly through the blue note F#4 into G4 or F4 gives instant vocal expressiveness over the 12-bar I–IV–V form.',
        visual: {
          kind: 'keyboard',
          startMidi: 60,
          endMidi: 72,
          highlightMidis: [60, 63, 65, 66, 67, 70, 72],
          caption: 'C Blues tones highlighted across C4–C5.',
        },
        audioNotes: [60, 63, 65, 66, 67, 70, 72],
        audioLabel: 'Hear C Blues Scale',
      },
      {
        id: 'bl-create',
        kind: 'activity',
        activity: {
          id: 'bl-act-improv',
          type: 'create',
          title: 'Create Your Own Blues Call Phrase',
          instructions:
            'Improvise a 5-to-8 note phrase using ONLY notes from the C Blues Scale (C, Eb, F, F#, G, Bb) between C4 and C5, ending on C4, G4, or C5.',
          requiredForCompletion: true,
          minMidi: 60,
          maxMidi: 72,
          creativeConstraints: {
            id: 'bl-create-solo',
            prompt: 'Improvise 5–8 notes in the C Blues scale resolving to C or G.',
            allowedPitchClasses: [0, 3, 5, 6, 7, 10],
            minNotes: 5,
            maxNotes: 8,
            minMidi: 60,
            maxMidi: 72,
            suggestedEndingPitchClasses: [0, 7],
            minDistinctPitchClasses: 3,
            scaleLabel: 'C Blues Scale (C, Eb, F, F#, G, Bb)',
          },
          feedbackOnSuccess: 'Great blues phrase! Try leaving a moment of silence afterward as if answering yourself.',
        },
      },
      {
        id: 'bl-summary',
        kind: 'summary-reflection',
        title: 'Summary',
        takeaways: [
          '6 tones (1 – b3 – 4 – #4 – 5 – b7) unlock expressive phrasing over I–IV–V–I.',
          'Space and repetition make short improvised ideas sound musical.',
        ],
        reflectionQuestion: 'How did your own phrase sound compared to the written blues lick in the drill?',
      },
    ],
    repertoireLinks: [
      {
        pieceId: 'scale-c-pentatonic',
        role: 'transfer',
        title: 'C Major Pentatonic Scale',
        studyPrompt: 'Compare major pentatonic brightness against minor blues b3/b5/b7 tension.',
      },
    ],
    independentTransferNote: 'Loop 12 bars of I–IV–V–I bass roots slowly and improvise 2-bar call phrases using 3–4 C Blues tones.',
    assessmentPolicy: {
      completionRule: 'Complete the creative blues phrase constraint activity and play the blues drill at >= 70% accuracy.',
      minimumDrillAccuracyPct: 70,
      requiredActivityIds: ['bl-act-improv'],
      separatesCompletionFromMastery: true,
      measurableViaMidi: true,
      assessmentBasis: 'partially-measurable',
      honestMeasurementBounds: 'MIDI validates blues-scale pitches and phrase boundaries; authentic triplet swing feel and soulful inflection are evaluated by ear.',
      measurementNote: 'Creative tasks validate explicit scale and phrase boundaries across multiple valid melodies.',
    },
  },

  'lesson-counterpoint': {
    overrideTitle: 'Two-Part Independence & Baroque Counterpoint',
    primaryDomain: 'E',
    domains: ['A', 'B', 'C', 'D', 'E'],
    levelId: 12,
    difficultyBand: [8, 10],
    disciplineStyle: 'repertoire-integration',
    learningObjectives: [
      'Maintain two independent rhythmic lines across hands (quarter/half bass vs. flowing eighth melody).',
      'Hear and shape contrary motion where left hand descends as right hand ascends.',
      'Compose a short 4–8 note answering voice against a tonal cadence.',
    ],
    pedagogicalRationale:
      'Polyphony treats both hands as equal singing voices. True musical independence emerges when you can listen simultaneously to two moving lines without merging them into block chords.',
    outcomeTags: ['contrary-motion', 'two-voice-independence', 'baroque-texture'],
    sections: [
      {
        id: 'cp-visual',
        kind: 'visual-audio-demo',
        title: 'Contrary Motion & Two Singing Voices',
        description:
          'When two voices move in opposite directions, each remains crystal clear to the ear. Listen first to the bass line alone, then both voices together.',
        visual: {
          kind: 'staff',
          clef: 'grand',
          notes: demoNotes('cp-v', [
            [57, 0, 2, 'left', 1],
            [69, 0, 1, 'right', 1],
            [72, 1, 1, 'right', 3],
            [55, 2, 2, 'left', 2],
            [71, 2, 1, 'right', 2],
            [74, 3, 1, 'right', 4],
          ]),
          caption: 'LH descends A3 → G3 while RH weaves upward A4–C5 / B4–D5.',
        },
        audioNotes: [57, 69, 72, 55, 71, 74],
        audioLabel: 'Hear Polyphonic Voice Sample',
      },
      {
        id: 'cp-check',
        kind: 'knowledge-check',
        title: 'Voice Motion Check',
        check: {
          id: 'cp-kc-motion',
          kind: 'multiple-choice',
          prompt: 'If the left-hand melody steps downward while the right-hand melody steps upward, what motion is occurring?',
          isFormativeOnly: true,
          requiredForCompletion: true,
          options: [
            { id: 'par', label: 'Parallel motion' },
            { id: 'con', label: 'Contrary motion' },
            { id: 'obl', label: 'Static unison' },
          ],
          correctOptionId: 'con',
          explanation: 'Contrary motion moves two voices in opposite pitch directions, creating maximum melodic clarity.',
        },
      },
      {
        id: 'cp-create',
        kind: 'activity',
        activity: {
          id: 'cp-act-create',
          type: 'create',
          title: 'Compose a Polyphonic Counter-Phrase in C Major',
          instructions:
            'After listening to the bass descent (C4–B3–A3–G3), compose an ascending 5-to-8 note upper answering line in C Major white keys (C4–C5) resolving cleanly onto C5 or E4.',
          requiredForCompletion: true,
          audioPromptNotes: [60, 59, 57, 55],
          minMidi: 60,
          maxMidi: 76,
          creativeConstraints: {
            id: 'cp-create-contrary',
            prompt: 'Write a 5–8 note C Major counter-phrase resolving onto C or E.',
            allowedPitchClasses: [0, 2, 4, 5, 7, 9, 11],
            minNotes: 5,
            maxNotes: 8,
            minMidi: 60,
            maxMidi: 76,
            suggestedEndingPitchClasses: [0, 4],
            minDistinctPitchClasses: 4,
            scaleLabel: 'C Major diatonic polyphonic line',
          },
          feedbackOnSuccess: 'Clean contrapuntal response! Balancing independent voices in opposite contours keeps Baroque textures lucid.',
        },
      },
      {
        id: 'cp-summary',
        kind: 'summary-reflection',
        title: 'Summary',
        takeaways: [
          'Practice each hand separately ("singing" its phrase) before combining polyphonic voices.',
          'Contrary motion preserves rhythmic and melodic independence.',
        ],
        reflectionQuestion: 'Practice singing or humming ONLY the left-hand line while playing both hands gently.',
      },
    ],
    repertoireLinks: [
      {
        pieceId: 'bach-prelude-c',
        role: 'analyze',
        title: 'Prelude in C Major, BWV 846',
        studyPrompt: 'Trace the smooth descending bass line across measures 1–8.',
      },
      {
        pieceId: 'beethoven-fur-elise',
        role: 'apply',
        title: 'Für Elise (Excerpt)',
        studyPrompt: 'Listen for how arpeggiated left-hand accompaniment dialogues with the right-hand motif.',
      },
    ],
    independentTransferNote: 'Sing the bass line of a two-voice excerpt aloud while playing the treble line softly to test true polyphonic independence.',
    assessmentPolicy: {
      completionRule: 'Pass the voice-motion check, compose the polyphonic counter-phrase, and perform the counterpoint study at >= 75% accuracy.',
      minimumDrillAccuracyPct: 75,
      requiredKnowledgeCheckIds: ['cp-kc-motion'],
      requiredActivityIds: ['cp-act-create'],
      separatesCompletionFromMastery: true,
      measurableViaMidi: true,
      assessmentBasis: 'partially-measurable',
      honestMeasurementBounds: 'MIDI tracks simultaneous note accuracy and timing separation; voicing clarity and cantabile phrasing between two equal lines are self-monitored.',
      measurementNote: 'Use Two-Hand Coordination drills to sustain independent hand timing.',
    },
  },
};
