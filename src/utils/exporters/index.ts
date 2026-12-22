import { ensureMusicDocument, type UniversalMusicDocument } from '../../musicModel';
import type { Piece } from '../../types/music';

export { exportPieceAsMusicXml } from './musicXmlExporter';
export { exportPieceAsMidi } from './midiExporter';

/**
 * Exports a `Piece` or `UniversalMusicDocument` as canonical versioned
 * Universal Music Document (v1) JSON.
 */
export function exportUniversalMusicDocumentJson(input: Piece | UniversalMusicDocument): string {
  return JSON.stringify(ensureMusicDocument(input), null, 2);
}
