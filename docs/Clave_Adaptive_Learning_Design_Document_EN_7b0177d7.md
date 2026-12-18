# CLAVE
# Adaptive Learning & Exercise Generation — Product, Pedagogy and Engineering Design Document

**Prepared for:** Google AI Studio  
**Project:** Existing Clave application  
**Document version:** 1.0  
**Date:** November 2026  
**Status:** Proposed implementation specification

---

## 0. Executive Summary

Clave should evolve from a collection of prepared piano lessons into a **practice-led learning system**. Lessons introduce concepts, but completing a lesson must never be treated as proof that a skill has been mastered.

The application must help a learner repeatedly retrieve, recognize, understand, and perform musical skills in varied contexts. It should generate fresh, musically valid exercises from deterministic rules, observe performance, identify weak skills, schedule review, and adapt exercise difficulty.

The system must remain:

- **Local-first and offline-capable.**
- **Open-source and lightweight.**
- **Deterministic for music generation and evaluation.**
- **Non-AI-dependent at runtime.** Google AI Studio is the development environment, not a required service for learners.
- **Integrated with the existing Clave Music Core and Practice Engine.**
- **Respectful of existing lessons, identifiers, user progress, repertoire, MIDI, audio, imports, and visual identity.**

The central product principle is:

> A lesson introduces a skill. Varied practice develops it. Repeated successful performance in unfamiliar exercises provides evidence of mastery.

This document is an implementation plan for the existing repository, not a request to create a replacement application.

---

# PART I — PRODUCT AND PEDAGOGICAL DESIGN

## 1. Product Vision

### 1.1 The learning problem

A learner may understand a musical explanation and pass one exercise, yet fail to apply the same concept later, in a different octave, at a different tempo, or inside a real piece.

Therefore, Clave must not use lesson completion as its only measure of progress.

The system must distinguish:

1. **Exposure:** The learner has seen or heard a concept.
2. **Understanding:** The learner can answer or demonstrate basic questions about it.
3. **Acquisition:** The learner can perform the skill with support.
4. **Retention:** The learner can still perform it after time has passed.
5. **Transfer:** The learner can apply it in a new exercise or musical context.
6. **Fluency:** The learner can perform it accurately and reliably with reduced effort.

These are learning states, not rigid grades. A learner may be fluent in keyboard orientation while still acquiring rhythm or left-hand coordination.

### 1.2 Product outcome

Clave should enable a beginner with no prior musical knowledge to progress toward independently reading, practicing, and learning accessible piano music.

The application must support that journey without claiming that a fixed number of lessons or weeks guarantees mastery.

### 1.3 Four learning areas

The Learn experience should contain four connected areas:

| Area | Purpose |
|---|---|
| **Academy** | Structured explanations and guided lessons |
| **Practice** | Fresh exercises generated from known skills |
| **Review** | Retrieval practice and scheduled reinforcement |
| **Skills** | A transparent map of developing, retained, and fluent skills |

The existing **Practice** product area for repertoire and user-imported pieces remains available and must continue to use the shared music core.

---

## 2. Non-Negotiable Product Principles

1. Do not replace the existing application or rewrite it wholesale.
2. Preserve all existing functionality and supported import formats.
3. Preserve existing lesson IDs and user completion records.
4. Do not silently discard or reset stored user progress.
5. Do not make lesson completion equivalent to mastery.
6. Do not require an account, cloud database, subscription, analytics service, or internet connection.
7. Do not add an AI tutor, chatbot, social feed, leaderboard, or intrusive gamification.
8. Do not use a generative AI model at runtime to invent notes, rhythms, scores, or evaluation results.
9. Music generation and evaluation must be deterministic, testable, and musically validated.
10. Use plain language. Introduce technical terminology only when it is explained.
11. Do not punish learners for slow progress. Repetition and revisiting content are normal.
12. Never increase difficulty solely because a learner responds quickly.
13. Accuracy and musical correctness take priority over animation and visual effects.
14. Prefer reusing the existing Practice Engine, timing logic, MIDI normalization, notation views, and storage mechanisms over creating parallel systems.
15. Implement in small phases. Run available checks after each phase and report checks that could not be run.

---

## 3. Learner Model and Skill Map

### 3.1 Skills, not only lesson units

Represent learning as a graph of individual skills. A lesson may teach several skills, and a skill may be practiced by several exercise types and repertoire tasks.

Initial skill domains:

- Keyboard geography
- Note names and octaves
- Finger numbers and basic hand position
- Treble-clef reading
- Bass-clef reading
- Grand-staff reading
- Ledger lines
- Rhythm and pulse
- Note durations and rests
- Time signatures and measures
- Right-hand performance
- Left-hand performance
- Two-hand coordination
- Intervals
- Accidentals
- Major and minor scales
- Triads and inversions
- Chord progressions
- Arpeggios and accompaniment patterns
- Articulation and dynamics
- Pedaling
- Sight-reading
- Musical memory
- Practice strategies

Do not mark all these skills as available at launch. Build the data model so skills can be added incrementally.

### 3.2 Skill prerequisites

Skills may have prerequisites. For example:

- Recognizing staff positions requires basic staff familiarity.
- Reading notes in the bass clef requires understanding the bass clef.
- Building triads requires note names and basic interval knowledge.
- Two-hand coordination requires elementary control of each hand.
- Sight-reading requires at least basic notation and rhythm skills.

Prerequisites should guide recommendations, not create hard locks. Users must be able to explore lessons and practice freely.

### 3.3 Skill status

Use clear, non-judgmental states:

- **Not introduced**
- **Introduced**
- **Learning**
- **Needs review**
- **Developing**
- **Consistent**
- **Fluent**

Avoid displaying a false impression of scientific precision. A status is an estimate based on recorded evidence, not a clinical or universal measure of musical ability.

### 3.4 Skill evidence

Each skill should record evidence such as:

