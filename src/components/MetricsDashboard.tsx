import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Download, RotateCcw, Upload } from 'lucide-react';
import { PracticeSessionRecord } from '../types/music';
import { midiToNoteName } from '../utils/musicTheory';
import {
  type BackupImportPreview,
  CreativePortfolioArtifact,
  type ImportBackupMode,
  discardQuarantine,
  exportQuarantinedJson,
  listQuarantinedKeys,
  previewProgressBackupImport,
} from '../storage/progressStore';
import {
  PersistentStorageStatus,
  StorageEstimate,
  getPersistentStorageStatus,
  getStorageEstimate,
} from '../storage/persistence';
import { getSkillDefinition } from '../learning/skillCatalog';
import { ExerciseAttemptSummary } from '../learning/skillTracker';
import { exportJsonFile, exportProgressBackup } from '../utils/downloadBackup';
import {
  clearLocalDiagnostics,
  exportLocalDiagnosticsJson,
  getLocalDiagnostics,
  subscribeLocalDiagnostics,
} from '../utils/localDiagnostics';
import { StatisticalAnalyticsSection } from './StatisticalAnalyticsSection';
import { TeacherModePanel } from './TeacherModePanel';

interface MetricsDashboardProps {
  sessions: PracticeSessionRecord[];
  attemptSummaries?: ExerciseAttemptSummary[];
  creativePortfolio?: CreativePortfolioArtifact[];
  onImportBackup: (jsonText: string, mode?: ImportBackupMode) => void;
  onClearHistory: () => void;
  onDeleteCreativeArtifact?: (id: string) => void;
}

function formatAssistanceLabel(attempt: ExerciseAttemptSummary): string {
  if (attempt.assistanceLevel === 'demonstration') return 'Demonstration';
  if (attempt.assistanceLevel === 'guided') return 'Guided';
  if (attempt.assistanceLevel === 'hint' || attempt.usedHint) return 'Hint used';
  return 'Independent';
}

function formatAttemptSourceLabel(attempt: ExerciseAttemptSummary): string {
  if (attempt.sourceCategory === 'curatedRepertoire') return 'Curated Repertoire';
  if (attempt.sourceCategory === 'userImport') return 'User Import';
  if (attempt.sourceCategory === 'synthetic') return 'Synthetic Pattern';
  if (attempt.sourceCategory === 'lesson') return 'Lesson Exercise';
  if (attempt.stimulusSourceCategory === 'unfamiliar-repertoire' || attempt.stimulusSourceCategory === 'practiced-repertoire') {
    return 'Curated Repertoire';
  }
  if (attempt.stimulusSourceCategory === 'unfamiliar-generated') return 'Synthetic Pattern';
  return 'Lesson Exercise';
}

function formatApproxBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${Math.max(0, Math.round(bytes))} B`;
}

export const MetricsDashboard: React.FC<MetricsDashboardProps> = ({
  sessions,
  attemptSummaries = [],
  creativePortfolio = [],
  onImportBackup,
  onClearHistory,
  onDeleteCreativeArtifact,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [importMode, setImportMode] = useState<ImportBackupMode>('merge');
  const [pendingReplaceImport, setPendingReplaceImport] = useState<{
    filename: string;
    jsonText: string;
    preview: BackupImportPreview;
  } | null>(null);
  const [exportedPreReplaceBackup, setExportedPreReplaceBackup] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [quarantinedKeys, setQuarantinedKeys] = useState<string[]>(() => listQuarantinedKeys());
  const [storageStatus, setStorageStatus] = useState<PersistentStorageStatus | null>(null);
  const [storageEstimate, setStorageEstimate] = useState<StorageEstimate | null>(null);
  const diagnosticsEntries = useSyncExternalStore(
    subscribeLocalDiagnostics,
    getLocalDiagnostics,
    getLocalDiagnostics
  );

  useEffect(() => {
    let active = true;
    void Promise.all([getPersistentStorageStatus(), getStorageEstimate()]).then(
      ([status, estimate]) => {
        if (!active) return;
        setStorageStatus(status);
        setStorageEstimate(estimate);
      }
    );
    return () => {
      active = false;
    };
  }, []);

  const summary = useMemo(() => {
    if (sessions.length === 0) {
      return {
        totalMinutes: 0,
        sessionCount: 0,
        avgAccuracy: 0,
        bestStreak: 0,
        avgOffsetMs: 0,
        perfectTotal: 0,
        earlyTotal: 0,
        lateTotal: 0,
        missTotal: 0,
      };
    }

    let secSum = 0;
    let accSum = 0;
    let bestStreak = 0;
    let offsetSum = 0;
    let perfectTotal = 0;
    let earlyTotal = 0;
    let lateTotal = 0;
    let missTotal = 0;

    for (const s of sessions) {
      secSum += s.durationSec;
      accSum += s.accuracyPct;
      if (s.maxStreak > bestStreak) bestStreak = s.maxStreak;
      offsetSum += s.avgTimingOffsetMs;
      perfectTotal += s.perfectCount;
      earlyTotal += s.earlyCount;
      lateTotal += s.lateCount;
      missTotal += s.missCount;
    }

    return {
      totalMinutes: Math.max(1, Math.round(secSum / 60)),
      sessionCount: sessions.length,
      avgAccuracy: Math.round(accSum / sessions.length),
      bestStreak,
      avgOffsetMs: Math.round(offsetSum / sessions.length),
      perfectTotal,
      earlyTotal,
      lateTotal,
      missTotal,
    };
  }, [sessions]);

  // Last 7 days practice minutes
  const weeklyBars = useMemo(() => {
    const days: Array<{ label: string; key: string; minutes: number }> = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString(undefined, { weekday: 'short' });
      days.push({ label, key, minutes: 0 });
    }
    const dayMap = new Map(days.map((d) => [d.key, d]));
    for (const s of sessions) {
      const k = s.completedAt.slice(0, 10);
      const entry = dayMap.get(k);
      if (entry) entry.minutes += s.durationSec / 60;
    }
    const maxMin = Math.max(10, ...days.map((d) => d.minutes));
    return { days, maxMin };
  }, [sessions]);

  // Weakest notes across all sessions
  const weakNotesList = useMemo(() => {
    const counts = new Map<number, number>();
    for (const s of sessions) {
      for (const [midiStr, count] of Object.entries(s.weakNotes || {})) {
        const midi = Number(midiStr);
        counts.set(midi, (counts.get(midi) || 0) + count);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([midi, misses]) => ({
        midi,
        name: midiToNoteName(midi),
        misses,
      }));
  }, [sessions]);

  const surfaceExportResult = (
    result: { ok: boolean; cancelled?: boolean; error?: string; method: string; filename: string },
    successLabel: string
  ) => {
    if (!result.ok) {
      if (!result.cancelled) {
        setImportNotice(result.error ?? `Failed to export ${result.filename}.`);
      }
      return;
    }
    if (result.method === 'capacitor-share') {
      setImportNotice(`${successLabel} (${result.filename}) ready in share sheet.`);
    }
  };

  const handleDownloadBackup = async () => {
    const result = await exportProgressBackup();
    surfaceExportResult(result, 'Backup');
  };

  const handleDownloadQuarantined = async () => {
    const json = exportQuarantinedJson();
    const result = await exportJsonFile(
      `clave-corrupt-raw-${new Date().toISOString().slice(0, 10)}.json`,
      json
    );
    surfaceExportResult(result, 'Quarantined raw data');
  };

  const handleDiscardQuarantined = () => {
    discardQuarantine();
    setQuarantinedKeys(listQuarantinedKeys());
  };

  const handleExportDiagnostics = async () => {
    const json = exportLocalDiagnosticsJson();
    const result = await exportJsonFile(
      `clave-local-diagnostics-${new Date().toISOString().slice(0, 10)}.json`,
      json
    );
    surfaceExportResult(result, 'Diagnostics log');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const selectedMode = importMode;
    setPendingReplaceImport(null);
    setExportedPreReplaceBackup(false);
    const reader = new FileReader();
    reader.onload = () => {
      const jsonText = String(reader.result || '');
      try {
        if (selectedMode === 'replace') {
          const preview = previewProgressBackupImport(jsonText);
          setPendingReplaceImport({
            filename: file.name || 'backup.json',
            jsonText,
            preview,
          });
          setImportNotice(null);
        } else {
          onImportBackup(jsonText, 'merge');
          setImportNotice('Backup imported and merged cleanly.');
          setImportMode('merge');
        }
      } catch (err) {
        setImportNotice(err instanceof Error ? err.message : 'Failed to import backup.');
        setImportMode('merge');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleConfirmReplaceImport = () => {
    if (!pendingReplaceImport) return;
    try {
      onImportBackup(pendingReplaceImport.jsonText, 'replace');
      setImportNotice('Backup restored cleanly, replacing previous device data.');
    } catch (err) {
      setImportNotice(err instanceof Error ? err.message : 'Failed to import backup.');
    } finally {
      setPendingReplaceImport(null);
      setExportedPreReplaceBackup(false);
      setImportMode('merge');
    }
  };

  const handleCancelReplaceImport = () => {
    setPendingReplaceImport(null);
    setExportedPreReplaceBackup(false);
    setImportMode('merge');
    setImportNotice('Replace import cancelled; existing device data was kept.');
  };

  const handleExportBeforeReplace = async () => {
    const result = await exportProgressBackup();
    if (result.ok) {
      setExportedPreReplaceBackup(true);
      setImportNotice(`Saved safety backup (${result.filename}) before replacing.`);
    } else if (!result.cancelled) {
      setImportNotice(result.error ?? `Failed to export ${result.filename}.`);
    }
  };

  const totalJudgments =
    summary.perfectTotal + summary.earlyTotal + summary.lateTotal + summary.missTotal;

  const isBestEffortStorage = storageStatus !== 'persisted';

  return (
    <div className="space-y-6">
      {/* Header & Local Backup Controls */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Performance Metrics
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Offline analytics computed locally from your MIDI and touch practice sessions. Export or import sessions, custom pieces, lessons, creative portfolio, composition analyses, preparation plans, preferences, and adaptive skill evidence as local JSON. Backups store sample-library metadata (not binary audio files). Use .clavepack export in Samples &amp; Instruments to transfer binary audio files.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleDownloadBackup()}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
              isBestEffortStorage
                ? 'border-blue-600 dark:border-blue-500 bg-blue-600 dark:bg-blue-500 text-white hover:bg-blue-700 dark:hover:bg-blue-600'
                : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export JSON
          </button>

          <select
            aria-label="Backup import mode"
            value={importMode}
            onChange={(e) => {
              const nextMode: ImportBackupMode = e.target.value === 'replace' ? 'replace' : 'merge';
              setImportMode(nextMode);
              if (nextMode !== 'replace') {
                setPendingReplaceImport(null);
                setExportedPreReplaceBackup(false);
              }
            }}
            className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 min-h-[40px]"
          >
            <option value="merge">Merge (existing settings win)</option>
            <option value="replace">Replace all device data</option>
          </select>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            Import JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleFileChange}
            className="hidden"
          />

          {sessions.length > 0 && (
            confirmReset ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onClearHistory();
                    setConfirmReset(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-700 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
                >
                  Confirm Clear History
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Reset History
              </button>
            )
          )}
        </div>
      </div>

      {pendingReplaceImport && (
        <div
          role="alertdialog"
          aria-labelledby="replace-backup-confirm-title"
          className="rounded-xl border border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/70 p-4 space-y-3 text-xs text-rose-950 dark:text-rose-100"
        >
          <div className="space-y-1">
            <h2 id="replace-backup-confirm-title" className="text-sm font-semibold">
              Confirm Replace All Device Data
            </h2>
            <p className="leading-relaxed">
              Importing <span className="font-mono font-medium">{pendingReplaceImport.filename}</span> in
              replace mode will permanently overwrite existing local data on this device:
            </p>
            <p className="font-mono text-[11px] leading-relaxed">
              Current device: {pendingReplaceImport.preview.existing.sessions} sessions,{' '}
              {pendingReplaceImport.preview.existing.customPieces} custom pieces,{' '}
              {pendingReplaceImport.preview.existing.completedLessons} completed lessons,{' '}
              {pendingReplaceImport.preview.existing.creativePortfolio} creative studies,{' '}
              {pendingReplaceImport.preview.existing.compositionAnalyses} analyses,{' '}
              {pendingReplaceImport.preview.existing.preparationPlans} preparation plans, plus theme &amp; active piece preferences.
            </p>
            <p className="font-mono text-[11px] leading-relaxed">
              Incoming backup: {pendingReplaceImport.preview.incoming.sessions} sessions,{' '}
              {pendingReplaceImport.preview.incoming.customPieces} custom pieces,{' '}
              {pendingReplaceImport.preview.incoming.completedLessons} completed lessons,{' '}
              {pendingReplaceImport.preview.incoming.creativePortfolio} creative studies,{' '}
              {pendingReplaceImport.preview.incoming.compositionAnalyses} analyses,{' '}
              {pendingReplaceImport.preview.incoming.preparationPlans} preparation plans. Unused local sample audio blobs from replaced instruments will also be removed, and JSON backups do not embed binary audio files.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleExportBeforeReplace()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-700 bg-white dark:bg-[#131822] px-3 py-1.5 font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors min-h-[36px]"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              {exportedPreReplaceBackup ? 'Safety Backup Exported' : 'Export Current Data First'}
            </button>
            <button
              type="button"
              onClick={handleConfirmReplaceImport}
              className="rounded-lg bg-rose-600 px-3.5 py-1.5 font-medium text-white hover:bg-rose-700 transition-colors min-h-[36px]"
            >
              Confirm Replace All Data
            </button>
            <button
              type="button"
              onClick={handleCancelReplaceImport}
              className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3 py-1.5 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors min-h-[36px]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Persistent Storage Status */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-medium text-slate-800 dark:text-slate-100">
            {storageStatus === 'persisted' ? 'Storage: protected' : 'Storage: best-effort'}
          </span>
          {storageEstimate && (
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {formatApproxBytes(storageEstimate.usageBytes)} used of{' '}
              {formatApproxBytes(storageEstimate.quotaBytes)}
            </span>
          )}
        </div>
        {isBestEffortStorage && (
          <span className="text-slate-500 dark:text-slate-400">
            Export JSON regularly to keep an offline copy outside browser storage.
          </span>
        )}
      </div>

      {quarantinedKeys.length > 0 && (
        <div
          role="status"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/80 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-100"
        >
          <span>Some saved data could not be read. A raw copy was kept on this device.</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleDownloadQuarantined()}
              className="rounded-lg border border-amber-400 dark:border-amber-600 bg-white/80 dark:bg-amber-900/60 px-3 py-1 font-medium text-amber-950 dark:text-amber-50 hover:bg-white dark:hover:bg-amber-900 transition-colors"
            >
              Download raw copy
            </button>
            <button
              type="button"
              onClick={handleDiscardQuarantined}
              className="rounded-lg px-2.5 py-1 font-medium text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {importNotice && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-4 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200"
        >
          {importNotice}
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Mean Accuracy</div>
          <div className="mt-2 text-2xl sm:text-3xl font-display font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {summary.avgAccuracy}%
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Across {summary.sessionCount} {summary.sessionCount === 1 ? 'session' : 'sessions'}
          </div>
        </div>

        <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Focused Time</div>
          <div className="mt-2 text-2xl sm:text-3xl font-display font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {summary.totalMinutes} min
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Stored on device
          </div>
        </div>

        <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Timing Drift</div>
          <div className="mt-2 text-2xl sm:text-3xl font-display font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {summary.avgOffsetMs > 0 ? `+${summary.avgOffsetMs}` : summary.avgOffsetMs} ms
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {summary.avgOffsetMs === 0
              ? 'Balanced beat alignment'
              : summary.avgOffsetMs < 0
                ? 'Tends slightly early'
                : 'Tends slightly behind beat'}
          </div>
        </div>

        <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Longest Streak</div>
          <div className="mt-2 text-2xl sm:text-3xl font-display font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {summary.bestStreak} notes
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Consecutive accurate hits
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* 7-Day Practice Cadence */}
        <div className="lg:col-span-2 rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              7-Day Practice Cadence
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">Minutes per day</span>
          </div>

          <div className="mt-6 grid grid-cols-7 gap-3 items-end h-40">
            {weeklyBars.days.map((d) => {
              const heightPct = Math.max(4, Math.round((d.minutes / weeklyBars.maxMin) * 100));
              return (
                <div key={d.key} className="flex flex-col items-center h-full justify-end gap-2">
                  <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {d.minutes > 0 ? `${Math.round(d.minutes)}m` : '0'}
                  </span>
                  <div className="w-full max-w-[36px] flex-1 flex items-end bg-slate-100 dark:bg-[#0B0E14] rounded-lg overflow-hidden p-1">
                    <div
                      className={`w-full rounded-md transition-all duration-300 ${
                        d.minutes > 0
                          ? 'bg-blue-600 dark:bg-blue-500'
                          : 'bg-slate-200 dark:bg-slate-800'
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    {d.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Timing Distribution & Weak Notes */}
        <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 flex flex-col justify-between gap-5">
          <div>
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              Timing Precision Breakdown
            </h2>
            {totalJudgments === 0 ? (
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                Complete a practice run to inspect note timing distribution.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {[
                  { label: 'On Beat (Perfect)', val: summary.perfectTotal, bar: 'bg-emerald-600 dark:bg-emerald-500' },
                  { label: 'Early (< -65ms)', val: summary.earlyTotal, bar: 'bg-amber-500' },
                  { label: 'Late (> +65ms)', val: summary.lateTotal, bar: 'bg-amber-600' },
                  { label: 'Missed Pitch', val: summary.missTotal, bar: 'bg-rose-600 dark:bg-rose-500' },
                ].map((row) => {
                  const pct = Math.round((row.val / totalJudgments) * 100);
                  return (
                    <div key={row.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-600 dark:text-slate-300">{row.label}</span>
                        <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                          {pct}% ({row.val})
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-[#0B0E14] overflow-hidden">
                        <div className={`h-full rounded-full ${row.bar}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-[#E4E7EC] dark:border-[#222938]">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Notes Needing Repetition
            </h3>
            {weakNotesList.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                No recurring pitch errors recorded yet.
              </p>
            ) : (
              <div className="mt-2.5 grid grid-cols-4 gap-2">
                {weakNotesList.map((item) => (
                  <div
                    key={item.midi}
                    className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-2.5 py-2 text-center"
                  >
                    <div className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {item.name}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-rose-600 dark:text-rose-400">
                      {item.misses} miss
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Session Log Table */}
      <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E4E7EC] dark:border-[#222938]">
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
            Session History
          </h2>
        </div>

        {sessions.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No completed sessions yet. Play through any scale or composition in Practice mode to log your progress.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E4E7EC] dark:border-[#222938] text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-5">Study / Composition</th>
                  <th className="py-3 px-4">Mode</th>
                  <th className="py-3 px-4 text-right">Tempo</th>
                  <th className="py-3 px-4 text-right">Accuracy</th>
                  <th className="py-3 px-4 text-right">Drift</th>
                  <th className="py-3 px-5 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7EC] dark:divide-[#222938] text-sm">
                {sessions.slice(0, 20).map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="py-3.5 px-5">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{s.pieceTitle}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {s.handFilter === 'both' ? 'Both hands' : `${s.handFilter} hand`} · {s.durationSec}s
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300">
                      {s.mode === 'wait' ? 'Wait' : 'Tempo Flow'}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300">
                      {s.tempoBpm} BPM
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {s.accuracyPct}%
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400">
                      {s.avgTimingOffsetMs > 0 ? `+${s.avgTimingOffsetMs}` : s.avgTimingOffsetMs} ms
                    </td>
                    <td className="py-3.5 px-5 text-right text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {new Date(s.completedAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recent Exercise Attempts (Hint, Assisted Mode & Provenance Visibility) */}
      <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E4E7EC] dark:border-[#222938]">
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
            Recent Exercise Attempts
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Shows target skill, source provenance, and whether hints or assisted modes were used.
          </p>
        </div>

        {attemptSummaries.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No adaptive or academy exercise attempts recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E4E7EC] dark:border-[#222938] text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-5">Skill / Task</th>
                  <th className="py-3 px-4">Source</th>
                  <th className="py-3 px-4">Assistance</th>
                  <th className="py-3 px-4 text-right">Accuracy</th>
                  <th className="py-3 px-5 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7EC] dark:divide-[#222938] text-sm">
                {[...attemptSummaries]
                  .sort((a, b) => b.timestampMs - a.timestampMs)
                  .slice(0, 15)
                  .map((att) => {
                    const primarySkill = att.targetSkillIds[0];
                    const skillTitle = primarySkill
                      ? (getSkillDefinition(primarySkill)?.title ?? primarySkill)
                      : att.exerciseType.replace(/-/g, ' ');
                    const assistance = formatAssistanceLabel(att);
                    const source = formatAttemptSourceLabel(att);
                    return (
                      <tr key={att.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="py-3 px-5">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {skillTitle}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {att.exerciseType.replace(/-/g, ' ')}
                            {att.evidenceCategory ? ` · ${att.evidenceCategory}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                          {source}
                        </td>
                        <td
                          className={`py-3 px-4 text-xs font-medium ${
                            assistance === 'Independent'
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {assistance}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {Math.round(att.accuracy * 100)}%
                        </td>
                        <td className="py-3 px-5 text-right text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {new Date(att.timestampMs).toLocaleDateString()}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Creative Portfolio & Reflections */}
      <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E4E7EC] dark:border-[#222938] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              Creative Portfolio
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Saved compositions, verified constraint checks, reflections, and learner self-ratings (not auto-scored for artistic merit).
            </p>
          </div>
          {creativePortfolio.length > 0 && (
            <button
              type="button"
              onClick={() => {
                void exportJsonFile(
                  `clave-creative-portfolio-${new Date().toISOString().slice(0, 10)}.json`,
                  JSON.stringify(creativePortfolio, null, 2)
                ).then((res) => surfaceExportResult(res, 'Portfolio'));
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 min-h-[36px]"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export Portfolio JSON
            </button>
          )}
        </div>

        {creativePortfolio.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No saved creative portfolio studies yet. Try a creative activity in Academy lessons and save your work with reflection notes.
          </div>
        ) : (
          <div className="divide-y divide-[#E4E7EC] dark:divide-[#222938]">
            {creativePortfolio.map((artifact) => (
              <div key={artifact.id} className="p-5 space-y-2.5 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {artifact.title}
                    </div>
                    <div className="mt-0.5 text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {artifact.creativeStage ? `${artifact.creativeStage} · ` : ''}
                      {artifact.lessonId} · {new Date(artifact.updatedAt).toLocaleDateString()} · {artifact.notes.length} notes
                      {artifact.versions && artifact.versions.length > 0
                        ? ` · ${artifact.versions.length} saved revision${artifact.versions.length === 1 ? '' : 's'}`
                        : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        void exportJsonFile(
                          `${artifact.id}.json`,
                          JSON.stringify(artifact, null, 2)
                        ).then((res) => surfaceExportResult(res, 'Study'));
                      }}
                      className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Export JSON
                    </button>
                    {onDeleteCreativeArtifact && (
                      <button
                        type="button"
                        onClick={() => onDeleteCreativeArtifact(artifact.id)}
                        className="rounded-lg border border-rose-200 dark:border-rose-900/60 px-2.5 py-1 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>

                <div className="text-slate-600 dark:text-slate-300">
                  <span className="font-medium text-slate-800 dark:text-slate-200">Prompt:</span>{' '}
                  {artifact.prompt}
                </div>

                <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                  Notes: {artifact.notes.slice(0, 16).map((n) => midiToNoteName(n.midi)).join(' · ')}
                  {artifact.notes.length > 16 ? ` (+${artifact.notes.length - 16} more)` : ''}
                </div>

                {artifact.constraintsSummary.length > 0 && (
                  <div className="text-emerald-700 dark:text-emerald-300">
                    {artifact.constraintsSummary.join(' · ')}
                  </div>
                )}

                {artifact.reflection && (
                  <div className="rounded-lg bg-slate-50 dark:bg-[#0B0E14] border border-[#E4E7EC] dark:border-[#222938] px-3 py-2 text-slate-700 dark:text-slate-200">
                    Reflection: {artifact.reflection}
                  </div>
                )}

                {artifact.versions && artifact.versions.length > 1 && (
                  <details className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-slate-50/70 dark:bg-[#0B0E14] px-3 py-2">
                    <summary className="cursor-pointer font-medium text-slate-700 dark:text-slate-200 select-none">
                      Revision History ({artifact.versions.length} preserved versions)
                    </summary>
                    <ul className="mt-2 space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                      {artifact.versions.map((ver) => (
                        <li
                          key={`${ver.versionNumber}-${ver.savedAt}`}
                          className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E4E7EC]/60 dark:border-[#222938]/60 pt-1.5"
                        >
                          <span className="font-mono font-semibold tabular-nums">
                            v{ver.versionNumber}: {ver.title}
                          </span>
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {ver.notes.length} notes · {new Date(ver.savedAt).toLocaleString()}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}

                <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  Self-Rating Rubric: Coherence {artifact.selfRatings.coherence}/4 · Motif {artifact.selfRatings.motifUse}/4 · Contrast {artifact.selfRatings.contrast}/4 · Phrase {artifact.selfRatings.phraseShape}/4 · Harmony {artifact.selfRatings.harmonicFit}/4 · Revision {artifact.selfRatings.revisionEffort}/4
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Privacy-Safe Local Diagnostics Log */}
      <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E4E7EC] dark:border-[#222938] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              Local Diagnostics Log
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Device-only ring buffer ({diagnosticsEntries.length}/100 events) for audio, MIDI, storage, export, and runtime errors. Zero network calls.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleExportDiagnostics()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap min-h-[36px]"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export Diagnostics
            </button>
            <button
              type="button"
              disabled={diagnosticsEntries.length === 0}
              onClick={() => clearLocalDiagnostics()}
              className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none min-h-[36px]"
            >
              Clear Log
            </button>
          </div>
        </div>

        {diagnosticsEntries.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            No runtime, audio, MIDI, or storage diagnostics recorded in this session.
          </div>
        ) : (
          <ul className="divide-y divide-[#E4E7EC] dark:divide-[#222938] text-xs">
            {[...diagnosticsEntries]
              .reverse()
              .slice(0, 10)
              .map((entry) => (
                <li key={entry.id} className="px-5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <div className="min-w-0">
                    <span className="font-mono uppercase text-[11px] font-semibold text-amber-700 dark:text-amber-300 mr-2">
                      {entry.kind}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 mr-2">
                      {entry.location}
                    </span>
                    <span className="text-slate-700 dark:text-slate-200 break-words">
                      {entry.message}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 shrink-0 tabular-nums">
                    {new Date(entry.timestampIso).toLocaleTimeString()}
                  </span>
                </li>
              ))}
          </ul>
        )}
      </div>

      <StatisticalAnalyticsSection
        sessions={sessions}
        attemptSummaries={attemptSummaries ?? []}
      />

      <TeacherModePanel
        sessions={sessions}
        attemptSummaries={attemptSummaries ?? []}
      />
    </div>
  );
};
