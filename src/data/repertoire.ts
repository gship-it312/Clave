import { NoteEvent, Piece } from '../types/music';
import { noteNameToMidi } from '../utils/musicTheory';

function buildScalePiece(params: {
  id: string;
  title: string;
  keySignature: string;
  sharpsOrFlats: number;
  intervals: number[]; // Ascending semitones from root (1 octave = 7 or 8 steps)
  rootRightMidi: number;
  octaves: number;
  defaultTempo: number;
  defaultHand?: 'both' | 'right' | 'left';
  description: string;
  fingeringsUp?: number[];
}): Piece {
  const { id, title, keySignature, sharpsOrFlats, intervals, rootRightMidi, octaves, defaultTempo, defaultHand, description, fingeringsUp } = params;
  const notes: NoteEvent[] = [];
  const scaleOffsets: number[] = [0];
  let acc = 0;
  for (let oct = 0; oct < octaves; oct++) {
    for (const step of intervals) {
      acc += step;
      scaleOffsets.push(acc);
    }
  }
  const fullOffsets = [...scaleOffsets, ...scaleOffsets.slice(0, -1).reverse()];
  const stepDur = 0.5; // Eighth notes for crisp practice

  fullOffsets.forEach((offset, idx) => {
    const beat = idx * stepDur;
    const rhMidi = rootRightMidi + offset;
    const lhMidi = rootRightMidi - 12 + offset;
    const finger = fingeringsUp && idx < fingeringsUp.length ? fingeringsUp[idx] : undefined;

    notes.push({
      id: `${id}-rh-${idx}`,
      midi: rhMidi,
      startBeat: beat,
      durationBeats: stepDur,
      hand: 'right',
      finger,
      velocity: 88,
    });
    notes.push({
      id: `${id}-lh-${idx}`,
      midi: lhMidi,
      startBeat: beat,
      durationBeats: stepDur,
      hand: 'left',
      velocity: 82,
    });
  });

  const totalBeats = Math.ceil(fullOffsets.length * stepDur);
  return {
    id,
    title,
    composer: 'Scale Studio',
    category: 'scale',
    difficulty: octaves > 1 ? 'Intermediate' : 'Foundational',
    keySignature,
    sharpsOrFlats,
    timeSignature: [4, 4],
    defaultTempo,
    defaultHand,
    totalBeats,
    notes,
    description,
  };
}

// Helper for concise composition entry: [midi, startBeat, durationBeats, hand, finger?]
type TupleNote = [number, number, number, 'right' | 'left', number?];

function mapTuples(prefix: string, tuples: TupleNote[]): NoteEvent[] {
  return tuples.map(([midi, startBeat, durationBeats, hand, finger], idx) => ({
    id: `${prefix}-${idx}`,
    midi,
    startBeat,
    durationBeats,
    hand,
    finger,
    velocity: hand === 'right' ? 90 : 76,
  }));
}

