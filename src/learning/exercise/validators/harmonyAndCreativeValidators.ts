import { ExerciseAnswerPayload, GeneratedExercise } from '../exerciseTypes';
import { getDiatonicScalePitchClasses } from '../generators/sightReadingExerciseGenerator';
import {
  BLUES_SCALE_SPECS,
  countCommonToneRetention,
  verifyIiViGuideToneResolution,
} from '../harmonyTheory';
import { KEY_SIGNATURE_CATALOG } from '../musicalContracts';

export type HarmonyAndCreativePayload = Extract<
  ExerciseAnswerPayload,
  {
    kind:
      | 'chord-progression'
      | 'arpeggio-pattern'
      | 'seventh-chord-harmony'
      | 'blues-groove'
      | 'polyphonic-counterpoint'
      | 'creative-task';
  }
>;

export function validateHarmonyAndCreativePayload(
  exercise: GeneratedExercise,
  payload: HarmonyAndCreativePayload,
  minMidi: number,
  maxMidi: number,
  errors: string[]
): void {
  if (payload.kind === 'chord-progression') {
    if (!exercise.piece) {
      errors.push('chord-progression exercise must include a valid Piece.');
    }
    if (payload.steps.length < 2) {
      errors.push('chord-progression requires at least 2 harmonic steps.');
    }
    const keyDef = KEY_SIGNATURE_CATALOG[payload.keyId];
    if (!keyDef) {
      errors.push(`chord-progression references unknown keyId "${payload.keyId}".`);
    }
    const diatonicPcs = getDiatonicScalePitchClasses(payload.keyId);
    const noteLabelToPc = (label: string): number | null => {
      const m = /^([A-G])(#|b|##|bb)?$/.exec(label.trim());
      if (!m) return null;
      const base: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
      const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : m[2] === '##' ? 2 : m[2] === 'bb' ? -2 : 0;
      return (((base[m[1]] + acc) % 12) + 12) % 12;
    };

    for (let i = 0; i < payload.steps.length; i++) {
      const st = payload.steps[i];
      if (st.rhMidis.length < 3 || st.chordPitchClasses.length < 3) {
        errors.push(`chord-progression step[${i}] must have >= 3 RH chord tones.`);
      }
      if (st.bassMidi < minMidi || st.bassMidi > maxMidi) {
        errors.push(`chord-progression step[${i}] bassMidi is out of range.`);
      }
      const rootPc = noteLabelToPc(st.rootLabel);
      if (rootPc === null) {
        errors.push(`chord-progression step[${i}] has invalid rootLabel "${st.rootLabel}".`);
      } else {
        const expectedOffsets =
          st.quality === 'major' ? [0, 4, 7] : st.quality === 'minor' ? [0, 3, 7] : [0, 3, 6];
        const expectedTriadPcs = expectedOffsets.map((o) => (rootPc + o) % 12);
        const sortedRh = [...st.rhMidis].sort((a, b) => a - b);
        if (sortedRh.some((m, idx) => idx > 0 && sortedRh[idx - 1] === m)) {
          errors.push(`chord-progression step[${i}] rhMidis contains duplicate pitches.`);
        }
        const rhPcs = sortedRh.map((m) => ((m % 12) + 12) % 12);
        if (!expectedTriadPcs.every((pc) => rhPcs.includes(pc)) || !rhPcs.every((pc) => expectedTriadPcs.includes(pc))) {
          errors.push(
            `chord-progression step[${i}] (${st.chordSymbol}) RH pitches [${rhPcs.join(',')}] do not spell ${st.rootLabel} ${st.quality}.`
          );
        }
        const expectedLowestRhPc = expectedTriadPcs[st.inversion] ?? expectedTriadPcs[0];
        if (rhPcs[0] !== expectedLowestRhPc) {
          errors.push(
            `chord-progression step[${i}] (${st.chordSymbol}) inversion ${st.inversion} disagrees with lowest RH tone pc=${rhPcs[0]}.`
          );
        }
        const slashParts = st.chordSymbol.split('/');
        const expectedBassPc =
          slashParts.length === 2 ? (noteLabelToPc(slashParts[1]) ?? rootPc) : rootPc;
        const actualBassPc = ((st.bassMidi % 12) + 12) % 12;
        if (actualBassPc !== expectedBassPc) {
          errors.push(
            `chord-progression step[${i}] (${st.chordSymbol}) bassMidi pc=${actualBassPc} disagrees with symbol bass pc=${expectedBassPc}.`
          );
        }
        if (keyDef && (!diatonicPcs.has(actualBassPc) || rhPcs.some((pc) => !diatonicPcs.has(pc)))) {
          errors.push(
            `chord-progression step[${i}] (${st.chordSymbol}) uses non-diatonic pitch in ${payload.keyLabel}.`
          );
        }
      }
      if (i > 0) {
        const expectedCommon = countCommonToneRetention(payload.steps[i - 1].rhMidis, st.rhMidis);
        if (st.commonTonesFromPrev !== expectedCommon) {
          errors.push(
            `chord-progression step[${i}] commonTonesFromPrev (${st.commonTonesFromPrev}) disagrees with ${expectedCommon}.`
          );
        }
      }
    }
    if (payload.mode === 'identify-progression') {
      if (!payload.expectedChoiceId || !payload.choices || payload.choices.length < 2) {
        errors.push('chord-progression identify mode requires choices and expectedChoiceId.');
      } else if (!payload.choices.some((c) => c.id === payload.expectedChoiceId)) {
        errors.push('chord-progression choices must include expectedChoiceId.');
      }
    }
  } else if (payload.kind === 'arpeggio-pattern') {
    if (!exercise.piece) {
      errors.push('arpeggio-pattern exercise must include a valid Piece.');
    }
    if (payload.sequenceItems.length < 4 || payload.expectedNotes.length !== payload.sequenceItems.length) {
      errors.push('arpeggio-pattern must have >= 4 notes matching expectedNotes length.');
    }
    if (!payload.ergonomicDisclosure.trim()) {
      errors.push('arpeggio-pattern must include an honest ergonomicDisclosure.');
    }
    const chordTonePcsBySymbol: Record<string, readonly number[]> = {
      C: [0, 4, 7],
      F: [5, 9, 0],
      G: [7, 11, 2],
      Bb: [10, 2, 5],
    };
    for (const item of payload.sequenceItems) {
      const allowedPcs = chordTonePcsBySymbol[item.chordSymbol];
      if (allowedPcs) {
        const pc = ((item.midi % 12) + 12) % 12;
        if (!allowedPcs.includes(pc)) {
          errors.push(
            `arpeggio-pattern note "${item.id}" (${item.noteName}) is not a chord tone of ${item.chordSymbol}.`
          );
        }
      }
    }
    for (let bar = 0; bar < payload.bars; bar++) {
      const barAlbertiNotes = payload.sequenceItems
        .filter((n) => n.measureIndex === bar && n.patternRole !== 'blocked' && n.patternRole !== 'melody')
        .sort((a, b) => a.startBeat - b.startBeat);
      if (
        (payload.patternType === 'alberti-bass' || payload.patternType === 'alberti-with-melody') &&
        barAlbertiNotes.length === 4
      ) {
        const [low, high1, mid, high2] = barAlbertiNotes;
        if (!(low.midi < mid.midi && mid.midi < high1.midi && high1.midi === high2.midi)) {
          errors.push(
            `arpeggio-pattern bar ${bar + 1} Alberti pattern must follow low < middle < high with repeated top tone.`
          );
        }
      } else if (payload.patternType === 'three-note-broken' && barAlbertiNotes.length === 4) {
        const [low, mid1, high, mid2] = barAlbertiNotes;
        if (!(low.midi < mid1.midi && mid1.midi < high.midi && mid1.midi === mid2.midi)) {
          errors.push(
            `arpeggio-pattern bar ${bar + 1} three-note-broken pattern must follow low < middle < high -> middle.`
          );
        }
      } else if (payload.patternType === 'four-note-octave' && barAlbertiNotes.length === 4) {
        const [p0, p1, p2, p3] = barAlbertiNotes;
        if (!(p0.midi < p1.midi && p1.midi < p2.midi && p2.midi < p3.midi && p3.midi - p0.midi === 12)) {
          errors.push(
            `arpeggio-pattern bar ${bar + 1} four-note-octave must ascend to an exact octave.`
          );
        }
      }
    }
    if (payload.patternType === 'alberti-with-melody') {
      const rightNotes = payload.sequenceItems.filter((n) => n.hand === 'right');
      const leftNotes = payload.sequenceItems.filter((n) => n.hand === 'left');
      if (rightNotes.length === 0 || leftNotes.length === 0) {
        errors.push('alberti-with-melody must include both left-hand Alberti notes and right-hand melody notes.');
      } else {
        const minRh = Math.min(...rightNotes.map((n) => n.midi));
        const maxLh = Math.max(...leftNotes.map((n) => n.midi));
        if (minRh <= maxLh) {
          errors.push('alberti-with-melody right-hand melody overlaps left-hand Alberti register.');
        }
      }
    }
  } else if (payload.kind === 'seventh-chord-harmony') {
    if (!exercise.piece) {
      errors.push('seventh-chord-harmony exercise must include a valid Piece.');
    }
    if (payload.chords.length === 0) {
      errors.push('seventh-chord-harmony must include at least one chord step.');
    }
    const seventhOffsets: Record<string, readonly [number, number, number, number]> = {
      maj7: [0, 4, 7, 11],
      dom7: [0, 4, 7, 10],
      m7: [0, 3, 7, 10],
      m7b5: [0, 3, 6, 10],
    };
    for (let i = 0; i < payload.chords.length; i++) {
      const ch = payload.chords[i];
      const offsets = seventhOffsets[ch.quality];
      if (!offsets) {
        errors.push(`seventh-chord step[${i}] has invalid quality "${ch.quality}".`);
        continue;
      }
      if (ch.isShellVoicing && ch.quality === 'm7b5') {
        errors.push('seventh-chord 3-note shell voicing cannot represent m7b5 unambiguously without the b5.');
      }
      const allowedOffsets = ch.isShellVoicing ? [offsets[0], offsets[1], offsets[3]] : [...offsets];
      const expectedPcs = allowedOffsets.map((o) => (ch.rootPc + o) % 12);
      const actualPcs = ch.allMidis.map((m) => ((m % 12) + 12) % 12);
      if (!expectedPcs.every((pc) => actualPcs.includes(pc)) || !actualPcs.every((pc) => expectedPcs.includes(pc))) {
        errors.push(
          `seventh-chord step[${i}] (${ch.chordSymbol}) pitches [${actualPcs.join(',')}] disagree with ${ch.quality}.`
        );
      }
      const expectedGuidePcs = [(ch.rootPc + offsets[1]) % 12, (ch.rootPc + offsets[3]) % 12];
      const actualGuidePcs = ch.guideMidis.map((m) => ((m % 12) + 12) % 12);
      if (!expectedGuidePcs.every((pc) => actualGuidePcs.includes(pc))) {
        errors.push(`seventh-chord step[${i}] (${ch.chordSymbol}) guideMidis do not contain exact 3rd & 7th.`);
      }
      if (!ch.isShellVoicing) {
        const sortedMidis = [...ch.allMidis].sort((a, b) => a - b);
        const bassPc = ((sortedMidis[0] % 12) + 12) % 12;
        const expectedInvBassPc = (ch.rootPc + offsets[ch.inversion]) % 12;
        if (sortedMidis.length !== 4 || bassPc !== expectedInvBassPc) {
          errors.push(
            `seventh-chord step[${i}] (${ch.chordSymbol}) inversion ${ch.inversion} disagrees with lowest pitch.`
          );
        }
      }
    }
    if (payload.mode === 'perform-ii-v-i') {
      if (payload.chords.length !== 3) {
        errors.push('seventh-chord-harmony perform-ii-v-i requires 3 chords (ii-V-I).');
      } else {
        const [ii, v, iChord] = payload.chords;
        if (ii.quality !== 'm7' || v.quality !== 'dom7' || iChord.quality !== 'maj7') {
          errors.push('seventh-chord perform-ii-v-i must sequence m7 -> dom7 -> maj7.');
        }
        if (((v.rootPc - ii.rootPc + 12) % 12) !== 5 || ((iChord.rootPc - v.rootPc + 12) % 12) !== 5) {
          errors.push('seventh-chord perform-ii-v-i roots must move cleanly around the cycle of fourths (ii -> V -> I).');
        }
        const res = verifyIiViGuideToneResolution({
          iiGuideMidis: [ii.guideMidis[0], ii.guideMidis[1]],
          vGuideMidis: [v.guideMidis[0], v.guideMidis[1]],
          iGuideMidis: [iChord.guideMidis[0], iChord.guideMidis[1]],
        });
        if (!res.valid) {
          errors.push(res.reason ?? 'ii-V-I guide tones failed voice-leading check.');
        }
      }
    }
    if (payload.mode === 'identify-seventh') {
      if (!payload.expectedChoiceId || !payload.choices || payload.choices.length < 2) {
        errors.push('seventh-chord identify mode requires choices and expectedChoiceId.');
      } else if (!payload.choices.some((c) => c.id === payload.expectedChoiceId)) {
        errors.push('seventh-chord choices must include expectedChoiceId.');
      }
    }
  } else if (payload.kind === 'blues-groove') {
    if (!exercise.piece) {
      errors.push('blues-groove exercise must include a valid Piece.');
    }
    const spec = BLUES_SCALE_SPECS[payload.bluesKeyId];
    if (!spec) {
      errors.push(`blues-groove references unknown bluesKeyId "${payload.bluesKeyId}".`);
    } else {
      const scalePcSet = new Set(spec.pitchClasses);
      const melodyNotes = payload.rightHandNotes.length > 0 ? payload.rightHandNotes : payload.leftHandNotes;
      const usesBlueNote = melodyNotes.some(
        (n) => ((n.midi % 12) + 12) % 12 === spec.blueNotePitchClass
      );
      if (melodyNotes.length > 0 && !usesBlueNote) {
        errors.push(`blues-groove sequence must explicitly use the ${spec.label} blue note.`);
      }
      for (const n of payload.rightHandNotes) {
        const pc = ((n.midi % 12) + 12) % 12;
        if (!scalePcSet.has(pc)) {
          errors.push(`blues-groove RH note midi=${n.midi} is outside ${spec.label}.`);
        }
      }
      const lastMelody = melodyNotes[melodyNotes.length - 1];
      if (lastMelody) {
        const lastPc = ((lastMelody.midi % 12) + 12) % 12;
        if (!payload.targetResolutionPitchClasses.includes(lastPc)) {
          errors.push('blues-groove melody must resolve on a valid target resolution tone.');
        }
      }
    }
    if (
      payload.swingRatioWindow.length !== 2 ||
      payload.swingRatioWindow[0] <= 1 ||
      payload.swingRatioWindow[1] < payload.swingRatioWindow[0]
    ) {
      errors.push('blues-groove swingRatioWindow must satisfy 1 < min <= max.');
    } else {
      const rhDurs = payload.rightHandNotes.map((n) => n.durationBeats);
      let hasSwingPair = false;
      for (let i = 0; i < rhDurs.length - 1; i++) {
        if (rhDurs[i] < 1 && rhDurs[i + 1] < rhDurs[i]) {
          const ratio = rhDurs[i] / Math.max(0.01, rhDurs[i + 1]);
          if (ratio >= payload.swingRatioWindow[0] && ratio <= payload.swingRatioWindow[1]) {
            hasSwingPair = true;
            break;
          }
        }
      }
      if (payload.rightHandNotes.length > 0 && !hasSwingPair) {
        errors.push('blues-groove rightHandNotes must include swung long-short subdivisions inside swingRatioWindow.');
      }
    }
    if (payload.mode === 'shuffle-groove') {
      if (payload.leftHandNotes.length === 0) {
        errors.push('blues-groove shuffle-groove requires left-hand shuffle ostinato notes.');
      } else if (payload.rightHandNotes.length > 0) {
        const minRh = Math.min(...payload.rightHandNotes.map((n) => n.midi));
        const maxLh = Math.max(...payload.leftHandNotes.map((n) => n.midi));
        if (minRh <= maxLh) {
          errors.push('blues-groove shuffle-groove right-hand phrase collides with left-hand ostinato register.');
        }
      }
    }
  } else if (payload.kind === 'polyphonic-counterpoint') {
    if (!exercise.piece) {
      errors.push('polyphonic-counterpoint exercise must include a valid Piece.');
    }
    if (payload.voices.length !== 2) {
      errors.push('polyphonic-counterpoint must define exactly 2 independent voice streams.');
    } else {
      const [upper, lower] = payload.voices;
      const diatonicPcs = getDiatonicScalePitchClasses(payload.keyId);
      if (upper.notes.length === 0 || lower.notes.length === 0) {
        errors.push('polyphonic-counterpoint both voices must be non-empty.');
      } else {
        const minUpper = Math.min(...upper.notes.map((n) => n.midi));
        const maxLower = Math.max(...lower.notes.map((n) => n.midi));
        if (minUpper <= maxLower) {
          errors.push('polyphonic-counterpoint voices cross or overlap in register.');
        }
        for (const stream of [upper, lower]) {
          const sorted = [...stream.notes].sort((a, b) => a.startBeat - b.startBeat);
          for (let i = 0; i < sorted.length; i++) {
            const pc = ((sorted[i].midi % 12) + 12) % 12;
            if (!diatonicPcs.has(pc)) {
              errors.push(`polyphonic-counterpoint ${stream.voiceId} note midi=${sorted[i].midi} is outside ${payload.keyLabel}.`);
            }
            if (i > 0 && sorted[i - 1].startBeat + sorted[i - 1].durationBeats > sorted[i].startBeat + 0.001) {
              errors.push(`polyphonic-counterpoint ${stream.voiceId} notes overlap within the same voice.`);
            }
          }
        }
        const upperOnsets = new Set(upper.notes.map((n) => n.startBeat));
        const lowerOnsets = new Set(lower.notes.map((n) => n.startBeat));
        let symDiff = 0;
        for (const b of upperOnsets) if (!lowerOnsets.has(b)) symDiff++;
        for (const b of lowerOnsets) if (!upperOnsets.has(b)) symDiff++;
        if (symDiff !== payload.independentOnsetCount) {
          errors.push(
            `polyphonic-counterpoint independentOnsetCount (${payload.independentOnsetCount}) disagrees with actual ${symDiff}.`
          );
        }
        if (symDiff < 2) {
          errors.push('polyphonic-counterpoint requires rhythmic independence across voices.');
        }
      }
    }
  } else if (payload.kind === 'creative-task') {
    const validStages = new Set(['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7']);
    if (!validStages.has(payload.creativeStage)) {
      errors.push(`creative-task invalid creativeStage "${String(payload.creativeStage)}".`);
    }
    if (!Array.isArray(payload.allowedPitchClasses) || payload.allowedPitchClasses.length === 0) {
      errors.push('creative-task requires non-empty allowedPitchClasses.');
    }
    if (
      !Number.isInteger(payload.constraints.minNotes) ||
      payload.constraints.minNotes < 1 ||
      payload.constraints.maxNotes < payload.constraints.minNotes
    ) {
      errors.push('creative-task constraints require 1 <= minNotes <= maxNotes.');
    }
    if (payload.constraints.minMidi >= payload.constraints.maxMidi) {
      errors.push('creative-task constraints require minMidi < maxMidi.');
    }
    if (!Array.isArray(payload.targetSkillIds) || payload.targetSkillIds.length === 0) {
      errors.push('creative-task requires at least one targetSkillId.');
    }
    if (!payload.evaluatorVersion || !payload.evaluatorVersion.trim()) {
      errors.push('creative-task requires a non-empty evaluatorVersion.');
    }
    if (!Array.isArray(payload.reflectionPrompts) || payload.reflectionPrompts.length === 0) {
      errors.push('creative-task requires at least one reflectionPrompt.');
    }
    if (payload.meter.beatsPerMeasure <= 0 || payload.meter.bars <= 0) {
      errors.push('creative-task meter requires positive beatsPerMeasure and bars.');
    }
    if (
      payload.creativeStage === 'C2' &&
      (!payload.constraints.motifSourceMidis || payload.constraints.motifSourceMidis.length < 2)
    ) {
      errors.push('creative-task stage C2 requires motifSourceMidis with at least 2 pitches.');
    }
    if (payload.creativeStage === 'C3' && !payload.constraints.chordClustersExpected) {
      errors.push('creative-task stage C3 requires chordClustersExpected=true.');
    }
    if (
      payload.creativeStage === 'C6' &&
      (payload.requiredForm !== 'A-B-A' ||
        !payload.constraints.requiredFormSections?.includes('A') ||
        !payload.constraints.requiredFormSections?.includes('B'))
    ) {
      errors.push('creative-task stage C6 requires A-B-A requiredForm and A/B sections.');
    }
  }
}
