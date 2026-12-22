# Clave — Nocturne Studio
## Visual Reference & Screen-by-Screen UI Specification
### Detailed design direction for Google AI Studio

**Document type:** Visual design specification and implementation brief  
**Product:** Clave — piano practice, learning, repertoire, and musical analysis application  
**Design option:** Nocturne Studio (optional alternate UI)  
**Existing UI:** Clave Classic must remain available and remain the default  
**Primary goal:** Give Clave a more distinctive, expressive, music-centered visual identity while preserving its focused, practical, minimalist character.

---

# 1. Design intent

Clave should feel like a **personal piano studio**: a place where a musician sits down to work, explore, practice, and reflect. The interface should evoke the calm precision of a music desk, the warmth of paper and wood, and the quiet atmosphere of a rehearsal room.

It should not look like:
- A mass-market piano-learning app built around gamification and bright rewards.
- A generic SaaS dashboard with a grid of identical cards.
- A music streaming app or social network.
- A luxury-product landing page with oversized typography and decorative imagery.
- A skeuomorphic piano simulator with wood textures, piano clip-art, or fake sheet music.

The design should be **more visually considered than Classic, but still functional and restrained**. Its character comes from hierarchy, proportion, typography, tonal color, and careful details—not from visual noise.

## Design principles

1. **Music is the content, not decoration.** Notation, piano keys, exercise prompts, and timing remain the most visually important elements on practice screens.
2. **One clear focal point per screen.** Avoid competing panels and multiple simultaneous calls to action.
3. **Quiet structure.** Use spacing, alignment, thin rules, and surface changes rather than a card for every piece of information.
4. **Warm but precise.** Paper-inspired neutrals and muted green accents add personality while technical data stays crisp.
5. **Progress without gamification.** Show learning state and useful evidence; do not add XP, confetti, streak pressure, or invented scores.
6. **Optional and reversible.** Nocturne is a visual variant only. Classic remains a one-click option.
7. **Respect the existing application.** Inspect actual screens and data first; adapt this direction to existing components and workflows rather than inventing new product behavior.

---

# 2. Visual reference language

Use these as **mood and material references**, not as assets to copy or as instructions to reproduce another product.

## Reference A — Contemporary music score / editorial print
**Look for:** warm off-white paper, clear typography, precise alignment, generous margins, fine rules, restrained labels.

**Translate into Clave:**
- Warm background rather than pure white.
- Page titles with a confident but moderate size.
- Thin dividers between content groups.
- A subtle “score-like” rhythm in layout: aligned columns and deliberate spacing.
- Small mono labels for tempo, duration, MIDI values, and other technical/musical data.

**Do not:** place fake notation in the background, use decorative music symbols as wallpaper, or reduce contrast to imitate aged paper.

## Reference B — Quiet contemporary instrument / recording studio
**Look for:** purposeful controls, tactile but simple surfaces, a focused center, restrained status lights.

**Translate into Clave:**
- Practice controls grouped in one clear transport/action strip.
- Active state indicated with a muted accent and a crisp shape or label.
- A clear boundary between the musical workspace and supporting settings.
- Technical statuses use simple, unambiguous visual language.

**Do not:** copy hardware knobs, make controls ornamental, or hide essential actions behind decorative panels.

## Reference C — Personal rehearsal notebook
**Look for:** curated lists, short annotations, clear hierarchy, useful summaries, human-scale typography.

**Translate into Clave:**
- Library and Review use structured rows instead of a wall of cards.
- Practice history feels like a journal of work done, not a sales analytics dashboard.
- Lessons are organized like a clear syllabus.
- Skills are presented as an intelligible map/index, not a colorful game path.

**Do not:** use handwritten fonts, fake paper textures, or scrapbook decoration.

## Reference D — Modern restrained dark interface
**Look for:** deep charcoal-green surfaces, warm light text, muted borders, low-glare contrast.

**Translate into Clave:**
- Dark mode should feel like a quiet evening practice room.
- Use near-black green/charcoal, not pure black everywhere.
- Accent green is slightly brighter in dark mode but still muted.
- Elevation is communicated with small tonal differences, not glow or blur.

