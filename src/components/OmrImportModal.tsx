import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FileImage,
  Play,
  Plus,
  RefreshCw,
  Save,
  ScanLine,
  Trash2,
  X,
} from 'lucide-react';
import { pianoSynth } from '../audio/pianoSynth';
import { type ActiveLocaleCode, getCatalog } from '../i18n';
import {
  OMR_ENGINE_BENCHMARKS,
  OMR_KEY_SIGNATURES,
  addOmrEvent,
  createSyntheticOmrStaffImage,
  deleteOmrEvent,
  inspectOmrInput,
  makeBbox,
  mergeReRecognizedRegion,
  omrEventsToMusicXml,
  omrEventsToPiece,
  recognizeStaffEvents,
  recomputeOmrEventsForKeySignature,
  rgbaToGrayscale,
  runOmrRecognition,
  updateOmrEvent,
  type OmrAccidental,
  type OmrClef,
  type OmrGrayImage,
  type OmrLayoutMode,
  type OmrPageInspection,
  type OmrRecognitionResult,
  type OmrRecognizedEvent,
} from '../omr';
import type { Piece } from '../types/music';
import { downloadTextBlob } from '../utils/downloadBackup';
import { midiToNoteName } from '../utils/musicTheory';

interface OmrImportModalProps {
  onClose: () => void;
  onSavePiece: (piece: Piece) => void;
  locale?: ActiveLocaleCode;
}

function formatTpl(tpl: string, vars: Record<string, string | number>): string {
  return Object.entries(vars).reduce(
    (acc, [key, value]) => acc.replaceAll(`{${key}}`, String(value)),
    tpl
  );
}

function grayImageToDataUrl(img: OmrGrayImage): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const imageData = ctx.createImageData(img.width, img.height);
  for (let i = 0; i < img.data.length; i++) {
    const v = img.data[i];
    imageData.data[i * 4] = v;
    imageData.data[i * 4 + 1] = v;
    imageData.data[i * 4 + 2] = v;
    imageData.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(imageData, 0, 0);
  return canvas.toDataURL('image/png');
}

