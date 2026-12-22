import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import type { ExerciseAttemptSummary } from '../learning/skillTracker';
import type { PracticeSessionRecord } from '../types/music';
import { getSkillDefinition } from '../learning/skillCatalog';
import {
  ML_DATASET_SCHEMA_VERSION,
  ML_FEATURE_SCHEMA_VERSION,
  ML_MIN_ATTEMPTS_FOR_CLUSTERING,
  ML_MIN_ATTEMPTS_FOR_EVALUATION,
  ML_MODEL_VERSION,
  buildAttemptDataset,
  clusterLearningPatterns,
  computeRobustTimingStats,
  evaluateExpandingWindowLogistic,
  exportOptInDatasetJson,
  recommendDifficultyBySkill,
  splitByTimeAndUser,
  summarizeBktBySkill,
} from '../ml';
import { downloadTextBlob } from '../utils/downloadBackup';

interface StatisticalAnalyticsSectionProps {
  sessions: PracticeSessionRecord[];
  attemptSummaries: ExerciseAttemptSummary[];
}

export const StatisticalAnalyticsSection: React.FC<StatisticalAnalyticsSectionProps> = ({
  sessions,
  attemptSummaries,
}) => {
  const [optInChecked, setOptInChecked] = useState(false);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  const analysis = useMemo(() => {
    const dataset = buildAttemptDataset(attemptSummaries, sessions);
    const split = splitByTimeAndUser(dataset.records, 0.25);
    const comparison = evaluateExpandingWindowLogistic(dataset.records, 3);
    const bktSummaries = summarizeBktBySkill(dataset.records);
    const timingOffsets = sessions
      .map((s) => s.avgTimingOffsetMs)
      .filter((v): v is number => Number.isFinite(v));
    const timingStats = computeRobustTimingStats(timingOffsets);
    const clusters = clusterLearningPatterns(dataset.records, 3);
    const skillDifficulties = recommendDifficultyBySkill(dataset.records);

    return {
      dataset,
      split,
      comparison,
      bktSummaries,
      timingStats,
      clusters,
      skillDifficulties,
    };
  }, [attemptSummaries, sessions]);

  const handleExportDataset = () => {
    try {
      const json = exportOptInDatasetJson(analysis.dataset, optInChecked);
      const filename = `clave-ml-dataset-v${ML_DATASET_SCHEMA_VERSION}-${new Date().toISOString().slice(0, 10)}.json`;
      downloadTextBlob(filename, json, 'application/json');
      setExportMessage(`Exported ${analysis.dataset.recordCount} local attempt records.`);
    } catch (err) {
      setExportMessage(err instanceof Error ? err.message : 'Unable to export dataset.');
    }
  };

  const { dataset, split, comparison, bktSummaries, timingStats, clusters, skillDifficulties } = analysis;
  const hasEnoughForEval = dataset.recordCount >= ML_MIN_ATTEMPTS_FOR_EVALUATION;
  const topSkillRec = skillDifficulties[0] ?? null;

  return (
    <section
      aria-labelledby="statistical-analytics-heading"
      className="bg-white dark:bg-[#131822] rounded-xl border border-[#E4E7EC] dark:border-[#222938] overflow-hidden"
    >
      <div className="px-5 py-4 border-b border-[#E4E7EC] dark:border-[#222938] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3
            id="statistical-analytics-heading"
            className="text-sm font-semibold text-slate-900 dark:text-slate-100"
          >
            Statistical Modeling &amp; Local Dataset Readiness
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            On-device classical statistics only (leakage-free pre-attempt features, BKT, expanding-window L2 logistic baseline check, robust timing, exploratory K-Means). Deterministic rules remain authoritative unless out-of-fold validation beats baseline beyond noise.
          </p>
        </div>
        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
          schema v{ML_DATASET_SCHEMA_VERSION} · features v{ML_FEATURE_SCHEMA_VERSION} · model v{ML_MODEL_VERSION}
        </div>
      </div>

      <div className="p-5 space-y-5">
        {/* Readiness & Model Gate */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] p-3.5 bg-slate-50/60 dark:bg-[#0D111A]/60">
            <div className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400 font-medium">
              Dataset Split (Chronological)
            </div>
            <div className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {dataset.recordCount} attempts
            </div>
            <div className="mt-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              Train: {split.train.length} · Test: {split.test.length} · Folds: {comparison.foldCount}
            </div>
            <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              {hasEnoughForEval
                ? 'Evaluation gate met (≥20 local attempts).'
                : `Need ${ML_MIN_ATTEMPTS_FOR_EVALUATION - dataset.recordCount} more attempts before promotion evaluation.`}
            </div>
          </div>

          <div className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] p-3.5 bg-slate-50/60 dark:bg-[#0D111A]/60">
            <div className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400 font-medium">
              Model vs Prior Baseline ({comparison.validationStrategy})
            </div>
            <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {comparison.deployRecommended ? 'Candidate beats baseline' : 'Deterministic fallback active'}
            </div>
            <div className="mt-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              Brier: {comparison.modelMetrics.brierScore.toFixed(3)} vs {comparison.baselineMetrics.brierScore.toFixed(3)} (SE ±{comparison.brierImprovementSe.toFixed(3)})
            </div>
            <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              LogLoss: {comparison.modelMetrics.logLoss.toFixed(3)} · F1: {comparison.modelMetrics.macroF1.toFixed(3)} · ROC-AUC: {comparison.modelMetrics.rocAuc.toFixed(3)}
            </div>
            {comparison.fallbackReason && (
              <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                {comparison.fallbackReason}
              </div>
            )}
          </div>

          <div className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] p-3.5 bg-slate-50/60 dark:bg-[#0D111A]/60">
            <div className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400 font-medium">
              Adaptive Difficulty (Per-Skill Beta)
            </div>
            <div className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {topSkillRec ? `${Math.round(topSkillRec.recommendedDifficulty * 10)}/10` : '4/10 (fallback)'}
            </div>
            <div className="mt-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              {topSkillRec
                ? `${getSkillDefinition(topSkillRec.skillId ?? '')?.title ?? topSkillRec.skillId}: ${Math.round(topSkillRec.estimatedSuccessRate * 100)}% (n=${topSkillRec.sampleCount})`
                : 'No skill attempts yet (target ~78%).'}
            </div>
            <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              {topSkillRec
                ? topSkillRec.reason
                : 'Calculated independently per skill so one skill never skews another.'}
            </div>
          </div>
        </div>

        {/* Robust Timing Stability */}
        <div className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] p-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
            <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Robust Timing Stability (Outlier-Resistant)
            </h4>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {timingStats.count} sessions · {timingStats.outlierCount} outliers flagged
            </span>
          </div>
          {!timingStats.sufficientData ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Complete at least 3 timed practice sessions to compute median, MAD, IQR, trimmed mean, and drift slope.
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs tabular-nums">
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Median</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">{timingStats.medianMs} ms</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">MAD</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">{timingStats.madMs} ms</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">IQR</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">{timingStats.iqrMs} ms</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">10% Trimmed</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">{timingStats.trimmedMeanMs} ms</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Drift / Stability</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  {timingStats.slopeMsPerSample} ms/sess · {Math.round(timingStats.stabilityScore * 100)}%
                </div>
              </div>
            </div>
          )}
        </div>

        {/* BKT Skill Mastery & Exploratory Clusters */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] p-3.5">
            <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-1">
              Bayesian Knowledge Tracing (Latent Estimates)
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-2">
              Coverage % is a heuristic sample-size indicator (n/10), not a statistical confidence interval.
            </p>
            {bktSummaries.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No exercise attempts recorded yet for BKT mastery estimates.
              </p>
            ) : (
              <ul className="divide-y divide-[#E4E7EC] dark:divide-[#222938] text-xs">
                {bktSummaries.slice(0, 6).map((item) => {
                  const def = getSkillDefinition(item.skillId);
                  return (
                    <li key={item.skillId} className="py-1.5 flex items-center justify-between gap-2">
                      <span className="text-slate-700 dark:text-slate-200 truncate">
                        {def?.title ?? item.skillId}
                      </span>
                      <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 shrink-0 tabular-nums">
                        p(L)={item.masteryProbability.toFixed(2)} · cov {Math.round(item.sampleCoverageHeuristic * 100)}% ({item.evidenceLevel}, n={item.attempts})
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] p-3.5">
            <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-1">
              Exploratory Attempt Groupings (Normalized K-Means)
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-2">
              Descriptive pattern summaries only — never a diagnosis of learner ability.
            </p>
            {clusters.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Record at least {ML_MIN_ATTEMPTS_FOR_CLUSTERING} exercise attempts to group practice patterns locally.
              </p>
            ) : (
              <ul className="divide-y divide-[#E4E7EC] dark:divide-[#222938] text-xs">
                {clusters.map((cluster) => (
                  <li key={cluster.clusterId} className="py-1.5 flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {cluster.label}
                    </span>
                    <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 shrink-0 tabular-nums">
                      n={cluster.size} · acc {Math.round(cluster.centroid.accuracy * 100)}% · diff {Math.round(cluster.centroid.difficulty * 10)}/10 · hint {Math.round(cluster.centroid.hintRate * 100)}%
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Explicit Opt-in Dataset Export */}
        <div className="pt-3 border-t border-[#E4E7EC] dark:border-[#222938] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={optInChecked}
              onChange={(e) => {
                setOptInChecked(e.target.checked);
                setExportMessage(null);
              }}
              className="mt-0.5 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500"
            />
            <span>
              I explicitly opt in to exporting a local JSON snapshot of my attempt features for offline research (nothing is uploaded).
            </span>
          </label>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={!optInChecked || dataset.recordCount === 0}
              onClick={handleExportDataset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap min-h-[36px]"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export Opt-in Dataset
            </button>
          </div>
        </div>
        {exportMessage && (
          <p role="status" className="text-xs text-slate-600 dark:text-slate-300">
            {exportMessage}
          </p>
        )}
      </div>
    </section>
  );
};
