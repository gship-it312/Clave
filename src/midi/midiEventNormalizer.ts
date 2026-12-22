export type NormalizedMidiEvent =
  | { type: 'noteon'; channel: number; midi: number; velocity: number }
  | { type: 'noteoff'; channel: number; midi: number; velocity: 0 }
  | { type: 'cc64'; channel: number; value: number; active: boolean }
  | { type: 'allnotesoff'; channel: number }
  | { type: 'resetcontrollers'; channel: number };

export type SustainEventSource =
  | 'midi'
  | 'keyboard-space'
  | 'ui-button'
  | 'system-disconnect'
  | 'system-release'
  | 'system-session-end'
  | 'system-source-switch';

export interface SustainChangeEvent {
  eventType: 'sustain-change';
  active: boolean;
  state: 'down' | 'up';
  value: number;
  threshold: number;
  channel: number;
  deviceId: string;
  timestampMs: number;
  eventSeq?: number;
  source: SustainEventSource;
}

export interface SustainDiagnostics {
  active: boolean;
  lastRawValue: number | null;
  lastChannel: number | null;
  lastDeviceId: string | null;
  lastEventTimestampMs: number | null;
  eventCount: number;
  threshold: number;
}

export interface NormalizedMidiLogEntry {
  seq: number;
  timestampMs: number;
  deviceId: string;
  channel: number;
  type:
    | NormalizedMidiEvent['type']
    | 'disconnect-reset'
    | 'session-reset'
    | 'source-switch'
    | 'stale-recovery'
    | 'panic-release';
  midi?: number;
  velocity?: number;
  cc64Value?: number;
  sustainActive?: boolean;
  accepted: boolean;
  reason?: string;
}

export interface ActiveHeldNoteDetail {
  deviceId: string;
  channel: number;
  midi: number;
  velocity: number;
  pressedAtMs: number;
}

export interface MidiDiagnosticSnapshot {
  exportedAtIso: string;
  status: string;
  selectedDeviceId: string;
  activeNoteCount: number;
  activeNotes: ActiveHeldNoteDetail[];
  sustain: SustainDiagnostics;
  recentEvents: NormalizedMidiLogEntry[];
}

export interface TrackedMidiDispatch {
  accepted: boolean;
  event: NormalizedMidiEvent | null;
  noteOn: { midi: number; velocity: number } | null;
  noteOffs: number[];
  sustainChange: boolean | null;
  sustainEvent?: SustainChangeEvent | null;
}

export interface ReleasedMidiState {
  noteOffs: number[];
  sustainChange: boolean | null;
  sustainEvent?: SustainChangeEvent | null;
}

const DUPLICATE_NOTE_ON_WINDOW_MS = 20;
export const DEFAULT_MAX_NORMALIZED_EVENTS = 80;
export const DEFAULT_STALE_NOTE_TIMEOUT_MS = 15000;

interface HeldChannelNote {
  channel: number;
  midi: number;
  velocity: number;
  pressedAtMs: number;
  lastNoteOnAtMs: number;
}

interface RawChannelSustain {
  deviceId: string;
  channel: number;
  value: number;
}

function makeDeviceChannelKey(deviceId: string, channel: number): string {
  return `${deviceId}:${channel}`;
}

export function clampSustainThreshold(threshold: number | undefined): number {
  if (typeof threshold !== 'number' || !Number.isFinite(threshold)) return 64;
  return Math.max(1, Math.min(127, Math.round(threshold)));
}

export function isSustainValueActive(value: number, sustainThreshold = 64): boolean {
  return value >= clampSustainThreshold(sustainThreshold);
}

/**
 * Normalizes event timestamps onto the single monotonic DOMHighResTimeStamp (performance.now) clock domain
 * shared by Web MIDI CC64, note-on/off, keyboard, and UI sustain events.
 */
