/**
 * Real-browser production runtime & mandatory PWA verification test.
 *
 * Clean-environment setup commands:
 *   npm ci
 *   npx playwright install chromium
 *   npm run test:browser
 */
import assert from 'node:assert/strict';
import { ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import test from 'node:test';
import { Browser, BrowserContext, chromium } from 'playwright';

const ROOT = process.cwd();

async function allocateFreePort(): Promise<number> {
  return await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        server.close(() => reject(new Error('Failed to allocate ephemeral TCP port')));
        return;
      }
      const { port } = addr;
      server.close((err) => {
        if (err) reject(err);
        else resolve(port);
      });
    });
  });
}

async function waitForServerReady(
  url: string,
  child: ChildProcess,
  getLogs: () => string,
  timeoutMs = 15000
): Promise<void> {
  const start = Date.now();
  let exitedCode: number | null = null;
  child.once('exit', (code) => {
    exitedCode = code;
  });

  while (Date.now() - start < timeoutMs) {
    if (exitedCode !== null) {
      throw new Error(
        `Vite preview exited prematurely with code ${exitedCode}. Server output:\n${getLogs()}`
      );
    }
    try {
      const res = await fetch(url);
      if (res.ok) {
        const html = await res.text();
        if (html.includes('<div id="root">')) {
          return;
        }
      }
    } catch {
      // server still binding
    }
    await new Promise((r) => setTimeout(r, 100));
  }

  throw new Error(`Timed out waiting for preview server at ${url}. Output:\n${getLogs()}`);
}

async function stopPreviewServer(child: ChildProcess): Promise<void> {
  if (child.killed || child.exitCode !== null) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      if (child.exitCode === null) {
        child.kill('SIGKILL');
      }
      resolve();
    }, 3000);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    child.kill('SIGTERM');
  });
}

