# CLAVE COMPOSITION INTELLIGENCE
## Product, Pedagogy & Engineering Specification
**For Google AI Studio | Version 1.0 | December 2026**

> **Primary instruction:** Implement Composition Intelligence as an optional, modular capability inside the existing Clave application. Do not rebuild the app. Users must always be able to play an imported piece immediately, without analysis, readiness checks, prerequisite lessons, or a preparation plan.

## 0. Product promise
“Understand what this piece asks of you — and prepare for it in the way that suits you.”

The end goal: after a user imports a composition, Clave can (1) analyze its estimated difficulty, (2) identify likely required musical and technical skills, (3) compare those requirements with the user’s existing skill evidence, and (4) offer an optional personalized plan using existing lessons, exercise generators, review scheduling, and focused passage practice.

**Curiosity first. Never gate playing.** Analysis and plans are opt-in, editable, dismissible, and non-punitive.

## 1. Goals
- Analyze imported and built-in pieces with deterministic, explainable metrics.
- Estimate overall and multidimensional difficulty.
- Identify essential, useful, and incidental skill requirements.
- Show evidence, confidence, and source limitations for each inference.
- Compare requirements with the existing Skill Catalog / Skill Tracking.
- Offer an optional preparation plan linked to existing lessons and exercises.
- Identify difficult measure ranges, not only whole-piece averages.
- Keep everything local-first, offline-capable, and independent of runtime AI services.

## 2. Non-goals
- No compulsory learning path or locked repertoire.
- No forced readiness test or plan completion.
- No replacement of the existing curriculum, Skill Catalog, exercise engine, or import pipeline.
- No automatic mutation, simplification, transposition, deduplication, or hand reassignment of the original piece.
- No claims of exact universal grade or guaranteed physical playability from MIDI alone.
- No cloud, account, analytics, or runtime generative-AI dependency.

## 3. Existing repository context to preserve
Observed in the supplied repository; verify on the current branch before coding:
- `src/types/music.ts`: `Piece`, `NoteEvent`; `Piece.difficulty` currently uses `Foundational | Intermediate | Advanced`.
- `src/utils/scoreImporters.ts`: import formats include `auto`, `csv`, `abc`, `musicxml`, `midi`, `json`, `sequence`; MIDI, MusicXML/MXL and text import paths exist.
- `src/components/RepertoireLibrary.tsx`: repertoire/import UI.
- `src/learning/playabilityValidator.ts`: deterministic heuristic diagnostics for spans, leaps, crossings, overlaps, duplicates and measure completeness. Its own comments correctly state this is not proof of physical playability.
- `src/learning/skillCatalog.ts`: existing skill IDs and prerequisites. Reuse them; do not create duplicate skills.
- `src/components/AdaptivePracticeView.tsx` and existing learning modules: reuse where possible.
- MIDI duplicate detection and user choice exist in `scoreImporters.ts` / `RepertoireLibrary.tsx`. Respect Keep All / Remove Suspected Duplicates. Never silently deduplicate.

The normalized `Piece` stores note events (MIDI pitch, start beat, duration, hand, optional velocity/source track), key/time signature, tempo and total beats. This does not necessarily preserve all notation or expressive information. Do not infer unavailable facts.

## 4. User experience: optional by design
1. Import a piece as today.
2. Keep **Play now** available and prominent.
3. Offer a separate **Analyze difficulty & skills** action. Ignore/close it without consequence.
4. Show a concise analysis: estimated difficulty, skill requirements, evidence, confidence, demanding passages, playability diagnostics, and limitations.
5. Offer **Build an optional preparation plan** as a separate explicit action.
6. Plan is editable: reorder, remove, skip, pause, resume, regenerate, change intensity, or dismiss.
7. The learner can start the piece at any time, including before or during the plan.
8. Never nag users who decline analysis/planning.