export function getNormalizedInputTimestampMs(rawEventTime?: number): number {
  if (typeof rawEventTime === 'number' && Number.isFinite(rawEventTime) && rawEventTime >= 0) {
    return rawEventTime;
  }
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function isValidMidiByte(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 127;
}

export function parseMidiMessage(
  data: ArrayLike<number> | null | undefined,
  sustainThreshold = 64
): NormalizedMidiEvent | null {
  if (!data || data.length < 1) return null;

  const statusByte = data[0];
  if (typeof statusByte !== 'number' || !Number.isInteger(statusByte)) return null;
  // Ignore non-status bytes and system common / real-time messages (0xF0..0xFF)
  if (statusByte < 0x80 || statusByte >= 0xf0) return null;

  const command = statusByte & 0xf0;
  const channel = statusByte & 0x0f;

  if (command !== 0x80 && command !== 0x90 && command !== 0xb0) {
    return null;
  }

  if (data.length < 3) return null;
  const data1 = data[1];
  const data2 = data[2];
  if (!isValidMidiByte(data1) || !isValidMidiByte(data2)) {
    return null;
  }

  if (command === 0x90) {
    if (data2 > 0) {
      return { type: 'noteon', channel, midi: data1, velocity: data2 };
    }
    // MIDI spec: Note On with velocity 0 is equivalent to Note Off
    return { type: 'noteoff', channel, midi: data1, velocity: 0 };
  }

  if (command === 0x80) {
    return { type: 'noteoff', channel, midi: data1, velocity: 0 };
  }

  // Control Change (0xB0)
  if (data1 === 64) {
    const threshold = clampSustainThreshold(sustainThreshold);
    return {
      type: 'cc64',
      channel,
      value: data2,
      active: isSustainValueActive(data2, threshold),
    };
  }
  if (data1 === 120 || data1 === 123) {
    return { type: 'allnotesoff', channel };
  }
  if (data1 === 121) {
    return { type: 'resetcontrollers', channel };
  }

  return null;
}

export class MidiInputTracker {
  // Keyed by deviceId -> `${channel}:${midi}` so overlapping multi-channel or cross-device same-pitch notes never prematurely silence one another
  private heldByDevice = new Map<string, Map<string, HeldChannelNote>>();
  // Keyed by `${deviceId}:${channel}` so sustain state and CC121 Reset All Controllers are scoped per device & channel
  private sustainByDeviceChannel = new Map<string, boolean>();
  private lastRawSustainByDeviceChannel = new Map<string, RawChannelSustain>();
  private sustainThreshold = 64;
  private sustainSeq = 0;
  private logSeq = 0;
  private maxLogEntries = DEFAULT_MAX_NORMALIZED_EVENTS;
  private recentEvents: NormalizedMidiLogEntry[] = [];
  private diagnostics: SustainDiagnostics = {
    active: false,
    lastRawValue: null,
    lastChannel: null,
    lastDeviceId: null,
    lastEventTimestampMs: null,
    eventCount: 0,
    threshold: 64,
  };

  constructor(initialSustainThreshold = 64, maxLogEntries = DEFAULT_MAX_NORMALIZED_EVENTS) {
    this.sustainThreshold = clampSustainThreshold(initialSustainThreshold);
    this.maxLogEntries = Math.max(10, Math.min(200, Math.round(maxLogEntries) || DEFAULT_MAX_NORMALIZED_EVENTS));
    this.diagnostics.threshold = this.sustainThreshold;
  }

  private pushLogEntry(entry: Omit<NormalizedMidiLogEntry, 'seq'>): void {
    this.logSeq += 1;
    this.recentEvents.push({ seq: this.logSeq, ...entry });
    if (this.recentEvents.length > this.maxLogEntries) {
      this.recentEvents.splice(0, this.recentEvents.length - this.maxLogEntries);
    }
  }

  private isNoteHeldElsewhere(midi: number, excludeDeviceId?: string, excludeChannel?: number): boolean {
    for (const [devId, notes] of this.heldByDevice.entries()) {
      for (const note of notes.values()) {
        if (note.midi !== midi) continue;
        if (devId !== excludeDeviceId) {
          return true;
        }
        if (excludeChannel !== undefined && note.channel !== excludeChannel) {
          return true;
        }
      }
    }
    return false;
  }

  private isAnySustainActive(): boolean {
    for (const active of this.sustainByDeviceChannel.values()) {
      if (active) return true;
    }
    return false;
  }

  private buildSustainEvent(params: {
    active: boolean;
    value: number;
    channel: number;
    deviceId: string;
    timestampMs: number;
    source: SustainEventSource;
  }): SustainChangeEvent {
    this.sustainSeq += 1;
    return {
      eventType: 'sustain-change',
      active: params.active,
      state: params.active ? 'down' : 'up',
      value: params.value,
      threshold: this.sustainThreshold,
      channel: params.channel,
      deviceId: params.deviceId,
      timestampMs: params.timestampMs,
      eventSeq: this.sustainSeq,
      source: params.source,
    };
  }

  public getHeldNotes(): Set<number> {
    const all = new Set<number>();
    for (const notes of this.heldByDevice.values()) {
      for (const note of notes.values()) {
        all.add(note.midi);
      }
    }
    return all;
  }

  public getActiveNotesDetail(): ActiveHeldNoteDetail[] {
    const detail: ActiveHeldNoteDetail[] = [];
    for (const [deviceId, notes] of this.heldByDevice.entries()) {
      for (const note of notes.values()) {
        detail.push({
          deviceId,
          channel: note.channel,
          midi: note.midi,
          velocity: note.velocity,
          pressedAtMs: note.pressedAtMs,
        });
      }
    }
    return detail.sort((a, b) => a.pressedAtMs - b.pressedAtMs || a.midi - b.midi);
  }

  public getActiveNoteCount(): number {
    return this.getHeldNotes().size;
  }

  public getRecentNormalizedEvents(limit = 40): NormalizedMidiLogEntry[] {
    const clamped = Math.max(1, Math.min(this.maxLogEntries, limit));
    return this.recentEvents.slice(-clamped).reverse();
  }

  public clearRecentNormalizedEvents(): void {
    this.recentEvents = [];
  }

  public buildDiagnosticSnapshot(meta: {
    status: string;
    selectedDeviceId: string;
    exportedAtIso?: string;
  }): MidiDiagnosticSnapshot {
    return {
      exportedAtIso: meta.exportedAtIso ?? new Date().toISOString(),
      status: meta.status,
      selectedDeviceId: meta.selectedDeviceId,
      activeNoteCount: this.getActiveNoteCount(),
      activeNotes: this.getActiveNotesDetail(),
      sustain: this.getSustainDiagnostics(),
      recentEvents: this.getRecentNormalizedEvents(this.maxLogEntries),
    };
  }

  public isSustainActive(): boolean {
    return this.isAnySustainActive();
  }

  public getSustainThreshold(): number {
    return this.sustainThreshold;
  }

  public getSustainDiagnostics(): SustainDiagnostics {
    return { ...this.diagnostics, active: this.isAnySustainActive(), threshold: this.sustainThreshold };
  }

  public setSustainThreshold(
    threshold: number,
    timestampMs = Date.now()
  ): ReleasedMidiState {
    const nextThreshold = clampSustainThreshold(threshold);
    this.sustainThreshold = nextThreshold;
    this.diagnostics.threshold = nextThreshold;

    const wasActive = this.isAnySustainActive();
    let changedDeviceId: string | null = null;
    let changedRaw = 0;
    let changedChannel = 0;

    for (const [devChanKey, raw] of this.lastRawSustainByDeviceChannel.entries()) {
      const nextChanActive = raw.value >= nextThreshold;
      const prevChanActive = this.sustainByDeviceChannel.get(devChanKey) ?? false;
      if (nextChanActive !== prevChanActive) {
        changedDeviceId = raw.deviceId;
        changedRaw = raw.value;
        changedChannel = raw.channel;
        if (nextChanActive) {
          this.sustainByDeviceChannel.set(devChanKey, true);
        } else {
          this.sustainByDeviceChannel.delete(devChanKey);
        }
      }
    }

    const nowActive = this.isAnySustainActive();
    this.diagnostics.active = nowActive;
    if (wasActive !== nowActive && changedDeviceId !== null) {
      return {
        noteOffs: [],
        sustainChange: nowActive,
        sustainEvent: this.buildSustainEvent({
          active: nowActive,
          value: changedRaw,
          channel: changedChannel,
          deviceId: changedDeviceId,
          timestampMs,
          source: 'midi',
        }),
      };
    }

    return { noteOffs: [], sustainChange: null, sustainEvent: null };
  }

  public handleMessage(
    deviceId: string,
    data: ArrayLike<number> | null | undefined,
    selectedDeviceId: string,
    timestampMs = Date.now()
  ): TrackedMidiDispatch {
    const event = parseMidiMessage(data, this.sustainThreshold);

    if (selectedDeviceId !== 'all' && selectedDeviceId !== deviceId) {
      if (event) {
        this.pushLogEntry({
          timestampMs,
          deviceId,
          channel: event.channel,
          type: event.type,
          midi: event.type === 'noteon' || event.type === 'noteoff' ? event.midi : undefined,
          velocity: event.type === 'noteon' ? event.velocity : undefined,
          cc64Value: event.type === 'cc64' ? event.value : undefined,
          sustainActive: event.type === 'cc64' ? event.active : undefined,
          accepted: false,
          reason: `filtered-device (selected=${selectedDeviceId})`,
        });
      }
      return {
        accepted: false,
        event: null,
        noteOn: null,
        noteOffs: [],
        sustainChange: null,
        sustainEvent: null,
      };
    }

    if (!event) {
      return {
        accepted: false,
        event: null,
        noteOn: null,
        noteOffs: [],
        sustainChange: null,
        sustainEvent: null,
      };
    }

    if (event.type === 'noteon') {
      let held = this.heldByDevice.get(deviceId);
      if (!held) {
        held = new Map<string, HeldChannelNote>();
        this.heldByDevice.set(deviceId, held);
      }
      const key = `${event.channel}:${event.midi}`;
      const existing = held.get(key);
      if (
        existing &&
        timestampMs - existing.lastNoteOnAtMs >= 0 &&
        timestampMs - existing.lastNoteOnAtMs <= DUPLICATE_NOTE_ON_WINDOW_MS
      ) {
        this.pushLogEntry({
          timestampMs,
          deviceId,
          channel: event.channel,
          type: 'noteon',
          midi: event.midi,
          velocity: event.velocity,
          accepted: false,
          reason: 'duplicate-bounce-window',
        });
        return {
          accepted: false,
          event,
          noteOn: null,
          noteOffs: [],
          sustainChange: null,
          sustainEvent: null,
        };
      }

      held.set(key, {
        channel: event.channel,
        midi: event.midi,
        velocity: event.velocity,
        pressedAtMs: existing?.pressedAtMs ?? timestampMs,
        lastNoteOnAtMs: timestampMs,
      });
      this.pushLogEntry({
        timestampMs,
        deviceId,
        channel: event.channel,
        type: 'noteon',
        midi: event.midi,
        velocity: event.velocity,
        accepted: true,
        reason: existing ? 'retrigger-while-held' : undefined,
      });
      return {
        accepted: true,
        event,
        noteOn: { midi: event.midi, velocity: event.velocity },
        noteOffs: [],
        sustainChange: null,
        sustainEvent: null,
      };
    }

    if (event.type === 'noteoff') {
      const held = this.heldByDevice.get(deviceId);
      const key = `${event.channel}:${event.midi}`;
      const wasHeldHere = Boolean(held && held.delete(key));
      if (held && held.size === 0) {
        this.heldByDevice.delete(deviceId);
      }

      if (!wasHeldHere) {
        this.pushLogEntry({
          timestampMs,
          deviceId,
          channel: event.channel,
          type: 'noteoff',
          midi: event.midi,
          velocity: 0,
          accepted: false,
          reason: 'unmatched-channel-noteoff',
        });
        return {
          accepted: false,
          event,
          noteOn: null,
          noteOffs: [],
          sustainChange: null,
          sustainEvent: null,
        };
      }

      const stillHeldAnywhere = this.isNoteHeldElsewhere(event.midi, deviceId, event.channel);
      const noteOffs = stillHeldAnywhere ? [] : [event.midi];

      this.pushLogEntry({
        timestampMs,
        deviceId,
        channel: event.channel,
        type: 'noteoff',
        midi: event.midi,
        velocity: 0,
        accepted: true,
        reason: stillHeldAnywhere ? 'still-held-on-other-channel-or-device' : undefined,
      });

      return {
        accepted: true,
        event,
        noteOn: null,
        noteOffs,
        sustainChange: null,
        sustainEvent: null,
      };
    }

    if (event.type === 'cc64') {
      const devChanKey = makeDeviceChannelKey(deviceId, event.channel);
      this.lastRawSustainByDeviceChannel.set(devChanKey, {
        deviceId,
        channel: event.channel,
        value: event.value,
      });
      this.diagnostics = {
        active: this.isAnySustainActive(),
        lastRawValue: event.value,
        lastChannel: event.channel,
        lastDeviceId: deviceId,
        lastEventTimestampMs: timestampMs,
        eventCount: this.diagnostics.eventCount + 1,
        threshold: this.sustainThreshold,
      };

      const prevChannelSustain = this.sustainByDeviceChannel.get(devChanKey) ?? false;
      this.pushLogEntry({
        timestampMs,
        deviceId,
        channel: event.channel,
        type: 'cc64',
        cc64Value: event.value,
        sustainActive: event.active,
        accepted: true,
        reason: prevChannelSustain === event.active ? 'half-pedal-no-transition' : undefined,
      });

      if (prevChannelSustain === event.active) {
        return {
          accepted: true,
          event,
          noteOn: null,
          noteOffs: [],
          sustainChange: null,
          sustainEvent: null,
        };
      }

      const prevAggregate = this.isAnySustainActive();
      if (event.active) {
        this.sustainByDeviceChannel.set(devChanKey, true);
      } else {
        this.sustainByDeviceChannel.delete(devChanKey);
      }
      const nextAggregate = this.isAnySustainActive();
      this.diagnostics.active = nextAggregate;

      const emittedChange = nextAggregate !== prevAggregate ? nextAggregate : null;
      const sustainEvent =
        emittedChange !== null
          ? this.buildSustainEvent({
              active: emittedChange,
              value: event.value,
              channel: event.channel,
              deviceId,
              timestampMs,
              source: 'midi',
            })
          : null;

      return {
        accepted: true,
        event,
        noteOn: null,
        noteOffs: [],
        sustainChange: emittedChange,
        sustainEvent,
      };
    }

    if (event.type === 'resetcontrollers') {
      const devChanKey = makeDeviceChannelKey(deviceId, event.channel);
      const prevAggregate = this.isAnySustainActive();
      this.sustainByDeviceChannel.delete(devChanKey);
      this.lastRawSustainByDeviceChannel.delete(devChanKey);
      const nextAggregate = this.isAnySustainActive();
      this.diagnostics.active = nextAggregate;

      const emittedChange = prevAggregate && !nextAggregate ? false : null;
      const sustainEvent =
        emittedChange === false
          ? this.buildSustainEvent({
              active: false,
              value: 0,
              channel: event.channel,
              deviceId,
              timestampMs,
              source: 'system-release',
            })
          : null;

      this.pushLogEntry({
        timestampMs,
        deviceId,
        channel: event.channel,
        type: 'resetcontrollers',
        sustainActive: nextAggregate,
        accepted: true,
      });

      return {
        accepted: true,
        event,
        noteOn: null,
        noteOffs: [],
        sustainChange: emittedChange,
        sustainEvent,
      };
    }

    // allnotesoff (CC 120 / CC 123): scoped strictly to event.channel on deviceId
    const released = this.releaseDeviceChannel(
      deviceId,
      event.channel,
      false,
      timestampMs,
      'system-release'
    );
    this.pushLogEntry({
      timestampMs,
      deviceId,
      channel: event.channel,
      type: 'allnotesoff',
      accepted: true,
      reason: `releasedChannelNotes=${released.noteOffs.length}`,
    });
    return {
      accepted: true,
      event,
      noteOn: null,
      noteOffs: released.noteOffs,
      sustainChange: released.sustainChange,
      sustainEvent: released.sustainEvent ?? null,
    };
  }

  public releaseDeviceChannel(
    deviceId: string,
    channel: number,
    releasePedal = false,
    timestampMs = Date.now(),
    source: SustainEventSource = 'system-release'
  ): ReleasedMidiState {
    const noteOffSet = new Set<number>();
    const held = this.heldByDevice.get(deviceId);
    if (held) {
      const removedPitches: number[] = [];
      for (const [key, note] of held.entries()) {
        if (note.channel === channel) {
          held.delete(key);
          removedPitches.push(note.midi);
        }
      }
      if (held.size === 0) {
        this.heldByDevice.delete(deviceId);
      }
      for (const midi of removedPitches) {
        if (!this.isNoteHeldElsewhere(midi, deviceId, channel)) {
          noteOffSet.add(midi);
        }
      }
    }

    let sustainChange: boolean | null = null;
    let sustainEvent: SustainChangeEvent | null = null;
    const devChanKey = makeDeviceChannelKey(deviceId, channel);
    if (releasePedal && this.sustainByDeviceChannel.has(devChanKey)) {
      this.sustainByDeviceChannel.delete(devChanKey);
      this.lastRawSustainByDeviceChannel.delete(devChanKey);
      if (!this.isAnySustainActive()) {
        sustainChange = false;
        this.diagnostics.active = false;
        sustainEvent = this.buildSustainEvent({
          active: false,
          value: 0,
          channel,
          deviceId,
          timestampMs,
          source,
        });
      }
    }

    return {
      noteOffs: Array.from(noteOffSet),
      sustainChange,
      sustainEvent,
    };
  }

  public releaseDevice(
    deviceId: string,
    releasePedal = true,
    timestampMs = Date.now(),
    source: SustainEventSource = 'system-disconnect'
  ): ReleasedMidiState {
    const noteOffSet = new Set<number>();
    const held = this.heldByDevice.get(deviceId);
    if (held) {
      this.heldByDevice.delete(deviceId);
      for (const note of held.values()) {
        if (!this.isNoteHeldElsewhere(note.midi, deviceId)) {
          noteOffSet.add(note.midi);
        }
      }
    }

    let sustainChange: boolean | null = null;
    let sustainEvent: SustainChangeEvent | null = null;
    if (releasePedal) {
      let hadDeviceSustain = false;
      let lastClearedChannel = this.diagnostics.lastChannel ?? 0;
      const prefix = `${deviceId}:`;
      for (const [key, raw] of this.lastRawSustainByDeviceChannel.entries()) {
        if (key.startsWith(prefix)) {
          this.lastRawSustainByDeviceChannel.delete(key);
          lastClearedChannel = raw.channel;
        }
      }
      for (const key of Array.from(this.sustainByDeviceChannel.keys())) {
        if (key.startsWith(prefix)) {
          this.sustainByDeviceChannel.delete(key);
          hadDeviceSustain = true;
        }
      }
      if (hadDeviceSustain && !this.isAnySustainActive()) {
        sustainChange = false;
        this.diagnostics.active = false;
        sustainEvent = this.buildSustainEvent({
          active: false,
          value: 0,
          channel: lastClearedChannel,
          deviceId,
          timestampMs,
          source,
        });
      }
    }

    const noteOffs = Array.from(noteOffSet);
    if (noteOffs.length > 0 || sustainChange === false) {
      this.pushLogEntry({
        timestampMs,
        deviceId,
        channel: this.diagnostics.lastChannel ?? 0,
        type: source === 'system-source-switch' ? 'source-switch' : 'disconnect-reset',
        sustainActive: sustainChange === false ? false : undefined,
        accepted: true,
        reason: `releasedNotes=${noteOffs.length}`,
      });
    }

    return { noteOffs, sustainChange, sustainEvent };
  }

  public syncConnectedDevices(
    connectedIds: ReadonlySet<string>,
    selectedDeviceId: string,
    timestampMs = Date.now(),
    reasonSource: SustainEventSource = 'system-disconnect'
  ): ReleasedMidiState {
    const noteOffSet = new Set<number>();
    let sustainShouldDisable = false;
    let lastReleasedDeviceId = reasonSource === 'system-source-switch' ? 'system-source-switch' : 'system-disconnect';
    let lastSource: SustainEventSource = reasonSource;

    const trackedIds = new Set<string>(this.heldByDevice.keys());
    for (const raw of this.lastRawSustainByDeviceChannel.values()) {
      trackedIds.add(raw.deviceId);
    }

    for (const devId of trackedIds) {
      const disconnected = !connectedIds.has(devId);
      const filteredOut = selectedDeviceId !== 'all' && selectedDeviceId !== devId;
      if (disconnected || filteredOut) {
        const devSource: SustainEventSource = disconnected ? 'system-disconnect' : reasonSource;
        const released = this.releaseDevice(devId, true, timestampMs, devSource);
        for (const m of released.noteOffs) {
          noteOffSet.add(m);
        }
        if (released.sustainChange === false) {
          sustainShouldDisable = true;
          lastReleasedDeviceId = devId;
          lastSource = devSource;
        }
      }
    }

    const sustainChange = sustainShouldDisable && !this.isAnySustainActive() ? false : null;
    return {
      noteOffs: Array.from(noteOffSet),
      sustainChange,
      sustainEvent:
        sustainChange === false
          ? this.buildSustainEvent({
              active: false,
              value: 0,
              channel: this.diagnostics.lastChannel ?? 0,
              deviceId: lastReleasedDeviceId,
              timestampMs,
              source: lastSource,
            })
          : null,
    };
  }

  /**
   * Releases any note whose Note On has exceeded `maxHoldAgeMs` without a corresponding Note Off,
   * preventing dropped hardware USB packets from leaving keys permanently stuck active.
   */
  public recoverStaleNotes(
    nowMs = Date.now(),
    maxHoldAgeMs = DEFAULT_STALE_NOTE_TIMEOUT_MS
  ): ReleasedMidiState {
    const releasedPitches = new Set<number>();
    const staleCandidates: Array<{ deviceId: string; key: string; midi: number; channel: number }> = [];

    for (const [deviceId, notes] of this.heldByDevice.entries()) {
      for (const [key, note] of notes.entries()) {
        if (nowMs - note.lastNoteOnAtMs >= maxHoldAgeMs) {
          staleCandidates.push({ deviceId, key, midi: note.midi, channel: note.channel });
        }
      }
    }

    for (const candidate of staleCandidates) {
      const notes = this.heldByDevice.get(candidate.deviceId);
      if (!notes) continue;
      notes.delete(candidate.key);
      if (notes.size === 0) {
        this.heldByDevice.delete(candidate.deviceId);
      }
      if (!this.isNoteHeldElsewhere(candidate.midi)) {
        releasedPitches.add(candidate.midi);
      }
      this.pushLogEntry({
        timestampMs: nowMs,
        deviceId: candidate.deviceId,
        channel: candidate.channel,
        type: 'stale-recovery',
        midi: candidate.midi,
        velocity: 0,
        accepted: true,
        reason: `missing-note-off-after-${maxHoldAgeMs}ms`,
      });
    }

    return {
      noteOffs: Array.from(releasedPitches),
      sustainChange: null,
      sustainEvent: null,
    };
  }

  public releaseAll(
    timestampMs = Date.now(),
    source: SustainEventSource = 'system-release'
  ): ReleasedMidiState {
    const noteOffSet = new Set<number>();
    for (const notes of this.heldByDevice.values()) {
      for (const note of notes.values()) {
        noteOffSet.add(note.midi);
      }
    }
    const hadSustain = this.isAnySustainActive();
    const lastDeviceId = this.diagnostics.lastDeviceId ?? source;
    this.heldByDevice.clear();
    this.sustainByDeviceChannel.clear();
    this.lastRawSustainByDeviceChannel.clear();
    this.diagnostics.active = false;

    const noteOffs = Array.from(noteOffSet);
    if (noteOffs.length > 0 || hadSustain) {
      this.pushLogEntry({
        timestampMs,
        deviceId: lastDeviceId,
        channel: this.diagnostics.lastChannel ?? 0,
        type:
          source === 'system-session-end'
            ? 'session-reset'
            : source === 'system-source-switch'
              ? 'source-switch'
              : 'panic-release',
        sustainActive: hadSustain ? false : undefined,
        accepted: true,
        reason: `clearedNotes=${noteOffs.length}`,
      });
    }

    return {
      noteOffs,
      sustainChange: hadSustain ? false : null,
      sustainEvent: hadSustain
        ? this.buildSustainEvent({
            active: false,
            value: 0,
            channel: this.diagnostics.lastChannel ?? 0,
            deviceId: lastDeviceId,
            timestampMs,
            source,
          })
        : null,
    };
  }
}
