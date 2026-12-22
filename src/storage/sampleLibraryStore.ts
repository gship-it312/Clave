import {
  DEFAULT_ADSR,
  MAX_INSTRUMENTS_COUNT,
  MAX_SAMPLES_COUNT,
  MAX_ZONES_PER_INSTRUMENT,
  SAMPLE_CATEGORY_OPTIONS,
  SAMPLE_LIBRARY_SCHEMA_VERSION,
  type CustomInstrument,
  type SampleAssetRecord,
  type SampleCategory,
  type SampleLibraryState,
  type SampleZone,
} from '../audio/sampleInstrumentTypes';
import {
  clampAdsr,
  isAllowedSampleExtension,
  sanitizeDisplayName,
  sanitizeTags,
} from '../audio/sampleValidator';
import { getSafeStorage, quarantineRaw, reportWriteResult } from './storageHealth';
import { SAMPLE_LIBRARY_KEY, isRecord } from './storageKeys';

const VALID_CATEGORIES = new Set<string>(SAMPLE_CATEGORY_OPTIONS.map((c) => c.id));

function normalizeCategory(value: unknown): SampleCategory {
  return typeof value === 'string' && VALID_CATEGORIES.has(value) ? (value as SampleCategory) : 'other';
}

function clampNum(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export function createEmptySampleLibraryState(): SampleLibraryState {
  return {
    schemaVersion: SAMPLE_LIBRARY_SCHEMA_VERSION,
    samples: [],
    instruments: [],
    activeInstrumentId: null,
  };
}

export function normalizeSampleRecord(raw: unknown): SampleAssetRecord | null {
  if (!isRecord(raw)) return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const fileName = typeof raw.fileName === 'string' ? raw.fileName.trim() : '';
  const extRaw = typeof raw.extension === 'string' ? raw.extension.toLowerCase() : '';
  if (!id || !fileName || !isAllowedSampleExtension(extRaw)) return null;

  const now = new Date().toISOString();
  return {
    id: id.slice(0, 80),
    name: sanitizeDisplayName(typeof raw.name === 'string' ? raw.name : fileName, fileName),
    fileName: sanitizeDisplayName(fileName, `sample.${extRaw}`, 120),
    extension: extRaw,
    mimeType: typeof raw.mimeType === 'string' && raw.mimeType.trim() ? raw.mimeType.trim() : `audio/${extRaw}`,
    sizeBytes: Math.round(clampNum(raw.sizeBytes, 0, 0, 100 * 1024 * 1024)),
    durationSec: clampNum(raw.durationSec, 1, 0.001, 300),
    sampleRate: Math.round(clampNum(raw.sampleRate, 44100, 8000, 192000)),
    channels: Math.round(clampNum(raw.channels, 1, 1, 8)),
    detectedRootMidi: Math.round(clampNum(raw.detectedRootMidi, 60, 0, 127)),
    category: normalizeCategory(raw.category),
    tags: Array.isArray(raw.tags) ? sanitizeTags(raw.tags.filter((t): t is string => typeof t === 'string')) : [],
    favorite: raw.favorite === true,
    license: sanitizeDisplayName(typeof raw.license === 'string' ? raw.license : '', 'Personal / Unspecified', 120),
    sourceAttribution: sanitizeDisplayName(
      typeof raw.sourceAttribution === 'string' ? raw.sourceAttribution : '',
      '',
      160
    ),
    sha256: typeof raw.sha256 === 'string' ? raw.sha256.toLowerCase().slice(0, 64) : '',
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : now,
  };
}

export function normalizeSampleZone(raw: unknown): SampleZone | null {
  if (!isRecord(raw)) return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const sampleId = typeof raw.sampleId === 'string' ? raw.sampleId.trim() : '';
  if (!id || !sampleId) return null;

  const lowMidi = Math.round(clampNum(raw.lowMidi, 0, 0, 127));
  const highMidi = Math.round(clampNum(raw.highMidi, 127, lowMidi, 127));
  const lowVelocity = Math.round(clampNum(raw.lowVelocity, 1, 1, 127));
  const highVelocity = Math.round(clampNum(raw.highVelocity, 127, lowVelocity, 127));
  const loopStartSec = clampNum(raw.loopStartSec, 0, 0, 300);
  const loopEndSec = clampNum(raw.loopEndSec, 0, loopStartSec, 300);

  return {
    id: id.slice(0, 80),
    sampleId: sampleId.slice(0, 80),
    rootMidi: Math.round(clampNum(raw.rootMidi, 60, 0, 127)),
    lowMidi,
    highMidi,
    lowVelocity,
    highVelocity,
    velocityCrossfade: Math.round(clampNum(raw.velocityCrossfade, 0, 0, 64)),
    gainDb: clampNum(raw.gainDb, 0, -48, 12),
    pan: clampNum(raw.pan, 0, -1, 1),
    transposeSemitones: Math.round(clampNum(raw.transposeSemitones, 0, -48, 48)),
    fineTuneCents: Math.round(clampNum(raw.fineTuneCents, 0, -100, 100)),
    loopEnabled: raw.loopEnabled === true,
    loopStartSec,
    loopEndSec,
    adsr: isRecord(raw.adsr)
      ? clampAdsr({
          attackSec: typeof raw.adsr.attackSec === 'number' ? raw.adsr.attackSec : undefined,
          decaySec: typeof raw.adsr.decaySec === 'number' ? raw.adsr.decaySec : undefined,
          sustainLevel: typeof raw.adsr.sustainLevel === 'number' ? raw.adsr.sustainLevel : undefined,
          releaseSec: typeof raw.adsr.releaseSec === 'number' ? raw.adsr.releaseSec : undefined,
        })
      : { ...DEFAULT_ADSR },
  };
}

export function normalizeCustomInstrument(raw: unknown): CustomInstrument | null {
  if (!isRecord(raw)) return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!id) return null;

  const now = new Date().toISOString();
  const zones: SampleZone[] = [];
  if (Array.isArray(raw.zones)) {
    for (const z of raw.zones) {
      const normalized = normalizeSampleZone(z);
      if (normalized) zones.push(normalized);
      if (zones.length >= MAX_ZONES_PER_INSTRUMENT) break;
    }
  }

  return {
    id: id.slice(0, 80),
    name: sanitizeDisplayName(typeof raw.name === 'string' ? raw.name : 'Custom Instrument', 'Custom Instrument'),
    description: sanitizeDisplayName(typeof raw.description === 'string' ? raw.description : '', '', 240),
    category: normalizeCategory(raw.category),
    tags: Array.isArray(raw.tags) ? sanitizeTags(raw.tags.filter((t): t is string => typeof t === 'string')) : [],
    favorite: raw.favorite === true,
    version: Math.max(1, Math.round(clampNum(raw.version, 1, 1, 999))),
    license: sanitizeDisplayName(typeof raw.license === 'string' ? raw.license : '', 'Personal / Unspecified', 120),
    author: sanitizeDisplayName(typeof raw.author === 'string' ? raw.author : '', 'Local User'),
    masterGainDb: clampNum(raw.masterGainDb, 0, -48, 12),
    zones,
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : now,
  };
}