- Number of attempts
- Number of successful attempts
- Accuracy
- Timing stability, when relevant
- Response latency, when relevant
- Hint usage
- Difficulty level
- Exercise variety
- Most recent practice date
- Performance after a delay
- Performance in a transfer exercise
- Error categories

Do not use one overall percentage as the sole source of truth.

### 3.5 Initial skill data model

Suggested TypeScript shape (adapt to existing types and naming conventions):

```ts
type SkillStatus =
  | 'not-introduced'
  | 'introduced'
  | 'learning'
  | 'needs-review'
  | 'developing'
  | 'consistent'
  | 'fluent';

interface SkillDefinition {
  id: string;
  title: string;
  domain: string;
  description: string;
  prerequisites: string[];
  supportedExerciseTypes: string[];
  difficultyRange: [number, number];
}

interface SkillEvidence {
  skillId: string;
  attempts: number;
  correctAttempts: number;
  recentAccuracy: number | null;
  timingStability: number | null;
  medianResponseMs: number | null;
  hintRate: number | null;
  lastPracticedAt: number | null;
  lastSuccessfulDelayedReviewAt: number | null;
  exerciseVarietyCount: number;
  errorCounts: Record<string, number>;
  estimatedStatus: SkillStatus;
  confidence: 'low' | 'medium' | 'high';
}
```

The final schema must be reconciled with the current `src/types/music.ts` and `src/storage/progressStore.ts`. Do not duplicate existing domain concepts unnecessarily.

---

## 4. Pedagogical Model

### 4.1 Lesson structure

Every lesson should contain:

1. **Learning objective** — what the learner should be able to do.
2. **Prerequisites** — what prior skills are helpful.
3. **Plain-language explanation** — short and beginner-friendly.
4. **Visual demonstration** — notation, keyboard, hands, or rhythm as appropriate.
5. **Audio demonstration** — when sound materially helps.
6. **Guided attempt** — practice with appropriate support.
7. **Independent attempt** — reduced or removed hints.
8. **Knowledge check** — only when conceptual understanding matters.
9. **Completion outcome** — a clear statement of what was practiced.
10. **Follow-up practice** — generated exercises for later reinforcement.

Lesson completion means the learner completed the lesson activities. It does not mean the skill is mastered.

### 4.2 Explain before testing

Do not introduce a note, symbol, chord, or technique and immediately expect the learner to infer its meaning.

For a beginner, explain concepts in everyday language first. For example:

- “An octave is the distance from one note to the next note with the same letter name.”
- “A quarter note lasts one beat in this exercise.”
- “The bass clef is commonly used for lower notes, often played by the left hand.”

Clarify that note duration depends on the tempo and the musical context; do not imply that a quarter note always lasts a fixed number of seconds.

### 4.3 Multiple representations

Where useful, teach the same concept through:

- Written notation
- Keyboard position
- Sound
- Physical performance
- Verbal or visual identification

Do not force every exercise to use every representation. Select the representation that matches the learning objective.

### 4.4 Deliberate practice

Practice should be focused, short enough to remain manageable, and specific about the target skill. When a learner makes repeated errors, the system should isolate the difficulty rather than replaying an entire lesson.

### 4.5 Interleaving

Once foundational skills have been introduced, mix related skills in some practice sessions. For example, combine note recognition with simple rhythm reading. Do not interleave concepts before the learner has enough foundation to attempt them meaningfully.

### 4.6 Spaced review

Schedule review according to performance evidence. A sample starting schedule may use same-session, next-day, several-day, one-week, and longer-term reviews, but these intervals must be adjustable based on learner performance.

A failed review should shorten the next interval. A successful delayed review may lengthen it. Avoid treating a single successful attempt as proof of long-term retention.

---

# PART II — EXERCISE GENERATION SYSTEM

## 5. Exercise Generation: Core Requirements

### 5.1 Purpose

The exercise generator creates new, valid practice material from a defined set of skills, constraints, and difficulty parameters.

It must not simply randomize notes. Every generated exercise must have:

- A clear learning objective
- A defined target skill
- Valid musical structure
- An answer or expected performance representation
- Evaluation rules
- Difficulty metadata
- A reproducible generation seed
- A valid route through the existing Practice Engine

### 5.2 Deterministic generation

Given the same generator version, configuration, and seed, the generator should produce the same exercise.

This provides:

- Reproducible bug reports
- Reliable automated tests
- Fair evaluation
- Ability to review a previously generated exercise
- Offline operation

Use a seeded pseudo-random number generator. Do not use `Math.random()` directly in core generator logic unless wrapped in a seeded, injectable abstraction.

### 5.3 Exercise definition

Proposed conceptual type:

```ts
type ExerciseType =
  | 'staff-note-identification'
  | 'keyboard-note-finding'
  | 'note-to-sound'
  | 'sound-to-note'
  | 'note-sequence-performance'
  | 'rhythm-clap-or-tap'
  | 'rhythm-performance'
  | 'simple-sight-reading'
  | 'melody-imitation'
  | 'hand-coordination'
  | 'interval-identification'
  | 'chord-identification'
  | 'scale-practice';

interface GeneratedExercise {
  id: string;
  generatorId: string;
  generatorVersion: number;
  seed: number;
  exerciseType: ExerciseType;
  targetSkillIds: string[];
  supportingSkillIds: string[];
  difficulty: number;
  title: string;
  instructions: string;
  expectedNotes?: NoteEvent[];
  expectedAnswers?: unknown[];
  piece?: Piece;
  evaluationProfile: string;
  constraints: Record<string, unknown>;
  createdAt: number;
}
```

This is a design starting point, not a mandate to use `unknown` in the final implementation. Define typed answer payloads for each exercise family.

### 5.4 Generator pipeline

Each generator should follow a predictable pipeline:

1. Receive a validated configuration.
2. Validate prerequisites and allowed content.
3. Select musical material within constraints.
4. Construct a valid exercise.
5. Run domain-level validation.
6. Calculate expected answers and evaluation metadata.
7. Attach seed and generator version.
8. Return a typed exercise or a clear generation error.