Use supportive language: “may benefit from”, “optional preparation”, “try it now”. Avoid “not ready”, “must complete”, or locks.

## 5. Analysis dimensions
| Analyzer | Candidate features | Possible skill mapping |
|---|---|---|
| Pitch/reading | pitch range by hand, register changes, accidentals/chromatic density, interval sizes, ledger lines only when notation data exists | keyboard geography, treble/bass/grand-staff reading, accidentals, intervals |
| Rhythm/meter | time signature, durations/rests, dotted values, tuplets if represented, syncopation heuristics, off-beat onsets, tempo changes, density | pulse, note values, meter, dotted rhythm, syncopation, tuplets, sight-reading |
| Harmony | simultaneous pitch groups, candidate triads/sevenths, inversions, bass-root relations, recurring chord patterns | intervals, triads, inversions, progressions, seventh chords |
| Texture/coordination | simultaneous two-hand activity, independent rhythms, melody/accompaniment, bass patterns, voice overlap | two-hand coordination, melody/accompaniment, polyphonic independence |
| Technique/movement | hand-span estimates, leaps, repeated notes, chord size, fast sequences, crossings, position shifts | hand position, leaps, chord technique, scales/arpeggios only where supported |
| Structure | duration, measure count, repetitions/motifs, event density by section, contrasts | musical memory, form awareness, sustained practice |
| Performance metadata | tempo changes, velocity variation if reliable, pedal controller/score markings if preserved | tempo, dynamics, pedaling, articulation only when source supports it |

## 6. Evidence discipline
Every result must be classified as:
- **Measured:** directly computed from source events.
- **Inferred:** likely skill or demand derived from measured patterns.
- **Unknown:** source does not provide enough information.

Important limitations:
- MIDI often cannot preserve enharmonic spelling, clef/staff layout, fingering, articulation, phrasing, or intended pedal use.
- MIDI pitch range alone does not prove ledger-line reading demand.
- Absence of pedal data does not mean no pedal is required.
- Do not infer exact fingering from notes alone.
- Hand-specific claims must be confidence-weighted by hand-assignment confidence.
- Existing playability validation is heuristic, not proof of physical playability.

## 7. Difficulty estimation
Use multidimensional dimensions:
- Reading
- Rhythm
- Technique/movement
- Two-hand coordination
- Harmony/patterns
- Structure/memory
- Tempo/performance

Suggested user-facing bands: Foundational, Beginner, Early Intermediate, Intermediate, Upper Intermediate, Advanced. These are estimates, not official grades. Do not silently replace the existing `Piece.difficulty` enum; store rich analysis separately.

Scoring requirements:
- Deterministic and documented.
- Normalize for piece length and note count.
- Do not let a single outlier or raw duration dominate.
- Report typical difficulty and local peak difficulty separately.
- Treat tempo metadata cautiously.
- Reduce confidence when hand assignment is uncertain.
- Explain every major score with evidence.
- Label difficulty bands clearly in the UI as heuristic estimates ("heuristic estimate, not validated").
- *Scope revision (Dec 2026):* Calibration against piano-teacher ratings and learner trials is optional later research, not a requirement or release gate. Verify deterministic consistency with internal authored regression fixtures (`REGRESSION_FIXTURE_SUITE`).

## 8. Skill mapping
Map findings to existing IDs in `src/learning/skillCatalog.ts`. Build a versioned mapping registry; each rule defines feature predicate, minimum evidence, confidence, importance and explanation.

Classify requirements:
- **Essential:** repeated or structurally central to playing the piece.
- **Useful:** meaningfully helps performance.
- **Incidental:** brief or occasional exposure.

Do not create a skill requirement from one weak or ambiguous occurrence. Every skill ID must resolve to the current catalog. If a needed skill is absent, report the gap and propose an additive catalog change; never invent an ID.

## 9. Readiness comparison
Use current Skill Tracking evidence, not lesson completion alone. Distinguish:
- demonstrated weakness,
- not yet introduced,
- insufficient evidence,
- likely adequate skill.

