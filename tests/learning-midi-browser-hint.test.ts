import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { detectMidiUnsupportedPlatform } from '../src/midi/midiBrowserHint';
import { MidiSetupPanel } from '../src/components/MidiSetupPanel';

describe('Web MIDI Browser Compatibility Hint & MidiSetupPanel SSR', () => {
  it('returns "other" safely when called with no input in Node / SSR', () => {
    assert.equal(detectMidiUnsupportedPlatform(), 'other');
    assert.equal(detectMidiUnsupportedPlatform({}), 'other');
  });

  it('detects iPhone, iPad, iPod, and iPadOS desktop mode as "ios-webkit"', () => {
    const iphoneUa =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Mobile/15E148 Safari/604.1';
    const ipadUa =
      'Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1';
    const macLikeIpadUa =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Safari/605.1.15';

    assert.equal(detectMidiUnsupportedPlatform({ userAgent: iphoneUa }), 'ios-webkit');
    assert.equal(detectMidiUnsupportedPlatform({ userAgent: ipadUa }), 'ios-webkit');
    assert.equal(
      detectMidiUnsupportedPlatform({
        userAgent: macLikeIpadUa,
        platform: 'MacIntel',
        maxTouchPoints: 5,
      }),
      'ios-webkit'
    );
  });

  it('detects macOS Safari as "macos-safari"', () => {
    const macSafariUa =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Safari/605.1.15';
    assert.equal(
      detectMidiUnsupportedPlatform({
        userAgent: macSafariUa,
        platform: 'MacIntel',
        maxTouchPoints: 0,
      }),
      'macos-safari'
    );
  });

  it('does not misclassify macOS Chrome, Edge, or Firefox as "macos-safari"', () => {
    const macChromeUa =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';
    const macEdgeUa =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36 Edg/134.0.0.0';
    const macFirefoxUa =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:136.0) Gecko/20100101 Firefox/136.0';
    const macOperaUa =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36 OPR/117.0.0.0';

    assert.equal(detectMidiUnsupportedPlatform({ userAgent: macChromeUa }), 'other');
    assert.equal(detectMidiUnsupportedPlatform({ userAgent: macEdgeUa }), 'other');
    assert.equal(detectMidiUnsupportedPlatform({ userAgent: macFirefoxUa }), 'other');
    assert.equal(detectMidiUnsupportedPlatform({ userAgent: macOperaUa }), 'other');
  });

  it('renders MidiSetupPanel cleanly via SSR when status is "unsupported"', () => {
    const html = renderToStaticMarkup(
      React.createElement(MidiSetupPanel, {
        status: 'unsupported',
        devices: [],
        selectedDeviceId: 'all',
        onSelectDevice: () => {},
        errorMessage: null,
        sustainActive: false,
        onConnectMidi: () => {},
      })
    );

    assert.match(html, /data-testid="midi-unsupported-hint"/);
    assert.match(html, /Web MIDI Not Available in This Browser/);
    assert.match(html, /Chrome, Edge, or Firefox/);
  });

  it('does not render the unsupported compatibility notice when status is not "unsupported"', () => {
    const html = renderToStaticMarkup(
      React.createElement(MidiSetupPanel, {
        status: 'idle',
        devices: [],
        selectedDeviceId: 'all',
        onSelectDevice: () => {},
        errorMessage: null,
        sustainActive: false,
        onConnectMidi: () => {},
      })
    );

    assert.doesNotMatch(html, /data-testid="midi-unsupported-hint"/);
  });
});
