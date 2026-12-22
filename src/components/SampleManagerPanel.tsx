import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Music2,
  Package,
  Plus,
  Upload,
} from 'lucide-react';
import { exportClavePack, importClavePack, resolveNonCollidingClavePackImport } from '../audio/clavePack';
import { pianoSynth } from '../audio/pianoSynth';
import { deleteSampleBlob, getSampleBlob, listStoredSampleBlobIds, putSampleBlob } from '../audio/sampleBlobStore';
import {
  type CustomInstrument,
  type SampleAssetRecord,
  type SampleCategory,
  type SampleLibraryState,
  type SampleZone,
} from '../audio/sampleInstrumentTypes';
import {
  computeSha256Hex,
  inferRootMidiFromFileName,
  sanitizeDisplayName,
  validateSampleBinary,
} from '../audio/sampleValidator';
import {
  createBlankCustomInstrument,
  createSampleZoneFromAsset,
  loadSampleLibraryState,
  saveSampleLibraryState,
} from '../storage/sampleLibraryStore';
import { downloadBinaryBlob } from '../utils/downloadBackup';
import { SampleLibraryTab } from './sampleManager/SampleLibraryTab';
import { InstrumentCreatorTab } from './sampleManager/InstrumentCreatorTab';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function probeAudioBufferMetadata(bytes: Uint8Array): Promise<{
  durationSec: number;
  sampleRate: number;
  channels: number;
}> {
  if (typeof window === 'undefined') {
    return { durationSec: 1, sampleRate: 44100, channels: 1 };
  }
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    return { durationSec: 1, sampleRate: 44100, channels: 1 };
  }
  const ctx = new AudioCtx();
  try {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const decoded = await ctx.decodeAudioData(copy.buffer);
    return {
      durationSec: Math.max(0.01, decoded.duration),
      sampleRate: decoded.sampleRate || 44100,
      channels: decoded.numberOfChannels || 1,
    };
  } finally {
    void ctx.close().catch(() => {});
  }
}

