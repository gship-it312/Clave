# Clave v34 Onboarding — Targeted Improvement Brief
## Implementation Instructions for Google AI Studio

## Purpose

Improve the onboarding currently implemented in Clave v34. Build on the existing three-step flow rather than replacing it or expanding it into a lengthy tutorial.

The v34 onboarding already includes:
- An interactive keyboard preview focused on Middle C and keyboard geography
- A concise explanation of the lesson interaction cycle: Observe & Listen → Play & Apply → Check & Adjust
- A first-lesson introduction focused on Middle C and black-key landmarks
- A route for returning or experienced learners to browse the Academy and choose their own starting point
- Updated Getting Started Guide wording and onboarding navigation tests

Preserve these improvements. The task is to make the existing onboarding more pedagogically effective, accurate, and accessible.

Clave is an open-source, non-commercial, lifelong piano learning environment. Do not apply commercial onboarding, conversion, retention, or engagement-pattern assumptions.

---

## 1. Inspect the v34 Implementation Before Editing

Review the current implementation and its dependencies before changing anything.

Inspect at least:
- `src/components/OnboardingFlow.tsx`
- `src/App.tsx`
- `src/components/HelpGuidePanel.tsx`
- `tests/learning-clave24-onboarding-navigation.test.ts`
- The actual Lesson 1 content and any components or data it uses
- Existing keyboard interaction, audio preview, lesson navigation, and onboarding state logic

Confirm the exact current flow, labels, actions, and first-lesson content from the source code.

Do not assume that text displayed in onboarding accurately describes Lesson 1. Verify it against the actual lesson implementation.

Make focused changes within the existing architecture. Do not rewrite the onboarding system wholesale.

---

## 2. Make the Keyboard Preview a Small Learning Experience

### Current v34 behavior

The first screen presents an interactive one-octave keyboard from C4 to B4. Learners can select keys, see the selected note, and hear a preview. The screen explains Middle C and the two-black-key landmark.

### Improvement

Evolve the current preview from a keyboard reference into a short, optional discovery activity.

Suggested interaction:

1. Briefly identify the repeating groups of two and three black keys.
2. Explain that the white key immediately to the left of a group of two black keys is C.
3. Invite the learner to locate Middle C on the displayed keyboard.
4. When the learner selects C4, confirm the result with concise, factual feedback.
5. If the learner selects another key, provide a helpful hint rather than a failure message or emotional encouragement.
6. After the learner finds C4, briefly explain how this landmark will help with later note recognition and keyboard navigation.

Example feedback:
- Correct: “This is Middle C (C4). The same two-black-key landmark helps you locate C in other octaves.”
- Hint: “Look for a group of two black keys. C is the white key immediately to its left.”

These are examples, not mandatory exact strings. Follow Clave's existing language conventions and localization approach.

### Requirements

- Keep the interaction brief and low-pressure.
- Do not turn it into a scored quiz.
- Do not add a mandatory questionnaire.
- Do not force the learner to repeat the activity if they already know the concept.
- Preserve the ability to explore or audition keys freely.
- Make sure the discovery interaction does not block users from continuing or choosing their own starting point.

---

## 3. Connect the First Concept to Real Musical Learning

The v34 onboarding explains that keyboard landmarks, pitch, rhythm, reading, listening, and hand coordination contribute to musical phrases and repertoire. This is a useful principle, but it is currently mostly declarative.

### Improvement

Add one short, concrete connection between the first concept and a later musical task.

Use a simple progression such as:

**Keyboard landmark → Find a note → Play a short musical pattern → Use the skill in a later lesson or piece**

For example, explain that identifying C on the keyboard is not an isolated fact: it helps learners find notes, understand musical patterns, and eventually connect keyboard positions with written music.

Do not introduce a long curriculum overview or list all Clave features.

The connection should be:
- Brief
- Accurate to the actual curriculum
- Understandable to a complete beginner
- Specific enough to show why the first activity matters

If the current curriculum does not yet support a particular promised connection, do not invent it. Adjust the onboarding text to describe what is actually implemented.

---

## 4. Verify and Align the Lesson 1 Preview

The v34 third screen describes Lesson 1 as “Finding Middle C & Black-Key Landmarks” and refers to a short musical phrase involving C4, E4, and G4, Wait Mode, and future connections to bass clef, pulse, and note reading.

### Improvement

Verify each statement against the actual Lesson 1 content, lesson data, and available interaction modes.

For every claim in the onboarding:
- Confirm that the lesson actually teaches or demonstrates it.
- Confirm that the described interaction is available to the learner.
- Confirm that the stated future connection exists in the curriculum or is clearly identified as a later learning goal.
- Remove or revise claims that are aspirational, inaccurate, or not supported by the current code.

The onboarding must describe the real learning experience—not a proposed future version of it.

Do not modify the curriculum merely to make onboarding copy sound more ambitious. If the lesson itself needs improvement, report that separately and keep this task focused on onboarding unless a small change is essential.

---

## 5. Make the Learning Cycle More Concrete

The current v34 cycle is:

- Observe & Listen
- Play & Apply
- Check & Adjust

