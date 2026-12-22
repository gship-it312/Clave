import { zipSync, type Zippable } from 'fflate';
import { isSafeArchiveEntryPath, readZipEntriesWithLimits } from '../utils/zipSafety';
import {
  MAX_CLAVEPACK_ARCHIVE_BYTES,
  MAX_CLAVEPACK_ENTRY_BYTES,
  MAX_CLAVEPACK_FILE_COUNT,
  MAX_CLAVEPACK_METADATA_BYTES,
  MAX_CLAVEPACK_UNCOMPRESSED_BYTES,
  type ClavePackFileEntry,
  type ClavePackManifest,
  type ClavePackMapping,
  type CustomInstrument,
  type SampleAssetRecord,
} from './sampleInstrumentTypes';
import {
  computeSha256Hex,
  extractFileExtension,
  isAllowedSampleExtension,
  isForbiddenArchiveExtension,
  sanitizeDisplayName,
  validateSampleBinary,
} from './sampleValidator';

const MANIFEST_PATH = 'manifest.json';
const MAPPING_PATH = 'mapping.json';
const SAMPLES_PREFIX = 'samples/';

export function isSafeClavePackPath(entryPath: string): boolean {
  return isSafeArchiveEntryPath(entryPath);
}

function fnv1aHex(value: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function safeSampleFileName(sample: SampleAssetRecord): string {
  const safeId = sample.id.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 56) || 'sample';
  const ext = isAllowedSampleExtension(sample.extension) ? sample.extension : 'wav';
  return `${safeId}_${fnv1aHex(sample.id)}.${ext}`;
}

export interface ClavePackExportResult {
  archiveBytes: Uint8Array;
  manifest: ClavePackManifest;
}

export async function exportClavePack(params: {
  instrument: CustomInstrument;
  samples: readonly SampleAssetRecord[];
  sampleBytesById: ReadonlyMap<string, Uint8Array>;
  license?: string;
  sourceAttribution?: string;
}): Promise<ClavePackExportResult> {
  const usedSampleIds = new Set(params.instrument.zones.map((z) => z.sampleId));
  const includedSamples = params.samples.filter((s) => usedSampleIds.has(s.id));

  const encoder = new TextEncoder();
  const files: Zippable = {};
  const manifestFiles: ClavePackFileEntry[] = [];
  const exportedSamples: SampleAssetRecord[] = [];
  const usedArchivePaths = new Set<string>();
  const exportedSampleIds = new Set<string>();

  for (const sample of includedSamples) {
    if (exportedSampleIds.has(sample.id)) {
      throw new Error(`Duplicate sample ID "${sample.id}" cannot be exported in a single .clavepack.`);
    }
    exportedSampleIds.add(sample.id);
    const raw = params.sampleBytesById.get(sample.id);
    if (!raw) {
      throw new Error(`Missing audio data for sample "${sample.name}".`);
    }
    const check = validateSampleBinary({
      fileName: sample.fileName,
      mimeType: sample.mimeType,
      bytes: raw,
      durationSec: sample.durationSec,
    });
    if (!check.ok) {
      throw new Error(`Cannot export sample "${sample.name}": ${check.errors[0]}`);
    }
    const sha256 = await computeSha256Hex(raw);
    const archivePath = `${SAMPLES_PREFIX}${safeSampleFileName(sample)}`;
    if (usedArchivePaths.has(archivePath)) {
      throw new Error(`Archive path collision for "${archivePath}".`);
    }
    usedArchivePaths.add(archivePath);
    files[archivePath] = raw;
    manifestFiles.push({
      path: archivePath,
      sha256,
      sizeBytes: raw.byteLength,
      mimeType: check.normalizedMimeType ?? sample.mimeType,
    });
    exportedSamples.push({
      ...sample,
      sha256,
      sizeBytes: raw.byteLength,
    });
  }

  const manifest: ClavePackManifest = {
    format: 'clavepack',
    version: 1,
    name: sanitizeDisplayName(params.instrument.name, 'Custom Instrument'),
    author: sanitizeDisplayName(params.instrument.author, 'Local User'),
    license: sanitizeDisplayName(params.license ?? params.instrument.license, 'Personal / Unspecified', 120),
    sourceAttribution: sanitizeDisplayName(params.sourceAttribution ?? '', 'Local user import', 160),
    createdAt: new Date().toISOString(),
    files: manifestFiles,
  };

  const mapping: ClavePackMapping = {
    instrument: params.instrument,
    samples: exportedSamples,
  };

  files[MANIFEST_PATH] = encoder.encode(JSON.stringify(manifest, null, 2));
  files[MAPPING_PATH] = encoder.encode(JSON.stringify(mapping, null, 2));

  const archiveBytes = zipSync(files, { level: 0 });
  if (archiveBytes.byteLength > MAX_CLAVEPACK_ARCHIVE_BYTES) {
    throw new Error(
      `Archive exceeds ${Math.round(MAX_CLAVEPACK_ARCHIVE_BYTES / (1024 * 1024))} MB safety limit.`
    );
  }
  return { archiveBytes, manifest };
}

