import React from 'react';
import type { RhythmSymbolKind } from '../learning/exercise/exerciseTypes';
import type { StructuredRhythmEvent } from '../learning/exercise/musicalContracts';
import {
  RHYTHM_SYMBOL_METADATA,
  formatRhythmEventAccessibleLabel,
} from '../learning/exercise/rhythmNotation';

export interface RhythmNotationViewProps {
  timeSignature: [number, number];
  beatsPerMeasure: number;
  events: readonly StructuredRhythmEvent[];
  activeBeat?: number | null;
  highlightedEventIndex?: number;
  missingEventIndex?: number;
  isSolved?: boolean;
  showLabels?: boolean;
  showBeatCounts?: boolean;
  compact?: boolean;
  ariaLabel?: string;
}

function formatBeatCountMarker(
  ev: StructuredRhythmEvent,
  timeSignature: [number, number]
): string {
  const [num, den] = timeSignature;
  if (den === 8 && (num === 6 || num === 3)) {
    const eighthPos = ev.beatInMeasure * 2;
    const rounded = Math.round(eighthPos);
    if (Math.abs(eighthPos - rounded) < 0.05) {
      return String(rounded + 1);
    }
    return `${Math.floor(eighthPos) + 1}&`;
  }

  const wholeBeat = Math.floor(ev.beatInMeasure + 1e-6) + 1;
  const frac = ev.beatInMeasure - Math.floor(ev.beatInMeasure + 1e-6);
  if (frac < 0.1) return String(wholeBeat);
  if (Math.abs(frac - 0.25) < 0.05) return 'e';
  if (Math.abs(frac - 0.5) < 0.05) return '&';
  if (Math.abs(frac - 0.75) < 0.05) return 'a';
  return String(Math.round((ev.beatInMeasure + 1) * 100) / 100);
}

function renderRestGlyph(params: {
  symbol: RhythmSymbolKind;
  x: number;
  staffY: number;
  compact: boolean;
}) {
  const { symbol, x, staffY, compact } = params;
  const s = compact ? 0.78 : 1;

  if (symbol === 'whole-rest') {
    // Hangs down from a horizontal bar / line
    return (
      <g>
        <line
          x1={x - 9 * s}
          y1={staffY - 2 * s}
          x2={x + 9 * s}
          y2={staffY - 2 * s}
          stroke="currentColor"
          strokeWidth={1.6 * s}
        />
        <rect
          x={x - 6 * s}
          y={staffY - 2 * s}
          width={12 * s}
          height={5.5 * s}
          fill="currentColor"
          rx={0.5}
        />
      </g>
    );
  }

  if (symbol === 'half-rest') {
    // Sits on top of the line
    return (
      <g>
        <line
          x1={x - 9 * s}
          y1={staffY}
          x2={x + 9 * s}
          y2={staffY}
          stroke="currentColor"
          strokeWidth={1.6 * s}
        />
        <rect
          x={x - 6 * s}
          y={staffY - 5.5 * s}
          width={12 * s}
          height={5.5 * s}
          fill="currentColor"
          rx={0.5}
        />
      </g>
    );
  }

  if (symbol === 'quarter-rest') {
    // Conventional calligraphic quarter-rest silhouette centered at (x, staffY)
    return (
      <path
        d={`M ${x - 2.2 * s} ${staffY - 12 * s}
           L ${x + 3.8 * s} ${staffY - 5.5 * s}
           L ${x - 2.4 * s} ${staffY - 0.5 * s}
           L ${x + 3.4 * s} ${staffY + 5 * s}
           C ${x - 1.5 * s} ${staffY + 5.8 * s}, ${x - 4.2 * s} ${staffY + 9.2 * s}, ${x + 1.2 * s} ${staffY + 12.2 * s}`}
        fill="none"
        stroke="currentColor"
        strokeWidth={2.4 * s}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  }

  if (symbol === 'eighth-rest') {
    return (
      <g>
        <circle cx={x - 2.6 * s} cy={staffY - 5.2 * s} r={2.3 * s} fill="currentColor" />
        <path
          d={`M ${x - 1.5 * s} ${staffY - 4.5 * s} Q ${x + 2.5 * s} ${staffY - 3.5 * s}, ${x + 4.4 * s} ${staffY - 7.5 * s} L ${x - 1.2 * s} ${staffY + 9 * s}`}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.9 * s}
          strokeLinecap="round"
        />
      </g>
    );
  }

  // sixteenth-rest
  return (
    <g>
      <circle cx={x - 2.2 * s} cy={staffY - 7.5 * s} r={2.1 * s} fill="currentColor" />
      <circle cx={x - 3.6 * s} cy={staffY - 1.5 * s} r={2.1 * s} fill="currentColor" />
      <path
        d={`M ${x - 1 * s} ${staffY - 6.8 * s} Q ${x + 2.6 * s} ${staffY - 5.8 * s}, ${x + 4.6 * s} ${staffY - 9.4 * s} L ${x - 1.8 * s} ${staffY + 10.5 * s}
           M ${x - 2.4 * s} ${staffY - 0.8 * s} Q ${x + 1.2 * s} ${staffY + 0.2 * s}, ${x + 3.1 * s} ${staffY - 3.2 * s}`}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8 * s}
        strokeLinecap="round"
      />
    </g>
  );
}