Keep this structure unless source inspection reveals a clear issue.

### Improvement

Add concise, practical descriptions that make the cycle understandable through the learner's actions.

For example:
- **Observe & Listen:** See or hear the musical example.
- **Play & Apply:** Try the task on the screen keyboard, computer keyboard, or MIDI instrument, where supported.
- **Check & Adjust:** Review the result and identify what to improve or try next.

Do not imply that every activity supports every input method or every kind of automated feedback. Verify actual feature availability and describe it accurately.

Avoid generic statements such as “Clave makes learning easy” or “You will become a pianist step by step.” Explain the learning process instead.

---

## 6. Preserve the Experienced-Learner Path

The v34 onboarding includes an option for returning or experienced learners to browse the Academy and choose their own starting point.

Preserve this route and ensure it remains visible, understandable, and functional.

### Improvement

- Use clear wording that does not imply experienced learners are skipping something they ought to complete.
- Make the choice available without guilt, warnings, or pressure.
- Ensure selecting it actually exits onboarding and opens the intended Academy or lesson-selection destination.
- Avoid requiring the learner to declare their skill level before using this path.
- Preserve the beginner path as a helpful default, not a mandatory route for everyone.

Possible wording:

“Already familiar with the basics? Browse the Academy and choose where to begin.”

Use this only if it accurately reflects the current navigation destination.

---

## 7. Improve Accessibility and Interaction Clarity

Review the interactive keyboard and onboarding navigation for accessibility and usability.

Verify:
- Keyboard navigation with Tab and appropriate activation keys
- Visible focus indicators
- Meaningful accessible names for individual piano keys
- Screen-reader announcement of selected notes and relevant feedback
- Adequate touch targets on mobile
- Clear distinction between selected, focused, and played keys
- Layout behavior on narrow screens
- Audio preview behavior and a clear indication that a key can be auditioned
- A usable path for learners who cannot or do not want to use audio

Do not claim accessibility compliance based only on the presence of ARIA attributes or focus styles. Test actual interactions and document any limitations.

Keep the visual design consistent with Clave's existing interface.

---

## 8. Keep the Onboarding Concise and Respectful

Do not add extra screens simply to explain more of the application.

Avoid:
- Generic welcome or congratulatory screens
- Artificial friendliness or patronizing language
- Personality, motivation, or learning-style questionnaires
- Streaks, badges, urgency, or engagement mechanics
- Empty praise or exaggerated claims
- Forced tours of Academy, recommendations, progress tracking, repertoire planning, or advanced features
- Repeated explanations of concepts the learner has already demonstrated
- Excessive technical terminology before it is needed

The learner should be able to start learning quickly and understand the purpose of each step.

Clave should earn trust through useful teaching, accurate feedback, and respect for learner autonomy.

---

## 9. Implementation and Testing

Implement the smallest coherent set of improvements that achieves the goals above.

### Implementation constraints

- Preserve the existing v34 onboarding architecture and three-step structure where practical.
- Reuse current keyboard, audio, navigation, and lesson components.
- Avoid duplicated lesson logic or separate onboarding-only implementations of existing functionality.
- Keep onboarding state transitions predictable.
- Do not break the existing Academy entry route or Help Guide behavior.
- Avoid unrelated refactoring.
- Follow existing TypeScript, styling, component, and test conventions.
- Update localization or copy resources if the project uses them.

### Tests

Add or update tests to cover:
- The keyboard discovery interaction and its feedback
- Correct identification of Middle C
- Hint behavior for an incorrect selection
- Ability to continue without completing the discovery interaction, if intended
- Free keyboard preview still works
- Onboarding step navigation
- Entry into the actual first lesson
- Experienced or returning learner route to the Academy
- Onboarding close and reopen behavior
- Accurate rendering of lesson descriptions
- Basic accessibility behavior where supported by the existing test setup

Existing text-presence tests are useful but insufficient by themselves. Test user interactions and navigation behavior where possible.

Run the relevant test suite and report:
- Files changed
- Behavior changed
- Tests run
- Tests passed or failed
- Any issues that could not be verified
- Any mismatch found between onboarding copy and the actual Lesson 1 content

---

## 10. Acceptance Criteria

The v34 onboarding improvement is complete when:

- The first screen helps the learner understand and locate Middle C, rather than functioning only as a static explanation.
- The interaction remains brief, optional, and non-punitive.
- The learner understands why keyboard landmarks matter for future musical learning.
- The learning cycle is explained in practical, accurate terms.
- Every description of Lesson 1 matches the actual lesson implementation.
- The experienced-learner route remains clear and functional.
- The onboarding does not become longer or more complicated without a clear educational reason.
- The experience respects adult intelligence and autonomy.
- No commercial engagement mechanics or mandatory personality surveys are introduced.
- Accessibility and navigation behavior are tested rather than assumed.
- Existing functionality is preserved and relevant tests pass.

## Final Principle

**Do not merely tell the learner that Clave teaches piano as a connected system. Let the first onboarding interaction demonstrate that connection.**

Teach clearly. Adapt intelligently. Respect the learner. Connect each step to meaningful musical development.