Never return a malformed exercise and hope the UI will handle it.

### 5.5 Avoid invalid randomness

Examples of constraints:

- Do not generate notes outside the selected register.
- Do not introduce unlearned notes unless the exercise explicitly teaches them.
- Do not generate impossible or inappropriate fingerings.
- Do not create contradictory hand assignments.
- Do not create rhythms that do not fit the measure.
- Do not create accidental/key-signature conflicts.
- Do not label a chord with a name that does not match its notes.
- Do not generate a rhythm prompt whose displayed notation and expected timing disagree.
- Avoid large, unexplained leaps at beginner levels.
- Avoid excessive repetition of one pattern.
- Ensure generated exercises are solvable with the available input method.

### 5.6 Variety and repetition

Use controlled variety. A generator should avoid producing the same pattern repeatedly, but variety must never override the target learning objective.

Track recent exercise fingerprints locally. Use them to reduce near-duplicate tasks while preserving deterministic generation and a reasonable memory limit.

---

## 6. Initial Exercise Families

Implement the following families in stages. Do not attempt all families in the first release.

### 6.1 Note recognition

**Objective:** Recognize a written note and identify its name or corresponding key.

Variants:

- Staff note → note name
- Staff note → virtual keyboard key
- Staff note → physical MIDI key
- Note name → staff position
- Compare two notes
- Identify notes in a selected register

Controls:

- Clef
- Allowed note range
- Ledger-line inclusion
- Accidentals inclusion
- Number of choices
- Hint availability
- Time pressure (off by default for beginners)

Evaluation:

- Correct note identity
- Correct octave where applicable
- Response time as secondary evidence
- Hint usage

Do not penalize a learner for octave ambiguity when the exercise explicitly asks only for note letter identity.

### 6.2 Keyboard geography

**Objective:** Locate notes on the piano keyboard.

Variants:

- Find a named note
- Find all occurrences of a note in a range
- Identify a key that was played
- Find the next octave
- Distinguish groups of two and three black keys
- Navigate between nearby notes

Controls:

- Keyboard range
- White keys only / all keys
- One octave / multiple octaves
- Visual labels on/off
- Audio preview on/off

### 6.3 Note sequence performance

**Objective:** Play a short sequence accurately.

Variants:

- Stepwise ascending or descending movement
- Repeated notes
- Small skips
- Mixed direction
- One hand at a time
- Short two-hand patterns after prerequisites are met

Controls:

- Number of notes
- Allowed pitch range
- Maximum interval size
- Tempo
- Hand
- Fingering hints
- Wait Mode or Flow Mode

### 6.4 Rhythm recognition and performance

**Objective:** Understand and perform pulse, note durations, rests, and meter.

Variants:

- Identify note values
- Complete a missing beat
- Listen and reproduce a rhythm
- Tap or play a rhythm
- Read a one-bar rhythm
- Read a multi-bar rhythm
- Accent the correct beats

Controls:

- Meter
- Allowed note values
- Rest inclusion
- Syncopation inclusion
- Tempo range
- Number of bars
- Count-in
- Metronome

All generated rhythms must be mathematically validated against the measure duration. Use the same timing conventions as the existing timing engine.

### 6.5 Simple sight-reading

**Objective:** Read and perform a short, previously unseen musical passage.

Progression:

1. A few known notes, stepwise motion.
2. Wider but controlled intervals.
3. Simple rhythms.
4. Treble or bass clef separately.
5. Both hands with simple coordination.
6. Short phrases with limited accidentals.
7. More varied rhythms and registers.

A sight-reading task must be new to the learner, but not contain unintroduced material unless clearly marked as a challenge.

### 6.6 Melody imitation and musical memory

**Objective:** Listen, remember, and reproduce a short sequence.

Variants:

- Repeat a short note sequence
- Repeat a rhythm
- Repeat a phrase with pitch and rhythm
- Gradually increase sequence length

Keep this separate from notation reading so the system can identify whether the difficulty is auditory memory, pitch location, or notation.

### 6.7 Hand coordination

**Objective:** Coordinate hands without overwhelming the learner.

Progression:

1. Hands separately.
2. Same rhythm, different notes.
3. One hand holds while the other moves.
4. Simple independent rhythms.
5. Basic melody plus bass.
6. Short patterns with larger coordination demands.

Do not introduce two-hand independence before the learner has a reasonable foundation in each hand separately.

### 6.8 Later exercise families

Add only after the initial generators are reliable:

- Interval recognition
- Chord construction and recognition
- Triad inversions
- Scales and arpeggios
- Accompaniment patterns
- Articulation and dynamics
- Pedaling
- More advanced sight-reading

---

## 7. Difficulty Model

### 7.1 Difficulty is multidimensional

Do not represent all difficulty with one opaque number. A simple display level may exist for users, but the generator should use explicit dimensions.

Suggested dimensions:

- Pitch range
- Number of distinct notes
- Interval size
- Rhythm complexity
- Tempo
- Number of measures
- Number of hands
- Hand independence
- Notation complexity
- Number of simultaneous notes
- Presence of accidentals
- Hint availability
- Familiarity versus novelty

### 7.2 Beginner-safe defaults

- Start with a small, familiar note set.
- Use a comfortable register.
- Use a slow or moderate tempo.
- Keep exercises short.
- Provide a demonstration when helpful.
- Avoid time limits initially.
- Avoid mixing too many new dimensions at once.
- Increase only one or two dimensions at a time.

### 7.3 Adaptation rules

Difficulty should increase only when evidence is stable across multiple exercises and, where relevant, delayed review.

Difficulty should decrease or become more focused when:

- Accuracy drops substantially.
- The same error repeats.
- Hints are frequently required.
- Timing becomes unstable.
- The learner cannot complete the task.
- A delayed review reveals forgetting.

