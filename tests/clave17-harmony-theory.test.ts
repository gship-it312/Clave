import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLUES_SCALE_SPECS,
  analyzeWrittenSeventhChord,
  buildSeventhChordWrittenPitches,
  countCommonToneRetention,
  formatSeventhChordSymbol,
  verifyIiViGuideToneResolution,
  verifySeventhShellVoicing,
} from '../src/learning/exercise/harmonyTheory';

test('WP-C/E/F harmonyTheory: seventh chord construction and written analysis across qualities and inversions', () => {
  const qualities = ['maj7', 'dom7', 'm7', 'm7b5'] as const;
  const inversions = [0, 1, 2, 3] as const;

  for (const quality of qualities) {
    for (const inversion of inversions) {
      const built = buildSeventhChordWrittenPitches({
        rootLetter: 'C',
        rootAccidental: '',
        quality,
        inversion,
        rootOctave: 4,
        clef: 'treble',
      });
      assert.ok(built, `Expected valid build for C ${quality} inv ${inversion}`);
      const analysis = analyzeWrittenSeventhChord(built.notes);
      assert.equal(analysis.valid, true);
      assert.equal(analysis.quality, quality);
      assert.equal(analysis.inversion, inversion);
      assert.equal(analysis.rootLabel, 'C');
      assert.deepEqual(analysis.rolesByIndex, built.roles);
    }
  }

  assert.equal(formatSeventhChordSymbol('G', 'dom7', 0), 'G7');
  assert.equal(formatSeventhChordSymbol('D', 'm7', 1, 'F'), 'Dm7/F');
  assert.equal(formatSeventhChordSymbol('B', 'm7b5', 0), 'Bm7b5');
});

test('WP-E harmonyTheory: shell voicing and ii-V-I guide-tone resolution checks', () => {
  // Dm7 shell (D2=38, F3=53, C4=60)
  const dm7 = verifySeventhShellVoicing({
    playedMidis: [38, 53, 60],
    rootPc: 2,
    quality: 'm7',
    requireBassRoot: true,
  });
  assert.equal(dm7.valid, true);
  assert.equal(dm7.hasBassRoot, true);
  assert.equal(dm7.hasThird, true);
  assert.equal(dm7.hasSeventh, true);

  // Missing 7th fails cleanly
  const incomplete = verifySeventhShellVoicing({
    playedMidis: [38, 53, 57],
    rootPc: 2,
    quality: 'm7',
    requireBassRoot: true,
  });
  assert.equal(incomplete.valid, false);
  assert.ok(incomplete.missingRoles.includes('7th guide tone'));

  // Smooth ii-V-I guide tones in C major: Dm7 [F3, C4] -> G7 [F3, B3] -> Cmaj7 [E3, B3]
  const smooth = verifyIiViGuideToneResolution({
    iiGuideMidis: [53, 60],
    vGuideMidis: [53, 59],
    iGuideMidis: [52, 59],
  });
  assert.equal(smooth.valid, true);

  // Large leap breaks smooth guide-tone leading
  const jumpy = verifyIiViGuideToneResolution({
    iiGuideMidis: [53, 60],
    vGuideMidis: [65, 71],
    iGuideMidis: [52, 59],
  });
  assert.equal(jumpy.valid, false);
});

test('WP-C/F harmonyTheory: common-tone retention and blues scale definitions', () => {
  // C major [60,64,67] -> F major [60,65,69] shares C
  assert.equal(countCommonToneRetention([60, 64, 67], [60, 65, 69]), 1);
  // C major [60,64,67] -> A minor [60,64,69] shares C and E
  assert.equal(countCommonToneRetention([60, 64, 67], [60, 64, 69]), 2);

  const cBlues = BLUES_SCALE_SPECS['c-blues'];
  assert.equal(cBlues.pitchClasses.length, 6);
  assert.equal(cBlues.blueNotePitchClass, 6); // Gb/F#
  assert.ok(BLUES_SCALE_SPECS['a-blues'].pitchClasses.includes(3));
  assert.ok(BLUES_SCALE_SPECS['g-blues'].pitchClasses.includes(1));
});
