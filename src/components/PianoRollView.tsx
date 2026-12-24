import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useActiveMidiNotes } from '../midi/activeNotesStore';
import { NoteJudgment, Piece, PracticeHandFilter } from '../types/music';
import { getBeatsPerMeasure, isBlackKey, midiToNoteName } from '../utils/musicTheory';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export interface PianoRollDisplayBeatParams {
  currentBeat: number;
  previousDisplayBeat: number;
  syncBeatDirectly: boolean;
  prefersReducedMotion: boolean;
}

export function resolvePianoRollDisplayBeat({
  currentBeat,
  previousDisplayBeat,
  syncBeatDirectly,
  prefersReducedMotion,
}: PianoRollDisplayBeatParams): { displayBeat: number; needsAnotherFrame: boolean } {
  const diff = currentBeat - previousDisplayBeat;
  if (
    syncBeatDirectly ||
    prefersReducedMotion ||
    Math.abs(diff) > 3 ||
    Math.abs(diff) < 0.002
  ) {
    return { displayBeat: currentBeat, needsAnotherFrame: false };
  }
  return {
    displayBeat: previousDisplayBeat + diff * 0.28,
    needsAnotherFrame: true,
  };
}

interface PianoRollViewProps {
  piece: Piece;
  currentBeat: number;
  startMidi: number;
  endMidi: number;
  handFilter: PracticeHandFilter;
  judgments: Record<string, NoteJudgment>;
  activeMidiNotes?: Set<number>;
  showNoteNames: boolean;
  showFingerings: boolean;
  /** Render exact currentBeat immediately with zero smoothing or extra rAF lag (Flow / Demo playback) */
  syncBeatDirectly?: boolean;
}