// 1. Bach Prelude in C Major (BWV 846) — Measures 1 to 8 (authentic arpeggio voicing)
function buildBachPrelude(): Piece {
  // Each measure in 4/4 has two identical 8-sixteenth-note patterns:
  // Pattern: [B1, B2, T1, T2, T3, B2, T1, T2] where B1=LH bass, B2=LH tenor, T1-3=RH chord
  const measures: Array<[number, number, number, number, number]> = [
    [48, 52, 55, 60, 64], // M1: C major
    [48, 50, 57, 62, 65], // M2: Dm7/C
    [47, 50, 55, 59, 65], // M3: G7/B
    [48, 52, 55, 60, 64], // M4: C major
    [48, 52, 57, 64, 69], // M5: Am/C
    [48, 50, 54, 57, 62], // M6: D7/C
    [47, 50, 55, 62, 67], // M7: G/B
    [47, 48, 52, 55, 60], // M8: Cmaj7/B
    [45, 48, 52, 55, 60], // M9: Am7
    [38, 45, 50, 54, 60], // M10: D7
    [43, 47, 50, 55, 59], // M11: G major
    [43, 46, 52, 55, 61], // M12: Gdim7
  ];

  const notes: NoteEvent[] = [];
  measures.forEach(([b1, b2, t1, t2, t3], mIdx) => {
    const mStart = mIdx * 4;
    for (let half = 0; half < 2; half++) {
      const base = mStart + half * 2;
      const step = 0.25;
      notes.push({ id: `bwv-m${mIdx}-h${half}-0`, midi: b1, startBeat: base, durationBeats: 2, hand: 'left', velocity: 78 });
      notes.push({ id: `bwv-m${mIdx}-h${half}-1`, midi: b2, startBeat: base + step, durationBeats: 1.75, hand: 'left', velocity: 74 });
      notes.push({ id: `bwv-m${mIdx}-h${half}-2`, midi: t1, startBeat: base + step * 2, durationBeats: step, hand: 'right', velocity: 84 });
      notes.push({ id: `bwv-m${mIdx}-h${half}-3`, midi: t2, startBeat: base + step * 3, durationBeats: step, hand: 'right', velocity: 86 });
      notes.push({ id: `bwv-m${mIdx}-h${half}-4`, midi: t3, startBeat: base + step * 4, durationBeats: step, hand: 'right', velocity: 90 });
      notes.push({ id: `bwv-m${mIdx}-h${half}-5`, midi: t1, startBeat: base + step * 5, durationBeats: step, hand: 'right', velocity: 82 });
      notes.push({ id: `bwv-m${mIdx}-h${half}-6`, midi: t2, startBeat: base + step * 6, durationBeats: step, hand: 'right', velocity: 84 });
      notes.push({ id: `bwv-m${mIdx}-h${half}-7`, midi: t3, startBeat: base + step * 7, durationBeats: step, hand: 'right', velocity: 88 });
    }
  });

  return {
    id: 'bach-prelude-c',
    title: 'Prelude in C Major, BWV 846',
    composer: 'Johann Sebastian Bach',
    category: 'composition',
    difficulty: 'Intermediate',
    keySignature: 'C Major',
    sharpsOrFlats: 0,
    timeSignature: [4, 4],
    defaultTempo: 72,
    totalBeats: measures.length * 4,
    notes,
    description: 'Twelve opening measures of broken-chord voice leading from The Well-Tempered Clavier, Book I.',
  };
}

