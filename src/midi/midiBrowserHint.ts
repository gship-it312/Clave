export type MidiUnsupportedPlatform = 'ios-webkit' | 'macos-safari' | 'other';

export interface MidiBrowserPlatformInput {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
}

export function detectMidiUnsupportedPlatform(
  input?: MidiBrowserPlatformInput
): MidiUnsupportedPlatform {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const userAgent = (input ? input.userAgent : nav?.userAgent) ?? '';
  const platform = (input ? input.platform : nav?.platform) ?? '';
  const maxTouchPoints = (input ? input.maxTouchPoints : nav?.maxTouchPoints) ?? 0;

  if (/iPhone|iPad|iPod/i.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1)) {
    return 'ios-webkit';
  }

  if (
    /Macintosh/.test(userAgent) &&
    /Safari\//.test(userAgent) &&
    !/Chrome\/|Chromium\/|Edg\/|OPR\/|Firefox\/|CriOS\/|FxiOS\/|EdgiOS\//.test(userAgent)
  ) {
    return 'macos-safari';
  }

  return 'other';
}