export interface VerifiedClavePackImport {
  manifest: ClavePackManifest;
  instrument: CustomInstrument;
  samples: SampleAssetRecord[];
  sampleBytesById: Map<string, Uint8Array>;
  warnings: string[];
}

export function resolveNonCollidingClavePackImport(
  verified: VerifiedClavePackImport,
  existingSampleIds: ReadonlySet<string>,
  existingInstrumentIds: ReadonlySet<string> = new Set()
): VerifiedClavePackImport {
  const occupiedSampleIds = new Set(existingSampleIds);
  const sampleIdMap = new Map<string, string>();
  const remappedSamples: SampleAssetRecord[] = [];
  const remappedBytesById = new Map<string, Uint8Array>();

  for (const sample of verified.samples) {
    let targetId = sample.id;
    if (occupiedSampleIds.has(targetId)) {
      let suffix = 1;
      while (occupiedSampleIds.has(`${sample.id}_imp_${suffix}`)) {
        suffix += 1;
      }
      targetId = `${sample.id}_imp_${suffix}`;
    }
    occupiedSampleIds.add(targetId);
    sampleIdMap.set(sample.id, targetId);
    remappedSamples.push(targetId === sample.id ? sample : { ...sample, id: targetId });
    const bytes = verified.sampleBytesById.get(sample.id);
    if (bytes) {
      remappedBytesById.set(targetId, bytes);
    }
  }

  let instrumentId = verified.instrument.id;
  if (existingInstrumentIds.has(instrumentId)) {
    let suffix = 1;
    while (existingInstrumentIds.has(`${verified.instrument.id}_imp_${suffix}`)) {
      suffix += 1;
    }
    instrumentId = `${verified.instrument.id}_imp_${suffix}`;
  }

  const remappedInstrument: CustomInstrument = {
    ...verified.instrument,
    id: instrumentId,
    zones: verified.instrument.zones.map((zone) => ({
      ...zone,
      sampleId: sampleIdMap.get(zone.sampleId) ?? zone.sampleId,
    })),
  };

  return {
    ...verified,
    instrument: remappedInstrument,
    samples: remappedSamples,
    sampleBytesById: remappedBytesById,
  };
}