// 2. Beethoven — Für Elise (WoO 59) Opening Theme (12 measures in 3/8 -> 1.5 quarter-beats per measure)
function buildFurElise(): Piece {
  // Using 0.5 beat per eighth-note in 3/8 (measure = 1.5 beats) for crisp tempo readability
  const tuples: TupleNote[] = [
    // Pickup (beat 0..1)
    [76, 0.0, 0.5, 'right', 5], [75, 0.5, 0.5, 'right', 4],
    // M1 (beat 1..2.5)
    [76, 1.0, 0.5, 'right', 5], [75, 1.5, 0.5, 'right', 4], [76, 2.0, 0.5, 'right', 5],
    // M2 (beat 2.5..4.0)
    [71, 2.5, 0.5, 'right', 2], [74, 3.0, 0.5, 'right', 4], [72, 3.5, 0.5, 'right', 3],
    // M3 (beat 4.0..5.5): A3 + E4 + A4 LH, A4 RH
    [45, 4.0, 0.5, 'left', 5], [52, 4.5, 0.5, 'left', 2], [57, 5.0, 0.5, 'left', 1],
    [69, 4.0, 1.0, 'right', 1], [60, 5.0, 0.5, 'right', 2],
    // M4 (beat 5.5..7.0)
    [64, 5.5, 0.5, 'right', 3], [69, 6.0, 0.5, 'right', 4], [71, 6.5, 0.5, 'right', 5],
    // M5 (beat 7.0..8.5): E3 + E4 + G#4 LH, B4 RH
    [40, 7.0, 0.5, 'left', 5], [52, 7.5, 0.5, 'left', 2], [56, 8.0, 0.5, 'left', 1],
    [71, 7.0, 1.0, 'right', 5], [64, 8.0, 0.5, 'right', 2],
    // M6 (beat 8.5..10.0)
    [68, 8.5, 0.5, 'right', 3], [71, 9.0, 0.5, 'right', 4], [72, 9.5, 0.5, 'right', 5],
    // M7 (beat 10.0..11.5): A3 + E4 + A4 LH, C5 RH
    [45, 10.0, 0.5, 'left', 5], [52, 10.5, 0.5, 'left', 2], [57, 11.0, 0.5, 'left', 1],
    [72, 10.0, 1.0, 'right', 5], [64, 11.0, 0.5, 'right', 1],
    // M8 (beat 11.5..13.0)
    [76, 11.5, 0.5, 'right', 5], [75, 12.0, 0.5, 'right', 4], [76, 12.5, 0.5, 'right', 5],
    // M9 (beat 13.0..14.5)
    [75, 13.0, 0.5, 'right', 4], [76, 13.5, 0.5, 'right', 5], [71, 14.0, 0.5, 'right', 2],
    // M10 (beat 14.5..16.0)
    [74, 14.5, 0.5, 'right', 4], [72, 15.0, 0.5, 'right', 3],
    // M11 (beat 16.0..17.5)
    [45, 16.0, 0.5, 'left', 5], [52, 16.5, 0.5, 'left', 2], [57, 17.0, 0.5, 'left', 1],
    [69, 16.0, 1.0, 'right', 1], [60, 17.0, 0.5, 'right', 2],
    // M12
    [64, 17.5, 0.5, 'right', 3], [69, 18.0, 0.5, 'right', 4], [71, 18.5, 0.5, 'right', 5],
    // M13
    [40, 19.0, 0.5, 'left', 5], [52, 19.5, 0.5, 'left', 2], [56, 20.0, 0.5, 'left', 1],
    [71, 19.0, 1.0, 'right', 5], [64, 20.0, 0.5, 'right', 2],
    // M14 cadence
    [72, 20.5, 0.5, 'right', 5], [71, 21.0, 0.5, 'right', 4],
    [45, 21.5, 0.5, 'left', 5], [52, 22.0, 0.5, 'left', 2], [57, 22.5, 0.5, 'left', 1],
    [69, 21.5, 1.5, 'right', 2],
  ];

  return {
    id: 'beethoven-fur-elise',
    title: 'Für Elise, WoO 59 (Theme)',
    composer: 'Ludwig van Beethoven',
    category: 'composition',
    difficulty: 'Intermediate',
    keySignature: 'A Minor',
    sharpsOrFlats: 0,
    timeSignature: [3, 4],
    defaultTempo: 78,
    totalBeats: 24,
    notes: mapTuples('elise', tuples),
    description: 'Iconic A-minor bagatelle theme balancing chromatic right-hand turns against steady left-hand arpeggios.',
  };
}

// 3. Erik Satie — Gymnopédie No. 1 (Measures 1–12, 3/4 time)
function buildGymnopedie(): Piece {
  const notes: NoteEvent[] = [];
  // 12 measures of 3 beats = 36 beats
  // Alternating Gmaj7 (G2 + [B3, D4, F#4]) and Dmaj7 (D3 + [A3, C#4, F#4])
  for (let m = 0; m < 12; m++) {
    const start = m * 3;
    const isEven = m % 2 === 0;
    const bassMidi = isEven ? 43 : 38; // G2 or D2
    const chord = isEven ? [59, 62, 66] : [57, 61, 66];
    notes.push({ id: `satie-b-${m}`, midi: bassMidi, startBeat: start, durationBeats: 3, hand: 'left', velocity: 72 });
    chord.forEach((cMidi, ci) => {
      notes.push({ id: `satie-c-${m}-${ci}`, midi: cMidi, startBeat: start + 1, durationBeats: 2, hand: 'left', velocity: 68 });
    });
  }

  // Melody enters at measure 5 (beat 12)
  const melody: TupleNote[] = [
    // M5 (12..15)
    [78, 13, 1, 'right', 3], [81, 14, 1, 'right', 5],
    // M6 (15..18)
    [79, 15, 1, 'right', 4], [78, 16, 1, 'right', 3], [73, 17, 1, 'right', 2],
    // M7 (18..21)
    [71, 18, 1, 'right', 1], [73, 19, 1, 'right', 2], [74, 20, 1, 'right', 3],
    // M8 (21..24)
    [69, 21, 3, 'right', 1],
    // M9 (24..27)
    [78, 24, 3, 'right', 4],
    // M10 (27..30)
    [78, 28, 1, 'right', 3], [81, 29, 1, 'right', 5],
    // M11 (30..33)
    [79, 30, 1, 'right', 4], [78, 31, 1, 'right', 3], [73, 32, 1, 'right', 2],
    // M12 (33..36)
    [71, 33, 1, 'right', 1], [73, 34, 1, 'right', 2], [74, 35, 1, 'right', 3],
  ];

  notes.push(...mapTuples('satie-mel', melody));

  return {
    id: 'satie-gymnopedie-1',
    title: 'Gymnopédie No. 1 (Opening)',
    composer: 'Erik Satie',
    category: 'composition',
    difficulty: 'Foundational',
    keySignature: 'D Major',
    sharpsOrFlats: 2,
    timeSignature: [3, 4],
    defaultTempo: 72,
    totalBeats: 36,
    notes,
    description: 'Luminous 3/4 waltz-pendulum study ideal for practicing soft chord voicing and legato phrasing.',
  };
}

