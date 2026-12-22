# Clave Hardware & Android Manual Verification Checklist

This checklist covers verification steps from `docs/CLAVE_v33_Technical_Remediation_Plan_81d9ce64.md` that require physical hardware or Android SDK outside the headless Linux web container (`ANDROID-001` and physical `MIDI-001` hardware).

## 1. USB / Bluetooth MIDI Hardware (`MIDI-001`) — `PASS` (Verified Externally on Physical Hardware)
- [x] **Permission denied & recovery:** Decline browser MIDI permission in `MIDI Setup`, verify clear error message with no crash, then grant permission and rescan.
- [x] **Hot-plug disconnect/reconnect:** Hold two keys + sustain pedal down, unplug the USB MIDI cable, confirm all active notes & sustain release cleanly (no stuck notes), plug back in, verify notes trigger once (no duplicate listeners).
- [x] **Device switching:** Connect two MIDI controllers, switch between `All Connected Devices` and a single device, confirm previous held notes release cleanly on switch.
- [x] **Sustain pedal polarity/threshold:** Test CC64 threshold presets (`32`, `64`, `96`) and the manual **Release Stuck Pedal** button (evaluates binary CC64 transitions; half-pedal depth & foot posture remain unmeasured).
- [x] **Diagnostics export:** Export MIDI diagnostic snapshot JSON and verify it stays strictly local (no network upload).

## 2. Android Capacitor Build & Offline Lifecycle (`ANDROID-001`)
- [ ] Run `npm run cap:sync` and build/install the Android debug APK from `android/` via Android Studio or Gradle (Java 21).
- [ ] Launch the app once, confirm piano samples play and local progress saves.
- [ ] Enable Airplane Mode, force-close and relaunch the app — confirm UI, built-in repertoire, custom pieces, lessons, and progress all load offline with zero network errors.
- [ ] Background/minimize the app during Practice playback, switch audio output (speaker ↔ headphones), return to the app, verify audio resumes cleanly without stuck voices.
- [ ] Export a backup JSON via native share sheet and verify re-import preserves sessions, lessons, accessibility prefs, sample library metadata, and teacher workspace.
- [ ] Verify native Capacitor build skips browser service worker registration cleanly.

## 3. Post-v26 Live Device Checks (Pre-1.0 Release)
- [ ] **Microphone DSP on real acoustics (`MicrophoneAnalysisPanel`):** Test noise-floor calibration and monophonic pitch estimation with an acoustic piano note / room mic (confirm no `Permissions-Policy` block); confirm polyphonic chords are honestly flagged instead of guessed, and verify audio remains strictly local.
- [ ] **Local OMR on real sheet-music photo (`OmrImportModal`):** Capture a clean phone photo of simple sheet music (single melody, simple chords, or Grand Staff) confirming no CSP `blob:` block; test layout mode (`Auto` / `Grand Staff`), chord stacking, and key signature selection, verify keyboard shortcuts (`↑/↓`, `[/]`, `,/.`, `Del`), and confirm MusicXML export & Library save.
- [ ] **`.clavepack` export/import & Android Share sheet:** Export a custom sample pack (`.clavepack`) and a full device backup JSON via the Android Share sheet (`@capacitor/filesystem` + `@capacitor/share`), then re-import and verify integrity checksums pass cleanly.
- [ ] **Non-English end-to-end walkthrough:** Switch interface language to `ru` or `ro`, complete the 3-step onboarding and Lessons 1–2 verifying zero English fallbacks and clean independence from note-naming conventions.
- [ ] **Nocturne UI layout:** Verify the `Dark` toggle in `NocturneSidebar` fits unclipped and `PracticeToolbar` stays clean on tablet landscape and desktop widths.