function renderFlagPaths(params: {
  flags: 0 | 1 | 2;
  stemX: number;
  stemTopY: number;
  compact: boolean;
}) {
  const { flags, stemX, stemTopY, compact } = params;
  if (flags === 0) return null;
  const s = compact ? 0.78 : 1;
  return (
    <g>
      <path
        d={`M ${stemX} ${stemTopY} C ${stemX + 7 * s} ${stemTopY + 3 * s}, ${stemX + 10 * s} ${stemTopY + 9 * s}, ${stemX + 6 * s} ${stemTopY + 16 * s}`}
        fill="none"
        stroke="currentColor"
        strokeWidth={2.1 * s}
        strokeLinecap="round"
      />
      {flags === 2 && (
        <path
          d={`M ${stemX} ${stemTopY + 6.5 * s} C ${stemX + 7 * s} ${stemTopY + 9.5 * s}, ${stemX + 10 * s} ${stemTopY + 15.5 * s}, ${stemX + 6 * s} ${stemTopY + 22.5 * s}`}
          fill="none"
          stroke="currentColor"
          strokeWidth={2.1 * s}
          strokeLinecap="round"
        />
      )}
    </g>
  );
}

export const RhythmSymbolGlyph: React.FC<{
  symbol: RhythmSymbolKind;
  className?: string;
}> = ({ symbol, className = '' }) => {
  const meta = RHYTHM_SYMBOL_METADATA[symbol];
  const staffY = 34;
  const cx = 20;
  const stemX = cx + 5.2;
  const stemTopY = staffY - 22;

  return (
    <svg
      viewBox="0 0 44 46"
      className={`w-10 h-10 shrink-0 text-slate-900 dark:text-slate-100 ${className}`}
      role="img"
      aria-label={meta.accessibleText}
    >
      <title>{meta.accessibleText}</title>
      <line
        x1={4}
        y1={staffY}
        x2={40}
        y2={staffY}
        stroke="currentColor"
        strokeOpacity={0.28}
        strokeWidth={1.2}
      />
      {meta.isRest ? (
        renderRestGlyph({ symbol, x: cx, staffY, compact: true })
      ) : (
        <g>
          {symbol === 'whole' ? (
            <ellipse
              cx={cx}
              cy={staffY}
              rx={6.8}
              ry={4.6}
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
            />
          ) : (
            <>
              <ellipse
                cx={cx}
                cy={staffY}
                rx={5.3}
                ry={3.8}
                transform={`rotate(-18 ${cx} ${staffY})`}
                fill={symbol === 'half' || symbol === 'dotted-half' ? 'none' : 'currentColor'}
                stroke="currentColor"
                strokeWidth={symbol === 'half' || symbol === 'dotted-half' ? 1.9 : 1}
              />
              <line
                x1={stemX}
                y1={staffY - 1}
                x2={stemX}
                y2={stemTopY}
                stroke="currentColor"
                strokeWidth={1.7}
                strokeLinecap="round"
              />
              {renderFlagPaths({ flags: meta.flags, stemX, stemTopY, compact: true })}
            </>
          )}
          {meta.dotted && <circle cx={cx + 10.5} cy={staffY - 3.5} r={2} fill="currentColor" />}
        </g>
      )}
    </svg>
  );
};

