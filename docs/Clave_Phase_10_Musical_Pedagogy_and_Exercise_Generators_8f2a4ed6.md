# Clave — Phase 10: Musical Pedagogy, Technique Accuracy & Advanced Exercise Generators

**Implementation brief for Google AI Studio**  
**Status:** Proposed development phase  
**Target:** Extend the existing Clave application without breaking its current curriculum, adaptive-learning engine, learner progress, or deterministic exercise-generation architecture.

---

## 1. Purpose

Phase 10 improves the musical correctness and pedagogical quality of Clave's generated exercises. The current adaptive-learning foundation is a strong architectural step, but several exercise generators still use simplified musical logic that is not sufficiently accurate for teaching real piano technique and musicianship.

This phase must move Clave from generating exercises that are structurally valid to generating exercises that are also **musically correct, technically appropriate, progressively sequenced, and pedagogically meaningful**.

The work must be incremental. Do not replace the existing learning engine or rewrite the application wholesale. Audit the current implementation first, preserve working behavior, and implement the changes in small, testable stages.

## 2. Existing project context and constraints

The current project already contains:

- A skill catalog with 25 skill definitions.
- Skill tracking, mastery rules, review scheduling, and adaptive recommendations.
- A deterministic seeded random-number generator.
- An exercise registry, evaluator, and validator.
- Four generator modules:
  - `noteRecognitionGenerator.ts`
  - `keyboardFindingGenerator.ts`
  - `noteSequenceGenerator.ts`
  - `rhythmGenerator.ts`
- Learner-facing Academy, Review, Skills, and adaptive-practice views.
- A curriculum with 20 lessons, 20 drill records, and 6 tracks.

The current runtime exercise system supports only a subset of the skills. Do not mark a skill as trainable merely because it exists in the skill catalog. A skill should become eligible for adaptive recommendations only when there is a generator that genuinely trains that skill and its output passes the relevant musical and pedagogical validation.

### Important existing limitations to address

1. **Scale fingering is not reliable.** The current note-sequence generator uses a plausible-finger assignment that cycles through finger numbers. This is not a valid substitute for piano scale fingering and does not model thumb-under or finger-over transitions.
2. **Scale exercises are not necessarily scales.** Random notes selected from a scale's pitch collection do not constitute a correctly structured ascending or descending scale exercise.
3. **Grand-staff training is too shallow.** The current `grand` clef mode can choose one clef for an exercise. It does not reliably teach reading across both staves, the middle-C boundary, or coordinated two-hand staff reading.
4. **Rhythm presentation is mostly textual.** The current rhythm UI uses labels/cards such as “Whole (4)”, “Eighth (0.5)”, “Rest”, “Tap”, and “Tie”. These can support early recognition, but they do not yet provide a conventional notation-reading experience.
5. **Several advanced skills lack dedicated generators.** Examples include chord progressions, two-hand melody and accompaniment, pedaling, advanced harmony, counterpoint, sight-reading, and melody imitation/memory.
6. **Practice-block identity needs correction.** `AdaptivePracticeView.tsx` currently initializes a session-block ID once when the component mounts. If a learner ends a block and starts another without unmounting the component, the same ID may be reused. Generate a new ID for every new practice block, while keeping it stable for all attempts within that block.

## 3. Non-negotiable engineering principles

### 3.1 Preserve the current architecture

- Keep the existing skill catalog, skill tracker, mastery rules, review scheduler, recommendation engine, exercise registry, evaluator, validator, and seeded PRNG.
- Extend existing abstractions where practical instead of creating parallel systems.
- Avoid broad refactors unrelated to Phase 10.
- Preserve existing lesson IDs, drill IDs, track IDs, and saved learner progress.
- Do not silently change the meaning of existing skill IDs or exercise types.

### 3.2 Deterministic generation

For the same generator version, configuration, and seed, generation must produce the same exercise.

- Do not call Gemini or another remote model to generate exercises at runtime.
- Use deterministic local rules and the existing seeded PRNG.
- Keep generated exercise data serializable.
- Record the generator version in generated exercise metadata where appropriate, so future generator improvements can be distinguished from older attempts.