Do not react dramatically to one mistake. Use a rolling window and minimum evidence threshold.

### 7.4 No speed-only mastery

Response time is useful but secondary. Fast guessing is not mastery. A learner who is accurate but slower should not be pushed into a timed mode automatically.

---

## 8. Evaluation and Feedback

### 8.1 Evaluation dimensions

Where relevant, evaluate:

- Pitch correctness
- Octave correctness
- Onset timing
- Duration or release timing, where input supports it
- Rhythm pattern correctness
- Chord completeness
- Hand assignment
- Sequence order
- Hint usage
- Completion

Not every exercise requires every dimension.

### 8.2 Feedback language

Use specific, supportive feedback:

- “That was the correct note.”
- “You found the right note, but one octave too high.”
- “The notes were correct. Try keeping a steadier pulse.”
- “The left hand is the part to practice next.”
- “Let's try a shorter pattern.”

Avoid vague or shaming messages such as “Bad,” “Wrong again,” or “You failed.”

### 8.3 Error taxonomy

Create a small, typed error taxonomy:

- Wrong pitch
- Wrong octave
- Missed note
- Extra note
- Wrong order
- Early onset
- Late onset
- Short duration
- Long duration
- Incomplete chord
- Wrong hand
- Rhythm mismatch
- No response / timeout
- Unsupported input

The taxonomy must be consistent across generated exercises and repertoire practice where applicable.

### 8.4 Do not overstate accuracy

Explain what a score measures. For example, a rhythm score based on onset timing is not a complete measure of musicality. A note-recognition score is not proof of sight-reading fluency.

---

## 9. Mastery and Retention Model

### 9.1 Mastery is evidence over time

A skill should not become “fluent” after one perfect exercise.

Use evidence across:

- Multiple attempts
- Multiple exercise patterns
- More than one session
- Delayed review
- Reduced hints
- Transfer to a new context

### 9.2 Suggested status logic

Implement transparent rules rather than an unexplained black-box score.

Example conceptual rules:

- **Introduced:** At least one lesson or demonstration completed.
- **Learning:** Initial practice evidence exists, but performance is inconsistent.
- **Needs review:** A previously practiced skill is due or recent evidence has weakened.
- **Developing:** The learner performs reliably in familiar formats but has limited transfer evidence.
- **Consistent:** The learner succeeds across several patterns and sessions, including delayed practice.
- **Fluent:** The learner succeeds across varied, appropriately challenging tasks with low hint dependence and stable performance over time.

Exact thresholds must be configurable and validated through testing. Do not present example percentages as scientifically established universal standards.

### 9.3 Confidence

Every status estimate should carry confidence:

- Low: little evidence or only one exercise format.
- Medium: several attempts and some variety.
- High: repeated evidence across sessions and formats.

The UI should avoid displaying a confident mastery label when evidence is sparse.

### 9.4 Spaced repetition scheduler

Store per-skill review state:

```ts
interface ReviewState {
  skillId: string;
  dueAt: number;
  intervalDays: number;
  successfulReviews: number;
  recentFailures: number;
  lastReviewedAt: number | null;
  lastOutcome: 'again' | 'hard' | 'good' | 'easy' | null;
}
```

The scheduler should:

- Schedule initial reinforcement after learning.
- Shorten the interval after failure or uncertain performance.
- Extend the interval after successful delayed retrieval.
- Avoid scheduling too many reviews in one session.
- Prioritize overdue foundational skills.
- Allow a learner to practice a skill at any time, even if it is not due.
- Be deterministic and unit-tested.

Do not blindly copy a flashcard algorithm. Piano skills involve motor control and musical performance, so the scheduling policy must account for exercise type and evidence quality.

---

# PART III — DAILY PRACTICE EXPERIENCE

## 10. Personalized Practice Session

### 10.1 Session goal

When the learner opens Practice, Clave should offer a useful next action based on local learning evidence.

Example:

**Your practice for today**

- 3 minutes — Review treble-clef notes
- 3 minutes — Rhythm reading
- 4 minutes — Left-hand keyboard orientation
- 5 minutes — Two-hand coordination
- Optional — Continue your current piece

This is an example only. Session duration and content should be configurable.

### 10.2 Session composition

A session may contain:

1. Due review items
2. A weak-skill exercise
3. A current learning objective
4. A transfer exercise
5. Optional repertoire practice

Do not force a fixed daily routine. Learners must be able to skip, shorten, reorder, or choose a different activity.

### 10.3 Session controls

Provide:

- Start
- Pause
- Resume
- Skip
- Repeat
- End session
- Change exercise
- View explanation
- Turn hints on/off where appropriate

Avoid intrusive streaks, penalties, or notifications.

### 10.4 End-of-session summary

Show:

- Skills practiced
- What went well
- What needs more practice
- Exercises completed
- Suggested next practice
- A brief explanation of why the next activity is recommended

Do not reduce the entire session to one score.

---

## 11. Skill Map UI

Create a clear, accessible skill overview.

Each skill card may show:

- Skill name
- Plain-language description
- Current status
- Last practiced date
- Next review date, if applicable
- Evidence confidence
- A “Practice” action
- A “Learn” action, if a lesson exists

Use calm visual states. Do not make the skill map resemble a competitive game or a punitive grading dashboard.

The user should be able to understand why Clave recommends a skill.

Example explanation:

> “Treble-clef note recognition is recommended because your recent exercises show that notes on ledger lines are less consistent than notes inside the staff.”

Only display such a reason when the stored evidence supports it.

---

# PART IV — CURRICULUM AND CONTENT

## 12. Existing Curriculum Preservation and Review

### 12.1 Current source inventory

The supplied project archive contains `src/data/lessons.ts` with **20 lesson records** across six existing tracks:

1. Foundations
2. Reading
3. Harmony
4. Technique
5. Expression
6. Fluency

Existing lesson IDs must be preserved. The implementation must inspect the actual source before changing any content.

Existing lesson titles include:

- Finding Middle C & Five-Finger Position
- Left Hand Bass Anchor (C3–G3)
- Two Hands Together in Parallel Unison
- Treble Clef Lines & Spaces
- Bass Clef & The Grand Staff Bridge
- Quarter, Half & Whole Note Rhythm
- Building Major & Minor Triads
- The Classic I–V–vi–IV Progression
- Alberti Bass & Broken Chords
- The Thumb-Under Scale Crossover
- Accidentals: Sharps (♯) & Flats (♭)
- Repertoire Prep: Broken-Chord Voicing
- Chord Inversions: Root, 1st & 2nd Position
- 3/4 Waltz Pulse & Bass-Chord Jumps
- Eighth-Note Syncopation & Dotted Feel
- Pedaling & Connected Legato Phrasing
- Harmonic Minor & Leading-Tone Pull
- Seventh Chords: Dm7, G7 & Cmaj7
- Blues material
- Two-part counterpoint material

Do not assume that these lessons are pedagogically ordered for absolute beginners. Review prerequisites, terminology, exercises, and musical data individually.

### 12.2 Curriculum target framework

Use this as a review framework, not an instruction to create every lesson immediately:

1. Getting started — keyboard, octaves, note names
2. Reading notation — staff, treble clef, bass clef
3. Rhythm — pulse, note values, rests, meter, measures
4. Right hand — first melodies and fingering
5. Left hand — bass notes and simple exercises
6. Both hands — coordination and synchronization
7. Intervals and chords — harmony fundamentals
8. Scales — essential major and minor scales
9. Playing music — accessible pieces
10. Skill development — sight-reading and more advanced exercises

### 12.3 Curriculum review requirements

For every existing lesson:

- Verify musical correctness.
- Verify all note names and MIDI pitches.
- Verify note durations and start times.
- Verify measure lengths.
- Verify key signatures and accidentals.
- Verify chord labels against actual pitches.
- Verify fingering advice is plausible and appropriately qualified.
- Verify that prerequisites are taught or clearly explained.
- Verify the text is understandable to a complete beginner.
- Verify that the drill actually practices the stated objective.
- Verify the recommended Practice Mode is appropriate.
- Verify that the exercise can be completed with supported input methods.

A lesson must not introduce unexplained notation or advanced theory without scaffolding.

### 12.4 Content corrections

If a defect is found:

1. Reproduce it from the current source.
2. Record the affected lesson ID and field.
3. Explain the musical issue.
4. Propose a correction.
5. Add a regression test.
6. Preserve the lesson ID and progress mapping.

Do not rely on a previous review or an AI-generated summary as proof of a defect. Verify the current source.

---

# PART V — TECHNICAL ARCHITECTURE

## 13. Architecture Strategy

### 13.1 Reuse the existing application

The current project is a React and TypeScript application built with Vite. Existing relevant areas include:

- `src/data/lessons.ts`
- `src/components/LessonsView.tsx`
- `src/engine/practiceEngine.ts`
- `src/engine/timingEngine.ts`
- `src/types/music.ts`
- `src/midi/midiEventNormalizer.ts`
- `src/midi/useWebMidi.ts`
- `src/audio/pianoSynth.ts`
- `src/storage/progressStore.ts`
- `src/utils/musicTheory.ts`
- `src/utils/scoreImporters.ts`

Inspect the repository before creating or moving files. The structure below is conceptual and must not trigger unnecessary refactoring.

### 13.2 Suggested learning modules

Add cohesive modules only where needed:

```text
src/
  learning/
    skillCatalog.ts
    skillTracker.ts
    masteryRules.ts
    reviewScheduler.ts
    learningRecommendations.ts
    exercise/
      exerciseTypes.ts
      exerciseRegistry.ts
      seededRandom.ts
      exerciseValidator.ts
      generators/
        noteRecognitionGenerator.ts
        keyboardFindingGenerator.ts
        noteSequenceGenerator.ts
        rhythmGenerator.ts
        sightReadingGenerator.ts
        melodyImitationGenerator.ts
        coordinationGenerator.ts
```

Names may be adapted to the existing code style. Avoid creating empty abstractions or one-file-per-function layers without a concrete benefit.

### 13.3 Dependency boundaries

- Domain and learning logic must not depend on React.
- Generators must not depend on UI components.
- MIDI and timing processing must not depend on React render frequency.
- UI components should render state and dispatch actions, not implement musical algorithms.
- Exercise generation should use shared music types.
- Evaluation should reuse the existing Practice Engine where appropriate.
- Persistence should be owned by the storage layer.
- Avoid circular dependencies.
- Avoid maintaining two conflicting representations of the same exercise.

### 13.4 Shared music model

Generated exercises should use existing `Piece`, `NoteEvent`, timing, hand, and practice types wherever they fit.

Do not create a separate incompatible music representation for learning.

If new fields are required, introduce them through explicit, typed extensions and test conversions.

---

## 14. Data and Persistence

### 14.1 Local-first storage

Use the existing `progressStore.ts` as the starting point. Do not introduce a remote database.

Evaluate whether the growing volume of exercise history justifies IndexedDB. Do not migrate everything automatically in the first phase.

A sensible approach:

- Keep small settings and compact summaries in the existing storage mechanism where appropriate.
- Consider IndexedDB for larger exercise histories or generated content.
- Store only the evidence needed for useful adaptation.
- Apply retention limits to detailed attempt logs.
- Preserve export and import backup behavior.

### 14.2 Suggested stored entities

- Skill definitions version reference
- Skill evidence
- Review state
- Lesson progress
- Exercise attempt summaries
- Recent exercise fingerprints
- Session summaries
- Learning preferences
- Generator version metadata

Avoid storing every generated exercise forever. Keep enough information to reproduce an exercise from its seed and configuration when possible.

### 14.3 Data migration

Before modifying storage:

1. Inspect the current schema and migration logic.
2. Add a new explicit schema version.
3. Write a migration that preserves all existing fields.
4. Test migration from each supported prior version.
5. Test backup export and restore.
6. Test malformed and partial backup handling.
7. Never silently reset user progress after a migration failure.

---

# PART VI — IMPLEMENTATION PHASES

## 15. Phase 0 — Repository Audit and Baseline

**Goal:** Establish a trustworthy baseline before changing behavior.

### Tasks

1. Inspect the current repository and relevant source files.
2. Inventory all existing lessons and their IDs.
3. Inventory current progress storage and schema versions.
4. Inspect the existing Practice Engine and evaluation logic.
5. Inspect Wait Mode and Flow Mode behavior.
6. Inspect timing and MIDI normalization.
7. Identify existing tests and test commands.
8. Run the current available checks.
9. Record failures and environmental limitations separately.
10. Create a concise implementation map.

### Deliverables

- Existing lesson inventory
- Existing skill coverage map
- Existing exercise/evaluation capability map
- Storage schema summary
- Baseline test/build report
- List of verified defects and risks

### Acceptance criteria

- No source behavior changed.
- Existing checks are reported honestly.
- No unverified defect is presented as fact.
- All existing lesson IDs are recorded.

---

## 16. Phase 1 — Learning Domain and Skill Catalog

**Goal:** Create a reliable model of what Clave teaches and tracks.

### Tasks

1. Define skill domain types.
2. Create the initial skill catalog.
3. Map existing lessons to one or more skills.
4. Define prerequisite relationships.
5. Define skill evidence types.
6. Define status and confidence semantics.
7. Add unit tests for skill catalog integrity.
8. Ensure unknown or retired skill IDs do not corrupt stored progress.

### Scope limitation

Do not build the adaptive UI yet. Do not generate exercises yet. Focus on the domain model and mapping.

### Acceptance criteria

- Every existing lesson maps to at least one meaningful skill.
- Prerequisite references are valid.
- No circular prerequisite graph exists unless explicitly supported and justified.
- Existing lesson identifiers remain unchanged.
- Skill definitions are independent of React.

---

## 17. Phase 2 — Exercise Framework and Deterministic Generation

**Goal:** Build the reusable foundation for safe exercise generation.

### Tasks

1. Define typed exercise definitions.
2. Implement seeded random generation.
3. Implement generator configuration validation.
4. Implement exercise validation.
5. Implement a generator registry.
6. Define reproducible exercise IDs or fingerprints.
7. Add generator versioning.
8. Define how generated exercises become existing `Piece` or Practice Engine inputs.
9. Add tests for deterministic output and invalid configurations.

### Acceptance criteria

- Same seed and configuration produce the same exercise.
- Invalid configurations return clear errors.
- Generated exercises pass domain validation.
- No generator uses unseeded randomness directly.
- Generated exercises can be evaluated using the shared practice infrastructure.
- No new generator creates unsupported music data.

---

## 18. Phase 3 — First Three Exercise Generators

**Goal:** Prove the approach with foundational, high-value exercises.

Implement in this order:

### 3A. Note Recognition

- Staff note identification
- Note name to keyboard location
- Keyboard location to note name
- Configurable clef and range
- Optional ledger lines
- Optional hints
- Clear answer evaluation

### 3B. Keyboard Finding

- Find a named note
- Find a note in a specified octave
- Identify repeated note locations
- Two-key black-key and three-key black-key orientation
- Support virtual keyboard and MIDI input where suitable

### 3C. Note Sequence Performance

- Short note patterns
- Stepwise movement
- Repeated notes
- Controlled skips
- Right hand and left hand separately
- Beginner-safe tempo
- Wait Mode initially; Flow Mode only where timing is part of the objective

### Acceptance criteria

- Exercises are musically valid.
- New seeds create meaningful variety.
- Recent duplicates are reduced.
- Hints do not invalidate evaluation.
- Correctness is evaluated consistently.
- MIDI and virtual keyboard input behave consistently where both are supported.
- A learner can repeat exercises without seeing the same sequence every time.

---

## 19. Phase 4 — Rhythm Generator and Timing Evaluation

**Goal:** Build rhythm practice on top of the existing timing engine.

### Tasks

1. Audit timing units and conventions in `timingEngine.ts`.
2. Define supported note values and rests.
3. Generate valid bars for selected time signatures.
4. Validate total measure duration.
5. Support count-in and metronome.
6. Create recognition and performance variants.
7. Evaluate onset timing with configurable tolerance.
8. Distinguish wrong rhythm from early/late performance.
9. Add tests for dotted values, rests, ties if supported, and bar boundaries.
10. Ensure displayed notation matches expected timing.

### Acceptance criteria

- Every generated measure has the correct total duration.
- The notation and playback agree.
- Timing tolerances are documented and tested.
- The learner receives understandable feedback.
- No unsupported notation is generated.

---

## 20. Phase 5 — Skill Evidence, Mastery, and Spaced Review

**Goal:** Track progress beyond lesson completion.

### Tasks

1. Record exercise attempt summaries.
2. Map exercise results to target skills.
3. Aggregate evidence across sessions.
4. Track exercise variety and hint usage.
5. Implement transparent mastery rules.
6. Implement confidence levels.
7. Implement spaced review scheduling.
8. Add tests for success, failure, delayed review, and sparse evidence.
9. Keep lesson completion and skill mastery separate.
10. Provide a local data migration if needed.

### Acceptance criteria

- One successful exercise cannot mark a skill fluent.
- Status changes require sufficient evidence.
- A failed review can schedule earlier practice.
- Successful delayed practice can extend the interval.
- The learner can practice any skill at any time.
- Existing lesson completion data remains intact.
- Evidence can be exported and restored through the backup system.

---

## 21. Phase 6 — Adaptive Practice Recommendations

**Goal:** Recommend what the learner should practice next, with understandable reasons.

### Tasks