export const RhythmNotationView: React.FC<RhythmNotationViewProps> = ({
  timeSignature,
  beatsPerMeasure,
  events,
  activeBeat = null,
  highlightedEventIndex,
  missingEventIndex,
  isSolved = false,
  showLabels = false,
  showBeatCounts = true,
  compact = false,
  ariaLabel,
}) => {
  const measureCount = Math.max(
    1,
    ...events.map((ev) => ev.measureIndex + 1)
  );

  const headerWidth = compact ? 42 : 66;
  const endPadding = compact ? 10 : 18;
  const beatScale = compact ? 30 : 74;
  const measureWidth = Math.max(compact ? 88 : 176, Math.round(beatsPerMeasure * beatScale));
  const innerPadLeft = compact ? 12 : 24;
  const innerPadRight = compact ? 10 : 18;
  const usableMeasureWidth = measureWidth - innerPadLeft - innerPadRight;

  const totalWidth = headerWidth + measureCount * measureWidth + endPadding;
  const staffY = compact ? 38 : 66;
  const stemHeight = compact ? 22 : 34;
  const stemTopY = staffY - stemHeight;
  const noteRx = compact ? 4.4 : 6.2;
  const noteRy = compact ? 3.2 : 4.4;
  const stemOffset = compact ? 3.9 : 5.4;

  const totalHeight = compact
    ? 64
    : showLabels && showBeatCounts
      ? 130
      : showLabels || showBeatCounts
        ? 112
        : 96;

  // Compute X coordinate for every event
  const eventPositions = events.map((ev) => {
    const measureStartX = headerWidth + ev.measureIndex * measureWidth;
    const x =
      measureStartX +
      innerPadLeft +
      (ev.beatInMeasure / Math.max(0.5, beatsPerMeasure)) * usableMeasureWidth +
      Math.min(10, (ev.durationBeats / Math.max(0.5, beatsPerMeasure)) * usableMeasureWidth * 0.08);
    return {
      x,
      measureStartX,
      stemX: x + stemOffset,
    };
  });

  // Collect beam groups in order
  const beamGroupRuns: Array<{
    groupId: string;
    indices: number[];
  }> = [];
  let cursor = 0;
  while (cursor < events.length) {
    const gid = events[cursor].beamGroupId;
    if (!gid) {
      cursor++;
      continue;
    }
    const indices: number[] = [cursor];
    let next = cursor + 1;
    while (next < events.length && events[next].beamGroupId === gid) {
      indices.push(next);
      next++;
    }
    if (indices.length >= 2) {
      beamGroupRuns.push({ groupId: gid, indices });
    }
    cursor = next;
  }

  // Compute playhead X when activeBeat is within pattern
  let playheadX: number | null = null;
  if (activeBeat !== null && activeBeat !== undefined && activeBeat >= 0) {
    const totalPatternBeats = measureCount * beatsPerMeasure;
    if (activeBeat <= totalPatternBeats) {
      const mIdx = Math.min(measureCount - 1, Math.floor(activeBeat / beatsPerMeasure));
      const beatInM = activeBeat - mIdx * beatsPerMeasure;
      playheadX =
        headerWidth +
        mIdx * measureWidth +
        innerPadLeft +
        (beatInM / Math.max(0.5, beatsPerMeasure)) * usableMeasureWidth;
    }
  }

  const accessibleSummary =
    ariaLabel ??
    `${timeSignature.join('/')} rhythm notation across ${measureCount} ${measureCount === 1 ? 'measure' : 'measures'}: ${events
      .map((ev, idx) =>
        idx === missingEventIndex && !isSolved
          ? `Measure ${ev.measureIndex + 1}, missing rhythmic value`
          : formatRhythmEventAccessibleLabel(ev, beatsPerMeasure)
      )
      .join('; ')}`;

  const innerContent = (
    <svg
      data-musical-surface="true"
      viewBox={`0 0 ${totalWidth} ${totalHeight}`}
      className={
        compact
          ? 'w-full h-14 text-slate-900 dark:text-slate-100'
          : 'w-full min-w-[340px] h-auto text-slate-900 dark:text-slate-100'
      }
      role="img"
      aria-label={accessibleSummary}
    >
      <title>{accessibleSummary}</title>

      {/* Main Rhythm Line */}
      <line
        x1={10}
        y1={staffY}
        x2={totalWidth - endPadding}
        y2={staffY}
        stroke="currentColor"
        strokeOpacity={0.35}
        strokeWidth={compact ? 1.2 : 1.5}
      />

      {/* Neutral Rhythm Clef (two vertical bars) */}
      <rect
        x={compact ? 10 : 16}
        y={staffY - (compact ? 8 : 11)}
        width={compact ? 2.4 : 3.2}
        height={compact ? 16 : 22}
        fill="currentColor"
        rx={0.6}
      />
      <rect
        x={compact ? 15 : 23}
        y={staffY - (compact ? 8 : 11)}
        width={compact ? 2.4 : 3.2}
        height={compact ? 16 : 22}
        fill="currentColor"
        rx={0.6}
      />

      {/* Time Signature */}
      <text
        x={compact ? 29 : 44}
        y={staffY - (compact ? 2 : 3)}
        textAnchor="middle"
        fontSize={compact ? 12 : 18}
        fontWeight={700}
        fill="currentColor"
        style={{ fontFamily: 'ui-serif, Georgia, Cambria, serif' }}
      >
        {timeSignature[0]}
      </text>
      <text
        x={compact ? 29 : 44}
        y={staffY + (compact ? 11 : 16)}
        textAnchor="middle"
        fontSize={compact ? 12 : 18}
        fontWeight={700}
        fill="currentColor"
        style={{ fontFamily: 'ui-serif, Georgia, Cambria, serif' }}
      >
        {timeSignature[1]}
      </text>

      {/* Measure Barlines & Measure Numbers */}
      {Array.from({ length: measureCount }, (_, m) => {
        const startX = headerWidth + m * measureWidth;
        const endX = startX + measureWidth;
        const isLast = m === measureCount - 1;
        return (
          <g key={`bar-${m}`}>
            {m === 0 && (
              <line
                x1={startX}
                y1={staffY - (compact ? 12 : 18)}
                x2={startX}
                y2={staffY + (compact ? 12 : 18)}
                stroke="currentColor"
                strokeOpacity={0.5}
                strokeWidth={1.3}
              />
            )}
            {!compact && (
              <text
                x={startX + 4}
                y={16}
                fontSize={10}
                fontWeight={600}
                fill="currentColor"
                fillOpacity={0.5}
              >
                {m + 1}
              </text>
            )}
            {isLast ? (
              <>
                <line
                  x1={endX - 5}
                  y1={staffY - (compact ? 12 : 18)}
                  x2={endX - 5}
                  y2={staffY + (compact ? 12 : 18)}
                  stroke="currentColor"
                  strokeOpacity={0.7}
                  strokeWidth={1.3}
                />
                <line
                  x1={endX}
                  y1={staffY - (compact ? 12 : 18)}
                  x2={endX}
                  y2={staffY + (compact ? 12 : 18)}
                  stroke="currentColor"
                  strokeOpacity={0.85}
                  strokeWidth={3.2}
                />
              </>
            ) : (
              <line
                x1={endX}
                y1={staffY - (compact ? 12 : 18)}
                x2={endX}
                y2={staffY + (compact ? 12 : 18)}
                stroke="currentColor"
                strokeOpacity={0.65}
                strokeWidth={1.4}
              />
            )}
          </g>
        );
      })}

      {/* Active Playhead Cursor */}
      {playheadX !== null && !compact && (
        <line
          x1={playheadX}
          y1={14}
          x2={playheadX}
          y2={staffY + 26}
          stroke="#2563EB"
          strokeWidth={2}
          strokeDasharray="3 2"
        />
      )}

      {/* Beams (rendered before stems/noteheads for crisp join) */}
      {beamGroupRuns.map(({ groupId, indices }) => {
        // If one of the notes inside this beam group is currently hidden as a missing slot, skip beaming across it until solved
        const hasHiddenMissing =
          !isSolved &&
          missingEventIndex !== undefined &&
          indices.includes(missingEventIndex);
        if (hasHiddenMissing) return null;

        const firstPos = eventPositions[indices[0]];
        const lastPos = eventPositions[indices[indices.length - 1]];
        const primaryThickness = compact ? 3 : 4.4;
        const secondaryOffsetY = compact ? 5.2 : 7.2;

        // Secondary beam segments for 16th notes
        const secondaryElements: React.ReactNode[] = [];
        for (let k = 0; k < indices.length; k++) {
          const idx = indices[k];
          const ev = events[idx];
          if (RHYTHM_SYMBOL_METADATA[ev.symbol].flags < 2) continue;

          const nextIdx = k + 1 < indices.length ? indices[k + 1] : null;
          const prevIdx = k > 0 ? indices[k - 1] : null;
          const nextIs16th =
            nextIdx !== null && RHYTHM_SYMBOL_METADATA[events[nextIdx].symbol].flags >= 2;
          const prevIs16th =
            prevIdx !== null && RHYTHM_SYMBOL_METADATA[events[prevIdx].symbol].flags >= 2;

          if (nextIs16th && nextIdx !== null) {
            secondaryElements.push(
              <line
                key={`${groupId}-sec-${idx}`}
                x1={eventPositions[idx].stemX}
                y1={stemTopY + secondaryOffsetY}
                x2={eventPositions[nextIdx].stemX}
                y2={stemTopY + secondaryOffsetY}
                stroke="currentColor"
                strokeWidth={primaryThickness * 0.85}
                strokeLinecap="butt"
              />
            );
          } else if (!prevIs16th) {
            // Isolated 16th inside a mixed group (e.g. dotted-eighth + sixteenth): partial inward beamlet
            const stubLen = compact ? 6 : 9;
            const dir = k === 0 ? 1 : -1;
            secondaryElements.push(
              <line
                key={`${groupId}-stub-${idx}`}
                x1={eventPositions[idx].stemX}
                y1={stemTopY + secondaryOffsetY}
                x2={eventPositions[idx].stemX + dir * stubLen}
                y2={stemTopY + secondaryOffsetY}
                stroke="currentColor"
                strokeWidth={primaryThickness * 0.85}
                strokeLinecap="butt"
              />
            );
          }
        }

        return (
          <g key={groupId}>
            <line
              x1={firstPos.stemX - 0.8}
              y1={stemTopY}
              x2={lastPos.stemX + 0.8}
              y2={stemTopY}
              stroke="currentColor"
              strokeWidth={primaryThickness}
              strokeLinecap="butt"
            />
            {secondaryElements}
          </g>
        );
      })}

      {/* Individual Rhythm Events (Notes, Rests, Missing Slots, Highlights, Ties, Labels) */}
      {events.map((ev, idx) => {
        const pos = eventPositions[idx];
        const meta = RHYTHM_SYMBOL_METADATA[ev.symbol];
        const isMissing = missingEventIndex === idx && !isSolved;
        const isHighlighted = highlightedEventIndex === idx;
        const isCurrentlyActive =
          !compact &&
          activeBeat !== null &&
          activeBeat !== undefined &&
          activeBeat >= ev.onsetBeat &&
          activeBeat < ev.onsetBeat + ev.durationBeats;

        const isHiddenInBrokenBeam =
          !isSolved &&
          missingEventIndex !== undefined &&
          ev.beamGroupId !== undefined &&
          events[missingEventIndex]?.beamGroupId === ev.beamGroupId;
        const isBeamed = Boolean(ev.beamGroupId) && !isHiddenInBrokenBeam;

        const accessible = isMissing
          ? `Measure ${ev.measureIndex + 1}, missing rhythmic value`
          : formatRhythmEventAccessibleLabel(ev, beatsPerMeasure);

        return (
          <g key={`ev-${idx}-${ev.onsetBeat}`}>
            <title>{accessible}</title>

            {/* Focus / Target Highlight Frame (shape + color) */}
            {(isHighlighted || isCurrentlyActive) && !compact && (
              <g>
                <rect
                  x={pos.x - 14}
                  y={stemTopY - 8}
                  width={28}
                  height={stemHeight + 24}
                  rx={6}
                  fill={isCurrentlyActive ? '#2563EB' : '#D97706'}
                  fillOpacity={0.12}
                  stroke={isCurrentlyActive ? '#2563EB' : '#D97706'}
                  strokeWidth={1.8}
                  strokeDasharray={isHighlighted ? '4 2' : undefined}
                />
                {isHighlighted && (
                  <polygon
                    points={`${pos.x - 4},${stemTopY - 14} ${pos.x + 4},${stemTopY - 14} ${pos.x},${stemTopY - 9}`}
                    fill="#D97706"
                  />
                )}
              </g>
            )}

            {isMissing ? (
              <g>
                <rect
                  x={pos.x - 13}
                  y={staffY - 15}
                  width={26}
                  height={30}
                  rx={6}
                  fill="#2563EB"
                  fillOpacity={0.08}
                  stroke="#2563EB"
                  strokeWidth={1.8}
                  strokeDasharray="4 3"
                />
                <text
                  x={pos.x}
                  y={staffY + 5}
                  textAnchor="middle"
                  fontSize={15}
                  fontWeight={700}
                  fill="#2563EB"
                >
                  ?
                </text>
              </g>
            ) : ev.isRest ? (
              renderRestGlyph({ symbol: ev.symbol, x: pos.x, staffY, compact })
            ) : (
              <g>
                {ev.symbol === 'whole' ? (
                  <ellipse
                    cx={pos.x}
                    cy={staffY}
                    rx={noteRx * 1.25}
                    ry={noteRy * 1.1}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={compact ? 1.8 : 2.3}
                  />
                ) : (
                  <>
                    <ellipse
                      cx={pos.x}
                      cy={staffY}
                      rx={noteRx}
                      ry={noteRy}
                      transform={`rotate(-18 ${pos.x} ${staffY})`}
                      fill={
                        ev.symbol === 'half' || ev.symbol === 'dotted-half'
                          ? 'none'
                          : 'currentColor'
                      }
                      stroke="currentColor"
                      strokeWidth={
                        ev.symbol === 'half' || ev.symbol === 'dotted-half'
                          ? compact
                            ? 1.7
                            : 2.2
                          : 1
                      }
                    />
                    <line
                      x1={pos.stemX}
                      y1={staffY - 1}
                      x2={pos.stemX}
                      y2={stemTopY}
                      stroke="currentColor"
                      strokeWidth={compact ? 1.4 : 1.8}
                      strokeLinecap="round"
                    />
                    {!isBeamed &&
                      renderFlagPaths({
                        flags: meta.flags,
                        stemX: pos.stemX,
                        stemTopY,
                        compact,
                      })}
                  </>
                )}

                {ev.dotted && (
                  <circle
                    cx={pos.x + (compact ? 8 : 11.5)}
                    cy={staffY - (compact ? 3.2 : 4.2)}
                    r={compact ? 1.8 : 2.5}
                    fill="currentColor"
                  />
                )}
              </g>
            )}

            {/* Tie Slur to Next Note */}
            {ev.tiedToNext && idx + 1 < events.length && !isMissing && (
              <path
                d={`M ${pos.x + 2} ${staffY + (compact ? 7 : 10)}
                   Q ${(pos.x + eventPositions[idx + 1].x) / 2} ${staffY + (compact ? 17 : 24)}
                   ${eventPositions[idx + 1].x - 2} ${staffY + (compact ? 7 : 10)}`}
                fill="none"
                stroke="currentColor"
                strokeWidth={compact ? 1.3 : 1.7}
                strokeLinecap="round"
              />
            )}

            {/* Beginner Beat Count Scaffolding */}
            {!compact && showBeatCounts && (
              <text
                x={pos.x}
                y={staffY + 28}
                textAnchor="middle"
                fontSize={11}
                fontWeight={600}
                fill="currentColor"
                fillOpacity={0.72}
                style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
              >
                {formatBeatCountMarker(ev, timeSignature)}
              </text>
            )}

            {/* Beginner Note / Rest Label Scaffolding */}
            {!compact && showLabels && (
              <text
                x={pos.x}
                y={showBeatCounts ? staffY + 46 : staffY + 30}
                textAnchor="middle"
                fontSize={9.5}
                fontWeight={500}
                fill="currentColor"
                fillOpacity={0.62}
              >
                {isMissing
                  ? '[ ? ]'
                  : meta.symbol
                      .replace('dotted-', 'Dot.')
                      .replace('-rest', ' R')
                      .replace('quarter', 'Qtr')
                      .replace('eighth', '8th')
                      .replace('sixteenth', '16th')
                      .replace('whole', 'Whole')
                      .replace('half', 'Half')}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );

  if (compact) {
    return innerContent;
  }

  return (
    <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50/70 dark:bg-[#0B0E14] px-3 py-2.5 overflow-x-auto">
      {innerContent}
    </div>
  );
};