export async function importClavePack(buffer: ArrayBuffer | Uint8Array): Promise<VerifiedClavePackImport> {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.byteLength === 0) {
    throw new Error('The .clavepack archive is empty.');
  }
  if (bytes.byteLength > MAX_CLAVEPACK_ARCHIVE_BYTES) {
    throw new Error(
      `The .clavepack archive exceeds ${Math.round(MAX_CLAVEPACK_ARCHIVE_BYTES / (1024 * 1024))} MB limit.`
    );
  }

  let totalDeclaredUncompressedBytes = 0;
  const metadataLimitLabel = Math.round(MAX_CLAVEPACK_METADATA_BYTES / (1024 * 1024));
  const entryLimitLabel = Math.round(MAX_CLAVEPACK_ENTRY_BYTES / (1024 * 1024));
  const totalLimitLabel = Math.round(MAX_CLAVEPACK_UNCOMPRESSED_BYTES / (1024 * 1024));

  const entries = readZipEntriesWithLimits(bytes, {
    maxFileCount: MAX_CLAVEPACK_FILE_COUNT,
    maxTotalBytes: MAX_CLAVEPACK_UNCOMPRESSED_BYTES,
    onFileCountLimitExceeded: (maxCount) =>
      new Error(`Archive contains more than ${maxCount} files.`),
    onDuplicateEntry: (entryName) =>
      new Error(`Archive contains duplicate file path "${entryName}".`),
    onEntryLimitExceeded: (entryName, limitBytes) =>
      limitBytes === MAX_CLAVEPACK_METADATA_BYTES
        ? new Error(`Archive metadata exceeds ${metadataLimitLabel} MB limit: "${entryName}".`)
        : new Error(`Archive entry exceeds ${entryLimitLabel} MB limit: "${entryName}".`),
    onTotalLimitExceeded: () =>
      new Error(`Archive uncompressed payload exceeds ${totalLimitLabel} MB limit.`),
    getEntryLimit: (entryName, declaredSize) => {
      if (!isSafeClavePackPath(entryName)) {
        throw new Error(`Unsafe file path rejected: "${entryName}".`);
      }
      const ext = extractFileExtension(entryName);
      if (ext && isForbiddenArchiveExtension(ext)) {
        throw new Error(`Executable or script file rejected: "${entryName}".`);
      }
      const isMetadata = entryName === MANIFEST_PATH || entryName === MAPPING_PATH;
      if (!isMetadata && !entryName.startsWith(SAMPLES_PREFIX)) {
        throw new Error(`Unexpected entry outside manifest/mapping/samples rejected: "${entryName}".`);
      }
      if (typeof declaredSize === 'number' && Number.isFinite(declaredSize) && declaredSize > 0) {
        if (isMetadata && declaredSize > MAX_CLAVEPACK_METADATA_BYTES) {
          throw new Error(`Archive metadata exceeds ${metadataLimitLabel} MB limit: "${entryName}".`);
        }
        if (declaredSize > MAX_CLAVEPACK_ENTRY_BYTES) {
          throw new Error(`Archive entry exceeds ${entryLimitLabel} MB limit: "${entryName}".`);
        }
        totalDeclaredUncompressedBytes += declaredSize;
        if (totalDeclaredUncompressedBytes > MAX_CLAVEPACK_UNCOMPRESSED_BYTES) {
          throw new Error(`Archive uncompressed payload exceeds ${totalLimitLabel} MB limit.`);
        }
      }
      return isMetadata ? MAX_CLAVEPACK_METADATA_BYTES : MAX_CLAVEPACK_ENTRY_BYTES;
    },
  });

  const manifestBytes = entries[MANIFEST_PATH];
  const mappingBytes = entries[MAPPING_PATH];
  if (!manifestBytes || !mappingBytes) {
    throw new Error('Invalid .clavepack archive: missing manifest.json or mapping.json.');
  }

  const decoder = new TextDecoder();
  let manifestRaw: unknown;
  let mappingRaw: unknown;
  try {
    manifestRaw = JSON.parse(decoder.decode(manifestBytes));
    mappingRaw = JSON.parse(decoder.decode(mappingBytes));
  } catch {
    throw new Error('Invalid .clavepack archive: corrupt JSON metadata.');
  }

  if (
    !manifestRaw ||
    typeof manifestRaw !== 'object' ||
    (manifestRaw as ClavePackManifest).format !== 'clavepack' ||
    (manifestRaw as ClavePackManifest).version !== 1 ||
    !Array.isArray((manifestRaw as ClavePackManifest).files)
  ) {
    throw new Error('Unsupported or invalid .clavepack manifest.');
  }
  const manifest = manifestRaw as ClavePackManifest;

  if (
    !mappingRaw ||
    typeof mappingRaw !== 'object' ||
    !(mappingRaw as ClavePackMapping).instrument ||
    typeof (mappingRaw as ClavePackMapping).instrument !== 'object' ||
    !Array.isArray((mappingRaw as ClavePackMapping).instrument.zones) ||
    !Array.isArray((mappingRaw as ClavePackMapping).samples)
  ) {
    throw new Error('Unsupported or invalid .clavepack mapping.');
  }
  const mapping = mappingRaw as ClavePackMapping;

  const warnings: string[] = [];
  if (!manifest.license || /unspecified/i.test(manifest.license)) {
    warnings.push('No redistribution license declared — treat imported audio as personal local use only.');
  }

  const manifestByPath = new Map<string, ClavePackFileEntry>();
  for (const fileMeta of manifest.files) {
    if (!fileMeta || typeof fileMeta.path !== 'string' || !isSafeClavePackPath(fileMeta.path)) {
      throw new Error('Manifest contains an invalid file path.');
    }
    if (manifestByPath.has(fileMeta.path)) {
      throw new Error(`Manifest contains duplicate file path "${fileMeta.path}".`);
    }
    if (!fileMeta.path.startsWith(SAMPLES_PREFIX)) {
      throw new Error(`Manifest sample path must reside under "${SAMPLES_PREFIX}": "${fileMeta.path}".`);
    }
    const ext = extractFileExtension(fileMeta.path);
    if (!isAllowedSampleExtension(ext)) {
      throw new Error(`Manifest references unsupported audio extension ".${ext}".`);
    }
    const entryBytes = entries[fileMeta.path];
    if (!entryBytes) {
      throw new Error(`Manifest file missing from archive: "${fileMeta.path}".`);
    }
    if (entryBytes.byteLength !== fileMeta.sizeBytes) {
      throw new Error(`Size mismatch for "${fileMeta.path}".`);
    }
    const check = validateSampleBinary({
      fileName: fileMeta.path,
      mimeType: fileMeta.mimeType,
      bytes: entryBytes,
    });
    if (!check.ok) {
      throw new Error(`Invalid audio file "${fileMeta.path}": ${check.errors[0]}`);
    }
    const actualSha = await computeSha256Hex(entryBytes);
    if (typeof fileMeta.sha256 !== 'string' || actualSha !== fileMeta.sha256.toLowerCase()) {
      throw new Error(`Checksum verification failed for "${fileMeta.path}".`);
    }
    manifestByPath.set(fileMeta.path, fileMeta);
  }

  // Ensure no unmanifested sample files snuck into samples/
  for (const key of Object.keys(entries)) {
    if (key.startsWith(SAMPLES_PREFIX) && !manifestByPath.has(key)) {
      throw new Error(`Unlisted file rejected in archive: "${key}".`);
    }
  }

  const sampleBytesById = new Map<string, Uint8Array>();
  const resolvedPaths = new Set<string>();
  for (const sample of mapping.samples) {
    if (!sample || typeof sample.id !== 'string' || sample.id.trim().length === 0) {
      throw new Error('Mapping contains a sample with an empty ID.');
    }
    if (sampleBytesById.has(sample.id)) {
      throw new Error(`Mapping contains duplicate sample ID "${sample.id}".`);
    }
    const expectedPath = `${SAMPLES_PREFIX}${safeSampleFileName(sample)}`;
    if (resolvedPaths.has(expectedPath)) {
      throw new Error(`Archive sample path collision at "${expectedPath}".`);
    }
    resolvedPaths.add(expectedPath);
    const fileBytes = entries[expectedPath];
    if (!fileBytes) {
      throw new Error(`Sample "${sample.name}" missing from archive at "${expectedPath}".`);
    }
    sampleBytesById.set(sample.id, fileBytes);
  }

  const importedSampleIds = new Set(mapping.samples.map((s) => s.id));
  for (const zone of mapping.instrument.zones) {
    if (!zone || typeof zone.sampleId !== 'string' || !importedSampleIds.has(zone.sampleId)) {
      throw new Error(
        `Instrument zone "${zone?.id ?? 'unknown'}" references missing sample "${zone?.sampleId ?? ''}".`
      );
    }
  }

  return {
    manifest: {
      ...manifest,
      name: sanitizeDisplayName(manifest.name, 'Imported Instrument'),
      author: sanitizeDisplayName(manifest.author, 'Unknown'),
      license: sanitizeDisplayName(manifest.license, 'Personal / Unspecified', 120),
      sourceAttribution: sanitizeDisplayName(manifest.sourceAttribution, '', 160),
    },
    instrument: {
      ...mapping.instrument,
      name: sanitizeDisplayName(mapping.instrument.name, 'Imported Instrument'),
      description: sanitizeDisplayName(mapping.instrument.description ?? '', '', 240),
      license: sanitizeDisplayName(mapping.instrument.license ?? manifest.license, 'Personal / Unspecified', 120),
      author: sanitizeDisplayName(mapping.instrument.author ?? manifest.author, 'Unknown'),
    },
    samples: mapping.samples.map((s) => ({
      ...s,
      name: sanitizeDisplayName(s.name, s.fileName),
      license: sanitizeDisplayName(s.license || manifest.license, 'Personal / Unspecified', 120),
      sourceAttribution: sanitizeDisplayName(s.sourceAttribution || manifest.sourceAttribution, '', 160),
    })),
    sampleBytesById,
    warnings,
  };
}