Do not assume a user is a beginner when there is no data. Say “We’re still learning about your playing.” Avoid a single opaque readiness percentage. If a numeric summary is used, explain it and show confidence. Readiness is advice, never permission.

## 10. Optional preparation plan
Generate only after explicit user action. Use the smallest useful intervention:
- **Lesson:** skill not introduced; deep-link to existing lesson.
- **Exercise:** skill introduced but needs practice; use existing deterministic generators.
- **Review:** skill needs spaced reinforcement; reuse Review Scheduler.
- **Passage practice:** focus on high-demand measures.
- **Piece attempt:** apply skills in the original piece.

The plan should be editable, with light/balanced/focused intensity. Approximate duration only when defensible. Completing a plan item does not equal mastery. Always keep **Start piece now** available.

Example flow: optional bass-clef review → generated triplet exercise → arpeggio exercise → two-hand coordination → slow practice of demanding measures → full-piece attempt. This is illustrative, not hard-coded.

## 11. Passage-level analysis
Analyze measures/segments independently. Identify local hotspots and reasons. Allow one-click practice of a selected passage using existing practice modes. If measure boundaries are inferred from beats/time signature rather than explicit source notation, label them as estimated.

## 12. Suggested module boundary
Adapt to repository conventions; do not create blindly:
```text
src/compositionIntelligence/
  types/
  analyzers/
  mapping/
  difficulty/
  readiness/
  planning/
  validation/
  index.ts
```
Suggested analyzers: pitch/reading, rhythm, harmony, texture/coordination, technique, structure, performance metadata, passage analysis. Extract reusable low-level features once. Store analysis separately from the immutable `Piece`, keyed by piece ID, piece-content fingerprint, schema version and analyzer version.

## 13. Suggested contracts (adapt to existing types)
```ts
type EvidenceConfidence = 'low' | 'medium' | 'high';
type RequirementImportance = 'essential' | 'useful' | 'incidental';

interface FeatureEvidence {
  featureId: string;
  value: number | string | boolean;
  unit?: string;
  source: 'midi' | 'musicxml' | 'abc' | 'clave-score' | 'inferred';
  confidence: EvidenceConfidence;
  explanation: string;
  measureRange?: [number, number];
}

interface SkillRequirement {
  skillId: string; // existing Skill Catalog ID
  importance: RequirementImportance;
  estimatedDemand: number;
  confidence: EvidenceConfidence;
  evidenceIds: string[];
  explanation: string;
}

interface DifficultyDimension {
  id: string;
  label: string;
  level: number;
  confidence: EvidenceConfidence;
  evidenceIds: string[];
  explanation: string;
}

interface CompositionAnalysis {
  schemaVersion: number;
  pieceId: string;
  pieceFingerprint: string;
  analyzerVersion: string;
  overallDifficulty: string;
  dimensions: DifficultyDimension[];
  skillRequirements: SkillRequirement[];
  featureEvidence: FeatureEvidence[];
  demandingPassages: Array<{
    startMeasure: number;
    endMeasure: number;
    difficultyLevel: number;
    reasons: string[];
  }>;
  limitations: string[];
  confidence: EvidenceConfidence;
}
```
Plan types must also include piece ID, analysis version, intensity, editable items, lesson/exercise references, skill IDs, optional measure ranges, status, and user-edited state. Reconcile all contracts with current types and storage before implementation.

## 14. Analysis pipeline
1. Receive immutable normalized `Piece` plus source metadata when available.
2. Validate source completeness, tempo/time signature, hand assignment confidence, and duplicate-review state.
3. Extract deterministic low-level features.
4. Run independent analyzers.
5. Emit evidence with source, confidence, explanation and optional measure range.
6. Map evidence to existing Skill Catalog IDs.
7. Calculate multidimensional difficulty and local hotspots.
8. Validate references, confidence, and unsupported claims.
9. Persist analysis separately and version it.
10. Only after user opt-in, compare with learner evidence and create a plan.

