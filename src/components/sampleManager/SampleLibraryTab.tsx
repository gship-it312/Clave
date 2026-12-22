import React from 'react';
import { Heart, Play, Search, Trash2 } from 'lucide-react';
import {
  SAMPLE_CATEGORY_OPTIONS,
  type SampleAssetRecord,
  type SampleCategory,
} from '../../audio/sampleInstrumentTypes';
import { sanitizeTags } from '../../audio/sampleValidator';
import { midiToNoteName } from '../../utils/musicTheory';

export interface SampleLibraryTabProps {
  licenseInput: string;
  onChangeLicenseInput: (value: string) => void;
  sourceInput: string;
  onChangeSourceInput: (value: string) => void;
  search: string;
  onChangeSearch: (value: string) => void;
  categoryFilter: SampleCategory | 'all';
  onChangeCategoryFilter: (value: SampleCategory | 'all') => void;
  favoritesOnly: boolean;
  onToggleFavoritesOnly: () => void;
  filteredSamples: SampleAssetRecord[];
  formatBytes: (bytes: number) => string;
  onUpdateSample: (sampleId: string, patch: Partial<SampleAssetRecord>) => void;
  onPreviewSample: (sample: SampleAssetRecord) => void;
  onDeleteSample: (sampleId: string) => void;
}

export const SampleLibraryTab: React.FC<SampleLibraryTabProps> = ({
  licenseInput,
  onChangeLicenseInput,
  sourceInput,
  onChangeSourceInput,
  search,
  onChangeSearch,
  categoryFilter,
  onChangeCategoryFilter,
  favoritesOnly,
  onToggleFavoritesOnly,
  filteredSamples,
  formatBytes,
  onUpdateSample,
  onPreviewSample,
  onDeleteSample,
}) => {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <label className="space-y-1">
          <span className="text-slate-500 dark:text-slate-400">Default license for imports</span>
          <input
            type="text"
            value={licenseInput}
            onChange={(e) => onChangeLicenseInput(e.target.value)}
            placeholder="CC-BY-4.0 / Personal"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-slate-800 dark:text-slate-100"
          />
        </label>
        <label className="space-y-1">
          <span className="text-slate-500 dark:text-slate-400">Source attribution</span>
          <input
            type="text"
            value={sourceInput}
            onChange={(e) => onChangeSourceInput(e.target.value)}
            placeholder="Optional creator / recording"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-slate-800 dark:text-slate-100"
          />
        </label>
        <label className="space-y-1">
          <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <Search className="w-3 h-3" /> Search samples
          </span>
          <input
            type="text"
            value={search}
            onChange={(e) => onChangeSearch(e.target.value)}
            placeholder="Filter by name, tag, license..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-slate-800 dark:text-slate-100"
          />
        </label>
        <div className="flex items-end gap-2">
          <select
            aria-label="Filter samples by category"
            value={categoryFilter}
            onChange={(e) => onChangeCategoryFilter(e.target.value as SampleCategory | 'all')}
            className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-slate-800 dark:text-slate-100"
          >
            <option value="all">All categories</option>
            {SAMPLE_CATEGORY_OPTIONS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-pressed={favoritesOnly}
            onClick={onToggleFavoritesOnly}
            className={`px-2.5 py-1.5 rounded-lg border text-xs inline-flex items-center gap-1 ${
              favoritesOnly
                ? 'border-rose-300 text-rose-700 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Heart className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {filteredSamples.length === 0 ? (
        <div className="text-center py-8 text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
          No local audio samples yet. Import WAV, MP3, OGG, FLAC, M4A, or WebM files to begin mapping custom instruments.
        </div>
      ) : (
        <div className="divide-y divide-slate-200/80 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          {filteredSamples.map((sample) => (
            <div
              key={sample.id}
              className="p-3 flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between bg-white dark:bg-[#111722]"
            >
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    aria-label={`Rename ${sample.name}`}
                    type="text"
                    value={sample.name}
                    onChange={(e) => onUpdateSample(sample.id, { name: e.target.value })}
                    className="text-sm font-medium text-slate-900 dark:text-slate-100 bg-transparent border-b border-transparent focus:border-blue-500 focus:outline-none min-w-[140px]"
                  />
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    Root {midiToNoteName(sample.detectedRootMidi)} · {sample.durationSec.toFixed(2)}s ·{' '}
                    {formatBytes(sample.sizeBytes)} · {sample.license}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <select
                    aria-label={`Category for ${sample.name}`}
                    value={sample.category}
                    onChange={(e) =>
                      onUpdateSample(sample.id, { category: e.target.value as SampleCategory })
                    }
                    className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-1.5 py-0.5 text-slate-700 dark:text-slate-200"
                  >
                    {SAMPLE_CATEGORY_OPTIONS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    aria-label={`Tags for ${sample.name}`}
                    value={sample.tags.join(', ')}
                    onChange={(e) =>
                      onUpdateSample(sample.id, {
                        tags: sanitizeTags(e.target.value.split(',')),
                      })
                    }
                    placeholder="tags, comma-separated"
                    className="rounded border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-0.5 text-slate-600 dark:text-slate-300 w-44"
                  />
                  <label className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                    Root MIDI
                    <input
                      type="number"
                      min={0}
                      max={127}
                      value={sample.detectedRootMidi}
                      onChange={(e) =>
                        onUpdateSample(sample.id, {
                          detectedRootMidi: Math.max(0, Math.min(127, Number(e.target.value) || 60)),
                        })
                      }
                      className="w-14 rounded border border-slate-200 dark:border-slate-700 bg-transparent px-1.5 py-0.5 font-mono text-slate-800 dark:text-slate-100"
                    />
                  </label>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onUpdateSample(sample.id, { favorite: !sample.favorite })}
                  aria-label={`Toggle favorite for ${sample.name}`}
                  className={`p-1.5 rounded-lg border ${
                    sample.favorite
                      ? 'border-rose-300 text-rose-600 dark:border-rose-800 dark:text-rose-400'
                      : 'border-slate-200 dark:border-slate-700 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                  }`}
                >
                  <Heart className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onPreviewSample(sample)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Play className="w-3 h-3" /> Preview
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteSample(sample.id)}
                  aria-label={`Delete ${sample.name}`}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600 hover:border-rose-300 dark:hover:border-rose-800"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