### 3.3 Separate musical content from presentation

Generators should produce structured musical data. UI components should render that data.

Do not encode musical meaning only in display strings. For example, a note should carry pitch, octave, spelling, clef/staff position, and any relevant accidental as structured fields. A rhythm event should carry its duration and notation semantics, not only a label.

### 3.4 Validate before presenting

Every generated exercise must pass:
- Structural validation.
- Musical-rule validation.
- Skill-target validation.
- Difficulty and prerequisite validation.
- Answer-key consistency checks.

If generation fails, retry deterministically within a bounded number of attempts. If no valid exercise can be produced, return a typed generation failure rather than displaying a broken or misleading exercise.

### 3.5 Teach one meaningful thing at a time

- Introduce one new technical concept at a time.
- Do not combine unfamiliar notation, difficult rhythm, unfamiliar key signatures, and complex fingering in one early exercise.
- Increase difficulty by controlled dimensions.
- Provide a short explanation when the learner makes an error, not only “incorrect”.
- Distinguish a conceptual error from a performance/timing error where the exercise format allows it.

### 3.6 No false claims of skill coverage

A skill must not be marked as supported simply because a generic exercise can include some related notes. For example, a random note sequence from a scale does not adequately train scale technique, and isolated note naming does not adequately train grand-staff reading.

---

## 4. Phase 10 delivery plan

Implement the following work packages in order. Each package should be completed, tested, and reviewed before moving to the next.

# Work Package 10.0 — Audit, contracts, and session identity

### Objectives

1. Inspect the current exercise type definitions, generator registry, skill-to-exercise mappings, exercise evaluator, validator, and adaptive recommendation filters.
2. Document which skills are genuinely supported by each generator.
3. Fix practice-block ID reuse.
4. Define shared structured musical-data contracts before adding new generators.

### Required changes

- In `AdaptivePracticeView.tsx`, create a fresh `sessionBlockId` whenever a new practice block starts, not only when the component mounts.
- Keep that ID stable for all attempts in the same block.
- Ensure completed blocks have unique IDs and that session-day/mastery calculations can distinguish separate blocks correctly.
- Add or extend shared types for:
  - Pitch and octave.
  - Note spelling and accidental.
  - Clef and staff position.
  - Hand and finger number.
  - Musical event and sequence.
  - Duration and rhythmic event.
  - Key signature and scale definition.
  - Exercise constraints and validation results.
- Do not introduce a second competing representation if equivalent types already exist.

### Acceptance criteria

- Starting two practice blocks in the same mounted view creates two different block IDs.
- All attempts inside one block share the same block ID.
- Existing progress data remains readable.
- Existing domain tests continue to pass.
- A documented support matrix maps each skill to a generator and the exact exercise behavior that trains it.

# Work Package 10.1 — Correct scale exercises and piano fingering

### Objective

Replace generic scale-like note sequences with real scale exercises and technically correct fingering.

### Required generator

Create a dedicated `scaleExerciseGenerator.ts` (or extend the existing generator architecture with an equally clear dedicated module).

### Functional requirements

The generator must support, in staged order:

1. C major, one octave, right hand.
2. C major, one octave, left hand.
3. C major, ascending and descending.
4. Other beginner-friendly major scales only after their fingering patterns are explicitly defined and tested.
5. Additional octaves and more keys only when the fingering data is available and validated.

### Fingering rules

Do not use modulo cycling or generic “plausible finger” assignment for scales.

For a standard one-octave C-major scale:

- Right hand ascending: `1-2-3-1-2-3-4-5`.
- Left hand ascending: `5-4-3-2-1-3-2-1`.

Descending patterns must be defined explicitly and validated against the corresponding hand and scale.

The generator must model:
- Thumb-under transitions.
- Finger-over transitions where relevant.
- Starting and ending fingers.
- Hand identity.
- Direction.
- Scale degree and pitch.
- Transition points between fingers.

Do not assume that all scales share the same fingering. Store key-, hand-, direction-, and range-specific fingering patterns in explicit data definitions.

### Exercise modes