// 4. Mozart — Piano Sonata No. 16 in C Major, K. 545 (Opening 8 measures)
function buildMozartK545(): Piece {
  const notes: NoteEvent[] = [];
  // Alberti bass eighth notes (0.5 beat each) across 8 measures (32 beats)
  const lhPatterns: number[][] = [
    [60, 67, 64, 67, 60, 67, 64, 67], // M1: C
    [59, 67, 62, 67, 60, 67, 64, 67], // M2: G7 -> C
    [57, 65, 60, 65, 59, 67, 62, 67], // M3: F/A -> G/B
    [60, 67, 64, 67, 60, 64, 60, 64], // M4: C
    [57, 64, 60, 64, 57, 64, 60, 64], // M5: Am
    [53, 60, 57, 60, 53, 60, 57, 60], // M6: F
    [55, 62, 59, 62, 55, 62, 59, 62], // M7: G
    [48, 60, 64, 60, 48, 60, 64, 60], // M8: C
  ];

  lhPatterns.forEach((pat, m) => {
    pat.forEach((midi, i) => {
      notes.push({
        id: `mozart-lh-${m}-${i}`,
        midi,
        startBeat: m * 4 + i * 0.5,
        durationBeats: 0.5,
        hand: 'left',
        velocity: 74,
      });
    });
  });

  const rhTuples: TupleNote[] = [
    // M1
    [72, 0, 2, 'right', 1], [76, 2, 1, 'right', 3], [79, 3, 1, 'right', 5],
    // M2
    [71, 4, 1.5, 'right', 2], [72, 5.5, 0.25, 'right', 3], [74, 5.75, 0.25, 'right', 4], [72, 6, 1, 'right', 3],
    // M3
    [81, 8, 2, 'right', 5], [79, 10, 1, 'right', 4], [72, 11, 1, 'right', 1],
    // M4
    [79, 12, 1, 'right', 5], [77, 13, 0.5, 'right', 4], [76, 13.5, 0.5, 'right', 3], [76, 14, 1, 'right', 3],
    // M5 scalar run
    [69, 16, 0.5, 'right', 1], [71, 16.5, 0.5, 'right', 2], [72, 17, 0.5, 'right', 3], [74, 17.5, 0.5, 'right', 1],
    [76, 18, 0.5, 'right', 2], [77, 18.5, 0.5, 'right', 3], [79, 19, 0.5, 'right', 4], [81, 19.5, 0.5, 'right', 5],
    // M6 descending
    [77, 20, 1, 'right', 4], [76, 21, 0.5, 'right', 3], [74, 21.5, 0.5, 'right', 2], [72, 22, 1, 'right', 1],
    // M7 cadence
    [74, 24, 1, 'right', 2], [76, 25, 0.5, 'right', 3], [74, 25.5, 0.5, 'right', 2], [71, 26, 1, 'right', 1],
    // M8 resolution
    [72, 28, 3, 'right', 2],
  ];

  notes.push(...mapTuples('mozart-rh', rhTuples));

  return {
    id: 'mozart-k545',
    title: 'Sonata in C Major, K. 545 (Theme)',
    composer: 'Wolfgang Amadeus Mozart',
    category: 'composition',
    difficulty: 'Advanced',
    keySignature: 'C Major',
    sharpsOrFlats: 0,
    timeSignature: [4, 4],
    defaultTempo: 96,
    totalBeats: 32,
    notes,
    description: 'Classical Alberti bass coordination paired with articulate C-major scale passagework.',
  };
}