1. Rank due reviews.
2. Identify weak or unstable skills.
3. Identify recently introduced skills needing reinforcement.
4. Select exercises that match available prerequisites.
5. Balance review, focused practice, and transfer.
6. Avoid repeatedly selecting the same exercise family.
7. Apply a configurable session duration.
8. Explain recommendations using actual evidence.
9. Allow the user to override recommendations.

### Acceptance criteria

- Recommendations are deterministic for the same stored state and configuration.
- Recommendations do not rely on cloud services.
- The learner can skip or change an activity.
- No skill is recommended if required exercise support is missing.
- Recommendations explain why an activity was selected.
- The system does not overload the session with overdue items.

---

## 22. Phase 7 — Learning UI Integration

**Goal:** Integrate the new system into Clave without disrupting the existing interface.

### Proposed navigation

- Academy
- Practice
- Review
- Skills

Keep existing repertoire and practice navigation accessible.

### Academy

- Existing lessons
- Clear learning objectives
- Prerequisite context
- Guided demonstration
- Guided and independent practice
- Lesson completion separate from mastery

### Practice

- Generate a new exercise
- Choose a skill
- Practice a recommended skill
- Choose available exercise types
- Adjust session length and hints

### Review

- Due skills
- Short retrieval tasks
- Clear reason for review
- Option to postpone or practice now

### Skills

- Skill map
- Status and evidence confidence
- Last practice
- Next review
- Practice and learn actions

### Acceptance criteria

- Existing Learn and Practice functionality remains available.
- The UI is understandable to a complete beginner.
- Keyboard navigation and accessible labels are supported.
- Mobile layouts remain usable.
- No unnecessary animations or gamification are introduced.

---

## 23. Phase 8 — Curriculum Repair and Expansion

**Goal:** Make the educational sequence appropriate for absolute beginners and ensure musical correctness.

### Tasks

1. Audit all 20 existing lessons.
2. Correct verified musical or explanatory defects.
3. Map each lesson to skills and prerequisites.
4. Identify missing foundational topics.
5. Split lessons only when the existing content is too broad.
6. Add lessons only when needed to close a demonstrated curriculum gap.
7. Keep advanced topics available without presenting them as beginner prerequisites.
8. Add generated practice follow-ups to suitable lessons.
9. Add regression tests for lesson data and musical consistency.

### Recommended curriculum coverage

Use this order as a target progression, not a rigid lock system:

1. Keyboard orientation and note names
2. First notes and simple melodies
3. Basic staff notation and treble clef
4. Basic rhythm, pulse, and rests
5. Bass clef and grand staff
6. Left-hand foundations
7. Reading and playing with both hands
8. Intervals and basic harmony
9. Major and minor scales
10. Triads and simple accompaniment
11. Accessible repertoire and sight-reading
12. Expression and technique
13. More advanced harmony, styles, and counterpoint

### Acceptance criteria

- Every lesson has a clear objective and completion outcome.
- Explanations are understandable without prior music knowledge.
- Musical examples match the written explanation.
- Advanced concepts have explicit prerequisites or introductory explanations.
- Existing progress remains associated with the correct lesson IDs.

---

## 24. Phase 9 — Persistence, Performance, Offline Behavior, and Release Hardening

**Goal:** Ensure the learning system remains reliable in the existing lightweight application.

### Tasks

1. Profile generated exercise performance.
2. Review storage volume and retention.
3. Decide whether IndexedDB is needed for detailed history.
4. Verify PWA caching of learning modules.
5. Ensure core generators work offline.
6. Verify backup export and restore.
7. Test low-memory and mobile scenarios.
8. Test long sessions and repeated generation.
9. Review accessibility.
10. Review licensing and documentation for any new dependencies.

### Acceptance criteria

- Core learning and generation work offline.
- No mandatory network request is introduced.
- Storage migrations are tested.
- App remains responsive on supported devices.
- No user progress is lost.
- Build, lint, and tests pass where the environment supports them.

---

# PART VII — QUALITY, TESTING, AND SAFETY

## 25. Testing Strategy

### 25.1 Unit tests

Test:

- Seeded random generator
- Generator configuration validation
- Exercise determinism
- Exercise musical validity
- Measure duration
- Note-to-staff mapping
- Staff-to-note mapping
- Key signature and accidental logic
- Skill prerequisite graph
- Skill evidence aggregation
- Mastery status transitions
- Review scheduling
- Recommendation ranking
- Storage migration

### 25.2 Property-based and invariant tests

Where practical, test invariants across many generated seeds:

- Every note is within the configured range.
- Every note belongs to the permitted pitch set.
- Every rhythm measure has the expected duration.
- Every generated exercise has an answer key.
- Every generated exercise references valid skills.
- No unsupported hand value is emitted.
- No contradictory note timing is emitted.
- Reproducibility holds for a fixed seed.

### 25.3 Integration tests

Test:

- Generator → exercise UI
- Generator → Practice Engine
- Practice Engine → skill evidence
- Skill evidence → mastery status
- Mastery status → review scheduler
- Review scheduler → daily practice recommendation
- Backup export → restore
- MIDI input → exercise evaluation
- Virtual keyboard input → exercise evaluation

### 25.4 Manual QA

Test at minimum:

- Absolute beginner with no music knowledge
- Learner using only the virtual keyboard
- Learner using a MIDI keyboard
- Learner with slow but accurate responses
- Learner who makes repeated errors
- Learner returning after several days
- Learner who skips recommendations
- Learner who practices an advanced topic early
- Learner who imports and practices a piece
- Offline use after initial app caching

### 25.5 Test honesty

Never state that a test passed unless it was executed. If the environment lacks dependencies, hardware, or browser support, state the limitation and provide a manual test procedure.

---

## 26. Accessibility and Beginner Experience

- Use plain language and define musical terms.
- Do not rely on color alone to communicate correctness.
- Provide keyboard-accessible controls.
- Use visible focus indicators.
- Ensure sufficient contrast.
- Support reduced motion preferences.
- Make notation and keyboard visuals scalable.
- Avoid tiny timing targets on touch devices.
- Provide audio examples with visual alternatives.
- Let users repeat explanations and demonstrations.
- Do not make speed a requirement for early learning.