- Identify the next note in a scale.
- Select the correct fingering for a note.
- Follow a displayed scale sequence.
- Play or enter a scale sequence, if the existing input system supports it.
- Detect the location of a thumb crossing in a sequence.

Only expose modes that can be evaluated correctly by the current application.

### Pedagogical progression

- Start with one hand and one octave.
- Teach the note sequence before adding fingering.
- Teach the crossing point explicitly.
- Combine notes and fingering only after each has been introduced.
- Add descending motion after ascending motion is understood.
- Add the other hand as a separate learning step.
- Introduce additional keys only after their fingering patterns and explanations are verified.

### Acceptance criteria

- Every generated scale is a valid ordered scale, not a random permutation of scale tones.
- The note spelling and octave are correct.
- The fingering matches the selected hand, key, direction, and range.
- Crossing events are explicitly represented.
- Tests cover ascending and descending C-major patterns for both hands.
- Invalid or missing fingering data prevents generation; it must never fall back to cycling finger numbers.

# Work Package 10.2 — Intervals, triads, and chord foundations

### Objective

Introduce reliable interval and chord exercises that teach musical relationships rather than isolated memorization.

### Suggested generators

- `intervalExerciseGenerator.ts`
- `chordExerciseGenerator.ts`

Reuse the shared pitch, key, and interval contracts.

### Interval learning sequence

Start with a limited set of intervals and expand gradually:

1. Unison and octave.
2. Seconds and thirds.
3. Fourths and fifths.
4. Sixths and sevenths.
5. Compound intervals, only after the basic interval concepts are established.

Support, where appropriate:
- Ascending and descending intervals.
- Harmonic and melodic intervals.
- Interval identification by sound only if audio playback and evaluation are available.
- Keyboard-distance recognition.
- Notation-based interval recognition.

### Chord learning sequence

Start with:
1. Major triads.
2. Minor triads.
3. Root position.
4. Inversions.
5. Basic chord recognition and construction.

Later extensions may include diminished and augmented triads, seventh chords, and functional harmony, but must not be activated before their prerequisite content and evaluation methods exist.

### Validation requirements

- Verify interval size from the actual pitches, not from a display label.
- Verify chord quality and inversion from the note content.
- Handle enharmonic spelling deliberately.
- Do not confuse a chord's pitch-class set with its written spelling.
- Ensure answer keys are derived from the same canonical musical data as the prompt.

### Acceptance criteria

- Unit tests cover interval size, direction, spelling, and octave.
- Unit tests cover major/minor triads and inversions.
- Generated exercises have one unambiguous correct answer unless the exercise explicitly allows enharmonic alternatives.
- Adaptive recommendations expose interval/chord skills only when their generators are active and tested.

# Work Package 10.3 — Genuine grand-staff reading

### Objective

Teach learners to read notes across treble and bass staves, including the middle-C region, rather than randomly selecting one clef for an exercise.

### Required generator

Create a dedicated `grandStaffReadingGenerator.ts`.

### Functional requirements

- Represent treble and bass staves together.
- Represent middle C and ledger-line notes correctly.
- Generate exercises that intentionally move between the staves.
- Support note identification on either staff.
- Include sequences that cross the middle-C boundary.
- Where the application supports two-hand input, distinguish right-hand and left-hand parts.
- Keep staff position, pitch, octave, clef, and hand assignment consistent.

### Pedagogical progression

1. Review treble staff notes.
2. Review bass staff notes.
3. Introduce middle C as the bridge between the staves.
4. Practice notes close to the middle-C region.
5. Alternate between treble and bass notes.
6. Read short sequences that move between the two staves.
7. Introduce simple two-hand reading only when the input and evaluation model can assess both parts.

### Acceptance criteria

- A `grand` exercise must genuinely contain both staves or explicitly identify a single-staff preparatory mode.
- The generator must not satisfy a grand-staff skill by randomly choosing only one clef.
- Middle-C and ledger-line placement is tested.
- Hand assignment, when present, is consistent with the exercise's stated task.
- Visual rendering clearly distinguishes both staves.

# Work Package 10.4 — Conventional rhythm notation and rhythm pedagogy

### Objective