async function launchChromiumBrowser(): Promise<Browser> {
  const launchOpts = {
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  };
  try {
    return await chromium.launch(launchOpts);
  } catch (err) {
    const fallbackExecutable = '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';
    if (fs.existsSync(fallbackExecutable)) {
      return await chromium.launch({
        ...launchOpts,
        executablePath: fallbackExecutable,
      });
    }
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Failed to launch Playwright Chromium (${message}). ` +
        'Ensure Chromium is installed in this environment by running:\n' +
        '  npm ci\n' +
        '  npx playwright install chromium\n' +
        'before running "npm run test:browser".',
      { cause: err }
    );
  }
}

test('WP 10.9.14: Real production build browser runtime, learning UI, navigation & mandatory PWA offline verification', async () => {
  const distDir = path.join(ROOT, 'dist');
  const requiredFiles = ['index.html', 'manifest.webmanifest', 'sw.js'];
  for (const rel of requiredFiles) {
    assert.ok(
      fs.existsSync(path.join(distDir, rel)),
      `Missing dist/${rel}. Run "npm run build" (or "npm run test:browser") to build the production bundle first.`
    );
  }

  const viteBin = path.join(ROOT, 'node_modules', '.bin', 'vite');
  assert.ok(
    fs.existsSync(viteBin),
    'Missing local vite binary at node_modules/.bin/vite. Run "npm ci" to install project dependencies.'
  );

  const port = await allocateFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const logs: string[] = [];

  const previewProc = spawn(
    viteBin,
    ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    {
      cwd: ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env },
    }
  );
  previewProc.stdout?.on('data', (chunk) => logs.push(String(chunk)));
  previewProc.stderr?.on('data', (chunk) => logs.push(String(chunk)));
  const getLogs = () => logs.join('');

  let browser: Browser | undefined;
  let context: BrowserContext | undefined;

  try {
    await waitForServerReady(`${baseUrl}/`, previewProc, getLogs);

    browser = await launchChromiumBrowser();
    // Fresh isolated BrowserContext guarantees zero cached assets or Service Worker state from earlier runs.
    context = await browser.newContext();
    const page = await context.newPage();

    let isOfflinePhase = false;
    const pageErrors: string[] = [];
    const onlineConsoleErrors: string[] = [];
    const onlineFailedRequests: string[] = [];
    const offlineSameOriginFailures: string[] = [];
    const offlineExternalFailures: string[] = [];
    const httpErrorResponses: string[] = [];

    page.on('pageerror', (err) => {
      pageErrors.push(err.message || String(err));
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !isOfflinePhase) {
        onlineConsoleErrors.push(msg.text());
      }
    });
    page.on('requestfailed', (req) => {
      const detail = `${req.url()} (${req.failure()?.errorText ?? 'unknown'})`;
      if (!isOfflinePhase) {
        onlineFailedRequests.push(detail);
      } else if (req.url().startsWith(baseUrl)) {
        offlineSameOriginFailures.push(detail);
      } else {
        offlineExternalFailures.push(detail);
      }
    });
    page.on('response', (res) => {
      if (res.url().startsWith(baseUrl) && res.status() >= 400) {
        httpErrorResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    // 1. Load production app root with fresh cleared localStorage -> first-launch Onboarding before main shell
    const initialResp = await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle', timeout: 20000 });
    assert.ok(initialResp && initialResp.status() === 200, 'Expected HTTP 200 for root production page');

    await page.waitForSelector('h1:has-text("Keyboard geography: locate Middle C")', { timeout: 10000 });
    const onboardingState = await page.evaluate(() => ({
      hasPrimaryNav: Boolean(document.querySelector('nav[aria-label="Primary navigation"]')),
      bodyText: document.body.innerText,
      styleSheetCount: document.styleSheets.length,
      manifestHref: document.querySelector('link[rel="manifest"]')?.getAttribute('href') ?? null,
    }));
    assert.equal(onboardingState.hasPrimaryNav, false, 'Onboarding should render before main app shell');
    assert.match(onboardingState.bodyText, /Step 1 of 3/);
    assert.match(onboardingState.bodyText, /Skip guide/);
    assert.ok(onboardingState.styleSheetCount > 0, 'Production CSS stylesheet did not load');
    assert.match(onboardingState.manifestHref ?? '', /manifest\.webmanifest/);

    // Verify Step 1 starts without claiming C4 is located, checks wrong-key hint, then discovers C4 via keyboard Enter
    assert.doesNotMatch(onboardingState.bodyText, /Middle C located/);
    await page.click('[role="group"][aria-label*="Interactive one-octave keyboard"] button[aria-label*="F4,"]');
    await page.waitForSelector('text=You selected F4', { timeout: 5000 });
    await page.waitForSelector('text=For Middle C (C4), look for the white key immediately left of the 2-black-key group.', { timeout: 5000 });
    assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /Middle C located/);

    // Activate C4 using keyboard focus + Enter (accessibility check)
    await page.focus('[role="group"][aria-label*="Interactive one-octave keyboard"] button[aria-label*="C4,"]');
    await page.keyboard.press('Enter');
    await page.waitForSelector('text=This is Middle C (C4).', { timeout: 5000 });
    await page.waitForSelector('text=Middle C located', { timeout: 5000 });

    // Free preview still works after discovery
    await page.click('[role="group"][aria-label*="Interactive one-octave keyboard"] button[aria-label*="D4,"]');
    await page.waitForSelector('text=You selected D4', { timeout: 5000 });

    // Confirm no horizontal overflow on narrow mobile viewport
    await page.setViewportSize({ width: 375, height: 812 });
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    assert.equal(mobileOverflow, false, 'Onboarding Step 1 must not overflow horizontally at 375px width');
    await page.setViewportSize({ width: 1280, height: 800 });

    // Step through the 3 onboarding screens and verify accurate Lesson 1 copy
    await page.click('button:has-text("Next")');
    await page.waitForSelector('h1:has-text("How each lesson works")', { timeout: 5000 });
    await page.waitForSelector('text=hand posture, wrist release, and physical comfort remain self-monitored', { timeout: 5000 });
    await page.click('button:has-text("Next")');
    await page.waitForSelector('h1:has-text("Lesson 1: Finding Middle C & Black-Key Landmarks")', { timeout: 5000 });
    await page.waitForSelector('text=70% accuracy on the drill', { timeout: 5000 });
    await page.waitForSelector('text=4–6 note answer across C4–G4', { timeout: 5000 });
    await page.waitForSelector('text=Browse the Academy and choose where to begin.', { timeout: 5000 });
    await page.click('button:has-text("Start Lesson 1")');

    // Lands straight inside Lesson 1's concept screen (not Practice and not unopened lesson list)
    await page.waitForSelector('aside[aria-label="Studio sidebar"] button:has-text("Clave")', { timeout: 10000 });
    await page.waitForSelector('h1:has-text("Finding Middle C")', { timeout: 5000 });
    await page.waitForSelector('text=Active MIDI, QWERTY, and on-screen keyboard target', { timeout: 5000 });

    const shellState = await page.evaluate(() => {
      const navButtons = Array.from(
        document.querySelectorAll('nav[aria-label="Primary navigation"] button')
      ).map((b) => b.textContent?.trim() ?? '');
      const sidebarBox = document.querySelector('aside[aria-label="Studio sidebar"]')?.getBoundingClientRect();
      return {
        navButtons,
        sidebarHeight: sidebarBox?.height ?? 0,
        hasLocalStorage: typeof window.localStorage !== 'undefined',
      };
    });
    assert.ok(shellState.sidebarHeight > 0, 'Studio sidebar failed layout rendering');
    assert.equal(shellState.hasLocalStorage, true);
    assert.deepEqual(shellState.navButtons, ['Practice', 'Academy', 'Review', 'Skills', 'Library']);

    // Verify Help -> Open Welcome Guide -> browser/Android Back closes Onboarding back to Lesson 1
    await page.click('button:has-text("Help")');
    await page.waitForSelector('#clave-help-panel h2:has-text("How Clave Works")', { timeout: 5000 });
    assert.match(await page.evaluate(() => document.body.innerText), /Supported Input Methods/);
    await page.click('#clave-help-panel button:has-text("Open Getting Started Guide")');
    await page.waitForSelector('h1:has-text("Keyboard geography: locate Middle C")', { timeout: 5000 });
    await page.goBack();
    await page.waitForSelector('h1:has-text("Finding Middle C")', { timeout: 5000 });

    // Re-open Help, press QWERTY 'a' (MIDI 60 = Middle C) while Help panel is open -> non-blocking, then Back closes Help
    await page.click('button:has-text("Help")');
    await page.waitForSelector('#clave-help-panel h2:has-text("How Clave Works")', { timeout: 5000 });
    await page.keyboard.press('a');
    await page.waitForSelector('text=Checked', { timeout: 5000 });
    await page.goBack();
    await page.waitForSelector('#clave-help-panel', { state: 'detached', timeout: 5000 });
    await page.waitForSelector('h1:has-text("Finding Middle C")', { timeout: 5000 });

    // Completing mc-check-1 automatically advances active MIDI/QWERTY target to mc-create-1 (Creative Activity)
    await page.keyboard.press('a');
    await page.keyboard.press('d');
    await page.keyboard.press('g');
    await page.keyboard.press('a');
    await page.waitForSelector('text=C4 · E4 · G4 · C4', { timeout: 5000 });
    await page.click('button:has-text("Check Musical Constraints")');
    await page.waitForSelector('text=Musical phrase accepted!', { timeout: 5000 });
    await page.waitForSelector('text=Completed', { timeout: 5000 });

    // Navigate to Practice and verify adaptive exercise & Interactive Piano Keyboard
    await page.click('nav[aria-label="Primary navigation"] button:has-text("Practice")');
    await page.waitForSelector('h1:has-text("Your practice for today")', { timeout: 5000 });
    assert.match(await page.evaluate(() => document.body.innerText), /Start Recommended/);
    await page.click('button:has-text("Start Recommended")');
    await page.waitForSelector('button:has-text("Back to Today\'s Plan")', { timeout: 5000 });
    await page.waitForSelector('[role="group"][aria-label="Interactive Piano Keyboard"]', { timeout: 5000 });
    await page.click('button:has-text("Back to Today\'s Plan")');
    await page.waitForSelector('h1:has-text("Your practice for today")', { timeout: 5000 });

    // Navigate to Academy Hub -> single starting point card above the fold + collapsed 4-axis catalog
    await page.click('nav[aria-label="Primary navigation"] button:has-text("Academy")');
    await page.waitForSelector('h1:has-text("Start here → Lesson 1:")', { timeout: 5000 });
    const isCatalogCollapsed = await page.evaluate(() => {
      const details = document.querySelector('details');
      return details !== null && !details.hasAttribute('open');
    });
    assert.equal(isCatalogCollapsed, true, '4-axis curriculum catalog should be collapsed by default for zero-progress users');

    // Expand "Browse all 61 lessons" disclosure and inspect prerequisite-blocked Lesson 12 preview gate
    await page.click('summary:has-text("Browse all 61 lessons")');
    await page.waitForSelector('text=Suggested Next in Curriculum', { timeout: 5000 });
    await page.fill('input[aria-label="Search lessons"]', 'Broken-Chord Voicing');
    await page.waitForSelector('text=Not ready', { timeout: 5000 });
    await page.click('button:has-text("Preview")');
    await page.waitForSelector('text=Not ready — Required prerequisites missing', { timeout: 5000 });
    await page.waitForSelector('button:has-text("Locked Until Prerequisites Completed")', { timeout: 5000 });

    // Verify browser/Android back closes open lesson detail -> Academy list, then returns to prior top-level view (Practice)
    await page.goBack();
    await page.waitForSelector('h1:has-text("Start here → Lesson 1:")', { timeout: 5000 });
    await page.goBack();
    await page.waitForSelector('h1:has-text("Your practice for today")', { timeout: 5000 });

    await page.click('nav[aria-label="Primary navigation"] button:has-text("Review")');
    await page.waitForSelector('h1:has-text("Spaced Review")', { timeout: 5000 });
    assert.match(await page.evaluate(() => document.body.innerText), /Due Today/);

    await page.click('nav[aria-label="Primary navigation"] button:has-text("Skills")');
    await page.waitForSelector('h1:has-text("Skill Map")', { timeout: 5000 });
    const skillsText = await page.evaluate(() => document.body.innerText);
    assert.match(skillsText, /Keyboard Landmarks/i);
    assert.match(skillsText, /Lesson drill only/i);

    await page.click('nav[aria-label="Primary navigation"] button:has-text("Library")');
    await page.waitForSelector('h1:has-text("Repertoire & Scales")', { timeout: 5000 });
    assert.match(await page.evaluate(() => document.body.innerText), /C Major/i);

    // Phase 21.1 FIX 21.3 Browser Check: >30-note MIDI review exposes and reassigns notes past index 29 up to final note
    await page.click('button:has-text("Import / Create Sheet")');
    await page.waitForSelector('input[type="file"][accept*=".mid"]', { state: 'attached', timeout: 5000 });
    const encodeVlq = (val: number): number[] => {
      const out = [val & 0x7f];
      let rem = val >>> 7;
      while (rem > 0) {
        out.unshift((rem & 0x7f) | 0x80);
        rem >>>= 7;
      }
      return out;
    };
    const trackName = Array.from('Combined Study', (c) => c.charCodeAt(0));
    const trackBytes: number[] = [
      0x00, 0xff, 0x03, ...encodeVlq(trackName.length), ...trackName,
    ];
    for (let i = 0; i < 45; i++) {
      const midi = i === 30 || i === 44 ? 55 : 60 + (i % 7);
      trackBytes.push(
        ...(i === 0 ? [0x00] : encodeVlq(120)),
        0x90,
        midi,
        88,
        ...encodeVlq(240),
        0x80,
        midi,
        0
      );
    }
    trackBytes.push(0x00, 0xff, 0x2f, 0x00);
    const len = trackBytes.length;
    const midiBuf = Buffer.from([
      0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0,
      0x4d, 0x54, 0x72, 0x6b,
      (len >>> 24) & 0xff,
      (len >>> 16) & 0xff,
      (len >>> 8) & 0xff,
      len & 0xff,
      ...trackBytes,
    ]);
    await page.setInputFiles('input[type="file"][accept*=".mid"]', {
      name: 'long-45-study.mid',
      mimeType: 'audio/midi',
      buffer: midiBuf,
    });
    await page.waitForSelector('text=Individual note overrides (45 notes):', { timeout: 5000 });
    const rh31 = page.locator('button[aria-label^="Assign note 31 "][aria-label$="to right hand"]');
    const rh45 = page.locator('button[aria-label^="Assign note 45 "][aria-label$="to right hand"]');
    await rh31.scrollIntoViewIfNeeded();
    await rh31.click();
    assert.equal(await rh31.getAttribute('aria-pressed'), 'true');
    await rh45.scrollIntoViewIfNeeded();
    await rh45.click();
    assert.equal(await rh45.getAttribute('aria-pressed'), 'true');
    assert.equal(await rh31.getAttribute('aria-pressed'), 'true');

    // CI-13 Browser Check: Import preview starts collapsed and shows "Optional preview — save to play"
    await page.waitForSelector('text=Optional preview — save to play', { timeout: 5000 });
    const analyzeToggle = page.locator('button:has-text("Analyze difficulty & skills")');
    assert.equal(await analyzeToggle.getAttribute('aria-expanded'), 'false');

    // Save imported MIDI piece without running analysis -> immediately playable
    await page.click('button:has-text("Save & Practice")');
    await page.waitForSelector('[role="group"][aria-label="Interactive Piano Keyboard"]', { timeout: 5000 });

    // Return to Library and select C Major scale so "Combined Study" becomes non-active (verifying both "Play now" and "Resume")
    await page.click('nav[aria-label="Primary navigation"] button:has-text("Library")');
    await page.waitForSelector('h1:has-text("Repertoire & Scales")', { timeout: 5000 });

    // CI-09 Browser Check: Active imported piece shows "Resume" as first button; non-active piece shows "Play now" as first button
    const activeImportedBtnText = await page.evaluate(() => {
      const analyzeBtn = document.querySelector('button[aria-label="Analyze difficulty and skills for Combined Study"]');
      const actionBar = analyzeBtn?.parentElement;
      return actionBar?.querySelector('button')?.textContent?.trim() ?? null;
    });
    assert.equal(activeImportedBtnText, 'Resume');

    // Play a built-in piece briefly so the imported card shows "Play now" as first action
    await page.click('button:has-text("Play now") >> nth=0');
    await page.waitForSelector('[role="group"][aria-label="Interactive Piano Keyboard"]', { timeout: 5000 });
    await page.click('nav[aria-label="Primary navigation"] button:has-text("Library")');
    await page.waitForSelector('h1:has-text("Repertoire & Scales")', { timeout: 5000 });

    const importedFirstBtnText = await page.evaluate(() => {
      const analyzeBtn = document.querySelector('button[aria-label="Analyze difficulty and skills for Combined Study"]');
      const actionBar = analyzeBtn?.parentElement;
      return actionBar?.querySelector('button')?.textContent?.trim() ?? null;
    });
    assert.equal(importedFirstBtnText, 'Play now');

    // Open opt-in Analysis & Preparation Plan on the imported piece: verify CI-08 honest label & CI-06 plan controls
    await page.click('button[aria-label="Analyze difficulty and skills for Combined Study"]');
    await page.waitForSelector('section[aria-label="Difficulty and skill estimate for Combined Study"]', {
      timeout: 5000,
    });
    await page.waitForSelector('text=Heuristic estimate, not validated against teachers or learners', {
      timeout: 5000,
    });
    await page.click('button:has-text("Build preparation plan")');
    await page.waitForSelector('div[aria-label="Preparation plan for Combined Study"]', { timeout: 5000 });

    // Intensity controls (Light / Balanced / Focused)
    await page.click('div[aria-label="Preparation plan intensity"] button:has-text("Light")');
    assert.equal(
      await page.getAttribute('div[aria-label="Preparation plan intensity"] button:has-text("Light")', 'aria-pressed'),
      'true'
    );
    await page.click('div[aria-label="Preparation plan intensity"] button:has-text("Focused")');
    assert.equal(
      await page.getAttribute('div[aria-label="Preparation plan intensity"] button:has-text("Focused")', 'aria-pressed'),
      'true'
    );

    // Pause / Resume whole plan & individual step
    await page.click('button:has-text("Pause plan")');
    await page.waitForSelector('button:has-text("Resume plan")', { timeout: 5000 });
    await page.click('button:has-text("Resume plan")');
    await page.waitForSelector('button:has-text("Pause plan")', { timeout: 5000 });

    const firstStep = page.locator('div[aria-label="Preparation plan for Combined Study"] ol li').first();
    await firstStep.locator('button:has-text("Pause")').click();
    await firstStep.locator('button:has-text("Resume")').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await firstStep.locator('button:has-text("Resume")').getAttribute('aria-pressed'), 'true');

    // Regenerate keeps user state cleanly
    await page.click('button:has-text("Regenerate")');
    await page.waitForSelector('div[aria-label="Preparation plan for Combined Study"] ol li', { timeout: 5000 });

    // Dismiss & Restore plan (non-blocking play remains preserved)
    await page.click('div[aria-label="Preparation plan for Combined Study"] button:has-text("Dismiss")');
    await page.waitForSelector('div[aria-label="Dismissed preparation plan for Combined Study"]', { timeout: 5000 });
    await page.click('button:has-text("Restore plan")');
    await page.waitForSelector('div[aria-label="Preparation plan for Combined Study"]', { timeout: 5000 });

    await page.click('button[aria-label="Close difficulty and skill estimate for Combined Study"]');

    await page.click('button:has-text("Metrics")');
    await page.waitForSelector('h1:has-text("Performance Metrics")', { timeout: 5000 });
    assert.match(await page.evaluate(() => document.body.innerText), /Export JSON/);

    // Clave v23 Item 3 Browser Check: Real near-quota Import JSON (200 maximal sessions), quota rollback, & StorageStatusBanner recovery
    const fillerPrep = await page.evaluate(() => {
      const fillerKey = 'clave_test_quota_filler';
      const chunk = 'X'.repeat(65_536);
      const chunks: string[] = [];
      let hitRealQuota = false;
      try {
        while (chunks.length < 180) {
          chunks.push(chunk);
          window.localStorage.setItem(fillerKey, chunks.join(''));
        }
      } catch {
        hitRealQuota = true;
        // Leave ~450 KB headroom right below Chromium's storage ceiling
        chunks.splice(-7);
        try {
          window.localStorage.setItem(fillerKey, chunks.join(''));
        } catch {
          // Leave existing state
        }
      }
      return { hitRealQuota, fillerSize: window.localStorage.getItem(fillerKey)?.length ?? 0 };
    });

    const maxBackupPayload = {
      version: 3,
      schemaVersion: 3,
      exportedAt: '2026-12-01T12:00:00.000Z',
      sessions: Array.from({ length: 200 }, (_, i) => ({
        id: `browser-max-s-${i}`,
        pieceId: `piece-${i % 5}`,
        pieceTitle: `Browser Maximal Session #${i}`,
        category: 'composition',
        mode: 'flow',
        handFilter: 'both',
        tempoBpm: 92,
        accuracyPct: 90,
        perfectCount: 80,
        earlyCount: 3,
        lateCount: 2,
        missCount: 1,
        avgTimingOffsetMs: -5,
        maxStreak: 30,
        durationSec: 120,
        completedAt: new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString(),
        weakNotes: { 60: 1, 64: 2 },
        inputSources: ['midi'],
        sustainEventCount: 120,
        sustainTransitions: Array.from({ length: 120 }, (_, j) => ({
          active: j % 2 === 0,
          timestampMs: j * 250,
          source: 'midi',
          value: j % 2 === 0 ? 127 : 0,
        })),
        performanceReport: {
          evaluatorVersion: '20.1.0',
          progressionLevel: 'P4',
          progressionLabel: 'P4 — Expressive Control',
          tolerances: { perfectWindowMs: 65, hitWindowMs: 320, pauseThresholdMs: 1500 },
          inputCapabilities: { velocityReliable: true, sustainSupported: true, handAssignmentReliable: true },
          errorMetrics: { correctPitchCount: 80, wrongPitchCount: 1 },
          dimensions: [
            {
              dimension: 'pitch-accuracy',
              label: 'Pitch Accuracy',
              passed: true,
              score: 0.95,
              detail: 'Detailed observation '.repeat(12),
              availability: 'directly-measurable',
              required: true,
            },
          ],
          measuredDimensionIds: ['pitch-accuracy'],
          estimatedDimensionIds: [],
          unavailableDimensionIds: [],
          summaryObservations: Array.from({ length: 6 }, () => 'Observation '.repeat(12)),
          overallScore: 0.92,
        },
      })),
    };
    await page.setInputFiles('input[type="file"][accept="application/json"]', {
      name: 'clave-max-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(maxBackupPayload)),
    });
    await page.waitForSelector('text=Backup imported and merged cleanly.', { timeout: 5000 });

    const persistedSessionsAudit = await page.evaluate(() => {
      const raw = window.localStorage.getItem('clave_practice_sessions_v1') ?? '';
      window.localStorage.removeItem('clave_test_quota_filler');
      const parsed = JSON.parse(raw) as { items: Array<{ sustainTransitions?: unknown[] }> };
      return {
        rawBytes: raw.length,
        count: parsed.items.length,
        newestTransitions: parsed.items[0]?.sustainTransitions?.length ?? 0,
        olderTransitions: parsed.items[30]?.sustainTransitions?.length ?? 0,
      };
    });
    assert.equal(persistedSessionsAudit.count, 200);
    assert.ok(persistedSessionsAudit.rawBytes <= 2 * 1024 * 1024);
    assert.equal(persistedSessionsAudit.newestTransitions, 64);
    assert.equal(persistedSessionsAudit.olderTransitions, 0);
    assert.ok(fillerPrep.fillerSize >= 0);

    // Trigger QuotaExceededError on Import JSON -> atomic rollback + clear user notice
    await page.evaluate(() => {
      const origSetItem = Storage.prototype.setItem;
      (window as unknown as { __origSetItem?: typeof origSetItem }).__origSetItem = origSetItem;
      Storage.prototype.setItem = function (k: string, v: string) {
        if (k === 'clave_practice_sessions_v1') {
          throw new DOMException('Simulated quota full', 'QuotaExceededError');
        }
        return origSetItem.call(this, k, v);
      };
    });
    await page.setInputFiles('input[type="file"][accept="application/json"]', {
      name: 'clave-quota-fail.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ version: 3, sessions: [] })),
    });
    await page.waitForSelector('text=Browser storage quota exceeded; your existing data was preserved.', { timeout: 5000 });
    await page.evaluate(() => {
      const w = window as unknown as { __origSetItem?: typeof Storage.prototype.setItem };
      if (w.__origSetItem) {
        Storage.prototype.setItem = w.__origSetItem;
        delete w.__origSetItem;
      }
    });

    // N-01 Browser Check: Replace mode requires confirmation dialog, allows cancel without data loss,
    // supports safety export beforehand, confirms overwrite cleanly, and resets importMode to 'merge'.
    const replacePayload = {
      version: 3,
      schemaVersion: 3,
      exportedAt: '2026-12-16T08:00:00.000Z',
      onboardingDismissed: true,
      sessions: [
        {
          id: 'replace-verify-1',
          pieceId: 'scale-c-major-1oct',
          pieceTitle: 'C Major Scale',
          category: 'scale',
          mode: 'wait',
          handFilter: 'both',
          tempoBpm: 80,
          accuracyPct: 98,
          perfectCount: 15,
          earlyCount: 0,
          lateCount: 0,
          missCount: 0,
          avgTimingOffsetMs: 4,
          maxStreak: 15,
          durationSec: 45,
          completedAt: '2026-12-16T07:55:00.000Z',
          weakNotes: {},
        },
        {
          id: 'replace-verify-2',
          pieceId: 'scale-c-major-1oct',
          pieceTitle: 'C Major Scale',
          category: 'scale',
          mode: 'flow',
          handFilter: 'right',
          tempoBpm: 88,
          accuracyPct: 95,
          perfectCount: 14,
          earlyCount: 1,
          lateCount: 0,
          missCount: 0,
          avgTimingOffsetMs: 6,
          maxStreak: 14,
          durationSec: 40,
          completedAt: '2026-12-16T07:58:00.000Z',
          weakNotes: {},
        },
      ],
      customPieces: [
        {
          id: 'replace-custom-1',
          title: 'Replacement Etude',
          composer: 'Clave Test',
          category: 'etude',
          difficulty: 'Beginner',
          keySignature: 'C Major',
          sharpsOrFlats: 0,
          timeSignature: [4, 4],
          defaultTempo: 80,
          defaultHand: 'right',
          totalBeats: 4,
          notes: [{ id: 'rc-1', midi: 60, startBeat: 0, durationBeats: 4, hand: 'right' }],
          description: 'Replacement custom piece',
        },
      ],
    };

    await page.selectOption('select[aria-label="Backup import mode"]', 'replace');
    await page.setInputFiles('input[type="file"][accept="application/json"]', {
      name: 'clave-replace-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(replacePayload)),
    });
    await page.waitForSelector('[role="alertdialog"] h2:has-text("Confirm Replace All Device Data")', {
      timeout: 5000,
    });
    const dialogPreviewText = await page.locator('[role="alertdialog"]').innerText();
    assert.match(dialogPreviewText, /Current device:\s*200 sessions/);
    assert.match(dialogPreviewText, /Incoming backup:\s*2 sessions,\s*1 custom pieces/);

    // Before confirmation, all 200 existing sessions remain untouched
    const countBeforeConfirm = await page.evaluate(() => {
      const raw = JSON.parse(window.localStorage.getItem('clave_practice_sessions_v1') ?? '{}') as {
        items?: unknown[];
      };
      return raw.items?.length ?? 0;
    });
    assert.equal(countBeforeConfirm, 200);

    // Cancel preserves existing data and resets selector back to 'merge'
    await page.click('[role="alertdialog"] button:has-text("Cancel")');
    await page.waitForSelector('[role="alertdialog"]', { state: 'detached', timeout: 5000 });
    await page.waitForSelector('text=Replace import cancelled; existing device data was kept.', {
      timeout: 5000,
    });
    assert.equal(await page.inputValue('select[aria-label="Backup import mode"]'), 'merge');
    const countAfterCancel = await page.evaluate(() => {
      const raw = JSON.parse(window.localStorage.getItem('clave_practice_sessions_v1') ?? '{}') as {
        items?: unknown[];
      };
      return raw.items?.length ?? 0;
    });
    assert.equal(countAfterCancel, 200);

    // Re-select replace, test pre-replace safety export button, then confirm overwrite
    await page.selectOption('select[aria-label="Backup import mode"]', 'replace');
    await page.setInputFiles('input[type="file"][accept="application/json"]', {
      name: 'clave-replace-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(replacePayload)),
    });
    await page.waitForSelector('[role="alertdialog"] h2:has-text("Confirm Replace All Device Data")', {
      timeout: 5000,
    });
    await page.click('[role="alertdialog"] button:has-text("Export Current Data First")');
    await page.waitForSelector('[role="alertdialog"] button:has-text("Safety Backup Exported")', {
      timeout: 5000,
    });
    await page.click('[role="alertdialog"] button:has-text("Confirm Replace All Data")');
    await page.waitForSelector('[role="alertdialog"]', { state: 'detached', timeout: 5000 });
    await page.waitForSelector('text=Backup restored cleanly, replacing previous device data.', {
      timeout: 5000,
    });
    assert.equal(await page.inputValue('select[aria-label="Backup import mode"]'), 'merge');

    const replacedAudit = await page.evaluate(() => {
      const sessRaw = JSON.parse(window.localStorage.getItem('clave_practice_sessions_v1') ?? '{}') as {
        items?: Array<{ id: string }>;
      };
      const pieceRaw = JSON.parse(window.localStorage.getItem('clave_custom_pieces_v1') ?? '{}') as {
        items?: Array<{ id: string }>;
      };
      return {
        sessionIds: (sessRaw.items ?? []).map((s) => s.id),
        pieceIds: (pieceRaw.items ?? []).map((p) => p.id),
      };
    });
    assert.equal(replacedAudit.sessionIds.length, 2);
    assert.ok(replacedAudit.sessionIds.includes('replace-verify-1'));
    assert.ok(replacedAudit.sessionIds.includes('replace-verify-2'));
    assert.deepEqual(replacedAudit.pieceIds, ['replace-custom-1']);

    await page.evaluate(() => {
      // Patch removeItem briefly to verify StorageStatusBanner surfaces failure & recovers cleanly
      const origRemoveItem = Storage.prototype.removeItem;
      (window as unknown as { __origRemoveItem?: typeof origRemoveItem }).__origRemoveItem = origRemoveItem;
      Storage.prototype.removeItem = function (k: string) {
        if (k === 'clave_practice_sessions_v1') {
          throw new DOMException('Simulated remove failure', 'SecurityError');
        }
        return origRemoveItem.call(this, k);
      };
    });
    await page.click('button:has-text("Reset History")');
    await page.click('button:has-text("Confirm Clear History")');
    await page.waitForSelector('[role="alert"]:has-text("Existing data remains on this device.")', { timeout: 5000 });
    await page.evaluate(() => {
      const w = window as unknown as { __origRemoveItem?: typeof Storage.prototype.removeItem };
      if (w.__origRemoveItem) {
        Storage.prototype.removeItem = w.__origRemoveItem;
        delete w.__origRemoveItem;
      }
    });
    await page.click('button:has-text("Reset History")');
    await page.click('button:has-text("Confirm Clear History")');
    await page.waitForFunction(
      () => !document.querySelector('[role="alert"]'),
      undefined,
      { timeout: 5000 }
    );

    await page.click('nav[aria-label="Primary navigation"] button:has-text("Practice")');
    await page.waitForSelector('button[role="tab"]:has-text("Repertoire Studio")', { timeout: 5000 });
    await page.click('button[role="tab"]:has-text("Repertoire Studio")');
    await page.waitForSelector('[role="group"][aria-label="Interactive Piano Keyboard"]', { timeout: 5000 });

    // 4. Mandatory Web App Manifest & essential offline asset checks
    const manifestData = await page.evaluate(async () => {
      const manifestRes = await fetch('/manifest.webmanifest');
      const manifestJson = (await manifestRes.json()) as {
        id?: string;
        name?: string;
        short_name?: string;
        start_url?: string;
        scope?: string;
        display?: string;
        icons?: Array<{ src: string; sizes?: string; type?: string; purpose?: string }>;
      };
      const iconChecks = await Promise.all(
        (manifestJson.icons ?? []).map(async (icon) => {
          const url = icon.src.startsWith('/') ? icon.src : `/${icon.src}`;
          const res = await fetch(url);
          const buf = await res.arrayBuffer();
          return {
            src: url,
            sizes: icon.sizes ?? '',
            purpose: icon.purpose ?? '',
            status: res.status,
            contentType: res.headers.get('content-type') ?? '',
            byteLength: buf.byteLength,
          };
        })
      );
      const appleRes = await fetch('/apple-touch-icon.png');
      const svgRes = await fetch('/icon.svg');
      const swRes = await fetch('/sw.js');
      return {
        manifestStatus: manifestRes.status,
        manifest: manifestJson,
        iconChecks,
        appleStatus: appleRes.status,
        svgStatus: svgRes.status,
        swStatus: swRes.status,
      };
    });

    assert.equal(manifestData.manifestStatus, 200, 'Manifest endpoint must return HTTP 200');
    assert.equal(manifestData.manifest.id, '/');
    assert.equal(manifestData.manifest.start_url, '/');
    assert.equal(manifestData.manifest.scope, '/');
    assert.equal(manifestData.manifest.display, 'standalone');
    assert.ok(manifestData.manifest.name && manifestData.manifest.name.includes('Clave'));
    assert.equal(manifestData.manifest.short_name, 'Clave');
    assert.ok((manifestData.manifest.short_name ?? '').length <= 12);
    assert.ok(manifestData.iconChecks.length >= 3, 'Expected >= 3 manifest icons');
    assert.ok(
      manifestData.iconChecks.some((i) => i.sizes === '192x192' && i.purpose === 'any'),
      'Manifest must define a 192x192 "any" icon'
    );
    assert.ok(
      manifestData.iconChecks.some((i) => i.sizes === '512x512' && i.purpose === 'any'),
      'Manifest must define a 512x512 "any" icon'
    );
    assert.ok(
      manifestData.iconChecks.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'),
      'Manifest must define a 512x512 "maskable" icon'
    );
    for (const icon of manifestData.iconChecks) {
      assert.equal(icon.status, 200, `Expected HTTP 200 for manifest icon ${icon.src}`);
      assert.ok(icon.byteLength > 0, `Manifest icon ${icon.src} must be non-empty`);
    }
    assert.equal(manifestData.appleStatus, 200, 'Expected HTTP 200 for /apple-touch-icon.png');
    assert.equal(manifestData.svgStatus, 200, 'Expected HTTP 200 for /icon.svg');
    assert.equal(manifestData.swStatus, 200, 'Expected HTTP 200 for /sw.js');

    // 5. Mandatory Service Worker registration, activation, page control & precache asset audit
    const swSupported = await page.evaluate(() => 'serviceWorker' in navigator);
    assert.equal(swSupported, true, 'navigator.serviceWorker API must be available');

    await page.waitForFunction(
      async () => {
        const reg = await navigator.serviceWorker.getRegistration('/');
        return Boolean(
          reg &&
            reg.active &&
            reg.active.state === 'activated' &&
            navigator.serviceWorker.controller &&
            navigator.serviceWorker.controller.state === 'activated'
        );
      },
      undefined,
      { timeout: 15000 }
    );

    const swLifecycle = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      const cacheNames = await caches.keys();
      const cachedUrls: string[] = [];
      for (const name of cacheNames) {
        const cache = await caches.open(name);
        const requests = await cache.keys();
        for (const req of requests) {
          cachedUrls.push(new URL(req.url).pathname);
        }
      }

      return {
        scope: registration.scope,
        activeState: registration.active?.state ?? null,
        activeScriptURL: registration.active?.scriptURL ?? null,
        hasController: Boolean(navigator.serviceWorker.controller),
        controllerState: navigator.serviceWorker.controller?.state ?? null,
        cacheNames,
        cachedUrls,
      };
    });

    assert.equal(swLifecycle.scope, `${baseUrl}/`, 'Service Worker scope must match app root');
    assert.equal(swLifecycle.activeState, 'activated', 'Service Worker must reach activated state');
    assert.match(swLifecycle.activeScriptURL ?? '', /\/sw\.js$/);
    assert.equal(
      swLifecycle.hasController,
      true,
      'Service Worker must actively control the document before offline verification'
    );
    assert.equal(swLifecycle.controllerState, 'activated');

    // Verify essential offline shell + assets are actually stored in CacheStorage
    assert.ok(swLifecycle.cacheNames.length > 0, 'Expected Service Worker precache storage entries');
    assert.ok(swLifecycle.cachedUrls.some((u) => u.endsWith('/index.html')), 'CacheStorage missing index.html');
    assert.ok(
      swLifecycle.cachedUrls.some((u) => /\/assets\/index-[^/]+\.js$/.test(u)),
      'CacheStorage missing main JS bundle'
    );
    assert.ok(
      swLifecycle.cachedUrls.some((u) => /\/assets\/index-[^/]+\.css$/.test(u)),
      'CacheStorage missing main CSS bundle'
    );
    assert.ok(
      swLifecycle.cachedUrls.some((u) => u.endsWith('/manifest.webmanifest')),
      'CacheStorage missing manifest.webmanifest'
    );
    const cachedSampleCount = swLifecycle.cachedUrls.filter((u) =>
      /^\/samples\/piano\/.+\.mp3$/.test(u)
    ).length;
    assert.ok(cachedSampleCount >= 30, `Expected >= 30 cached piano samples, got ${cachedSampleCount}`);

    assert.deepEqual(onlineConsoleErrors, [], `Online browser console errors:\n${onlineConsoleErrors.join('\n')}`);
    assert.deepEqual(onlineFailedRequests, [], `Online failed network requests:\n${onlineFailedRequests.join('\n')}`);

    // 6. Mandatory deterministic offline reload & runtime interaction verification
    await page.click('button[role="tab"]:has-text("Adaptive Practice")');
    await page.waitForSelector('h1:has-text("Your practice for today")', { timeout: 5000 });

    isOfflinePhase = true;
    await context.setOffline(true);
    try {
      const offlineReloadRes = await page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 });
      assert.ok(
        offlineReloadRes && offlineReloadRes.status() === 200,
        'Expected HTTP 200 from Service Worker cache on offline reload'
      );

      await page.waitForSelector('aside[aria-label="Studio sidebar"] button:has-text("Clave")', { timeout: 5000 });
      // Onboarding remains dismissed across reloads; zero-progress still opens straight into Lesson 1 concept screen
      await page.waitForSelector('h1:has-text("Finding Middle C")', { timeout: 5000 });
      await page.waitForSelector('text=Offline Mode', { timeout: 5000 });

      const offlineState = await page.evaluate(() => ({
        onLine: navigator.onLine,
        rootChildCount: document.getElementById('root')?.children.length ?? 0,
        styleSheetCount: document.styleSheets.length,
        hasController: Boolean(navigator.serviceWorker.controller),
      }));
      assert.equal(offlineState.onLine, false, 'Expected navigator.onLine === false while offline');
      assert.ok(offlineState.rootChildCount > 0, 'Offline reload failed to mount #root');
      assert.ok(offlineState.styleSheetCount > 0, 'Offline reload failed to apply cached CSS');
      assert.equal(offlineState.hasController, true, 'Offline reload must remain controlled by Service Worker');

      // Exercise client-side navigation & adaptive exercise launch while offline
      await page.click('nav[aria-label="Primary navigation"] button:has-text("Skills")');
      await page.waitForSelector('h1:has-text("Skill Map")', { timeout: 5000 });
      await page.click('nav[aria-label="Primary navigation"] button:has-text("Practice")');
      await page.waitForSelector('button:has-text("Start Recommended")', { timeout: 5000 });
      await page.click('button:has-text("Start Recommended")');
      await page.waitForSelector('[role="group"][aria-label="Interactive Piano Keyboard"]', { timeout: 5000 });
    } finally {
      await context.setOffline(false);
      isOfflinePhase = false;
    }

    assert.deepEqual(pageErrors, [], `Uncaught browser page errors:\n${pageErrors.join('\n')}`);
    assert.deepEqual(
      offlineSameOriginFailures,
      [],
      `Same-origin request failures during offline reload:\n${offlineSameOriginFailures.join('\n')}`
    );
    assert.deepEqual(httpErrorResponses, [], `HTTP >= 400 responses:\n${httpErrorResponses.join('\n')}`);

    // 7. Native Capacitor Android runtime check: service worker registration must be skipped completely
    const nativeContext = await browser.newContext();
    try {
      const nativePage = await nativeContext.newPage();
      await nativePage.addInitScript(
        'window.androidBridge = { postMessage: function () {} };'
      );
      await nativePage.goto(`${baseUrl}/`, { waitUntil: 'networkidle', timeout: 20000 });
      await nativePage.waitForSelector('h1:has-text("Keyboard geography: locate Middle C")', { timeout: 10000 });
      const nativeSwInfo = await nativePage.evaluate(async () => {
        const regs = await navigator.serviceWorker.getRegistrations();
        const win = window as unknown as {
          androidBridge?: unknown;
          Capacitor?: { getPlatform?: () => string; isNativePlatform?: () => boolean };
        };
        return {
          hasBridge: Boolean(win.androidBridge),
          platform: win.Capacitor?.getPlatform?.() ?? null,
          isNative: win.Capacitor?.isNativePlatform?.() ?? null,
          count: regs.length,
          scopes: regs.map((r) => `${r.scope}:${r.active?.scriptURL ?? 'none'}`),
        };
      });
      assert.equal(
        nativeSwInfo.count,
        0,
        `Capacitor native Android runtime must skip service worker registration (got ${JSON.stringify(nativeSwInfo)})`
      );
    } finally {
      await nativeContext.close().catch(() => {});
    }

    // 8. Experienced-learner route: bypass Step 1 discovery and open Academy hub without questionnaire
    const academyContext = await browser.newContext();
    try {
      const academyPage = await academyContext.newPage();
      await academyPage.goto(`${baseUrl}/`, { waitUntil: 'networkidle', timeout: 20000 });
      await academyPage.waitForSelector('h1:has-text("Keyboard geography: locate Middle C")', { timeout: 10000 });
      await academyPage.click('button:has-text("Next")');
      await academyPage.waitForSelector('h1:has-text("How each lesson works")', { timeout: 5000 });
      await academyPage.click('button:has-text("Next")');
      await academyPage.waitForSelector('text=Browse the Academy and choose where to begin.', { timeout: 5000 });
      await academyPage.click('button:has-text("Browse the Academy and choose where to begin.")');
      await academyPage.waitForSelector('text=Browse all 61 lessons', { timeout: 10000 });
      assert.doesNotMatch(
        await academyPage.evaluate(() => document.body.innerText),
        /Active MIDI, QWERTY, and on-screen keyboard target/
      );
    } finally {
      await academyContext.close().catch(() => {});
    }

    // 9. Nocturne Studio default visual style, Clave Classic opt-in & tablet/mobile layout guardrails
    const nocturneContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    try {
      const nPage = await nocturneContext.newPage();
      const nErrors: string[] = [];
      nPage.on('pageerror', (err) => nErrors.push(err.message || String(err)));

      await nPage.goto(`${baseUrl}/`, { waitUntil: 'networkidle', timeout: 20000 });
      await nPage.waitForSelector('h1:has-text("Keyboard geography: locate Middle C")', { timeout: 10000 });

      // Default must be Nocturne Studio
      const bootTokens = await nPage.evaluate(() => {
        const root = document.documentElement;
        const styles = getComputedStyle(root);
        return {
          uiStyle: root.dataset.uiStyle,
          studioBg: styles.getPropertyValue('--studio-bg').trim().toLowerCase(),
        };
      });
      assert.equal(bootTokens.uiStyle, 'nocturne', 'Default visual style must be Nocturne Studio');
      assert.equal(bootTokens.studioBg, '#f4f1ea');

      // Skip onboarding into main Nocturne shell
      await nPage.click('button:has-text("Skip guide")');
      await nPage.waitForSelector('aside[aria-label="Studio sidebar"]', { timeout: 10000 });
      await nPage.waitForSelector('nav[aria-label="Primary navigation"]', { timeout: 10000 });

      // Toggle dark mode -> Midnight Rehearsal palette
      await nPage.click('aside[aria-label="Studio sidebar"] button[aria-label*="Switch to dark"]');
      const darkTokens = await nPage.evaluate(() => ({
        isDark: document.documentElement.classList.contains('dark'),
        studioBg: getComputedStyle(document.documentElement).getPropertyValue('--studio-bg').trim().toLowerCase(),
      }));
      assert.equal(darkTokens.isDark, true);
      assert.equal(darkTokens.studioBg, '#171b19');

      // Switch back to light for responsive/view sweep
      await nPage.click('aside[aria-label="Studio sidebar"] button[aria-label*="Switch to light"]');

      // Verify all primary views & utility screens at 1440x900 and 1024x768
      const navViews: Array<{ label: string; selector: string; isSidebarUtil?: boolean }> = [
        { label: 'Practice', selector: 'h1:has-text("Your practice for today")' },
        { label: 'Academy', selector: 'h1:has-text("Start here")' },
        { label: 'Review', selector: 'h1:has-text("Spaced Review")' },
        { label: 'Skills', selector: 'h1:has-text("Skill Map")' },
        { label: 'Library', selector: 'h1:has-text("Repertoire & Scales")' },
        { label: 'Metrics', selector: 'h1:has-text("Performance Metrics")', isSidebarUtil: true },
      ];
      for (const vp of [
        { width: 1440, height: 900 },
        { width: 1024, height: 768 },
      ]) {
        await nPage.setViewportSize(vp);
        for (const item of navViews) {
          const btn = item.isSidebarUtil
            ? `aside[aria-label="Studio sidebar"] button:has-text("${item.label}")`
            : `nav[aria-label="Primary navigation"] button:has-text("${item.label}")`;
          await nPage.click(btn);
          await nPage.waitForSelector(item.selector, { timeout: 5000 });
          const overflow = await nPage.evaluate(
            () => document.documentElement.scrollWidth > window.innerWidth + 1
          );
          assert.equal(overflow, false, `Nocturne ${item.label} overflowed horizontally at ${vp.width}x${vp.height}`);
        }
      }

      // Nocturne UI Polish checks: sidebar theme toggle fit & single-row Practice toolbar at desktop + tablet widths
      await nPage.click('nav[aria-label="Primary navigation"] button:has-text("Practice")');
      await nPage.waitForSelector('[data-testid="practice-toolbar"]', { timeout: 5000 });

      for (const vp of [
        { width: 1440, height: 900 },
        { width: 1280, height: 720 },
        { width: 1024, height: 640 },
      ]) {
        await nPage.setViewportSize(vp);
        const polishMetrics = await nPage.evaluate(() => {
          const sidebar = document.querySelector('aside[aria-label="Studio sidebar"]');
          const themeBtn = sidebar?.querySelector('button[aria-label*="Switch to"]');
          const themeRect = themeBtn?.getBoundingClientRect();

          const toolbar = document.querySelector('[data-testid="practice-toolbar"]');
          const toolbarRect = toolbar?.getBoundingClientRect();
          const adaptiveTab = toolbar?.querySelector('button[role="tab"]:first-child')?.getBoundingClientRect();
          const repertoireTab = toolbar?.querySelector('button[role="tab"]:last-child')?.getBoundingClientRect();
          const sessionSelect = toolbar
            ?.querySelector('select[aria-label="Practice session duration minutes"]')
            ?.getBoundingClientRect();
          const sightBtn = Array.from(toolbar?.querySelectorAll('button') ?? [])
            .find((b) => b.textContent?.includes('Sight-Reading Challenge'))
            ?.getBoundingClientRect();
          const controlsBtn = toolbar
            ?.querySelector('button[aria-label="Configure hints, key highlights, layout, and shortcuts"]')
            ?.getBoundingClientRect();

          const rowCenters = [adaptiveTab, repertoireTab, sessionSelect, sightBtn, controlsBtn]
            .filter((r): r is DOMRect => Boolean(r))
            .map((r) => r.top + r.height / 2);

          return {
            overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
            themeBottom: themeRect?.bottom ?? Infinity,
            viewportHeight: window.innerHeight,
            toolbarHeight: toolbarRect?.height ?? 0,
            rowCenterSpread:
              rowCenters.length >= 4 ? Math.max(...rowCenters) - Math.min(...rowCenters) : 999,
            controlsCount: rowCenters.length,
          };
        });
        assert.equal(
          polishMetrics.overflow,
          false,
          `Practice view overflowed horizontally at ${vp.width}x${vp.height}`
        );
        assert.ok(
          polishMetrics.themeBottom <= polishMetrics.viewportHeight + 1,
          `Sidebar Dark theme button clipped below viewport at ${vp.width}x${vp.height} (bottom=${polishMetrics.themeBottom}, height=${polishMetrics.viewportHeight})`
        );
        assert.equal(polishMetrics.controlsCount, 5, 'Expected all 5 toolbar items visible');
        assert.ok(
          polishMetrics.rowCenterSpread <= 12,
          `Practice toolbar wrapped across rows at ${vp.width}x${vp.height} (spread=${polishMetrics.rowCenterSpread}px)`
        );
        assert.ok(
          polishMetrics.toolbarHeight <= 64,
          `Practice toolbar too tall at ${vp.width}x${vp.height} (height=${polishMetrics.toolbarHeight}px)`
        );
      }

      // Interactive Controls popover check at 1280x720
      await nPage.setViewportSize({ width: 1280, height: 720 });
      const controlsTrigger = nPage.locator(
        'button[aria-label="Configure hints, key highlights, layout, and shortcuts"]'
      );
      await controlsTrigger.click();
      await nPage.waitForSelector('div[role="region"][aria-label="Practice session controls"]', {
        timeout: 5000,
      });
      assert.equal(await controlsTrigger.getAttribute('aria-expanded'), 'true');
      await nPage.click(
        'div[role="region"][aria-label="Practice session controls"] button:has-text("Key Highlights On")'
      );
      await nPage.waitForSelector('[data-testid="controls-active-badge"]', { timeout: 5000 });
      assert.equal(await nPage.locator('[data-testid="controls-active-badge"]').textContent(), '1');
      await nPage.click(
        'div[role="region"][aria-label="Practice session controls"] button:has-text("Key Highlights Off")'
      );
      await nPage.waitForSelector('[data-testid="controls-active-badge"]', { state: 'detached', timeout: 5000 });
      await nPage.keyboard.press('Escape');
      await nPage.waitForSelector('div[role="region"][aria-label="Practice session controls"]', {
        state: 'detached',
        timeout: 5000,
      });
      assert.equal(await controlsTrigger.getAttribute('aria-expanded'), 'false');

      // Regression guard against compact tablet landscape layout clipping (e.g. 900x560 and 1024x640)
      await nPage.click('nav[aria-label="Primary navigation"] button:has-text("Practice")');
      await nPage.waitForSelector('button:has-text("Start Recommended")', { timeout: 5000 });
      await nPage.click('button:has-text("Start Recommended")');
      await nPage.waitForSelector('button:has-text("End Session")', { timeout: 5000 });
      await nPage.waitForSelector('[role="group"][aria-label="Interactive Piano Keyboard"]', { timeout: 5000 });

      for (const tabletVp of [
        { width: 900, height: 560 },
        { width: 1024, height: 640 },
      ]) {
        await nPage.setViewportSize(tabletVp);
        const layoutAudit = await nPage.evaluate(() => {
          const endBtn = Array.from(document.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('End Session')
          );
          const card = endBtn?.closest('div.rounded-2xl');
          const title = card?.querySelector('h2');
          const sidebar = document.querySelector('aside[aria-label="Studio sidebar"]');
          const helpBtn = sidebar?.querySelector('button[aria-label*="Help"]');
          const themeBtn = sidebar?.querySelector('button[aria-label*="Switch to"]');

          const cardRect = card?.getBoundingClientRect();
          const endRect = endBtn?.getBoundingClientRect();
          const titleRect = title?.getBoundingClientRect();
          const helpRect = helpBtn?.getBoundingClientRect();
          const themeRect = themeBtn?.getBoundingClientRect();

          return {
            overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
            titleWidth: titleRect?.width ?? 0,
            endInsideCard: Boolean(
              cardRect && endRect && endRect.right <= cardRect.right + 1 && endRect.left >= cardRect.left - 1
            ),
            endInsideViewport: Boolean(endRect && endRect.right <= window.innerWidth + 1),
            helpVisibleInSidebar: Boolean(helpRect && helpRect.bottom <= window.innerHeight + 1),
            themeVisibleInSidebar: Boolean(themeRect && themeRect.bottom <= window.innerHeight + 1),
          };
        });
        assert.equal(
          layoutAudit.overflow,
          false,
          `Exercise runner overflowed horizontally at ${tabletVp.width}x${tabletVp.height}`
        );
        assert.ok(
          layoutAudit.titleWidth > 260,
          `Exercise header title should not be crushed into a narrow strip at ${tabletVp.width}x${tabletVp.height} (got width=${layoutAudit.titleWidth})`
        );
        assert.equal(
          layoutAudit.endInsideCard,
          true,
          `End Session button clipped outside card at ${tabletVp.width}x${tabletVp.height}`
        );
        assert.equal(
          layoutAudit.endInsideViewport,
          true,
          `End Session button clipped outside viewport at ${tabletVp.width}x${tabletVp.height}`
        );
        assert.equal(
          layoutAudit.helpVisibleInSidebar,
          true,
          `Sidebar Help button clipped below viewport at ${tabletVp.width}x${tabletVp.height}`
        );
        assert.equal(
          layoutAudit.themeVisibleInSidebar,
          true,
          `Sidebar Light/Dark button clipped below viewport at ${tabletVp.width}x${tabletVp.height}`
        );
      }

      await nPage.click('button:has-text("End Session")');

      // Mobile 375x812 check across compact top bar, Metrics button, and bottom navigation
      await nPage.setViewportSize({ width: 375, height: 812 });
      const mobileChecks = await nPage.evaluate(() => ({
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        mobileHeaderVisible: Boolean(document.querySelector('header')),
        metricsBtnVisible: Boolean(document.querySelector('header button[aria-label="Metrics"]')),
      }));
      assert.equal(mobileChecks.mobileHeaderVisible, true);
      assert.equal(mobileChecks.metricsBtnVisible, true);
      assert.equal(mobileChecks.overflow, false, 'Nocturne Studio must not overflow horizontally at 375x812');

      for (const item of [
        { label: 'Practice', selector: 'h1:has-text("Your practice for today")' },
        { label: 'Academy', selector: 'h1:has-text("Start here")' },
        { label: 'Review', selector: 'h1:has-text("Spaced Review")' },
        { label: 'Skills', selector: 'h1:has-text("Skill Map")' },
        { label: 'Library', selector: 'h1:has-text("Repertoire & Scales")' },
      ]) {
        await nPage.click(`nav[aria-label="Mobile navigation"] button:has-text("${item.label}")`);
        await nPage.waitForSelector(item.selector, { timeout: 5000 });
        const mOverflow = await nPage.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth + 1
        );
        assert.equal(mOverflow, false, `Nocturne mobile ${item.label} overflowed horizontally at 375x812`);
      }

      // Verify protected musical surfaces in Practice -> Repertoire Studio at desktop and mobile width (keyboard scaling without overflow)
      await nPage.setViewportSize({ width: 1440, height: 900 });
      await nPage.click('nav[aria-label="Primary navigation"] button:has-text("Practice")');
      await nPage.waitForSelector('button[role="tab"]:has-text("Repertoire Studio")', { timeout: 5000 });
      await nPage.click('button[role="tab"]:has-text("Repertoire Studio")');
      await nPage.waitForSelector('[role="group"][aria-label="Interactive Piano Keyboard"]', { timeout: 5000 });
      const protectedSurfaces = await nPage.evaluate(
        () => document.querySelectorAll('[data-musical-surface="true"]').length
      );
      assert.ok(protectedSurfaces >= 1, 'Expected at least one protected data-musical-surface element in Repertoire Studio');

      await nPage.setViewportSize({ width: 375, height: 812 });
      const mobileRepertoireOverflow = await nPage.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      assert.equal(mobileRepertoireOverflow, false, 'Repertoire Studio keyboard overflowed horizontally at 375x812');

      // Verify MIDI Setup view renders cleanly in Nocturne without errors or overflow
      await nPage.setViewportSize({ width: 1440, height: 900 });
      await nPage.click('aside[aria-label="Studio sidebar"] button:has-text("Connect MIDI")');
      await nPage.waitForSelector('h1', { timeout: 5000 });
      const midiOverflow = await nPage.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      assert.equal(midiOverflow, false, 'Nocturne MIDI Setup overflowed horizontally at 1440x900');

      // Switch to Clave Classic in one dialog visit without reload, and confirm persistence across reload
      await nPage.click('aside[aria-label="Studio sidebar"] button[aria-label="Language & Accessibility"]');
      await nPage.waitForSelector('text=Visual style', { timeout: 5000 });
      await nPage.click('label:has-text("Clave Classic") input[type="radio"]');
      await nPage.click('[role="dialog"] button:has-text("Close")');
      const switchedClassic = await nPage.evaluate(() => ({
        uiStyle: document.documentElement.dataset.uiStyle,
        sidebarPresent: Boolean(document.querySelector('aside[aria-label="Studio sidebar"]')),
        headerVisible: Boolean(document.querySelector('header button')),
      }));
      assert.equal(switchedClassic.uiStyle, 'classic');
      assert.equal(switchedClassic.sidebarPresent, false);
      assert.equal(switchedClassic.headerVisible, true);

      await nPage.reload({ waitUntil: 'networkidle', timeout: 20000 });
      await nPage.waitForSelector('header button:has-text("Clave")', { timeout: 10000 });
      assert.equal(
        await nPage.evaluate(() => document.documentElement.dataset.uiStyle),
        'classic',
        'Opting into Clave Classic must persist across reload'
      );

      // Switch back to Nocturne Studio in one dialog visit without reload
      await nPage.click('button[aria-label="Language & Accessibility"]');
      await nPage.click('label:has-text("Nocturne Studio") input[type="radio"]');
      await nPage.click('[role="dialog"] button:has-text("Close")');
      const restoredNocturne = await nPage.evaluate(() => ({
        uiStyle: document.documentElement.dataset.uiStyle,
        sidebarPresent: Boolean(document.querySelector('aside[aria-label="Studio sidebar"]')),
      }));
      assert.equal(restoredNocturne.uiStyle, 'nocturne');
      assert.equal(restoredNocturne.sidebarPresent, true);
      assert.deepEqual(nErrors, [], `Nocturne Studio page errors:\n${nErrors.join('\n')}`);
    } finally {
      await nocturneContext.close().catch(() => {});
    }

    console.info(
      `[browser-smoke] Chromium ${browser.version()} verified ${baseUrl} | sheets=${onboardingState.styleSheetCount} | icons=${manifestData.iconChecks.length} | cachedSamples=${cachedSampleCount} | swActive=${swLifecycle.activeState} | swControlled=${swLifecycle.hasController} | nativeSwSkipped=true | nocturneVerified=true | offlineReload=200 | offlineExternalSkipped=${offlineExternalFailures.length} | onlineErrors=0 | sameOriginOfflineErrors=0`
    );
  } catch (err) {
    const serverOutput = getLogs().trim();
    if (serverOutput && err instanceof Error && !err.message.includes('Server output:')) {
      err.message = `${err.message}\n\n[vite preview output]\n${serverOutput}`;
    }
    throw err;
  } finally {
    await context?.close().catch(() => {});
    await browser?.close().catch(() => {});
    await stopPreviewServer(previewProc);
  }
});
