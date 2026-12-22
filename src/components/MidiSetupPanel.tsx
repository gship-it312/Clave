import React, { useState } from 'react';
import { Activity, Cable, CheckCircle2, Download, ExternalLink, Info, Keyboard, RefreshCw, Trash2, Usb } from 'lucide-react';
import { LastMidiMessage, MidiDeviceInfo } from '../types/music';
import { useLastMidiMessage } from '../midi/lastMessageStore';
import type {
  ActiveHeldNoteDetail,
  MidiDiagnosticSnapshot,
  NormalizedMidiLogEntry,
  SustainDiagnostics,
} from '../midi/midiEventNormalizer';
import { midiToNoteName } from '../utils/musicTheory';
import { MidiStatus } from '../midi/useWebMidi';
import { detectMidiUnsupportedPlatform } from '../midi/midiBrowserHint';
import { exportJsonFile } from '../utils/downloadBackup';
import { SampleManagerPanel } from './SampleManagerPanel';
import type { ActiveLocaleCode } from '../i18n';
import { MicrophoneAnalysisPanel } from './MicrophoneAnalysisPanel';

interface MidiSetupPanelProps {
  status: MidiStatus;
  devices: MidiDeviceInfo[];
  selectedDeviceId: string;
  onSelectDevice: (id: string) => void;
  lastMessage?: LastMidiMessage | null;
  errorMessage: string | null;
  sustainActive: boolean;
  sustainDiagnostics?: SustainDiagnostics;
  sustainThreshold?: number;
  sustainConsumerActive?: boolean;
  sustainDeliveryCount?: number;
  lastDeliveredSustainAtMs?: number | null;
  lastDeliveredSustainSource?: string | null;
  activeNoteCount?: number;
  activeNotesDetail?: ActiveHeldNoteDetail[];
  recentNormalizedEvents?: NormalizedMidiLogEntry[];
  onChangeSustainThreshold?: (threshold: number) => void;
  onReleaseStuckPedal?: () => void;
  onClearDiagnostics?: () => void;
  onBuildDiagnosticSnapshot?: () => MidiDiagnosticSnapshot;
  onConnectMidi: () => void;
  locale?: ActiveLocaleCode;
}

const SUSTAIN_THRESHOLD_PRESETS = [32, 64, 96] as const;