async function decodeImageFileToGray(
  file: File,
  decodeError: string,
  canvasUnavailable: string
): Promise<OmrGrayImage> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(decodeError));
      el.src = url;
    });
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error(canvasUnavailable);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const rgba = ctx.getImageData(0, 0, width, height).data;
    return rgbaToGrayscale(rgba, width, height);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const OmrImportModal: React.FC<OmrImportModalProps> = ({
  onClose,
  onSavePiece,
  locale = 'en',
}) => {
  const t = getCatalog(locale).omr;

  const [title, setTitle] = useState(t.defaultScoreTitle);
  const [layoutMode, setLayoutMode] = useState<OmrLayoutMode>('auto');
  const [clefOverride, setClefOverride] = useState<OmrClef>('treble');
  const [keySignatureFifths, setKeySignatureFifths] = useState<number>(0);
  const [inspection, setInspection] = useState<OmrPageInspection | null>(null);
  const [grayImage, setGrayImage] = useState<OmrGrayImage | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [result, setResult] = useState<OmrRecognitionResult | null>(null);
  const [events, setEvents] = useState<OmrRecognizedEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [regionSlice, setRegionSlice] = useState<'none' | 'left' | 'right'>('none');
  const [showBenchmarks, setShowBenchmarks] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'select' || tag === 'textarea' || target?.isContentEditable) {
        return;
      }
      if (!selectedEventId) return;

      const selected = events.find((ev) => ev.id === selectedEventId);
      if (!selected) return;

      if (e.key === '[' || e.key === ']') {
        e.preventDefault();
        const delta = e.key === ']' ? 0.5 : -0.5;
        const nextDuration = Math.max(0.25, Math.min(8, Math.round((selected.durationBeats + delta) * 4) / 4));
        setEvents((prev) =>
          updateOmrEvent(prev, selected.id, { durationBeats: nextDuration }, keySignatureFifths)
        );
      } else if (e.key === ',' || e.key === '.') {
        e.preventDefault();
        const delta = e.key === '.' ? 1 : -1;
        setEvents((prev) =>
          updateOmrEvent(
            prev,
            selected.id,
            { measure: Math.max(1, selected.measure + delta) },
            keySignatureFifths
          )
        );
      } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && selected.kind === 'note') {
        e.preventDefault();
        const delta = e.key === 'ArrowUp' ? 1 : -1;
        setEvents((prev) =>
          updateOmrEvent(
            prev,
            selected.id,
            { midi: Math.max(21, Math.min(108, (selected.midi ?? 60) + delta)) },
            keySignatureFifths
          )
        );
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        setEvents((prev) => deleteOmrEvent(prev, selected.id));
        setSelectedEventId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [events, keySignatureFifths, onClose, selectedEventId]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
      pianoSynth.stopAll();
    };
  }, []);

  const activeRegion = useMemo(() => {
    if (!grayImage || regionSlice === 'none') return null;
    const halfW = Math.round(grayImage.width / 2);
    if (regionSlice === 'left') {
      return makeBbox(0, 0, halfW, grayImage.height, grayImage.width, grayImage.height);
    }
    return makeBbox(halfW, 0, grayImage.width - halfW, grayImage.height, grayImage.width, grayImage.height);
  }, [grayImage, regionSlice]);

  const showComplexScoreGuidance =
    Boolean(inspection && inspection.pdfKind !== 'not-pdf') ||
    Boolean(result && result.overallConfidence < 0.72);

  const runOnGray = (
    img: OmrGrayImage,
    insp: OmrPageInspection,
    nextLayout: OmrLayoutMode,
    nextClef: OmrClef,
    nextKeyFifths: number
  ) => {
    const rec = runOmrRecognition(img, insp, {
      layoutMode: nextLayout,
      clefOverride: nextLayout === 'single-bass' ? 'bass' : nextLayout === 'single-treble' ? 'treble' : nextClef,
      keySignatureFifths: nextKeyFifths,
    });
    setGrayImage(img);
    setInspection(rec.inspection);
    setPreviewUrl(grayImageToDataUrl(img));
    setResult(rec);
    setEvents(rec.events);
    setSelectedEventId(rec.events[0]?.id ?? null);
    setStatusMessage(
      formatTpl(t.statusDetected, {
        staves: rec.staves.length,
        events: rec.events.length,
        confidence: Math.round(rec.overallConfidence * 100),
      })
    );
  };

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    setResult(null);
    setEvents([]);
    setGrayImage(null);
    setPreviewUrl('');
    setRegionSlice('none');

    try {
      const buf = await file.arrayBuffer();
      const insp = inspectOmrInput(file.name, buf);
      setInspection(insp);
      setTitle(file.name.replace(/\.[^.]+$/, '') || t.defaultScoreTitle);

      if (!insp.canDecodeInBrowser) {
        setStatusMessage(
          formatTpl(t.statusPdfInspected, {
            format: insp.format.toUpperCase(),
            pages: insp.pageCount,
            pdfKind: insp.pdfKind !== 'not-pdf' ? `, ${insp.pdfKind}` : '',
          })
        );
        return;
      }

      const gray = await decodeImageFileToGray(file, t.decodeError, t.canvasUnavailable);
      runOnGray(gray, insp, layoutMode, clefOverride, keySignatureFifths);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : t.statusErrorGeneric);
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleLoadSampleScan = () => {
    setErrorMessage(null);
    setRegionSlice('none');
    const demoImg = createSyntheticOmrStaffImage({
      midis: [60, 62, 64, 65, 67, 69, 71, 72],
      barlineAfterIndices: [3],
      clef: layoutMode === 'single-bass' ? 'bass' : clefOverride,
    });
    const insp: OmrPageInspection = {
      format: 'png',
      fileName: 'demo-c-major-scan.png',
      sizeBytes: demoImg.data.byteLength,
      pageCount: 1,
      widthPx: demoImg.width,
      heightPx: demoImg.height,
      orientation: 'landscape',
      pdfKind: 'not-pdf',
      estimatedDpi: 150,
      contrastScore: 0.94,
      canDecodeInBrowser: true,
      warnings: [],
      limitations: [t.draftScannerNote],
    };
    setTitle(t.sampleScoreTitle);
    runOnGray(demoImg, insp, layoutMode, clefOverride, keySignatureFifths);
  };

  const handleKeySignatureChange = (nextFifths: number) => {
    setKeySignatureFifths(nextFifths);
    setEvents((prev) => recomputeOmrEventsForKeySignature(prev, nextFifths));
  };

  const handleReRecognizeRegion = () => {
    if (!grayImage || !result || !activeRegion) return;
    const regionEvents = recognizeStaffEvents({
      image: grayImage,
      threshold: result.preprocessing.binaryThreshold,
      staves: result.staves,
      layoutMode,
      clefOverride: layoutMode === 'single-bass' ? 'bass' : layoutMode === 'single-treble' ? 'treble' : clefOverride,
      keySignatureFifths,
      region: activeRegion,
    });
    const merged = mergeReRecognizedRegion(events, regionEvents, activeRegion);
    setEvents(merged);
    setStatusMessage(
      formatTpl(t.statusReRecognized, {
        region: regionSlice === 'left' ? t.regionLeft : t.regionRight,
        count: regionEvents.length,
      })
    );
  };

  const handlePlayFragment = () => {
    if (events.length === 0) return;
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    pianoSynth.stopAll();
    pianoSynth.unlock();

    const tempoMs = 480;
    events.forEach((ev) => {
      if (ev.kind !== 'note' || ev.midi === null) return;
      const startMs = Math.round(ev.startBeat * tempoMs);
      const durMs = Math.max(120, Math.round(ev.durationBeats * tempoMs * 0.85));
      const tOn = window.setTimeout(() => pianoSynth.noteOn(ev.midi!, 84), startMs);
      const tOff = window.setTimeout(() => pianoSynth.noteOff(ev.midi!), startMs + durMs);
      timersRef.current.push(tOn, tOff);
    });
  };

  const handleExportMusicXml = () => {
    if (events.length === 0) return;
    const xml = omrEventsToMusicXml(events, { title, keySignatureFifths });
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'omr-score';
    const file = `${slug}.musicxml`;
    downloadTextBlob(file, xml, 'application/vnd.recordare.musicxml+xml');
    setStatusMessage(formatTpl(t.statusExported, { file }));
  };

  const handleSaveToLibrary = () => {
    if (events.length === 0) return;
    const piece = omrEventsToPiece(events, { title, keySignatureFifths });
    onSavePiece(piece);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.dialogAriaLabel}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-3 sm:p-5"
    >
      <div className="w-full max-w-6xl max-h-[92vh] overflow-hidden flex flex-col rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#111722] shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <ScanLine className="w-5 h-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              {t.title}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeAriaLabel}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Controls bar */}
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <input
              ref={fileInputRef}
              type="file"
              accept=".png,.jpg,.jpeg,.tif,.tiff,.pdf"
              className="hidden"
              onChange={(e) => void handleFileChange(e.target.files?.[0] ?? null)}
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white font-medium hover:bg-blue-700 disabled:opacity-50"
            >
              <FileImage className="w-3.5 h-3.5" aria-hidden="true" />
              {t.chooseFile}
            </button>
            <button
              type="button"
              onClick={handleLoadSampleScan}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {t.trySample}
            </button>

            <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span>{t.layoutLabel}</span>
              <select
                value={layoutMode}
                aria-label={t.layoutLabel}
                onChange={(e) => {
                  const nextLayout = e.target.value as OmrLayoutMode;
                  setLayoutMode(nextLayout);
                  if (grayImage && inspection) {
                    runOnGray(grayImage, inspection, nextLayout, clefOverride, keySignatureFifths);
                  }
                }}
                className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-slate-800 dark:text-slate-100"
              >
                <option value="auto">{t.layoutAuto}</option>
                <option value="single-treble">{t.layoutSingleTreble}</option>
                <option value="single-bass">{t.layoutSingleBass}</option>
                <option value="grand-staff">{t.layoutGrandStaff}</option>
              </select>
            </label>

            {layoutMode === 'auto' && (
              <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span>{t.clefLabel}</span>
                <select
                  value={clefOverride}
                  aria-label={t.clefLabel}
                  onChange={(e) => {
                    const nextClef = e.target.value as OmrClef;
                    setClefOverride(nextClef);
                    if (grayImage && inspection) {
                      runOnGray(grayImage, inspection, layoutMode, nextClef, keySignatureFifths);
                    }
                  }}
                  className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-slate-800 dark:text-slate-100"
                >
                  <option value="treble">{t.clefTreble}</option>
                  <option value="bass">{t.clefBass}</option>
                </select>
              </label>
            )}

            <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span>{t.keySignatureLabel}</span>
              <select
                value={keySignatureFifths}
                aria-label={t.keySignatureLabel}
                onChange={(e) => handleKeySignatureChange(Number(e.target.value))}
                className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-slate-800 dark:text-slate-100"
              >
                {OMR_KEY_SIGNATURES.map((k) => (
                  <option key={k.fifths} value={k.fifths}>
                    {k.label}
                  </option>
                ))}
              </select>
            </label>

            <input
              type="text"
              aria-label={t.scoreTitleAriaLabel}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t.scoreTitlePlaceholder}
              className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-slate-800 dark:text-slate-100 min-w-[160px]"
            />

            <button
              type="button"
              onClick={() => setShowBenchmarks((v) => !v)}
              className="ml-auto text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 underline underline-offset-2"
            >
              {showBenchmarks ? t.hideEngineNotes : t.showEngineNotes}
            </button>
          </div>

          {showComplexScoreGuidance && (
            <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/50 rounded-lg px-3 py-2">
              {t.pdfOrLowConfidenceNote}
            </p>
          )}

          {showBenchmarks && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-3 space-y-2 text-[11px]">
              {OMR_ENGINE_BENCHMARKS.map((entry) => (
                <div
                  key={entry.id}
                  className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1 border-b border-slate-200/60 dark:border-slate-800/60 pb-1.5 last:border-0 last:pb-0"
                >
                  <div>
                    <span className="font-semibold text-slate-800 dark:text-slate-100">{entry.name}</span>{' '}
                    <span className="text-slate-500">
                      ({entry.license} · {entry.status === 'active-local' ? t.activeEngine : t.futureCandidate})
                    </span>
                    <div className="text-slate-600 dark:text-slate-400">{entry.limitations}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {statusMessage && (
            <p className="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50 rounded-lg px-3 py-2">
              {statusMessage}
            </p>
          )}
          {errorMessage && (
            <p className="text-xs text-rose-700 dark:text-rose-400 bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-900/50 rounded-lg px-3 py-2">
              {errorMessage}
            </p>
          )}

          {inspection && (
            <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400 flex flex-wrap gap-x-4 gap-y-1">
              <span>{t.formatLabel}: {inspection.format.toUpperCase()}</span>
              <span>{t.pagesLabel}: {inspection.pageCount}</span>
              {inspection.widthPx && inspection.heightPx && (
                <span>{t.sizeLabel}: {inspection.widthPx}×{inspection.heightPx}px ({inspection.orientation})</span>
              )}
              {inspection.pdfKind !== 'not-pdf' && <span>{t.pdfTypeLabel}: {inspection.pdfKind}</span>}
              {result && <span>{t.skewLabel}: {result.preprocessing.skewAngleDeg}°</span>}
              {result && <span>{t.confidenceLabel}: {Math.round(result.overallConfidence * 100)}%</span>}
            </div>
          )}

          {inspection && inspection.warnings.length > 0 && (
            <ul className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/50 rounded-lg px-3 py-2 list-disc list-inside space-y-0.5">
              {inspection.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          )}

          {/* Side-by-side Correction Workspace */}
          {previewUrl ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Original Page with bounding boxes */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {t.overlayHeading}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label={t.regionSelectAriaLabel}
                      value={regionSlice}
                      onChange={(e) => setRegionSlice(e.target.value as 'none' | 'left' | 'right')}
                      className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 text-[11px]"
                    >
                      <option value="none">{t.regionNone}</option>
                      <option value="left">{t.regionLeft}</option>
                      <option value="right">{t.regionRight}</option>
                    </select>
                    <button
                      type="button"
                      disabled={!activeRegion}
                      onClick={handleReRecognizeRegion}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[11px] disabled:opacity-40"
                    >
                      <RefreshCw className="w-3 h-3" aria-hidden="true" /> {t.reRecognize}
                    </button>
                  </div>
                </div>
                <div className="relative rounded-lg border border-slate-200 dark:border-slate-800 bg-white overflow-hidden">
                  <img src={previewUrl} alt={t.pageImageAlt} className="w-full h-auto block" />
                  {activeRegion && (
                    <div
                      className="absolute border-2 border-dashed border-amber-500 bg-amber-400/15 pointer-events-none"
                      style={{
                        left: `${activeRegion.normX * 100}%`,
                        top: `${activeRegion.normY * 100}%`,
                        width: `${activeRegion.normWidth * 100}%`,
                        height: `${activeRegion.normHeight * 100}%`,
                      }}
                    />
                  )}
                  {events.map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => setSelectedEventId(ev.id)}
                      title={`${ev.kind === 'note' && ev.midi !== null ? midiToNoteName(ev.midi) : t.eventRest} (${Math.round(ev.confidence * 100)}%)`}
                      className={`absolute border transition-colors ${
                        selectedEventId === ev.id
                          ? 'border-blue-600 bg-blue-500/25'
                          : ev.confidence < 0.7
                            ? 'border-amber-500 bg-amber-500/15'
                            : 'border-emerald-500/80 bg-emerald-500/10'
                      }`}
                      style={{
                        left: `${ev.bbox.normX * 100}%`,
                        top: `${ev.bbox.normY * 100}%`,
                        width: `${Math.max(1.5, ev.bbox.normWidth * 100)}%`,
                        height: `${Math.max(3, ev.bbox.normHeight * 100)}%`,
                      }}
                    />
                  ))}
                </div>
              </div>

              {/* Recognized Events Correction Table */}
              <div className="space-y-2 flex flex-col">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {formatTpl(t.eventsHeading, { count: events.length })}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setEvents((prev) =>
                          addOmrEvent(prev, {
                            clef: layoutMode === 'single-bass' ? 'bass' : clefOverride,
                            keySignatureFifths,
                          })
                        )
                      }
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[11px]"
                    >
                      <Plus className="w-3 h-3" aria-hidden="true" /> {t.addNote}
                    </button>
                    <button
                      type="button"
                      onClick={handlePlayFragment}
                      disabled={events.length === 0}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[11px] disabled:opacity-40"
                    >
                      <Play className="w-3 h-3" aria-hidden="true" /> {t.play}
                    </button>
                  </div>
                </div>

                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t.shortcutHint}
                </p>

                <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200/80 dark:divide-slate-800 max-h-[340px] overflow-y-auto">
                  {events.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      {t.noEvents}
                    </div>
                  ) : (
                    events.map((ev) => (
                      <div
                        key={ev.id}
                        onClick={() => setSelectedEventId(ev.id)}
                        className={`p-2 flex flex-wrap items-center gap-2 text-[11px] ${
                          selectedEventId === ev.id
                            ? 'bg-blue-50/70 dark:bg-blue-950/30'
                            : 'bg-white dark:bg-[#111722]'
                        }`}
                      >
                        <span className="font-mono text-slate-500 w-7">m{ev.measure}</span>
                        <select
                          aria-label={t.eventKindAriaLabel}
                          value={ev.kind}
                          onChange={(e) =>
                            setEvents((prev) =>
                              updateOmrEvent(
                                prev,
                                ev.id,
                                { kind: e.target.value as 'note' | 'rest' },
                                keySignatureFifths
                              )
                            )
                          }
                          className="rounded border border-slate-200 dark:border-slate-700 bg-transparent px-1 py-0.5"
                        >
                          <option value="note">{t.eventNote}</option>
                          <option value="rest">{t.eventRest}</option>
                        </select>
                        {ev.kind === 'note' && (
                          <input
                            type="number"
                            min={21}
                            max={108}
                            aria-label={t.midiPitchAriaLabel}
                            value={ev.midi ?? 60}
                            onChange={(e) =>
                              setEvents((prev) =>
                                updateOmrEvent(
                                  prev,
                                  ev.id,
                                  { midi: Number(e.target.value) || 60 },
                                  keySignatureFifths
                                )
                              )
                            }
                            className="w-14 rounded border border-slate-200 dark:border-slate-700 bg-transparent px-1 py-0.5 font-mono"
                          />
                        )}
                        <span className="font-mono text-slate-600 dark:text-slate-300 w-9">
                          {ev.kind === 'note' && ev.midi !== null ? midiToNoteName(ev.midi) : '—'}
                        </span>
                        <input
                          type="number"
                          min={0.25}
                          max={8}
                          step={0.25}
                          aria-label={t.durationAriaLabel}
                          value={ev.durationBeats}
                          onChange={(e) =>
                            setEvents((prev) =>
                              updateOmrEvent(
                                prev,
                                ev.id,
                                { durationBeats: Number(e.target.value) || 1 },
                                keySignatureFifths
                              )
                            )
                          }
                          className="w-14 rounded border border-slate-200 dark:border-slate-700 bg-transparent px-1 py-0.5 font-mono"
                        />
                        <select
                          aria-label={t.accidentalAriaLabel}
                          value={ev.accidental}
                          onChange={(e) =>
                            setEvents((prev) =>
                              updateOmrEvent(
                                prev,
                                ev.id,
                                { accidental: e.target.value as OmrAccidental },
                                keySignatureFifths
                              )
                            )
                          }
                          className="rounded border border-slate-200 dark:border-slate-700 bg-transparent px-1 py-0.5"
                        >
                          <option value="none">—</option>
                          <option value="natural">♮</option>
                          <option value="sharp">♯</option>
                          <option value="flat">♭</option>
                        </select>
                        <select
                          aria-label={t.clefAriaLabel}
                          value={ev.clef}
                          onChange={(e) =>
                            setEvents((prev) =>
                              updateOmrEvent(
                                prev,
                                ev.id,
                                { clef: e.target.value as OmrClef },
                                keySignatureFifths
                              )
                            )
                          }
                          className="rounded border border-slate-200 dark:border-slate-700 bg-transparent px-1 py-0.5"
                        >
                          <option value="treble">{t.clefTreble}</option>
                          <option value="bass">{t.clefBass}</option>
                        </select>
                        <select
                          aria-label={t.voiceAriaLabel}
                          value={ev.voice}
                          onChange={(e) =>
                            setEvents((prev) =>
                              updateOmrEvent(
                                prev,
                                ev.id,
                                { voice: Number(e.target.value) === 2 ? 2 : 1 },
                                keySignatureFifths
                              )
                            )
                          }
                          className="rounded border border-slate-200 dark:border-slate-700 bg-transparent px-1 py-0.5"
                        >
                          <option value={1}>V1</option>
                          <option value={2}>V2</option>
                        </select>
                        <input
                          type="number"
                          min={1}
                          max={999}
                          aria-label={t.measureAriaLabel}
                          value={ev.measure}
                          onChange={(e) =>
                            setEvents((prev) =>
                              updateOmrEvent(
                                prev,
                                ev.id,
                                { measure: Math.max(1, Number(e.target.value) || 1) },
                                keySignatureFifths
                              )
                            )
                          }
                          className="w-12 rounded border border-slate-200 dark:border-slate-700 bg-transparent px-1 py-0.5 font-mono"
                        />
                        <span
                          className={`ml-auto font-mono ${
                            ev.source === 'manual'
                              ? 'text-blue-600 dark:text-blue-400'
                              : ev.confidence < 0.7
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {ev.source === 'manual' ? t.editedBadge : `${Math.round(ev.confidence * 100)}%`}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEvents((prev) => deleteOmrEvent(prev, ev.id));
                          }}
                          aria-label={t.deleteEventAriaLabel}
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-10 px-4 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
              <p>{t.emptyState}</p>
              <p className="text-[11px] text-slate-500/90 dark:text-slate-400/90">
                {t.pdfOrLowConfidenceNote}
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={events.length === 0}
            onClick={handleExportMusicXml}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {t.exportMusicXml}
          </button>
          <button
            type="button"
            disabled={events.length === 0}
            onClick={handleSaveToLibrary}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            {t.saveToLibrary}
          </button>
        </div>
      </div>
    </div>
  );
};