**Do not:** use neon, cyberpunk gradients, glowing outlines, or translucent glass panels.

---

# 3. Design tokens

Implement tokens as CSS variables scoped to the Nocturne style. Preserve Classic’s existing values and styling.

## 3.1 Light palette — “Ivory Score”

| Token | Value | Purpose |
|---|---|---|
| `--studio-bg` | `#F4F1EA` | App background |
| `--studio-surface` | `#FBF9F4` | Main work surface |
| `--studio-surface-raised` | `#FFFFFF` | Popovers, dialogs, elevated controls |
| `--studio-surface-subtle` | `#EEEAE1` | Secondary areas, quiet grouped sections |
| `--studio-ink` | `#252923` | Main text |
| `--studio-ink-soft` | `#666B63` | Secondary text |
| `--studio-ink-faint` | `#85897F` | Tertiary labels; use sparingly |
| `--studio-line` | `#DCD8CE` | Borders and separators |
| `--studio-line-strong` | `#C7C2B7` | Emphasized boundaries |
| `--studio-accent` | `#557568` | Primary actions, selected state, progress |
| `--studio-accent-hover` | `#456456` | Hover/pressed action |
| `--studio-accent-soft` | `#E1EAE3` | Active background |
| `--studio-warm` | `#B47A50` | Small creative or secondary emphasis |
| `--studio-success` | `#3E755B` | Success state |
| `--studio-warning` | `#966A35` | Warning state |
| `--studio-danger` | `#A94D48` | Error/destructive state |

## 3.2 Dark palette — “Midnight Rehearsal”

| Token | Value | Purpose |
|---|---|---|
| `--studio-bg` | `#171B19` | App background |
| `--studio-surface` | `#202622` | Main work surface |
| `--studio-surface-raised` | `#29312B` | Dialogs, popovers |
| `--studio-surface-subtle` | `#242B25` | Secondary grouping |
| `--studio-ink` | `#E9E7DE` | Main text |
| `--studio-ink-soft` | `#AEB5AA` | Secondary text |
| `--studio-ink-faint` | `#899187` | Tertiary labels; use sparingly |
| `--studio-line` | `#3A443C` | Borders and separators |
| `--studio-line-strong` | `#4A554B` | Emphasized boundaries |
| `--studio-accent` | `#91B3A0` | Primary actions and selected states |
| `--studio-accent-hover` | `#A4C3B1` | Hover/pressed action |
| `--studio-accent-soft` | `#2D4035` | Active background |
| `--studio-warm` | `#D0A17A` | Small creative emphasis |
| `--studio-success` | `#8DB79A` | Success state |
| `--studio-warning` | `#D1A36D` | Warning state |
| `--studio-danger` | `#D17A72` | Error/destructive state |

**Accessibility note:** These are starting values, not a guarantee of WCAG compliance. Test actual text, button, focus, and status combinations. Never use color as the only state indicator.

## 3.3 Typography

Reuse fonts already present in the repository; do not add a font package.

- **Page and section headings:** Outfit Variable, 500–600.
- **Body and controls:** Plus Jakarta Sans Variable, 400–600.
- **Compact musical/technical values:** IBM Plex Mono, 400–500.
- **Avoid:** decorative scripts, excessive boldness, all-caps navigation, ultra-light fonts.

Suggested hierarchy:
- Page title: 26–32px desktop; 23–27px mobile.
- Main workspace title: 20–24px.
- Section title: 15–18px.
- Body: 14–16px.
- Helper/metadata: 12–13px, only when legible.
- Tempo, duration, or compact data: 12–14px mono.

## 3.4 Shape and spacing

- App shell and major workspace surfaces: 12–16px radius.
- Inputs and buttons: 8–11px radius.
- Small status labels: 6–8px radius or simple text with an icon.
- Avoid pill-shaped everything.
- Spacing scale: 4 / 8 / 12 / 16 / 24 / 32 / 40 / 48px.
- Desktop content gutters: 28–40px where space permits.
- Mobile gutters: 16–20px.
- Use shadows rarely. Borders and surface tones should do most of the work.
- No background gradients on full pages.