---

## 27. Privacy and Local-First Behavior

- Keep skill evidence and practice history on the user's device.
- Do not transmit learning data to an external service.
- Do not add telemetry or remote analytics.
- Do not require login.
- Explain backup/export behavior clearly.
- Provide a way to reset learning data with explicit confirmation, without affecting unrelated user content unless the user chooses that.
- Do not collect personal information for adaptive learning.

---

# PART VIII — GOOGLE AI STUDIO WORKING INSTRUCTIONS

## 28. How Google AI Studio Must Execute This Plan

Work in the existing Clave repository. Treat this document as a phased implementation specification.

### Mandatory workflow for every phase

1. Inspect the current source files relevant to the phase.
2. Summarize the current implementation before editing.
3. Identify the smallest cohesive change.
4. State which files will be modified and why.
5. Preserve existing functionality and data.
6. Implement only the current phase.
7. Add or update tests.
8. Run relevant tests, type checks, and build commands.
9. Report actual results, including failures and limitations.
10. Do not begin the next phase until the current phase's acceptance criteria are met or explicitly documented as blocked.

### Do not

- Rewrite the whole application.
- Replace the existing Practice Engine without a verified reason.
- Invent APIs or assume file contents.
- Change lesson IDs.
- Reset LocalStorage.
- Add a cloud backend.
- Add runtime Gemini dependencies for exercise generation.
- Generate random, musically invalid note sequences.
- Claim browser or MIDI hardware tests were performed if they were not.
- Implement multiple phases in one unreviewed change.

### Required phase report

At the end of each phase, provide:

- Phase name and objective
- Source files inspected
- Files changed
- Behavior added or changed
- Tests added
- Commands actually run
- Test/build results
- Known limitations
- Data migration impact
- Acceptance criteria status
- Recommended next phase

---

## 29. Initial Master Prompt for Google AI Studio

Use the following prompt to begin implementation:

> You are working on the existing Clave open-source piano learning application. Read the full “Adaptive Learning & Exercise Generation — Product, Pedagogy and Engineering Design Document” before making changes.
>
> Clave is a local-first, lightweight piano learning and practice application. Its learning philosophy is that lesson completion is not mastery. Learners need varied, repeated, delayed, and transferable practice. The application must generate deterministic, musically valid exercises, evaluate performance, track skills over time, and recommend useful practice.
>
> Do not create a replacement application. Do not rewrite the entire repository. Preserve the existing React/TypeScript architecture, visual identity, music data model, Practice Engine, MIDI, audio, importers, repertoire, PWA behavior, local storage, and all existing user data.
>
> Do not use Gemini or another generative model at runtime to create notes, rhythms, scores, or evaluation results. Exercise generation and musical validation must be deterministic, testable, and work offline. Google AI Studio is being used to develop the application, not as a required runtime service.
>
> Implement the plan in phases. Begin with **Phase 0 — Repository Audit and Baseline only**. Inspect the current source and report the actual lesson inventory, existing skill and exercise capabilities, Practice Engine integration points, storage schema, tests, and baseline build status. Do not modify source code during Phase 0.
>
> Verify all findings against the current repository. Do not rely on previous summaries. Do not assume that a reported issue is real until you reproduce it from the source.
>
> After Phase 0, stop and present the phase report. Wait for approval before implementing Phase 1.
>
> For every later phase, make the smallest cohesive change, add tests, run the available checks, report actual results, and stop at the phase gate. Never claim a test passed unless it was executed.

---

# APPENDIX A — INITIAL ACCEPTANCE CHECKLIST

A release of the adaptive learning foundation is acceptable only when:

- [ ] Existing lessons and lesson IDs are preserved.
- [ ] Existing progress is preserved.
- [ ] Skill definitions are independent of React.
- [ ] Lessons map to explicit skills.
- [ ] Exercise definitions are typed.
- [ ] Generation is seeded and reproducible.
- [ ] Generated exercises are musically validated.
- [ ] Initial note-recognition generator works.
- [ ] Initial keyboard-finding generator works.
- [ ] Initial note-sequence generator works.
- [ ] Generated exercises use the shared Practice Engine.
- [ ] Skill evidence is recorded locally.
- [ ] Lesson completion is distinct from mastery.
- [ ] Mastery requires varied evidence over time.
- [ ] Spaced review is deterministic and tested.
- [ ] Recommendations include understandable reasons.
- [ ] The learner can override recommendations.
- [ ] Core learning functionality works offline.
- [ ] Backup and restore preserve learning data.
- [ ] Automated tests cover critical invariants.
- [ ] No mandatory account, cloud, analytics, or AI runtime dependency exists.

---

# APPENDIX B — DESIGN DECISIONS TO KEEP EXPLICIT

The following decisions must remain visible during implementation:

1. **Mastery is an estimate, not a permanent certificate.** Skills can become less reliable after inactivity.
2. **Practice variety matters.** Repeating the same memorized pattern is not sufficient evidence of transfer.
3. **Musical validity is mandatory.** Randomness is not a substitute for music theory.
4. **Speed is secondary.** Accuracy and stable performance matter more, especially for beginners.
5. **The learner remains in control.** Recommendations are guidance, not restrictions.
6. **The shared music core is authoritative.** Learning exercises and repertoire practice should not drift into incompatible systems.
7. **Offline is a core requirement.** The application must not depend on a remote AI service to teach or generate exercises.
8. **Build from general to specific.** Establish the skill model and exercise framework before expanding the curriculum or adding many generators.
9. **Do not over-engineer.** Add abstractions only when they solve a demonstrated problem.
10. **Teach for independent musicianship.** The ultimate goal is not to keep the learner inside Clave, but to help them read, understand, practice, and play music independently.

---

**End of document.**