## 15. Testing
- Deterministic fixture tests for each analyzer.
- Same piece + same analyzer version gives same analysis.
- No mutation of source `Piece`.
- Every skill reference resolves.
- Low-confidence hand assignment lowers confidence.
- Missing pedal data yields unknown, not “pedal unnecessary”.
- No definitive staff-reading claim from MIDI pitch alone.
- Duplicate choices are respected and recorded in provenance.
- Difficulty is not driven solely by length, note count, tempo, or one outlier.
- Passage hotspots map to real evidence.
- Plan uses existing lesson IDs and generator types.
- User can always play without analysis or plan completion.
- Regression tests for all current import formats, repertoire, practice, storage and duplicate flows.

Maintain internal regression fixtures with developer-authored expected ranges covering: beginner melodies, two-hand pieces, block chords, Alberti/broken chords, scales, arpeggios, triplets, syncopation, polyphony, leaps, dense chords, unusual meters, and ambiguous MIDI. *Scope revision (Dec 2026):* Any later calibration against independent piano-teacher ratings or learner outcomes is optional research, not a release gate.

## 16. Phased delivery
| Phase | Scope | Gate |
|---|---|---|
| 0 | Repository reconnaissance and integration map; no code changes | Identify exact types, IDs, generators, storage and tests |
| 1 | Typed analysis foundation and deterministic feature extraction | Unit tests; no Piece mutation or import regressions |
| 2 | Skill mapping, difficulty profile, explainability | All mappings resolve; regression fixtures pass |
| 3 | Optional analysis UI | Play remains immediate and prominent; honest heuristic labeling |
| 4 | Learner readiness comparison | Missing evidence is not treated as weakness; no gating |
| 5 | Optional editable preparation plan | Uses existing lessons/generators/review |
| 6 | Feedback loop from piece practice | Only defensible skill evidence updates |
| 7 | Optional research: UX, performance & later external review | Non-blocking research item; regression fixtures & latency tests pass |

Do not implement all phases in one uncontrolled change. Report changed files, tests run, results, limitations and next steps after each phase. Run typecheck/lint/build/tests where available; never claim a check passed if it was not run.

## 17. Acceptance criteria
- Every existing import format still works.
- A user can always play immediately.
- Analysis is explicitly requested and dismissible.
- Difficulty is an estimate with dimensions, evidence and confidence.
- Required skills are mapped to real catalog IDs and explained.
- Missing source information is disclosed.
- Passage hotspots are shown where supported.
- Preparation plan is separately opt-in and editable.
- Plan links to existing lessons, exercises, review and passage practice.
- No lesson or plan is mandatory for repertoire access.
- Existing user data and practice flows remain compatible.
- Analysis is deterministic and locally executable.

## 18. First instruction to Google AI Studio
**Do not start coding immediately.** First inspect the current repository and produce a concise integration report containing:
1. Exact existing Piece/import contracts and source metadata availability.
2. Existing Skill Catalog IDs and prerequisite graph.
3. Existing lesson IDs and navigation/deep-link mechanisms.
4. Existing exercise generator types and invocation contracts.
5. Existing skill evidence/readiness/review APIs.
6. Existing repertoire storage and analysis persistence options.
7. Existing tests and commands.
8. Gaps, risks, and the smallest safe Phase 1 implementation proposal.

Then implement only the approved phase. Preserve branding as **Clave**, existing architecture, all import formats, duplicate handling, and the user’s freedom to play immediately.

## Final principle
**Composition Intelligence must empower curiosity, not police it.** A learner who wants to attempt a difficult piece can do so immediately. A learner who wants structure can ask Clave for a personalized route through lessons, exercises, reviews and focused passages. Both are valid ways to learn.
