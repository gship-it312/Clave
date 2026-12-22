import React from 'react';
import { Download, Layers, Plus, Trash2, Volume2 } from 'lucide-react';
import type {
  CustomInstrument,
  SampleAssetRecord,
  SampleZone,
} from '../../audio/sampleInstrumentTypes';

export interface InstrumentCreatorTabProps {
  instruments: CustomInstrument[];
  samples: SampleAssetRecord[];
  activeInstrument: CustomInstrument | null;
  activePlaybackInstrumentId: string | null;
  busy: boolean;
  onSelectInstrument: (instrumentId: string) => void;
  onUpdateInstrument: (instrumentId: string, patch: Partial<CustomInstrument>) => void;
  onDeleteInstrument: (instrumentId: string) => void;
  onAuditionInstrumentNote: (midi: number) => void;
  onExportClavePack: (instrument: CustomInstrument) => void;
  onAddZone: (instrument: CustomInstrument) => void;
  onUpdateZone: (
    instrument: CustomInstrument,
    zoneId: string,
    patch: Partial<SampleZone>
  ) => void;
  onRemoveZone: (instrument: CustomInstrument, zoneId: string) => void;
}

export const InstrumentCreatorTab: React.FC<InstrumentCreatorTabProps> = ({
  instruments,
  samples,
  activeInstrument,
  activePlaybackInstrumentId,
  busy,
  onSelectInstrument,
  onUpdateInstrument,
  onDeleteInstrument,
  onAuditionInstrumentNote,
  onExportClavePack,
  onAddZone,
  onUpdateZone,
  onRemoveZone,
}) => {
  return (
    <div className="space-y-4">
      {instruments.length === 0 ? (
        <div className="text-center py-8 text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
          No custom instruments yet. Create one to map samples across key ranges, velocity layers, loops, and ADSR envelopes.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="space-y-2 border border-slate-200 dark:border-slate-800 rounded-lg p-3">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide">
              Library Instruments
            </p>
            {instruments.map((inst) => (
              <button
                key={inst.id}
                type="button"
                onClick={() => onSelectInstrument(inst.id)}
                className={`w-full text-left px-3 py-2 rounded-lg border text-xs transition-colors ${
                  activeInstrument?.id === inst.id
                    ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30 text-blue-800 dark:text-blue-200'
                    : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
                }`}
              >
                <div className="font-semibold truncate">{inst.name}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {inst.zones.length} zone{inst.zones.length === 1 ? '' : 's'} · {inst.license}
                  {activePlaybackInstrumentId === inst.id ? ' · Active' : ''}
                </div>
              </button>
            ))}
          </div>

          {activeInstrument && (
            <div className="lg:col-span-2 space-y-4 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex-1 min-w-[200px] grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <label className="space-y-1">
                    <span className="text-slate-500 dark:text-slate-400">Instrument name</span>
                    <input
                      type="text"
                      value={activeInstrument.name}
                      onChange={(e) =>
                        onUpdateInstrument(activeInstrument.id, { name: e.target.value })
                      }
                      className="w-full rounded border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1 text-slate-900 dark:text-slate-100"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-500 dark:text-slate-400">License</span>
                    <input
                      type="text"
                      value={activeInstrument.license}
                      onChange={(e) =>
                        onUpdateInstrument(activeInstrument.id, { license: e.target.value })
                      }
                      className="w-full rounded border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1 text-slate-900 dark:text-slate-100"
                    />
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onAuditionInstrumentNote(60)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Volume2 className="w-3.5 h-3.5" /> Play C4
                  </button>
                  <button
                    type="button"
                    disabled={busy || activeInstrument.zones.length === 0}
                    onClick={() => onExportClavePack(activeInstrument)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" /> Export .clavepack
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteInstrument(activeInstrument.id)}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600"
                    aria-label={`Delete instrument ${activeInstrument.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  Key &amp; Velocity Zones ({activeInstrument.zones.length})
                </span>
                <button
                  type="button"
                  onClick={() => onAddZone(activeInstrument)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Zone
                </button>
              </div>

              {activeInstrument.zones.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                  Add a zone to map an imported sample to a MIDI key range, velocity layer, loop, and ADSR envelope.
                </p>
              ) : (
                <div className="space-y-3">
                  {activeInstrument.zones.map((zone) => (
                    <div
                      key={zone.id}
                      className="p-3 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 space-y-2 text-[11px]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <select
                          aria-label="Zone sample"
                          value={zone.sampleId}
                          onChange={(e) =>
                            onUpdateZone(activeInstrument, zone.id, { sampleId: e.target.value })
                          }
                          className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-800 dark:text-slate-100"
                        >
                          {samples.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => onRemoveZone(activeInstrument, zone.id)}
                          className="text-slate-400 hover:text-rose-600"
                          aria-label="Remove zone"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
                        <label className="space-y-0.5">
                          <span className="text-slate-500">Root</span>
                          <input
                            type="number"
                            min={0}
                            max={127}
                            value={zone.rootMidi}
                            onChange={(e) =>
                              onUpdateZone(activeInstrument, zone.id, {
                                rootMidi: Math.max(0, Math.min(127, Number(e.target.value) || 60)),
                              })
                            }
                            className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 font-mono"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-slate-500">Low Key</span>
                          <input
                            type="number"
                            min={0}
                            max={zone.highMidi}
                            value={zone.lowMidi}
                            onChange={(e) =>
                              onUpdateZone(activeInstrument, zone.id, {
                                lowMidi: Math.max(0, Math.min(zone.highMidi, Number(e.target.value) || 0)),
                              })
                            }
                            className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 font-mono"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-slate-500">High Key</span>
                          <input
                            type="number"
                            min={zone.lowMidi}
                            max={127}
                            value={zone.highMidi}
                            onChange={(e) =>
                              onUpdateZone(activeInstrument, zone.id, {
                                highMidi: Math.max(zone.lowMidi, Math.min(127, Number(e.target.value) || 127)),
                              })
                            }
                            className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 font-mono"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-slate-500">Vel Low–High</span>
                          <div className="flex gap-1">
                            <input
                              type="number"
                              min={1}
                              max={zone.highVelocity}
                              value={zone.lowVelocity}
                              onChange={(e) =>
                                onUpdateZone(activeInstrument, zone.id, {
                                  lowVelocity: Math.max(1, Math.min(zone.highVelocity, Number(e.target.value) || 1)),
                                })
                              }
                              className="w-1/2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1 py-0.5 font-mono"
                            />
                            <input
                              type="number"
                              min={zone.lowVelocity}
                              max={127}
                              value={zone.highVelocity}
                              onChange={(e) =>
                                onUpdateZone(activeInstrument, zone.id, {
                                  highVelocity: Math.max(zone.lowVelocity, Math.min(127, Number(e.target.value) || 127)),
                                })
                              }
                              className="w-1/2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1 py-0.5 font-mono"
                            />
                          </div>
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-slate-500">Vel Xfade</span>
                          <input
                            type="number"
                            min={0}
                            max={64}
                            value={zone.velocityCrossfade}
                            onChange={(e) =>
                              onUpdateZone(activeInstrument, zone.id, {
                                velocityCrossfade: Math.max(0, Math.min(64, Number(e.target.value) || 0)),
                              })
                            }
                            className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 font-mono"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-slate-500">Gain dB / Pan</span>
                          <div className="flex gap-1">
                            <input
                              type="number"
                              min={-48}
                              max={12}
                              step={1}
                              value={zone.gainDb}
                              onChange={(e) =>
                                onUpdateZone(activeInstrument, zone.id, {
                                  gainDb: Math.max(-48, Math.min(12, Number(e.target.value) || 0)),
                                })
                              }
                              className="w-1/2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1 py-0.5 font-mono"
                            />
                            <input
                              type="number"
                              min={-1}
                              max={1}
                              step={0.1}
                              value={zone.pan}
                              onChange={(e) =>
                                onUpdateZone(activeInstrument, zone.id, {
                                  pan: Math.max(-1, Math.min(1, Number(e.target.value) || 0)),
                                })
                              }
                              className="w-1/2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1 py-0.5 font-mono"
                            />
                          </div>
                        </label>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-1">
                        <label className="space-y-0.5">
                          <span className="text-slate-500">Transpose</span>
                          <input
                            type="number"
                            min={-48}
                            max={48}
                            value={zone.transposeSemitones}
                            onChange={(e) =>
                              onUpdateZone(activeInstrument, zone.id, {
                                transposeSemitones: Math.max(-48, Math.min(48, Number(e.target.value) || 0)),
                              })
                            }
                            className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 font-mono"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-slate-500">Attack (s)</span>
                          <input
                            type="number"
                            min={0.001}
                            max={4}
                            step={0.005}
                            value={zone.adsr.attackSec}
                            onChange={(e) =>
                              onUpdateZone(activeInstrument, zone.id, {
                                adsr: { ...zone.adsr, attackSec: Math.max(0.001, Number(e.target.value) || 0.005) },
                              })
                            }
                            className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 font-mono"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-slate-500">Decay (s)</span>
                          <input
                            type="number"
                            min={0.01}
                            max={10}
                            step={0.05}
                            value={zone.adsr.decaySec}
                            onChange={(e) =>
                              onUpdateZone(activeInstrument, zone.id, {
                                adsr: { ...zone.adsr, decaySec: Math.max(0.01, Number(e.target.value) || 0.35) },
                              })
                            }
                            className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 font-mono"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-slate-500">Sustain</span>
                          <input
                            type="number"
                            min={0}
                            max={1}
                            step={0.05}
                            value={zone.adsr.sustainLevel}
                            onChange={(e) =>
                              onUpdateZone(activeInstrument, zone.id, {
                                adsr: { ...zone.adsr, sustainLevel: Math.max(0, Math.min(1, Number(e.target.value) || 0)) },
                              })
                            }
                            className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 font-mono"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-slate-500">Release (s)</span>
                          <input
                            type="number"
                            min={0.01}
                            max={10}
                            step={0.05}
                            value={zone.adsr.releaseSec}
                            onChange={(e) =>
                              onUpdateZone(activeInstrument, zone.id, {
                                adsr: { ...zone.adsr, releaseSec: Math.max(0.01, Number(e.target.value) || 0.25) },
                              })
                            }
                            className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 font-mono"
                          />
                        </label>
                        <label className="flex items-end gap-1.5 pb-1 text-slate-600 dark:text-slate-300">
                          <input
                            type="checkbox"
                            checked={zone.loopEnabled}
                            onChange={(e) =>
                              onUpdateZone(activeInstrument, zone.id, { loopEnabled: e.target.checked })
                            }
                          />
                          Loop
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