export const MidiSetupPanel: React.FC<MidiSetupPanelProps> = ({
  status,
  devices,
  selectedDeviceId,
  onSelectDevice,
  lastMessage: lastMessageProp,
  errorMessage,
  sustainActive,
  sustainDiagnostics,
  sustainThreshold = 64,
  sustainConsumerActive = false,
  sustainDeliveryCount = 0,
  lastDeliveredSustainAtMs = null,
  lastDeliveredSustainSource = null,
  activeNoteCount = 0,
  activeNotesDetail = [],
  recentNormalizedEvents = [],
  onChangeSustainThreshold,
  onReleaseStuckPedal,
  onClearDiagnostics,
  onBuildDiagnosticSnapshot,
  onConnectMidi,
  locale = 'en',
}) => {
  const [showDiagnostics, setShowDiagnostics] = useState<boolean>(true);
  const [exportStatusMessage, setExportStatusMessage] = useState<string | null>(null);
  const liveLastMessage = useLastMidiMessage();
  const lastMessage = lastMessageProp !== undefined ? lastMessageProp : liveLastMessage;
  const activeThreshold = sustainDiagnostics?.threshold ?? sustainThreshold;
  const effectiveSustainActive = sustainDiagnostics?.active ?? sustainActive;
  const selectedDeviceLabel =
    selectedDeviceId === 'all'
      ? 'All Connected Devices (merged)'
      : devices.find((d) => d.id === selectedDeviceId)?.name ?? selectedDeviceId;

  const unsupportedPlatform = status === 'unsupported' ? detectMidiUnsupportedPlatform() : null;

  const statusLabel =
    status === 'connected'
      ? `${devices.length} USB MIDI ${devices.length === 1 ? 'device' : 'devices'} active`
      : status === 'ready-no-device'
        ? 'MIDI access granted · No keyboard detected yet'
        : status === 'requesting'
          ? 'Requesting browser MIDI permission...'
          : status === 'denied'
            ? 'MIDI permission declined'
            : status === 'unsupported'
              ? 'Web MIDI unsupported in this browser'
              : 'Ready to scan for USB MIDI keyboards';

  const handleExportDiagnostics = async () => {
    const snapshot: MidiDiagnosticSnapshot = onBuildDiagnosticSnapshot
      ? onBuildDiagnosticSnapshot()
      : {
          exportedAtIso: new Date().toISOString(),
          status,
          selectedDeviceId,
          activeNoteCount,
          activeNotes: activeNotesDetail,
          sustain: sustainDiagnostics ?? {
            active: effectiveSustainActive,
            lastRawValue: null,
            lastChannel: null,
            lastDeviceId: null,
            lastEventTimestampMs: null,
            eventCount: 0,
            threshold: activeThreshold,
          },
          recentEvents: recentNormalizedEvents,
        };
    const json = JSON.stringify(snapshot, null, 2);
    const result = await exportJsonFile(
      `clave-midi-diagnostics-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`,
      json
    );
    if (result.ok) {
      setExportStatusMessage(
        result.method === 'capacitor-share'
          ? 'Prepared diagnostic snapshot via share sheet (ephemeral, not stored in history).'
          : 'Exported diagnostic snapshot JSON (ephemeral, not stored in history).'
      );
    } else if (!result.cancelled) {
      setExportStatusMessage(result.error || 'Unable to export diagnostic snapshot.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            USB MIDI &amp; Input Setup
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Connect any class-compliant USB MIDI keyboard, digital piano, or use touch and QWERTY input offline.
          </p>
        </div>

        <button
          type="button"
          onClick={onConnectMidi}
          disabled={status === 'unsupported' || status === 'requesting'}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
        >
          {status === 'connected' ? (
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
          ) : (
            <Usb className="w-4 h-4" aria-hidden="true" />
          )}
          {status === 'connected' ? 'Rescan Devices' : 'Connect USB MIDI'}
        </button>
      </div>

      {status === 'unsupported' && unsupportedPlatform && (
        <section
          aria-label="Browser MIDI Compatibility Guidance"
          data-testid="midi-unsupported-hint"
          className="rounded-2xl border border-amber-200/90 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/20 p-5 space-y-3"
        >
          <div className="flex items-start gap-3">
            <Info className="w-5 h-5 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-2 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed min-w-0 flex-1">
              {unsupportedPlatform === 'ios-webkit' && (
                <>
                  <h2 className="text-sm sm:text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                    Web MIDI on iPhone &amp; iPad
                  </h2>
                  <p>
                    Browsers on iOS and iPadOS (including Safari, Chrome, and Firefox on iOS) use WebKit, which does not include the Web MIDI API.
                  </p>
                  <p className="text-slate-600 dark:text-slate-300">
                    To connect a USB or Bluetooth MIDI keyboard, open Clave inside{' '}
                    <strong className="text-slate-900 dark:text-slate-100">Web MIDI Browser</strong> from the App Store — or continue right away using the on-screen touch keys or{' '}
                    <strong className="text-slate-900 dark:text-slate-100">Microphone Analysis</strong> below.
                  </p>
                </>
              )}

              {unsupportedPlatform === 'macos-safari' && (
                <>
                  <h2 className="text-sm sm:text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                    Web MIDI on Safari (macOS)
                  </h2>
                  <p>
                    Safari does not include native Web MIDI support. To use a USB MIDI keyboard or digital piano right away, open Clave in{' '}
                    <strong className="text-slate-900 dark:text-slate-100">Chrome, Edge, or Firefox</strong> (Firefox 108+), or install the optional third-party CoreMIDI-backed{' '}
                    <strong className="text-slate-900 dark:text-slate-100">Web MIDI for Safari</strong> extension (Safari 18.4+).
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <a
                      href="https://triglavmodular.hu/mods/safari-webmidi/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3.5 py-2 text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors min-h-[44px]"
                    >
                      Web MIDI for Safari extension
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                    <span className="text-xs text-slate-600 dark:text-slate-400">
                      Touch keys, QWERTY input, and Microphone Analysis also work immediately without an extension.
                    </span>
                  </div>
                </>
              )}

              {unsupportedPlatform === 'other' && (
                <>
                  <h2 className="text-sm sm:text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                    Web MIDI Not Available in This Browser
                  </h2>
                  <p>
                    For direct USB MIDI keyboard and sustain pedal input, open Clave in{' '}
                    <strong className="text-slate-900 dark:text-slate-100">Chrome, Edge, or Firefox</strong> (Firefox 108+), or continue practicing immediately offline using touch keys, QWERTY keyboard input, or{' '}
                    <strong className="text-slate-900 dark:text-slate-100">Microphone Analysis</strong> below.
                  </p>
                </>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Main Status & Live Monitor Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Connected Hardware Card */}
        <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Cable className="w-5 h-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Hardware MIDI Inputs
              </h2>
            </div>
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              {statusLabel}
            </span>
          </div>

          {errorMessage && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 p-3.5 text-xs text-rose-800 dark:text-rose-200">
              {errorMessage}
            </div>
          )}

          {devices.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#E4E7EC] dark:border-[#222938] bg-slate-50/70 dark:bg-[#0B0E14] p-6 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                No USB MIDI keyboard detected
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
                Plug your piano or controller via USB (or USB-C / OTG adapter on mobile &amp; tablets), then tap{' '}
                <strong>Connect USB MIDI</strong>.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              <label className="flex items-center justify-between rounded-xl border border-[#E4E7EC] dark:border-[#222938] p-3.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 min-h-[48px]">
                <div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Listen to All Connected Devices
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Merges all active USB &amp; virtual MIDI channels
                  </div>
                </div>
                <input
                  type="radio"
                  name="midi-device"
                  checked={selectedDeviceId === 'all'}
                  onChange={() => onSelectDevice('all')}
                  className="h-4 w-4 text-blue-600"
                />
              </label>

              {devices.map((dev) => (
                <label
                  key={dev.id}
                  className="flex items-center justify-between rounded-xl border border-[#E4E7EC] dark:border-[#222938] p-3.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 min-h-[48px]"
                >
                  <div className="flex items-center gap-3">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <div>
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {dev.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {dev.manufacturer} · {dev.state}
                      </div>
                    </div>
                  </div>
                  <input
                    type="radio"
                    name="midi-device"
                    checked={selectedDeviceId === dev.id}
                    onChange={() => onSelectDevice(dev.id)}
                    className="h-4 w-4 text-blue-600"
                  />
                </label>
              ))}
            </div>
          )}
        </div>

        {/* Live Signal Monitor & CC64 Sustain Diagnostics */}
        <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Live Signal Monitor
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                Sustain CC64: {effectiveSustainActive ? 'Down' : 'Up'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-[#E4E7EC] dark:border-[#222938] p-3.5">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Last Event</div>
                <div className="mt-1 text-lg font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {lastMessage ? lastMessage.noteName : '—'}
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-[#E4E7EC] dark:border-[#222938] p-3.5">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">MIDI Note</div>
                <div className="mt-1 text-lg font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {lastMessage ? lastMessage.midi : '—'}
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-[#E4E7EC] dark:border-[#222938] p-3.5">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Velocity</div>
                <div className="mt-1 text-lg font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {lastMessage ? lastMessage.velocity : '—'}
                </div>
              </div>
            </div>

            {/* Velocity meter bar */}
            <div>
              <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                <span>Touch Dynamics</span>
                <span className="font-mono tabular-nums">
                  {lastMessage ? `${Math.round((lastMessage.velocity / 127) * 100)}%` : '0%'}
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-slate-100 dark:bg-[#0B0E14] overflow-hidden">
                <div
                  className="h-full rounded-full bg-blue-600 dark:bg-blue-500 transition-all duration-100"
                  style={{ width: `${lastMessage ? (lastMessage.velocity / 127) * 100 : 0}%` }}
                />
              </div>
            </div>

            {/* CC64 Sustain Pedal Diagnostics & Threshold */}
            <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50/70 dark:bg-[#0B0E14] p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Sustain Pedal (CC64) Diagnostics
                </span>
                {onReleaseStuckPedal && (
                  <button
                    type="button"
                    onClick={onReleaseStuckPedal}
                    className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors min-h-[36px]"
                  >
                    Release Stuck Notes &amp; Pedal
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">State</div>
                  <div className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                    {effectiveSustainActive ? 'Down' : 'Up'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Raw CC64</div>
                  <div className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                    {sustainDiagnostics?.lastRawValue ?? '—'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Channel / Device</div>
                  <div className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 truncate">
                    {sustainDiagnostics?.lastChannel !== null && sustainDiagnostics?.lastChannel !== undefined
                      ? `Ch ${sustainDiagnostics.lastChannel + 1} · ${sustainDiagnostics.lastDeviceId ?? '—'}`
                      : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Events / Timestamp</div>
                  <div className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                    {sustainDiagnostics?.eventCount ?? 0}
                    {sustainDiagnostics?.lastEventTimestampMs !== null &&
                    sustainDiagnostics?.lastEventTimestampMs !== undefined
                      ? ` · ${Math.round(sustainDiagnostics.lastEventTimestampMs)}ms`
                      : ''}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-[#E4E7EC] dark:border-[#222938] text-xs">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Device CC64 Detection</div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">
                    {devices.length === 0
                      ? 'No USB MIDI device connected'
                      : (sustainDiagnostics?.eventCount ?? 0) > 0
                        ? `CC64 signal detected (${sustainDiagnostics?.eventCount ?? 0} raw events)`
                        : 'MIDI device connected (awaiting CC64 pedal press)'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Active Practice Delivery</div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">
                    {sustainConsumerActive
                      ? `Subscribed to active practice mode (${sustainDeliveryCount} delivered${lastDeliveredSustainSource ? ` · ${lastDeliveredSustainSource}` : ''})`
                      : sustainDeliveryCount > 0
                        ? `Idle · ${sustainDeliveryCount} delivered previously${lastDeliveredSustainAtMs !== null ? ` (${Math.round(lastDeliveredSustainAtMs)}ms)` : ''}`
                        : 'Idle · no sustain-consuming exercise open'}
                  </div>
                </div>
              </div>

              {onChangeSustainThreshold && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E4E7EC] dark:border-[#222938]">
                  <span className="text-xs text-slate-600 dark:text-slate-400">
                    Engagement Threshold (raw CC64 &ge; {activeThreshold})
                  </span>
                  <div className="flex items-center gap-1.5" role="group" aria-label="Sustain CC64 threshold">
                    {SUSTAIN_THRESHOLD_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        aria-pressed={activeThreshold === preset}
                        onClick={() => onChangeSustainThreshold(preset)}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-mono tabular-nums transition-colors ${
                          activeThreshold === preset
                            ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-semibold'
                            : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-start gap-2 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Hardware boundary: CC64 sustain tracking detects binary pedal down/up transitions at the selected threshold. Continuous half-pedal acoustic resonance depth and ankle posture cannot be measured over standard Web MIDI.
                </span>
              </div>
            </div>
          </div>

          {/* QWERTY & Mobile Reference */}
          <div className="pt-4 border-t border-[#E4E7EC] dark:border-[#222938] flex items-start gap-3">
            <Keyboard className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              <strong className="text-slate-900 dark:text-slate-200">No USB keyboard handy?</strong>{' '}
              Tap the on-screen touch keys on tablets/phones, or use your computer keyboard:{' '}
              <span className="font-mono">A S D F G H J K L</span> (white keys) and{' '}
              <span className="font-mono">W E T Y U O P</span> (black keys), plus{' '}
              <span className="font-mono">Space</span> for sustain pedal.
            </div>
          </div>
        </div>
      </div>

      {/* Diagnostic Mode (isolated from normal learning flow, ephemeral in-memory buffer) */}
      <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                MIDI Diagnostic Mode
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ephemeral normalized event inspector for troubleshooting cables, channels, sustain CC64, and stuck notes. Not persisted to storage.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowDiagnostics((prev) => !prev)}
              className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[38px]"
            >
              {showDiagnostics ? 'Hide Stream' : 'Show Stream'}
            </button>
            {onClearDiagnostics && (
              <button
                type="button"
                onClick={onClearDiagnostics}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[38px]"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Clear Log
              </button>
            )}
            <button
              type="button"
              onClick={handleExportDiagnostics}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[38px]"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export Diagnostics JSON
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-[#E4E7EC] dark:border-[#222938] p-3">
            <div className="text-slate-500 dark:text-slate-400">Connection Status</div>
            <div className="mt-1 font-mono font-semibold text-slate-900 dark:text-slate-100">
              {status}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-[#E4E7EC] dark:border-[#222938] p-3">
            <div className="text-slate-500 dark:text-slate-400">Selected Input Source</div>
            <div className="mt-1 font-medium text-slate-900 dark:text-slate-100 truncate">
              {selectedDeviceLabel}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-[#E4E7EC] dark:border-[#222938] p-3">
            <div className="text-slate-500 dark:text-slate-400">Active Note Count</div>
            <div className="mt-1 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
              {activeNoteCount}
              {activeNotesDetail.length > 0
                ? ` (${activeNotesDetail.slice(0, 4).map((n) => midiToNoteName(n.midi)).join(', ')}${activeNotesDetail.length > 4 ? '…' : ''})`
                : ''}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-[#E4E7EC] dark:border-[#222938] p-3">
            <div className="text-slate-500 dark:text-slate-400">Sustain State</div>
            <div className="mt-1 font-mono font-semibold text-slate-900 dark:text-slate-100">
              {effectiveSustainActive ? 'Down (Active)' : 'Up (Released)'}
            </div>
          </div>
        </div>

        {exportStatusMessage && (
          <p className="text-xs text-emerald-700 dark:text-emerald-300" role="status">
            {exportStatusMessage}
          </p>
        )}

        {showDiagnostics && (
          <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50/70 dark:bg-[#0B0E14] overflow-hidden">
            {recentNormalizedEvents.length === 0 ? (
              <div className="p-4 text-xs text-slate-500 dark:text-slate-400">
                No normalized MIDI events captured yet in this session. Play notes or press CC64 sustain to inspect live events.
              </div>
            ) : (
              <div className="max-h-56 overflow-y-auto divide-y divide-[#E4E7EC] dark:divide-[#222938] text-xs font-mono tabular-nums">
                {recentNormalizedEvents.slice(0, 24).map((ev) => (
                  <div
                    key={ev.seq}
                    className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-slate-700 dark:text-slate-300"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-slate-400 dark:text-slate-500">#{ev.seq}</span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {ev.type}
                      </span>
                      <span>Ch {ev.channel + 1}</span>
                      {ev.midi !== undefined && (
                        <span>
                          {midiToNoteName(ev.midi)} ({ev.midi})
                        </span>
                      )}
                      {ev.velocity !== undefined && <span>vel {ev.velocity}</span>}
                      {ev.cc64Value !== undefined && (
                        <span>
                          val {ev.cc64Value} ({ev.sustainActive ? 'down' : 'up'})
                        </span>
                      )}
                      {ev.reason && (
                        <span className="text-slate-500 dark:text-slate-400">· {ev.reason}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="truncate max-w-[140px]">{ev.deviceId}</span>
                      <span>{ev.accepted ? 'accepted' : 'ignored'}</span>
                      <span>{Math.round(ev.timestampMs)}ms</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <SampleManagerPanel />
      <MicrophoneAnalysisPanel locale={locale} />
    </div>
  );
};