---

# 4. App shell — exact visual direction

## 4.1 Desktop composition

**Layout:**
- Fixed or sticky slim left sidebar, approximately 224–248px wide if compatible with current shell.
- Main content fills the remaining area, with a comfortable max-width on list/settings pages.
- Practice may use more of the available width than catalog pages.
- Sidebar and main canvas are separated by a subtle vertical line, not a heavy shadow.

**Sidebar:**
- Top: Clave wordmark in text, 20–22px Outfit medium.
- Below: small, quiet descriptor such as “Piano practice studio” only if useful and not repetitive.
- Navigation grouped in a single vertical list with 40–46px row height.
- Each row: simple line icon + label. Icons should be consistent and familiar; do not add custom music-note icons to every destination.
- Active item: muted green soft surface plus a narrow accent marker or clear selected text weight.
- Inactive items: neutral text with a modest hover background.
- Bottom area: discreet MIDI/input status if currently surfaced there, then settings/theme access.
- Keep current destinations and order unless the existing app’s navigation dictates otherwise.

**Main header:**
- Page title at left.
- Optional one-line context/subtitle beneath title.
- Relevant page action aligned right.
- Avoid giant page banners.
- Header height should be compact; page content should begin soon after it.

## 4.2 Mobile composition

- Do not compress the desktop sidebar into a narrow strip.
- Use the app’s existing mobile navigation pattern or a compact top bar with accessible navigation.
- If bottom navigation is appropriate, keep it limited to the most frequently used destinations and provide a clear route to the rest; do not silently remove features.
- Keep navigation from covering notation, piano keys, exercise instructions, or transport controls.
- Safe-area insets and touch targets must be respected.
- Main mobile content is single-column except where a musical view genuinely benefits from a side-by-side arrangement.

## 4.3 Visual detail

Use one recurring small design detail: **a fine horizontal rule with a short accent segment** at the beginning of a section or under a selected title. It should be subtle and used sparingly, not repeated under every label.

---

# 5. Screen specification

The screen descriptions below define the intended hierarchy and visual feel. They are not instructions to invent missing features. Map them onto the actual Clave views and components.

## 5.1 Practice — “The rehearsal desk”

### Purpose
The user should feel that the app has become a focused musical instrument/workspace. This is the signature Nocturne screen.

### Desktop layout
Use a calm, structured composition:
- **Top context strip:** exercise or piece name, practice mode, hand/focus, and any existing session context.
- **Main musical area:** score, piano roll, beat sheet, exercise visualization, or current musical canvas. This is the visual focal point.
- **Action strip:** play/pause, repeat/loop, tempo, and other controls that actually exist in the current mode.
- **Piano keyboard:** prominent when the current task requires it; do not shrink it to make room for decoration.
- **Feedback/support area:** concise instruction, input status, result, or next-step prompt in a secondary region or below the main canvas.

### Visual treatment
- Main musical canvas sits on a light/dark surface with a thin boundary and comfortable padding.
- Avoid a large rounded card wrapping every tiny control. The score and controls can be distinct zones separated by rules.
- Exercise title is 20–24px, not a giant hero.
- Tempo and timing use mono numerals.
- Selected loop, active hand, or chosen mode uses the accent-soft background and a clear label/icon.
- Correct/incorrect notes use existing semantic feedback colors and symbols; never recolor notation globally.
- Transport controls should feel like precise studio controls: clear icon, concise label where needed, strong primary action, simple secondary actions.

### Example hierarchy (conceptual, not literal content)
`Practice / [mode]`  
`Exercise or piece title`  
`Short instruction / current focus`  
`[musical canvas]`  
`[transport and exercise controls]`  
`[piano keyboard or input feedback]`  
`[compact result / next action]`

### Mobile
- Keep the task title and essential instruction near the top.
- Musical content gets priority over decorative header and app chrome.
- Use a compact control row, with secondary actions in a clearly accessible overflow or lower strip only if current app patterns support it.
- Keep piano keys and score legible. Never force them to fit by shrinking to unreadable size; allow scrolling or responsive arrangement.