Move rhythm exercises from text-only duration cards toward readable rhythmic notation while retaining accessible early-learning modes.

### Required changes

- Keep rhythm events structured independently of their visual labels.
- Render conventional noteheads, stems, beams, rests, dots, ties, and bar lines as appropriate.
- Display time signature and measure boundaries.
- Preserve a text/accessibility label for every symbol.
- Ensure the notation renderer and evaluator use the same duration model.

### Rhythm progression

1. Whole, half, and quarter notes/rests.
2. Eighth notes/rests.
3. Dotted values.
4. Simple 2/4, 3/4, and 4/4 measures.
5. Sixteenth notes after the learner is ready.
6. Compound meter such as 6/8 as a later topic.
7. Ties and syncopation only after their prerequisites are taught.

### Musical validation

- The sum of event durations must match the measure length.
- Ties must connect compatible notes and preserve total duration.
- Rests must be represented as rests, not silent notes.
- Dotted durations must be calculated correctly.
- Beaming must follow the selected meter and grouping rules.
- Do not generate visually ambiguous notation.

### Interaction and evaluation

Support the interaction modes that the app can evaluate reliably:
- Identify a rhythm symbol.
- Count a measure.
- Tap or clap a displayed rhythm, if timing input is available.
- Identify the number of beats in a measure.
- Complete a missing rhythmic value.

Do not claim accurate rhythm-performance assessment if the app does not have a reliable timing input mechanism.

### Acceptance criteria

- Measures are mathematically complete.
- Notation matches the structured event data.
- Ties, dots, rests, and beams pass unit tests.
- Existing text labels remain available for accessibility and beginner scaffolding.
- The learner can gradually transition from labels to notation.

# Work Package 10.5 — Sight-reading foundations

### Objective

Create a true beginner sight-reading pathway only after note reading, rhythm reading, and keyboard mapping are sufficiently established.

### Required generator

Create `sightReadingExerciseGenerator.ts`.

### Scope for the first release

- Short, single-staff, single-hand excerpts.
- Limited note range.
- Simple rhythms already taught in the curriculum.
- A small number of notes per excerpt.
- Clear key and meter information.
- No unintroduced accidentals or rhythms.

### Difficulty controls

Difficulty should be determined by explicit dimensions, such as:
- Number of notes.
- Pitch range.
- Stepwise versus skipwise motion.
- Rhythmic complexity.
- Position shifts.
- Accidentals.
- Tempo, only if tempo measurement exists.

Do not increase several dimensions at once.

### Acceptance criteria

- Every excerpt uses only concepts already introduced or explicitly taught in the exercise.
- The generator validates pitch range, rhythm, key, and meter.
- A sight-reading skill is not activated if the application can only ask the learner to name isolated notes.
- The system can explain the specific error category, such as wrong pitch, wrong rhythm, or wrong order, where input data permits.

# Work Package 10.6 — Two-hand coordination and accompaniment foundations

### Objective

Build a safe progression toward independent hands and simple coordination.

### Suggested generator

`twoHandCoordinationGenerator.ts`

### Staged scope

1. Separate right-hand and left-hand patterns.
2. Simultaneous single notes.
3. Simple repeated-note accompaniment.
4. Basic melody over a sustained bass note.
5. Simple melody over a repeated bass pattern.
6. More varied coordination only after earlier patterns are mastered.

### Requirements

- Represent each hand as a separate voice or part.
- Preserve a shared timeline.
- Represent simultaneous events explicitly.
- Validate that both parts align to the same measure and meter.
- Avoid generating impossible or pedagogically inappropriate hand assignments.
- Use only note ranges and rhythms already taught.

### Acceptance criteria

- The exercise data clearly identifies right-hand and left-hand events.
- Simultaneous events are aligned correctly.
- The evaluator can identify which hand/part contains an error if the input system supports it.
- The skill is not recommended until a meaningful two-part exercise is available.

# Work Package 10.7 — Melody imitation and musical memory

### Objective

Add a controlled pathway for listening, remembering, and reproducing short musical patterns, but only if audio playback and learner input can be evaluated reliably.

### Suggested generator

`melodyImitationGenerator.ts`