export function normalizeSampleLibraryState(raw: unknown): SampleLibraryState {
  if (!isRecord(raw)) return createEmptySampleLibraryState();

  const samples: SampleAssetRecord[] = [];
  const sampleIds = new Set<string>();
  if (Array.isArray(raw.samples)) {
    for (const entry of raw.samples) {
      const normalized = normalizeSampleRecord(entry);
      if (!normalized || sampleIds.has(normalized.id)) continue;
      sampleIds.add(normalized.id);
      samples.push(normalized);
      if (samples.length >= MAX_SAMPLES_COUNT) break;
    }
  }

  const instruments: CustomInstrument[] = [];
  const instrumentIds = new Set<string>();
  if (Array.isArray(raw.instruments)) {
    for (const entry of raw.instruments) {
      const normalized = normalizeCustomInstrument(entry);
      if (!normalized || instrumentIds.has(normalized.id)) continue;
      instrumentIds.add(normalized.id);
      instruments.push(normalized);
      if (instruments.length >= MAX_INSTRUMENTS_COUNT) break;
    }
  }

  const activeRaw = typeof raw.activeInstrumentId === 'string' ? raw.activeInstrumentId.trim() : null;
  const activeInstrumentId = activeRaw && instrumentIds.has(activeRaw) ? activeRaw : null;

  return {
    schemaVersion: SAMPLE_LIBRARY_SCHEMA_VERSION,
    samples,
    instruments,
    activeInstrumentId,
  };
}