// 5. Chopin — Prelude in E Minor, Op. 28 No. 4 (Opening 8 measures)
function buildChopinPrelude(): Piece {
  const notes: NoteEvent[] = [];
  // LH steady eighth-note chords (0.5 beat each), RH expressive cantabile melody
  const lhChords: Array<[number, number, number]> = [
    [43, 52, 59], // M1: Em/G
    [43, 52, 59], // M2
    [42, 50, 57], // M3: D/F#
    [41, 50, 57], // M4: Dm/F
    [40, 50, 56], // M5: E7
    [40, 48, 57], // M6: Am/E
    [38, 48, 54], // M7: D7
    [43, 47, 55], // M8: G
  ];

  lhChords.forEach((chord, m) => {
    for (let rep = 0; rep < 8; rep++) {
      chord.forEach((midi, ci) => {
        notes.push({
          id: `chopin-lh-${m}-${rep}-${ci}`,
          midi,
          startBeat: m * 4 + rep * 0.5,
          durationBeats: 0.45,
          hand: 'left',
          velocity: 66,
        });
      });
    }
  });

  const rh: TupleNote[] = [
    [71, 0, 3, 'right', 4], [72, 3, 1, 'right', 5],
    [71, 4, 3, 'right', 4], [72, 7, 1, 'right', 5],
    [71, 8, 3, 'right', 4], [70, 11, 1, 'right', 3],
    [69, 12, 3, 'right', 2], [71, 15, 1, 'right', 4],
    [69, 16, 3, 'right', 2], [68, 19, 1, 'right', 1],
    [69, 20, 2, 'right', 2], [72, 22, 2, 'right', 5],
    [71, 24, 3, 'right', 4], [69, 27, 1, 'right', 2],
    [67, 28, 4, 'right', 1],
  ];
  notes.push(...mapTuples('chopin-rh', rh));

  return {
    id: 'chopin-op28-4',
    title: 'Prelude in E Minor, Op. 28 No. 4',
    composer: 'Frédéric Chopin',
    category: 'composition',
    difficulty: 'Intermediate',
    keySignature: 'E Minor',
    sharpsOrFlats: 1,
    timeSignature: [4, 4],
    defaultTempo: 62,
    totalBeats: 32,
    notes,
    description: 'Expressive study in chromatic harmonic tension and balanced left-hand repeated triad touch.',
  };
}

// 6. Hanon No. 1 Technical Etude (Ascending 8 measures)
function buildHanonNo1(): Piece {
  const notes: NoteEvent[] = [];
  const cMajorDegrees = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23, 24];
  const pattern = [0, 2, 3, 4, 5, 4, 3, 2]; // 1-2-3-4-5-4-3-2 step shape

  for (let m = 0; m < 8; m++) {
    pattern.forEach((stepOffset, idx) => {
      const degIdx = m + stepOffset;
      const semi = cMajorDegrees[degIdx] ?? 24;
      const beat = m * 4 + idx * 0.5;
      notes.push({
        id: `hanon-rh-${m}-${idx}`,
        midi: 60 + semi,
        startBeat: beat,
        durationBeats: 0.5,
        hand: 'right',
        finger: [1, 2, 3, 4, 5, 4, 3, 2][idx],
        velocity: 88,
      });
      notes.push({
        id: `hanon-lh-${m}-${idx}`,
        midi: 48 + semi,
        startBeat: beat,
        durationBeats: 0.5,
        hand: 'left',
        finger: [5, 4, 3, 2, 1, 2, 3, 4][idx],
        velocity: 84,
      });
    });
  }

  return {
    id: 'hanon-no-1',
    title: 'Hanon Exercise No. 1 (Ascending)',
    composer: 'Charles-Louis Hanon',
    category: 'etude',
    difficulty: 'Foundational',
    keySignature: 'C Major',
    sharpsOrFlats: 0,
    timeSignature: [4, 4],
    defaultTempo: 84,
    totalBeats: 32,
    notes,
    description: 'Classic parallel-octave finger independence drill targeting evenness between 3rd, 4th, and 5th fingers.',
  };
}