### Prerequisites

- A reliable way to play generated melodies.
- A reliable way for the learner to reproduce or select the melody.
- A defined evaluation model for pitch, order, and (if supported) rhythm.

### Staged progression

1. Two- or three-note patterns.
2. Patterns using a limited pitch set.
3. Slightly longer patterns.
4. Patterns with simple rhythmic variation.
5. Memory delay introduced gradually.

### Acceptance criteria

- The target melody is deterministic for a given seed.
- Playback and answer data derive from the same canonical sequence.
- Evaluation distinguishes pitch errors from order errors.
- Do not activate this skill if the app cannot present and assess the listening task.

# Work Package 10.8 — Pedaling and advanced skills: defer until prerequisites exist

Pedaling, seventh chords, jazz harmony, blues scales, syncopated accompaniment, polyphonic counterpoint, and advanced two-hand repertoire should remain unavailable to adaptive recommendations until their prerequisite generators, content, and evaluation rules are implemented.

Do not create superficial placeholder generators just to increase the number of supported skills.

For each future advanced skill, require:
- Explicit prerequisites.
- A defined musical concept.
- A dedicated exercise format.
- A deterministic generator.
- A valid evaluator.
- Unit tests and learner-facing explanation.
- A clear mastery policy.

---

## 5. Skill-to-generator eligibility rules

The adaptive system must use a reliable capability map.

For each skill, store or derive:
- Whether a generator exists.
- Which exercise types genuinely train it.
- Whether the evaluator supports the required response.
- Whether the skill's prerequisites are met.
- Whether the generator is enabled for learners.

A skill is eligible for recommendation only when all required conditions are true.

Suggested capability states:

- `planned`: skill is defined but no suitable generator exists.
- `implemented`: generator exists but is not yet fully validated or enabled.
- `validated`: generator and evaluator pass required tests.
- `enabled`: validated and approved for learner-facing recommendations.

Do not change the existing skill status meanings (`not-introduced`, `introduced`, `learning`, `needs-review`, `developing`, `consistent`, `fluent`) to represent implementation status. Implementation capability and learner mastery are separate concepts.

## 6. Difficulty and prerequisite model

Every generator should accept explicit difficulty constraints rather than choosing arbitrary complexity.

A generated exercise should be constrained by:
- Learner's introduced concepts.
- Skill prerequisites.
- Current target skill.
- Current difficulty level.
- Supported input/evaluation mode.
- Musical validity rules.

The generator must not assume that a learner has mastered a concept simply because it appears in the skill catalog.

When a new concept is introduced:
1. Explain it.
2. Demonstrate it.
3. Give a guided recognition exercise.
4. Give a simple application exercise.
5. Review it later through the existing scheduler.

The existing adaptive engine should remain responsible for deciding what to practice next. Generators should be responsible for producing valid exercises for the selected skill and constraints.

## 7. Learner feedback requirements

Feedback should be short, specific, and instructional.

Examples of useful feedback:
- “The scale continues with F. The right hand uses finger 1 here because the thumb passes under after E.”
- “This note is on the bass staff. Check the clef before naming the pitch.”
- “The measure needs four quarter-note beats. This measure currently contains three.”
- “The chord contains a minor third, so it is a minor triad.”

Avoid feedback that:
- Merely repeats “wrong”.
- Gives an answer without explaining the underlying concept.
- Claims a physical technique was performed correctly when the app only checked a selected answer.
- Infers hand posture, touch, tone, or pedaling quality without appropriate sensors/input.

## 8. UI and accessibility requirements

- Keep the current visual language and component architecture.
- Make notation readable on desktop and mobile.
- Do not rely on color alone to distinguish hands, staves, or correct/incorrect answers.
- Provide text alternatives for notation symbols.
- Support keyboard navigation and visible focus.
- Keep beginner explanations concise and optionally expandable.
- Make the current task and target skill obvious.
- Avoid cluttering the screen with several new concepts at once.

Suggested UI components may include:
- `ScaleExerciseView`
- `GrandStaffExerciseView`
- `IntervalExerciseView`
- `ChordExerciseView`
- `SightReadingExerciseView`
- `TwoHandExerciseView`