### Do not
- Add a progress-ring hero above the score.
- Add streaks, hearts, XP, badges, or mascot feedback.
- Put a large “Continue your journey” marketing card above the practice canvas.
- Add ambient animation behind notation.

## 5.2 Adaptive Practice — “Today’s rehearsal”

### Purpose
Present the adaptive task as a clear recommendation grounded in existing data, not a sales-like dashboard.

### Layout
- Page header: “Adaptive Practice” or existing title.
- A compact current-session area with the main exercise/task title and a concise instruction.
- A restrained progress line or sequence indicator, only if the app has real session progress.
- Primary action is obvious and directly connected to the current task.
- Secondary details—plan, rationale, history, alternate exercises—sit below or in a collapsible section if appropriate.

### Styling
- One primary task surface, not six equal cards.
- A subtle accent bar or label for “current focus.”
- Clear task metadata in mono or compact secondary text.
- The adaptive explanation should be readable and factual; do not invent a confidence score or predicted improvement.

### Example visual rhythm
Header → one focused task panel → session actions → “Why this exercise?”/plan details → history.

## 5.3 Academy / Lessons — “The syllabus”

### Purpose
Make learning content feel organized, curated, and serious without resembling a commercial course funnel.

### Layout
- Page title and concise contextual line.
- Lessons grouped by existing topic, level, or sequence.
- Use rows or restrained grouped panels, not a wall of large course tiles.
- Each lesson row includes title, short descriptor if already available, status, and action.
- Current/in-progress lesson gets a clear accent marker.
- Completed state uses a check icon plus text; locked state uses a lock and explanatory text if the app already provides it.

### Styling
- Strong typographic hierarchy.
- Thin dividers between lesson rows.
- Level or section heading can use small mono metadata.
- A single selected lesson may use a subtle surface fill.
- Keep all lesson drills, reflections, quizzes, and progress behavior intact.

### Do not
- Add illustrations, mascots, “unlock celebration” effects, or bright level badges.
- Make lesson completion depend on new visual gamification.

## 5.4 Review — “Rehearsal notes”

### Purpose
Show what is due or worth revisiting with minimal friction.

### Layout
- A prioritized list with item/piece/skill title.
- Supporting context: due state, last practiced, or relevant skill—only if current data exists.
- One clear review action per item.
- Filters or sorting stay compact and accessible.

### Styling
- List-first, not card-grid.
- Due/priority indicator can be a narrow marker, icon, or text label.
- Use a muted accent for actionable items and neutral styling for secondary information.
- Keep the distinction between due, completed, and unavailable states clear without color alone.

## 5.5 Skills — “The musical map”

### Purpose
Present skill development as a coherent structure rather than a gamified level path.

### Layout
- Preserve the current skill-map or skill-index structure.
- Group related skills with whitespace and subtle connectors if connectors already exist.
- Make the current focus and completed/available states easy to understand.
- Provide detail on selection without adding an oversized detail card.

### Styling
- Neutral skill nodes; accent reserved for selected/current/mastered states.
- If the existing map uses connections, make them thin and low contrast.
- Status labels/icons remain visible.
- Avoid rainbow nodes, oversized circles, or game-like branching animation.

### Do not
- Invent a new skill tree or progression mechanic.
- Change mastery rules or learning data.

## 5.6 Library / Repertoire — “The collection”

### Purpose
Feel like a personal collection of pieces and practice material.

### Layout
- Header with title and existing add/import action.
- Optional search/filter row.
- Main list with clear columns or stacked rows: piece title, composer/metadata, status or source, and action.
- Selected item receives a subtle accent background or left marker.
- Piece detail and import flow retain existing functionality.

### Styling
- List-first, with restrained separators.
- Titles use body/heading typography; metadata is smaller and softer.
- Avoid album-art tiles unless the app already supports real user-provided artwork.
- No fake cover art or stock piano imagery.

## 5.7 Metrics — “The practice journal”