// 7. C Major Broken Arpeggio Study
function buildCMajorArpeggio(): Piece {
  const offsets = [0, 4, 7, 12, 16, 19, 24, 19, 16, 12, 7, 4, 0];
  const notes: NoteEvent[] = [];
  offsets.forEach((off, idx) => {
    const beat = idx * 0.5;
    notes.push({ id: `arp-rh-${idx}`, midi: 60 + off, startBeat: beat, durationBeats: 0.5, hand: 'right', velocity: 88 });
    notes.push({ id: `arp-lh-${idx}`, midi: 36 + off, startBeat: beat, durationBeats: 0.5, hand: 'left', velocity: 82 });
  });

  return {
    id: 'arpeggio-c-major',
    title: 'C Major Two-Octave Arpeggio',
    composer: 'Technique Studio',
    category: 'etude',
    difficulty: 'Intermediate',
    keySignature: 'C Major',
    sharpsOrFlats: 0,
    timeSignature: [4, 4],
    defaultTempo: 80,
    totalBeats: 8,
    notes,
    description: 'Smooth thumb-under arpeggio sweep spanning two octaves in parallel motion.',
  };
}

function buildL1LandmarksEtude(): Piece {
  const tuples: TupleNote[] = [
    [60, 0, 1, 'right', 1], [64, 1, 1, 'right', 3], [67, 2, 2, 'right', 5],
    [65, 4, 1, 'right', 4], [64, 5, 1, 'right', 3], [62, 6, 1, 'right', 2], [60, 7, 1, 'right', 1],
    [48, 8, 2, 'left', 5], [55, 10, 2, 'left', 1],
    [53, 12, 1, 'left', 2], [52, 13, 1, 'left', 3], [50, 14, 1, 'left', 4], [48, 15, 1, 'left', 5],
  ];
  return {
    id: 'etude-l1-landmarks-pulse',
    title: 'Keyboard Landmarks & Steady Pulse (Study Etude)',
    composer: 'Clave Study Etude',
    category: 'etude',
    difficulty: 'Foundational',
    keySignature: 'C Major',
    sharpsOrFlats: 0,
    timeSignature: [4, 4],
    defaultTempo: 72,
    totalBeats: 16,
    notes: mapTuples('l1-etude', tuples),
    description: 'Level 1 study etude uniting C and F landmarks across C4–G4 and C3–G3 on a steady four-beat pulse.',
  };
}

function buildL2FirstMelodiesEtude(): Piece {
  const tuples: TupleNote[] = [
    // Bars 1-2: Treble landmark melody
    [60, 0, 1, 'right', 1], [62, 1, 1, 'right', 2], [64, 2, 2, 'right', 3],
    [65, 4, 1, 'right', 4], [64, 5, 1, 'right', 3], [62, 6, 2, 'right', 2],
    // Bars 3-4: Bass landmark response & Middle C bridge
    [55, 8, 1, 'left', 1], [53, 9, 1, 'left', 2], [52, 10, 2, 'left', 3],
    [50, 12, 1, 'left', 4], [48, 13, 1, 'left', 5], [60, 14, 2, 'right', 1],
  ];
  return {
    id: 'etude-l2-first-melodies',
    title: 'First Notated Melodies & Middle C Bridge (Study Etude)',
    composer: 'Clave Study Etude',
    category: 'etude',
    difficulty: 'Foundational',
    keySignature: 'C Major',
    sharpsOrFlats: 0,
    timeSignature: [4, 4],
    defaultTempo: 72,
    totalBeats: 16,
    notes: mapTuples('l2-etude', tuples),
    description: 'Level 2 study etude reading stepwise phrases between treble and bass clef around Middle C.',
  };
}