Reuse existing exercise runner patterns where practical. Do not create separate UI frameworks for each generator.

## 9. Testing strategy

Testing is a release requirement, not an optional final polish.

### 9.1 Unit tests

Add deterministic tests for:
- Scale note order and spelling.
- Scale fingering by hand, key, direction, and octave range.
- Thumb-crossing events.
- Interval calculation and spelling.
- Chord quality and inversion.
- Grand-staff pitch and staff-position mapping.
- Middle C and ledger lines.
- Rhythm duration totals and notation semantics.
- Sight-reading prerequisite constraints.
- Two-hand timeline alignment.
- Generator determinism for identical seeds.
- Validator rejection of invalid generated content.

### 9.2 Property-based or invariant tests

Where practical, test invariants across many deterministic seeds:
- Every generated measure has the correct duration.
- Every generated scale follows the declared scale pattern.
- Every finger number is valid for the selected hand and pattern.
- Every generated interval matches its stated interval.
- Every chord matches its stated quality and inversion.
- Every generated grand-staff note maps to the correct clef and staff position.
- No exercise contains concepts outside its configured difficulty/prerequisite limits.

### 9.3 Integration tests

Verify:
- New generators are registered correctly.
- Skill-to-generator capability mappings are accurate.
- Unsupported skills are filtered from recommendations.
- Exercise attempts update the intended skill evidence.
- Practice-block IDs are unique between blocks.
- Review scheduling and mastery calculations still work.
- Existing lessons, drills, and saved progress remain intact.

### 9.4 Regression tests

Run all existing domain tests after each work package. Add regression tests for every bug fixed during Phase 10.

Do not claim the project builds successfully unless dependency installation, type-checking, and the production build have actually completed successfully.

## 10. Suggested implementation order

Use this order to reduce risk:

1. **10.0 — Audit, shared contracts, and session identity**
2. **10.1 — Correct scale exercises and fingering**
3. **10.2 — Intervals and triads**
4. **10.3 — Grand-staff reading**
5. **10.4 — Conventional rhythm notation**
6. **10.5 — Sight-reading foundations**
7. **10.6 — Two-hand coordination**
8. **10.7 — Melody imitation and memory**
9. **10.8 — Advanced skills remain gated until genuinely supported**

Each work package should be independently reviewable and should not be started until the previous package passes its acceptance criteria.

## 11. Definition of done

Phase 10 is complete only when:

- The session-block ID bug is fixed and covered by tests.
- Scale exercises use real scale sequences and explicit, correct fingering patterns.
- The grand-staff skill trains both staves and the middle-C relationship.
- Rhythm notation is represented and rendered conventionally for the supported rhythmic vocabulary.
- Interval and triad exercises are musically validated.
- Sight-reading and two-hand skills are enabled only when their generators and evaluators genuinely support them.
- Unsupported advanced skills remain gated rather than receiving misleading generic exercises.
- All new generators are deterministic and validated.
- Existing adaptive-learning behavior and saved progress remain compatible.
- All domain tests pass.
- Type-checking and production build pass in an environment with dependencies installed.
- The implementation report lists completed work, deferred work, tests run, and any known limitations.

## 12. Instructions to Google AI Studio

Work directly in the existing Clave codebase.

Before changing code:

1. Inspect the current project structure and the relevant files.
2. Confirm the actual current types and interfaces; do not assume names or shapes from this document.
3. Identify the smallest safe implementation for Work Package 10.0.
4. Report the files you intend to change and why.
5. Preserve existing IDs, learner data, and working functionality.

Then implement **Work Package 10.0 only**.

After implementation:

- Run the tests and checks available in the project.
- Add regression tests.
- Report exact commands run and their results.
- List files changed.
- Identify any checks that could not be run and why.
- Do not proceed automatically to Work Package 10.1.

Wait for review and approval before implementing the next work package.

### General instruction

Do not fabricate musical correctness. If a fingering pattern, notation rule, or evaluation method is uncertain, make the uncertainty explicit and keep the affected feature disabled until it can be verified. Correctness and teachability are more important than the number of available exercises.