### Purpose
Help the user reflect on practice without making the app feel like a business analytics product.

### Layout
- Header and time-range controls.
- One or two most relevant summary values at the top, only if those values already exist.
- Charts and practice history below, organized by clear headings.
- Use a comfortable chart area with readable labels and uncluttered axes.
- Explanations or interpretation should be separated from raw metrics.

### Styling
- Thin grid lines and restrained accent.
- Mono for exact values, standard text for labels.
- Neutral chart colors with accent for the primary series.
- Avoid dashboard tile grids, bright gradients, or vanity score cards.

### Important
Do not create new metrics or imply musical improvement beyond what the underlying data supports.

## 5.8 MIDI Setup — “The instrument connection”

### Purpose
Technical confidence and clarity matter more than mood.

### Layout
- Device selection and connection state at the top.
- Clear input/output or device information, depending on current app behavior.
- Troubleshooting and diagnostics grouped logically.
- Status messages close to the action or device they describe.

### Styling
- Use neutral surfaces and clear status labels.
- Success, warning, and error states use semantic colors plus icon/text.
- Values and device names should be easy to scan.
- Do not style diagnostic indicators as decorative “studio lights.”
- Keep MIDI/audio behavior and routing exactly as currently implemented.

## 5.9 Settings / Display preferences — “Studio preferences”

### Purpose
Allow the user to configure the app without making settings feel like a separate product.

### New selector
Add a clearly labeled section:

**Visual style**
- `Clave Classic` — “The current Clave interface.”
- `Nocturne Studio` — “A warmer, more expressive studio look. Practice tools and learning behavior stay the same.”

Use two compact selectable rows or radio-style options. Each can include a tiny palette swatch; do not use large screenshots or a theme gallery.

### Behavior
- Selection applies immediately.
- Persist locally.
- Remains independent of light/dark theme, language, text scale, high contrast, non-color symbols, and tactile feedback.
- Classic is default for missing preference and all existing users.
- Switching style must never reset learning progress or app data.

## 5.10 Dialogs, popovers, menus

- Use the raised surface token and thin border.
- Keep dialogs compact, with a clear title and action hierarchy.
- Use visible focus rings and preserve keyboard navigation.
- Popovers should not use excessive blur or glass effects.
- Destructive actions remain visually distinct and require the existing confirmation behavior.
- Avoid changing dialog semantics or state logic for visual purposes.

---

# 6. Component-level guidance

Before changing screens, inspect and map the existing shared components. Restyle the real components rather than creating parallel Nocturne-only versions of entire pages.

Potential shared primitives, if they fit the current architecture:
- `StudioPageHeader`
- `StudioSurface` / `StudioPanel`
- `StudioSectionDivider`
- `StudioButton` variants
- `StudioStatus`
- `StudioNavigationItem`
- `StudioPreferenceOption`

Do not introduce a component abstraction if it would create more complexity than it removes.

## Buttons
- Primary: accent fill, strong readable label, moderate radius.
- Secondary: surface background with clear border.
- Tertiary: text/icon button, used sparingly.
- Disabled: visibly disabled but still legible.
- Avoid oversized CTA buttons on every page.

## Inputs
- Surface background, clear border, visible focus.
- Labels remain outside fields or use existing accessible labeling.
- Do not rely on placeholder text as the only label.

## Status
Every important status should have at least two cues: color plus text/icon/shape.
Examples include MIDI connected/disconnected, correct/incorrect, current/completed, warning/error.

## Cards and panels
Use a panel only when it groups a meaningful task or region. Prefer rows and section separators for lists. Avoid nesting panels inside panels.

---

# 7. Responsive rules

## Desktop (≥ 1100px)
- Sidebar plus main content.
- Practice can use a central musical canvas with supporting controls around it.
- List/catalog screens use a comfortable max-width.
- Keep line lengths and control groups readable.

## Tablet (768–1099px)
- Compact navigation.
- Main content uses the available width.
- Secondary practice information can move below the canvas.
- Preserve the musical workspace as the primary region.