function buildL3TwoHandStudy(): Piece {
  const tuples: TupleNote[] = [
    // Bar 1
    [48, 0, 2, 'left', 5], [55, 2, 2, 'left', 1],
    [64, 0, 1, 'right', 3], [65, 1, 1, 'right', 4], [67, 2, 1, 'right', 5], [64, 3, 1, 'right', 3],
    // Bar 2
    [53, 4, 2, 'left', 2], [55, 6, 2, 'left', 1],
    [65, 4, 1, 'right', 4], [64, 5, 0.5, 'right', 3], [62, 5.5, 0.5, 'right', 2], [62, 6, 2, 'right', 2],
    // Bar 3
    [48, 8, 2, 'left', 5], [52, 10, 2, 'left', 3],
    [60, 8, 1, 'right', 1], [62, 9, 0.5, 'right', 2], [64, 9.5, 0.5, 'right', 3], [67, 10, 2, 'right', 5],
    // Bar 4
    [55, 12, 2, 'left', 1], [48, 14, 2, 'left', 5],
    [65, 12, 1, 'right', 4], [62, 13, 1, 'right', 2], [60, 14, 2, 'right', 1],
  ];
  return {
    id: 'etude-l3-two-hand-study',
    title: 'Grand-Staff Bass Anchors & Eighth-Note Melody (Study Etude)',
    composer: 'Clave Study Etude',
    category: 'etude',
    difficulty: 'Foundational',
    keySignature: 'C Major',
    sharpsOrFlats: 0,
    timeSignature: [4, 4],
    defaultTempo: 74,
    totalBeats: 16,
    notes: mapTuples('l3-etude', tuples),
    description: 'Level 3 study etude coordinating eighth-note treble phrases over half-note bass anchors.',
  };
}

export const BUILTIN_REPERTOIRE: Piece[] = [
  buildScalePiece({
    id: 'scale-c-major-1',
    title: 'C Major Scale (1 Octave)',
    keySignature: 'C Major',
    sharpsOrFlats: 0,
    intervals: [2, 2, 1, 2, 2, 2, 1],
    rootRightMidi: 60,
    octaves: 1,
    defaultTempo: 80,
    defaultHand: 'right',
    description: 'Fundamental white-key major scale with thumb-under crossover at F4.',
    fingeringsUp: [1, 2, 3, 1, 2, 3, 4, 5, 4, 3, 2, 1, 3, 2, 1],
  }),
  buildScalePiece({
    id: 'scale-c-major-2',
    title: 'C Major Scale (2 Octaves)',
    keySignature: 'C Major',
    sharpsOrFlats: 0,
    intervals: [2, 2, 1, 2, 2, 2, 1],
    rootRightMidi: 60,
    octaves: 2,
    defaultTempo: 88,
    defaultHand: 'right',
    description: 'Full two-octave C major study reinforcing wrist alignment across register shifts.',
  }),
  buildScalePiece({
    id: 'scale-g-major',
    title: 'G Major Scale (1 Sharp)',
    keySignature: 'G Major',
    sharpsOrFlats: 1,
    intervals: [2, 2, 1, 2, 2, 2, 1],
    rootRightMidi: 67,
    octaves: 1,
    defaultTempo: 80,
    defaultHand: 'right',
    description: 'Introduces F#4 leading tone with standard major fingering symmetry.',
    fingeringsUp: [1, 2, 3, 1, 2, 3, 4, 5, 4, 3, 2, 1, 3, 2, 1],
  }),
  buildScalePiece({
    id: 'scale-f-major',
    title: 'F Major Scale (1 Flat)',
    keySignature: 'F Major',
    sharpsOrFlats: -1,
    intervals: [2, 2, 1, 2, 2, 2, 1],
    rootRightMidi: 65,
    octaves: 1,
    defaultTempo: 78,
    defaultHand: 'right',
    description: 'Practices fourth-finger Bb4 placement in the right hand.',
    fingeringsUp: [1, 2, 3, 4, 1, 2, 3, 4, 3, 2, 1, 4, 3, 2, 1],
  }),
  buildScalePiece({
    id: 'scale-a-harmonic-minor',
    title: 'A Harmonic Minor Scale',
    keySignature: 'A Minor',
    sharpsOrFlats: 0,
    intervals: [2, 1, 2, 2, 1, 3, 1],
    rootRightMidi: 69,
    octaves: 1,
    defaultTempo: 76,
    defaultHand: 'right',
    description: 'Classical minor scale featuring the expressive augmented-second leap from F to G#.',
  }),
  buildScalePiece({
    id: 'scale-d-dorian',
    title: 'D Dorian Modal Scale',
    keySignature: 'D Dorian',
    sharpsOrFlats: 0,
    intervals: [2, 1, 2, 2, 2, 1, 2],
    rootRightMidi: 62,
    octaves: 1,
    defaultTempo: 82,
    defaultHand: 'right',
    description: 'Natural minor coloration with raised sixth (B natural) favored in jazz and modal repertoire.',
  }),
  buildScalePiece({
    id: 'scale-c-pentatonic',
    title: 'C Major Pentatonic Scale',
    keySignature: 'C Major',
    sharpsOrFlats: 0,
    intervals: [2, 2, 3, 2, 3],
    rootRightMidi: 60,
    octaves: 2,
    defaultTempo: 86,
    defaultHand: 'right',
    description: 'Five-note open consonance across two octaves for phrasing and improvisation agility.',
  }),
  buildHanonNo1(),
  buildCMajorArpeggio(),
  buildBachPrelude(),
  buildFurElise(),
  buildGymnopedie(),
  buildChopinPrelude(),
  buildMozartK545(),
  buildL1LandmarksEtude(),
  buildL2FirstMelodiesEtude(),
  buildL3TwoHandStudy(),
];

