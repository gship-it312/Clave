import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { PIANO_SAMPLE_MAP } from '../src/audio/pianoSynth';

const ROOT = process.cwd();

test('Phase 11 PWA manifest, service worker precache & sample bundle verification', () => {
  const distDir = path.join(ROOT, 'dist');
  assert.ok(fs.existsSync(distDir), 'dist/ directory must exist after vite build');

  const requiredDistFiles = [
    'index.html',
    'manifest.webmanifest',
    'sw.js',
    'icon.svg',
    'apple-touch-icon.png',
    'pwa-192x192.png',
    'pwa-512x512.png',
    'pwa-maskable-512x512.png',
  ];
  for (const rel of requiredDistFiles) {
    assert.ok(fs.existsSync(path.join(distDir, rel)), `Missing dist/${rel}`);
  }

  const manifest = JSON.parse(fs.readFileSync(path.join(distDir, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.short_name, 'Clave');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3);
  for (const icon of manifest.icons) {
    const iconPath = path.join(distDir, String(icon.src).replace(/^\//, ''));
    assert.ok(fs.existsSync(iconPath), `Manifest icon missing from dist: ${icon.src}`);
  }

  const distHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
  assert.match(distHtml, /manifest\.webmanifest/);
  assert.doesNotMatch(distHtml, /registerSW\.js/, 'Unconditional registerSW.js script must not bypass native platform check');
  assert.match(distHtml, /clave_theme/);

  const swJs = fs.readFileSync(path.join(distDir, 'sw.js'), 'utf8');
  assert.ok(swJs.includes('index.html'), 'SW must precache index.html');
  assert.ok(swJs.includes('manifest.webmanifest'), 'SW must precache manifest.webmanifest');
  assert.match(swJs, /assets\/index-[^"']+\.js/, 'SW must precache main JS bundle');
  assert.match(swJs, /assets\/index-[^"']+\.css/, 'SW must precache main CSS bundle');

  for (const sample of PIANO_SAMPLE_MAP) {
    const publicSample = path.join(ROOT, 'public/samples/piano', sample.file);
    const distSample = path.join(distDir, 'samples/piano', sample.file);
    assert.ok(fs.existsSync(publicSample), `Missing public sample: ${sample.file}`);
    assert.ok(fs.existsSync(distSample), `Missing dist sample: ${sample.file}`);
    assert.ok(swJs.includes(`samples/piano/${sample.file}`), `SW must precache ${sample.file}`);
  }

  const walkDistFiles = (dir: string): string[] => {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walkDistFiles(full));
      else if (entry.isFile()) out.push(path.relative(distDir, full));
    }
    return out;
  };
  const distFiles = walkDistFiles(distDir);
  assert.ok(!distFiles.some((f) => /\.(pdf|md)$/i.test(f)), 'dist/ must not include internal .pdf or .md docs');
});
