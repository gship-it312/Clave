import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire';
import { PianoRollView, resolvePianoRollDisplayBeat } from '../src/components/PianoRollView';

describe('PianoRollView Flow Mode Sync & SSR', () => {
  it('maintains strictly zero beat/ms lag across 60fps Flow Mode frames when syncBeatDirectly is true', () => {
    const tempoBpm = 120; // 2 beats/sec -> 0.03333 beats per 16.67ms frame
    const dtSec = 1 / 60;
    const deltaBeatPerFrame = (tempoBpm / 60) * dtSec;

    let displayBeat = 0;
    for (let frame = 1; frame <= 180; frame += 1) {
      const targetBeat = frame * deltaBeatPerFrame;
      const res = resolvePianoRollDisplayBeat({
        currentBeat: targetBeat,
        previousDisplayBeat: displayBeat,
        syncBeatDirectly: true,
        prefersReducedMotion: false,
      });
      assert.equal(res.displayBeat, targetBeat);
      assert.equal(res.needsAnotherFrame, false);
      displayBeat = res.displayBeat;
    }
  });

  it('proves legacy exponential smoothing lagged behind Flow Mode, while Wait Mode preserves discrete step glide', () => {
    // Discrete 1-beat Wait Mode step glides smoothly without snapping immediately
    const waitGlide = resolvePianoRollDisplayBeat({
      currentBeat: 1,
      previousDisplayBeat: 0,
      syncBeatDirectly: false,
      prefersReducedMotion: false,
    });
    assert.ok(waitGlide.displayBeat > 0 && waitGlide.displayBeat < 1);
    assert.equal(waitGlide.needsAnotherFrame, true);

    // Large jumps (> 3 beats) still snap immediately even in Wait Mode
    const largeJump = resolvePianoRollDisplayBeat({
      currentBeat: 0,
      previousDisplayBeat: 4.5,
      syncBeatDirectly: false,
      prefersReducedMotion: false,
    });
    assert.equal(largeJump.displayBeat, 0);
    assert.equal(largeJump.needsAnotherFrame, false);
  });

  it('renders PianoRollView cleanly via SSR with syncBeatDirectly enabled and disabled', () => {
    const piece = BUILTIN_REPERTOIRE[0];
    const htmlDirect = renderToStaticMarkup(
      React.createElement(PianoRollView, {
        piece,
        currentBeat: 1.25,
        startMidi: 48,
        endMidi: 72,
        handFilter: 'both',
        judgments: {},
        activeMidiNotes: new Set([60]),
        showNoteNames: true,
        showFingerings: true,
        syncBeatDirectly: true,
      })
    );
    const htmlWait = renderToStaticMarkup(
      React.createElement(PianoRollView, {
        piece,
        currentBeat: 1.25,
        startMidi: 48,
        endMidi: 72,
        handFilter: 'both',
        judgments: {},
        showNoteNames: true,
        showFingerings: true,
        syncBeatDirectly: false,
      })
    );

    assert.match(htmlDirect, /data-musical-surface="true"/);
    assert.match(htmlWait, /data-musical-surface="true"/);
  });

  it('wires PracticeWorkspace to enable direct beat sync in Flow and Demo modes and paint synchronously', () => {
    const workspaceSrc = fs.readFileSync(path.resolve('src/components/PracticeWorkspace.tsx'), 'utf8');
    const rollSrc = fs.readFileSync(path.resolve('src/components/PianoRollView.tsx'), 'utf8');

    assert.match(workspaceSrc, /syncBeatDirectly=\{practiceMode === 'flow' \|\| isDemoPlaying\}/);
    assert.match(rollSrc, /useIsomorphicLayoutEffect/);
    assert.match(rollSrc, /renderNowRef\.current\(\)/);
  });
});