## Mobile (< 768px)
- Single-column layout for catalog, settings, review, and metrics.
- Compact header/navigation.
- Practice screen prioritizes score/exercise and keyboard; support horizontal or vertical scrolling only when necessary and purposeful.
- Minimum touch target should generally be 44×44px.
- No horizontal overflow from desktop tables or sidebar.
- Test portrait and landscape for practice and MIDI setup.

These breakpoints are guidance; follow existing project breakpoints if they are already well established.

---

# 8. Accessibility and musical correctness

Nocturne must preserve or improve:
- High-contrast mode.
- Text scale and layout resilience.
- Non-color-symbol preference.
- Locale and RTL support.
- Visible keyboard focus and accessible labels.
- Reduced-motion support.
- Screen-reader announcements already present for exercise feedback.
- Clear success, error, warning, selected, disabled, and active states.
- Touch targets and mobile safe areas.

**Never apply broad global color filters or opacity rules** to piano keys, notation, charts, MIDI indicators, or exercise feedback. These elements have semantic colors and contrast requirements.

---

# 9. Implementation instructions for Google AI Studio

## Before editing
1. Inspect the actual ZIP/project and identify the existing shell, navigation, page components, styling, and preference store.
2. Confirm the app’s current light/dark mode and accessibility preference handling.
3. Map each screen in this document to actual components and routes.
4. Identify direct Tailwind colors and special musical UI components that must be protected.
5. Provide a short implementation plan and list of files before broad changes.

## Implementation strategy
- Add a typed style preference such as `uiStyle: 'classic' | 'nocturne'`.
- Missing or invalid preference defaults to `classic`.
- Persist using the existing preference storage approach.
- Apply a root style marker such as `data-ui-style="nocturne"`.
- Define Nocturne tokens in CSS scoped to that marker.
- Use targeted variant-aware classes or shared primitives for components with hard-coded Tailwind colors.
- Do not use brittle global selectors that recolor all descendants.
- Do not create a second application shell or duplicate every page.
- Keep Nocturne independent from light/dark mode.
- Keep all existing data and behaviors unchanged.

## Suggested implementation order
1. Preference model, persistence, and settings selector.
2. App shell, sidebar/navigation, page headers, global surfaces and controls.
3. Practice screen—verify notation, piano keyboard, and feedback.
4. Adaptive Practice.
5. Academy and Review.
6. Skills and Library.
7. Metrics and MIDI Setup.
8. Dialogs, popovers, and mobile refinement.
9. Accessibility and regression testing.

## QA checklist
- Classic remains the default and is visually unchanged as much as possible.
- Nocturne can be enabled/disabled immediately.
- Preference survives refresh and offline PWA restart.
- Both visual styles work in light and dark mode.
- Existing display/accessibility settings coexist.
- Practice, Academy, Review, Skills, Library, Metrics, and MIDI Setup are consistent.
- Piano keys, notation, exercise feedback, and charts remain legible and semantically correct.
- Mobile/tablet/desktop layouts do not overflow or hide essential controls.
- Existing learning, session, repertoire, lesson, audio, MIDI, and offline behavior is preserved.
- Run actual project checks (typecheck, lint, build/verify) and report their real results.
- Do not claim hardware testing unless performed.

---

# 10. Final instruction

Implement **Nocturne Studio as a complete optional visual style for the existing Clave app**.

The result should feel like a thoughtful, contemporary piano studio: warm paper-like neutrals, quiet charcoal-green dark mode, muted botanical accents, editorial typography, thin score-inspired dividers, restrained panels, and carefully prioritized musical content.

It should be more expressive than the current minimal interface, but still calm, clean, and focused. It must not resemble a generic commercial piano-learning app or a gamified course product.

Keep Clave Classic available and as the default. Preserve the real app’s structure, features, learning logic, stored data, audio/MIDI behavior, and offline support. Use the actual components and content in the project; adapt this specification wherever necessary to maintain correctness and usability.

At completion, report:
- Which files changed.
- How the style preference is stored and applied.
- Which screens have been styled.
- Which tests/checks were run and their results.
- Any remaining visual or responsive issues.