export function loadSampleLibraryState(): SampleLibraryState {
  const storage = getSafeStorage();
  if (!storage) return createEmptySampleLibraryState();
  let raw: string | null = null;
  try {
    raw = storage.getItem(SAMPLE_LIBRARY_KEY);
    if (!raw) return createEmptySampleLibraryState();
    return normalizeSampleLibraryState(JSON.parse(raw));
  } catch {
    if (raw !== null) {
      quarantineRaw(storage, SAMPLE_LIBRARY_KEY, raw);
    }
    return createEmptySampleLibraryState();
  }
}

export function saveSampleLibraryState(state: SampleLibraryState): boolean {
  const storage = getSafeStorage();
  if (!storage) return false;
  try {
    const normalized = normalizeSampleLibraryState(state);
    storage.setItem(SAMPLE_LIBRARY_KEY, JSON.stringify(normalized));
    reportWriteResult(SAMPLE_LIBRARY_KEY, true);
    return true;
  } catch (err) {
    reportWriteResult(SAMPLE_LIBRARY_KEY, false, err instanceof Error ? err.message : String(err));
    return false;
  }
}

export function mergeSampleLibraryStates(
  current: SampleLibraryState,
  incoming: SampleLibraryState
): SampleLibraryState {
  const sampleMap = new Map<string, SampleAssetRecord>();
  for (const s of current.samples) sampleMap.set(s.id, s);
  for (const s of incoming.samples) {
    if (!sampleMap.has(s.id) && sampleMap.size < MAX_SAMPLES_COUNT) {
      sampleMap.set(s.id, s);
    }
  }

  const instMap = new Map<string, CustomInstrument>();
  for (const i of current.instruments) instMap.set(i.id, i);
  for (const i of incoming.instruments) {
    if (!instMap.has(i.id) && instMap.size < MAX_INSTRUMENTS_COUNT) {
      instMap.set(i.id, i);
    }
  }

  const activeCandidate = incoming.activeInstrumentId ?? current.activeInstrumentId;
  return {
    schemaVersion: SAMPLE_LIBRARY_SCHEMA_VERSION,
    samples: Array.from(sampleMap.values()),
    instruments: Array.from(instMap.values()),
    activeInstrumentId: activeCandidate && instMap.has(activeCandidate) ? activeCandidate : null,
  };
}

export function createSampleZoneFromAsset(
  sample: SampleAssetRecord,
  overrides?: Partial<SampleZone>
): SampleZone {
  return {
    id: overrides?.id ?? `zone_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    sampleId: sample.id,
    rootMidi: overrides?.rootMidi ?? sample.detectedRootMidi,
    lowMidi: overrides?.lowMidi ?? Math.max(0, sample.detectedRootMidi - 12),
    highMidi: overrides?.highMidi ?? Math.min(127, sample.detectedRootMidi + 12),
    lowVelocity: overrides?.lowVelocity ?? 1,
    highVelocity: overrides?.highVelocity ?? 127,
    velocityCrossfade: overrides?.velocityCrossfade ?? 0,
    gainDb: overrides?.gainDb ?? 0,
    pan: overrides?.pan ?? 0,
    transposeSemitones: overrides?.transposeSemitones ?? 0,
    fineTuneCents: overrides?.fineTuneCents ?? 0,
    loopEnabled: overrides?.loopEnabled ?? false,
    loopStartSec: overrides?.loopStartSec ?? 0,
    loopEndSec: overrides?.loopEndSec ?? Math.max(0.05, sample.durationSec),
    adsr: clampAdsr(overrides?.adsr),
  };
}

export function createBlankCustomInstrument(name = 'New Custom Instrument'): CustomInstrument {
  const now = new Date().toISOString();
  return {
    id: `inst_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: sanitizeDisplayName(name, 'New Custom Instrument'),
    description: '',
    category: 'keys',
    tags: [],
    favorite: false,
    version: 1,
    license: 'Personal / Unspecified',
    author: 'Local User',
    masterGainDb: 0,
    zones: [],
    createdAt: now,
    updatedAt: now,
  };
}