export const SampleManagerPanel: React.FC = () => {
  const [library, setLibrary] = useState<SampleLibraryState>(() => loadSampleLibraryState());
  const [tab, setTab] = useState<'samples' | 'instruments'>('samples');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<SampleCategory | 'all'>('all');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [licenseInput, setLicenseInput] = useState('Personal / Unspecified');
  const [sourceInput, setSourceInput] = useState('');
  const [selectedInstrumentId, setSelectedInstrumentId] = useState<string | null>(
    () => loadSampleLibraryState().instruments[0]?.id ?? null
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const sampleFileRef = useRef<HTMLInputElement | null>(null);
  const packFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    saveSampleLibraryState(library);
  }, [library]);

  const activeInstrument = useMemo(
    () => library.instruments.find((i) => i.id === selectedInstrumentId) ?? library.instruments[0] ?? null,
    [library.instruments, selectedInstrumentId]
  );

  const filteredSamples = useMemo(() => {
    const q = search.trim().toLowerCase();
    return library.samples.filter((s) => {
      if (favoritesOnly && !s.favorite) return false;
      if (categoryFilter !== 'all' && s.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.fileName.toLowerCase().includes(q) ||
        s.license.toLowerCase().includes(q) ||
        s.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [library.samples, search, categoryFilter, favoritesOnly]);

  const applyActiveEngineInstrument = (instrumentId: string | null, state: SampleLibraryState) => {
    if (!instrumentId) {
      pianoSynth.setCustomInstrument(null);
      return;
    }
    const inst = state.instruments.find((i) => i.id === instrumentId);
    if (!inst) {
      pianoSynth.setCustomInstrument(null);
      return;
    }
    pianoSynth.setCustomInstrument(inst, (id) => getSampleBlob(id));
  };

  const handleSetActiveInstrument = (instrumentId: string | null) => {
    setLibrary((prev) => {
      const next: SampleLibraryState = { ...prev, activeInstrumentId: instrumentId };
      applyActiveEngineInstrument(instrumentId, next);
      return next;
    });
    setStatusMessage(
      instrumentId
        ? 'Active playback switched to custom instrument (MIDI, sustain, and Practice).'
        : 'Active playback switched back to Salamander Grand Piano.'
    );
    setErrorMessage(null);
  };

  const handleImportSamples = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    const added: SampleAssetRecord[] = [];
    const errors: string[] = [];

    try {
      for (const file of Array.from(files)) {
        try {
          const buf = await file.arrayBuffer();
          const bytes = new Uint8Array(buf);
          const meta = await probeAudioBufferMetadata(bytes).catch(() => null);
          const validation = validateSampleBinary({
            fileName: file.name,
            mimeType: file.type,
            bytes,
            durationSec: meta?.durationSec,
          });
          if (!validation.ok || !validation.extension || !validation.normalizedMimeType) {
            errors.push(`${file.name}: ${validation.errors[0] ?? 'Invalid sample file.'}`);
            continue;
          }
          if (!meta) {
            errors.push(`${file.name}: Browser could not decode this audio file.`);
            continue;
          }
          const sha256 = await computeSha256Hex(bytes);
          const id = `smp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          const now = new Date().toISOString();
          await putSampleBlob(id, bytes);
          added.push({
            id,
            name: sanitizeDisplayName(file.name.replace(/\.[^.]+$/, ''), file.name),
            fileName: sanitizeDisplayName(file.name, `${id}.${validation.extension}`, 120),
            extension: validation.extension,
            mimeType: validation.normalizedMimeType,
            sizeBytes: bytes.byteLength,
            durationSec: meta.durationSec,
            sampleRate: meta.sampleRate,
            channels: meta.channels,
            detectedRootMidi: inferRootMidiFromFileName(file.name, 60),
            category: 'other',
            tags: [],
            favorite: false,
            license: sanitizeDisplayName(licenseInput, 'Personal / Unspecified', 120),
            sourceAttribution: sanitizeDisplayName(sourceInput, 'Local import', 160),
            sha256,
            createdAt: now,
            updatedAt: now,
          });
        } catch (err) {
          errors.push(`${file.name}: ${err instanceof Error ? err.message : 'Import failed.'}`);
        }
      }

      if (added.length > 0) {
        setLibrary((prev) => ({ ...prev, samples: [...added, ...prev.samples] }));
        setStatusMessage(`Imported ${added.length} local ${added.length === 1 ? 'sample' : 'samples'}.`);
      }
      if (errors.length > 0) {
        setErrorMessage(errors.join(' '));
      }
    } finally {
      setBusy(false);
      if (sampleFileRef.current) sampleFileRef.current.value = '';
    }
  };

  const handlePreviewSample = async (sample: SampleAssetRecord, targetMidi?: number) => {
    const blob = await getSampleBlob(sample.id);
    if (!blob) {
      setErrorMessage(`Audio data for "${sample.name}" is unavailable in local storage.`);
      return;
    }
    const ok = await pianoSynth.previewSampleBytes(blob, {
      rootMidi: sample.detectedRootMidi,
      targetMidi: targetMidi ?? sample.detectedRootMidi,
    });
    if (!ok) {
      setErrorMessage(`Could not play preview for "${sample.name}".`);
    }
  };

  const handleUpdateSample = (sampleId: string, patch: Partial<SampleAssetRecord>) => {
    setLibrary((prev) => ({
      ...prev,
      samples: prev.samples.map((s) =>
        s.id === sampleId ? { ...s, ...patch, updatedAt: new Date().toISOString() } : s
      ),
    }));
  };

  const handleDeleteSample = async (sampleId: string) => {
    await deleteSampleBlob(sampleId);
    pianoSynth.invalidateCustomSampleCache(sampleId);
    setLibrary((prev) => {
      const next: SampleLibraryState = {
        ...prev,
        samples: prev.samples.filter((s) => s.id !== sampleId),
        instruments: prev.instruments.map((inst) => ({
          ...inst,
          zones: inst.zones.filter((z) => z.sampleId !== sampleId),
        })),
      };
      if (next.activeInstrumentId) {
        applyActiveEngineInstrument(next.activeInstrumentId, next);
      }
      return next;
    });
  };

  const handleCreateInstrument = () => {
    const inst = createBlankCustomInstrument(`Custom Instrument ${library.instruments.length + 1}`);
    setLibrary((prev) => ({ ...prev, instruments: [inst, ...prev.instruments] }));
    setSelectedInstrumentId(inst.id);
    setTab('instruments');
    setStatusMessage(`Created "${inst.name}".`);
    setErrorMessage(null);
  };

  const handleUpdateInstrument = (instrumentId: string, patch: Partial<CustomInstrument>) => {
    setLibrary((prev) => {
      const nextInstruments = prev.instruments.map((i) =>
        i.id === instrumentId ? { ...i, ...patch, updatedAt: new Date().toISOString() } : i
      );
      const next: SampleLibraryState = { ...prev, instruments: nextInstruments };
      if (prev.activeInstrumentId === instrumentId) {
        applyActiveEngineInstrument(instrumentId, next);
      }
      return next;
    });
  };

  const handleDeleteInstrument = (instrumentId: string) => {
    setLibrary((prev) => {
      const nextInstruments = prev.instruments.filter((i) => i.id !== instrumentId);
      const nextActive = prev.activeInstrumentId === instrumentId ? null : prev.activeInstrumentId;
      const next: SampleLibraryState = {
        ...prev,
        instruments: nextInstruments,
        activeInstrumentId: nextActive,
      };
      if (prev.activeInstrumentId === instrumentId) {
        pianoSynth.setCustomInstrument(null);
      }
      return next;
    });
    if (selectedInstrumentId === instrumentId) {
      setSelectedInstrumentId(null);
    }
  };

  const handleAddZone = (instrument: CustomInstrument) => {
    const sample = library.samples[0];
    if (!sample) {
      setErrorMessage('Import at least one sample before adding a zone.');
      return;
    }
    const zone = createSampleZoneFromAsset(sample);
    handleUpdateInstrument(instrument.id, { zones: [...instrument.zones, zone] });
  };

  const handleUpdateZone = (
    instrument: CustomInstrument,
    zoneId: string,
    patch: Partial<SampleZone>
  ) => {
    handleUpdateInstrument(instrument.id, {
      zones: instrument.zones.map((z) => (z.id === zoneId ? { ...z, ...patch } : z)),
    });
  };

  const handleRemoveZone = (instrument: CustomInstrument, zoneId: string) => {
    handleUpdateInstrument(instrument.id, {
      zones: instrument.zones.filter((z) => z.id !== zoneId),
    });
  };

  const handleAuditionInstrumentNote = (midi: number) => {
    if (!activeInstrument) return;
    pianoSynth.unlock();
    if (library.activeInstrumentId !== activeInstrument.id) {
      pianoSynth.setCustomInstrument(activeInstrument, (id) => getSampleBlob(id));
    }
    pianoSynth.noteOn(midi, 96);
    window.setTimeout(() => pianoSynth.noteOff(midi), 480);
  };

  const handleExportClavePack = async (instrument: CustomInstrument) => {
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const sampleBytesById = new Map<string, Uint8Array>();
      const usedIds = Array.from(new Set(instrument.zones.map((z) => z.sampleId)));
      for (const sampleId of usedIds) {
        const blob = await getSampleBlob(sampleId);
        if (!blob) {
          throw new Error('One or more mapped sample files are missing from local storage.');
        }
        sampleBytesById.set(sampleId, new Uint8Array(blob));
      }
      const { archiveBytes } = await exportClavePack({
        instrument,
        samples: library.samples,
        sampleBytesById,
        license: instrument.license,
      });
      const slug = instrument.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'instrument';
      downloadBinaryBlob(`${slug}.clavepack`, archiveBytes, 'application/zip');
      setStatusMessage(`Exported "${instrument.name}.clavepack" (${formatBytes(archiveBytes.byteLength)}).`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to export .clavepack archive.');
    } finally {
      setBusy(false);
    }
  };

  const handleImportClavePack = async (file: File | null) => {
    if (!file) return;
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const verified = await importClavePack(await file.arrayBuffer());
      const storedBlobIds = await listStoredSampleBlobIds();
      const existingSampleIds = new Set<string>([
        ...library.samples.map((s) => s.id),
        ...storedBlobIds,
      ]);
      const existingInstrumentIds = new Set<string>(library.instruments.map((i) => i.id));
      const resolved = resolveNonCollidingClavePackImport(
        verified,
        existingSampleIds,
        existingInstrumentIds
      );

      for (const [sampleId, bytes] of resolved.sampleBytesById.entries()) {
        await putSampleBlob(sampleId, bytes);
      }
      setLibrary((prev) => ({
        ...prev,
        samples: [...resolved.samples, ...prev.samples],
        instruments: [resolved.instrument, ...prev.instruments],
      }));
      setSelectedInstrumentId(resolved.instrument.id);
      setTab('instruments');
      const warnText = resolved.warnings.length > 0 ? ` ${resolved.warnings.join(' ')}` : '';
      setStatusMessage(
        `Verified and imported "${resolved.instrument.name}" (${resolved.samples.length} sample${resolved.samples.length === 1 ? '' : 's'}).${warnText}`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Rejected invalid .clavepack archive.');
    } finally {
      setBusy(false);
      if (packFileRef.current) packFileRef.current.value = '';
    }
  };

  return (
    <section
      aria-label="Local Sample Manager and Instrument Creator"
      className="bg-white dark:bg-[#111722] border border-[#E4E7EC] dark:border-[#222938] rounded-xl p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Music2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            Local Samples &amp; Custom Instruments
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            All audio stays local in browser storage (IndexedDB). No uploads or accounts required.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Playback engine
          </label>
          <select
            aria-label="Active playback instrument"
            value={library.activeInstrumentId ?? '__builtin_piano__'}
            onChange={(e) =>
              handleSetActiveInstrument(e.target.value === '__builtin_piano__' ? null : e.target.value)
            }
            className="text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-slate-800 dark:text-slate-100"
          >
            <option value="__builtin_piano__">Salamander Grand Piano (Built-in)</option>
            {library.instruments.map((inst) => (
              <option key={inst.id} value={inst.id}>
                {inst.name} ({inst.zones.length} zone{inst.zones.length === 1 ? '' : 's'})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800 pb-3">
        <div className="flex items-center gap-4 text-sm">
          <button
            type="button"
            onClick={() => setTab('samples')}
            className={`pb-1 font-medium border-b-2 transition-colors ${
              tab === 'samples'
                ? 'border-blue-600 text-blue-700 dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            Samples ({library.samples.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('instruments')}
            className={`pb-1 font-medium border-b-2 transition-colors ${
              tab === 'instruments'
                ? 'border-blue-600 text-blue-700 dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            Instruments ({library.instruments.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={sampleFileRef}
            type="file"
            multiple
            accept=".wav,.mp3,.ogg,.flac,.m4a,.webm,audio/*"
            className="hidden"
            onChange={(e) => void handleImportSamples(e.target.files)}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => sampleFileRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" />
            Import Audio
          </button>

          <input
            ref={packFileRef}
            type="file"
            accept=".clavepack,.zip"
            className="hidden"
            onChange={(e) => void handleImportClavePack(e.target.files?.[0] ?? null)}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => packFileRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <Package className="w-3.5 h-3.5" />
            Import .clavepack
          </button>

          <button
            type="button"
            onClick={handleCreateInstrument}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
          >
            <Plus className="w-3.5 h-3.5" />
            New Instrument
          </button>
        </div>
      </div>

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

      {tab === 'samples' && (
        <SampleLibraryTab
          licenseInput={licenseInput}
          onChangeLicenseInput={setLicenseInput}
          sourceInput={sourceInput}
          onChangeSourceInput={setSourceInput}
          search={search}
          onChangeSearch={setSearch}
          categoryFilter={categoryFilter}
          onChangeCategoryFilter={setCategoryFilter}
          favoritesOnly={favoritesOnly}
          onToggleFavoritesOnly={() => setFavoritesOnly((v) => !v)}
          filteredSamples={filteredSamples}
          formatBytes={formatBytes}
          onUpdateSample={handleUpdateSample}
          onPreviewSample={(sample) => void handlePreviewSample(sample)}
          onDeleteSample={(sampleId) => void handleDeleteSample(sampleId)}
        />
      )}

      {tab === 'instruments' && (
        <InstrumentCreatorTab
          instruments={library.instruments}
          samples={library.samples}
          activeInstrument={activeInstrument}
          activePlaybackInstrumentId={library.activeInstrumentId}
          busy={busy}
          onSelectInstrument={setSelectedInstrumentId}
          onUpdateInstrument={handleUpdateInstrument}
          onDeleteInstrument={handleDeleteInstrument}
          onAuditionInstrumentNote={handleAuditionInstrumentNote}
          onExportClavePack={(instrument) => void handleExportClavePack(instrument)}
          onAddZone={handleAddZone}
          onUpdateZone={handleUpdateZone}
          onRemoveZone={handleRemoveZone}
        />
      )}
    </section>
  );
};
