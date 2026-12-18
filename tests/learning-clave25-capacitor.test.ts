import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';
import capacitorConfig from '../capacitor.config.ts';
import { initPwaRegistration } from '../src/pwa/registerPwa.ts';
import {
  type NavigationLayerState,
  computeNavigationDepth,
  resolveBackStep,
} from '../src/utils/navigationHistory.ts';

const ROOT = process.cwd();

describe('Clave v25: Local-Only Capacitor Android, Native SW Skip & Back-Navigation Stack', () => {
  test('capacitor config and generated Android shell are strictly local-only without server.url', () => {
    assert.equal(capacitorConfig.appId, 'app.clave.piano');
    assert.equal(capacitorConfig.appName, 'Clave');
    assert.equal(capacitorConfig.webDir, 'dist');
    assert.equal(capacitorConfig.server?.androidScheme, 'https');
    assert.equal(capacitorConfig.server?.url, undefined);

    const androidConfigPath = path.join(ROOT, 'android/app/src/main/assets/capacitor.config.json');
    assert.ok(fs.existsSync(androidConfigPath), 'android/ capacitor.config.json must exist');
    const androidConfig = JSON.parse(fs.readFileSync(androidConfigPath, 'utf8'));
    assert.equal(androidConfig.webDir, 'dist');
    assert.equal(androidConfig.server?.androidScheme, 'https');
    assert.equal(androidConfig.server?.url, undefined);

    const mainActivityPath = path.join(ROOT, 'android/app/src/main/java/app/clave/piano/MainActivity.java');
    assert.ok(fs.existsSync(mainActivityPath), 'MainActivity.java must exist');
    const mainActivitySrc = fs.readFileSync(mainActivityPath, 'utf8');
    assert.match(mainActivitySrc, /OnBackPressedCallback/);
    assert.match(mainActivitySrc, /canGoBack\(\)/);
    assert.match(mainActivitySrc, /goBack\(\)/);

    const launcherIcon = path.join(ROOT, 'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png');
    const launcherFg = path.join(ROOT, 'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png');
    assert.ok(fs.existsSync(launcherIcon) && fs.statSync(launcherIcon).size > 0);
    assert.ok(fs.existsSync(launcherFg) && fs.statSync(launcherFg).size > 0);
  });

  test('initPwaRegistration skips SW registration inside native Capacitor and runs on web browser', () => {
    let nativeCalls = 0;
    const nativeResult = initPwaRegistration({
      isNativePlatform: () => true,
      hasServiceWorker: true,
      registerServiceWorker: () => {
        nativeCalls += 1;
      },
    });
    assert.equal(nativeResult, false);
    assert.equal(nativeCalls, 0);

    let webCalls = 0;
    const webResult = initPwaRegistration({
      isNativePlatform: () => false,
      hasServiceWorker: true,
      registerServiceWorker: () => {
        webCalls += 1;
      },
    });
    assert.equal(webResult, true);
    assert.equal(webCalls, 1);

    const noSwResult = initPwaRegistration({
      isNativePlatform: () => false,
      hasServiceWorker: false,
      registerServiceWorker: () => {
        webCalls += 1;
      },
    });
    assert.equal(noSwResult, false);
    assert.equal(webCalls, 1);
  });

  test('resolveBackStep closes top-most overlay first, then walks back through prior views before exiting', () => {
    const layeredState: NavigationLayerState = {
      view: 'lessons',
      openLessonId: 'lesson-middle-c',
      helpOpen: true,
      onboardingMode: 'reopened',
      viewStack: ['practice', 'skills'],
    };

    assert.equal(computeNavigationDepth(layeredState), 5);
    assert.deepEqual(resolveBackStep(layeredState), { action: 'close-onboarding' });

    const afterOnboarding: NavigationLayerState = { ...layeredState, onboardingMode: 'none' };
    assert.equal(computeNavigationDepth(afterOnboarding), 4);
    assert.deepEqual(resolveBackStep(afterOnboarding), { action: 'close-help' });

    const afterHelp: NavigationLayerState = { ...afterOnboarding, helpOpen: false };
    assert.equal(computeNavigationDepth(afterHelp), 3);
    assert.deepEqual(resolveBackStep(afterHelp), { action: 'close-lesson' });

    const afterLesson: NavigationLayerState = { ...afterHelp, openLessonId: null };
    assert.equal(computeNavigationDepth(afterLesson), 2);
    assert.deepEqual(resolveBackStep(afterLesson), {
      action: 'pop-view',
      nextView: 'skills',
      remainingStack: ['practice'],
    });

    const atSkills: NavigationLayerState = {
      ...afterLesson,
      view: 'skills',
      viewStack: ['practice'],
    };
    assert.equal(computeNavigationDepth(atSkills), 1);
    assert.deepEqual(resolveBackStep(atSkills), {
      action: 'pop-view',
      nextView: 'practice',
      remainingStack: [],
    });

    const atRoot: NavigationLayerState = {
      ...atSkills,
      view: 'practice',
      viewStack: [],
    };
    assert.equal(computeNavigationDepth(atRoot), 0);
    assert.deepEqual(resolveBackStep(atRoot), { action: 'exit' });
  });

  test('useWebMidi keeps sysex: false and avoids any custom native MIDI bridge dependency', () => {
    const midiHookSrc = fs.readFileSync(path.join(ROOT, 'src/midi/useWebMidi.ts'), 'utf8');
    assert.match(midiHookSrc, /requestMIDIAccess\s*\(\s*\{\s*sysex:\s*false\s*\}\s*\)/);
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const depName of Object.keys(allDeps)) {
      assert.doesNotMatch(depName, /midi/i, 'Do not add speculative native MIDI packages');
    }
  });
});