interface KeyGeometry {
  midi: number;
  x: number;
  w: number;
  isBlack: boolean;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export const PianoRollView: React.FC<PianoRollViewProps> = React.memo(({
  piece,
  currentBeat,
  startMidi,
  endMidi,
  handFilter,
  judgments,
  activeMidiNotes: activeMidiNotesProp,
  showNoteNames,
  showFingerings,
  syncBeatDirectly = false,
}) => {
  const liveActiveNotes = useActiveMidiNotes();
  const activeMidiNotes = activeMidiNotesProp ?? liveActiveNotes;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Refs for demand-driven Canvas rendering without re-subscribing
  const targetBeatRef = useRef(currentBeat);
  const displayBeatRef = useRef(currentBeat);
  const scheduleRenderRef = useRef<() => void>(() => {});
  const renderNowRef = useRef<() => void>(() => {});
  const propsRef = useRef({
    piece,
    startMidi,
    endMidi,
    handFilter,
    judgments,
    activeMidiNotes,
    showNoteNames,
    showFingerings,
    syncBeatDirectly,
  });

  const { whiteKeys, keyIndices } = useMemo(() => {
    const whites: number[] = [];
    const map = new Map<number, { isBlack: boolean; whiteIndex: number }>();
    for (let m = startMidi; m <= endMidi; m++) {
      if (!isBlackKey(m)) {
        map.set(m, { isBlack: false, whiteIndex: whites.length });
        whites.push(m);
      } else {
        map.set(m, { isBlack: true, whiteIndex: whites.length });
      }
    }
    return { whiteKeys: whites, keyIndices: map };
  }, [startMidi, endMidi]);

  const keyIndicesRef = useRef(keyIndices);
  const whiteCountRef = useRef(whiteKeys.length);

  // Keep refs updated and paint synchronously in layout phase when syncBeatDirectly is enabled
  // so falling notes stay in exact frame lockstep with GrandStaffView and flowTimelineRef.
  useIsomorphicLayoutEffect(() => {
    propsRef.current = {
      piece,
      startMidi,
      endMidi,
      handFilter,
      judgments,
      activeMidiNotes,
      showNoteNames,
      showFingerings,
      syncBeatDirectly,
    };
    keyIndicesRef.current = keyIndices;
    whiteCountRef.current = whiteKeys.length;
    targetBeatRef.current = currentBeat;

    if (syncBeatDirectly || Math.abs(currentBeat - displayBeatRef.current) > 3) {
      displayBeatRef.current = currentBeat;
    }

    if (syncBeatDirectly) {
      renderNowRef.current();
    } else {
      scheduleRenderRef.current();
    }
  }, [
    currentBeat,
    piece,
    startMidi,
    endMidi,
    handFilter,
    judgments,
    activeMidiNotes,
    showNoteNames,
    showFingerings,
    syncBeatDirectly,
    keyIndices,
    whiteKeys.length,
  ]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = container.clientWidth;
    let height = container.clientHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let rafId = 0;

    const render = () => {
      rafId = 0;
      const ctx = canvas.getContext('2d');
      if (!ctx || width <= 0 || height <= 0) {
        return;
      }

      // Ease displayBeat only for discrete Wait Mode steps; snap strictly when syncBeatDirectly is active
      const resolved = resolvePianoRollDisplayBeat({
        currentBeat: targetBeatRef.current,
        previousDisplayBeat: displayBeatRef.current,
        syncBeatDirectly: propsRef.current.syncBeatDirectly,
        prefersReducedMotion,
      });
      displayBeatRef.current = resolved.displayBeat;
      const needsAnotherFrame = resolved.needsAnotherFrame;

      const beat = displayBeatRef.current;
      const {
        piece: curPiece,
        startMidi: sMidi,
        endMidi: eMidi,
        handFilter: hFilter,
        judgments: jMap,
        activeMidiNotes: activeNotes,
        showNoteNames: showNames,
        showFingerings: showFing,
      } = propsRef.current;

      const isDark = document.documentElement.classList.contains('dark');
      const totalWhite = Math.max(1, whiteCountRef.current);
      const whiteW = width / totalWhite;
      const blackW = whiteW * 0.62;
      const windowBeats = 6.5;
      const hitLineY = height - 4;
      const pxPerBeat = hitLineY / windowBeats;
      const beatsPerMeasure = getBeatsPerMeasure(curPiece.timeSignature);
      const preferFlats = curPiece.sharpsOrFlats < 0;

      ctx.save();
      ctx.scale(dpr, dpr);

      // 1. Background canvas fill
      ctx.fillStyle = isDark ? '#0B0E14' : '#F3F5F8';
      ctx.fillRect(0, 0, width, height);

      // Helper to resolve exact pixel X & width for any MIDI note
      const getGeom = (midi: number): KeyGeometry | null => {
        const entry = keyIndicesRef.current.get(midi);
        if (!entry) return null;
        if (!entry.isBlack) {
          return { midi, x: entry.whiteIndex * whiteW, w: whiteW, isBlack: false };
        }
        return { midi, x: entry.whiteIndex * whiteW - blackW / 2, w: blackW, isBlack: true };
      };

      // 2. Vertical piano lane columns & octave separators
      let wIdx = 0;
      for (let m = sMidi; m <= eMidi; m++) {
        if (!isBlackKey(m)) {
          const x = wIdx * whiteW;
          const pc = ((m % 12) + 12) % 12;
          const isC = pc === 0;
          const isF = pc === 5;

          // Subtle alternating lane tint
          if (pc === 0 || pc === 4 || pc === 7) {
            ctx.fillStyle = isDark ? 'rgba(255,255,255,0.015)' : 'rgba(15,23,42,0.015)';
            ctx.fillRect(x, 0, whiteW, hitLineY);
          }

          ctx.strokeStyle = isC
            ? isDark
              ? 'rgba(148,163,184,0.22)'
              : 'rgba(100,116,139,0.28)'
            : isF
              ? isDark
                ? 'rgba(148,163,184,0.12)'
                : 'rgba(100,116,139,0.16)'
              : isDark
                ? 'rgba(148,163,184,0.06)'
                : 'rgba(100,116,139,0.09)';
          ctx.lineWidth = isC ? 1.2 : 1;
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, hitLineY);
          ctx.stroke();

          wIdx++;
        } else {
          // Subtle shaded track for black keys
          const geom = getGeom(m);
          if (geom) {
            ctx.fillStyle = isDark ? 'rgba(0,0,0,0.28)' : 'rgba(15,23,42,0.045)';
            ctx.fillRect(geom.x, 0, geom.w, hitLineY);
          }
        }
      }

      // 3. Active key vertical light beams (fast translucent fill without per-frame gradient allocation)
      if (activeNotes.size > 0) {
        ctx.fillStyle = isDark ? 'rgba(59,130,246,0.2)' : 'rgba(37,99,235,0.14)';
        activeNotes.forEach((midi) => {
          if (midi < sMidi || midi > eMidi) return;
          const geom = getGeom(midi);
          if (!geom) return;
          ctx.fillRect(geom.x, 0, geom.w, hitLineY);
        });
      }

      // 4. Horizontal beat & measure grid lines
      const firstBeatGrid = Math.max(0, Math.floor(beat));
      const lastBeatGrid = Math.ceil(beat + windowBeats + 1);
      for (let b = firstBeatGrid; b <= lastBeatGrid; b++) {
        const y = hitLineY - (b - beat) * pxPerBeat;
        if (y < -4 || y > hitLineY + 2) continue;
        const isBar = Math.abs(b % beatsPerMeasure) < 0.001;
        ctx.strokeStyle = isBar
          ? isDark
            ? 'rgba(148,163,184,0.24)'
            : 'rgba(71,85,105,0.24)'
          : isDark
            ? 'rgba(148,163,184,0.08)'
            : 'rgba(100,116,139,0.10)';
        ctx.lineWidth = isBar ? 1.2 : 1;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();

        if (isBar && y > 14 && y < hitLineY - 10) {
          const barNum = Math.round(b / beatsPerMeasure) + 1;
          ctx.fillStyle = isDark ? 'rgba(148,163,184,0.55)' : 'rgba(71,85,105,0.65)';
          ctx.font = '500 10px "IBM Plex Mono", monospace';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'bottom';
          ctx.fillText(`Bar ${barNum}`, 8, y - 3);
        }
      }

      // 5. Falling note bars
      for (const note of curPiece.notes) {
        if (note.midi < sMidi || note.midi > eMidi) continue;
        const noteEnd = note.startBeat + note.durationBeats;
        if (noteEnd < beat - 0.35 || note.startBeat > beat + windowBeats + 0.25) continue;

        const geom = getGeom(note.midi);
        if (!geom) continue;

        const isHandActive = hFilter === 'both' || hFilter === note.hand;
        const bottomY = hitLineY - (note.startBeat - beat) * pxPerBeat;
        const rawH = Math.max(14, note.durationBeats * pxPerBeat - 3);
        const topY = bottomY - rawH;
        const drawTop = Math.max(-8, topY);
        const drawBottom = Math.min(hitLineY, bottomY);
        const drawH = drawBottom - drawTop;
        if (drawH <= 1) continue;

        const padX = geom.isBlack ? 1 : Math.max(1.5, geom.w * 0.08);
        const barX = geom.x + padX;
        const barW = Math.max(6, geom.w - padX * 2);

        const judgment = jMap[note.id] || 'pending';
        const isTouchingHitLine = note.startBeat <= beat + 0.08 && noteEnd >= beat - 0.05;
        const isUpcomingTarget = Math.abs(note.startBeat - beat) < 0.14 && judgment === 'pending';

        // Synthesia-inspired distinct RH (Blue) vs LH (Teal/Emerald) palette + Black-Key shade
        let mainColor: string;
        let topHighlight: string;
        let borderColor: string;
        let textColor = '#FFFFFF';

        if (!isHandActive) {
          mainColor = isDark ? 'rgba(71,85,105,0.45)' : 'rgba(148,163,184,0.45)';
          topHighlight = isDark ? 'rgba(100,116,139,0.5)' : 'rgba(148,163,184,0.6)';
          borderColor = 'transparent';
          textColor = isDark ? '#94A3B8' : '#475569';
        } else if (judgment === 'perfect') {
          mainColor = '#059669';
          topHighlight = '#34D399';
          borderColor = '#047857';
        } else if (judgment === 'early' || judgment === 'late') {
          mainColor = '#D97706';
          topHighlight = '#FBBF24';
          borderColor = '#B45309';
        } else if (judgment === 'miss') {
          mainColor = '#E11D48';
          topHighlight = '#FB7185';
          borderColor = '#BE123C';
        } else if (note.hand === 'right') {
          mainColor = geom.isBlack ? '#1D4ED8' : '#2563EB';
          topHighlight = geom.isBlack ? '#60A5FA' : '#93C5FD';
          borderColor = '#1E40AF';
        } else {
          // Left Hand: distinct Teal/Emerald voice
          mainColor = geom.isBlack ? '#0F766E' : '#0D9488';
          topHighlight = geom.isBlack ? '#2DD4BF' : '#5EEAD4';
          borderColor = '#115E59';
        }

        // Fast halo outline when note hits the keyboard seam (zero shadowBlur CPU cost)
        if (isHandActive && (isTouchingHitLine || isUpcomingTarget)) {
          ctx.fillStyle =
            judgment === 'perfect'
              ? 'rgba(16,185,129,0.28)'
              : note.hand === 'right'
                ? 'rgba(59,130,246,0.28)'
                : 'rgba(20,184,166,0.28)';
          drawRoundedRect(ctx, barX - 2, drawTop - 2, barW + 4, drawH + 4, 7);
          ctx.fill();
        }

        ctx.fillStyle = mainColor;
        drawRoundedRect(ctx, barX, drawTop, barW, drawH, 5);
        ctx.fill();

        // Crisp border & bright bottom/top edge sheen
        if (borderColor !== 'transparent') {
          ctx.strokeStyle = borderColor;
          ctx.lineWidth = 1;
          drawRoundedRect(ctx, barX, drawTop, barW, drawH, 5);
          ctx.stroke();

          if (drawH >= 10) {
            ctx.fillStyle = topHighlight;
            ctx.fillRect(barX + 2, drawTop + 1.5, Math.max(2, barW - 4), 2);
          }
        }

        // Hit flare directly at keyboard seam
        if (isHandActive && isTouchingHitLine) {
          ctx.fillStyle = topHighlight;
          ctx.beginPath();
          ctx.ellipse(barX + barW / 2, hitLineY, barW * 0.6, 3.5, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        // Note label & finger number inside falling bar
        if (isHandActive && (showNames || (showFing && note.finger)) && drawH >= 14 && barW >= 16) {
          const parts: string[] = [];
          if (showNames) parts.push(midiToNoteName(note.midi, note.preferFlats ?? preferFlats));
          if (showFing && note.finger) parts.push(`${note.finger}`);
          const label = drawH >= 26 && parts.length === 2 ? parts[0] : parts.join('·');

          ctx.fillStyle = textColor;
          ctx.font = '600 10px "IBM Plex Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillText(label, barX + barW / 2, drawBottom - 3, barW - 4);

          if (drawH >= 32 && showFing && note.finger && showNames) {
            ctx.font = '500 9px "IBM Plex Mono", monospace';
            ctx.globalAlpha = 0.85;
            ctx.fillText(`f${note.finger}`, barX + barW / 2, drawBottom - 14, barW - 4);
            ctx.globalAlpha = 1;
          }
        }
      }

      // 6. Crisp Hit Seam Line at bottom above keys
      ctx.fillStyle = isDark ? '#1E293B' : '#CBD5E1';
      ctx.fillRect(0, hitLineY, width, 4);
      ctx.fillStyle = isDark ? 'rgba(59,130,246,0.7)' : 'rgba(37,99,235,0.75)';
      ctx.fillRect(0, hitLineY, width, 1.5);

      ctx.restore();
      if (needsAnotherFrame) {
        rafId = requestAnimationFrame(render);
      }
    };

    const scheduleRender = () => {
      if (!rafId) {
        rafId = requestAnimationFrame(render);
      }
    };
    const renderNow = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      render();
    };
    scheduleRenderRef.current = scheduleRender;
    renderNowRef.current = renderNow;

    const resize = () => {
      if (!container || !canvas) return;
      width = container.clientWidth;
      height = container.clientHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      renderNow();
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    const themeObserver = new MutationObserver(() => {
      scheduleRender();
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });

    return () => {
      scheduleRenderRef.current = () => {};
      renderNowRef.current = () => {};
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      themeObserver.disconnect();
    };
  }, []);

  return (
    <div
      data-musical-surface="true"
      className="relative w-full rounded-t-2xl border border-b-0 border-[#E4E7EC] dark:border-[#222938] bg-[#E5E7EB] dark:bg-[#0B0E14] px-1.5 sm:px-2 pt-1.5 sm:pt-2 overflow-hidden"
    >
      {/* Unobtrusive RH / LH Color Legend inside top-right corner */}
      <div className="pointer-events-none absolute top-3 right-3.5 z-10 flex items-center gap-3 rounded-md bg-white/80 dark:bg-[#0B0E14]/80 backdrop-blur-xs px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 border border-[#E4E7EC]/70 dark:border-[#222938]/80">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-blue-600" aria-hidden="true" />
          Right Hand
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-teal-600" aria-hidden="true" />
          Left Hand
        </span>
      </div>

      <div ref={containerRef} className="relative w-full h-[250px] sm:h-[300px] lg:h-[340px]">
        <canvas ref={canvasRef} className="block w-full h-full rounded-t-lg" />
      </div>
    </div>
  );
});