/**
 * Parses a simple user-entered note sequence string like:
 * "C4:1, E4:1, G4:1, C5:1 | C3:2+E3:2+G3:2"
 * Format per token: NoteName[:durationBeats] with `+` for simultaneous chord notes.
 */
export function parseCustomNoteSequence(
  title: string,
  sequenceText: string,
  tempoBpm: number
): Piece {
  const tokens = sequenceText
    .split(/[,\n]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const notes: NoteEvent[] = [];
  let cursorBeat = 0;

  tokens.forEach((token, idx) => {
    const chordParts = token.split('+').map((p) => p.trim()).filter(Boolean);
    let maxDur = 0;

    chordParts.forEach((part, ci) => {
      const [rawNoteStr, durStr] = part.split(':');
      const noteStr = (rawNoteStr ?? '').trim();
      const parsedDur = durStr !== undefined ? parseFloat(durStr) : 1;
      const dur = Number.isFinite(parsedDur) && parsedDur > 0 ? Math.max(0.125, Math.round(parsedDur * 1000) / 1000) : 1;
      if (dur > maxDur) maxDur = dur;

      if (/^(r|rest|-)$/i.test(noteStr)) {
        return;
      }

      const normalized = noteStr.replace(/♯/g, '#').replace(/♭/g, 'b');
      const midi = noteNameToMidi(normalized);
      if (midi !== null && midi >= 21 && midi <= 108) {
        notes.push({
          id: `custom-${idx}-${ci}`,
          midi,
          startBeat: Math.round(cursorBeat * 1000) / 1000,
          durationBeats: dur,
          hand: midi >= 60 ? 'right' : 'left',
          velocity: 88,
        });
      }
    });

    if (chordParts.length > 0) {
      cursorBeat += maxDur > 0 ? maxDur : 1;
    }
  });

  if (notes.length === 0) {
    throw new Error('No valid piano notes (A0–C8) found. Example format: C4:1, E4:1, G4:1, C5:1');
  }

  const clampedTempo = Number.isFinite(tempoBpm) && tempoBpm > 0
    ? Math.max(36, Math.min(220, Math.round(tempoBpm)))
    : 84;

  return {
    id: `custom-${Date.now()}`,
    title: title.trim() || 'Custom Practice Study',
    composer: 'Personal Study',
    category: 'custom',
    difficulty: 'Foundational',
    keySignature: 'Custom',
    sharpsOrFlats: 0,
    timeSignature: [4, 4],
    defaultTempo: clampedTempo,
    totalBeats: Math.max(4, Math.ceil(cursorBeat)),
    notes,
    description: 'User-authored offline study sequence.',
  };
}
